package handlers

import (
	"net"
	"net/http"
	"net/netip"
	"time"

	"dashboard-syslogd-forti/internal/api/auth"
	chstate "dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/geoip"
)

// --- Modul 3: VPN ---

func (s *Server) handleVPNSummary(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableVPNAuthEvents, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.VPNSummarySQL(f), timeArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		Subtype string `json:"subtype"`
		Action  string `json:"action"`
		Count   uint64 `json:"count"`
	}
	var out []row
	for rows.Next() {
		var rw row
		if err := rows.Scan(&rw.Subtype, &rw.Action, &rw.Count); err != nil {
			writeCHErr(w, err)
			return
		}
		out = append(out, rw)
	}
	if out == nil {
		out = []row{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleVPNBruteForce(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableVPNAuthEvents, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.VPNBruteForceSQL(f), timeArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		RemIP      string         `json:"remip"`
		User       string         `json:"user"`
		RemCountry string         `json:"remcountry"`
		ISO2       *string        `json:"iso2"`
		Fails      uint64         `json:"fails"`
		City       *geoip.CityHit `json:"city"`
	}
	var out []row
	for rows.Next() {
		var ip net.IP
		var user, country string
		var fails uint64
		if err := rows.Scan(&ip, &user, &country, &fails); err != nil {
			writeCHErr(w, err)
			return
		}
		rw := row{RemIP: ip.String(), User: user, RemCountry: country, Fails: fails}
		if c := geoip.LookupCountry(country); c.ISO2 != "" {
			rw.ISO2 = &c.ISO2
		}
		if addr, err := netip.ParseAddr(rw.RemIP); err == nil && !addr.IsPrivate() && !addr.IsLoopback() {
			rw.City = cityFor(s, addr.String())
		}
		out = append(out, rw)
	}
	if out == nil {
		out = []row{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleVPNEvents(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableVPNAuthEvents, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	args := []any{f.From, f.To}
	if f.DevID != "" {
		args = append(args, f.DevID)
	}
	if f.VD != "" {
		args = append(args, f.VD)
	}
	if f.Action != "" {
		args = append(args, f.Action)
	}
	rows, err := s.deps.CH.Query(ctx, chstate.VPNListSQL(f), args...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	var out []map[string]any
	for rows.Next() {
		var ts time.Time
		var devid, vd, subtype, action, tunneltype, tunnelname, user, usergroup, remcountry, reason, msg string
		var remip, tunnelip net.IP
		var duration uint32
		var sent, rcvd uint64
		if err := rows.Scan(&ts, &devid, &vd, &subtype, &action, &tunneltype, &tunnelname, &user, &usergroup,
			&remip, &remcountry, &tunnelip, &duration, &sent, &rcvd, &reason, &msg); err != nil {
			writeCHErr(w, err)
			return
		}
		out = append(out, map[string]any{
			"ts": ts.Format(time.RFC3339Nano), "devid": devid, "vd": vd, "subtype": subtype, "action": action,
			"tunneltype": tunneltype, "tunnelname": tunnelname, "user": user, "user_group": usergroup,
			"remip": remip.String(), "remcountry": remcountry, "tunnelip": tunnelip.String(),
			"duration": duration, "sentbyte": sent, "rcvdbyte": rcvd, "reason": reason, "msg": msg,
		})
	}
	if out == nil {
		out = []map[string]any{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

// --- Modul 4: SD-WAN ---

func (s *Server) handleSDWANSeries(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableSDWANSLA, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.SDWANSeriesSQL(f), timeArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		TS           time.Time `json:"ts"`
		DevID        string    `json:"devid"`
		VD           string    `json:"vd"`
		HealthCheck  string    `json:"healthcheck"`
		Interface    string    `json:"interface"`
		EventType    string    `json:"eventtype"`
		Status       string    `json:"status"`
		LatencyMs    float32   `json:"latency_ms"`
		JitterMs     float32   `json:"jitter_ms"`
		PacketLossPc float32   `json:"packetloss_pc"`
	}
	var out []row
	for rows.Next() {
		var rw row
		if err := rows.Scan(&rw.TS, &rw.DevID, &rw.VD, &rw.HealthCheck, &rw.Interface, &rw.EventType, &rw.Status,
			&rw.LatencyMs, &rw.JitterMs, &rw.PacketLossPc); err != nil {
			writeCHErr(w, err)
			return
		}
		out = append(out, rw)
	}
	if out == nil {
		out = []row{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

// --- Modul 5: System ---

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableDeviceHealth, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.HealthSeriesSQL(f), timeArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		TS            time.Time `json:"ts"`
		DevID         string    `json:"devid"`
		DevName       string    `json:"devname"`
		VD            string    `json:"vd"`
		CPUPct        uint8     `json:"cpu_pct"`
		MemPct        uint8     `json:"mem_pct"`
		DiskPct       uint8     `json:"disk_pct"`
		TotalSessions uint32    `json:"total_sessions"`
		SetupRateCPS  uint32    `json:"setup_rate_cps"`
		ConserveMode  uint8     `json:"conserve_mode"`
	}
	var out []row
	for rows.Next() {
		var rw row
		if err := rows.Scan(&rw.TS, &rw.DevID, &rw.DevName, &rw.VD, &rw.CPUPct, &rw.MemPct, &rw.DiskPct,
			&rw.TotalSessions, &rw.SetupRateCPS, &rw.ConserveMode); err != nil {
			writeCHErr(w, err)
			return
		}
		out = append(out, rw)
	}
	if out == nil {
		out = []row{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleClockSkew(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	// Drift dibatasi: rentang maks 1 jam terhadap fgt_logs_raw (30 hari TTL).
	if f.To.Sub(f.From) > time.Hour {
		writeErr(w, http.StatusBadRequest, "validation", "rentang clock-skew maksimal 1 jam (default disarankan 15 menit)")
		return
	}
	if err := chstate.ValidateRange(chstate.TableLogsRaw, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.ClockSkewSQL(f), timeArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		DevID            string  `json:"devid"`
		P95AbsSkewSec    float64 `json:"p95_abs_skew_sec"`
		MaxAbsSkewSec    float64 `json:"max_abs_skew_sec"`
		AvgSignedSkewSec float64 `json:"avg_signed_skew_sec"`
		Samples          uint64  `json:"samples"`
	}
	var out []row
	for rows.Next() {
		var rw row
		if err := rows.Scan(&rw.DevID, &rw.P95AbsSkewSec, &rw.MaxAbsSkewSec, &rw.AvgSignedSkewSec, &rw.Samples); err != nil {
			writeCHErr(w, err)
			return
		}
		out = append(out, rw)
	}
	if out == nil {
		out = []row{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleConfigAuditList(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableConfigAudit, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.ConfigAuditListSQL(f), auditListArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	out := scanConfigAuditRows(w, rows)
	if out == nil {
		return // error sudah ditulis
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleConfigAuditDetail(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	devid := q.Get("devid")
	cfgobj := q.Get("cfgobj")
	if devid == "" || cfgobj == "" {
		writeErr(w, http.StatusBadRequest, "validation", "parameter devid dan cfgobj wajib")
		return
	}
	from, err := parseTimeParam(r, "from")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.ConfigAuditDetailSQL(), devid, cfgobj, from)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	out := scanConfigAuditRows(w, rows)
	if out == nil {
		return
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(chstate.Filter{From: from, To: time.Now().UTC()}))
}

func auditListArgs(f chstate.Filter) []any {
	args := []any{f.From, f.To}
	if f.DevID != "" {
		args = append(args, f.DevID)
	}
	if f.VD != "" {
		args = append(args, f.VD)
	}
	if f.User != "" {
		args = append(args, f.User)
	}
	if f.UIChannel != "" {
		args = append(args, f.UIChannel)
	}
	if f.AdminIP != "" {
		args = append(args, f.AdminIP)
	}
	if f.CfgPath != "" {
		args = append(args, f.CfgPath)
	}
	return args
}

type chRows interface {
	Next() bool
	Scan(dest ...any) error
	Err() error
	Close() error
}

func scanConfigAuditRows(w http.ResponseWriter, rows chRows) []map[string]any {
	var out []map[string]any
	for rows.Next() {
		var ts, ingestTS time.Time
		var devid, devname, vd, logid, adminUser, uiRaw, uiChannel string
		var adminIP net.IP
		var isSystem, parseOK uint8
		var action, cfgpath, cfgobj, cfgattrRaw, cliCmd, msg string
		var changesAttr, changesOld, changesNew []string
		if err := rows.Scan(&ts, &ingestTS, &devid, &devname, &vd, &logid, &adminUser, &uiRaw, &uiChannel,
			&adminIP, &isSystem, &action, &cfgpath, &cfgobj, &cfgattrRaw, &parseOK,
			&changesAttr, &changesOld, &changesNew, &cliCmd, &msg); err != nil {
			writeCHErr(w, err)
			return nil
		}
		changes := make([]map[string]any, 0, len(changesAttr))
		for i, attr := range changesAttr {
			oldV, newV := "", ""
			if i < len(changesOld) {
				oldV = changesOld[i]
			}
			if i < len(changesNew) {
				newV = changesNew[i]
			}
			changes = append(changes, map[string]any{"attr": attr, "old_val": oldV, "new_val": newV})
		}
		out = append(out, map[string]any{
			"ts": ts.Format(time.RFC3339Nano), "ingest_ts": ingestTS.Format(time.RFC3339Nano),
			"devid": devid, "devname": devname, "vd": vd, "logid": logid,
			"admin_user": adminUser, "ui_raw": uiRaw, "ui_channel": uiChannel, "admin_ip": adminIP.String(),
			"is_system_event": isSystem != 0, "action": action, "cfgpath": cfgpath, "cfgobj": cfgobj,
			"cfgattr_raw": cfgattrRaw, "cfgattr_parse_ok": parseOK != 0,
			"changes": changes, "cli_command": cliCmd, "msg": msg,
		})
	}
	if err := rows.Err(); err != nil {
		writeCHErr(w, err)
		return nil
	}
	if out == nil {
		out = []map[string]any{}
	}
	return out
}
