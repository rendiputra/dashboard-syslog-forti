package ingest

import (
	"net/netip"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDeviceCacheEmitRules(t *testing.T) {
	t.Parallel()
	ttl := 10 * time.Minute
	c := NewDeviceCache(ttl)
	now := time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC)
	src1 := netip.MustParseAddr("10.10.0.1")
	src2 := netip.MustParseAddr("10.10.0.2")

	// 1) Baru muncul -> emit
	row, emit := c.Observe("FG01", "root", "FGT-01", src1, now)
	require.True(t, emit)
	assert.Equal(t, "FG01", row.DevID)
	assert.Equal(t, "root", row.VD)
	assert.Equal(t, "FGT-01", row.DevName)
	assert.Equal(t, now, row.FirstSeen)
	assert.Equal(t, now, row.LastSeen)

	// 2) Sama persis, dalam TTL -> tidak emit (dedup, bukan per baris)
	_, emit = c.Observe("FG01", "root", "FGT-01", src1, now.Add(time.Minute))
	assert.False(t, emit)
	assert.Equal(t, 1, c.Size())

	// 3) devname berubah -> emit, version monoton naik
	row, emit = c.Observe("FG01", "root", "FGT-01-NEW", src1, now.Add(2*time.Minute))
	require.True(t, emit)
	assert.Equal(t, "FGT-01-NEW", row.DevName)
	v1 := row.Version

	// 4) src_addr berubah -> emit
	row, emit = c.Observe("FG01", "root", "FGT-01-NEW", src2, now.Add(3*time.Minute))
	require.True(t, emit)
	assert.Greater(t, row.Version, v1)

	// 5) Lewat TTL sejak emit terakhir (langkah 4 di now+3m) -> emit (heartbeat)
	row, emit = c.Observe("FG01", "root", "FGT-01-NEW", src2, now.Add(3*time.Minute+ttl+time.Minute))
	require.True(t, emit)
	assert.Equal(t, 1, c.Size())

	// 6) VDOM berbeda -> entri terpisah -> emit
	_, emit = c.Observe("FG01", "vdom1", "FGT-01-NEW", src2, now)
	require.True(t, emit)
	assert.Equal(t, 2, c.Size())
}

func TestDeviceCacheSizeGaugeIntegration(t *testing.T) {
	t.Parallel()
	c := NewDeviceCache(time.Minute)
	now := time.Now()
	c.Observe("FG01", "root", "FGT-01", netip.MustParseAddr("10.10.0.1"), now)
	assert.Equal(t, 1, c.Size())
}
