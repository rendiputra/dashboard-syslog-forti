package clickhouse

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func mustFilter(t *testing.T, table string, f Filter) {
	t.Helper()
	require.NoError(t, ValidateRange(table, f))
}

func TestNoFinalInAnySQL(t *testing.T) {
	t.Parallel()
	from := time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC)
	to := from.Add(time.Hour)
	f := Filter{From: from, To: to, DevID: "FG01", VD: "root", Limit: 10}

	queries := []string{
		BandwidthSQL(f, "1m"),
		TalkersSQL(f),
		DestinationsSQL(f),
		ServicesSQL(f),
		SankeySQL(f),
		PoliciesSQL(f),
		EndpointTraceSQL(Filter{From: from, To: to, SrcIP: "10.0.0.1"}),
		RawSearchSQL(Filter{From: from, To: to, Limit: 10}),
		UTMSummarySQL(f), UTMListSQL(f),
		VPNSummarySQL(f), VPNBruteForceSQL(f), VPNListSQL(f),
		SDWANSeriesSQL(f),
		HealthSeriesSQL(f), ClockSkewSQL(f), ConfigAuditListSQL(f), ConfigAuditDetailSQL(),
		ExecutiveBandwidthSQL(f), DimDevicesSQL(), DimPoliciesSQL(),
	}
	topDhostSQL, _ := UTMTopDhostSQL(f)
	countriesSQL, _ := UTMCountriesSQL(f)
	attackMapSQL, _ := UTMAttackMapSQL(f)
	queries = append(queries, topDhostSQL, countriesSQL, attackMapSQL)
	for _, q := range queries {
		assert.NotContains(t, strings.ToUpper(q), " FINAL", "query mengandung FINAL: %s", q)
		// Nilai filter tes (devid FG01) tidak boleh muncul sebagai literal SQL terinterpolasi.
		assert.NotContains(t, q, "'FG01'", "devid harus ter-binding, bukan literal: %s", q)
	}
}

func TestEngineCorrectAggregations(t *testing.T) {
	t.Parallel()
	from := time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC)
	f := Filter{From: from, To: from.Add(time.Hour), Limit: 10}

	// SummingMergeTree -> sum(...)
	assert.Contains(t, BandwidthSQL(f, "1m"), "sum(sent_bytes)")
	assert.Contains(t, ServicesSQL(f), "sum(sent_bytes)")
	assert.Contains(t, SankeySQL(f), "sum(total_bytes)")
	assert.Contains(t, PoliciesSQL(f), "sum(hit_count)")

	// AggregatingMergeTree -> sumMerge/uniqMerge/minMerge/maxMerge
	assert.Contains(t, TalkersSQL(f), "sumMerge(sent_bytes)")
	assert.Contains(t, TalkersSQL(f), "uniqMerge(uniq_dst_ports)")
	assert.Contains(t, DestinationsSQL(f), "uniqMerge(uniq_src_ips)")
	assert.Contains(t, EndpointTraceSQL(f), "maxMerge(last_seen)")
	assert.Contains(t, EndpointTraceSQL(f), "minMerge(first_seen)")

	// dim_* ReplacingMergeTree -> argMax tanpa FINAL
	assert.Contains(t, DimDevicesSQL(), "argMax")
	assert.Contains(t, DimPoliciesSQL(), "argMax")
	// Kebijakan hygiene FULL OUTER JOIN
	assert.Contains(t, PoliciesSQL(f), "FULL OUTER JOIN")
}

// TestEndpointTraceIncludesLastDay: day_bucket adalah kolom Date bulat, jadi
// batas atas harus inklusif (<=). Dengan "< toDate(to)" hari terakhir jendela
// (termasuk hari berjalan) selalu terpotong dan Lacak Endpoint tampak kosong
// padahal data ada — terbukti di VM: "<" kosong, "<=" mengembalikan baris.
func TestUTMSecuritySQLBuilders(t *testing.T) {
	t.Parallel()
	from := time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC)
	f := Filter{From: from, To: from.Add(time.Hour), DevID: "FG01", VD: "root", Limit: 10}

	topQ, topArgs := UTMTopDhostSQL(f)
	assert.Contains(t, topQ, "dhost != ''")
	assert.Contains(t, topQ, "devid = ?")
	assert.Contains(t, topQ, "vd = ?")
	assert.NotContains(t, strings.ToUpper(topQ), " FINAL")
	assert.Equal(t, strings.Count(topQ, "?"), len(topArgs))
	assert.NotContains(t, topQ, "'FG01'")

	countriesQ, countriesArgs := UTMCountriesSQL(f)
	assert.Contains(t, countriesQ, "devid = ?")
	assert.Contains(t, countriesQ, "vd = ?")
	assert.NotContains(t, countriesQ, "'FG01'")
	assert.Equal(t, strings.Count(countriesQ, "?"), len(countriesArgs))

	ipsQ, ipsArgs := UTMCountryIPsSQL(f, []string{"Reserved", "RU"})
	assert.Contains(t, ipsQ, "srccountry IN (?, ?)")
	assert.Contains(t, ipsQ, "devid = ?")
	assert.Equal(t, strings.Count(ipsQ, "?"), len(ipsArgs))

	attackQ, attackArgs := UTMAttackMapSQL(f)
	assert.Contains(t, attackQ, "devid = ?")
	assert.Contains(t, attackQ, "LIMIT ?")
	assert.NotContains(t, attackQ, "'FG01'")
	assert.Equal(t, strings.Count(attackQ, "?"), len(attackArgs))
}

