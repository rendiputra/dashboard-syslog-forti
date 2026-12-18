package config

import (
	"fmt"
	"net/url"
	"os"
	"strings"
)

// APIConfig adalah konfigurasi runtime fgt-api.
// Nama variabel mengikuti docker-compose.yml (fgt-api) Fase 1.
type APIConfig struct {
	ListenAddr        string
	CHDSN             string
	PGDSN             string
	GeoIPPath         string
	JWTSecret         string
	CORSOrigins       []string
	BootstrapUser     string
	BootstrapPassword string
	PProfAddr         string // kosong = pprof mati (default API)
}

// LoadAPI membaca env fgt-api, menerapkan default compose, memvalidasi.
// Fatal bila JWT_SECRET kosong/<32 karakter, atau CH_DSN bukan user fgt_reader.
func LoadAPI() (*APIConfig, error) {
	cfg := &APIConfig{
		ListenAddr: envOr("API_LISTEN_ADDR", ":8080"),
		CHDSN:      strings.TrimSpace(os.Getenv("CH_DSN")),
		PGDSN:      envOr("PG_DSN", "postgres://fgt_app@postgres:5432/fgt_dashboard?sslmode=disable"),
		GeoIPPath:  envFirst([]string{"GEOIP_CITY_DB", "GEOIP_DB_PATH"}, "/data/geoip/GeoLite2-City.mmdb"),
		JWTSecret:  strings.TrimSpace(os.Getenv("JWT_SECRET")),
		PProfAddr:  strings.TrimSpace(os.Getenv("PPROF_ADDR")),
	}
	cfg.BootstrapUser = strings.TrimSpace(os.Getenv("BOOTSTRAP_ADMIN_USER"))
	cfg.BootstrapPassword = os.Getenv("BOOTSTRAP_ADMIN_PASSWORD")
	if raw := strings.TrimSpace(os.Getenv("CORS_ALLOWED_ORIGINS")); raw != "" {
		for _, o := range strings.Split(raw, ",") {
			if o = strings.TrimSpace(o); o != "" {
				cfg.CORSOrigins = append(cfg.CORSOrigins, o)
			}
		}
	}
	if err := cfg.validate(); err != nil {
		return nil, err
	}
	return cfg, nil
}

func envFirst(keys []string, fallback string) string {
	for _, key := range keys {
		if value := strings.TrimSpace(os.Getenv(key)); value != "" {
			return value
		}
	}
	return fallback
}

func (c *APIConfig) validate() error {
	if len(c.JWTSecret) < 32 {
		return fmt.Errorf("JWT_SECRET wajib minimal 32 karakter (dapat %d)", len(c.JWTSecret))
	}
	if c.CHDSN == "" {
		return fmt.Errorf("CH_DSN wajib diisi (akun fgt_reader)")
	}
	u, err := url.Parse(c.CHDSN)
	if err != nil || u.User == nil {
		return fmt.Errorf("CH_DSN tidak valid atau tanpa user: %w", err)
	}
	if u.User.Username() != "fgt_reader" {
		return fmt.Errorf("CH_DSN harus memakai akun fgt_reader (dapat %q); fgt-api tidak boleh memakai akun ingestor/admin", u.User.Username())
	}
	if err := validateHostPort("API_LISTEN_ADDR", c.ListenAddr); err != nil {
		return err
	}
	if c.PProfAddr != "" {
		if err := validateHostPort("PPROF_ADDR", c.PProfAddr); err != nil {
			return err
		}
	}
	if strings.TrimSpace(c.PGDSN) == "" {
		return fmt.Errorf("PG_DSN kosong")
	}
	return nil
}
