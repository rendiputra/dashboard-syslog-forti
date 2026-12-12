package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"dashboard-syslogd-forti/internal/api/auth"
	chstate "dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/config"
	"dashboard-syslogd-forti/internal/geoip"
	"dashboard-syslogd-forti/internal/postgres"
)

// fakeStore mengimplementasikan postgres.Store terbatas (users) untuk handler auth/admin.
type fakePG struct {
	users map[string]*postgres.User
	audit []postgres.AuditRow
}

func (f *fakePG) GetUserByUsername(_ context.Context, name string) (*postgres.User, error) {
	u, ok := f.users[name]
	if !ok {
		return nil, postgres.ErrNotFound
	}
	cp := *u
	return &cp, nil
}
func (f *fakePG) CreateUser(_ context.Context, u *postgres.User) error {
	if f.users == nil {
		f.users = map[string]*postgres.User{}
	}
	cp := *u
	cp.ID = int64(len(f.users) + 1)
	f.users[u.Username] = &cp
	u.ID = cp.ID
	return nil
}
func (f *fakePG) UpdateUser(_ context.Context, u *postgres.User) error {
	old, ok := f.users[u.Username]
	if !ok {
		return postgres.ErrNotFound
	}
	old.Role = u.Role
	old.DisplayName = u.DisplayName
	old.IsActive = u.IsActive
	return nil
}
func (f *fakePG) DeleteUser(_ context.Context, id int64) error {
	for name, u := range f.users {
		if u.ID == id {
			delete(f.users, name)
			return nil
		}
	}
	return postgres.ErrNotFound
}
func (f *fakePG) ListUsers(_ context.Context) ([]postgres.User, error) {
	out := []postgres.User{}
	for _, u := range f.users {
		out = append(out, *u)
	}
	return out, nil
}
func (f *fakePG) CountUsers(_ context.Context) (int64, error) { return int64(len(f.users)), nil }
func (f *fakePG) UpdateUserPassword(_ context.Context, id int64, hash string) error {
	for _, u := range f.users {
		if u.ID == id {
			u.PasswordHash = hash
			return nil
		}
	}
	return postgres.ErrNotFound
}
func (f *fakePG) LogAudit(_ context.Context, row postgres.AuditRow) error {
	f.audit = append(f.audit, row)
	return nil
}
func (f *fakePG) ListAudit(_ context.Context, limit int) ([]postgres.AuditRow, error) {
	return f.audit, nil
}

func seedUser(t *testing.T, f *fakePG, username, password, role string) {
	t.Helper()
	hash, err := auth.HashPassword(password)
	require.NoError(t, err)
	require.NoError(t, f.CreateUser(context.Background(), &postgres.User{
		Username: username, PasswordHash: hash, Role: role, IsActive: true,
	}))
}

func testServer(t *testing.T) (*Server, *fakePG, string) {
	t.Helper()
	fake := &fakePG{users: map[string]*postgres.User{}}
	seedUser(t, fake, "admin1", "admin-pass-123", "admin")
	seedUser(t, fake, "exec1", "exec-pass-123", "executive")
	seedUser(t, fake, "eng1", "eng-pass-123", "network_engineer")

	jwtSvc := auth.New("01234567890123456789012345678901", time.Hour)
	cfg := &config.APIConfig{ListenAddr: ":8080", JWTSecret: "01234567890123456789012345678901"}
	city, _ := geoip.OpenCity("")
	srv := NewServer(ServerDeps{
		Config: cfg, JWT: jwtSvc, Users: fake, Audit: fake, City: city,
		CH: nil, // query CH diuji integrasi; handler CH tanpa conn -> 503
	})
	return srv, fake, ""
}

