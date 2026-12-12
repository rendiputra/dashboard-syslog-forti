package handlers

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"time"

	"dashboard-syslogd-forti/internal/api/auth"
	chstate "dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/geoip"
)

// deltaAggArgs membungkus argumen waktu standar untuk builder SQL berbasis condTime.
func qctx(r *http.Request) (context.Context, context.CancelFunc) {
	return context.WithTimeout(r.Context(), chstate.QueryTimeout)
}

func (s *Server) handleBandwidth(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if f.GroupBy == "" {
		if v := r.URL.Query().Get("group_by"); v != "" {
			f.GroupBy = v
		}
	}
	if err := chstate.ValidateRange(chstate.TableTrafficBandwidth1m, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	sql, args := chstate.BandwidthSQLArgs(f)
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, sql, args...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		Bucket    time.Time `json:"bucket"`
		DevID     string    `json:"devid"`
		VD        string    `json:"vd"`
		VWLName   string    `json:"vwlname,omitempty"`
		SentBytes uint64    `json:"sent_bytes"`
		RcvdBytes uint64    `json:"rcvd_bytes"`
		ClosedCnt uint64    `json:"closed_cnt"`
		LogCnt    uint64    `json:"log_cnt"`
	}
	var out []row
	for rows.Next() {
		var rw row
		// Kolom GROUP BY bergantung mode: selalu bucket,devid,vd + (vwlname bila diminta).
		if f.GroupBy == "vwlname" {
			var bucket time.Time
			if err := rows.Scan(&bucket, &rw.VWLName, &rw.DevID, &rw.VD, &rw.SentBytes, &rw.RcvdBytes, &rw.ClosedCnt, &rw.LogCnt); err != nil {
				writeCHErr(w, err)
				return
			}
			rw.Bucket = bucket
		} else if f.GroupBy == "interface" {
			// srcintf/dstintf tidak di-scan ke DTO ringkas; tetap konsumsi urutan kolom.
			var bucket time.Time
			var si, di string
			if err := rows.Scan(&bucket, &si, &di, &rw.VWLName, &rw.DevID, &rw.VD, &rw.SentBytes, &rw.RcvdBytes, &rw.ClosedCnt, &rw.LogCnt); err != nil {
				writeCHErr(w, err)
				return
			}
			rw.Bucket = bucket
		} else {
			if err := rows.Scan(&rw.Bucket, &rw.DevID, &rw.VD, &rw.SentBytes, &rw.RcvdBytes, &rw.ClosedCnt, &rw.LogCnt); err != nil {
				writeCHErr(w, err)
				return
			}
		}
		out = append(out, rw)
	}
	if err := rows.Err(); err != nil {
		writeCHErr(w, err)
		return
	}
	if out == nil {
		out = []row{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleTalkers(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableTrafficTalkers5m, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	sql, args := chstate.TalkersSQLArgs(f)
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, sql, args...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		DevID         string `json:"devid"`
		VD            string `json:"vd"`
		SrcIP         string `json:"srcip"`
		User          string `json:"user"`
		App           string `json:"app"`
		AppCat        string `json:"appcat"`
		AppRisk       string `json:"apprisk"`
		DstCountry    string `json:"dstcountry"`
		Action        string `json:"action"`
		SentBytes     uint64 `json:"sent_bytes"`
		RcvdBytes     uint64 `json:"rcvd_bytes"`
		ClosedCnt     uint64 `json:"closed_cnt"`
		UniqDstIPs    uint64 `json:"uniq_dst_ips"`
		UniqDstPorts  uint64 `json:"uniq_dst_ports"`
		ScanSuspected bool   `json:"scan_suspected"`
	}
	var out []row
	for rows.Next() {
		var rw row
		var srcIP net.IP
		if err := rows.Scan(&rw.DevID, &rw.VD, &srcIP, &rw.User, &rw.App, &rw.AppCat, &rw.AppRisk, &rw.DstCountry, &rw.Action,
			&rw.SentBytes, &rw.RcvdBytes, &rw.ClosedCnt, &rw.UniqDstIPs, &rw.UniqDstPorts); err != nil {
			writeCHErr(w, err)
			return
		}
		rw.SrcIP = srcIP.String()
		rw.ScanSuspected = rw.UniqDstIPs >= 50 || rw.UniqDstPorts >= 50
		out = append(out, rw)
	}
	if out == nil {
		out = []row{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleDestinations(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableTrafficDestinations, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.DestinationsSQL(f), timeArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		DevID      string         `json:"devid"`
		VD         string         `json:"vd"`
		DstIP      string         `json:"dstip"`
		DHost      string         `json:"dhost"`
		DstCountry string         `json:"dstcountry"`
		ISO2       *string        `json:"iso2"`
		ISO3       *string        `json:"iso3"`
		Service    string         `json:"service"`
		DstPort    uint16         `json:"dstport"`
		Proto      uint8          `json:"proto"`
		Action     string         `json:"action"`
		SentBytes  uint64         `json:"sent_bytes"`
		RcvdBytes  uint64         `json:"rcvd_bytes"`
		ClosedCnt  uint64         `json:"closed_cnt"`
		UniqSrcIPs uint64         `json:"uniq_src_ips"`
		City       *geoip.CityHit `json:"city"`
	}
	var out []row
	for rows.Next() {
		var rw row
		var dstIP net.IP
		if err := rows.Scan(&rw.DevID, &rw.VD, &dstIP, &rw.DHost, &rw.DstCountry, &rw.Service, &rw.DstPort, &rw.Proto, &rw.Action,
			&rw.SentBytes, &rw.RcvdBytes, &rw.ClosedCnt, &rw.UniqSrcIPs); err != nil {
			writeCHErr(w, err)
			return
		}
		rw.DstIP = dstIP.String()
		c := geoip.LookupCountry(rw.DstCountry)
		if c.ISO2 != "" {
			rw.ISO2, rw.ISO3 = &c.ISO2, &c.ISO3
		}
		if addr, err := netip.ParseAddr(rw.DstIP); err == nil {
			rw.City = cityFor(s, addr.String())
		}
		out = append(out, rw)
	}
	if out == nil {
		out = []row{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleServices(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableTrafficServices5m, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.ServicesSQL(f), timeArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		DevID, VD, Service, App, AppCat, AppRisk, Action string
		DstPort                                          uint16
		Proto                                            uint8
		SentBytes, RcvdBytes, ClosedCnt                  uint64
	}
	var out []map[string]any
	for rows.Next() {
		var rw row
		if err := rows.Scan(&rw.DevID, &rw.VD, &rw.Service, &rw.App, &rw.AppCat, &rw.AppRisk, &rw.DstPort, &rw.Proto, &rw.Action,
			&rw.SentBytes, &rw.RcvdBytes, &rw.ClosedCnt); err != nil {
			writeCHErr(w, err)
			return
		}
		out = append(out, map[string]any{
			"devid": rw.DevID, "vd": rw.VD, "service": rw.Service, "app": rw.App, "appcat": rw.AppCat,
			"apprisk": rw.AppRisk, "dstport": rw.DstPort, "proto": rw.Proto, "action": rw.Action,
			"sent_bytes": rw.SentBytes, "rcvd_bytes": rw.RcvdBytes, "closed_cnt": rw.ClosedCnt,
		})
	}
	if out == nil {
		out = []map[string]any{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleSankey(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableTrafficSankey5m, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.SankeySQL(f), timeArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type link struct {
		Source     string `json:"source"`
		Target     string `json:"target"`
		ValueBytes uint64 `json:"value_bytes"`
		ClosedCnt  uint64 `json:"closed_cnt"`
	}
	nodes := map[string]bool{}
	var links []link
	for rows.Next() {
		var srcintf, appcat, dstintf, vwlname, action string
		var total, closed uint64
		if err := rows.Scan(&srcintf, &appcat, &dstintf, &vwlname, &action, &total, &closed); err != nil {
			writeCHErr(w, err)
			return
		}
		dstLabel := dstintf
		if vwlname != "" {
			dstLabel = dstintf + "/" + vwlname
		}
		nodes[srcintf] = true
		nodes[appcat] = true
		nodes[dstLabel] = true
		nodes[action] = true
		links = append(links, link{Source: srcintf, Target: appcat, ValueBytes: total, ClosedCnt: closed})
		links = append(links, link{Source: appcat, Target: dstLabel, ValueBytes: total, ClosedCnt: closed})
		links = append(links, link{Source: dstLabel, Target: action, ValueBytes: total, ClosedCnt: closed})
	}
	if err := rows.Err(); err != nil {
		writeCHErr(w, err)
		return
	}
	nodeList := make([]string, 0, len(nodes))
	for n := range nodes {
		nodeList = append(nodeList, n)
	}
	if links == nil {
		links = []link{}
	}
	auth.WriteJSON(w, http.StatusOK, map[string]any{"nodes": nodeList, "links": links}, metaOf(f))
}

func (s *Server) handlePolicies(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableTrafficPolicy1h, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.PoliciesSQL(f), timeArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		DevID      string `json:"devid"`
		VD         string `json:"vd"`
		PolicyID   uint32 `json:"policyid"`
		PolicyName string `json:"policyname"`
		SrcIntf    string `json:"srcintf"`
		DstIntf    string `json:"dstintf"`
		Status     string `json:"status"`
		HitCount   uint64 `json:"hit_count"`
		TotalBytes uint64 `json:"total_bytes"`
		ZeroHit    bool   `json:"zero_hit"`
	}
	var out []row
	for rows.Next() {
		var rw row
		if err := rows.Scan(&rw.DevID, &rw.VD, &rw.PolicyID, &rw.PolicyName, &rw.SrcIntf, &rw.DstIntf, &rw.Status, &rw.HitCount, &rw.TotalBytes); err != nil {
			writeCHErr(w, err)
			return
		}
		rw.ZeroHit = rw.HitCount == 0
		out = append(out, rw)
	}
	if out == nil {
		out = []row{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleEndpointTrace(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	f.SrcIP = q.Get("ip")
	if f.SrcIP == "" {
		f.SrcIP = q.Get("srcip")
	}
	f.Mac = q.Get("mac")
	f.User = q.Get("user")
	f.SrcName = q.Get("srcname")
	if f.Mac != "" {
		if _, okMAC := chstate.NormalizeMACFilter(f.Mac); !okMAC {
			writeErr(w, http.StatusBadRequest, "validation", "filter mac tidak valid (harus aa:bb:cc:dd:ee:ff)")
			return
		}
	}
	if err := chstate.ValidateRange(chstate.TableIPMacUserHistory, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	// Argumen mengikuti urutan placeholder pada EndpointTraceSQL: From, To, lalu filter kondisional.
	args := traceArgs(f)
	rows, err := s.deps.CH.Query(ctx, chstate.EndpointTraceSQL(f), args...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		DevID, VD, SrcIntf, SrcIPStr, MasterMAC, SrcMAC, User, UnauthUser, SrcName, OSName, DevType, HWVendor string
		FirstSeen, LastSeen                                                                                   time.Time
		ClosedCnt, TotalBytes                                                                                 uint64
	}
	var out []map[string]any
	for rows.Next() {
		var rw row
		var srcIP net.IP
		if err := rows.Scan(&rw.DevID, &rw.VD, &rw.SrcIntf, &srcIP, &rw.MasterMAC, &rw.SrcMAC, &rw.User, &rw.UnauthUser,
			&rw.SrcName, &rw.OSName, &rw.DevType, &rw.HWVendor, &rw.FirstSeen, &rw.LastSeen, &rw.ClosedCnt, &rw.TotalBytes); err != nil {
			writeCHErr(w, err)
			return
		}
		effective := strings.TrimSpace(rw.MasterMAC)
		if effective == "" || isZeroMAC(effective) {
			effective = rw.SrcMAC
		}
		out = append(out, map[string]any{
			"devid": rw.DevID, "vd": rw.VD, "srcintf": rw.SrcIntf, "srcip": srcIP.String(),
			"effective_mac": effective, "mastersrcmac": rw.MasterMAC, "srcmac": rw.SrcMAC,
			"user": rw.User, "unauthuser": rw.UnauthUser, "srcname": rw.SrcName,
			"osname": rw.OSName, "devtype": rw.DevType, "hw_vendor": rw.HWVendor,
			"first_seen": rw.FirstSeen.Format(time.RFC3339), "last_seen": rw.LastSeen.Format(time.RFC3339),
			"closed_cnt": rw.ClosedCnt, "total_bytes": rw.TotalBytes,
		})
	}
	if out == nil {
		out = []map[string]any{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleRawSearch(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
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
	rows, err := s.deps.CH.Query(ctx, chstate.RawSearchSQL(f), timeArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	var out []map[string]any
	for rows.Next() {
		var ts, ingestTS time.Time
		var devid, devname, vd, logid, typ, subtype, level, action string
		var sessionid uint64
		var srcip, dstip net.IP
		var srcport, dstport uint16
		var srcintf, dstintf, vwlname, policyname, service, app, apprisk, user, dhost string
		var policyid uint32
		var srcmac, mastersrcmac, dstmac string
		var proto uint8
		var sent, rcvd, effS, effR uint64
		var duration uint32
		var msg string
		if err := rows.Scan(&ts, &ingestTS, &devid, &devname, &vd, &logid, &typ, &subtype, &level, &action,
			&sessionid, &srcip, &srcport, &srcintf, &dstip, &dstport, &dstintf, &vwlname, &policyid, &policyname,
			&service, &app, &apprisk, &user, &srcmac, &mastersrcmac, &dstmac, &dhost, &proto, &sent, &rcvd,
			&effS, &effR, &duration, &msg); err != nil {
			writeCHErr(w, err)
			return
		}
		out = append(out, map[string]any{
			"ts": ts.Format(time.RFC3339Nano), "ingest_ts": ingestTS.Format(time.RFC3339Nano),
			"devid": devid, "devname": devname, "vd": vd, "logid": logid, "type": typ, "subtype": subtype,
			"level": level, "action": action, "sessionid": sessionid,
			"srcip": srcip.String(), "srcport": srcport, "srcintf": srcintf,
			"dstip": dstip.String(), "dstport": dstport, "dstintf": dstintf, "vwlname": vwlname,
			"policyid": policyid, "policyname": policyname, "service": service, "app": app, "apprisk": apprisk,
			"user": user, "srcmac": strings.TrimSpace(srcmac), "mastersrcmac": strings.TrimSpace(mastersrcmac),
			"dstmac": strings.TrimSpace(dstmac), "dhost": dhost, "proto": proto,
			"sentbyte": sent, "rcvdbyte": rcvd, "eff_sentbyte": effS, "eff_rcvdbyte": effR,
			"duration": duration, "msg": msg,
		})
	}
	if out == nil {
		out = []map[string]any{}
	}
	meta := metaOf(f)
	meta["limit"] = chstate.ClampRawLimit(f.Limit)
	meta["offset"] = f.Offset
	auth.WriteJSON(w, http.StatusOK, out, meta)
}

// timeArgs mengembalikan arg waktu pertama (From, To) untuk builder berbasis condTime.
// Builder lain (Talkers/Bandwidth) memakai arg penuh via varian Args mereka.
func timeArgs(f chstate.Filter) []any { return []any{f.From, f.To} }

func traceArgs(f chstate.Filter) []any {
	args := []any{f.From, f.To}
	if f.SrcIP != "" {
		if _, err := netip.ParseAddr(f.SrcIP); err == nil {
			args = append(args, f.SrcIP)
		}
	}
	if mac, ok := chstate.NormalizeMACFilter(f.Mac); ok && mac != "" {
		args = append(args, mac, mac)
	}
	if f.User != "" {
		args = append(args, f.User, f.User)
	}
	if f.SrcName != "" {
		args = append(args, f.SrcName)
	}
	if f.DevID != "" {
		args = append(args, f.DevID)
	}
	return args
}

func isZeroMAC(s string) bool {
	t := strings.ReplaceAll(s, "\x00", "")
	return strings.TrimSpace(t) == ""
}

var _ = fmt.Sprintf
