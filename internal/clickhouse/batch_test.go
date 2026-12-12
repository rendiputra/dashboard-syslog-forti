package clickhouse

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// fakeBatchConn meniru driver.Conn PrepareBatch untuk unit test batcher.
type fakeBatch struct {
	driver.Batch
	mu        sync.Mutex
	rows      int
	appends   int
	sends     int
	failTimes int // jumlah Send pertama yang gagal (transient)
}

func (f *fakeBatch) Append(v ...any) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.appends++
	f.rows++
	return nil
}
func (f *fakeBatch) Send() error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.sends++
	if f.failTimes > 0 {
		f.failTimes--
		return errors.New("transient send failure")
	}
	return nil
}
func (f *fakeBatch) Close() error { return nil }

type fakeConn struct {
	driver.Conn
	mu         sync.Mutex
	failNext   int // kegagalan PrepareBatch berikutnya
	batches    []*fakeBatch
	prepareErr error
}

func (c *fakeConn) Ping(context.Context) error { return nil }
func (c *fakeConn) PrepareBatch(_ context.Context, _ string, _ ...driver.PrepareBatchOption) (Batch, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.failNext > 0 {
		c.failNext--
		return nil, errors.New("transient prepare failure")
	}
	if c.prepareErr != nil {
		return nil, c.prepareErr
	}
	b := &fakeBatch{}
	c.batches = append(c.batches, b)
	return b, nil
}
func (c *fakeConn) totalRows() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	n := 0
	for _, b := range c.batches {
		b.mu.Lock()
		n += b.rows
		b.mu.Unlock()
	}
	return n
}

type testRow struct{ v int }

func (r testRow) Append(batch Batch) error { return batch.Append(r.v) }

func TestBatcherFlushBySize(t *testing.T) {
	m := NewMetricsStub()
	conn := &fakeConn{}
	b := NewBatcher(conn, m, Options{MaxRows: 3, FlushInterval: time.Hour, QueueCap: 100, MaxRetries: 0})
	b.Start()
	for i := 0; i < 3; i++ {
		assert.True(t, b.Submit(TableLogsRaw, testRow{i}))
	}
	require.Eventually(t, func() bool { return conn.totalRows() == 3 }, 2*time.Second, 10*time.Millisecond)
	b.Stop(context.Background())
	assert.Equal(t, int64(3), m.rowsInserted(TableLogsRaw))
}

func TestBatcherFlushByTime(t *testing.T) {
	m := NewMetricsStub()
	conn := &fakeConn{}
	b := NewBatcher(conn, m, Options{MaxRows: 100000, FlushInterval: 30 * time.Millisecond, QueueCap: 100, MaxRetries: 0})
	b.Start()
	assert.True(t, b.Submit(TableLogsRaw, testRow{1}))
	require.Eventually(t, func() bool { return conn.totalRows() == 1 }, 2*time.Second, 10*time.Millisecond)
	b.Stop(context.Background())
}

func TestBatcherDrainOnStop(t *testing.T) {
	m := NewMetricsStub()
	conn := &fakeConn{}
	b := NewBatcher(conn, m, Options{MaxRows: 100000, FlushInterval: time.Hour, QueueCap: 100, MaxRetries: 0})
	b.Start()
	assert.True(t, b.Submit(TableLogsRaw, testRow{42}))
	b.Stop(context.Background())
	assert.Equal(t, 1, conn.totalRows(), "Stop harus me-flush baris yang tertunda")
}

func TestBatcherRetryTransient(t *testing.T) {
	m := NewMetricsStub()
	conn := &fakeConn{failNext: 2}
	b := NewBatcher(conn, m, Options{MaxRows: 1, FlushInterval: time.Hour, QueueCap: 100, MaxRetries: 3, RetryBase: 5 * time.Millisecond})
	b.Start()
	assert.True(t, b.Submit(TableLogsRaw, testRow{1}))
	require.Eventually(t, func() bool { return conn.totalRows() == 1 }, 3*time.Second, 10*time.Millisecond)
	b.Stop(context.Background())
	assert.Equal(t, int64(1), m.rowsInserted(TableLogsRaw))
}

func TestBatcherPermanentFailureDropsAndCounts(t *testing.T) {
	m := NewMetricsStub()
	conn := &fakeConn{prepareErr: errors.New("permanent failure")}
	b := NewBatcher(conn, m, Options{MaxRows: 1, FlushInterval: time.Hour, QueueCap: 100, MaxRetries: 1, RetryBase: 5 * time.Millisecond})
	b.Start()
	assert.True(t, b.Submit(TableLogsRaw, testRow{1}))
	require.Eventually(t, func() bool { return m.flushErrors(TableLogsRaw) >= 1 }, 3*time.Second, 10*time.Millisecond)
	b.Stop(context.Background())
}

func TestBatcherQueueFullReturnsFalse(t *testing.T) {
	m := NewMetricsStub()
	conn := &fakeConn{}
	// QueueCap 1 dan MaxRows besar + interval panjang: batcher tidak flush,
	// submit kedua harus ditolak tanpa blocking.
	b := NewBatcher(conn, m, Options{MaxRows: 100000, FlushInterval: time.Hour, QueueCap: 1, MaxRetries: 0})
	b.Start()
	defer b.Stop(context.Background())

	assert.True(t, b.Submit(TableLogsRaw, testRow{1}))
	assert.False(t, b.Submit(TableLogsRaw, testRow{2}), "submit ke antrean penuh harus false")
	assert.Equal(t, int64(1), m.queueFull(TableLogsRaw))
}

func TestBatcherPerTableIsolation(t *testing.T) {
	m := NewMetricsStub()
	conn := &fakeConn{}
	b := NewBatcher(conn, m, Options{MaxRows: 2, FlushInterval: time.Hour, QueueCap: 100, MaxRetries: 0})
	b.Start()
	assert.True(t, b.Submit(TableLogsRaw, testRow{1}))
	assert.True(t, b.Submit(TableUTMEvents, testRow{2}))
	assert.True(t, b.Submit(TableLogsRaw, testRow{3}))
	require.Eventually(t, func() bool { return conn.totalRows() == 2 }, 2*time.Second, 10*time.Millisecond,
		"hanya fgt_logs_raw (2 baris) yang flush pada ukuran; utm tertunda sampai drain")
	b.Stop(context.Background())
	assert.Equal(t, 3, conn.totalRows())
}
