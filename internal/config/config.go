// Package config memuat dan memvalidasi konfigurasi ingestor dari environment.
// Nama variabel dan nilai default mengikuti docker-compose.yml Fase 1.
package config

import (
	"fmt"
	"net"
	"net/netip"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config adalah konfigurasi runtime fgt-ingestor.
type Config struct {
	SyslogUDPAddr      string
	AllowedSourceIPs   []netip.Prefix // IP tunggal dinormalisasi menjadi /32
	UDPReadBufferMB    int
	UDPReadBatchSize   int
	ParserWorkers      int
	BatchMaxRows       int
	BatchFlushInterval time.Duration
	DeviceCacheTTL     time.Duration
	CHDSN              string
	MetricsAddr        string
	PProfAddr          string
	StoreRawLog        bool
}

// Allowed reports whether addr is covered by the allowlist.
// Zero-allocation: iterates pre-parsed prefixes only.
func (c *Config) Allowed(addr netip.Addr) bool {
	for _, p := range c.AllowedSourceIPs {
		if p.Contains(addr) {
			return true
		}
	}
	return false
}

// Load membaca env, menerapkan default compose, dan memvalidasi nilai.
// Error selalu menyebut nama variabel yang bermasalah.
func Load() (*Config, error) {
	cfg := &Config{
		SyslogUDPAddr:      envOr("SYSLOG_UDP_ADDR", "0.0.0.0:5142"),
		UDPReadBufferMB:    32,
		UDPReadBatchSize:   128,
		ParserWorkers:      8,
		BatchMaxRows:       15000,
		BatchFlushInterval: time.Second,
		DeviceCacheTTL:     10 * time.Minute,
		CHDSN:              envOr("CH_DSN", "clickhouse://fgt_ingestor@127.0.0.1:9000/fortigate_syslog?compress=lz4"),
		MetricsAddr:        envOr("METRICS_ADDR", "127.0.0.1:9100"),
		PProfAddr:          envOr("PPROF_ADDR", "127.0.0.1:6060"),
		StoreRawLog:        true,
	}

	if err := parseAllowlist(&cfg.AllowedSourceIPs); err != nil {
		return nil, fmt.Errorf("ALLOWED_SOURCE_IPS: %w", err)
	}
	if err := parseIntEnv("UDP_READ_BUFFER_MB", &cfg.UDPReadBufferMB); err != nil {
		return nil, err
	}
	if err := parseIntEnv("UDP_READBATCH_SIZE", &cfg.UDPReadBatchSize); err != nil {
		return nil, err
	}
	if err := parseIntEnv("PARSER_WORKERS", &cfg.ParserWorkers); err != nil {
		return nil, err
	}
	if err := parseIntEnv("BATCH_MAX_ROWS", &cfg.BatchMaxRows); err != nil {
		return nil, err
	}
	if err := parseDurationEnv("BATCH_FLUSH_INTERVAL", &cfg.BatchFlushInterval); err != nil {
		return nil, err
	}
	if err := parseDurationEnv("DEVICE_CACHE_TTL", &cfg.DeviceCacheTTL); err != nil {
		return nil, err
	}
	if v := strings.TrimSpace(os.Getenv("STORE_RAW_LOG")); v != "" {
		b, err := strconv.ParseBool(v)
		if err != nil {
			return nil, fmt.Errorf("STORE_RAW_LOG: %q bukan boolean valid (pakai true/false): %w", v, err)
		}
		cfg.StoreRawLog = b
	}

	if err := validate(cfg); err != nil {
		return nil, err
	}
	return cfg, nil
}

func validate(cfg *Config) error {
	if err := validateHostPort("SYSLOG_UDP_ADDR", cfg.SyslogUDPAddr); err != nil {
		return err
	}
	if err := validateHostPort("METRICS_ADDR", cfg.MetricsAddr); err != nil {
		return err
	}
	if err := validateHostPort("PPROF_ADDR", cfg.PProfAddr); err != nil {
		return err
	}
	if cfg.UDPReadBufferMB <= 0 {
		return fmt.Errorf("UDP_READ_BUFFER_MB harus > 0, dapat %d", cfg.UDPReadBufferMB)
	}
	if cfg.UDPReadBatchSize <= 0 {
		return fmt.Errorf("UDP_READBATCH_SIZE harus > 0, dapat %d", cfg.UDPReadBatchSize)
	}
	if cfg.ParserWorkers <= 0 {
		return fmt.Errorf("PARSER_WORKERS harus > 0, dapat %d", cfg.ParserWorkers)
	}
	if cfg.BatchMaxRows <= 0 {
		return fmt.Errorf("BATCH_MAX_ROWS harus > 0, dapat %d", cfg.BatchMaxRows)
	}
	if cfg.BatchFlushInterval <= 0 {
		return fmt.Errorf("BATCH_FLUSH_INTERVAL harus > 0, dapat %s", cfg.BatchFlushInterval)
	}
	if cfg.DeviceCacheTTL <= 0 {
		return fmt.Errorf("DEVICE_CACHE_TTL harus > 0, dapat %s", cfg.DeviceCacheTTL)
	}
	if strings.TrimSpace(cfg.CHDSN) == "" {
		return fmt.Errorf("CH_DSN wajib diisi")
	}
	return nil
}

// validateHostPort memastikan host:port ter-parse dan port numerik 1..65535.
// net.SplitHostPort saja menerima port non-numerik sebagai string.
func validateHostPort(name, value string) error {
	_, portStr, err := net.SplitHostPort(value)
	if err != nil {
		return fmt.Errorf("%s: %q tidak valid: %w", name, value, err)
	}
	port, err := strconv.Atoi(portStr)
	if err != nil || port < 1 || port > 65535 {
		return fmt.Errorf("%s: %q port harus numerik 1..65535", name, value)
	}
	return nil
}

func envOr(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

func parseAllowlist(out *[]netip.Prefix) error {
	raw := strings.TrimSpace(os.Getenv("ALLOWED_SOURCE_IPS"))
	if raw == "" {
		raw = "10.10.0.1,10.10.0.2,10.10.0.3,10.10.0.4"
	}
	parts := strings.Split(raw, ",")
	res := make([]netip.Prefix, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if strings.Contains(p, "/") {
			prefix, err := netip.ParsePrefix(p)
			if err != nil {
				return fmt.Errorf("%q bukan CIDR valid: %w", p, err)
			}
			res = append(res, prefix.Masked())
			continue
		}
		addr, err := netip.ParseAddr(p)
		if err != nil {
			return fmt.Errorf("%q bukan IP valid: %w", p, err)
		}
		res = append(res, netip.PrefixFrom(addr, addr.BitLen()))
	}
	if len(res) == 0 {
		return fmt.Errorf("kosong setelah parsing")
	}
	*out = res
	return nil
}

func parseIntEnv(key string, dst *int) error {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return nil
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return fmt.Errorf("%s: %q bukan bilangan valid: %w", key, v, err)
	}
	*dst = n
	return nil
}

func parseDurationEnv(key string, dst *time.Duration) error {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return nil
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		return fmt.Errorf("%s: %q bukan durasi valid: %w", key, v, err)
	}
	*dst = d
	return nil
}
