// Package metrics menyediakan registry Prometheus privat dan HTTP handler
// (/metrics, /healthz, /readyz) untuk fgt-ingestor. pprof hanya di-serve dari
// listener terpisah (PPROF_ADDR), tidak pernah dari server metrics.
package metrics

import (
	"net/http"
	"net/http/pprof"
	"sync/atomic"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promhttp"
)

// Metrics adalah kontainer metrik ingestor dengan registry privat.
type Metrics struct {
	PacketsReceived         prometheus.Counter
	PacketsDroppedAllowlist prometheus.Counter
	PacketsDroppedQueueFull prometheus.Counter
	ParseErrors             prometheus.Counter
	RowsInserted            *prometheus.CounterVec
	FlushErrors             *prometheus.CounterVec
	FlushDuration           *prometheus.HistogramVec
	CfgAttrErrors           prometheus.Counter
	ClockSkew               *prometheus.HistogramVec
	DeviceCacheSize         prometheus.Gauge
	BatchQueueFull          *prometheus.CounterVec

	sinkReady      atomic.Bool
	ClockSkewCount atomic.Int64
	ClockSkewAbsMs atomic.Int64
	registry       *prometheus.Registry
}

// New membuat Metrics dengan registry baru (aman untuk test paralel).
func New() *Metrics {
	reg := prometheus.NewRegistry()
	m := &Metrics{
		PacketsReceived: prometheus.NewCounter(prometheus.CounterOpts{
			Name: "fgt_packets_received_total",
			Help: "Total datagram UDP diterima.",
		}),
		PacketsDroppedAllowlist: prometheus.NewCounter(prometheus.CounterOpts{
			Name: "fgt_packets_dropped_allowlist_total",
			Help: "Total paket di-drop karena IP sumber di luar allowlist.",
		}),
		PacketsDroppedQueueFull: prometheus.NewCounter(prometheus.CounterOpts{
			Name: "fgt_packets_dropped_queue_full_total",
			Help: "Total paket di-drop karena antrean bounded penuh (reader tidak pernah block).",
		}),
		ParseErrors: prometheus.NewCounter(prometheus.CounterOpts{
			Name: "fgt_parse_errors_total",
			Help: "Total paket gagal di-parse.",
		}),
		RowsInserted: prometheus.NewCounterVec(prometheus.CounterOpts{
			Name: "fgt_rows_inserted_total",
			Help: "Total baris berhasil di-insert per tabel ClickHouse.",
		}, []string{"table"}),
		FlushErrors: prometheus.NewCounterVec(prometheus.CounterOpts{
			Name: "fgt_flush_errors_total",
			Help: "Total kegagalan flush batch permanen per tabel.",
		}, []string{"table"}),
		FlushDuration: prometheus.NewHistogramVec(prometheus.HistogramOpts{
			Name:    "fgt_flush_duration_seconds",
			Help:    "Durasi flush batch per tabel.",
			Buckets: []float64{.001, .005, .01, .025, .05, .1, .25, .5, 1, 2.5, 5},
		}, []string{"table"}),
		CfgAttrErrors: prometheus.NewCounter(prometheus.CounterOpts{
			Name: "fgt_cfgattr_parse_errors_total",
			Help: "Total kegagalan parse cfgattr (fallback cfgattr_raw).",
		}),
		ClockSkew: prometheus.NewHistogramVec(prometheus.HistogramOpts{
			Name:    "fgt_clock_skew_seconds",
			Help:    "Selisih absolut ts - ingest_ts dalam detik (indikator NTP skew / replay).",
			Buckets: []float64{.001, .01, .1, .5, 1, 5, 30, 60, 300, 3600},
		}, []string{"bucket"}),
		DeviceCacheSize: prometheus.NewGauge(prometheus.GaugeOpts{
			Name: "fgt_device_cache_entries",
			Help: "Jumlah entri cache dim_devices di memori.",
		}),
		BatchQueueFull: prometheus.NewCounterVec(prometheus.CounterOpts{
			Name: "fgt_batch_queue_full_total",
			Help: "Total submit baris yang ditolak karena antrean batcher penuh per tabel.",
		}, []string{"table"}),
		registry: reg,
	}
	reg.MustRegister(
		m.PacketsReceived, m.PacketsDroppedAllowlist, m.PacketsDroppedQueueFull,
		m.ParseErrors, m.RowsInserted, m.FlushErrors, m.FlushDuration,
		m.CfgAttrErrors, m.ClockSkew, m.DeviceCacheSize, m.BatchQueueFull,
	)
	return m
}

