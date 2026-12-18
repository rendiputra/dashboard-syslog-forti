// Command fgt-api: REST API read-only ke ClickHouse (fgt_reader) dan
// read/write ke PostgreSQL. Tidak mengakses FortiGate secara langsung.
package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"dashboard-syslogd-forti/internal/api/auth"
	"dashboard-syslogd-forti/internal/api/handlers"
	chstate "dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/config"
	"dashboard-syslogd-forti/internal/geoip"
	"dashboard-syslogd-forti/internal/postgres"
)

func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stderr, nil)))
	if err := run(); err != nil {
		slog.Error("fgt-api berhenti dengan error", "error", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.LoadAPI()
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pg, err := postgres.Connect(ctx, cfg.PGDSN)
	if err != nil {
		return err
	}
	defer pg.Close()

	// Bootstrap admin pertama (hanya bila tabel users kosong).
	if cfg.BootstrapUser != "" && cfg.BootstrapPassword != "" {
		hash, err := auth.HashPassword(cfg.BootstrapPassword)
		if err != nil {
			return err
		}
		created, err := postgres.BootstrapAdmin(ctx, pg, cfg.BootstrapUser, hash)
		if err != nil {
			return err
		}
		if created {
			slog.Info("bootstrap admin dibuat", "username", cfg.BootstrapUser)
		}
	}

	conn, err := chstate.ConnectReadOnly(ctx, cfg.CHDSN)
	if err != nil {
		return err
	}

	city, cityOK := geoip.OpenCity(cfg.GeoIPPath)
	if !cityOK {
		slog.Warn("GeoIP city database unavailable; city coordinates akan null, country ISO tetap jalan",
			"geoip_city_available", false,
			"expected_path", cfg.GeoIPPath)
	} else {
		slog.Info("GeoIP city database ready",
			"geoip_city_available", true,
			"path", city.Path(),
			"database_type", city.DatabaseType(),
			"build_time", city.BuildEpoch().Format(time.RFC3339))
	}
	defer city.Close()

	jwtSvc := auth.New(cfg.JWTSecret, 60*time.Minute)
	srv := handlers.NewServer(handlers.ServerDeps{
		Config: cfg, JWT: jwtSvc, Users: pg, Meta: pg, Audit: pg, CH: conn, City: city,
		Version: "phase3",
	})

	httpSrv := &http.Server{
		Addr:              cfg.ListenAddr,
		Handler:           srv.Router(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		slog.Info("fgt-api berjalan", "addr", cfg.ListenAddr, "geoip_city", cityOK)
		errCh <- httpSrv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		if err != nil && err != http.ErrServerClosed {
			return err
		}
		return nil
	case <-ctx.Done():
		slog.Info("menerima sinyal shutdown, menutup server...")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return httpSrv.Shutdown(shutdownCtx)
	}
}
