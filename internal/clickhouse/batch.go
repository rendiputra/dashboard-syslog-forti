package clickhouse

import (
	"context"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/prometheus/client_golang/prometheus"
)

// Nama tabel tujuan (persis DDL Fase 1). Urutan kolom INSERT ada di rows.go.
const (
	TableLogsRaw             = "fgt_logs_raw"
	TableConfigAudit         = "fgt_config_audit"
	TableUTMEvents           = "fgt_utm_events"
	TableDeviceHealth        = "fgt_device_health"
	TableVPNAuthEvents       = "fgt_vpn_auth_events"
	TableSDWANSLA            = "fgt_sdwan_sla"
	TableDimDevices          = "dim_devices"
	TableDimFirewallPolicies = "dim_firewall_policies"
)

// Row adalah satu baris yang siap di-append ke batch tabel tertentu.
// Implementasi WAJIB menyalin data dari Record (tidak meminjam slice/map
// yang akan dikembalikan ke sync.Pool) — lihat revisi wajib use-after-put.
type Row interface {
	Append(batch Batch) error
}

// MetricsSink adalah subset metrik yang dibutuhkan batcher.
type MetricsSink interface {
	RowsInserted(table string) prometheus.Counter
	FlushErrors(table string) prometheus.Counter
	FlushDuration(table string) prometheus.Observer
	BatchQueueFull(table string) prometheus.Counter
	ObserveFlushDuration(table string, d time.Duration)
}

// Options mengatur perilaku batcher.
type Options struct {
	MaxRows       int           // flush berbasis ukuran
	FlushInterval time.Duration // flush berbasis waktu
	QueueCap      int           // kapasitas antrean per tabel
	MaxRetries    int           // percobaan ulang untuk error sementara
	RetryBase     time.Duration // backoff awal (dobel tiap percobaan)
}

// DefaultOptions memakai nilai compose Fase 1.
func DefaultOptions() Options {
	return Options{
		MaxRows:       15000,
		FlushInterval: time.Second,
		QueueCap:      30000,
		MaxRetries:    3,
		RetryBase:     100 * time.Millisecond,
	}
}

type tableQueue struct {
	name string
	ch   chan Row
}

// Batcher menulis baris ke ClickHouse per tabel dengan flush
// ukuran/waktu/drain. Submit tidak pernah blocking.
type Batcher struct {
	conn    Conn
	metrics MetricsSink
	opts    Options

	mu     sync.Mutex
	queues map[string]*tableQueue
	wg     sync.WaitGroup
	stopCh chan struct{}
	doneCh chan struct{}
	once   sync.Once
}

// NewBatcher membuat batcher atas conn dengan opsi diberikan.
func NewBatcher(conn Conn, metrics MetricsSink, opts Options) *Batcher {
	if opts.MaxRows <= 0 {
		opts.MaxRows = 15000
	}
	if opts.FlushInterval <= 0 {
		opts.FlushInterval = time.Second
	}
	if opts.QueueCap <= 0 {
		opts.QueueCap = 30000
	}
	if opts.RetryBase <= 0 {
		opts.RetryBase = 100 * time.Millisecond
	}
	return &Batcher{
		conn:    conn,
		metrics: metrics,
		opts:    opts,
		queues:  make(map[string]*tableQueue),
		stopCh:  make(chan struct{}),
		doneCh:  make(chan struct{}),
	}
}

// Start menjalankan satu goroutine per tabel yang sudah diketahui.
// Tabel dibuat lazy pada Submit pertama; Start harus dipanggil sebelum Submit
// pertama untuk tabel tersebut agar goroutine berjalan. Implementasi membuat
// goroutine untuk semua tabel yang disebut di SubmitRows sekali jalan via StartAll.
func (b *Batcher) Start() {
	for _, t := range allTables() {
		b.queueFor(t)
		b.wg.Add(1)
		go b.loop(t)
	}
	go func() {
		<-b.stopCh
		close(b.doneCh)
	}()
}

// queueFor mengembalikan antrean tabel (membuat bila belum ada).
// Pembuatan setelah Start tidak menjalankan loop — pemanggil harus
// memanggil Start sebelum Submit pertama setiap tabel (main melakukannya).
func (b *Batcher) queueFor(table string) *tableQueue {
	b.mu.Lock()
	defer b.mu.Unlock()
	if q, ok := b.queues[table]; ok {
		return q
	}
	q := &tableQueue{name: table, ch: make(chan Row, b.opts.QueueCap)}
	b.queues[table] = q
	return q
}

