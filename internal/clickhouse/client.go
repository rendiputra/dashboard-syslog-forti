// Package clickhouse menyediakan koneksi native clickhouse-go/v2 dan
// batch inserter per tabel (PrepareBatch, compress=lz4).
package clickhouse

import (
	"context"
	"fmt"
	"time"

	cnative "github.com/ClickHouse/clickhouse-go/v2"
	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"
)

// Conn adalah subset driver.Conn native yang dipakai batcher
// (Ping + PrepareBatch). driver.Conn dari clickhouse.Open memenuhinya
// lewat adapter di Connect.
type Conn interface {
	Ping(ctx context.Context) error
	PrepareBatch(ctx context.Context, query string, opts ...driver.PrepareBatchOption) (driver.Batch, error)
}

// Batch adalah alias driver.Batch untuk keterbacaan di package ini.
type Batch = driver.Batch

// connAdapter membungkus driver.Conn asli menjadi Conn subset.
type connAdapter struct{ driver.Conn }

func (a connAdapter) PrepareBatch(ctx context.Context, query string, opts ...driver.PrepareBatchOption) (driver.Batch, error) {
	return a.Conn.PrepareBatch(ctx, query, opts...)
}

// Connect membuka koneksi native dari DSN (ParseDSN + Open, BUKAN OpenDB).
// DSN contoh: clickhouse://fgt_ingestor:pw@clickhouse:9000/fortigate_syslog?compress=lz4
func Connect(ctx context.Context, dsn string) (Conn, driver.Conn, error) {
	opts, err := cnative.ParseDSN(dsn)
	if err != nil {
		return nil, nil, fmt.Errorf("CH_DSN tidak valid: %w", err)
	}
	conn, err := cnative.Open(opts)
	if err != nil {
		return nil, nil, fmt.Errorf("buka koneksi ClickHouse: %w", err)
	}
	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := conn.Ping(pingCtx); err != nil {
		return nil, nil, fmt.Errorf("ping ClickHouse: %w", err)
	}
	return connAdapter{conn}, conn, nil
}
