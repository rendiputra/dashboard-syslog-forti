//go:build integration

// Uji integrasi E2E fgt-api: ClickHouse (fgt_reader) + PostgreSQL nyata.
// Prasyarat: make up-db; fgt-ingestor + fgt-api container dev berjalan;
// BOOTSTRAP_ADMIN_USER/PASSWORD ter-set di env test atau .env.
// Jalankan: go test -tags=integration ./test/integration/ -v -count=1
package integration

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"dashboard-syslogd-forti/internal/api/auth"
	"dashboard-syslogd-forti/internal/postgres"
)

const apiBase = "http://127.0.0.1:8080/api/v1"

type client struct {
	t    *testing.T
	base string
	hc   *http.Client
}

func (c *client) req(method, path, token string, body any) (int, []byte) {
	c.t.Helper()
	var rdr io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rdr = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, c.base+path, rdr)
	require.NoError(c.t, err)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.hc.Do(req)
	require.NoError(c.t, err, "request %s %s", method, path)
	defer resp.Body.Close()
	data, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, data
}

func (c *client) mustToken(user, pass string) string {
	status, body := c.req(http.MethodPost, "/auth/login", "", map[string]string{"username": user, "password": pass})
	require.Equal(c.t, http.StatusOK, status, "login %s: %s", user, string(body))
	var resp struct {
		Data struct {
			Token string `json:"token"`
		} `json:"data"`
	}
	require.NoError(c.t, json.Unmarshal(body, &resp))
	require.NotEmpty(c.t, resp.Data.Token)
	return resp.Data.Token
}

