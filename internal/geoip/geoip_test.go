package geoip

import (
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/maxmind/mmdbwriter"
	"github.com/maxmind/mmdbwriter/mmdbtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestLookupCountry(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name        string
		wantName    string
		wantISO2    string
		wantISO3    string
		wantHandled bool
	}{
		{"Indonesia", "Indonesia", "ID", "IDN", true},
		{"United States", "United States", "US", "USA", true},
		{"United Kingdom", "United Kingdom", "GB", "GBR", true},
		{"Korea, Republic of", "Korea, Republic of", "KR", "KOR", true},
		{"Russian Federation", "Russian Federation", "RU", "RUS", true},
		{"Viet Nam", "Viet Nam", "VN", "VNM", true},
		{"Taiwan", "Taiwan", "TW", "TWN", true},
		{"Iran, Islamic Republic of", "Iran, Islamic Republic of", "IR", "IRN", true},
		{"Hong Kong", "Hong Kong", "HK", "HKG", true},
		{"Reserved", "Reserved", "", "", false},
		{"Reserved / Unknown", "Reserved / Unknown", "", "", false},
		{"Unknown", "Unknown", "", "", false},
		{"", "", "", "", false},
		{"RU", "Russia", "RU", "RUS", true},
		{"ru", "Russia", "RU", "RUS", true},
		{"RUS", "Russia", "RU", "RUS", true},
		{"US", "United States", "US", "USA", true},
		{"USA", "United States", "US", "USA", true},
		{"ID", "Indonesia", "ID", "IDN", true},
		{"IDN", "Indonesia", "ID", "IDN", true},
		{"SG", "Singapore", "SG", "SGP", true},
		{"SGP", "Singapore", "SG", "SGP", true},
		{"Russia", "Russia", "RU", "RUS", true},
		{"Côte d'Ivoire", "Côte d'Ivoire", "CI", "CIV", true},
		{"Atlantis", "Atlantis", "", "", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := LookupCountry(tc.name)
			assert.Equal(t, tc.wantName, got.Name, "name=%q", tc.name)
			assert.Equal(t, tc.wantISO2, got.ISO2, "name=%q", tc.name)
			assert.Equal(t, tc.wantISO3, got.ISO3, "name=%q", tc.name)
			assert.Equal(t, tc.wantHandled, got.Handled, "name=%q", tc.name)
		})
	}
}

func TestCountryMapCompleteness(t *testing.T) {
	t.Parallel()
	// Sanity: peta memuat setidaknya 240 entri ISO (target ~249).
	assert.GreaterOrEqual(t, len(countryByName), 240)
	for _, must := range []string{"Indonesia", "United States", "China", "Japan", "Germany", "Singapore"} {
		_, ok := countryByName[must]
		assert.True(t, ok, "peta harus memuat %s", must)
	}
}

// writeTestCityMMDB builds a real MaxMind DB city database in t.TempDir().
func writeTestCityMMDB(t *testing.T, name, databaseType string) string {
	t.Helper()
	tree, err := mmdbwriter.New(mmdbwriter.Options{
		DatabaseType: databaseType,
		BuildEpoch:   time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC).Unix(),
		Description:  map[string]string{"en": "Test GeoLite2 City database"},
		Languages:    []string{"en"},
		RecordSize:   28,
	})
	require.NoError(t, err)

	insert := func(cidr, city, country, iso2 string, lat, lon float64) {
		_, network, parseErr := net.ParseCIDR(cidr)
		require.NoError(t, parseErr)
		record := mmdbtype.Map{
			"city": mmdbtype.Map{
				"names": mmdbtype.Map{"en": mmdbtype.String(city)},
			},
			"country": mmdbtype.Map{
				"iso_code": mmdbtype.String(iso2),
				"names":    mmdbtype.Map{"en": mmdbtype.String(country)},
			},
			"location": mmdbtype.Map{
				"latitude":  mmdbtype.Float64(lat),
				"longitude": mmdbtype.Float64(lon),
			},
		}
		require.NoError(t, tree.Insert(network, record))
	}
	insert("1.1.1.0/24", "Sydney", "Australia", "AU", -33.8688, 151.2093)
	insert("8.8.8.0/24", "Mountain View", "United States", "US", 37.386, -122.0838)
	insert("185.220.101.0/24", "Berlin", "Germany", "DE", 52.52, 13.405)

	path := filepath.Join(t.TempDir(), name)
	file, err := os.Create(path)
	require.NoError(t, err)
	_, err = tree.WriteTo(file)
	require.NoError(t, err)
	require.NoError(t, file.Close())
	return path
}

