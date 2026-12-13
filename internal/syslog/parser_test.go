package syslog

import (
	"fmt"
	"net/netip"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var testIngest = time.Date(2026, 12, 12, 0, 0, 5, 0, time.UTC)
var testSrc = netip.MustParseAddr("10.10.0.1")

func parseOne(t *testing.T, payload string) *Record {
	t.Helper()
	rec := GetRecord()
	require.NoError(t, Parse([]byte(payload), testSrc, testIngest, rec))
	return rec
}

func TestParseTrafficCloseNoDelta(t *testing.T) {
	rec := parseOne(t, `<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 tz="+0700" devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000013" type="traffic" subtype="forward" level="notice" action="accept" sessionid=12345 srcip=10.10.20.45 srcport=54321 srcintf="port1" srcmac="AA:BB:CC:DD:EE:FF" dstip=8.8.8.8 dstport=443 dstintf="wan1" dstmac="11:22:33:44:55:66" proto=6 policyid=10 policyname="Internet" service="HTTPS" sentbyte=1000 rcvdbyte=2000 sentpkt=3 rcvdpkt=4 duration=12 msg="close"`)
	defer PutRecord(rec)

	assert.Equal(t, "FGTEST01", rec.DevID)
	assert.Equal(t, "FGT-01", rec.DevName)
	assert.Equal(t, "root", rec.VD)
	assert.Equal(t, "0000000013", rec.LogID)
	assert.Equal(t, "traffic", rec.Type)
	assert.Equal(t, uint64(1000), rec.EffSentByte)
	assert.Equal(t, uint64(2000), rec.EffRcvdByte)
	assert.False(t, rec.HasDelta)
	assert.Equal(t, uint64(1797033600), rec.Eventtime)
	assert.Equal(t, "aa:bb:cc:dd:ee:ff", string(rec.SrcMAC[:]))
	assert.Equal(t, "11:22:33:44:55:66", string(rec.DstMAC[:]))
	// 10 digit eventtime = detik UTC -> ts
	assert.Equal(t, time.Unix(1797033600, 0).UTC(), rec.TS)
	assert.Equal(t, testIngest, rec.IngestTS)
}

func TestParseSessionStartZeroEff(t *testing.T) {
	rec := parseOne(t, `<189>date=2026-12-12 time=00:00:00 eventtime=1797033600000000000 devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000015" type="traffic" subtype="forward" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 sentbyte=0 rcvdbyte=0 sentpkt=1`)
	defer PutRecord(rec)

	assert.Zero(t, rec.EffSentByte)
	assert.Zero(t, rec.EffRcvdByte)
	// 19 digit = nanodetik UTC
	assert.Equal(t, time.Unix(0, 1797033600000000000).UTC(), rec.TS)
}

func TestParseIdleInterimSentDeltaZero(t *testing.T) {
	// Kasus kritis: sentdelta=0 (idle) bersama sentbyte kumulatif besar.
	// eff HARUS 0 (pakai delta), BUKAN 50000 (nonaktifkan double-count).
	rec := parseOne(t, `<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000020" type="traffic" subtype="forward" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 sentbyte=50000 rcvdbyte=60000 sentdelta=0 rcvddelta=0`)
	defer PutRecord(rec)

	assert.Zero(t, rec.EffSentByte, "idle interim sentdelta=0 harus memakai delta (0), bukan sentbyte kumulatif")
	assert.Zero(t, rec.EffRcvdByte)
	assert.True(t, rec.HasDelta)
	assert.True(t, rec.HasSentDelta)
}

func TestParseInterimWithDelta(t *testing.T) {
	rec := parseOne(t, `<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000020" type="traffic" subtype="forward" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 sentbyte=50000 rcvdbyte=60000 sentdelta=500 rcvddelta=600`)
	defer PutRecord(rec)

	assert.Equal(t, uint64(500), rec.EffSentByte)
	assert.Equal(t, uint64(600), rec.EffRcvdByte)
	assert.True(t, rec.HasDelta)
}

func TestParseNormalization(t *testing.T) {
	rec := parseOne(t, `<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000013" type="traffic" subtype="forward" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 srcmac="AA:BB:CC:DD:EE:FF" mastersrcmac="invalid" dstmac="" srchwvendor="VMware" dstname="example.com" poluuid="123e4567-e89b-12d3-a456-426614174000" sentbyte=10 rcvdbyte=20 unknownkey="some value" msg="say \"hi\" there"`)
	defer PutRecord(rec)

	assert.Equal(t, "aa:bb:cc:dd:ee:ff", string(rec.SrcMAC[:]))
	assert.Equal(t, [17]byte{}, rec.MasterSrcMAC) // invalid -> zero bytes
	assert.Equal(t, [17]byte{}, rec.DstMAC)
	assert.Equal(t, "VMware", rec.HWVendor)
	assert.Equal(t, "example.com", rec.DHost)
	assert.Equal(t, [16]byte{0x12, 0x3e, 0x45, 0x67, 0xe8, 0x9b, 0x12, 0xd3, 0xa4, 0x56, 0x42, 0x66, 0x14, 0x17, 0x40, 0x00}, rec.PolUUID)
	assert.Equal(t, "some value", rec.Extra["unknownkey"])
	assert.Equal(t, `say "hi" there`, rec.Msg)
}

func TestDHostFallbackChain(t *testing.T) {
	cases := []struct {
		name string
		kv   string
		want string
	}{
		{"dstname wins", `dstname="a.example" hostname="b.example" qname="c.example"`, "a.example"},
		{"hostname second", `hostname="b.example" qname="c.example"`, "b.example"},
		{"qname last", `qname="c.example"`, "c.example"},
		{"none empty", ``, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			payload := `<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000013" type="traffic" subtype="forward" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 sentbyte=1 rcvdbyte=2 ` + tc.kv
			rec := parseOne(t, payload)
			defer PutRecord(rec)
			assert.Equal(t, tc.want, rec.DHost)
		})
	}
}

