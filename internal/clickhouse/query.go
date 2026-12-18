package clickhouse

import (
	"fmt"
	"net/netip"
	"strings"
	"time"
)

// Nama tabel (persis DDL Fase 1).
const (
	TableTrafficBandwidth1m  = "agg_traffic_bandwidth_1m"
	TableTrafficTalkers5m    = "agg_traffic_talkers_5m"
	TableTrafficDestinations = "agg_traffic_destinations_5m"
	TableTrafficServices5m   = "agg_traffic_services_5m"
	TableTrafficSankey5m     = "agg_traffic_sankey_5m"
	TableTrafficPolicy1h     = "agg_traffic_policy_1h"
	TableIPMacUserHistory    = "agg_ip_mac_user_history"
	TableDimPolicies         = "dim_firewall_policies"
	// TableLogsRaw, TableUTMEvents, TableDeviceHealth, TableVPNAuthEvents,
	// TableSDWANSLA, TableConfigAudit didefinisikan di batch.go Fase 2 (tidak diduplikasi).
)

// TTL retention per tabel (mirror DDL) untuk validasi rentang query.
var tableTTLDays = map[string]int{
	TableLogsRaw:             30,
	TableTrafficBandwidth1m:  90,
	TableTrafficTalkers5m:    90,
	TableTrafficDestinations: 90,
	TableTrafficServices5m:   180,
	TableTrafficSankey5m:     90,
	TableTrafficPolicy1h:     365,
	TableIPMacUserHistory:    365,
	TableUTMEvents:           180,
	TableDeviceHealth:        180,
	TableVPNAuthEvents:       365,
	TableSDWANSLA:            180,
	TableConfigAudit:         1095,
}

// Filter adalah parameter query bersama untuk semua modul.
type Filter struct {
	From, To                           time.Time
	DevID, VD, SrcIP, Mac, User        string
	DHost, SrcName, Action             string
	Subtype, Severity, AttackName, CVE string
	UIChannel, AdminIP, CfgPath        string // hanya config-audit (Fase 6); exact-match, terparameterisasi
	GroupBy                            string // bandwidth: "vwlname" | "interface" | "" (interval)
	Limit                              int
	Offset                             int
	HideSystem                         bool
}

// ValidateRange memastikan rentang waktu di dalam TTL tabel dan From<To.
func ValidateRange(table string, f Filter) error {
	ttl, ok := tableTTLDays[table]
	if !ok {
		return fmt.Errorf("tabel %q tidak dikenal", table)
	}
	if f.From.IsZero() || f.To.IsZero() {
		return fmt.Errorf("rentang waktu (from/to) wajib diisi")
	}
	if !f.From.Before(f.To) {
		return fmt.Errorf("from harus sebelum to")
	}
	// Rentang tidak boleh melampaui retensi tabel (toleransi 0).
	if f.To.Sub(f.From) > time.Duration(ttl)*24*time.Hour {
		return fmt.Errorf("rentang melebihi retensi tabel %s (%d hari)", table, ttl)
	}
	return nil
}

// ClampTopLimit membatasi Top-N (maks 100, default 10).
func ClampTopLimit(n int) int {
	if n <= 0 {
		return 10
	}
	if n > 100 {
		return 100
	}
	return n
}

// ClampRawLimit membatasi halaman raw search (maks 200, default 50).
func ClampRawLimit(n int) int {
	if n <= 0 {
		return 50
	}
	if n > 200 {
		return 200
	}
	return n
}

// --- helpers kondisi terparameter ---

func condDevVD(f Filter, args *[]any) string {
	var parts []string
	if f.DevID != "" {
		parts = append(parts, "devid = ?")
		*args = append(*args, f.DevID)
	}
	if f.VD != "" {
		parts = append(parts, "vd = ?")
		*args = append(*args, f.VD)
	}
	if len(parts) == 0 {
		return ""
	}
	return " AND " + strings.Join(parts, " AND ")
}

func condTime(col string, f Filter, args *[]any) string {
	*args = append(*args, f.From, f.To)
	return fmt.Sprintf(" %s >= ? AND %s < ?", col, col)
}

