// Package geoip menyediakan pemetaan negara statis FortiOS->ISO dan
// pembaca .mmdb untuk koordinat kota (hanya Top-N IP publik).
package geoip

import (
	"net"
	"net/netip"
	"strings"

	"github.com/oschwald/geoip2-golang"
)

// Country adalah hasil lookup nama negara FortiOS.
type Country struct {
	Name    string `json:"name"`
	ISO2    string `json:"iso2,omitempty"`
	ISO3    string `json:"iso3,omitempty"`
	Handled bool   `json:"-"` // true bila nama dikenali (termasuk Reserved/kosong)
}

// fortiAliases memetakan varian nama yang dikirim FortiOS ke nama kanonis peta.
var fortiAliases = map[string]string{
	"united states of america":  "United States",
	"usa":                       "United States",
	"u.s.a.":                    "United States",
	"uk":                        "United Kingdom",
	"great britain":             "United Kingdom",
	"england":                   "United Kingdom",
	"korea, south":              "Korea, Republic of",
	"south korea":               "Korea, Republic of",
	"korea, north":              "Korea, Democratic People's Republic of",
	"russia":                    "Russian Federation",
	"vietnam":                   "Viet Nam",
	"taiwan, republic of china": "Taiwan",
	"iran":                      "Iran, Islamic Republic of",
	"hong kong sar":             "Hong Kong",
	"czechia":                   "Czech Republic",
	"ivory coast":               "Côte d'Ivoire",
	"brunei darussalam":         "Brunei",
}

// LookupCountry memetakan nama negara teks-bebas FortiOS ke ISO.
// "Reserved" / "" / "Unknown" -> Handled=true dengan ISO kosong (RFC1918/anon).
// Nama tak dikenal -> Handled=false, ISO kosong.
func LookupCountry(name string) Country {
	trimmed := strings.TrimSpace(name)
	lower := strings.ToLower(trimmed)
	switch lower {
	case "", "reserved", "unknown", "n/a", "-":
		return Country{Name: trimmed, Handled: true}
	}
	if canonical, ok := fortiAliases[lower]; ok {
		if c, ok2 := countryByName[canonical]; ok2 {
			c.Name = trimmed
			return c
		}
	}
	if c, ok := countryByName[trimmed]; ok {
		return c
	}
	// Pencocokan case-insensitive sebagai fallback terakhir.
	for k, v := range countryByName {
		if strings.EqualFold(k, trimmed) {
			c := v
			c.Name = trimmed
			return c
		}
	}
	return Country{Name: trimmed, Handled: false}
}

// CityHit adalah hasil lookup kota untuk satu IP publik.
type CityHit struct {
	IP      string  `json:"ip"`
	City    string  `json:"city,omitempty"`
	Country string  `json:"country,omitempty"`
	ISO2    string  `json:"iso2,omitempty"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
}

// CityReader membungkus geoip2.Reader; nil-safe untuk graceful degradation.
type CityReader struct {
	reader *geoip2.Reader
}

// OpenCity membuka file .mmdb. Bila file absen/rusak, mengembalikan
// (reader tak tersedia, false) — pemanggil tetap menyala normal.
func OpenCity(path string) (*CityReader, bool) {
	if strings.TrimSpace(path) == "" {
		return &CityReader{}, false
	}
	r, err := geoip2.Open(path)
	if err != nil {
		return &CityReader{}, false
	}
	return &CityReader{reader: r}, true
}

// Available melaporkan apakah database kota termuat.
func (c *CityReader) Available() bool { return c != nil && c.reader != nil }

// Lookup mengembalikan koordinat kota untuk IP publik; nil untuk privat/absen.
func (c *CityReader) Lookup(ip netip.Addr) *CityHit {
	if c == nil || c.reader == nil || !ip.IsValid() {
		return nil
	}
	if ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsMulticast() || ip.IsUnspecified() {
		return nil
	}
	rec, err := c.reader.City(net.IP(ip.AsSlice()))
	if err != nil || rec == nil {
		return nil
	}
	hit := &CityHit{
		IP: ip.String(), Lat: rec.Location.Latitude, Lon: rec.Location.Longitude,
	}
	if rec.Country.IsoCode != "" {
		hit.ISO2 = rec.Country.IsoCode
	}
	if len(rec.City.Names) > 0 {
		hit.City = rec.City.Names["en"]
	}
	if rec.Country.Names != nil {
		hit.Country = rec.Country.Names["en"]
	}
	return hit
}

// Close menutup reader yang mendasarinya.
func (c *CityReader) Close() error {
	if c == nil || c.reader == nil {
		return nil
	}
	return c.reader.Close()
}