func login(t *testing.T, srv *Server, user, pass string) string {
	t.Helper()
	body, _ := json.Marshal(map[string]string{"username": user, "password": pass})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	srv.Router().ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code, "login %s body=%s", user, rec.Body.String())
	var resp struct {
		Data struct {
			Token string `json:"token"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.NotEmpty(t, resp.Data.Token)
	return resp.Data.Token
}

func doReq(t *testing.T, srv *Server, method, path, token string, body any) *httptest.ResponseRecorder {
	t.Helper()
	var buf *bytes.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		buf = bytes.NewReader(b)
	} else {
		buf = bytes.NewReader(nil)
	}
	req := httptest.NewRequest(method, path, buf)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	srv.Router().ServeHTTP(rec, req)
	return rec
}

func TestHealthAndLogin(t *testing.T) {
	t.Parallel()
	srv, _, _ := testServer(t)

	rec := doReq(t, srv, http.MethodGet, "/api/v1/healthz", "", nil)
	assert.Equal(t, http.StatusOK, rec.Code)

	// Login salah password -> 401
	body, _ := json.Marshal(map[string]string{"username": "admin1", "password": "wrong"})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	srv.Router().ServeHTTP(rec, req)
	assert.Equal(t, http.StatusUnauthorized, rec.Code)

	tok := login(t, srv, "admin1", "admin-pass-123")
	rec = doReq(t, srv, http.MethodGet, "/api/v1/auth/me", tok, nil)
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Contains(t, rec.Body.String(), "admin1")
	assert.NotContains(t, rec.Body.String(), "password")
}

func TestRBACExecutiveForbidden(t *testing.T) {
	srv, _, _ := testServer(t)
	execTok := login(t, srv, "exec1", "exec-pass-123")
	engTok := login(t, srv, "eng1", "eng-pass-123")

	// executive -> raw-search (engineer+) = 403
	rec := doReq(t, srv, http.MethodGet, "/api/v1/traffic/raw-search?from=2026-12-12T00:00:00Z&to=2026-12-12T01:00:00Z", execTok, nil)
	assert.Equal(t, http.StatusForbidden, rec.Code, "executive raw-search body=%s", rec.Body.String())

	// executive -> POST admin/users = 403
	rec = doReq(t, srv, http.MethodPost, "/api/v1/admin/users", execTok, map[string]any{"username": "x", "password": "y12345678", "role": "executive"})
	assert.Equal(t, http.StatusForbidden, rec.Code)

	// executive -> endpoint-trace = 403
	rec = doReq(t, srv, http.MethodGet, "/api/v1/traffic/endpoint-trace?from=2026-12-12T00:00:00Z&to=2026-12-12T01:00:00Z&ip=10.0.0.1", execTok, nil)
	assert.Equal(t, http.StatusForbidden, rec.Code)

	// engineer -> raw-search tanpa CH (conn nil) -> 503 (bukan 403) membuktikan lolos RBAC
	rec = doReq(t, srv, http.MethodGet, "/api/v1/traffic/raw-search?from=2026-12-12T00:00:00Z&to=2026-12-12T01:00:00Z", engTok, nil)
	assert.Equal(t, http.StatusServiceUnavailable, rec.Code, "engineer raw-search body=%s", rec.Body.String())
}

func TestAdminCreateUserAuditedWithoutPassword(t *testing.T) {
	srv, fake, _ := testServer(t)
	adminTok := login(t, srv, "admin1", "admin-pass-123")

	rec := doReq(t, srv, http.MethodPost, "/api/v1/admin/users", adminTok, map[string]any{
		"username": "newexec", "password": "new-pass-12345", "role": "executive", "display_name": "New Exec",
	})
	require.Equal(t, http.StatusCreated, rec.Code, "body=%s", rec.Body.String())
	assert.NotContains(t, rec.Body.String(), "new-pass-12345")
	assert.NotContains(t, rec.Body.String(), "password_hash")

	// Audit tercatat dan tidak mengandung password
	require.NotEmpty(t, fake.audit)
	last := fake.audit[len(fake.audit)-1]
	b, _ := json.Marshal(last.Details)
	assert.NotContains(t, string(b), "new-pass-12345")
	assert.NotContains(t, string(b), "password")
}

func TestUtilizationMath(t *testing.T) {
	t.Parallel()
	// 900 MB dalam 60 detik = 120 Mbps; kapasitas 100 Mbps -> 120% (tidak di-clamp).
	assert.InDelta(t, 120.0, UtilizationPct(900_000_000, 60, 100), 0.01)
	// Kapasitas nol -> -1 sentinel (handler memetakan null).
	assert.Equal(t, -1.0, UtilizationPct(1000, 60, 0))
	// TX/RX full-duplex: util memakai max(tx,rx).
	// tx = 800e6*8/(60*1e6) = 106.67 Mbps; 106.67/200*100 = 53.33%.
	assert.InDelta(t, 53.333333333333336, UtilizationPctDuplex(800_000_000, 400_000_000, 60, 200), 0.01)
}

func TestCHFilterValidationNoConn(t *testing.T) {
	t.Parallel()
	// Validasi TTL di Query service (tanpa koneksi): raw 31 hari ditolak 400 sebelum query.
	now := time.Now().UTC()
	err := chstate.ValidateRange(chstate.TableLogsRaw, chstate.Filter{From: now.Add(-31 * 24 * time.Hour), To: now})
	assert.Error(t, err)
}

func TestEmptyAuditLogReturnsEmptyArray(t *testing.T) {
	srv, _, _ := testServer(t)
	token := login(t, srv, "admin1", "admin-pass-123")
	req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/audit-log", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	srv.Router().ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	assert.Contains(t, rec.Body.String(), `"data":[]`)
	assert.NotContains(t, rec.Body.String(), `"data":null`)
}

func TestConfigAuditArgsMatchSQLAndAdminIPValidation(t *testing.T) {
	from := time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC)
	f := chstate.Filter{From: from, To: from.Add(time.Hour), DevID: "FG01", VD: "root",
		User: "admin", UIChannel: "GUI", AdminIP: "10.10.1.50", CfgPath: "firewall.policy"}
	q := chstate.ConfigAuditListSQL(f)
	args := auditListArgs(f)
	assert.Equal(t, len(args), strings.Count(q, "?"))
	// admin_ip invalid / IPv6 ditolak parseFilter (400 di handler).
	for _, bad := range []string{"2001:db8::1", "bukan-ip", "10.0.0.999"} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/system/config-audit?from=2026-12-12T00:00:00Z&to=2026-12-12T01:00:00Z&admin_ip="+bad, nil)
		_, err := parseFilter(req)
		assert.Error(t, err, "admin_ip %q harus ditolak", bad)
	}
	req := httptest.NewRequest(http.MethodGet, "/api/v1/system/config-audit?from=2026-12-12T00:00:00Z&to=2026-12-12T01:00:00Z&admin_ip=10.10.1.50&ui_channel=GUI&cfgpath=firewall.policy", nil)
	got, err := parseFilter(req)
	require.NoError(t, err)
	assert.Equal(t, "10.10.1.50", got.AdminIP)
	assert.Equal(t, "GUI", got.UIChannel)
	assert.Equal(t, "firewall.policy", got.CfgPath)
}
