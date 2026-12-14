// Package sysloggen berisi templat payload syslog FortiOS native `default`
// untuk generator sintetis dan fixture test. Format header: <189>date=...
package sysloggen

import (
	"fmt"
	"time"
)

// Payload adalah satu paket syslog siap kirim.
type Payload struct {
	Name string
	Data []byte
}

// header membangun preamble native FortiOS: <189>date=... time=... eventtime=...
// eventtime memakai nanodetik epoch (19 digit) agar ts akurat tanpa bergantung tz.
func header(t time.Time, devid, devname, vd string) string {
	return fmt.Sprintf(`<189>date=%s time=%s eventtime=%d tz="+0700" devid="%s" devname="%s" vd="%s"`,
		t.Format("2006-01-02"), t.Format("15:04:05"), t.UnixNano(), devid, devname, vd)
}

// Perhatian: MAC sengaja uppercase untuk membuktikan normalisasi parser.
// sessionid tetap agar rollup dapat di-assert deterministik.

func TrafficStart(t time.Time, devid string) Payload {
	return Payload{"traffic-start", []byte(fmt.Sprintf(
		`%s logid="0000000015" type="traffic" subtype="forward" level="notice" action="accept" sessionid=424242 srcip=10.10.20.45 srcport=54321 srcintf="port1" srcmac="AA:BB:CC:DD:EE:FF" mastersrcmac="AA:BB:CC:DD:EE:FF" dstip=8.8.8.8 dstport=443 dstintf="wan1" dstmac="11:22:33:44:55:66" dhost="example.com" dstname="example.com" proto=6 policyid=10 poluuid="123e4567-e89b-12d3-a456-426614174000" policyname="Internet" service="HTTPS" app="SSL" appcat="Web" apprisk="low" user="alice" srcname="laptop-alice" osname="Windows" devtype="PC" srchwvendor="VMware" srccountry="ID" dstcountry="US" duration=0 sentbyte=0 rcvdbyte=0 sentpkt=1 rcvdpkt=0 msg="session start"`,
		header(t, devid, "FGT-01", "root")))}
}

func TrafficInterimZero(t time.Time, devid string) Payload {
	return Payload{"traffic-interim-zero", []byte(fmt.Sprintf(
		`%s logid="0000000020" type="traffic" subtype="forward" level="notice" action="accept" sessionid=424242 srcip=10.10.20.45 srcport=54321 srcintf="port1" srcmac="AA:BB:CC:DD:EE:FF" dstip=8.8.8.8 dstport=443 dstintf="wan1" dstname="example.com" proto=6 policyid=10 policyname="Internet" service="HTTPS" duration=60 sentbyte=50000 rcvdbyte=60000 sentdelta=0 rcvddelta=0 sentpkt=500 rcvdpkt=600 msg="interim idle"`,
		header(t, devid, "FGT-01", "root")))}
}

func TrafficInterimDelta(t time.Time, devid string) Payload {
	return Payload{"traffic-interim-delta", []byte(fmt.Sprintf(
		`%s logid="0000000020" type="traffic" subtype="forward" level="notice" action="accept" sessionid=424242 srcip=10.10.20.45 srcport=54321 srcintf="port1" srcmac="AA:BB:CC:DD:EE:FF" dstip=8.8.8.8 dstport=443 dstintf="wan1" dstname="example.com" proto=6 policyid=10 policyname="Internet" service="HTTPS" duration=90 sentbyte=50500 rcvdbyte=60600 sentdelta=500 rcvddelta=600 sentpkt=510 rcvdpkt=610 msg="interim delta"`,
		header(t, devid, "FGT-01", "root")))}
}

func TrafficClose(t time.Time, devid string) Payload {
	return Payload{"traffic-close", []byte(fmt.Sprintf(
		`%s logid="0000000013" type="traffic" subtype="forward" level="notice" action="accept" sessionid=424242 srcip=10.10.20.45 srcport=54321 srcintf="port1" srcmac="AA:BB:CC:DD:EE:FF" mastersrcmac="AA:BB:CC:DD:EE:FF" dstip=8.8.8.8 dstport=443 dstintf="wan1" dstmac="11:22:33:44:55:66" dhost="example.com" dstname="example.com" proto=6 policyid=10 poluuid="123e4567-e89b-12d3-a456-426614174000" policyname="Internet" service="HTTPS" app="SSL" appcat="Web" apprisk="low" user="alice" unauthuser="" srcname="laptop-alice" osname="Windows" devtype="PC" srchwvendor="VMware" srccountry="ID" dstcountry="US" duration=120 sentbyte=1000 rcvdbyte=2000 sentpkt=10 rcvdpkt=20 msg="close"`,
		header(t, devid, "FGT-01", "root")))}
}

// TrafficCloseNoIdentity mereproduksi bug Fase 6 lanjutan: endpoint tanpa
// srcmac/mastersrcmac/user (device-identification mati / NAT tanpa auth).
// IP ini muncul di Top Talkers tetapi TIDAK boleh hilang dari endpoint-trace.
func TrafficCloseNoIdentity(t time.Time, devid string) Payload {
	return Payload{"traffic-close-no-identity", []byte(fmt.Sprintf(
		`%s logid="0000000013" type="traffic" subtype="forward" level="notice" action="accept" sessionid=999001 srcip=10.10.20.99 srcport=51000 srcintf="port1" dstip=1.1.1.1 dstport=443 dstintf="wan1" proto=6 policyid=10 policyname="Internet" service="HTTPS" duration=30 sentbyte=700 rcvdbyte=800 sentpkt=7 rcvdpkt=8 msg="close no identity"`,
		header(t, devid, "FGT-01", "root")))}
}