// IncRowsInserted menambahkan jumlah baris ter-insert untuk satu tabel.
func (m *Metrics) IncRowsInserted(table string, n int) {
	m.RowsInserted.WithLabelValues(table).Add(float64(n))
}

// IncFlushError mencatat satu kegagalan flush permanen untuk satu tabel.
func (m *Metrics) IncFlushError(table string) {
	m.FlushErrors.WithLabelValues(table).Inc()
}

// IncBatchQueueFull mencatat satu submit yang ditolak antrean penuh.
func (m *Metrics) IncBatchQueueFull(table string) {
	m.BatchQueueFull.WithLabelValues(table).Inc()
}

// ObserveFlushDuration mencatat durasi satu flush batch untuk satu tabel.
func (m *Metrics) ObserveFlushDuration(table string, d time.Duration) {
	m.FlushDuration.WithLabelValues(table).Observe(d.Seconds())
}

// ObserveClockSkew mencatat drift dalam milidetik (ts - ingest_ts).
func (m *Metrics) ObserveClockSkew(skewMs int64) {
	absMs := skewMs
	if absMs < 0 {
		absMs = -absMs
	}
	m.ClockSkewCount.Add(1)
	m.ClockSkewAbsMs.Add(absMs)
	bucket := "le_1s"
	switch {
	case absMs <= 1000:
		bucket = "le_1s"
	case absMs <= 5000:
		bucket = "le_5s"
	default:
		bucket = "gt_5s"
	}
	m.ClockSkew.WithLabelValues(bucket).Observe(float64(absMs) / 1000.0)
}

// SetSinkReady menandai kesiapan sink (ClickHouse terhubung) untuk /readyz.
func (m *Metrics) SetSinkReady(ready bool) { m.sinkReady.Store(ready) }

// SinkReady melaporkan status sink saat ini.
func (m *Metrics) SinkReady() bool { return m.sinkReady.Load() }

// Handler adalah HTTP handler untuk METRICS_ADDR.
func (m *Metrics) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.Handle("/metrics", promhttp.HandlerFor(m.registry, promhttp.HandlerOpts{DisableCompression: true}))
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("/readyz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		if !m.sinkReady.Load() {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte("not ready\n"))
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ready\n"))
	})
	return mux
}

// PProfHandler mengembalikan mux pprof untuk listener terpisah (PPROF_ADDR).
// Sengaja TIDAK menggunakan http.DefaultServeMux agar profil tidak bocor ke
// server metrics.
func (m *Metrics) PProfHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/debug/pprof/", pprof.Index)
	mux.HandleFunc("/debug/pprof/cmdline", pprof.Cmdline)
	mux.HandleFunc("/debug/pprof/profile", pprof.Profile)
	mux.HandleFunc("/debug/pprof/symbol", pprof.Symbol)
	mux.HandleFunc("/debug/pprof/trace", pprof.Trace)
	return mux
}

// StartMetrics menjalankan server metrics pada addr; berhenti saat ctx done
// (pemanggil menutup dengan graceful shutdown terpisah bila perlu).
func (m *Metrics) StartMetrics(addr string) *http.Server {
	srv := &http.Server{
		Addr:              addr,
		Handler:           m.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
	}
	go func() {
		_ = srv.ListenAndServe()
	}()
	return srv
}

// StartPProf menjalankan server pprof terisolasi pada addr.
func (m *Metrics) StartPProf(addr string) *http.Server {
	srv := &http.Server{
		Addr:              addr,
		Handler:           m.PProfHandler(),
		ReadHeaderTimeout: 5 * time.Second,
	}
	go func() {
		_ = srv.ListenAndServe()
	}()
	return srv
}
