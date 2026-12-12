package syslog

import (
	"net/netip"
	"strconv"
	"strings"
	"time"
)

// Parse mem-parse satu datagram syslog FortiOS format native `default`:
//
//	<189>date=2026-12-12 time=00:00:00 devname="FGT-01" ...
//
// Langsung setelah <PRI> adalah rantai key=value (tanpa header RFC 5424).
// Preamble non key=value (relay) dilewati: scanner mencari awal token pertama
// yang berbentuk key= diikuti '=' sebelum spasi.
//
// Parser single-pass berbasis byte (tanpa regexp). Nilai string disalin dari
// buffer datagram, sehingga aman dikembalikan ke sync.Pool setelah Parse.
// ingestTS dicatat apa adanya; drift terhadap ts dihitung pemanggil (metrik).
func Parse(pkt []byte, src netip.Addr, ingestTS time.Time, rec *Record) error {
	rec.Reset()
	rec.IngestTS = ingestTS
	rec.SrcAddr = src
	rec.RawLog = string(pkt) // pemanggil menimpa "" bila STORE_RAW_LOG=false

	body := pkt
	if len(body) > 0 && body[0] == '<' {
		if end := indexByte(body, '>'); end >= 0 && end < 10 {
			body = body[end+1:]
		}
	}

	// Lewati preamble non-KV (mis. header relay) hingga menemukan "key=" pertama.
	start := skipPreamble(body)
	body = body[start:]

	for i := 0; i < len(body); {
		// key
		keyStart := i
		for i < len(body) && body[i] != '=' && body[i] != ' ' && body[i] != '\t' {
			i++
		}
		if i >= len(body) || body[i] != '=' {
			// token tanpa '=', lewati token ini
			for i < len(body) && body[i] != ' ' && body[i] != '\t' {
				i++
			}
			for i < len(body) && (body[i] == ' ' || body[i] == '\t') {
				i++
			}
			continue
		}
		key := string(body[keyStart:i])
		i++ // '='

		// value
		var val string
		if i < len(body) && body[i] == '"' {
			val, i = scanQuoted(body, i)
		} else {
			vs := i
			for i < len(body) && body[i] != ' ' && body[i] != '\t' && body[i] != '\n' && body[i] != '\r' {
				i++
			}
			val = string(body[vs:i])
		}
		for i < len(body) && (body[i] == ' ' || body[i] == '\t') {
			i++
		}
		assign(rec, key, val)
	}

	rec.finalizeDHost()
	rec.finalizeTime()
	rec.normalizeDelta()
	return nil
}

func indexByte(b []byte, c byte) int {
	for i := range b {
		if b[i] == c {
			return i
		}
	}
	return -1
}

// skipPreamble mengembalikan indeks awal rantai key=value.
// Format native FortiOS langsung mulai dengan "date=", jadi umumnya 0.
func skipPreamble(b []byte) int {
	for i := 0; i < len(b); i++ {
		// cari "word=" pertama: urutan [A-Za-z0-9_] lalu '='
		if isKeyByte(b[i]) {
			j := i
			for j < len(b) && isKeyByte(b[j]) {
				j++
			}
			if j < len(b) && b[j] == '=' {
				return i
			}
			i = j
		}
	}
	return len(b)
}

func isKeyByte(c byte) bool {
	return c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '_' || c == '-'
}

// scanQuoted membaca nilai berkutip mulai di b[i]=='"'. Mengembalikan nilai
// dengan \" -> " dan \\ -> \, serta indeks setelah kutip penutup.
func scanQuoted(b []byte, i int) (string, int) {
	i++ // lewati kutip pembuka
	var sb strings.Builder
	for i < len(b) {
		c := b[i]
		if c == '\\' && i+1 < len(b) {
			n := b[i+1]
			if n == '"' || n == '\\' {
				sb.WriteByte(n)
				i += 2
				continue
			}
			sb.WriteByte(c)
			i++
			continue
		}
		if c == '"' {
			i++ // kutip penutup
			break
		}
		sb.WriteByte(c)
		i++
	}
	return sb.String(), i
}

