package clickhouse

import (
	"sync"
	"time"
)

// MetricsStub adalah MetricsSink untuk unit test batcher.
type MetricsStub struct {
	mu              sync.Mutex
	rows            map[string]int64
	flushErr        map[string]int64
	queueFullCounts map[string]int64
}

func NewMetricsStub() *MetricsStub {
	return &MetricsStub{
		rows:            map[string]int64{},
		flushErr:        map[string]int64{},
		queueFullCounts: map[string]int64{},
	}
}

func (s *MetricsStub) IncRowsInserted(table string, n int) {
	s.mu.Lock()
	s.rows[table] += int64(n)
	s.mu.Unlock()
}
func (s *MetricsStub) IncFlushError(table string) {
	s.mu.Lock()
	s.flushErr[table]++
	s.mu.Unlock()
}
func (s *MetricsStub) IncBatchQueueFull(table string) {
	s.mu.Lock()
	s.queueFullCounts[table]++
	s.mu.Unlock()
}
func (s *MetricsStub) ObserveFlushDuration(string, time.Duration) {}

func (s *MetricsStub) rowsInserted(table string) int64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.rows[table]
}
func (s *MetricsStub) flushErrors(table string) int64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.flushErr[table]
}
func (s *MetricsStub) queueFull(table string) int64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.queueFullCounts[table]
}
