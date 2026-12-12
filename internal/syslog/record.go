// Package syslog berisi parser FortiOS native `default` (Key-Value) yang
// single-pass dan low-alloc, serta normalisasi field untuk ClickHouse.
package syslog

import (
	"net/netip"
	"sync"
	"time"
)

// Record adalah satu baris log FortiGate yang sudah dinormalisasi.
// Field mengikuti kolom tabel fgt_logs_raw (DDL Fase 1). String mengacu ke
// salinan aman (bukan slice buffer UDP) kecuali Extra yang di-clone saat reset.
// TIDAK PERNAH menyimpan referensi ke buffer datagram yang dikembalikan ke pool:
// parser menyalin nilai string; lihat Parse.
type Record struct {
	TS        time.Time
	IngestTS  time.Time
	Eventtime uint64
	TZ        string
	SrcAddr   netip.Addr

	DevID   string
	DevName string
	VD      string

	LogID     string
	Type      string
	Subtype   string
	Level     string
	Action    string
	UTMAction string

	SessionID    uint64
	SrcIP        netip.Addr
	SrcPort      uint16
	SrcIntf      string
	SrcIntfRole  string
	SrcMAC       [17]byte
	MasterSrcMAC [17]byte
	DstIP        netip.Addr
	DstPort      uint16
	DstIntf      string
	DstIntfRole  string
	DstMAC       [17]byte
	DHost        string
	Proto        uint8
	TransIP      netip.Addr
	Transport    uint16
	TranDisp     string
	VWLName      string

	PolicyID   uint32
	PolUUID    [16]byte
	PolicyName string
	Service    string
	App        string
	AppCat     string
	AppRisk    string
	User       string
	UnauthUser string
	SrcName    string
	OSName     string
	DevType    string
	HWVendor   string // dari srchwvendor
	SrcCountry string
	DstCountry string

	Duration     uint32
	SentByte     uint64
	RcvdByte     uint64
	SentDelta    uint64
	RcvdDelta    uint64
	HasDelta     bool
	HasSentDelta bool
	HasRcvdDelta bool
	EffSentByte  uint64
	EffRcvdByte  uint64
	SentPkt      uint32
	RcvdPkt      uint32
	CRScore      uint32

	Msg    string
	Extra  map[string]string
	RawLog string // diisi hanya bila STORE_RAW_LOG=true (pemanggil mengatur)

	// --- Field modul (diisi router untuk tabel khusus) ---

	// fgt_config_audit
	AdminUser      string
	UIRaw          string
	UIChannel      string
	AdminIP        netip.Addr
	IsSystemEvent  bool
	CfgPath        string
	CfgObj         string
	CfgAttrRaw     string
	CfgAttrParseOK bool
	ChangesAttr    []string
	ChangesOldVal  []string
	ChangesNewVal  []string
	CLICommand     string

	// fgt_utm_events
	Severity   string
	AttackName string
	CVE        string
	Category   string
	URL        string
	FileName   string
	Direction  string

	// fgt_device_health
	CPUPct        uint8
	MemPct        uint8
	DiskPct       uint8
	TotalSessions uint32
	SetupRateCPS  uint32
	ConserveMode  bool

	// fgt_vpn_auth_events
	TunnelType string
	TunnelName string
	UserGroup  string
	RemIP      netip.Addr
	RemCountry string
	TunnelIP   netip.Addr
	Reason     string

	// fgt_sdwan_sla
	HealthCheck  string
	Interface    string
	EventType    string
	Status       string
	LatencyMs    float32
	JitterMs     float32
	PacketLossPc float32

	// hasil parse cfgattr mentah untuk sinkronisasi dim_firewall_policies
	CfgAttrParsed CfgAttr

	// kandidat dhost sementara (tidak untuk insert; dibersihkan di finalize)
	dstName  string
	hostname string
	qname    string
	// nilai sementara eventtime/date/time/tz sebelum finalize
	evRaw   string
	dateRaw string
	timeRaw string
}

// CfgAttr adalah hasil parse cfgattr FortiOS (array sejajar).
type CfgAttr struct {
	Attr []string
	Old  []string
	New  []string
}

var recordPool = sync.Pool{
	New: func() any {
		return &Record{} // Fase 6: Extra lazy, dibuat saat unknown key pertama
	},
}

// GetRecord mengambil Record dari pool. Extra mulai nil (lazy Fase 6; aman untuk range/read).
func GetRecord() *Record {
	return recordPool.Get().(*Record)
}

// PutRecord mengembalikan Record ke pool setelah Reset.
func PutRecord(r *Record) {
	if r == nil {
		return
	}
	r.Reset()
	recordPool.Put(r)
}

// Reset mengosongkan seluruh field agar aman dipakai ulang dari pool.
func (r *Record) Reset() {
	extra := r.Extra
	*r = Record{Extra: extra}
	clear(extra)
	r.CfgAttrParseOK = true // default; parser menimpa untuk event config
}
