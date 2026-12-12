package syslog

import (
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

// ParseEventtime mengonversi nilai eventtime FortiOS.
// 19 digit = nanodetik UTC, 10 digit = detik UTC. Mengembalikan ts, nilai mentah, ok.
func ParseEventtime(s string) (time.Time, uint64, bool) {
	if len(s) == 0 {
		return time.Time{}, 0, false
	}
	n, err := strconv.ParseUint(s, 10, 64)
	if err != nil {
		return time.Time{}, 0, false
	}
	switch len(s) {
	case 19:
		return time.Unix(0, int64(n)).UTC(), n, true
	case 10:
		return time.Unix(int64(n), 0).UTC(), n, true
	default:
		// Panjang lain: perlakukan sebagai detik bila masuk akal, selain itu gagal.
		if n > 0 && n < 1<<62 {
			return time.Unix(int64(n), 0).UTC(), n, true
		}
		return time.Time{}, 0, false
	}
}

// ParseDateTimeTz menggabungkan date + time + tz FortiOS.
// tz berupa offset seperti "+0700" / "-0500"; kosong -> UTC.
func ParseDateTimeTz(date, tm, tz string) (time.Time, bool) {
	if date == "" || tm == "" {
		return time.Time{}, false
	}
	value := date + "T" + tm
	offset := tzOffset(tz)
	loc := time.FixedZone("", offset)
	t, err := time.ParseInLocation("2006-01-02T15:04:05", value, loc)
	if err != nil {
		return time.Time{}, false
	}
	return t.UTC(), true
}

func tzOffset(tz string) int {
	tz = strings.TrimSpace(tz)
	if len(tz) != 5 || (tz[0] != '+' && tz[0] != '-') {
		return 0
	}
	h, err1 := strconv.Atoi(tz[1:3])
	m, err2 := strconv.Atoi(tz[3:5])
	if err1 != nil || err2 != nil {
		return 0
	}
	sign := 1
	if tz[0] == '-' {
		sign = -1
	}
	return sign * (h*3600 + m*60)
}

// NormalizeMAC menulis MAC lowercase aa:bb:cc:dd:ee:ff (17 byte) ke dst.
// Input kosong/invalid -> dst zero (semua nol), sesuai FixedString(17).
func NormalizeMAC(dst *[17]byte, s string) {
	*dst = [17]byte{}
	if len(s) != 17 {
		return
	}
	for i := 0; i < 17; i++ {
		c := s[i]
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

func lowerHex(c byte) byte {
	switch {
	case c >= '0' && c <= '9':
		return c
	case c >= 'a' && c <= 'f':
		return c
	case c >= 'A' && c <= 'F':
		return c + ('a' - 'A')
	}
	return 0
}

// ParsePolUUID mem-parse UUID FortiOS; kosong/invalid -> zero UUID.
func ParsePolUUID(s string) [16]byte {
	var out [16]byte
	if s == "" {
		return out
	}
	u, err := uuid.Parse(s)
	if err != nil {
		return out
	}
	copy(out[:], u[:])
	return out
}

// normalizeDelta menerapkan aturan anti double-count (AGENTS.md 4.2.2).
// Keberadaan key delta (HasSentDelta/HasRcvdDelta) menentukan, bukan nilai > 0.
func (r *Record) normalizeDelta() {
	if r.LogID == "0000000015" {
		r.EffSentByte, r.EffRcvdByte = 0, 0
		return
	}
	if r.HasSentDelta {
		r.EffSentByte = r.SentDelta
	} else {
		r.EffSentByte = r.SentByte
	}
	if r.HasRcvdDelta {
		r.EffRcvdByte = r.RcvdDelta
	} else {
		r.EffRcvdByte = r.RcvdByte
	}
}

// finalizeDHost menerapkan rantai fallback: dstname -> hostname -> qname.
// Parser menyimpan kandidat sementara di field DstNameTemp dsb. (lihat di bawah).
func (r *Record) finalizeDHost() {
	switch {
	case r.dstName != "":
		r.DHost = r.dstName
	case r.hostname != "":
		r.DHost = r.hostname
	case r.qname != "":
		r.DHost = r.qname
	default:
		r.DHost = ""
	}
}
