package syslog

import (
	"net/netip"
	"strings"
)

// IsConfigAudit melaporkan apakah logid berada pada rentang audit konfigurasi
// FortiOS 0100044544..0100044548.
func IsConfigAudit(logID string) bool {
	switch logID {
	case "0100044544", "0100044545", "0100044546", "0100044547", "0100044548":
		return true
	}
	return false
}

// IsCLIConserveEvent melaporkan event transisi conserve mode FortiOS.
// 0100022011 = enter conserve mode, 0100022012 = exit conserve mode.
func IsCLIConserveEvent(logID string) (bool, bool) {
	switch logID {
	case "0100022011":
		return true, true
	case "0100022012":
		return true, false
	}
	return false, false
}

// ParseCfgAttr mem-parse cfgattr FortiOS asli:
//
//	attr[old->new]attr2[val]comments["a]b"->"c[d]"]
//
// Atribut dapat dipisahkan spasi atau tanpa spasi. Pemecahan old/new dilakukan
// pada "->" di top-level kurung siku atribut (di luar kutip dan kurung dalam).
// Tanpa "->": old="", new=isi. Kurung tak seimbang / kutip tak tertutup -> ok=false.
//
// Hasil dikembalikan sebagai salinan baru (aman dari pemakaian ulang Record).
func ParseCfgAttr(raw string) (CfgAttr, bool) {
	res := CfgAttr{}
	s := strings.TrimSpace(raw)
	if s == "" {
		return res, false
	}
	i := 0
	for i < len(s) {
		// lewati pemisah spasi antar atribut
		for i < len(s) && (s[i] == ' ' || s[i] == '\t') {
			i++
		}
		if i >= len(s) {
			break
		}
		// nama atribut: sampai '[' pertama
		start := i
		for i < len(s) && s[i] != '[' {
			if s[i] == ' ' || s[i] == '\t' {
				break
			}
			i++
		}
		if i >= len(s) || s[i] != '[' {
			return CfgAttr{}, false
		}
		attr := s[start:i]
		if attr == "" {
			return CfgAttr{}, false
		}
		// cari ']' penutup pada depth 0 untuk atribut ini, quote-aware
		content, next, ok := scanBracket(s, i)
		if !ok {
			return CfgAttr{}, false
		}
		oldV, newV := splitOldNew(content)
		res.Attr = append(res.Attr, attr)
		res.Old = append(res.Old, oldV)
		res.New = append(res.New, newV)
		i = next
	}
	if len(res.Attr) == 0 {
		return CfgAttr{}, false
	}
	return res, true
}

// scanBracket membaca blok [ ... ] mulai di s[i]=='['.
// Mengembalikan isi dalam (tanpa kurung luar), indeks setelah ']', ok.
// '[' dan ']' di dalam kutip diabaikan; \" adalah escape.
func scanBracket(s string, i int) (string, int, bool) {
	// s[i] == '['
	depth := 0
	inQuote := false
	start := i + 1
	for j := i; j < len(s); j++ {
		c := s[j]
		if inQuote {
			if c == '\\' && j+1 < len(s) {
				j++ // lewati karakter ter-escape
				continue
			}
			if c == '"' {
				inQuote = false
			}
			continue
		}
		switch c {
		case '"':
			inQuote = true
		case '[':
			depth++
		case ']':
			depth--
			if depth == 0 {
				return s[start:j], j + 1, true
			}
			if depth < 0 {
				return "", i, false
			}
		}
	}
	return "", i, false
}

// splitOldNew memecah isi kurung pada "->" top-level (di luar kutip dan
// kurung bersarang). Tanpa -> mengembalikan ("", isi).
func splitOldNew(content string) (string, string) {
	depth := 0
	inQuote := false
	for i := 0; i+1 < len(content); i++ {
		c := content[i]
		if inQuote {
			if c == '\\' {
				i++
				continue
			}
			if c == '"' {
				inQuote = false
			}
			continue
		}
		switch c {
		case '"':
			inQuote = true
		case '[':
			depth++
		case ']':
			depth--
		case '-':
			if depth == 0 && content[i+1] == '>' {
				return content[:i], content[i+2:]
			}
		}
	}
	return "", content
}

// systemUIChannels adalah kanal/proses yang dianggap event sistem (bukan admin manusia).
var systemUIChannels = map[string]bool{
	"daemon": true, "system": true, "fgfmd": true, "updated": true, "ipshelper": true,
}

// parseUI mengekstrak kanal dan IP admin dari nilai ui FortiOS,
// format: GUI(10.10.1.50), ssh(10.10.1.50), https(10.10.1.50), daemon.
// Mengembalikan (channel, ip). IP default 0.0.0.0 bila tidak ada/di luar rentang.
func parseUI(s string) (string, netip.Addr) {
	s = strings.TrimSpace(s)
	open := strings.IndexByte(s, '(')
	if open < 0 {
		if s == "" {
			return "", netip.IPv4Unspecified()
		}
		return s, netip.IPv4Unspecified()
	}
	ch := strings.TrimSpace(s[:open])
	rest := s[open+1:]
	closeIdx := strings.IndexByte(rest, ')')
	ipStr := rest
	if closeIdx >= 0 {
		ipStr = rest[:closeIdx]
	}
	ipStr = strings.TrimSpace(ipStr)
	if a, err := netip.ParseAddr(ipStr); err == nil {
		return ch, a
	}
	return ch, netip.IPv4Unspecified()
}

// ComputeIsSystemEvent menentukan apakah event config berasal dari proses sistem.
func (r *Record) ComputeIsSystemEvent() bool {
	if strings.TrimSpace(r.AdminUser) == "" {
		return true
	}
	if systemUIChannels[strings.ToLower(strings.TrimSpace(r.AdminUser))] {
		return true
	}
	if systemUIChannels[strings.ToLower(strings.TrimSpace(r.UIChannel))] {
		return true
	}
	return false
}
