package geoip

import (
	"net/netip"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestLookupCountry(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name        string
		wantISO2    string
		wantISO3    string
		wantHandled bool
	}{
		{"Indonesia", "ID", "IDN", true},
		{"United States", "US", "USA", true},
		{"United Kingdom", "GB", "GBR", true},
		{"Korea, Republic of", "KR", "KOR", true},
		{"Russian Federation", "RU", "RUS", true},
		{"Viet Nam", "VN", "VNM", true},
		{"Taiwan", "TW", "TWN", true},
		{"Iran, Islamic Republic of", "IR", "IRN", true},
		{"Hong Kong", "HK", "HKG", true},
		{"Reserved", "", "", true},
		{"Unknown", "", "", true},
		{"", "", "", true},
		{"Atlantis", "", "", false},
	}
	for _, tc := range cases {
		got := LookupCountry(tc.name)
		assert.Equal(t, tc.wantISO2, got.ISO2, "name=%q", tc.name)
		assert.Equal(t, tc.wantISO3, got.ISO3, "name=%q", tc.name)
		assert.Equal(t, tc.wantHandled, got.Handled, "name=%q", tc.name)
		assert.Equal(t, tc.name, got.Name)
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
