package ingest

import (
	"context"
	"fmt"
	"log/slog"
	"net"
	"net/netip"
	"sync"
	"time"

	"golang.org/x/net/ipv4"

	"dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/config"
	"dashboard-syslogd-forti/internal/metrics"
	"dashboard-syslogd-forti/internal/syslog"
)

// Sink adalah tujuan baris (clickhouse.Batcher di produksi).
type Sink interface {
	Submit(table string, row clickhouse.Row) bool
}

const (
	// packetBufSize: buffer datagram pooled. 8192 B agar payload cfgattr/URL panjang tidak terpotong.
	packetBufSize = 8192
	// queuePerWorker: kapasitas channel per parser worker.
	queuePerWorker = 512
)

// Packet adalah satu datagram yang menunggu diparse worker.
type Packet struct {
	data []byte
	n    int // panjang datagram.valid (<= len(data))
	src  netip.Addr
}

// Receiver adalah UDP receiver single-socket dengan ReadBatch.
type Receiver struct {
	cfg     *config.Config
	metrics *metrics.Metrics
	sink    Sink
	cache   *DeviceCache

	conn       *net.UDPConn
	pconn      *ipv4.PacketConn
	addr       string
	packets    chan *Packet
	stopCh     chan struct{}
	doneCh     chan struct{}
	readerDone chan struct{}
	workersW   sync.WaitGroup
	started    bool
}

var packetPool = sync.Pool{
	New: func() any { return &Packet{data: make([]byte, packetBufSize)} },
}

// NewReceiver membuat receiver; panggil Start untuk menjalankan.
func NewReceiver(cfg *config.Config, m *metrics.Metrics, sink Sink) *Receiver {
	if cfg.UDPReadBatchSize <= 0 {
		cfg.UDPReadBatchSize = 128
	}
	if cfg.ParserWorkers <= 0 {
		cfg.ParserWorkers = 8
	}
	return &Receiver{
		cfg:        cfg,
		metrics:    m,
		sink:       sink,
		cache:      NewDeviceCache(cfg.DeviceCacheTTL),
		packets:    make(chan *Packet, cfg.ParserWorkers*queuePerWorker),
		stopCh:     make(chan struct{}),
		doneCh:     make(chan struct{}),
		readerDone: make(chan struct{}),
	}
}

// Addr mengembalikan alamat listen aktual (untuk test dengan port :0).
func (r *Receiver) Addr() string {
	if r.conn != nil {
		return r.conn.LocalAddr().String()
	}
	return r.cfg.SyslogUDPAddr
}

// Start membuka socket, meng-set buffer, dan menjalankan reader+workers.
// Kegagalan SetReadBuffer hanya warning (dev macOS), bukan fatal (A7).
func (r *Receiver) Start(ctx context.Context) error {
	udpAddr, err := net.ResolveUDPAddr("udp4", r.cfg.SyslogUDPAddr)
	if err != nil {
		return fmt.Errorf("resolve %s: %w", r.cfg.SyslogUDPAddr, err)
	}
	conn, err := net.ListenUDP("udp4", udpAddr)
	if err != nil {
		return fmt.Errorf("listen UDP %s: %w", r.cfg.SyslogUDPAddr, err)
	}
	r.conn = conn
	r.pconn = ipv4.NewPacketConn(conn)
	r.started = true

	bufMB := r.cfg.UDPReadBufferMB
	if bufMB <= 0 {
		bufMB = 32
	}
	if err := conn.SetReadBuffer(bufMB * 1024 * 1024); err != nil {
		slog.Warn("SetReadBuffer gagal (kernel membatasi), lanjut tanpa fatal",
			"mb", bufMB, "error", err)
	}

	for i := 0; i < r.cfg.ParserWorkers; i++ {
		r.workersW.Add(1)
		go r.worker()
	}
	go func() {
		defer close(r.readerDone)
		r.reader(ctx)
	}()
	go func() {
		<-r.stopCh
		_ = conn.Close()
		close(r.doneCh)
	}()
	return nil
}

// Stop menghentikan reader, menguras channel, menunggu worker selesai.
// Urutan penting: reader berhenti mengirim SEBELUM channel ditutup,
// jika tidak terjadi send-on-closed-channel / data race.
func (r *Receiver) Stop() {
	if !r.started {
		return
	}
	close(r.stopCh)
	<-r.doneCh // conn ditutup -> ReadBatch error -> reader keluar
	<-r.readerDone
	close(r.packets)
	r.workersW.Wait()
	r.started = false
}