func assign(r *Record, key, val string) {
	switch key {
	case "date":
		r.dateRaw = val
	case "time":
		r.timeRaw = val
	case "eventtime":
		r.evRaw = val
	case "tz":
		r.TZ = val
	case "devid":
		r.DevID = val
	case "devname":
		r.DevName = val
	case "vd":
		r.VD = val
	case "logid":
		r.LogID = val
	case "type":
		r.Type = val
	case "subtype":
		r.Subtype = val
	case "level":
		r.Level = val
	case "action":
		r.Action = val
	case "utmaction":
		r.UTMAction = val
	case "sessionid":
		r.SessionID = parseU64(val)
	case "srcip":
		r.SrcIP = parseAddr(val)
	case "srcport":
		r.SrcPort = uint16(parseU64(val))
	case "srcintf":
		r.SrcIntf = val
	case "srcintfrole":
		r.SrcIntfRole = val
	case "srcmac":
		NormalizeMAC(&r.SrcMAC, val)
	case "mastersrcmac":
		NormalizeMAC(&r.MasterSrcMAC, val)
	case "dstip":
		r.DstIP = parseAddr(val)
	case "dstport":
		r.DstPort = uint16(parseU64(val))
	case "dstintf":
		r.DstIntf = val
	case "dstintfrole":
		r.DstIntfRole = val
	case "dstmac":
		NormalizeMAC(&r.DstMAC, val)
	case "dstname":
		r.dstName = val
	case "hostname":
		r.hostname = val
	case "qname":
		r.qname = val
	case "proto":
		r.Proto = uint8(parseU64(val))
	case "transip":
		r.TransIP = parseAddr(val)
	case "transport":
		r.Transport = uint16(parseU64(val))
	case "trandisp":
		r.TranDisp = val
	case "vwlname":
		r.VWLName = val
	case "policyid":
		r.PolicyID = uint32(parseU64(val))
	case "poluuid":
		r.PolUUID = ParsePolUUID(val)
	case "policyname":
		r.PolicyName = val
	case "service":
		r.Service = val
	case "app":
		r.App = val
	case "appcat":
		r.AppCat = val
	case "apprisk":
		r.AppRisk = val
	case "user":
		r.User = val
	case "unauthuser":
		r.UnauthUser = val
	case "srcname":
		r.SrcName = val
	case "osname":
		r.OSName = val
	case "devtype":
		r.DevType = val
	case "srchwvendor":
		r.HWVendor = val
	case "srccountry":
		r.SrcCountry = val
	case "dstcountry":
		r.DstCountry = val
	case "duration":
		r.Duration = uint32(parseU64(val))
	case "sentbyte":
		r.SentByte = parseU64(val)
	case "rcvdbyte":
		r.RcvdByte = parseU64(val)
	case "sentdelta":
		r.SentDelta = parseU64(val)
		r.HasSentDelta = true
	case "rcvddelta":
		r.RcvdDelta = parseU64(val)
		r.HasRcvdDelta = true
	case "sentpkt":
		r.SentPkt = uint32(parseU64(val))
	case "rcvdpkt":
		r.RcvdPkt = uint32(parseU64(val))
	case "crscore":
		r.CRScore = uint32(parseU64(val))
	case "msg":
		r.Msg = val

		// --- modul: config audit ---
	case "admin":
		r.AdminUser = val
	case "admin_user":
		r.AdminUser = val
	case "ui":
		r.UIRaw = val
		r.UIChannel, r.AdminIP = parseUI(val)
	case "action_cfg":
		r.Action = val
	case "cfgpath":
		r.CfgPath = val
	case "cfgobj":
		r.CfgObj = val
	case "cfgattr":
		r.CfgAttrRaw = val
	case "cli_command":
		r.CLICommand = val

		// --- modul: UTM ---
	case "severity":
		r.Severity = val
	case "attack":
		r.AttackName = val
	case "attack_name":
		r.AttackName = val
	case "cve":
		r.CVE = val
	case "category":
		r.Category = val
	case "url":
		r.URL = val
	case "filename":
		r.FileName = val
	case "direction":
		r.Direction = val

		// --- modul: device health (perf-stat) ---
	case "cpu":
		r.CPUPct = uint8(parseU64(val))
	case "mem":
		r.MemPct = uint8(parseU64(val))
	case "disk":
		r.DiskPct = uint8(parseU64(val))
	case "totalsession":
		r.TotalSessions = uint32(parseU64(val))
	case "total_sessions":
		r.TotalSessions = uint32(parseU64(val))
	case "setuprate":
		r.SetupRateCPS = uint32(parseU64(val))
	case "conserve":
		r.ConserveMode = parseBoolLoose(val)
	case "conserve_mode":
		r.ConserveMode = parseBoolLoose(val)

		// --- modul: VPN/auth ---
	case "tunneltype":
		r.TunnelType = val
	case "tunnelname":
		r.TunnelName = val
	case "user_group":
		r.UserGroup = val
	case "usergroup":
		r.UserGroup = val
	case "remip":
		r.RemIP = parseAddr(val)
	case "remcountry":
		r.RemCountry = val
	case "tunnelip":
		r.TunnelIP = parseAddr(val)
	case "reason":
		r.Reason = val

		// --- modul: SD-WAN SLA ---
	case "healthcheck":
		r.HealthCheck = val
	case "interface":
		r.Interface = val
	case "eventtype":
		r.EventType = val
	case "status":
		r.Status = val
	case "latency":
		r.LatencyMs = float32(parseF64(val))
	case "latency_ms":
		r.LatencyMs = float32(parseF64(val))
	case "jitter":
		r.JitterMs = float32(parseF64(val))
	case "jitter_ms":
		r.JitterMs = float32(parseF64(val))
	case "packetloss":
		r.PacketLossPc = float32(parseF64(val))
	case "packetloss_pc":
		r.PacketLossPc = float32(parseF64(val))

	default:
		if val != "" {
			r.Extra[key] = val
		}
	}
	if key == "sentdelta" || key == "rcvddelta" {
		r.HasDelta = true
	}
}

// finalizeTime menentukan TS dengan prioritas eventtime, lalu date+time+tz.
func (r *Record) finalizeTime() {
	if ts, raw, ok := ParseEventtime(r.evRaw); ok {
		r.TS = ts
		r.Eventtime = raw
		return
	}
	if ts, ok := ParseDateTimeTz(r.dateRaw, r.timeRaw, r.TZ); ok {
		r.TS = ts
		return
	}
	r.TS = r.IngestTS
}

func parseAddr(s string) netip.Addr {
	if a, err := netip.ParseAddr(s); err == nil {
		return a
	}
	return netip.Addr{}
}

func parseU64(s string) uint64 {
	if s == "" {
		return 0
	}
	n, err := strconv.ParseUint(s, 10, 64)
	if err != nil {
		return 0
	}
	return n
}

func parseF64(s string) float64 {
	if s == "" {
		return 0
	}
	f, err := strconv.ParseFloat(s, 32)
	if err != nil {
		return 0
	}
	return f
}

func parseBoolLoose(s string) bool {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "1", "true", "yes", "on":
		return true
	}
	return false
}
