package config

import (
	"net/netip"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func unsetAll(t *testing.T) {
	t.Helper()
	for _, k := range []string{
		"SYSLOG_UDP_ADDR", "ALLOWED_SOURCE_IPS", "UDP_READ_BUFFER_MB",
		"UDP_READBATCH_SIZE", "PARSER_WORKERS", "BATCH_MAX_ROWS",
		"BATCH_FLUSH_INTERVAL", "DEVICE_CACHE_TTL", "CH_DSN",
		"METRICS_ADDR", "PPROF_ADDR", "STORE_RAW_LOG",
	} {
		t.Setenv(k, "")
	}
}

func TestLoadDefaults(t *testing.T) {
	unsetAll(t)

	cfg, err := Load()
	require.NoError(t, err)
	assert.Equal(t, "0.0.0.0:5142", cfg.SyslogUDPAddr)
	assert.Equal(t, 32, cfg.UDPReadBufferMB)
	assert.Equal(t, 128, cfg.UDPReadBatchSize)
	assert.Equal(t, 8, cfg.ParserWorkers)
	assert.Equal(t, 15000, cfg.BatchMaxRows)
	assert.Equal(t, "1s", cfg.BatchFlushInterval.String())
	assert.Equal(t, "10m0s", cfg.DeviceCacheTTL.String())
	assert.Equal(t, "127.0.0.1:9100", cfg.MetricsAddr)
	assert.Equal(t, "127.0.0.1:6060", cfg.PProfAddr)
	assert.True(t, cfg.StoreRawLog)

	// Default allowlist = 4 IP FortiGate eksak (compose prod).
	assert.Len(t, cfg.AllowedSourceIPs, 4)
	for _, ip := range []string{"10.10.0.1", "10.10.0.4"} {
		assert.True(t, cfg.Allowed(netip.MustParseAddr(ip)), ip+" harus allowed")
	}
	assert.False(t, cfg.Allowed(netip.MustParseAddr("10.10.0.5")))
}

func TestLoadCIDRAndSingleIP(t *testing.T) {

	tests := []struct {
		name    string
		value   string
		allowed []string
		denied  []string
	}{
		{"single ip", "10.10.0.1", []string{"10.10.0.1"}, []string{"10.10.0.2"}},
		{"cidr dev bridge", "172.16.0.0/12", []string{"172.31.255.254", "172.16.0.1"}, []string{"172.32.0.1", "10.0.0.1"}},
		{"mixed", "10.10.0.1,172.16.0.0/12,127.0.0.1", []string{"10.10.0.1", "172.20.0.5", "127.0.0.1"}, []string{"8.8.8.8"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			unsetAll(t)
			t.Setenv("ALLOWED_SOURCE_IPS", tt.value)

			cfg, err := Load()
			require.NoError(t, err)
			for _, ip := range tt.allowed {
				assert.True(t, cfg.Allowed(netip.MustParseAddr(ip)), ip+" harus allowed untuk %s", tt.value)
			}
			for _, ip := range tt.denied {
				assert.False(t, cfg.Allowed(netip.MustParseAddr(ip)), ip+" harus denied untuk %s", tt.value)
			}
		})
	}
}

func TestLoadOverrides(t *testing.T) {
	unsetAll(t)
	t.Setenv("SYSLOG_UDP_ADDR", "127.0.0.1:15142")
	t.Setenv("UDP_READ_BUFFER_MB", "64")
	t.Setenv("UDP_READBATCH_SIZE", "256")
	t.Setenv("PARSER_WORKERS", "16")
	t.Setenv("BATCH_MAX_ROWS", "5000")
	t.Setenv("BATCH_FLUSH_INTERVAL", "500ms")
	t.Setenv("DEVICE_CACHE_TTL", "5m")
	t.Setenv("CH_DSN", "clickhouse://fgt_ingestor:secret@clickhouse:9000/fortigate_syslog?compress=lz4")
	t.Setenv("STORE_RAW_LOG", "false")

	cfg, err := Load()
	require.NoError(t, err)
	assert.Equal(t, "127.0.0.1:15142", cfg.SyslogUDPAddr)
	assert.Equal(t, 64, cfg.UDPReadBufferMB)
	assert.Equal(t, 256, cfg.UDPReadBatchSize)
	assert.Equal(t, 16, cfg.ParserWorkers)
	assert.Equal(t, 5000, cfg.BatchMaxRows)
	assert.Equal(t, "500ms", cfg.BatchFlushInterval.String())
	assert.Equal(t, "5m0s", cfg.DeviceCacheTTL.String())
	assert.False(t, cfg.StoreRawLog)
}

func TestLoadInvalid(t *testing.T) {

	tests := []struct {
		name string
		env  map[string]string
	}{
		{"workers zero", map[string]string{"PARSER_WORKERS": "0"}},
		{"workers negative", map[string]string{"PARSER_WORKERS": "-1"}},
		{"workers not number", map[string]string{"PARSER_WORKERS": "abc"}},
		{"batch rows zero", map[string]string{"BATCH_MAX_ROWS": "0"}},
		{"flush interval zero", map[string]string{"BATCH_FLUSH_INTERVAL": "0s"}},
		{"flush interval bad", map[string]string{"BATCH_FLUSH_INTERVAL": "soon"}},
		{"device ttl zero", map[string]string{"DEVICE_CACHE_TTL": "0s"}},
		{"buffer zero", map[string]string{"UDP_READ_BUFFER_MB": "0"}},
		{"readbatch zero", map[string]string{"UDP_READBATCH_SIZE": "0"}},
		{"allowlist bad entry", map[string]string{"ALLOWED_SOURCE_IPS": "not-an-ip"}},
		{"allowlist bad cidr", map[string]string{"ALLOWED_SOURCE_IPS": "10.0.0.0/99"}},
		{"store raw bad bool", map[string]string{"STORE_RAW_LOG": "yes"}},
		{"addr bad port", map[string]string{"SYSLOG_UDP_ADDR": "0.0.0.0:notaport"}},
		{"metrics bad port", map[string]string{"METRICS_ADDR": "127.0.0.1:xyz"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			unsetAll(t)
			for k, v := range tt.env {
				t.Setenv(k, v)
			}
			_, err := Load()
			assert.Error(t, err, "kasus %s harus error", tt.name)
		})
	}
}