// NormalizeMACFilter memvalidasi MAC lowercase 17-byte; kosong = tanpa filter.
func NormalizeMACFilter(mac string) (string, bool) {
	mac = strings.TrimSpace(strings.ToLower(mac))
	if mac == "" {
		return "", true
	}
	if len(mac) != 17 {
		return "", false
	}
	for i := 0; i < 17; i++ {
		c := mac[i]
		if i%3 == 2 {
			if c != ':' {
				return "", false
			}
			continue
		}
		ok := c >= '0' && c <= '9' || c >= 'a' && c <= 'f'
		if !ok {
			return "", false
		}
	}
	return mac, true
}

func validIP(s string) bool {
	_, err := netip.ParseAddr(s)
	return err == nil
}

// --- Modul 1: Traffic ---

// BandwidthSQL: SummingMergeTree -> sum(...). groupBy: "" (per menit), "vwlname", "interface".
// Semua filter ter-binding sebagai arg (tidak ada interpolasi literal).
func BandwidthSQL(f Filter, _ string) string {
	q, _ := BandwidthSQLArgs(f)
	return q
}

// BandwidthSQLArgs mengembalikan query + arg terparameter.
func BandwidthSQLArgs(f Filter) (string, []any) {
	g := "bucket_1m"
	if f.GroupBy == "vwlname" {
		g = "bucket_1m, vwlname"
	} else if f.GroupBy == "interface" {
		g = "bucket_1m, srcintf, dstintf, vwlname"
	}
	var args []any
	where := condTime("bucket_1m", f, &args) + condDevVD(f, &args)
	if f.Action != "" {
		where += " AND action = ?"
		args = append(args, f.Action)
	}
	q := fmt.Sprintf(`SELECT %s, devid, vd, sum(sent_bytes) AS sent_bytes, sum(rcvd_bytes) AS rcvd_bytes,
		sum(closed_cnt) AS closed_cnt, sum(log_cnt) AS log_cnt
		FROM agg_traffic_bandwidth_1m WHERE %s
		GROUP BY %s, devid, vd ORDER BY bucket_1m`, g, strings.TrimSpace(where), g)
	return q, args
}

// TalkersSQL: AggregatingMergeTree -> sumMerge/uniqMerge.
func TalkersSQL(f Filter) string {
	q, _ := TalkersSQLArgs(f)
	return q
}

// TalkersSQLArgs mengembalikan query + arg terpisah (binding aman).
func TalkersSQLArgs(f Filter) (string, []any) {
	var args []any
	where := condTime("bucket_5m", f, &args) + condDevVD(f, &args)
	if f.Action != "" {
		where += " AND action = ?"
		args = append(args, f.Action)
	}
	if f.SrcIP != "" && validIP(f.SrcIP) {
		where += " AND srcip = toIPv4(?)"
		args = append(args, f.SrcIP)
	}
	if f.User != "" {
		where += " AND user = ?"
		args = append(args, f.User)
	}
	q := fmt.Sprintf(`SELECT devid, vd, srcip, user, app, appcat, apprisk, dstcountry, action,
		sumMerge(sent_bytes) AS sent_bytes, sumMerge(rcvd_bytes) AS rcvd_bytes,
		sumMerge(closed_cnt) AS closed_cnt,
		uniqMerge(uniq_dst_ips) AS uniq_dst_ips, uniqMerge(uniq_dst_ports) AS uniq_dst_ports
		FROM agg_traffic_talkers_5m WHERE %s
		GROUP BY devid, vd, srcip, user, app, appcat, apprisk, dstcountry, action
		ORDER BY sent_bytes DESC LIMIT ?`, strings.TrimSpace(where))
	args = append(args, ClampTopLimit(f.Limit))
	return q, args
}

// DestinationsSQL: AggregatingMergeTree.
func DestinationsSQL(f Filter) string {
	var args []any
	where := condTime("bucket_5m", f, &args) + condDevVD(f, &args)
	if f.DHost != "" {
		where += " AND dhost = ?"
		args = append(args, f.DHost)
	}
	return fmt.Sprintf(`SELECT devid, vd, dstip, dhost, dstcountry, service, dstport, proto, action,
		sumMerge(sent_bytes) AS sent_bytes, sumMerge(rcvd_bytes) AS rcvd_bytes,
		sumMerge(closed_cnt) AS closed_cnt, uniqMerge(uniq_src_ips) AS uniq_src_ips
		FROM agg_traffic_destinations_5m WHERE %s
		GROUP BY devid, vd, dstip, dhost, dstcountry, service, dstport, proto, action
		ORDER BY sent_bytes DESC LIMIT %d`, strings.TrimSpace(where), ClampTopLimit(f.Limit))
}