func (r *Receiver) reader(ctx context.Context) {
	msgs := make([]ipv4.Message, r.cfg.UDPReadBatchSize)
	bufs := make([]*Packet, len(msgs))
	for i := range msgs {
		bufs[i] = packetPool.Get().(*Packet)
		msgs[i].Buffers = [][]byte{bufs[i].data}
		msgs[i].OOB = make([]byte, 8192)
		msgs[i].Addr = &net.UDPAddr{}
	}

	run := true
	for run {
		select {
		case <-r.stopCh:
			run = false
		case <-ctx.Done():
			run = false
		default:
		}
		if !run {
			break
		}
		n, err := r.pconn.ReadBatch(msgs, 0)
		if err != nil {
			select {
			case <-r.stopCh:
				return
			default:
			}
			continue
		}
		for i := 0; i < n; i++ {
			msg := &msgs[i]
			srcAddr, ok := addrFromUDP(msg.Addr)
			if !ok {
				r.metrics.PacketsDroppedAllowlist.Inc()
				continue
			}
			if !r.cfg.Allowed(srcAddr) {
				r.metrics.PacketsDroppedAllowlist.Inc()
				continue
			}
			r.metrics.PacketsReceived.Inc()
			pkt := bufs[i]
			pkt.src = srcAddr
			pkt.n = msg.N
			select {
			case r.packets <- pkt:
				// Ambil packet baru untuk slot ini di iterasi berikut (reuse via pool di worker Put).
				bufs[i] = packetPool.Get().(*Packet)
				msgs[i].Buffers = [][]byte{bufs[i].data}
			default:
				r.metrics.PacketsDroppedQueueFull.Inc()
				// bufs[i] tetap milik reader untuk dipakai ulang.
			}
		}
	}
	// Kembalikan packet yang belum terpakai.
	for _, p := range bufs {
		if p != nil {
			packetPool.Put(p)
		}
	}
}

func addrFromUDP(a net.Addr) (netip.Addr, bool) {
	ua, ok := a.(*net.UDPAddr)
	if !ok || ua.IP == nil {
		return netip.Addr{}, false
	}
	ip, ok := netip.AddrFromSlice(ua.IP)
	if !ok {
		return netip.Addr{}, false
	}
	return ip.Unmap(), true
}

func (r *Receiver) worker() {
	defer r.workersW.Done()
	for pkt := range r.packets {
		r.handle(pkt)
	}
}

func (r *Receiver) handle(pkt *Packet) {
	defer packetPool.Put(pkt)
	ingestTS := time.Now().UTC()
	rec := syslog.GetRecord()
	defer syslog.PutRecord(rec)

	if err := syslog.Parse(pkt.data[:pkt.n], pkt.src, ingestTS, rec); err != nil {
		r.metrics.ParseErrors.Inc()
		return
	}
	// STORE_RAW_LOG=false: hanya kosongkan raw_log, baris tetap ditulis (A1).
	if !r.cfg.StoreRawLog {
		rec.RawLog = ""
	}

	// Clock skew observability.
	skewMs := rec.TS.Sub(rec.IngestTS).Milliseconds()
	r.metrics.ObserveClockSkew(skewMs)

	// Config audit: parse cfgattr sebelum routing row.
	isAudit := syslog.IsConfigAudit(rec.LogID)
	if isAudit {
		PrepareConfigAudit(rec)
		if !rec.CfgAttrParseOK {
			r.metrics.CfgAttrErrors.Inc()
		}
	} else if _, enter := syslog.IsCLIConserveEvent(rec.LogID); rec.LogID != "" {
		// Transisi conserve muncul sebagai device_health; set flag di sini juga.
		if rec.LogID == "0100022011" || rec.LogID == "0100022012" {
			_ = enter
			PrepareConfigAudit(rec) // set conserve dari transisi
		}
	}

	// Device cache -> dim_devices (dedup, bukan per baris).
	if dimRow, emit := r.cache.Observe(rec.DevID, rec.VD, rec.DevName, rec.SrcAddr, ingestTS); emit {
		r.sink.Submit(clickhouse.TableDimDevices, dimRow)
	}
	r.metrics.DeviceCacheSize.Set(float64(r.cache.Size()))

	// Routing multi-tabel. Setiap Row meng-clone Record (aman dari pool).
	for _, table := range Route(rec) {
		var row clickhouse.Row
		switch table {
		case clickhouse.TableLogsRaw:
			row = clickhouse.RowRaw(rec)
		case clickhouse.TableConfigAudit:
			row = clickhouse.RowConfigAudit(rec)
		case clickhouse.TableUTMEvents:
			row = clickhouse.RowUTM(rec)
		case clickhouse.TableDeviceHealth:
			row = clickhouse.RowDeviceHealth(rec)
		case clickhouse.TableVPNAuthEvents:
			row = clickhouse.RowVPNAuth(rec)
		case clickhouse.TableSDWANSLA:
			row = clickhouse.RowSDWAN(rec)
		default:
			continue
		}
		r.sink.Submit(table, row)
	}

	// Sinkronisasi pasif dim_firewall_policies untuk cfgpath firewall.policy.
	if isAudit {
		if prow, ok := DimPolicyFromConfig(rec); ok {
			r.sink.Submit(clickhouse.TableDimFirewallPolicies, prow)
		}
	}
}