// Submit mengantrekan satu baris tanpa blocking.
// Mengembalikan false bila antrean penuh (baris ditolak, metrik naik).
func (b *Batcher) Submit(table string, row Row) bool {
	q := b.queueFor(table)
	select {
	case q.ch <- row:
		return true
	default:
		if b.metrics != nil {
			b.metrics.BatchQueueFull(table).Inc()
		}
		return false
	}
}

// Stop menghentikan semua loop setelah menguras baris yang tertunda,
// lalu menunggu selesai. Idempotent-ish: panggilan kedua langsung kembali.
func (b *Batcher) Stop(ctx context.Context) {
	b.once.Do(func() {
		close(b.stopCh)
	})
	b.wg.Wait()
	select {
	case <-b.doneCh:
	case <-ctx.Done():
	}
}

// loop adalah goroutine per tabel: kumpulkan hingga MaxRows atau ticker,
// lalu flush dengan retry. Saat stopCh tertutup, channel dikuras sekali
// lagi sebelum keluar (graceful drain).
func (b *Batcher) loop(table string) {
	defer b.wg.Done()
	q := b.queueFor(table)
	buf := make([]Row, 0, b.opts.MaxRows)
	ticker := time.NewTicker(b.opts.FlushInterval)
	defer ticker.Stop()

	for {
		select {
		case row := <-q.ch:
			buf = append(buf, row)
			if len(buf) >= b.opts.MaxRows {
				b.flush(table, buf)
				buf = buf[:0]
			}
		case <-ticker.C:
			if len(buf) > 0 {
				b.flush(table, buf)
				buf = buf[:0]
			}
		case <-b.stopCh:
			// Drain: ambil semua yang tersisa tanpa blocking.
		drain:
			for {
				select {
				case row := <-q.ch:
					buf = append(buf, row)
					if len(buf) >= b.opts.MaxRows {
						b.flush(table, buf)
						buf = buf[:0]
					}
				default:
					break drain
				}
			}
			if len(buf) > 0 {
				b.flush(table, buf)
			}
			return
		}
	}
}

// flush mengirim satu batch dengan retry terbatas + backoff.
func (b *Batcher) flush(table string, rows []Row) {
	if len(rows) == 0 {
		return
	}
	start := time.Now()
	insertSQL := InsertSQL(table)
	var lastErr error
	attempts := b.opts.MaxRetries + 1
	for attempt := 0; attempt < attempts; attempt++ {
		if attempt > 0 {
			backoff := b.opts.RetryBase << (attempt - 1)
			time.Sleep(backoff)
		}
		err := b.sendBatch(table, insertSQL, rows)
		if err == nil {
			if b.metrics != nil {
				b.metrics.RowsInserted(table).Add(float64(len(rows)))
				b.metrics.ObserveFlushDuration(table, time.Since(start))
			}
			return
		}
		lastErr = err
	}
	slog.Error("flush batch gagal permanen, baris dibuang",
		"table", table, "rows", len(rows), "error", lastErr)
	if b.metrics != nil {
		b.metrics.FlushErrors(table).Inc()
	}
}

func (b *Batcher) sendBatch(table, insertSQL string, rows []Row) error {
	batch, err := b.conn.PrepareBatch(context.Background(), insertSQL)
	if err != nil {
		return fmt.Errorf("prepare batch %s: %w", table, err)
	}
	defer batch.Close()
	for _, row := range rows {
		if err := row.Append(batch); err != nil {
			return fmt.Errorf("append baris %s: %w", table, err)
		}
	}
	if err := batch.Send(); err != nil {
		return fmt.Errorf("send batch %s: %w", table, err)
	}
	return nil
}

// allTables adalah daftar tabel yang di-flush terpisah (persis 8 tabel target).
func allTables() []string {
	return []string{
		TableLogsRaw,
		TableConfigAudit,
		TableUTMEvents,
		TableDeviceHealth,
		TableVPNAuthEvents,
		TableSDWANSLA,
		TableDimDevices,
		TableDimFirewallPolicies,
	}
}