// ServicesSQL: SummingMergeTree -> sum(...).
func ServicesSQL(f Filter) string {
	var args []any
	where := condTime("bucket_5m", f, &args) + condDevVD(f, &args)
	return fmt.Sprintf(`SELECT devid, vd, service, app, appcat, apprisk, dstport, proto, action,
		sum(sent_bytes) AS sent_bytes, sum(rcvd_bytes) AS rcvd_bytes, sum(closed_cnt) AS closed_cnt
		FROM agg_traffic_services_5m WHERE %s
		GROUP BY devid, vd, service, app, appcat, apprisk, dstport, proto, action
		ORDER BY sent_bytes DESC LIMIT %d`, strings.TrimSpace(where), ClampTopLimit(f.Limit))
}

// SankeySQL: SummingMergeTree (terverifikasi DDL: ENGINE SummingMergeTree) -> sum(...).
func SankeySQL(f Filter) string {
	var args []any
	where := condTime("bucket_5m", f, &args) + condDevVD(f, &args)
	return fmt.Sprintf(`SELECT srcintf, appcat, dstintf, vwlname, action,
		sum(total_bytes) AS total_bytes, sum(closed_cnt) AS closed_cnt
		FROM agg_traffic_sankey_5m WHERE %s
		GROUP BY srcintf, appcat, dstintf, vwlname, action
		ORDER BY total_bytes DESC LIMIT %d`, strings.TrimSpace(where), ClampTopLimit(f.Limit))
}

// PoliciesSQL: Summing hits FULL OUTER JOIN dim policies (argMax dedup) — zero-hit hygiene.
func PoliciesSQL(f Filter) string {
	var args []any
	where := condTime("bucket_1h", f, &args) + condDevVD(f, &args)
	return fmt.Sprintf(`SELECT
		coalesce(d.devid, h.devid) AS devid, coalesce(d.vd, h.vd) AS vd,
		coalesce(d.policyid, h.policyid) AS policyid,
		coalesce(d.policyname, h.policyname) AS policyname,
		d.srcintf AS srcintf, d.dstintf AS dstintf, d.status AS status,
		ifNull(sum(h.hit_count), 0) AS hit_count, ifNull(sum(h.total_bytes), 0) AS total_bytes
		FROM (
			SELECT devid, vd, policyid, argMax(policyname, version) AS policyname,
				argMax(srcintf, version) AS srcintf, argMax(dstintf, version) AS dstintf,
				argMax(status, version) AS status, argMax(is_deleted, version) AS is_deleted
			FROM dim_firewall_policies GROUP BY devid, vd, policyid
		) d
		FULL OUTER JOIN (
			SELECT devid, vd, policyid, policyname, sum(hit_count) AS hit_count, sum(total_bytes) AS total_bytes
			FROM agg_traffic_policy_1h WHERE %s GROUP BY devid, vd, policyid, policyname
		) h ON d.devid = h.devid AND d.vd = h.vd AND d.policyid = h.policyid
		WHERE ifNull(d.is_deleted, 0) = 0
		GROUP BY devid, vd, policyid, policyname, srcintf, dstintf, status
		ORDER BY hit_count ASC, total_bytes DESC LIMIT %d`,
		strings.TrimSpace(where), ClampTopLimit(f.Limit))
}

