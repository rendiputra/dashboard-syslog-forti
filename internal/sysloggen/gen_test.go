package sysloggen

import (
	"net/netip"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"dashboard-syslogd-forti/internal/syslog"
)

var baseTime = time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC)
var srcAddr = netip.MustParseAddr("10.10.0.1")

func parsePayload(t *testing.T, p Payload) *syslog.Record {
	t.Helper()
	rec := syslog.GetRecord()
	require.NoError(t, syslog.Parse(p.Data, srcAddr, baseTime, rec), "payload %s", p.Name)
	return rec
}

func TestAllTemplatesParseable(t *testing.T) {
	t.Parallel()
	for _, p := range All(baseTime, "FG01") {
		rec := parsePayload(t, p)
		assert.Equal(t, "FG01", rec.DevID, p.Name)
		assert.Equal(t, "root", rec.VD, p.Name)
		assert.False(t, rec.TS.IsZero(), p.Name)
		syslog.PutRecord(rec)
	}
}

func TestTemplateSemantics(t *testing.T) {
	t.Parallel()

	// start -> eff 0
	rec := parsePayload(t, TrafficStart(baseTime, "FG01"))
	assert.Equal(t, "0000000015", rec.LogID)
	assert.Zero(t, rec.EffSentByte)
	assert.Equal(t, "aa:bb:cc:dd:ee:ff", string(rec.SrcMAC[:]))
	syslog.PutRecord(rec)

	// interim idle sentdelta=0 -> eff 0 (bukan sentbyte kumulatif)
	rec = parsePayload(t, TrafficInterimZero(baseTime, "FG01"))
	assert.Equal(t, "0000000020", rec.LogID)
	assert.Zero(t, rec.EffSentByte)
	assert.True(t, rec.HasDelta)
	syslog.PutRecord(rec)

	// interim delta 500 -> eff 500
	rec = parsePayload(t, TrafficInterimDelta(baseTime, "FG01"))
	assert.Equal(t, uint64(500), rec.EffSentByte)
	assert.Equal(t, uint64(600), rec.EffRcvdByte)
	syslog.PutRecord(rec)

	// close tanpa delta -> eff = sentbyte/rcvdbyte
	rec = parsePayload(t, TrafficClose(baseTime, "FG01"))
	assert.Equal(t, uint64(1000), rec.EffSentByte)
	assert.Equal(t, uint64(2000), rec.EffRcvdByte)
	assert.Equal(t, "example.com", rec.DHost)
	syslog.PutRecord(rec)

	// close tanpa identitas (tanpa srcmac/user) -> tetap traffic valid untuk endpoint tracing
	rec = parsePayload(t, TrafficCloseNoIdentity(baseTime, "FG01"))
	assert.Equal(t, "0000000013", rec.LogID)
	assert.Equal(t, "10.10.20.99", rec.SrcIP.String())
	assert.Equal(t, [17]byte{}, rec.SrcMAC)
	assert.Equal(t, [17]byte{}, rec.MasterSrcMAC)
	assert.Empty(t, rec.User)
	assert.Empty(t, rec.UnauthUser)
	assert.Equal(t, uint64(700), rec.EffSentByte)
	syslog.PutRecord(rec)

	// perf-stat -> setup_rate_cps
	rec = parsePayload(t, PerfStat(baseTime, "FG01"))
	assert.Equal(t, "0100040704", rec.LogID)
	assert.Equal(t, uint32(777), rec.SetupRateCPS)
	assert.Equal(t, uint8(7), rec.CPUPct)
	syslog.PutRecord(rec)

	// config policy -> cfgattr dapat di-parse
	rec = parsePayload(t, ConfigPolicy(baseTime, "FG01"))
	assert.Equal(t, "firewall.policy", rec.CfgPath)
	parsed, ok := syslog.ParseCfgAttr(rec.CfgAttrRaw)
	require.True(t, ok)
	assert.Contains(t, parsed.Attr, "ip6-addr")
	assert.Contains(t, parsed.Attr, "comments")
	syslog.PutRecord(rec)

	// config malformed -> parse gagal
	rec = parsePayload(t, ConfigMalformed(baseTime, "FG01"))
	_, ok = syslog.ParseCfgAttr(rec.CfgAttrRaw)
	assert.False(t, ok)
	syslog.PutRecord(rec)

	// UTM IPS fields
	rec = parsePayload(t, UTMIPS(baseTime, "FG01"))
	assert.Equal(t, "utm", rec.Type)
	assert.Equal(t, "Test.IPS.Signature", rec.AttackName)
	assert.Equal(t, "CVE-2026-0001", rec.CVE)
	syslog.PutRecord(rec)

	// WebFilter/WebFilter hostname -> dhost fallback
	rec = parsePayload(t, UTMWebFilter(baseTime, "FG01"))
	assert.Equal(t, "bad.example", rec.DHost)
	syslog.PutRecord(rec)

	// DNS qname -> dhost
	rec = parsePayload(t, UTMDNS(baseTime, "FG01"))
	assert.Equal(t, "evil.example.test", rec.DHost)
	syslog.PutRecord(rec)

	// VPN + SDWAN
	rec = parsePayload(t, VPNSSL(baseTime, "FG01"))
	assert.Equal(t, "vpn", rec.Subtype)
	syslog.PutRecord(rec)

	rec = parsePayload(t, SDWANSLA(baseTime, "FG01"))
	assert.Equal(t, "sdwan", rec.Subtype)
	assert.Equal(t, float32(12.5), rec.LatencyMs)
	syslog.PutRecord(rec)
}