func TestEventtimeFallbackDateTimeTz(t *testing.T) {
	// Tanpa eventtime: gabung date + time + tz (+0700).
	rec := parseOne(t, `<189>date=2026-12-12 time=07:00:00 tz="+0700" devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000013" type="traffic" subtype="forward" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 sentbyte=1 rcvdbyte=2`)
	defer PutRecord(rec)

	// 2026-12-12T07:00:00+07:00 == 2026-12-12T00:00:00Z
	assert.Equal(t, time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC), rec.TS)
	assert.Equal(t, "+0700", rec.TZ)
}

func TestNormalizeMAC(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want string
	}{
		{"uppercase", "AA:BB:CC:DD:EE:FF", "aa:bb:cc:dd:ee:ff"},
		{"mixed", "Aa:Bb:Cc:Dd:Ee:Ff", "aa:bb:cc:dd:ee:ff"},
		{"empty", "", ""},
		{"invalid short", "AA:BB", ""},
		{"invalid hex", "GG:BB:CC:DD:EE:FF", ""},
		{"no colons", "AABBCCDDEEFF", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var dst [17]byte
			NormalizeMAC(&dst, tc.in)
			if tc.want == "" {
				assert.Equal(t, [17]byte{}, dst)
			} else {
				assert.Equal(t, tc.want, string(dst[:]))
			}
		})
	}
}

func TestParsePolUUIDInvalid(t *testing.T) {
	rec := parseOne(t, `<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000013" type="traffic" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 poluuid="not-a-uuid" sentbyte=1 rcvdbyte=1`)
	defer PutRecord(rec)
	assert.Equal(t, [16]byte{}, rec.PolUUID)
}

