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

func (s *Server) handleUTMSummary(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableUTMEvents, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	rows, err := s.deps.CH.Query(ctx, chstate.UTMSummarySQL(f), timeArgs(f)...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		Subtype  string `json:"subtype"`
		Severity string `json:"severity"`
		Count    uint64 `json:"count"`
	}
	var out []row
	for rows.Next() {
		var rw row
		if err := rows.Scan(&rw.Subtype, &rw.Severity, &rw.Count); err != nil {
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

func (s *Server) handleUTMTimeline(w http.ResponseWriter, r *http.Request) {
	// Timeline = summary yang sama dikelompokkan waktu di sisi klien/frontend;
	// endpoint ini mengembalikan series per subtype memakai summary query mentah.
	s.handleUTMSummary(w, r)
}

func (s *Server) handleUTMTopDhost(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableUTMEvents, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	q := `SELECT dhost, category, severity, count() AS cnt FROM fgt_utm_events
		WHERE ts >= ? AND ts < ? GROUP BY dhost, category, severity ORDER BY cnt DESC LIMIT ?`
	rows, err := s.deps.CH.Query(ctx, q, f.From, f.To, chstate.ClampTopLimit(f.Limit))
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		DHost    string `json:"dhost"`
		Category string `json:"category"`
		Severity string `json:"severity"`
		Count    uint64 `json:"count"`
	}
	var out []row
	for rows.Next() {
		var rw row
		if err := rows.Scan(&rw.DHost, &rw.Category, &rw.Severity, &rw.Count); err != nil {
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

func (s *Server) handleUTMCountries(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableUTMEvents, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	q := `SELECT srccountry, count() AS cnt FROM fgt_utm_events
		WHERE ts >= ? AND ts < ? GROUP BY srccountry ORDER BY cnt DESC`
	rows, err := s.deps.CH.Query(ctx, q, f.From, f.To)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		CountryName string  `json:"country_name"`
		ISO2        *string `json:"iso2"`
		ISO3        *string `json:"iso3"`
		Handled     bool    `json:"handled"`
		Count       uint64  `json:"count"`
	}
	var out []row
	for rows.Next() {
		var name string
		var cnt uint64
		if err := rows.Scan(&name, &cnt); err != nil {
			writeCHErr(w, err)
			return
		}
		c := geoip.LookupCountry(name)
		rw := row{CountryName: name, Handled: c.Handled, Count: cnt}
		if c.ISO2 != "" {
			rw.ISO2, rw.ISO3 = &c.ISO2, &c.ISO3
		}
		out = append(out, rw)
	}
	if out == nil {
		out = []row{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}

func (s *Server) handleUTMAttackMap(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableUTMEvents, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	q := `SELECT srcip, count() AS cnt FROM fgt_utm_events
		WHERE ts >= ? AND ts < ? GROUP BY srcip ORDER BY cnt DESC LIMIT ?`
	rows, err := s.deps.CH.Query(ctx, q, f.From, f.To, chstate.ClampTopLimit(f.Limit))
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	type row struct {
		SrcIP string         `json:"srcip"`
		Count uint64         `json:"count"`
		City  *geoip.CityHit `json:"city"`
	}
	var out []row
	for rows.Next() {
		var ip net.IP
		var cnt uint64
		if err := rows.Scan(&ip, &cnt); err != nil {
			writeCHErr(w, err)
			return
		}
		rw := row{SrcIP: ip.String(), Count: cnt}
		if addr, err := netip.ParseAddr(rw.SrcIP); err == nil && !addr.IsPrivate() && !addr.IsLoopback() {
			rw.City = cityFor(s, addr.String())
		}
		out = append(out, rw)
	}
	if out == nil {
		out = []row{}
	}
	meta := metaOf(f)
	meta["geoip_city_available"] = s.deps.City != nil && s.deps.City.Available()
	auth.WriteJSON(w, http.StatusOK, out, meta)
}

func (s *Server) handleUTMEvents(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	if err := chstate.ValidateRange(chstate.TableUTMEvents, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}
	// Argumen: From, To, lalu filter kondisional builder (subtype/severity/attack/cve).
	args := []any{f.From, f.To}
	if f.DevID != "" {
		args = append(args, f.DevID)
	}
	if f.VD != "" {
		args = append(args, f.VD)
	}
	if f.Subtype != "" {
		args = append(args, f.Subtype)
	}
	if f.Severity != "" {
		args = append(args, f.Severity)
	}
	if f.AttackName != "" {
		args = append(args, f.AttackName)
	}
	if f.CVE != "" {
		args = append(args, f.CVE)
	}
	rows, err := s.deps.CH.Query(ctx, chstate.UTMListSQL(f), args...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	defer rows.Close()
	var out []map[string]any
	for rows.Next() {
		var ts time.Time
		var devid, vd, subtype, severity, action string
		var srcip, dstip net.IP
		var dstport uint16
		var user, srccountry, dstcountry string
		var policyid uint32
		var attack, cve, category, dhost, url, filename, direction string
		var sessionid uint64
		var msg string
		if err := rows.Scan(&ts, &devid, &vd, &subtype, &severity, &action, &srcip, &dstip, &dstport, &user,
			&srccountry, &dstcountry, &policyid, &attack, &cve, &category, &dhost, &url, &filename, &direction, &sessionid, &msg); err != nil {
			writeCHErr(w, err)
			return
		}
		out = append(out, map[string]any{
			"ts": ts.Format(time.RFC3339Nano), "devid": devid, "vd": vd, "subtype": subtype,
			"severity": severity, "action": action, "srcip": srcip.String(), "dstip": dstip.String(),
			"dstport": dstport, "user": user, "srccountry": srccountry, "dstcountry": dstcountry,
			"policyid": policyid, "attack_name": attack, "cve": cve, "category": category,
			"dhost": dhost, "url": url, "filename": filename, "direction": direction,
			"sessionid": sessionid, "msg": msg,
		})
	}
	if out == nil {
		out = []map[string]any{}
	}
	auth.WriteJSON(w, http.StatusOK, out, metaOf(f))
}