func TestAPIE2E(t *testing.T) {
	bootUser := os.Getenv("BOOTSTRAP_ADMIN_USER")
	bootPass := os.Getenv("BOOTSTRAP_ADMIN_PASSWORD")
	if bootUser == "" || bootPass == "" {
		// Coba baca .env di root worktree
		if data, err := os.ReadFile("../../.env"); err == nil {
			for _, line := range strings.Split(string(data), "\n") {
				if strings.HasPrefix(line, "BOOTSTRAP_ADMIN_USER=") {
					bootUser = strings.TrimSpace(strings.TrimPrefix(line, "BOOTSTRAP_ADMIN_USER="))
				}
				if strings.HasPrefix(line, "BOOTSTRAP_ADMIN_PASSWORD=") {
					bootPass = strings.TrimSpace(strings.TrimPrefix(line, "BOOTSTRAP_ADMIN_PASSWORD="))
				}
			}
		}
	}
	if bootUser == "" || bootPass == "" {
		t.Skip("BOOTSTRAP_ADMIN_USER/PASSWORD tidak ter-set; lewati E2E API")
	}

	c := &client{t: t, base: apiBase, hc: &http.Client{Timeout: 35 * time.Second}}

	// Healthz tanpa auth
	status, body := c.req(http.MethodGet, "/healthz", "", nil)
	require.Equal(t, http.StatusOK, status, string(body))

	// Login admin bootstrap
	adminTok := c.mustToken(bootUser, bootPass)

	// /readyz memerlukan CH+PG sehat
	status, body = c.req(http.MethodGet, "/readyz", "", nil)
	assert.Equal(t, http.StatusOK, status, "readyz: %s", string(body))

	from := time.Now().Add(-2 * time.Hour).UTC().Format(time.RFC3339)
	to := time.Now().Add(time.Hour).UTC().Format(time.RFC3339)
	rng := "?from=" + from + "&to=" + to

	// Executive Overview (semua role)
	status, body = c.req(http.MethodGet, "/executive/overview"+rng, adminTok, nil)
	require.Equal(t, http.StatusOK, status, "overview: %s", string(body))
	assert.Contains(t, string(body), "calculation_note")

	// Modul 1-5 smoke (admin)
	for _, p := range []string{
		"/traffic/bandwidth" + rng,
		"/traffic/talkers" + rng,
		"/traffic/destinations" + rng,
		"/traffic/services" + rng,
		"/traffic/sankey" + rng,
		"/traffic/policies" + rng,
		"/traffic/raw-search" + rng,
		"/security/summary" + rng,
		"/security/countries" + rng,
		"/security/attack-map" + rng,
		"/vpn/summary" + rng,
		"/vpn/brute-force" + rng,
		"/sdwan/series" + rng,
		"/system/health" + rng,
		"/system/config-audit" + rng,
	} {
		s2, b2 := c.req(http.MethodGet, p, adminTok, nil)
		assert.Equal(t, http.StatusOK, s2, "%s: %s", p, string(b2))
	}

	// Endpoint-trace dengan MAC valid (harus 200, data boleh kosong)
	s2, b2 := c.req(http.MethodGet, "/traffic/endpoint-trace"+rng+"&mac=AA:BB:CC:DD:EE:FF", adminTok, nil)
	assert.Equal(t, http.StatusOK, s2, "endpoint-trace mac: %s", string(b2))
	// MAC invalid -> 400
	s2, b2 = c.req(http.MethodGet, "/traffic/endpoint-trace"+rng+"&mac=not-a-mac", adminTok, nil)
	assert.Equal(t, http.StatusBadRequest, s2, "endpoint-trace mac invalid: %s", string(b2))

	// Clock skew rentang >1 jam -> 400
	wide := "?from=" + time.Now().Add(-3*time.Hour).UTC().Format(time.RFC3339) + "&to=" + to
	s2, _ = c.req(http.MethodGet, "/system/clock-skew"+wide, adminTok, nil)
	assert.Equal(t, http.StatusBadRequest, s2)

	// Buat executive via admin (mutasi tercatat audit)
	execUser := fmt.Sprintf("exec-e2e-%d", time.Now().Unix())
	s2, b2 = c.req(http.MethodPost, "/admin/users", adminTok, map[string]any{
		"username": execUser, "password": "exec-e2e-pass-123", "role": "executive",
	})
	require.Equal(t, http.StatusCreated, s2, string(b2))
	assert.NotContains(t, string(b2), "exec-e2e-pass-123")

	execTok := c.mustToken(execUser, "exec-e2e-pass-123")

	// RBAC: executive ditolak 403 pada raw-search dan admin/users
	s2, _ = c.req(http.MethodGet, "/traffic/raw-search"+rng, execTok, nil)
	assert.Equal(t, http.StatusForbidden, s2)
	s2, _ = c.req(http.MethodPost, "/admin/users", execTok, map[string]any{
		"username": "nope", "password": "x12345678", "role": "executive",
	})
	assert.Equal(t, http.StatusForbidden, s2)

	// Executive tetap boleh overview
	s2, _ = c.req(http.MethodGet, "/executive/overview"+rng, execTok, nil)
	assert.Equal(t, http.StatusOK, s2)

	// Audit log (admin) memuat aksi mutasi tanpa password
	s2, b2 = c.req(http.MethodGet, "/admin/audit-log?limit=50", adminTok, nil)
	require.Equal(t, http.StatusOK, s2, string(b2))
	assert.Contains(t, string(b2), "/admin/users")
	assert.NotContains(t, string(b2), "exec-e2e-pass-123")
	assert.NotContains(t, string(b2), "password_hash")

	// Verifikasi langsung ke PG: hash tersimpan argon2id, bukan plaintext
	pgDSN := os.Getenv("PG_DSN")
	if pgDSN == "" {
		pgDSN = "postgres://fgt_app:dev_pg_change_me@127.0.0.1:5432/fgt_dashboard?sslmode=disable"
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	pool, err := postgres.Connect(ctx, pgDSN)
	if err == nil {
		defer pool.Close()
		u, err := pool.GetUserByUsername(ctx, execUser)
		require.NoError(t, err)
		assert.True(t, strings.HasPrefix(u.PasswordHash, "$argon2id$"), "hash harus argon2id PHC")
		_ = auth.RoleAdmin
	}
}
