package syslog

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParseCfgAttr(t *testing.T) {
	cases := []struct {
		name     string
		raw      string
		wantAttr []string
		wantOld  []string
		wantNew  []string
	}{
		{
			name:     "edit dengan spasi",
			raw:      `srcintf[port1->port2] dstintf[wan1->wan2]`,
			wantAttr: []string{"srcintf", "dstintf"},
			wantOld:  []string{"port1", "wan1"},
			wantNew:  []string{"port2", "wan2"},
		},
		{
			name:     "tanpa spasi + ipv6 bracket",
			raw:      `srcintf[port1->port2]dstintf[wan1->wan2]ip6-addr[::/0->2001:db8::/32]`,
			wantAttr: []string{"srcintf", "dstintf", "ip6-addr"},
			wantOld:  []string{"port1", "wan1", "::/0"},
			wantNew:  []string{"port2", "wan2", "2001:db8::/32"},
		},
		{
			name:     "add tanpa panah",
			raw:      `name[AllowWeb]`,
			wantAttr: []string{"name"},
			wantOld:  []string{""},
			wantNew:  []string{"AllowWeb"},
		},
		{
			name:     "kutip berisi kurung dan panah di dalam kutip",
			raw:      `comments["a]b"->"c[d]"]`,
			wantAttr: []string{"comments"},
			wantOld:  []string{`"a]b"`},
			wantNew:  []string{`"c[d]"`},
		},
		{
			name:     "panah di dalam kutip tidak memecah",
			raw:      `comments["x->y"]`,
			wantAttr: []string{"comments"},
			wantOld:  []string{""},
			wantNew:  []string{`"x->y"`},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := ParseCfgAttr(tc.raw)
			require.True(t, ok, "raw=%s", tc.raw)
			assert.Equal(t, tc.wantAttr, got.Attr)
			assert.Equal(t, tc.wantOld, got.Old)
			assert.Equal(t, tc.wantNew, got.New)
		})
	}
}

func TestParseCfgAttrMalformed(t *testing.T) {
	for _, raw := range []string{
		`srcintf[port1->port2`,
		`comments["unterminated`,
		``,
		`no-brackets-here`,
		`x]y[`,
	} {
		got, ok := ParseCfgAttr(raw)
		assert.False(t, ok, "raw=%q harus gagal", raw)
		assert.Empty(t, got.Attr)
		assert.Empty(t, got.Old)
		assert.Empty(t, got.New)
	}
}

func TestParseUIAndSystemEvent(t *testing.T) {
	cases := []struct {
		ui      string
		admin   string
		channel string
		ip      string
		system  bool
	}{
		{`GUI(10.10.1.50)`, "admin", "GUI", "10.10.1.50", false},
		{`ssh(10.10.1.50)`, "operator", "ssh", "10.10.1.50", false},
		{`https(10.10.1.50)`, "admin", "https", "10.10.1.50", false},
		{`daemon`, "", "daemon", "", true},
		{`GUI(10.10.1.50)`, "", "GUI", "10.10.1.50", true}, // admin kosong -> sistem
		{`daemon`, "fgfmd", "daemon", "", true},
	}
	for _, tc := range cases {
		rec := GetRecord()
		rec.AdminUser = tc.admin
		rec.UIChannel, rec.AdminIP = parseUI(tc.ui)
		if tc.ip == "" {
			assert.Equal(t, "0.0.0.0", rec.AdminIP.String())
		} else {
			assert.Equal(t, tc.ip, rec.AdminIP.String())
		}
		assert.Equal(t, tc.channel, rec.UIChannel, "ui=%s", tc.ui)
		assert.Equal(t, tc.system, rec.ComputeIsSystemEvent(), "ui=%s admin=%s", tc.ui, tc.admin)
		PutRecord(rec)
	}
}

func TestIsConfigAudit(t *testing.T) {
	for _, id := range []string{"0100044544", "0100044545", "0100044546", "0100044547", "0100044548"} {
		assert.True(t, IsConfigAudit(id), id)
	}
	for _, id := range []string{"0000000013", "0100040704", "0100044543", "0100044549", ""} {
		assert.False(t, IsConfigAudit(id), id)
	}
}

func TestConserveEvents(t *testing.T) {
	isEv, enter := IsCLIConserveEvent("0100022011")
	assert.True(t, isEv)
	assert.True(t, enter)
	isEv, enter = IsCLIConserveEvent("0100022012")
	assert.True(t, isEv)
	assert.False(t, enter)
	isEv, _ = IsCLIConserveEvent("0100040704")
	assert.False(t, isEv)
}
