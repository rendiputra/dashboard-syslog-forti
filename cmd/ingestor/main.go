// Command fgt-ingestor: UDP receiver single-socket 5142 -> parser -> ClickHouse.
// 100% passive: tidak pernah memanggil REST API FortiGate.
package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/config"
	"dashboard-syslogd-forti/internal/ingest"
	"dashboard-syslogd-forti/internal/metrics"
)

func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stderr, nil)))
	if err := run(); err != nil {
		slog.Error("fgt-ingestor berhenti dengan error", "error", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	m := metrics.New()

	conn, _, err := clickhouse.Connect(ctx, cfg.CHDSN)
	if err != nil {
		return err
	}
	m.SetSinkReady(true)

	opts := clickhouse.DefaultOptions()
	opts.MaxRows = cfg.BatchMaxRows
	opts.FlushInterval = cfg.BatchFlushInterval
	batcher := clickhouse.NewBatcher(conn, m, opts)
	batcher.Start()
	defer batcher.Stop(context.Background())

	receiver := ingest.NewReceiver(cfg, m, batcher)
	if err := receiver.Start(ctx); err != nil {
		return err
	}
	defer receiver.Stop()

	metricsSrv := m.StartMetrics(cfg.MetricsAddr)
	pprofSrv := m.StartPProf(cfg.PProfAddr)
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = metricsSrv.Shutdown(shutdownCtx)
		_ = pprofSrv.Shutdown(shutdownCtx)
	}()

	slog.Info("fgt-ingestor berjalan",
		"udp", cfg.SyslogUDPAddr, "metrics", cfg.MetricsAddr, "pprof", cfg.PProfAddr,
		"workers", cfg.ParserWorkers, "batch_rows", cfg.BatchMaxRows, "flush_interval", cfg.BatchFlushInterval.String())

	// Tunggu sinyal; urutan drain ditangani defer: receiver.Stop -> batcher.Stop.
	<-ctx.Done()
	slog.Info("menerima sinyal shutdown, menguras antrean...")

	// Beri waktu singkat agar batch terjadwal flush sebelum drain paksa.
	time.Sleep(100 * time.Millisecond)
	return nil
}
