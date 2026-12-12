package clickhouse

import (
	"net/netip"

	"github.com/ClickHouse/clickhouse-go/v2/lib/column"
	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"dashboard-syslogd-forti/internal/syslog"
)

// TestCloneRecordNilExtraSafety: Extra=nil (lazy Fase 6) harus ter-clone menjadi map non-nil
// agar aman untuk Map(LowCardinality(String), String) clickhouse-go/v2, dan tidak berubah saat Record di-reuse pool.
func TestCloneRecordNilExtraSafety(t *testing.T) {
	rec := syslog.GetRecord()
	defer syslog.PutRecord(rec)
	require.NoError(t, syslog.Parse([]byte(`<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FGT-01" vd="root" logid="0000000013" type="traffic" action="accept" srcip=10.10.20.45 dstip=8.8.8.8 sentbyte=1 rcvdbyte=2`), mustAddrT(t), testIngestT(t), rec))
	assert.Nil(t, rec.Extra)
	row := RowRaw(rec)
	clone := CloneRecord(rec)
	assert.NotNil(t, clone.Extra)
	assert.Empty(t, clone.Extra)
	// Reuse Record yang sama untuk event lain: clone/row pertama tidak boleh berubah.
	require.NoError(t, syslog.Parse([]byte(`<189>date=2026-12-12 time=00:00:00 eventtime=1797033600 devid="FGT-02" vd="root" logid="0000000013" type="traffic" action="accept" srcip=10.10.20.46 dstip=8.8.4.4 sentbyte=9 rcvdbyte=9 mystery="x"`), mustAddrT(t), testIngestT(t), rec))
	assert.Empty(t, clone.Extra, "clone tidak boleh berubah setelah Record di-reuse")
	// Append ke batch palsu tidak panic dengan Extra kosong.
	fb := &captureBatch{}
	require.NoError(t, row.Append(fb))
	require.Len(t, fb.rows, 1)
	extraVal := fb.rows[0][len(fb.rows[0])-2]
	m, ok := extraVal.(map[string]string)
	assert.True(t, ok && m != nil)
}

func mustAddrT(t *testing.T) netip.Addr { t.Helper(); return netip.MustParseAddr("10.10.0.1") }
func testIngestT(t *testing.T) time.Time {
	t.Helper()
	return time.Date(2026, 12, 12, 0, 0, 5, 0, time.UTC)
}

type captureBatch struct{ rows [][]any }

func (c *captureBatch) Append(v ...any) error {
	c.rows = append(c.rows, append([]any(nil), v...))
	return nil
}
func (c *captureBatch) AppendStruct(v any) error        { return nil }
func (c *captureBatch) Column(i int) driver.BatchColumn { return nil }
func (c *captureBatch) Columns() []column.Interface     { return nil }
func (c *captureBatch) Flush() error                    { return nil }
func (c *captureBatch) Send() error                     { return nil }
func (c *captureBatch) Abort() error                    { return nil }
func (c *captureBatch) Close() error                    { return nil }
func (c *captureBatch) IsSent() bool                    { return false }
func (c *captureBatch) Rows() int                       { return len(c.rows) }
