package clickhouse

import (
	"net"
	"net/netip"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"dashboard-syslogd-forti/internal/syslog"
)

// TestIP4IPv6ReturnsZero reproduksi langsung panic produksi Fase 4 di VM:
// "panic: As4 called on IPv6 address" pada rows.go:49. Alamat IPv6 valid
// harus menjadi 0.0.0.0 (kolom ClickHouse bertipe IPv4), bukan panic.
func TestIP4IPv6ReturnsZero(t *testing.T) {
	for _, s := range []string{"2001:db8::1", "fe80::1", "::1"} {
		a := netip.MustParseAddr(s)
		assert.False(t, a.Is4(), "%s harus IPv6 untuk tes ini", s)
		assert.Equal(t, net.IPv4zero, ip4(a), "IPv6 %s harus menjadi 0.0.0.0", s)
	}
}

// TestIP4IPv4Preserved: perilaku IPv4 tidak berubah oleh fix.
// ip4() mengembalikan slice 4-byte; bandingkan via String() agar tidak
// bergantung pada representasi 4-byte vs 16-byte.
func TestIP4IPv4Preserved(t *testing.T) {
	assert.Equal(t, "10.45.1.1", ip4(netip.MustParseAddr("10.45.1.1")).String())
	assert.Equal(t, "0.0.0.0", ip4(netip.MustParseAddr("0.0.0.0")).String())
}

// TestIP4InvalidReturnsZero: alamat zero/invalid tetap 0.0.0.0.
func TestIP4InvalidReturnsZero(t *testing.T) {
	assert.Equal(t, net.IPv4zero, ip4(netip.Addr{}))
}

// TestRowRawAppendIPv6NoPanic: reproduksi end-to-end tingkat baris persis
// seperti stack trace produksi (RawRow.Append -> ip4). Paket dengan
// srcip/dstip IPv6 harus bisa di-Append tanpa panic; kolom IP IPv6 menjadi
// 0.0.0.0 karena skema ClickHouse IPv4.
func TestRowRawAppendIPv6NoPanic(t *testing.T) {
	rec := syslog.GetRecord()
	defer syslog.PutRecord(rec)
	payload := []byte(`<189>date=2026-12-14 time=14:30:00 eventtime=1797433800 devid="FG100FTK23058478" vd="root" logid="0000000020" type="traffic" action="accept" srcip=2001:db8::10 dstip=2606:4700:4700::1111 sentbyte=1 rcvdbyte=2`)
	require.NoError(t, syslog.Parse(payload, mustAddrT(t), testIngestT(t), rec))
	require.True(t, rec.SrcIP.Is6()) // parser menyimpan IPv6 apa adanya
	require.True(t, rec.DstIP.Is6())

	fb := &captureBatch{}
	require.NotPanics(t, func() {
		require.NoError(t, RowRaw(rec).Append(fb))
	})
	require.Len(t, fb.rows, 1)
	// Kolom srcip/dstip pada Append RawRow harus 0.0.0.0, bukan alamat IPv6.
	// Indeks mengikuti urutan kolom InsertSQL TableLogsRaw (rows.go RawRow.Append):
	// srcip=15, dstip=21 (dstip setelah srcmac/mastersrcmac).
	srcip, ok := fb.rows[0][15].(net.IP)
	require.True(t, ok, "srcip harus net.IP, dapat %T", fb.rows[0][15])
	dstip, ok := fb.rows[0][21].(net.IP)
	require.True(t, ok, "dstip harus net.IP, dapat %T", fb.rows[0][21])
	assert.Equal(t, "0.0.0.0", srcip.String())
	assert.Equal(t, "0.0.0.0", dstip.String())
}
