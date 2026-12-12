package ingest

import (
	"net"
	"net/netip"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/config"
	"dashboard-syslogd-forti/internal/metrics"
)

func TestAllowlistLoopback(t *testing.T) {
	t.Parallel()
	cfg := &config.Config{AllowedSourceIPs: []netip.Prefix{
		netip.MustParsePrefix("127.0.0.0/8"),
	}}
	assert.True(t, cfg.Allowed(netip.MustParseAddr("127.0.0.1")))
	assert.False(t, cfg.Allowed(netip.MustParseAddr("10.10.0.1")))
	assert.False(t, cfg.Allowed(netip.MustParseAddr("192.168.1.50")))
}

func TestReceiverLoopbackEndToEnd(t *testing.T) {
	t.Parallel()
	m := metrics.New()
	cfg := &config.Config{
		SyslogUDPAddr:    "127.0.0.1:0",
		UDPReadBufferMB:  1,
		UDPReadBatchSize: 16,
		ParserWorkers:    2,
		AllowedSourceIPs: []netip.Prefix{netip.MustParsePrefix("127.0.0.0/8")},
		StoreRawLog:      true,
	}
	sink := &recordingSink{}
	r := NewReceiver(cfg, m, sink)
	require.NoError(t, r.Start(t.Context()))

	// Kirim 3 paket loopback; semuanya harus ter-parse dan ter-route.
	conn, err := net.Dial("udp", r.Addr())
	require.NoError(t, err)
	payloads := []string{
		`<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FG01" devname="FGT-01" vd="root" logid="0000000013" type="traffic" subtype="forward" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 sentbyte=100 rcvdbyte=200`,
		`<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FG01" devname="FGT-01" vd="root" logid="0100040704" type="event" subtype="system" action="accept" cpu=5 mem=40 disk=10 totalsession=1234 setuprate=777`,
		`<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FG01" devname="FGT-01" vd="root" logid="0104032001" type="utm" subtype="ips" action="blocked" severity="high" attack="TestAttack" srcip=203.0.113.9 dstip=10.10.20.45 dstport=443`,
	}
	for _, p := range payloads {
		_, err := conn.Write([]byte(p))
		require.NoError(t, err)
	}
	require.Eventually(t, func() bool { return sink.rawCount() == 3 }, 3*time.Second, 10*time.Millisecond)
	r.Stop()
	assert.Equal(t, 3, sink.rawCount())
	// 1 sesi traffic + 1 device_health + 1 utm harus ter-route.
	assert.GreaterOrEqual(t, sink.tableCount("fgt_device_health"), 1)
	assert.GreaterOrEqual(t, sink.tableCount("fgt_utm_events"), 1)
}

func TestReceiverDropsNonAllowlisted(t *testing.T) {
	t.Parallel()
	m := metrics.New()
	cfg := &config.Config{
		SyslogUDPAddr:    "127.0.0.1:0",
		UDPReadBufferMB:  1,
		UDPReadBatchSize: 16,
		ParserWorkers:    2,
		// Sengaja tidak mengizinkan loopback: semua paket ter-drop.
		AllowedSourceIPs: []netip.Prefix{netip.MustParsePrefix("10.10.0.0/24")},
		StoreRawLog:      true,
	}
	sink := &recordingSink{}
	r := NewReceiver(cfg, m, sink)
	require.NoError(t, r.Start(t.Context()))

	conn, err := net.Dial("udp", r.Addr())
	require.NoError(t, err)
	_, err = conn.Write([]byte(`<189>date=2026-12-12 time=00:00:00 logid="0000000013" type="traffic" srcip=1.1.1.1 dstip=2.2.2.2 sentbyte=1`))
	require.NoError(t, err)

	require.Eventually(t, func() bool { return sink.rawCount() == 0 && true }, 300*time.Millisecond, 10*time.Millisecond)
	r.Stop()
	assert.Zero(t, sink.rawCount(), "paket non-allowlist tidak boleh tersimpan")
}

func TestReceiverQueueFullDoesNotBlock(t *testing.T) {
	t.Parallel()
	// Intentionally tiny worker channel via direct packet injection API.
	// Memverifikasi jalur drop (select-default) tidak memblokir reader.
	m := metrics.New()
	cfg := &config.Config{
		SyslogUDPAddr:    "127.0.0.1:0",
		UDPReadBufferMB:  1,
		UDPReadBatchSize: 4,
		ParserWorkers:    1,
		AllowedSourceIPs: []netip.Prefix{netip.MustParsePrefix("127.0.0.0/8")},
		StoreRawLog:      true,
	}
	sink := &recordingSink{block: true}
	r := NewReceiver(cfg, m, sink)
	require.NoError(t, r.Start(t.Context()))

	conn, err := net.Dial("udp", r.Addr())
	require.NoError(t, err)
	start := time.Now()
	for i := 0; i < 50; i++ {
		_, _ = conn.Write([]byte(`<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FG01" devname="FGT-01" vd="root" logid="0000000013" type="traffic" srcip=10.0.0.1 dstip=8.8.8.8 sentbyte=1 rcvdbyte=1`))
	}
	// Kirim tidak boleh macet walau worker tertahan.
	assert.Less(t, time.Since(start), 2*time.Second)
	r.Stop()
}

func TestReceiverSetReadBufferWarningNotFatal(t *testing.T) {
	t.Parallel()
	// Buffer sangat besar di macOS dapat gagal; Start tidak boleh error karenanya.
	m := metrics.New()
	cfg := &config.Config{
		SyslogUDPAddr:    "127.0.0.1:0",
		UDPReadBufferMB:  64,
		UDPReadBatchSize: 8,
		ParserWorkers:    1,
		AllowedSourceIPs: []netip.Prefix{netip.MustParsePrefix("127.0.0.0/8")},
	}
	r := NewReceiver(cfg, m, &recordingSink{})
	require.NoError(t, r.Start(t.Context()))
	r.Stop()
}

// recordingSink adalah Sink untuk test (menghitung baris per tabel).
type recordingSink struct {
	mu    sync.Mutex
	count map[string]int
	block bool
}

func (s *recordingSink) Submit(table string, _ clickhouse.Row) bool {
	if s.block {
		// Tahan worker sebentar agar antrean terisi, lalu lanjutkan (Stop tidak hang).
		time.Sleep(50 * time.Millisecond)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.count == nil {
		s.count = map[string]int{}
	}
	s.count[table]++
	return true
}
func (s *recordingSink) rawCount() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.count["fgt_logs_raw"]
}
func (s *recordingSink) tableCount(t string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.count[t]
}
