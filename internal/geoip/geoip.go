// Package geoip menyediakan pemetaan negara statis FortiOS/ISO -> ISO dan
// pembaca .mmdb untuk koordinat kota (hanya Top-N IP publik).
package geoip

import (
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/oschwald/geoip2-golang"
)

// Country adalah hasil lookup nama/kode negara FortiOS.
type Country struct {
	Name    string `json:"name"`
	ISO2    string `json:"iso2,omitempty"`
	ISO3    string `json:"iso3,omitempty"`
	Handled bool   `json:"-"` // true bila nama/kode dikenali (termasuk Reserved/kosong)
}

// LookupCountry memetakan nama negara FortiOS, nama MaxMind English, ISO-2,
// atau ISO-3 ke ISO. Reserved / "" / Unknown -> Handled=false dengan ISO kosong.
// Nama/kode tak dikenal -> Handled=false, ISO kosong.
func LookupCountry(raw string) Country {
	trimmed := strings.TrimSpace(raw)
	lower := normalizeCountryKey(trimmed)
	switch lower {
	case "", "reserved", "unknown", "reserved / unknown", "n/a", "-":
		return Country{Name: trimmed, Handled: false}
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
	upper := strings.ToUpper(trimmed)
	if len(upper) == 2 {
		if c, ok := countryByISO2[upper]; ok {
			if display, ok2 := isoCodeDisplayName[upper]; ok2 {
				c.Name = display
			}
			return c
		}
	}
	if len(upper) == 3 {
		if c, ok := countryByISO3[upper]; ok {
			if display, ok2 := isoCodeDisplayName[c.ISO2]; ok2 {
				c.Name = display
			}
			return c
		}
	}
	if c, ok := countryByLowerName[lower]; ok {
		c.Name = trimmed
		return c
	}
	return Country{Name: trimmed, Handled: false}
}

// fortiAliases memetakan varian nama yang dikirim FortiOS/MaxMind ke nama kanonis peta.
var fortiAliases = map[string]string{
	"united states of america":              "United States",
	"u.s.a.":                                "United States",
	"uk":                                    "United Kingdom",
	"great britain":                         "United Kingdom",
	"england":                               "United Kingdom",
	"korea, south":                          "Korea, Republic of",
	"republic of korea":                     "Korea, Republic of",
	"korea, north":                          "Korea, Democratic People's Republic of",
	"north korea":                           "Korea, Democratic People's Republic of",
	"korea, dem. people's rep.":             "Korea, Democratic People's Republic of",
	"korea, dem. rep.":                      "Korea, Democratic People's Republic of",
	"democratic people's republic of korea": "Korea, Democratic People's Republic of",
	"russia":                                "Russian Federation",
	"vietnam":                               "Viet Nam",
	"taiwan, republic of china":             "Taiwan",
	"taiwan, province of china":             "Taiwan",
	"iran":                                  "Iran, Islamic Republic of",
	"hong kong sar":                         "Hong Kong",
	"hong kong sar china":                   "Hong Kong",
	"macau":                                 "Macao",
	"czechia":                               "Czech Republic",
	"ivory coast":                           "Côte d'Ivoire",
	"cote d'ivoire":                         "Côte d'Ivoire",
	"brunei darussalam":                     "Brunei",
	"curacao":                               "Curacao",
	"curaçao":                               "Curacao",
	"reunion":                               "Reunion",
	"réunion":                               "Reunion",
	"aland islands":                         "Aland Islands",
	"åland islands":                         "Aland Islands",
	"sao tome and principe":                 "Sao Tome and Principe",
	"são tomé and príncipe":                 "Sao Tome and Principe",
	"cabo verde":                            "Cape Verde",
	"eswatini":                              "Swaziland",
	"turkiye":                               "Turkey",
	"türkiye":                               "Turkey",
	"macedonia":                             "North Macedonia",
	"macedonia, the former yugoslav republic of": "North Macedonia",
	"palestine":                             "Palestinian Territory",
	"state of palestine":                    "Palestinian Territory",
	"vatican":                               "Vatican City",
	"holy see":                              "Vatican City",
	"vatican city state":                    "Vatican City",
	"congo (kinshasa)":                      "Congo, Democratic Republic of the",
	"democratic republic of the congo":      "Congo, Democratic Republic of the",
	"congo, the democratic republic of the": "Congo, Democratic Republic of the",
	"congo (brazzaville)":                   "Congo",
	"republic of the congo":                 "Congo",
	"burma":                                 "Myanmar",
	"myanmar (burma)":                       "Myanmar",
	"lao people's democratic republic":      "Laos",
	"lao pdr":                               "Laos",
	"bolivia, plurinational state of":       "Bolivia",
	"venezuela, bolivarian republic of":     "Venezuela",
	"tanzania, united republic of":          "Tanzania",
	"moldova, republic of":                  "Moldova",
	"syrian arab republic":                  "Syria",
	"federated states of micronesia":        "Micronesia",
	"timor leste":                           "Timor-Leste",
	"russian federation":                    "Russian Federation",
}

// isoCodeDisplayName keeps ISO-code lookups human-readable (e.g. RU -> Russia).
var isoCodeDisplayName = map[string]string{
	"RU": "Russia",
}

func normalizeCountryKey(s string) string {
	fields := strings.Fields(strings.TrimSpace(s))
	return strings.ToLower(strings.Join(fields, " "))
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

// CityReader membungkus geoip2.Reader; nil-safe dan aman untuk concurrent lookup.
type CityReader struct {
	mu         sync.RWMutex
	reader     *geoip2.Reader
	path       string
	dbType     string
	buildEpoch time.Time
	lastErr    error
}

func mmdbFilesInDir(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var names []string
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if strings.EqualFold(filepath.Ext(name), ".mmdb") {
			names = append(names, filepath.Join(dir, name))
		}
	}
	if len(names) == 0 {
		return nil, fmt.Errorf("no .mmdb file found in %s", dir)
	}
	sort.SliceStable(names, func(i, j int) bool {
		ai := mmdbPriority(filepath.Base(names[i]))
		aj := mmdbPriority(filepath.Base(names[j]))
		if ai != aj {
			return ai < aj
		}
		return names[i] < names[j]
	})
	return names, nil
}

func mmdbPriority(base string) int {
	lower := strings.ToLower(base)
	switch {
	case lower == "geolite2-city.mmdb":
		return 0
	case strings.Contains(lower, "dbip") && strings.Contains(lower, "city"):
		return 1
	case strings.Contains(lower, "city"):
		return 2
	default:
		return 3
	}
}

// ResolveCityPath menerima path file .mmdb atau direktori GeoIP. Jika file yang
// dikonfigurasi tidak ada, fallback ke .mmdb pertama di direktori yang sama.
func ResolveCityPath(path string) (string, error) {
	trimmed := strings.TrimSpace(path)
	if trimmed == "" {
		return "", errors.New("path GeoIP kosong")
	}
	info, err := os.Stat(trimmed)
	if err == nil {
		if info.IsDir() {
			files, dirErr := mmdbFilesInDir(trimmed)
			if dirErr != nil {
				return "", dirErr
			}
			return files[0], nil
		}
		return trimmed, nil
	}
	if dir := filepath.Dir(trimmed); dir != "." && dir != "" {
		files, dirErr := mmdbFilesInDir(dir)
		if dirErr == nil && len(files) > 0 {
			return files[0], nil
		}
	}
	return "", err
}

// OpenCity membuka file .mmdb. Bila file absen/rusak, mengembalikan
// (reader tak tersedia, false) — pemanggil tetap menyala normal.
func OpenCity(path string) (*CityReader, bool) {
	resolved, err := ResolveCityPath(path)
	if err != nil {
		slog.Warn("GeoIP city database unavailable",
			"geoip_city_available", false,
			"expected_path", path,
			"error", err,
		)
		return &CityReader{path: strings.TrimSpace(path), lastErr: err}, false
	}
	r, err := geoip2.Open(resolved)
	if err != nil {
		slog.Warn("GeoIP city database unavailable",
			"geoip_city_available", false,
			"expected_path", path,
			"resolved_path", resolved,
			"error", err,
		)
		return &CityReader{path: resolved, lastErr: err}, false
	}
	meta := r.Metadata()
	reader := &CityReader{
		reader:     r,
		path:       resolved,
		dbType:     meta.DatabaseType,
		buildEpoch: time.Unix(int64(meta.BuildEpoch), 0).UTC(),
	}
	slog.Info("GeoIP city database loaded",
		"geoip_city_available", true,
		"path", resolved,
		"database_type", reader.dbType,
		"build_time", reader.buildEpoch.Format(time.RFC3339),
	)
	return reader, true
}

// Available melaporkan apakah database kota termuat.
func (c *CityReader) Available() bool {
	if c == nil {
		return false
	}
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.reader != nil
}

// Path mengembalikan path .mmdb yang termuat (atau path yang dicoba).
func (c *CityReader) Path() string {
	if c == nil {
		return ""
	}
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.path
}

// DatabaseType mengembalikan tipe database MMDB (mis. GeoLite2-City / DBIP-City-Lite).
func (c *CityReader) DatabaseType() string {
	if c == nil {
		return ""
	}
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.dbType
}

// BuildEpoch mengembalikan waktu build database MMDB.
func (c *CityReader) BuildEpoch() time.Time {
	if c == nil {
		return time.Time{}
	}
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.buildEpoch
}

// Lookup mengembalikan koordinat kota untuk IP publik; nil untuk privat/reserved/absen.
func (c *CityReader) Lookup(ip netip.Addr) *CityHit {
	if c == nil || !ip.IsValid() {
		return nil
	}
	addr := ip.Unmap()
	if !addr.IsGlobalUnicast() || addr.IsPrivate() || addr.IsLoopback() ||
		addr.IsLinkLocalUnicast() || addr.IsMulticast() || addr.IsUnspecified() {
		return nil
	}
	c.mu.RLock()
	reader := c.reader
	c.mu.RUnlock()
	if reader == nil {
		return nil
	}
	rec, err := reader.City(net.IP(addr.AsSlice()))
	if err != nil || rec == nil {
		return nil
	}
	hit := &CityHit{
		IP:  addr.String(),
		Lat: rec.Location.Latitude,
		Lon: rec.Location.Longitude,
	}
	if len(rec.City.Names) > 0 {
		hit.City = rec.City.Names["en"]
	}
	iso2 := rec.Country.IsoCode
	if iso2 == "" {
		iso2 = rec.RegisteredCountry.IsoCode
	}
	if iso2 != "" {
		hit.ISO2 = strings.ToUpper(iso2)
	}
	if len(rec.Country.Names) > 0 {
		hit.Country = rec.Country.Names["en"]
	}
	if hit.Country == "" && len(rec.RegisteredCountry.Names) > 0 {
		hit.Country = rec.RegisteredCountry.Names["en"]
	}
	if hit.Country == "" && hit.ISO2 != "" {
		hit.Country = LookupCountry(hit.ISO2).Name
	}
	if hit.ISO2 == "" && hit.City == "" && hit.Country == "" && hit.Lat == 0 && hit.Lon == 0 {
		return nil
	}
	return hit
}

// Close menutup reader yang mendasarinya.
func (c *CityReader) Close() error {
	if c == nil {
		return nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.reader == nil {
		return nil
	}
	err := c.reader.Close()
	c.reader = nil
	return err
}
