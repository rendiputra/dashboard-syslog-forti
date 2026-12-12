package auth

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const mwSecret = "01234567890123456789012345678901"

func tokenFor(t *testing.T, role string) string {
	t.Helper()
	svc := New(mwSecret, time.Hour)
	tok, err := svc.Issue(9, "tester", role)
	require.NoError(t, err)
	return tok
}

func okHandler(w http.ResponseWriter, _ *http.Request) {
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte("ok"))
}

func TestRequireAuthRejectsMissingAndBad(t *testing.T) {
	t.Parallel()
	svc := New(mwSecret, time.Hour)
	h := RequireAuth(svc)(http.HandlerFunc(okHandler))

	for _, tc := range []struct {
		name   string
		header string
	}{
		{"no header", ""},
		{"garbage", "Bearer not-a-token"},
		{"wrong scheme", "Basic abc"},
	} {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		if tc.header != "" {
			req.Header.Set("Authorization", tc.header)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusUnauthorized, rec.Code, tc.name)
	}

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+tokenFor(t, "executive"))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)
}

func TestRequireRoleMatrix(t *testing.T) {
	t.Parallel()
	svc := New(mwSecret, time.Hour)
	next := http.HandlerFunc(okHandler)

	cases := []struct {
		name     string
		allowed  []string
		role     string
		wantCode int
	}{
		{"executive di admin", []string{RoleAdmin}, "executive", http.StatusForbidden},
		{"engineer di admin", []string{RoleAdmin}, "network_engineer", http.StatusForbidden},
		{"executive di engineer", []string{RoleNetworkEngineer, RoleAdmin}, "executive", http.StatusForbidden},
		{"engineer di engineer", []string{RoleNetworkEngineer, RoleAdmin}, "network_engineer", http.StatusOK},
		{"admin di admin", []string{RoleAdmin}, "admin", http.StatusOK},
		{"semua role baca", []string{RoleAdmin, RoleNetworkEngineer, RoleExecutive}, "executive", http.StatusOK},
	}
	for _, tc := range cases {
		h := RequireAuth(svc)(RequireRole(tc.allowed...)(next))
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.Header.Set("Authorization", "Bearer "+tokenFor(t, tc.role))
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		assert.Equal(t, tc.wantCode, rec.Code, tc.name)
	}
}

func TestClaimsInContext(t *testing.T) {
	t.Parallel()
	svc := New(mwSecret, time.Hour)
	var got *Claims
	h := RequireAuth(svc)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = ClaimsFromContext(r.Context())
		okHandler(w, r)
	}))
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+tokenFor(t, "admin"))
	h.ServeHTTP(httptest.NewRecorder(), req)
	require.NotNil(t, got)
	assert.Equal(t, "admin", got.Role)
	assert.Equal(t, int64(9), got.UserID)
}

func TestErrorJSONShape(t *testing.T) {
	t.Parallel()
	rec := httptest.NewRecorder()
	WriteError(rec, http.StatusForbidden, "forbidden", "akses ditolak")
	assert.Equal(t, http.StatusForbidden, rec.Code)
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	errObj, ok := body["error"].(map[string]any)
	require.True(t, ok)
	assert.Equal(t, "forbidden", errObj["code"])
}
