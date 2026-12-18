package handlers

import (
	"net"
	"net/http"
	"net/netip"
	"sort"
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
	q, args := chstate.UTMTopDhostSQL(f)
	rows, err := s.deps.CH.Query(ctx, q, args...)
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
	q, args := chstate.UTMCountriesSQL(f)
	rows, err := s.deps.CH.Query(ctx, q, args...)
	if err != nil {
		writeCHErr(w, err)
		return
	}
	type rawCountry struct {
		name  string
		count uint64
	}
	var raw []rawCountry
	unmappedNames := map[string]bool{}
	var unmappedOrder []string
	for rows.Next() {
		var name string
		var cnt uint64
		if err := rows.Scan(&name, &cnt); err != nil {
			rows.Close()
			writeCHErr(w, err)
			return
		}
		raw = append(raw, rawCountry{name: name, count: cnt})
		if c := geoip.LookupCountry(name); c.ISO2 == "" {
			if !unmappedNames[name] {
				unmappedNames[name] = true
				unmappedOrder = append(unmappedOrder, name)
			}
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		writeCHErr(w, err)
		return
	}
	rows.Close()

	type row struct {
		CountryName string  `json:"country_name"`
		ISO2        *string `json:"iso2"`
		ISO3        *string `json:"iso3"`
		Handled     bool    `json:"handled"`
		Count       uint64  `json:"count"`
	}
	lookupRow := func(name string, cnt uint64) row {
		c := geoip.LookupCountry(name)
		rw := row{CountryName: name, Handled: c.Handled, Count: cnt}
		if c.ISO2 != "" {
			rw.ISO2, rw.ISO3 = &c.ISO2, &c.ISO3
		}
		return rw
	}
	mapped := map[string]row{}
	addRow := func(rw row) {
		key := rw.CountryName
		if rw.ISO3 != nil {
			key = *rw.ISO3
		} else {
			key = "unmapped:" + rw.CountryName
		}
		if existing, ok := mapped[key]; ok {
			existing.Count += rw.Count
			mapped[key] = existing
		} else {
			mapped[key] = rw
		}
	}

	cityAvailable := s.deps.City != nil && s.deps.City.Available()
	if cityAvailable && len(unmappedOrder) > 0 {
		// GeoIP City fallback by srcip for unmapped source-country labels.
		ipq, ipArgs := chstate.UTMCountryIPsSQL(f, unmappedOrder)
		ipRows, ipErr := s.deps.CH.Query(ctx, ipq, ipArgs...)
		if ipErr == nil {
			for ipRows.Next() {
				var country string
				var ip net.IP
				var cnt uint64
				if err := ipRows.Scan(&country, &ip, &cnt); err != nil {
					break
				}
				resolvedName := country
				if hit := cityFor(s, ip.String()); hit != nil {
					resolvedLabel := hit.Country
					if resolvedLabel == "" {
						resolvedLabel = hit.ISO2
					}
					if resolvedLabel != "" {
						resolvedName = resolvedLabel
					}
				}
				addRow(lookupRow(resolvedName, cnt))
			}
			ipRows.Close()
			for _, item := range raw {
				if geoip.LookupCountry(item.name).ISO2 != "" {
					addRow(lookupRow(item.name, item.count))
				}
			}
		} else {
			for _, item := range raw {
				addRow(lookupRow(item.name, item.count))
			}
		}
	} else {
		for _, item := range raw {
			addRow(lookupRow(item.name, item.count))
		}
	}

	out := make([]row, 0, len(mapped))
	for _, item := range mapped {
		out = append(out, item)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Count != out[j].Count {
			return out[i].Count > out[j].Count
		}
		return out[i].CountryName < out[j].CountryName
	})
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
	q, args := chstate.UTMAttackMapSQL(f)
	rows, err := s.deps.CH.Query(ctx, q, args...)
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
		if addr, err := netip.ParseAddr(rw.SrcIP); err == nil &&
			addr.IsGlobalUnicast() && !addr.IsPrivate() {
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