func TestEndpointTraceIncludesLastDay(t *testing.T) {
	t.Parallel()
	from := time.Date(2026, 12, 14, 0, 0, 0, 0, time.UTC)
	f := Filter{From: from, To: from.Add(24 * time.Hour), SrcIP: "192.168.44.56", Limit: 10}
	q := EndpointTraceSQL(f)
	assert.Contains(t, q, "day_bucket >= toDate(?) AND day_bucket <= toDate(?)",
		"batas akhir day_bucket harus inklusif agar hari terakhir tidak terpotong")
	assert.NotContains(t, q, "day_bucket < toDate(?)")
	// Jumlah placeholder tidak berubah: from,to tetap dua arg pertama handler.
	assert.Equal(t, 3, strings.Count(q, "?"), "from,to,srcip")
}

func TestValidateRangeTTL(t *testing.T) {
	t.Parallel()
	now := time.Now().UTC()
	mustFilter(t, TableLogsRaw, Filter{From: now.Add(-29 * 24 * time.Hour), To: now})
	assert.Error(t, ValidateRange(TableLogsRaw, Filter{From: now.Add(-31 * 24 * time.Hour), To: now}))
	assert.Error(t, ValidateRange(TableLogsRaw, Filter{From: now, To: now.Add(-time.Hour)}))
	mustFilter(t, TableTrafficBandwidth1m, Filter{From: now.Add(-89 * 24 * time.Hour), To: now})
	assert.Error(t, ValidateRange(TableTrafficBandwidth1m, Filter{From: now.Add(-91 * 24 * time.Hour), To: now}))
	mustFilter(t, TableConfigAudit, Filter{From: now.Add(-1000 * 24 * time.Hour), To: now})
	assert.Error(t, ValidateRange("unknown_table", Filter{From: now.Add(-time.Hour), To: now}))
}

func TestClampLimits(t *testing.T) {
	t.Parallel()
	assert.Equal(t, 100, ClampTopLimit(1000))
	assert.Equal(t, 10, ClampTopLimit(10))
	assert.Equal(t, 10, ClampTopLimit(0)) // default
	assert.Equal(t, 200, ClampRawLimit(100000))
	assert.Equal(t, 50, ClampRawLimit(50))
}

func TestFilterArgsAreBound(t *testing.T) {
	t.Parallel()
	from := time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC)
	f := Filter{From: from, To: from.Add(time.Hour), DevID: "FG01'; DROP TABLE x; --", VD: "root", Limit: 5}
	q, args := TalkersSQLArgs(f)
	// Nilai berbahaya harus menjadi argumen, bukan bagian dari SQL.
	assert.NotContains(t, q, "DROP TABLE")
	found := false
	for _, a := range args {
		if s, ok := a.(string); ok && s == f.DevID {
			found = true
		}
	}
	assert.True(t, found, "devid berbahaya harus ter-binding sebagai arg")
}

func TestConfigAuditNewFiltersBoundAndNoFinal(t *testing.T) {
	t.Parallel()
	from := time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC)
	f := Filter{From: from, To: from.Add(time.Hour), DevID: "FG01", VD: "root",
		User: "admin", UIChannel: "GUI", AdminIP: "10.10.1.50", CfgPath: "firewall.policy", Limit: 10}
	q := ConfigAuditListSQL(f)
	assert.Contains(t, q, "ui_channel = ?")
	assert.Contains(t, q, "admin_ip = ?")
	assert.Contains(t, q, "cfgpath = ?")
	assert.NotContains(t, strings.ToUpper(q), " FINAL")
	// Nilai tidak boleh menjadi literal SQL (binding penuh).
	for _, v := range []string{"'GUI'", "'10.10.1.50'", "'firewall.policy'", "'admin'"} {
		assert.NotContains(t, q, v)
	}
	// Jumlah placeholder harus cocok dengan args handler (dibuktikan TestConfigAuditArgsMatchSQL di handlers).
	assert.Equal(t, 8, strings.Count(q, "?"), "from,to,devid,vd,user,ui_channel,admin_ip,cfgpath")
	// Nilai injeksi tidak pernah masuk teks SQL.
	f2 := f
	f2.CfgPath = "x' OR 1=1 --"
	assert.NotContains(t, ConfigAuditListSQL(f2), "OR 1=1")
}
