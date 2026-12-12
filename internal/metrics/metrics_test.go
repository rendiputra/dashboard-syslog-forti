package metrics

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestHealthz(t *testing.T) {
	t.Parallel()
	m := New()
	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	rec := httptest.NewRecorder()
	m.Handler().ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Contains(t, rec.Body.String(), "ok")
}

func TestReadyzReflectsSinkReady(t *testing.T) {
	t.Parallel()
	m := New()
	h := m.Handler()

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	assert.Equal(t, http.StatusServiceUnavailable, rec.Code)

	m.SetSinkReady(true)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	assert.Equal(t, http.StatusOK, rec.Code)

	m.SetSinkReady(false)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	assert.Equal(t, http.StatusServiceUnavailable, rec.Code)
}

func TestMetricsEndpointContainsCfgAttrErrors(t *testing.T) {
	t.Parallel()
	m := New()
	m.CfgAttrErrors.Inc()
	m.CfgAttrErrors.Inc()
	m.PacketsReceived.Inc()
	m.RowsInserted.WithLabelValues("fgt_logs_raw").Add(3)

	req := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	rec := httptest.NewRecorder()
	m.Handler().ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)
	body := rec.Body.String()
	assert.Contains(t, body, "fgt_cfgattr_parse_errors_total 2")
	assert.Contains(t, body, `fgt_rows_inserted_total{table="fgt_logs_raw"} 3`)
	assert.True(t, strings.Contains(body, "fgt_packets_received_total"))
}

func TestClockSkewObservation(t *testing.T) {
	t.Parallel()
	m := New()
	m.ObserveClockSkew(-2500) // ms
	m.ObserveClockSkew(0)
	m.ObserveClockSkew(120000)
	assert.Positive(t, m.ClockSkewCount.Load())
	assert.Positive(t, m.ClockSkewAbsMs.Load())
}

func TestStartPProf(t *testing.T) {
	t.Parallel()
	// Gunakan port acak via listener sementara adalah tanggung jawab pemanggil;
	// di sini hanya verifikasi mux pprof tidak panic dan handler terdaftar.
	m := New()
	assert.NotPanics(t, func() { _ = m.PProfHandler() })
}
