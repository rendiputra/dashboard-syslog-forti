package syslog

import (
	"net/netip"
	"strconv"
	"strings"
	"time"
)

// ParseOptions mengendalikan salinan aman pada hot path.
type ParseOptions struct {
	// StoreRaw mengisi Record.RawLog. Receiver meneruskan cfg.StoreRawLog agar
	// jalur produksi tidak menyalin lalu membuang raw_log.
	StoreRaw bool
}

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
	return ParseWithOptions(pkt, src, ingestTS, rec, ParseOptions{StoreRaw: true})
}

// ParseWithOptions sama seperti Parse dengan opsi salinan eksplisit.
func ParseWithOptions(pkt []byte, src netip.Addr, ingestTS time.Time, rec *Record, opts ParseOptions) error {
	rec.Reset()
	rec.IngestTS = ingestTS
	rec.SrcAddr = src
	if opts.StoreRaw {
		rec.RawLog = string(pkt)
	}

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
		keyStart := i
		for i < len(body) && body[i] != '=' && body[i] != ' ' && body[i] != '\t' {
			i++
		}
		if i >= len(body) || body[i] != '=' {
			for i < len(body) && body[i] != ' ' && body[i] != '\t' {
				i++
			}
			for i < len(body) && (body[i] == ' ' || body[i] == '\t') {
				i++
			}
			continue
		}
		keyBytes := body[keyStart:i]
		i++

		var val string
		var valBytes []byte
		if i < len(body) && body[i] == '"' {
			val, i = scanQuoted(body, i)
			valBytes = []byte(val)
		} else {
			vs := i
			for i < len(body) && body[i] != ' ' && body[i] != '\t' && body[i] != '\n' && body[i] != '\r' {
				i++
			}
			valBytes = body[vs:i]
			val = string(valBytes)
		}
		for i < len(body) && (body[i] == ' ' || body[i] == '\t') {
			i++
		}
		assignBytes(rec, keyBytes, valBytes, val)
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
// Fast path (Fase 6): bila tidak ada escape, salinan langsung lebih murah
// daripada strings.Builder per byte.
func scanQuoted(b []byte, i int) (string, int) {
	i++
	start := i
	hasEscape := false
	for j := i; j < len(b); j++ {
		if b[j] == '\\' && j+1 < len(b) {
			hasEscape = true
			break
		}
		if b[j] == '"' {
			return string(b[start:j]), j + 1
		}
	}
	if !hasEscape {
		return string(b[start:]), len(b)
	}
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
			i++
			break
		}
		sb.WriteByte(c)
		i++
	}
	return sb.String(), i
}