func BenchmarkParseTraffic(b *testing.B) {
	payload := []byte(`<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 tz="+0700" devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000013" type="traffic" subtype="forward" level="notice" action="accept" sessionid=12345 srcip=10.10.20.45 srcport=54321 srcintf="port1" srcmac="AA:BB:CC:DD:EE:FF" dstip=8.8.8.8 dstport=443 dstintf="wan1" dstmac="11:22:33:44:55:66" proto=6 policyid=10 policyname="Internet" service="HTTPS" sentbyte=1000 rcvdbyte=2000 sentpkt=3 rcvdpkt=4 duration=12 msg="close"`)
	src := netip.MustParseAddr("10.10.0.1")
	ingest := time.Date(2026, 12, 12, 0, 0, 5, 0, time.UTC)
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		rec := GetRecord()
		if err := Parse(payload, src, ingest, rec); err != nil {
			b.Fatal(err)
		}
		PutRecord(rec)
	}
}

func ExampleParse() {
	rec := GetRecord()
	payload := []byte(`<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000013" type="traffic" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 sentbyte=100 rcvdbyte=200 srcmac="AA:BB:CC:DD:EE:FF"`)
	if err := Parse(payload, netip.MustParseAddr("10.10.0.1"), time.Unix(1797033600, 0).UTC(), rec); err != nil {
		fmt.Println("err:", err)
		return
	}
	fmt.Printf("%s eff=%d mac=%s\n", rec.LogID, rec.EffSentByte, string(rec.SrcMAC[:]))
	PutRecord(rec)
	// Output: 0000000013 eff=100 mac=aa:bb:cc:dd:ee:ff
}

func TestParseNoRawAndLazyExtra(t *testing.T) {
	// RED Fase 6: ParseOpts{StoreRaw:false} tidak mengisi RawLog; traffic bersih tanpa key tak dikenal TIDAK mengalokasikan Extra.
	rec := GetRecord()
	defer PutRecord(rec)
	payload := []byte(`<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 tz="+0700" devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000013" type="traffic" subtype="forward" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 sentbyte=1 rcvdbyte=2`)
	require.NoError(t, ParseWithOptions(payload, testSrc, testIngest, rec, ParseOptions{StoreRaw: false}))
	assert.Empty(t, rec.RawLog)
	// Extra boleh nil (record baru) atau map kosong hasil reuse pool; yang terlarang adalah entri tak dikenal.
	assert.Empty(t, rec.Extra, "traffic tanpa unknown key tidak boleh memiliki entri Extra")
	// PutRecord -> parse event dengan unknown key memakai Record yang sama: Extra dibuat lazy dan benar.
	PutRecord(rec)
	rec2 := GetRecord()
	defer PutRecord(rec2)
	require.NoError(t, ParseWithOptions([]byte(`<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FGT-01" vd="root" logid="0000000013" type="traffic" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 weirdkey="v1"`), testSrc, testIngest, rec2, ParseOptions{StoreRaw: false}))
	assert.Equal(t, "v1", rec2.Extra["weirdkey"])
}

func BenchmarkParseTrafficNoRaw(b *testing.B) {
	payload := []byte(`<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 tz="+0700" devid="FGTEST01" devname="FGT-01" vd="root" logid="0000000013" type="traffic" subtype="forward" level="notice" action="accept" sessionid=12345 srcip=10.10.20.45 srcport=54321 srcintf="port1" srcmac="AA:BB:CC:DD:EE:FF" dstip=8.8.8.8 dstport=443 dstintf="wan1" dstmac="11:22:33:44:55:66" proto=6 policyid=10 policyname="Internet" service="HTTPS" sentbyte=1000 rcvdbyte=2000 sentpkt=3 rcvdpkt=4 duration=12 msg="close"`)
	src := netip.MustParseAddr("10.10.0.1")
	ingest := time.Date(2026, 12, 12, 0, 0, 5, 0, time.UTC)
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		rec := GetRecord()
		if err := ParseWithOptions(payload, src, ingest, rec, ParseOptions{StoreRaw: false}); err != nil {
			b.Fatal(err)
		}
		PutRecord(rec)
	}
}
