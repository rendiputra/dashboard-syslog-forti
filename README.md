# FortiGate Syslog Analytics & Audit Dashboard

Sistem **100% passive** untuk menerima, menganalisis, dan mengaudit syslog dari
empat FortiGate (UDP `5142`, format native `default`) tanpa memanggil REST API
ke firewall. Dashboard memiliki dua persona:

1. **Executive View** — KPI kesehatan jaringan & keamanan, utilisasi bandwidth
   ISP terhadap kapasitas link (Mbps), skor risiko, SLA SD-WAN, dan tren insiden
   dengan label bisnis (Site/ISP) dari PostgreSQL.
2. **Network & Security Engineer View** — analisis sub-second, forensik
   `IP <-> MAC <-> User` hingga 1 tahun, diff audit konfigurasi *Before vs
   After*, deteksi port/IP scan, efektivitas policy, dan pencarian log mentah.

Kontrak arsitektur yang mengikat ada di [`AGENTS.md`](AGENTS.md); blueprint
lengkap ada di
[`blueprint_arsitektur_dashboard_syslog_fortigate_go_clickhouse.md`](blueprint_arsitektur_dashboard_syslog_fortigate_go_clickhouse.md);
spesifikasi API ada di [`docs/openapi.yaml`](docs/openapi.yaml);
panduan produksi ada di [`docs/PRODUCTION_RUNBOOK.md`](docs/PRODUCTION_RUNBOOK.md).

## Arsitektur

```text
4x FortiGate --syslog UDP 5142/format default--> fgt-ingestor (Go, single socket ReadBatch)
                                                     | parse KV -> batch native lz4
                                                     v
                                               ClickHouse (logs + rollup/MV)
PostgreSQL (users/RBAC, alert rules, Site/HA/ISP Mbps) <-- fgt-api (Go) --> ClickHouse (fgt_reader, read-only)
                                                     |
                                                     v
                                               fgt-web (React SPA + nginx gzip/proxy)
```

| Service | Peran | Catatan keamanan |
| :--- | :--- | :--- |
| `fgt-ingestor` | UDP receiver, parser low-alloc, batcher | `network_mode: host` di Linux produksi, allowlist IP sumber |
| `fgt-api` | REST API, auth JWT/RBAC, GeoIP Top-N | akun ClickHouse `fgt_reader` readonly dengan guardrail |
| `fgt-web` | SPA React + proxy `/api/` | nginx unprivileged, gzip JSON/JS |
| `clickhouse` | log append-only + Materialized Views | akun terpisah `fgt_ingestor`/`fgt_reader`/`fgt_admin` |
| `postgres` | state aplikasi | pisahkan backup dari data ClickHouse |

## Local Development

Prasyarat: Docker Compose, Go 1.26, Node 22.

```bash
cp .env.example .env   # isi semua password & JWT_SECRET (>= 32 karakter), ALLOWED_SOURCE_IPS
make gen-ch-passwords  # render deploy/clickhouse/users.d/roles.xml dari .env (jangan commit)
make up-db             # clickhouse + postgres (dev override di macOS)
make verify-ch         # skema CH, fgt_reader readonly, anti double-count
make verify-pg         # 7 tabel PG + constraint role
```

Detail target tersedia lewat `make help`.

### Menjalankan stack aplikasi (dev)

