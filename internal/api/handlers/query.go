package handlers

import (
	"context"
	"net/http"
	"net/netip"

	chstate "dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/geoip"
)

// chQuery menjalankan query dan memanggil scan per baris.
func (s *Server) chQuery(w http.ResponseWriter, r *http.Request, table string, f chstate.Filter, sql string, args []any, scan func() error) bool {
	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return false
	}
	if err := chstate.ValidateRange(table, f); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return false
	}
	ctx, cancel := context.WithTimeout(r.Context(), chstate.QueryTimeout)
	defer cancel()
	rows, err := s.deps.CH.Query(ctx, sql, args...)
	if err != nil {
		writeCHErr(w, err)
		return false
	}
	defer rows.Close()
	for rows.Next() {
		if err := scanWith(rows, scan); err != nil {
			writeCHErr(w, err)
			return false
		}
	}
	if err := rows.Err(); err != nil {
		writeCHErr(w, err)
		return false
	}
	return true
}

type rowScanner interface{ Scan(dest ...any) error }

func scanWith(rows rowScanner, scan func() error) error { return scan() }

// --- helper filter waktu bersama ---

func filterFromRequest(w http.ResponseWriter, r *http.Request) (chstate.Filter, bool) {
	f, err := parseFilter(r)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return chstate.Filter{}, false
	}
	return f, true
}

func windowSeconds(f chstate.Filter) int {
	d := int(f.To.Sub(f.From).Seconds())
	if d <= 0 {
		return 60
	}
	return d
}

// enrichCountry menambahkan ISO ke nama negara FortiOS.
func enrichCountry(name string) map[string]any {
	c := geoip.LookupCountry(name)
	m := map[string]any{"country_name": name, "handled": c.Handled}
	if c.ISO2 != "" {
		m["iso2"] = c.ISO2
		m["iso3"] = c.ISO3
	} else {
		m["iso2"] = nil
		m["iso3"] = nil
	}
	return m
}

func cityFor(s *Server, ipStr string) *geoip.CityHit {
	if s.deps.City == nil || !s.deps.City.Available() {
		return nil
	}
	addr, err := netip.ParseAddr(ipStr)
	if err != nil {
		return nil
	}
	return s.deps.City.Lookup(addr)
}