// EndpointTraceSQL: Aggregating -> min/max/sum Merge. MAC difilter via toFixedString binding.
func EndpointTraceSQL(f Filter) string {
	var args []any
	where := "day_bucket >= toDate(?) AND day_bucket <= toDate(?)"
	args = append(args, f.From, f.To)
	if f.SrcIP != "" && validIP(f.SrcIP) {
		where += " AND srcip = toIPv4(?)"
		args = append(args, f.SrcIP)
	}
	if mac, ok := NormalizeMACFilter(f.Mac); ok && mac != "" {
		where += " AND (srcmac = toFixedString(?, 17) OR mastersrcmac = toFixedString(?, 17))"
		args = append(args, mac, mac)
	}
	if f.User != "" {
		where += " AND (user = ? OR unauthuser = ?)"
		args = append(args, f.User, f.User)
	}
	if f.SrcName != "" {
		where += " AND srcname = ?"
		args = append(args, f.SrcName)
	}
	if f.DevID != "" {
		where += " AND devid = ?"
		args = append(args, f.DevID)
	}
	return fmt.Sprintf(`SELECT devid, vd, srcintf, srcip, mastersrcmac, srcmac, user, unauthuser,
		srcname, osname, devtype, hw_vendor,
		minMerge(first_seen) AS first_seen, maxMerge(last_seen) AS last_seen,
		sumMerge(closed_cnt) AS closed_cnt, sumMerge(total_bytes) AS total_bytes
		FROM agg_ip_mac_user_history WHERE %s
		GROUP BY devid, vd, srcintf, srcip, mastersrcmac, srcmac, user, unauthuser, srcname, osname, devtype, hw_vendor
		ORDER BY last_seen DESC LIMIT %d`, where, ClampTopLimit(f.Limit))
}

// RawSearchSQL: forensik pada fgt_logs_raw (wajib rentang waktu; limit maks 200).
func RawSearchSQL(f Filter) string {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	if f.SrcIP != "" && validIP(f.SrcIP) {
		where += " AND srcip = toIPv4(?)"
		args = append(args, f.SrcIP)
	}
	if f.DHost != "" {
		where += " AND dhost = ?"
		args = append(args, f.DHost)
	}
	if f.User != "" {
		where += " AND user = ?"
		args = append(args, f.User)
	}
	off := f.Offset
	if off < 0 {
		off = 0
	}
	return fmt.Sprintf(`SELECT ts, ingest_ts, devid, devname, vd, logid, type, subtype, level, action,
		sessionid, srcip, srcport, srcintf, dstip, dstport, dstintf, vwlname, policyid, policyname,
		service, app, apprisk, user, srcmac, mastersrcmac, dstmac, dhost, proto, sentbyte, rcvdbyte,
		eff_sentbyte, eff_rcvdbyte, duration, msg
		FROM fgt_logs_raw WHERE %s ORDER BY ts DESC LIMIT %d OFFSET %d`,
		strings.TrimSpace(where), ClampRawLimit(f.Limit), off)
}

// --- Modul 2: UTM ---

func UTMSummarySQL(f Filter) string {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	return fmt.Sprintf(`SELECT subtype, severity, count() AS cnt FROM fgt_utm_events WHERE %s
		GROUP BY subtype, severity ORDER BY cnt DESC`, strings.TrimSpace(where))
}

func UTMListSQL(f Filter) string {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	if f.Subtype != "" {
		where += " AND subtype = ?"
		args = append(args, f.Subtype)
	}
	if f.Severity != "" {
		where += " AND severity = ?"
		args = append(args, f.Severity)
	}
	if f.AttackName != "" {
		where += " AND attack_name = ?"
		args = append(args, f.AttackName)
	}
	if f.CVE != "" {
		where += " AND cve = ?"
		args = append(args, f.CVE)
	}
	off := f.Offset
	if off < 0 {
		off = 0
	}
	return fmt.Sprintf(`SELECT ts, devid, vd, subtype, severity, action, srcip, dstip, dstport, user,
		srccountry, dstcountry, policyid, attack_name, cve, category, dhost, url, filename, direction, sessionid, msg
		FROM fgt_utm_events WHERE %s ORDER BY ts DESC LIMIT %d OFFSET %d`,
		strings.TrimSpace(where), ClampRawLimit(f.Limit), off)
}

// UTMTopDhostSQL mengembalikan query + args terparameter untuk top blocked domains.
// Domain kosong dikecualikan agar event IPS tanpa domain tidak muncul sebagai "-".
func UTMTopDhostSQL(f Filter) (string, []any) {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	where += " AND dhost != ''"
	args = append(args, ClampTopLimit(f.Limit))
	q := fmt.Sprintf(`SELECT dhost, category, severity, count() AS cnt FROM fgt_utm_events
		WHERE %s GROUP BY dhost, category, severity ORDER BY cnt DESC LIMIT ?`, strings.TrimSpace(where))
	return q, args
}

// UTMCountriesSQL mengembalikan query + args terparameter untuk agregasi negara sumber UTM.
func UTMCountriesSQL(f Filter) (string, []any) {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	q := fmt.Sprintf(`SELECT srccountry, count() AS cnt FROM fgt_utm_events
		WHERE %s GROUP BY srccountry ORDER BY cnt DESC`, strings.TrimSpace(where))
	return q, args
}