func TestCityReaderRealMMDBConcurrentLookup(t *testing.T) {
	path := writeTestCityMMDB(t, "GeoLite2-City.mmdb", "GeoLite2-City")
	r, ok := OpenCity(path)
	require.True(t, ok)
	defer r.Close()
	require.True(t, r.Available())
	assert.Equal(t, "GeoLite2-City", r.DatabaseType())
	assert.Equal(t, 2026, r.BuildEpoch().Year())

	tests := []struct {
		name    string
		ip      string
		city    string
		country string
		iso2    string
		lat     float64
		lon     float64
	}{
		{"cloudflare sydney", "1.1.1.1", "Sydney", "Australia", "AU", -33.8688, 151.2093},
		{"google mountain view", "8.8.8.8", "Mountain View", "United States", "US", 37.386, -122.0838},
		{"tor exit berlin", "185.220.101.1", "Berlin", "Germany", "DE", 52.52, 13.405},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			hit := r.Lookup(netip.MustParseAddr(tc.ip))
			require.NotNil(t, hit)
			assert.Equal(t, tc.ip, hit.IP)
			assert.Equal(t, tc.city, hit.City)
			assert.Equal(t, tc.country, hit.Country)
			assert.Equal(t, tc.iso2, hit.ISO2)
			assert.InDelta(t, tc.lat, hit.Lat, 0.0001)
			assert.InDelta(t, tc.lon, hit.Lon, 0.0001)
		})
	}

	// Private/loopback/reserved IPs never hit the database.
	for _, ip := range []string{"10.0.0.1", "172.16.0.5", "192.168.1.1", "127.0.0.1", "169.254.1.1", "0.0.0.0"} {
		assert.Nil(t, r.Lookup(netip.MustParseAddr(ip)), "reserved/private IP %s must be skipped", ip)
	}

	// Concurrent lookups (race detector exercise).
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < 20; j++ {
				if hit := r.Lookup(netip.MustParseAddr("8.8.8.8")); hit == nil || hit.City != "Mountain View" {
					t.Errorf("concurrent lookup failed: %+v", hit)
					return
				}
			}
		}()
	}
	wg.Wait()
	assert.True(t, r.Available())
}

func TestOpenCityFallsBackToFirstMMDBInDir(t *testing.T) {
	dbPath := writeTestCityMMDB(t, "dbip-city-lite-2026-12.mmdb", "DBIP-City-Lite")
	dir := filepath.Dir(dbPath)
	// A missing configured filename in a directory containing an .mmdb resolves to that file.
	r, ok := OpenCity(filepath.Join(dir, "GeoLite2-City.mmdb"))
	require.True(t, ok)
	defer r.Close()
	assert.Equal(t, dbPath, r.Path())
	hit := r.Lookup(netip.MustParseAddr("8.8.8.8"))
	require.NotNil(t, hit)
	assert.Equal(t, "US", hit.ISO2)
}

func TestOpenCityDBIPCityLiteCompatible(t *testing.T) {
	path := writeTestCityMMDB(t, "dbip-city-lite-2026-12.mmdb", "DBIP-City-Lite")
	r, ok := OpenCity(path)
	require.True(t, ok)
	defer r.Close()
	assert.Equal(t, "DBIP-City-Lite", r.DatabaseType())
	hit := r.Lookup(netip.MustParseAddr("1.1.1.1"))
	require.NotNil(t, hit)
	assert.Equal(t, "Sydney", hit.City)
}

func TestCityReaderMissingFileGraceful(t *testing.T) {
	t.Parallel()
	r, ok := OpenCity("/nonexistent/path/GeoLite2-City.mmdb")
	assert.False(t, ok)
	assert.NotNil(t, r, "reader selalu non-nil (graceful degradation)")
	assert.False(t, r.Available())
	assert.Nil(t, r.Lookup(netip.MustParseAddr("8.8.8.8")))
}

func TestCityReaderSkipsPrivate(t *testing.T) {
	t.Parallel()
	r, _ := OpenCity("")
	assert.False(t, r.Available())
	for _, ip := range []string{"10.0.0.1", "172.16.0.5", "192.168.1.1", "127.0.0.1"} {
		assert.Nil(t, r.Lookup(netip.MustParseAddr(ip)), "IP privat %s harus di-skip", ip)
	}
}
