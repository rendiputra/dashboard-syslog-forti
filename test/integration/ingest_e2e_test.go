//go:build integration

// Uji integrasi E2E: UDP loopback -> ingestor nyata -> ClickHouse lokal.
// Prasyarat: `make up-db` (worktree root), .env terisi, CH_DSN dev tersedia.
// Jalankan: go test -tags=integration ./test/integration/ -v -count=1
package integration

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	ch "dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/config"
	"dashboard-syslogd-forti/internal/ingest"
	"dashboard-syslogd-forti/internal/metrics"
	"dashboard-syslogd-forti/internal/sysloggen"
)

// metricsAdapter menyesuaikan metrics.Metrics ke clickhouse.MetricsSink.
func TestE2EIngestToClickHouse(t *testing.T) {
	dsn := os.Getenv("CH_DSN_E2E")
	if dsn == "" {
		dsn = os.Getenv("CH_DSN")
	}
	if dsn == "" {
		t.Skip("CH_DSN tidak ter-set; lewati uji integrasi")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	defer cancel()

	conn, rawConn, err := ch.Connect(ctx, dsn)
	require.NoError(t, err)

	m := metrics.New()
	opts := ch.Options{MaxRows: 1000, FlushInterval: 200 * time.Millisecond, QueueCap: 10000, MaxRetries: 2, RetryBase: 50 * time.Millisecond}
	batcher := ch.NewBatcher(conn, m, opts)
	batcher.Start()

	cfg := &config.Config{
		SyslogUDPAddr:    "127.0.0.1:0",
		UDPReadBufferMB:  1,
		UDPReadBatchSize: 64,
		ParserWorkers:    4,
		BatchMaxRows:     1000,
		AllowedSourceIPs: []netip.Prefix{netip.MustParsePrefix("127.0.0.0/8")},
		StoreRawLog:      true,
	}
	receiver := ingest.NewReceiver(cfg, m, batcher)
	require.NoError(t, receiver.Start(ctx))

	// Kirim semua templat sekali.
	now := time.Now().UTC()
	payloads := sysloggen.All(now, "FG01")
	udpConn, err := net.Dial("udp", receiver.Addr())
	require.NoError(t, err)
	for _, p := range payloads {
		_, err := udpConn.Write(p.Data)
		require.NoError(t, err, p.Name)
	}
	_ = udpConn.Close()

	// Tunggu flush terjadwal, lalu hentikan dengan drain.
	time.Sleep(1500 * time.Millisecond)
	receiver.Stop()
	batcher.Stop(context.Background())

	// --- Assert per tabel ---
	assertCH := func(query string) string {
		var v string
		require.NoError(t, rawConn.QueryRow(ctx, query).Scan(&v))
		return strings.TrimSpace(v)
	}
	eq := func(query, want, msg string) {
		got := assertCH(query)
		assert.Equal(t, want, got, "%s | query=%s", msg, query)
	}

	total := len(payloads)
	eq("SELECT toString(count()) FROM fortigate_syslog.fgt_logs_raw", strconv.Itoa(total), "semua log valid masuk raw")

	// Anti double-count: start(0) + interim-zero(0) + interim-delta(500) + close(1000) + close-no-identity(700) -> 2200.
	eq("SELECT toString(sum(sent_bytes)) FROM fortigate_syslog.agg_traffic_bandwidth_1m", "2200", "bandwidth 1m anti double-count")
	eq("SELECT toString(sum(rcvd_bytes)) FROM fortigate_syslog.agg_traffic_bandwidth_1m", "3400", "bandwidth 1m rcvd (2000 close + 600 interim-delta + 800 no-identity)")
	eq("SELECT toString(sum(closed_cnt)) FROM fortigate_syslog.agg_traffic_bandwidth_1m", "2", "closed_cnt hanya close + close-no-identity (bukan start/interim)")
	eq("SELECT toString(sumMerge(sent_bytes)) FROM fortigate_syslog.agg_traffic_talkers_5m", "2200", "talkers AggregatingMergeTree")
	eq("SELECT toString(count()) FROM system.tables WHERE database='fortigate_syslog' AND engine='MaterializedView'", "7", "7 MV terdaftar")

	// Device health CPS dari setuprate.
	eq("SELECT toString(setup_rate_cps) FROM fortigate_syslog.fgt_device_health WHERE setup_rate_cps > 0", "777", "CPS valid dari perf-stat")
	eq("SELECT toString(count()) FROM fortigate_syslog.fgt_device_health", "2", "perf-stat + conserve-enter")

	// Config audit: 1 valid + 1 malformed, changes terisi, parse_ok sesuai.
	eq("SELECT toString(count()) FROM fortigate_syslog.fgt_config_audit", "2", "kedua event config masuk audit")
	eq("SELECT toString(cfgattr_parse_ok) FROM fortigate_syslog.fgt_config_audit WHERE cfgobj='10'", "1", "cfgattr valid parse_ok=1")
	eq("SELECT toString(cfgattr_parse_ok) FROM fortigate_syslog.fgt_config_audit WHERE cfgobj='11'", "0", "cfgattr malformed parse_ok=0")
	eq("SELECT toString(count()) FROM fortigate_syslog.fgt_config_audit WHERE has(changes.attr, 'ip6-addr')", "1", "changes.attr berisi ip6-addr")

	// dim policies dari firewall.policy (kedua event, cfgobj 10 dan 11).
	eq("SELECT toString(count()) FROM fortigate_syslog.dim_firewall_policies", "2", "dim policies tersinkron")

	// Modul lain terisi.
	eq("SELECT toString(count()) FROM fortigate_syslog.fgt_utm_events", "3", "UTM ips+webfilter+dns")
	eq("SELECT toString(count()) FROM fortigate_syslog.fgt_vpn_auth_events", "1", "VPN terisi")
	eq("SELECT toString(count()) FROM fortigate_syslog.fgt_sdwan_sla", "1", "SD-WAN terisi")

	// Regresi endpoint-trace: traffic tanpa MAC/user tetap masuk history IP.
	eq("SELECT toString(count()) FROM fortigate_syslog.agg_ip_mac_user_history WHERE srcip = toIPv4('10.10.20.99')", "1", "endpoint tanpa identitas masuk agg_ip_mac_user_history")
	eq("SELECT toString(sumMerge(closed_cnt)) FROM fortigate_syslog.agg_ip_mac_user_history WHERE srcip = toIPv4('10.10.20.99')", "1", "endpoint tanpa identitas terhitung sesi selesai")
	eq("SELECT toString(sumMerge(total_bytes)) FROM fortigate_syslog.agg_ip_mac_user_history WHERE srcip = toIPv4('10.10.20.99')", "1500", "endpoint tanpa identitas terhitung volume")

	// dim_devices dedup: semua templat dari (FG01,root) -> tepat 1 baris.
	eq("SELECT toString(count()) FROM fortigate_syslog.dim_devices", "1", "dim_devices dedup per (devid,vd)")

	// Metrik cfgattr error tercatat (malformed).
	body := scrapeMetrics(t, m)
	assert.Contains(t, body, "fgt_cfgattr_parse_errors_total 1", "metrik cfgattr error = 1")

	// PolUUID + MAC normalization di raw.
	eq("SELECT toString(poluuid) FROM fortigate_syslog.fgt_logs_raw WHERE logid='0000000013'", "123e4567-e89b-12d3-a456-426614174000", "poluuid ter-parse")
	eq("SELECT toString(srcmac) FROM fortigate_syslog.fgt_logs_raw WHERE logid='0000000013'", "aa:bb:cc:dd:ee:ff", "MAC lowercase FixedString(17)")

	fmt.Fprintf(os.Stderr, "E2E OK: %d paket -> raw=%s bandwidth=%s\n", total,
		assertCH("SELECT toString(count()) FROM fortigate_syslog.fgt_logs_raw"),
		assertCH("SELECT toString(sum(sent_bytes)) FROM fortigate_syslog.agg_traffic_bandwidth_1m"))
}

func scrapeMetrics(t *testing.T, m *metrics.Metrics) string {
	t.Helper()
	handler := m.Handler()
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	handler.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)
	return rec.Body.String()
}