// UTMCountryIPsSQL mengambil breakdown srcip untuk label negara yang belum terpetakan
// agar handler dapat fallback ke GeoIP City .mmdb.
func UTMCountryIPsSQL(f Filter, countryNames []string) (string, []any) {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	if len(countryNames) > 0 {
		placeholders := make([]string, len(countryNames))
		for i, name := range countryNames {
			placeholders[i] = "?"
			args = append(args, name)
		}
		where += " AND srccountry IN (" + strings.Join(placeholders, ", ") + ")"
	}
	args = append(args, 5000)
	q := fmt.Sprintf(`SELECT srccountry, srcip, count() AS cnt FROM fgt_utm_events
		WHERE %s GROUP BY srccountry, srcip ORDER BY cnt DESC LIMIT ?`, strings.TrimSpace(where))
	return q, args
}

// UTMAttackMapSQL mengembalikan query + args terparameter untuk top source IP UTM.
func UTMAttackMapSQL(f Filter) (string, []any) {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	args = append(args, ClampTopLimit(f.Limit))
	q := fmt.Sprintf(`SELECT srcip, count() AS cnt FROM fgt_utm_events
		WHERE %s GROUP BY srcip ORDER BY cnt DESC LIMIT ?`, strings.TrimSpace(where))
	return q, args
}

// --- Modul 3: VPN ---

func VPNSummarySQL(f Filter) string {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	return fmt.Sprintf(`SELECT subtype, action, count() AS cnt FROM fgt_vpn_auth_events WHERE %s
		GROUP BY subtype, action ORDER BY cnt DESC LIMIT %d`, strings.TrimSpace(where), ClampTopLimit(f.Limit))
}

// VPNBruteForceSQL: cocokkan action ATAU reason = ssl-login-fail (FortiOS asli + fixture).
func VPNBruteForceSQL(f Filter) string {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	where += " AND (action = 'ssl-login-fail' OR reason = 'ssl-login-fail')"
	return fmt.Sprintf(`SELECT remip, user, remcountry, count() AS fails
		FROM fgt_vpn_auth_events WHERE %s GROUP BY remip, user, remcountry ORDER BY fails DESC LIMIT %d`,
		strings.TrimSpace(where), ClampTopLimit(f.Limit))
}

func VPNListSQL(f Filter) string {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	if f.Action != "" {
		where += " AND action = ?"
		args = append(args, f.Action)
	}
	return fmt.Sprintf(`SELECT ts, devid, vd, subtype, action, tunneltype, tunnelname, user, user_group,
		remip, remcountry, tunnelip, duration, sentbyte, rcvdbyte, reason, msg
		FROM fgt_vpn_auth_events WHERE %s ORDER BY ts DESC LIMIT %d OFFSET %d`,
		strings.TrimSpace(where), ClampRawLimit(f.Limit), max(0, f.Offset))
}

// --- Modul 4: SD-WAN ---

func SDWANSeriesSQL(f Filter) string {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	return fmt.Sprintf(`SELECT ts, devid, vd, healthcheck, interface, eventtype, status,
		latency_ms, jitter_ms, packetloss_pc
		FROM fgt_sdwan_sla WHERE %s ORDER BY ts LIMIT %d`, strings.TrimSpace(where), ClampRawLimit(f.Limit))
}

// --- Modul 5: System ---

func HealthSeriesSQL(f Filter) string {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	return fmt.Sprintf(`SELECT ts, devid, devname, vd, cpu_pct, mem_pct, disk_pct, total_sessions,
		setup_rate_cps, conserve_mode FROM fgt_device_health WHERE %s ORDER BY ts DESC LIMIT %d`,
		strings.TrimSpace(where), ClampRawLimit(f.Limit))
}

// ClockSkewSQL: drift dibatasi 1 jam maks (default 15m diterapkan handler).
func ClockSkewSQL(f Filter) string {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	return fmt.Sprintf(`SELECT devid,
		quantile(0.95)(abs(dateDiff('second', ts, ingest_ts))) AS p95_abs_skew_sec,
		max(abs(dateDiff('second', ts, ingest_ts))) AS max_abs_skew_sec,
		avg(dateDiff('second', ts, ingest_ts)) AS avg_signed_skew_sec, count() AS samples
		FROM fgt_logs_raw WHERE %s GROUP BY devid ORDER BY devid`, strings.TrimSpace(where))
}