Di macOS, `docker-compose.dev.yml` me-reset `network_mode: host` agar ingestor
dapat bergabung ke jaringan Compose dan mempublikasikan `5142/udp`, `9100`,
dan `6060` khusus loopback:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
curl -fs http://127.0.0.1:8080/api/v1/healthz
curl -fs http://127.0.0.1:3000/healthz
```

> Catatan lingkungan: forwarding UDP host→container pada Docker Desktop macOS
> tidak andal untuk uji beban. Untuk bukti load-test Fase 6, ingestor dijalankan
> sebagai proses host melawan ClickHouse container (lihat
> `scripts/loadtest.sh`); di Linux produksi ingestor memakai `network_mode: host`.

### Seeding sintetis dengan sysloggen

```bash
go run ./cmd/sysloggen -target 127.0.0.1:5142 -eps 100 -duration 10s -devid FG01
go run ./cmd/sysloggen -target 127.0.0.1:5142 -eps 50 -count 500 -devid FG01
go run ./cmd/sysloggen -target 127.0.0.1:5142 -only traffic-close -eps 20 -duration 5s
```

Templat mencakup traffic start/interim/close, perf-stat (CPS), config-audit
valid+malformed, UTM (IPS/WebFilter/DNS), VPN SSL, dan SD-WAN SLA.

### Uji & verifikasi

```bash
go test -race ./...
go test ./internal/syslog/ -run '^$' -bench=. -benchmem -count=5
go test -tags=integration ./test/integration/ -count=1   # butuh CH_DSN dan stack menyala
./scripts/verify-hardening.sh                           # statis + Compose ter-render (+ live bila stack up)
./scripts/loadtest.sh                                   # sustained >=2.000 EPS + burst; tulis artifacts/
```

Frontend (di `web/`):

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## Struktur Repo

```text
cmd/ingestor/     Entrypoint UDP -> ClickHouse
cmd/api/          Entrypoint REST API + GeoIP + Auth
cmd/sysloggen/    Generator syslog sintetis (uji/E2E; tidak menyentuh FortiGate asli)
internal/
  config/         Loader & validasi env
  syslog/         Parser KV native `default`, normalisasi delta/MAC/cfgattr
  ingest/         ReadBatch receiver, allowlist, worker pool, routing
  clickhouse/     Client, batcher, query builder rollup & forensic (tanpa FINAL)
  postgres/       RBAC, alert rules, metadata bisnis, audit aplikasi
  geoip/          Peta negara FortiOS->ISO statis + reader .mmdb (Top-N saja, di API)
  api/            Handler HTTP, middleware JWT/RBAC, DTO
  metrics/        Prometheus /metrics + pprof terisolasi
  sysloggen/      Templat payload generator & fixture
deploy/           Dockerfile Go, DDL ClickHouse/PostgreSQL, sysctl UDP
web/              React + TypeScript + Tailwind + ECharts (dual-persona)
scripts/          render-ch-users, e2e, loadtest, verify-hardening
test/integration/ Uji E2E nyata (build tag integration)
docs/             openapi.yaml, PRODUCTION_RUNBOOK.md
```

## Dokumentasi

- API: [`docs/openapi.yaml`](docs/openapi.yaml)
- Produksi & operasional: [`docs/PRODUCTION_RUNBOOK.md`](docs/PRODUCTION_RUNBOOK.md)
- Kontrak non-negotiable: [`AGENTS.md`](AGENTS.md)
- Blueprint arsitektur: [`blueprint_arsitektur_dashboard_syslog_fortigate_go_clickhouse.md`](blueprint_arsitektur_dashboard_syslog_fortigate_go_clickhouse.md)

## Aturan yang tidak boleh dilanggar

- Parser hanya format native FortiOS `default`; tidak ada parser CEF dan tidak ada
  panggilan REST API/token ke FortiGate.
- Satu socket UDP + `ReadBatch`; **jangan** `SO_REUSEPORT`.
- Tidak ada `regexp` di hot path parser; `sync.Pool` tanpa use-after-put ke batcher.
- Insert ClickHouse selalu batch (10.000–50.000 baris atau 1–2 detik), tidak pernah per baris.
- Query rollup tanpa `FINAL`: `sum(...)` untuk SummingMergeTree,
  `sumMerge/uniqMerge/minMerge/maxMerge` untuk AggregatingMergeTree.
- CPS hanya dari `fgt_device_health.setup_rate_cps`; `count()` traffic adalah EPS, bukan CPS.