func assignBytes(r *Record, keyBytes []byte, valBytes []byte, val string) {
	switch string(keyBytes) {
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
		r.SessionID = parseU64Bytes(valBytes)
	case "srcip":
		r.SrcIP = parseAddrBytes(valBytes)
	case "srcport":
		r.SrcPort = uint16(parseU64Bytes(valBytes))
	case "srcintf":
		r.SrcIntf = val
	case "srcintfrole":
		r.SrcIntfRole = val
	case "srcmac":
		normalizeMACBytes(&r.SrcMAC, valBytes)
	case "mastersrcmac":
		normalizeMACBytes(&r.MasterSrcMAC, valBytes)
	case "dstip":
		r.DstIP = parseAddrBytes(valBytes)
	case "dstport":
		r.DstPort = uint16(parseU64Bytes(valBytes))
	case "dstintf":
		r.DstIntf = val
	case "dstintfrole":
		r.DstIntfRole = val
	case "dstmac":
		normalizeMACBytes(&r.DstMAC, valBytes)
	case "dstname":
		r.dstName = val
	case "hostname":
		r.hostname = val
	case "qname":
		r.qname = val
	case "proto":
		r.Proto = uint8(parseU64Bytes(valBytes))
	case "transip":
		r.TransIP = parseAddrBytes(valBytes)
	case "transport":
		r.Transport = uint16(parseU64Bytes(valBytes))
	case "trandisp":
		r.TranDisp = val
	case "vwlname":
		r.VWLName = val
	case "policyid":
		r.PolicyID = uint32(parseU64Bytes(valBytes))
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
		r.Duration = uint32(parseU64Bytes(valBytes))
	case "sentbyte":
		r.SentByte = parseU64Bytes(valBytes)
	case "rcvdbyte":
		r.RcvdByte = parseU64Bytes(valBytes)
	case "sentdelta":
		r.SentDelta = parseU64Bytes(valBytes)
		r.HasSentDelta = true
	case "rcvddelta":
		r.RcvdDelta = parseU64Bytes(valBytes)
		r.HasRcvdDelta = true
	case "sentpkt":
		r.SentPkt = uint32(parseU64Bytes(valBytes))
	case "rcvdpkt":
		r.RcvdPkt = uint32(parseU64Bytes(valBytes))
	case "crscore":
		r.CRScore = uint32(parseU64Bytes(valBytes))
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
		r.CPUPct = uint8(parseU64Bytes(valBytes))
	case "mem":
		r.MemPct = uint8(parseU64Bytes(valBytes))
	case "disk":
		r.DiskPct = uint8(parseU64Bytes(valBytes))
	case "totalsession":
		r.TotalSessions = uint32(parseU64Bytes(valBytes))
	case "total_sessions":
		r.TotalSessions = uint32(parseU64Bytes(valBytes))
	case "setuprate":
		r.SetupRateCPS = uint32(parseU64Bytes(valBytes))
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
		r.RemIP = parseAddrBytes(valBytes)
	case "remcountry":
		r.RemCountry = val
	case "tunnelip":
		r.TunnelIP = parseAddrBytes(valBytes)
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
			if r.Extra == nil {
				r.Extra = make(map[string]string, 4)
			}
			r.Extra[string(keyBytes)] = val
		}
	}
	if string(keyBytes) == "sentdelta" || string(keyBytes) == "rcvddelta" {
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

// parseU64Bytes mem-parse uint dari byte tanpa konversi string (hot path Fase 6).
// Semantik sama dengan parseU64: kosong/invalid -> 0.
func parseU64Bytes(b []byte) uint64 {
	if len(b) == 0 {
		return 0
	}
	var n uint64
	for _, c := range b {
		if c < '0' || c > '9' {
			return 0
		}
		d := uint64(c - '0')
		if n > (1<<64-1-d)/10 {
			return 0
		}
		n = n*10 + d
	}
	return n
}

// parseAddrBytes mem-parse IPv4 langsung; selain itu fallback netip.ParseAddr.
func parseAddrBytes(b []byte) netip.Addr {
	if a4, ok := parseIPv4Bytes(b); ok {
		return netip.AddrFrom4(a4)
	}
	return parseAddr(string(b))
}

func parseIPv4Bytes(b []byte) ([4]byte, bool) {
	var out [4]byte
	part := 0
	val := 0
	digits := 0
	for i := 0; i <= len(b); i++ {
		if i == len(b) || b[i] == '.' {
			if digits == 0 || val > 255 || part > 3 {
				return out, false
			}
			out[part] = byte(val)
			part++
			val, digits = 0, 0
			continue
		}
		c := b[i]
		if c < '0' || c > '9' {
			return out, false
		}
		val = val*10 + int(c-'0')
		if val > 255 {
			return out, false
		}
		digits++
	}
	if part != 4 {
		return out, false
	}
	return out, true
}

// normalizeMACBytes menulis MAC lowercase dari byte tanpa alokasi string perantara.
func normalizeMACBytes(dst *[17]byte, b []byte) {
	*dst = [17]byte{}
	if len(b) != 17 {
		return
	}
	for i := 0; i < 17; i++ {
		c := b[i]
		if i%3 == 2 {
			if c != ':' {
				*dst = [17]byte{}
				return
			}
			dst[i] = ':'
			continue
		}
		lc := lowerHex(c)
		if lc == 0 {
			*dst = [17]byte{}
			return
		}
		dst[i] = lc
	}
}