func ConfigAuditListSQL(f Filter) string {
	var args []any
	where := condTime("ts", f, &args) + condDevVD(f, &args)
	if f.HideSystem {
		where += " AND is_system_event = 0"
	}
	if f.User != "" {
		where += " AND admin_user = ?"
		args = append(args, f.User)
	}
	if f.UIChannel != "" {
		where += " AND ui_channel = ?"
		args = append(args, f.UIChannel)
	}
	if f.AdminIP != "" {
		where += " AND admin_ip = ?"
		args = append(args, f.AdminIP)
	}
	if f.CfgPath != "" {
		where += " AND cfgpath = ?"
		args = append(args, f.CfgPath)
	}
	return fmt.Sprintf(`SELECT ts, ingest_ts, devid, devname, vd, logid, admin_user, ui_raw, ui_channel,
		admin_ip, is_system_event, action, cfgpath, cfgobj, cfgattr_raw, cfgattr_parse_ok,
		changes.attr, changes.old_val, changes.new_val, cli_command, msg
		FROM fgt_config_audit WHERE %s ORDER BY ts DESC LIMIT %d OFFSET %d`,
		strings.TrimSpace(where), ClampRawLimit(f.Limit), max(0, f.Offset))
}

func ConfigAuditDetailSQL() string {
	return `SELECT ts, ingest_ts, devid, devname, vd, logid, admin_user, ui_raw, ui_channel,
		admin_ip, is_system_event, action, cfgpath, cfgobj, cfgattr_raw, cfgattr_parse_ok,
		changes.attr, changes.old_val, changes.new_val, cli_command, msg
		FROM fgt_config_audit WHERE devid = ? AND cfgobj = ? AND ts >= ? ORDER BY ts DESC LIMIT 1`
}

// --- Executive + dimensi ---

func ExecutiveBandwidthSQL(f Filter) string { return BandwidthSQL(f, "1m") }

// DimDevicesSQL: dedup ReplacingMergeTree via argMax (tanpa FINAL).
// Catatan: JANGAN menambahkan max(version) AS version — alias bertabrakan
// dengan argumen version pada argMax (error 184 ClickHouse).
func DimDevicesSQL() string {
	return `SELECT devid, vd, argMax(devname, version) AS devname,
		argMax(src_addr, version) AS src_addr, argMax(first_seen, version) AS first_seen,
		argMax(last_seen, version) AS last_seen
		FROM dim_devices GROUP BY devid, vd`
}

// DimPoliciesSQL: dedup ReplacingMergeTree via argMax (tanpa FINAL).
func DimPoliciesSQL() string {
	return `SELECT devid, vd, policyid,
		argMax(poluuid, version) AS poluuid, argMax(policyname, version) AS policyname,
		argMax(srcintf, version) AS srcintf, argMax(dstintf, version) AS dstintf,
		argMax(status, version) AS status, argMax(is_deleted, version) AS is_deleted,
		argMax(updated_by, version) AS updated_by, argMax(updated_at, version) AS updated_at
		FROM dim_firewall_policies GROUP BY devid, vd, policyid`
}

// MapCHError memetakan error ClickHouse ke kode HTTP yang jelas.
func MapCHError(err error) (int, string) {
	if err == nil {
		return 200, ""
	}
	msg := err.Error()
	switch {
	case strings.Contains(msg, "timeout") || strings.Contains(msg, "Timeout"):
		return 504, "clickhouse_timeout"
	case strings.Contains(msg, "memory") || strings.Contains(msg, "MEMORY") ||
		strings.Contains(msg, "limit exceeded") || strings.Contains(msg, "LIMIT") ||
		strings.Contains(msg, "Too many rows") || strings.Contains(msg, "rows_to_read"):
		return 422, "clickhouse_limit"
	case strings.Contains(msg, "Syntax error") || strings.Contains(msg, "syntax"):
		return 400, "validation"
	default:
		return 500, "internal"
	}
}

// QueryTimeout adalah batas context per-request ke ClickHouse (<=28 detik).
const QueryTimeout = 28 * time.Second

func max(a, b int) int {
	if a > b {
		return a
	}
	return b
}
