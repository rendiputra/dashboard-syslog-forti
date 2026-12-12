package clickhouse

import (
	"sync"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	dto "github.com/prometheus/client_model/go"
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

func (s *MetricsStub) counter(m map[string]int64, table string) prometheus.Counter {
	return &countingCounter{fn: func(v float64) {
		s.mu.Lock()
		m[table] += int64(v)
		s.mu.Unlock()
	}}
}

func (s *MetricsStub) RowsInserted(table string) prometheus.Counter {
	return s.counter(s.rows, table)
}
func (s *MetricsStub) FlushErrors(table string) prometheus.Counter {
	return s.counter(s.flushErr, table)
}
func (s *MetricsStub) BatchQueueFull(table string) prometheus.Counter {
	return s.counter(s.queueFullCounts, table)
}
func (s *MetricsStub) FlushDuration(string) prometheus.Observer   { return stubObserver{} }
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

type countingCounter struct{ fn func(v float64) }

func (c *countingCounter) Desc() *prometheus.Desc           { return prometheus.NewDesc("", "", nil, nil) }
func (c *countingCounter) Write(*dto.Metric) error          { return nil }
func (c *countingCounter) Describe(chan<- *prometheus.Desc) {}
func (c *countingCounter) Collect(chan<- prometheus.Metric) {}
func (c *countingCounter) Inc()                             { c.fn(1) }
func (c *countingCounter) Add(v float64)                    { c.fn(v) }

type stubObserver struct{}

func (stubObserver) Observe(float64) {}
