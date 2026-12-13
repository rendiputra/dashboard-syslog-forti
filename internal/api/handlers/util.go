// Package handlers berisi HTTP handler fgt-api per modul dashboard.
package handlers

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"dashboard-syslogd-forti/internal/api/auth"
	chstate "dashboard-syslogd-forti/internal/clickhouse"
)

// UtilizationPct menghitung utilisasi % dari volume byte dalam durasi detik
// terhadap kapasitas Mbps. Mengembalikan -1 bila kapasitas <= 0 (handler -> null).
// Rumus: bits = bytes*8; mbps = bits/(dtik*1e6); pct = mbps/capacity*100.
func UtilizationPct(bytes uint64, windowSec int, capacityMbps float64) float64 {
	if capacityMbps <= 0 || windowSec <= 0 {
		return -1
	}
	mbps := float64(bytes) * 8 / (float64(windowSec) * 1e6)
	return mbps / capacityMbps * 100
}

// UtilizationPctDuplex memakai max(tx,rx) untuk link full-duplex.
func UtilizationPctDuplex(txBytes, rxBytes uint64, windowSec int, capacityMbps float64) float64 {
	if capacityMbps <= 0 || windowSec <= 0 {
		return -1
	}
	tx := float64(txBytes) * 8 / (float64(windowSec) * 1e6)
	rx := float64(rxBytes) * 8 / (float64(windowSec) * 1e6)
	m := tx
	if rx > m {
		m = rx
	}
	return m / capacityMbps * 100
}

func parseTimeParam(r *http.Request, name string) (time.Time, error) {
	v := strings.TrimSpace(r.URL.Query().Get(name))
	if v == "" {
		return time.Time{}, fmt.Errorf("parameter %s wajib (RFC3339)", name)
	}
	t, err := time.Parse(time.RFC3339, v)
	if err != nil {
		return time.Time{}, fmt.Errorf("parameter %s harus RFC3339: %w", name, err)
	}
	return t.UTC(), nil
}

func parseFilter(r *http.Request) (chstate.Filter, error) {
	from, err := parseTimeParam(r, "from")
	if err != nil {
		return chstate.Filter{}, err
	}
	to, err := parseTimeParam(r, "to")
	if err != nil {
		return chstate.Filter{}, err
	}
	q := r.URL.Query()
	f := chstate.Filter{
		From: from, To: to,
		DevID: q.Get("devid"), VD: q.Get("vd"),
		SrcIP: q.Get("srcip"), Mac: q.Get("mac"), User: q.Get("user"),
		DHost: q.Get("dhost"), SrcName: q.Get("srcname"), Action: q.Get("action"),
		Subtype: q.Get("subtype"), Severity: q.Get("severity"),
		AttackName: q.Get("attack_name"), CVE: q.Get("cve"),
		GroupBy:    q.Get("group_by"),
		HideSystem: q.Get("hide_system") == "true" || q.Get("hide_system") == "1",
	}
	if v := q.Get("limit"); v != "" {
		n, _ := strconv.Atoi(v)
		f.Limit = n
	}
	if v := q.Get("offset"); v != "" {
		n, _ := strconv.Atoi(v)
		f.Offset = n
	}
	f.UIChannel = strings.TrimSpace(q.Get("ui_channel"))
	f.CfgPath = strings.TrimSpace(q.Get("cfgpath"))
	if v := strings.TrimSpace(q.Get("admin_ip")); v != "" {
		// Kolom admin_ip bertipe IPv4: validasi ketat IPv4 (E6), IPv6/invalid -> 400.
		addr, err := netip.ParseAddr(v)
		if err != nil || !addr.Is4() {
			return chstate.Filter{}, fmt.Errorf("parameter admin_ip harus IPv4 valid")
		}
		f.AdminIP = addr.String()
	}
	return f, nil
}

func metaOf(f chstate.Filter) map[string]any {
	m := map[string]any{"from": f.From.Format(time.RFC3339), "to": f.To.Format(time.RFC3339)}
	if f.DevID != "" {
		m["devid"] = f.DevID
	}
	if f.VD != "" {
		m["vd"] = f.VD
	}
	return m
}

func claims(r *http.Request) *auth.Claims { return auth.ClaimsFromContext(r.Context()) }

func writeErr(w http.ResponseWriter, status int, code, msg string) {
	auth.WriteError(w, status, code, msg)
}

func writeCHErr(w http.ResponseWriter, err error) {
	status, code := chstate.MapCHError(err)
	if status == 500 {
		slog.Error("query ClickHouse gagal", "error", err)
		writeErr(w, 500, "internal", "query ClickHouse gagal")
		return
	}
	writeErr(w, status, code, err.Error())
}

func decodeBody(r *http.Request, dst any) error {
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	return dec.Decode(dst)
}

func urlParam(r *http.Request, name string) string { return chi.URLParam(r, name) }

func parseIDParam(r *http.Request, name string) (int64, error) {
	v := urlParam(r, name)
	n, err := strconv.ParseInt(v, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("parameter %s harus bilangan", name)
	}
	return n, nil
}
