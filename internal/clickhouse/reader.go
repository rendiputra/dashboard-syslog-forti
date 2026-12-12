// Package clickhouse untuk fgt-api: koneksi native read-only (fgt_reader)
// dan query builder anti-FINAL dengan parameter binding.
// Package ini berbagi namespace dengan batcher ingestor (Fase 2) —
// file Fase 2 (client/batch/rows) tidak diubah di Fase 3.
package clickhouse

import (
	"context"
	"fmt"
	"time"

	cnative "github.com/ClickHouse/clickhouse-go/v2"
	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"
)

// ConnectReadOnly membuka koneksi native khusus baca dari DSN fgt_reader.
// Memakai ParseDSN + Open (bukan OpenDB) agar konsisten dengan ingestor.
func ConnectReadOnly(ctx context.Context, dsn string) (driver.Conn, error) {
	opts, err := cnative.ParseDSN(dsn)
	if err != nil {
		return nil, fmt.Errorf("CH_DSN tidak valid: %w", err)
	}
	conn, err := cnative.Open(opts)
	if err != nil {
		return nil, fmt.Errorf("buka koneksi ClickHouse: %w", err)
	}
	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := conn.Ping(pingCtx); err != nil {
		return nil, fmt.Errorf("ping ClickHouse (fgt_reader): %w", err)
	}
	return conn, nil
}
