package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"testing"
	"time"

	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type fakeRows struct {
	columns []string
	rows    [][]any
	index   int
	err     error
	closed  bool
}

func (r *fakeRows) Next() bool {
	if r.index >= len(r.rows) {
		return false
	}
	r.index++
	return true
}

func (r *fakeRows) Scan(dest ...any) error {
	if r.index == 0 || r.index > len(r.rows) {
		return fmt.Errorf("scan called without next")
	}
	row := r.rows[r.index-1]
	if len(dest) != len(row) {
		return fmt.Errorf("scan destination count %d != row columns %d", len(dest), len(row))
	}
	for i := range dest {
		switch d := dest[i].(type) {
		case *string:
			*d = row[i].(string)
		case *uint64:
			*d = row[i].(uint64)
		case *int:
			*d = row[i].(int)
		case *net.IP:
			*d = row[i].(net.IP)
		case *time.Time:
			*d = row[i].(time.Time)
		default:
			return fmt.Errorf("unsupported scan destination %T", dest[i])
		}
	}
	return nil
}

func (r *fakeRows) ScanStruct(any) error             { return fmt.Errorf("not implemented") }
func (r *fakeRows) ColumnTypes() []driver.ColumnType { return nil }
func (r *fakeRows) Totals(...any) error              { return nil }
func (r *fakeRows) Columns() []string                { return r.columns }
func (r *fakeRows) Close() error                     { r.closed = true; return nil }
func (r *fakeRows) Err() error                       { return r.err }
func (r *fakeRows) HasData() bool                    { return len(r.rows) > 0 }

type fakeCH struct {
	responses []*fakeRows
	queries   []string
	args      [][]any
	call      int
}

func (f *fakeCH) Query(_ context.Context, query string, args ...any) (driver.Rows, error) {
	f.queries = append(f.queries, query)
	f.args = append(f.args, append([]any(nil), args...))
	if f.call >= len(f.responses) {
		return nil, fmt.Errorf("unexpected query call %d: %s", f.call+1, query)
	}
	rows := f.responses[f.call]
	f.call++
	return rows, nil
}

func (f *fakeCH) Ping(context.Context) error { return nil }
func (f *fakeCH) QueryRow(context.Context, string, ...any) driver.Row {
	return nil
}

func TestUTMCountriesMapsISO2AndAppliesDevVDFilters(t *testing.T) {
	srv, _, _ := testServer(t)
	fake := &fakeCH{responses: []*fakeRows{{
		columns: []string{"srccountry", "cnt"},
		rows: [][]any{
			{"RU", uint64(198)},
			{"Reserved", uint64(3)},
			{"", uint64(1)},
		},
	}}}
	srv.deps.CH = fake
	token := login(t, srv, "admin1", "admin-pass-123")

	rec := doReq(t, srv, http.MethodGet,
		"/api/v1/security/countries?from=2026-12-12T00:00:00Z&to=2026-12-12T01:00:00Z&devid=FG01&vd=root",
		token, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	var envelope struct {
		Data []struct {
			CountryName string  `json:"country_name"`
			ISO2        *string `json:"iso2"`
			ISO3        *string `json:"iso3"`
			Handled     bool    `json:"handled"`
			Count       uint64  `json:"count"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &envelope))
	require.Len(t, envelope.Data, 3)

	var ru, reserved, empty *struct {
		CountryName string  `json:"country_name"`
		ISO2        *string `json:"iso2"`
		ISO3        *string `json:"iso3"`
		Handled     bool    `json:"handled"`
		Count       uint64  `json:"count"`
	}
	for i := range envelope.Data {
		switch envelope.Data[i].CountryName {
		case "RU":
			ru = &envelope.Data[i]
		case "Reserved":
			reserved = &envelope.Data[i]
		case "":
			empty = &envelope.Data[i]
		}
	}
	require.NotNil(t, ru)
	assert.Equal(t, "RU", *ru.ISO2)
	assert.Equal(t, "RUS", *ru.ISO3)
	assert.True(t, ru.Handled)
	assert.Equal(t, uint64(198), ru.Count)
	require.NotNil(t, reserved)
	assert.Nil(t, reserved.ISO2)
	assert.Nil(t, reserved.ISO3)
	assert.False(t, reserved.Handled)
	require.NotNil(t, empty)
	assert.Nil(t, empty.ISO2)
	assert.Nil(t, empty.ISO3)
	assert.False(t, empty.Handled)

	require.Len(t, fake.queries, 1)
	assert.Contains(t, fake.queries[0], "devid = ?")
	assert.Contains(t, fake.queries[0], "vd = ?")
	assert.Equal(t, []any{
		time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC),
		time.Date(2026, 12, 12, 1, 0, 0, 0, time.UTC),
		"FG01",
		"root",
	}, fake.args[0])
}

func TestUTMTopDhostExcludesBlankDomains(t *testing.T) {
	srv, _, _ := testServer(t)
	fake := &fakeCH{responses: []*fakeRows{{
		columns: []string{"dhost", "category", "severity", "cnt"},
		rows:    [][]any{{"malware.example", "Malware", "critical", uint64(42)}},
	}}}
	srv.deps.CH = fake
	token := login(t, srv, "admin1", "admin-pass-123")

	rec := doReq(t, srv, http.MethodGet,
		"/api/v1/security/top-dhost?from=2026-12-12T00:00:00Z&to=2026-12-12T01:00:00Z&limit=5",
		token, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Len(t, fake.queries, 1)
	assert.Contains(t, fake.queries[0], "dhost != ''")
	assert.Contains(t, rec.Body.String(), "malware.example")
}

func TestUTMAttackMapAppliesDevVDFilters(t *testing.T) {
	srv, _, _ := testServer(t)
	fake := &fakeCH{responses: []*fakeRows{{
		columns: []string{"srcip", "cnt"},
		rows:    [][]any{{net.ParseIP("203.0.113.20"), uint64(12)}},
	}}}
	srv.deps.CH = fake
	token := login(t, srv, "admin1", "admin-pass-123")

	rec := doReq(t, srv, http.MethodGet,
		"/api/v1/security/attack-map?from=2026-12-12T00:00:00Z&to=2026-12-12T01:00:00Z&devid=FG01&vd=root",
		token, nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Len(t, fake.queries, 1)
	assert.Contains(t, fake.queries[0], "devid = ?")
	assert.Contains(t, fake.queries[0], "vd = ?")
	assert.Contains(t, fake.args[0], "FG01")
	assert.Contains(t, fake.args[0], "root")
}
