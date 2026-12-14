package clickhouse

import (
	"fmt"
	"net"
	"net/netip"
	"time"

	"github.com/google/uuid"

	"dashboard-syslogd-forti/internal/syslog"
)

// InsertSQL mengembalikan statement INSERT dengan daftar kolom eksplisit
// (tanpa kolom ALIAS total_bytes), urutan persis DDL Fase 1.
func InsertSQL(table string) string {
	if cols, ok := insertCols[table]; ok {
		return fmt.Sprintf("INSERT INTO %s (%s)", table, cols)
	}
	return fmt.Sprintf("INSERT INTO %s", table)
}

var insertCols = map[string]string{
	TableLogsRaw: "ts, ingest_ts, eventtime, tz, src_addr, devid, devname, vd, logid, type, subtype, " +
		"level, action, utmaction, sessionid, srcip, srcport, srcintf, srcintfrole, srcmac, mastersrcmac, " +
		"dstip, dstport, dstintf, dstintfrole, dstmac, dhost, proto, transip, transport, trandisp, vwlname, " +
		"policyid, poluuid, policyname, service, app, appcat, apprisk, user, unauthuser, srcname, osname, " +
		"devtype, hw_vendor, srccountry, dstcountry, duration, sentbyte, rcvdbyte, sentdelta, rcvddelta, " +
		"has_delta, eff_sentbyte, eff_rcvdbyte, sentpkt, rcvdpkt, crscore, msg, extra, raw_log",
	TableConfigAudit: "ts, ingest_ts, src_addr, devid, devname, vd, logid, admin_user, ui_raw, ui_channel, " +
		"admin_ip, is_system_event, action, cfgpath, cfgobj, cfgattr_raw, cfgattr_parse_ok, changes.attr, " +
		"changes.old_val, changes.new_val, cli_command, msg",
	TableUTMEvents: "ts, devid, vd, subtype, severity, action, srcip, dstip, dstport, user, srccountry, " +
		"dstcountry, policyid, attack_name, cve, category, dhost, url, filename, direction, sessionid, msg",
	TableDeviceHealth: "ts, devid, devname, vd, cpu_pct, mem_pct, disk_pct, total_sessions, setup_rate_cps, conserve_mode",
	TableVPNAuthEvents: "ts, devid, vd, subtype, action, tunneltype, tunnelname, user, user_group, remip, " +
		"remcountry, tunnelip, duration, sentbyte, rcvdbyte, reason, msg",
	TableSDWANSLA:            "ts, devid, vd, healthcheck, interface, eventtype, status, latency_ms, jitter_ms, packetloss_pc, msg",
	TableDimDevices:          "devid, vd, devname, src_addr, first_seen, last_seen, version",
	TableDimFirewallPolicies: "devid, vd, policyid, poluuid, policyname, srcintf, dstintf, status, is_deleted, updated_by, updated_at, version",
}

// --- helpers konversi tipe aman untuk clickhouse-go/v2 native ---

func ip4(a netip.Addr) net.IP {
	if !a.IsValid() {
		return net.IPv4zero
	}
	if a.Is4() {
		a4 := a.As4()
		b := a4[:]
		out := make(net.IP, 4)
		copy(out, b[:])
		return out
	}
	return net.IPv4zero
}

func u8(b bool) uint8 {
	if b {
		return 1
	}
	return 0
}

func polUUID(b [16]byte) uuid.UUID {
	var u uuid.UUID
	copy(u[:], b[:])
	return u
}

func fixed17(s string) string {
	if len(s) >= 17 {
		return s[:17]
	}
	out := make([]byte, 17)
	copy(out, s)
	return string(out)
}

func macString(m [17]byte) string { return string(m[:]) }

func nonNilMap(m map[string]string) map[string]string {
	if m == nil {
		return map[string]string{}
	}
	out := make(map[string]string, len(m))
	for k, v := range m {
		out[k] = v
	}
	return out
}

func nonNilStrSlice(s []string) []string {
	if s == nil {
		return []string{}
	}
	out := make([]string, len(s))
	copy(out, s)
	return out
}

// CloneRecord menyalin Record secara aman untuk antrean batcher.
// Chio: Extra map dan slice Changes di-clone; string sudah nilai (immutable).
func CloneRecord(r *syslog.Record) *syslog.Record {
	c := *r
	c.Extra = nonNilMap(r.Extra)
	c.ChangesAttr = nonNilStrSlice(r.ChangesAttr)
	c.ChangesOldVal = nonNilStrSlice(r.ChangesOldVal)
	c.ChangesNewVal = nonNilStrSlice(r.ChangesNewVal)
	c.CfgAttrParsed.Attr = nonNilStrSlice(r.CfgAttrParsed.Attr)
	c.CfgAttrParsed.Old = nonNilStrSlice(r.CfgAttrParsed.Old)
	c.CfgAttrParsed.New = nonNilStrSlice(r.CfgAttrParsed.New)
	return &c
}

// --- Row implementations (data disalin saat konstruksi) ---

type RawRow struct{ r *syslog.Record }

func RowRaw(r *syslog.Record) Row { return RawRow{r: CloneRecord(r)} }