func PerfStat(t time.Time, devid string) Payload {
	return Payload{"perf-stat", []byte(fmt.Sprintf(
		`%s logid="0100040704" type="event" subtype="system" level="information" action="accept" cpu=7 mem=42 disk=11 totalsession=12345 setuprate=777 conserve=0 msg="perf-stat"`,
		header(t, devid, "FGT-01", "root")))}
}

func ConserveEnter(t time.Time, devid string) Payload {
	return Payload{"conserve-enter", []byte(fmt.Sprintf(
		`%s logid="0100022011" type="event" subtype="system" level="warning" action="accept" msg="enter conserve mode"`,
		header(t, devid, "FGT-01", "root")))}
}

func ConfigPolicy(t time.Time, devid string) Payload {
	// cfgattr kompleks: tanpa spasi antar atribut, IPv6 bracket, comments berkurung.
	// Kutip di dalam nilai cfgattr di-escape (\") pada level KV FortiOS,
	// sehingga scanner KV tidak menutup nilai cfgattr lebih awal.
	cfgattr := `name[AllowWeb]srcintf[port1->port2]dstintf[wan1->wan2]ip6-addr[::/0->2001:db8::/32]comments[\"a]b\"->\"c[d]\"]status[enable]`
	return Payload{"config-policy", []byte(fmt.Sprintf(
		`%s logid="0100044544" type="event" subtype="system" level="notice" action="edit" admin="admin" ui="GUI(10.10.1.50)" cfgpath="firewall.policy" cfgobj="10" cfgattr="%s" msg="config change"`,
		header(t, devid, "FGT-01", "root"), cfgattr))}
}

func ConfigMalformed(t time.Time, devid string) Payload {
	return Payload{"config-malformed", []byte(fmt.Sprintf(
		`%s logid="0100044545" type="event" subtype="system" level="notice" action="edit" admin="admin" ui="ssh(10.10.1.60)" cfgpath="firewall.policy" cfgobj="11" cfgattr="name[unterminated" msg="config change"`,
		header(t, devid, "FGT-01", "root")))}
}

func UTMIPS(t time.Time, devid string) Payload {
	return Payload{"utm-ips", []byte(fmt.Sprintf(
		`%s logid="0104032001" type="utm" subtype="ips" level="warning" action="blocked" severity="high" attack="Test.IPS.Signature" cve="CVE-2026-0001" category="ips" srcip=203.0.113.9 dstip=10.10.20.45 dstport=443 user="alice" srccountry="RU" dstcountry="ID" policyid=20 sessionid=777 msg="ips blocked"`,
		header(t, devid, "FGT-01", "root")))}
}

func UTMWebFilter(t time.Time, devid string) Payload {
	return Payload{"utm-webfilter", []byte(fmt.Sprintf(
		`%s logid="0104042000" type="utm" subtype="webfilter" level="warning" action="blocked" severity="medium" category="webfilter" hostname="bad.example" url="https://bad.example/path?q=1" srcip=10.10.20.45 dstip=203.0.113.10 dstport=443 user="alice" policyid=21 sessionid=778 msg="webfilter blocked"`,
		header(t, devid, "FGT-01", "root")))}
}

func UTMDNS(t time.Time, devid string) Payload {
	return Payload{"utm-dns", []byte(fmt.Sprintf(
		`%s logid="0104050000" type="utm" subtype="dns" level="warning" action="blocked" severity="medium" category="dns" qname="evil.example.test" srcip=10.10.20.45 dstip=8.8.8.8 dstport=53 user="alice" policyid=22 sessionid=779 msg="dns blocked"`,
		header(t, devid, "FGT-01", "root")))}
}

func VPNSSL(t time.Time, devid string) Payload {
	return Payload{"vpn-ssl", []byte(fmt.Sprintf(
		`%s logid="0100041972" type="event" subtype="vpn" level="notice" action="accept" tunneltype="ssl" tunnelname="SSL-VPN" user="bob" user_group="remoteusers" remip=203.0.113.20 remcountry="NL" tunnelip=10.20.0.5 duration=3600 sentbyte=12345 rcvdbyte=67890 reason="ssl-login-fail" msg="ssl vpn login fail"`,
		header(t, devid, "FGT-01", "root")))}
}

func SDWANSLA(t time.Time, devid string) Payload {
	return Payload{"sdwan-sla", []byte(fmt.Sprintf(
		`%s logid="0100042803" type="event" subtype="sdwan" level="notice" action="accept" healthcheck="ISP1" interface="wan1" eventtype="sla" status="up" latency=12.5 jitter=1.5 packetloss=0.1 msg="sdwan sla"`,
		header(t, devid, "FGT-01", "root")))}
}

// All mengembalikan semua templat dalam urutan deterministik
// (untuk generator --count dan fixture E2E).
func All(t time.Time, devid string) []Payload {
	return []Payload{
		TrafficStart(t, devid),
		TrafficInterimZero(t, devid),
		TrafficInterimDelta(t, devid),
		TrafficClose(t, devid),
		TrafficCloseNoIdentity(t, devid),
		PerfStat(t, devid),
		ConserveEnter(t, devid),
		ConfigPolicy(t, devid),
		ConfigMalformed(t, devid),
		UTMIPS(t, devid),
		UTMWebFilter(t, devid),
		UTMDNS(t, devid),
		VPNSSL(t, devid),
		SDWANSLA(t, devid),
	}
}
