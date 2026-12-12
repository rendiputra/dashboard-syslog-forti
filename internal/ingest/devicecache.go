// Package ingest berisi UDP receiver, worker pool, routing multi-tabel,
// dan in-memory cache dim_devices.
package ingest

import (
	"net/netip"
	"strconv"
	"sync"
	"time"

	"dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/syslog"
)

type deviceKey struct{ devid, vd string }

type deviceEntry struct {
	devname   string
	srcAddr   netip.Addr
	firstSeen time.Time
	lastSeen  time.Time
	version   uint64
	emitAt    time.Time // waktu terakhir emit (heartbeat)
}

// DeviceCache menyimpan state (devid, vd) di memori.
// Emit baris dim_devices hanya saat: baru muncul, devname/src_addr berubah,
// atau melewati TTL sejak emit terakhir. Tidak pernah per baris log.
type DeviceCache struct {
	mu      sync.Mutex
	ttl     time.Duration
	entries map[deviceKey]*deviceEntry
}

// NewDeviceCache membuat cache dengan TTL heartbeat diberikan.
func NewDeviceCache(ttl time.Duration) *DeviceCache {
	if ttl <= 0 {
		ttl = 10 * time.Minute
	}
	return &DeviceCache{ttl: ttl, entries: make(map[deviceKey]*deviceEntry)}
}

// Observe mencatat satu observasi log dan memutuskan emit dim_devices.
// Mengembalikan (baris, true) bila harus di-emit ke batcher dim_devices.
//
// version = nanodetik epoch ingest terakhir (monoton untuk baris yang sama),
// sehingga ReplacingMergeTree(version) selalu memilih baris terbaru.
func (c *DeviceCache) Observe(devid, vd, devname string, src netip.Addr, now time.Time) (clickhouse.DimDeviceRow, bool) {
	if devid == "" {
		return clickhouse.DimDeviceRow{}, false
	}
	key := deviceKey{devid, vd}
	version := uint64(now.UnixNano())

	c.mu.Lock()
	defer c.mu.Unlock()

	e, ok := c.entries[key]
	if !ok {
		e = &deviceEntry{
			devname: devname, srcAddr: src,
			firstSeen: now, lastSeen: now, version: version, emitAt: now,
		}
		c.entries[key] = e
		return c.row(key, e), true
	}

	changed := e.devname != devname || e.srcAddr != src
	e.devname = devname
	e.srcAddr = src
	e.lastSeen = now
	if version > e.version {
		e.version = version
	}

	if changed || now.Sub(e.emitAt) >= c.ttl {
		e.emitAt = now
		return c.row(key, e), true
	}
	return clickhouse.DimDeviceRow{}, false
}

func (c *DeviceCache) row(key deviceKey, e *deviceEntry) clickhouse.DimDeviceRow {
	return clickhouse.DimDeviceRow{
		DevID: key.devid, VD: key.vd, DevName: e.devname,
		SrcAddr: e.srcAddr, FirstSeen: e.firstSeen, LastSeen: e.lastSeen, Version: e.version,
	}
}

// Size mengembalikan jumlah entri cache saat ini (untuk gauge metrik).
func (c *DeviceCache) Size() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.entries)
}

// parsePolicyID mem-parse policyid dari cfgobj FortiOS (numerik) atau
// dari nilai atribut policyid. Mengembalikan 0 bila tidak ter-parse.
func parsePolicyID(cfgobj string, parsed syslog.CfgAttr) uint32 {
	if cfgobj != "" {
		if n, err := strconv.ParseUint(cfgobj, 10, 32); err == nil {
			return uint32(n)
		}
	}
	for i, a := range parsed.Attr {
		if a == "policyid" && i < len(parsed.New) && parsed.New[i] != "" {
			if n, err := strconv.ParseUint(parsed.New[i], 10, 32); err == nil {
				return uint32(n)
			}
		}
	}
	return 0
}