func (row RawRow) Append(batch Batch) error {
	r := row.r
	return batch.Append(
		r.TS, r.IngestTS, r.Eventtime, r.TZ, ip4(r.SrcAddr), r.DevID, r.DevName, r.VD,
		r.LogID, r.Type, r.Subtype, r.Level, r.Action, r.UTMAction,
		r.SessionID, ip4(r.SrcIP), uint16(r.SrcPort), r.SrcIntf, r.SrcIntfRole,
		fixed17(macString(r.SrcMAC)), fixed17(macString(r.MasterSrcMAC)),
		ip4(r.DstIP), uint16(r.DstPort), r.DstIntf, r.DstIntfRole, fixed17(macString(r.DstMAC)),
		r.DHost, r.Proto, ip4(r.TransIP), uint16(r.Transport), r.TranDisp, r.VWLName,
		uint32(r.PolicyID), polUUID(r.PolUUID), r.PolicyName, r.Service, r.App, r.AppCat, r.AppRisk,
		r.User, r.UnauthUser, r.SrcName, r.OSName, r.DevType, r.HWVendor, r.SrcCountry, r.DstCountry,
		uint32(r.Duration), r.SentByte, r.RcvdByte, r.SentDelta, r.RcvdDelta,
		u8(r.HasDelta), r.EffSentByte, r.EffRcvdByte,
		uint32(r.SentPkt), uint32(r.RcvdPkt), uint32(r.CRScore),
		r.Msg, nonNilMap(r.Extra), r.RawLog,
	)
}

type ConfigAuditRow struct{ r *syslog.Record }

func RowConfigAudit(r *syslog.Record) Row { return ConfigAuditRow{r: CloneRecord(r)} }

func (row ConfigAuditRow) Append(batch Batch) error {
	r := row.r
	return batch.Append(
		r.TS, r.IngestTS, ip4(r.SrcAddr), r.DevID, r.DevName, r.VD, r.LogID,
		r.AdminUser, r.UIRaw, r.UIChannel, ip4(r.AdminIP), u8(r.IsSystemEvent),
		r.Action, r.CfgPath, r.CfgObj, r.CfgAttrRaw, u8(r.CfgAttrParseOK),
		nonNilStrSlice(r.ChangesAttr), nonNilStrSlice(r.ChangesOldVal), nonNilStrSlice(r.ChangesNewVal),
		r.CLICommand, r.Msg,
	)
}

type UTMRow struct{ r *syslog.Record }

func RowUTM(r *syslog.Record) Row { return UTMRow{r: CloneRecord(r)} }

func (row UTMRow) Append(batch Batch) error {
	r := row.r
	return batch.Append(
		r.TS, r.DevID, r.VD, r.Subtype, r.Severity, r.Action,
		ip4(r.SrcIP), ip4(r.DstIP), uint16(r.DstPort), r.User, r.SrcCountry, r.DstCountry,
		uint32(r.PolicyID), r.AttackName, r.CVE, r.Category, r.DHost, r.URL, r.FileName, r.Direction,
		r.SessionID, r.Msg,
	)
}

type HealthRow struct{ r *syslog.Record }

func RowDeviceHealth(r *syslog.Record) Row { return HealthRow{r: CloneRecord(r)} }

func (row HealthRow) Append(batch Batch) error {
	r := row.r
	return batch.Append(
		r.TS, r.DevID, r.DevName, r.VD,
		r.CPUPct, r.MemPct, r.DiskPct, uint32(r.TotalSessions), uint32(r.SetupRateCPS), u8(r.ConserveMode),
	)
}

type VPNRow struct{ r *syslog.Record }

func RowVPNAuth(r *syslog.Record) Row { return VPNRow{r: CloneRecord(r)} }

func (row VPNRow) Append(batch Batch) error {
	r := row.r
	return batch.Append(
		r.TS, r.DevID, r.VD, r.Subtype, r.Action, r.TunnelType, r.TunnelName,
		r.User, r.UserGroup, ip4(r.RemIP), r.RemCountry, ip4(r.TunnelIP),
		uint32(r.Duration), r.SentByte, r.RcvdByte, r.Reason, r.Msg,
	)
}

type SDWANRow struct{ r *syslog.Record }

func RowSDWAN(r *syslog.Record) Row { return SDWANRow{r: CloneRecord(r)} }

func (row SDWANRow) Append(batch Batch) error {
	r := row.r
	return batch.Append(
		r.TS, r.DevID, r.VD, r.HealthCheck, r.Interface, r.EventType, r.Status,
		r.LatencyMs, r.JitterMs, r.PacketLossPc, r.Msg,
	)
}

type DimDeviceRow struct {
	DevID, VD, DevName string
	SrcAddr            netip.Addr
	FirstSeen          time.Time
	LastSeen           time.Time
	Version            uint64
}

func (row DimDeviceRow) Append(batch Batch) error {
	return batch.Append(row.DevID, row.VD, row.DevName, ip4(row.SrcAddr), row.FirstSeen, row.LastSeen, row.Version)
}

type DimPolicyRow struct {
	DevID, VD, PolicyName, SrcIntf, DstIntf, Status, UpdatedBy string
	PolicyID                                                   uint32
	PolUUID                                                    [16]byte
	IsDeleted                                                  bool
	UpdatedAt                                                  time.Time
	Version                                                    uint64
}

func (row DimPolicyRow) Append(batch Batch) error {
	return batch.Append(
		row.DevID, row.VD, row.PolicyID, polUUID(row.PolUUID), row.PolicyName,
		row.SrcIntf, row.DstIntf, row.Status, u8(row.IsDeleted), row.UpdatedBy, row.UpdatedAt, row.Version,
	)
}
