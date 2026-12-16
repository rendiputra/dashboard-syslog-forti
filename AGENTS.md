# AGENTS.md — FortiGate Syslog Analytics & Audit Dashboard

Dokumen ini adalah panduan kerja dan kontrak arsitektur utama untuk AI coding agent (**Muse Ember 1.1 / OpenCode**) dalam membangun aplikasi **FortiGate Syslog Analytics & Audit Dashboard**.

---

## 1. Tujuan Produk & Target Pengguna

Aplikasi ini adalah sistem **100% Passive Syslog Analytics & Audit Dashboard** untuk **4 perangkat FortiGate** (`5142/UDP`, one-way push, tanpa REST API ke firewall).

Antarmuka dan API harus melayani **dua persona utama**:
1. **Pimpinan Eksekutif (Executive View):** Ringkasan tingkat tinggi, KPI kesehatan jaringan & keamanan, utilisasi bandwidth ISP terhadap kapasitas link (Mbps), skor risiko, SLA SD-WAN, dan tren insiden tanpa jargon teknis berlebihan.
2. **Network & Security Engineer (NOC / Forensics View):** Analisis mendalam *sub-second*, pelacakan forensik `IP <-> MAC <-> User` (hingga 1 tahun), audit perubahan konfigurasi (*Before vs After diff*), deteksi port/IP scan, analisis efektivitas policy, dan pencarian log mentah.

---

## 2. Tech Stack & Batasan Lingkungan

| Layer | Teknologi | Catatan Kritis |
| :--- | :--- | :--- |
| **Ingestor** | Go (`golang.org/x/net/ipv4`, `clickhouse-go/v2`) | Single UDP socket `5142`, `ReadBatch` (`recvmmsg`), `sync.Pool`, low-alloc |
| **Backend API** | Go (HTTP/REST + `clickhouse-go/v2` + `pgx/v5`) | Read-only ke ClickHouse (`fgt_reader`), read/write ke PostgreSQL |
| **Analytical DB** | ClickHouse (LTS Debian/Ubuntu, tag patch di-pin) | Append-only logs + Materialized Views (Summing & Aggregating) |
| **App State DB** | PostgreSQL 16 (tag patch di-pin) | User RBAC, Alert Rules, Metadata Bisnis (Site, HA Group, ISP Mbps) |
| **Frontend** | React + TypeScript + Tailwind CSS + ECharts | Dual-mode UI (Executive Summary & Engineer Deep-Dive) |
| **Deployment** | Docker Compose (Hardened) | `distroless/static:nonroot`, `read_only: true`, `network_mode: host` khusus `fgt-ingestor` |

---

## 3. Struktur Direktori Standar

Ikuti tata letak proyek ini secara konsisten:

```text
.
├── cmd/
│   ├── ingestor/          # Entrypoint fgt-ingestor (UDP 5142 -> ClickHouse)
│   └── api/               # Entrypoint fgt-api (REST API + GeoIP + Auth)
├── internal/
│   ├── config/            # Env var loader & validasi
│   ├── syslog/            # Single-pass KV parser, delta normalizer, MAC, cfgattr parser
│   ├── ingest/            # UDP ReadBatch receiver, IP allowlist, worker pool, batcher, device cache
│   ├── clickhouse/        # CH client, batch inserters, query builders (rollup & forensic)
│   ├── postgres/          # PG client, RBAC, alert rules, business metadata repository
│   ├── geoip/             # Static FortiOS country->ISO map + MaxMind/DB-IP .mmdb reader
│   ├── api/               # HTTP handlers, middleware (JWT, RBAC), DTOs
│   └── metrics/           # Prometheus metrics & pprof setup
├── deploy/
│   ├── Dockerfile.ingestor
│   ├── Dockerfile.api
│   ├── clickhouse/
│   │   ├── config.d/tuning.xml
│   │   ├── users.d/roles.xml
│   │   └── initdb/        # DDL ClickHouse (001_raw.sql, 002_mvs.sql, 003_modules.sql, 004_dims.sql)
│   └── postgres/
│       └── initdb/        # DDL PostgreSQL (users, roles, sites, isp_links, alert_rules)
├── web/                   # Frontend React + TypeScript + Tailwind + ECharts
├── docker-compose.yml
└── agents.md
```

---

## 4. Aturan Arsitektur Mutlak (NON-NEGOTIABLE)

Jangan pernah melanggar aturan berikut saat menulis kode:

### 4.1 Ingestion & Networking (Go)
1. **100% Passive:** DILARANG menambahkan kode yang memanggil FortiGate REST API atau menyimpan API token FortiGate.
2. **Format Native `default` Only:** Parser hanya memproses format Key-Value native FortiOS. JANGAN mengimplementasikan parser CEF.
3. **Single UDP Socket + `ReadBatch`:** Gunakan 1 soket UDP dengan `ipv4.PacketConn.ReadBatch()` lalu *fan-out* ke worker pool. **JANGAN gunakan `SO_REUSEPORT`** (hanya ada 4 IP pengirim, sehingga hash distribution akan timpang).
4. **IP Allowlist:** Validasi `src_addr` dari paket UDP terhadap `ALLOWED_SOURCE_IPS` sebelum parsing.
5. **Hot Path Low-Alloc:** Gunakan `sync.Pool` untuk buffer datagram dan struct record. **DILARANG menggunakan `regexp` (Regex) di *hot path* parsing syslog.**
6. **Batch Insert Wajib:** Flush ke ClickHouse per **10.000–50.000 baris** atau setiap **1–2 detik** (mana yang lebih dulu) per tabel via `clickhouse-go/v2` native protocol (`compress=lz4`). DILARANG melakukan insert baris demi baris.
7. **In-Memory Cache untuk `dim_devices`:** Simpan cache `(devid, vd)` di memori Go. Insert ke `dim_devices` **hanya** saat device/VDOM baru muncul, `devname`/`src_addr` berubah, atau heartbeat per `10m`.

### 4.2 Akurasi Waktu, Metrik & Normalisasi Field
1. **Timestamp (`ts`):**
   - Ambil dari `eventtime` (19 digit = nanodetik UTC, 10 digit = detik UTC).
   - Fallback jika `eventtime` kosong: gabungkan `date` + `time` + `tz`.
   - Selalu simpan `ingest_ts` (waktu terima server Go) dan `src_addr` (IP pengirim UDP) untuk deteksi *NTP clock skew* / *log replay*.
2. **Anti Double-Count (`eff_sentbyte` & `eff_rcvdbyte`):**
   - Jika `logid == "0000000015"` (Session Start): `eff_sentbyte = 0`, `eff_rcvdbyte = 0`.
   - Selain itu: cek **keberadaan key** `sentdelta`/`rcvddelta` (`hasSentDelta`), **BUKAN** nilai `> 0` (sesi idle mengirim `sentdelta=0` bersama `sentbyte` kumulatif besar). Jika key ada, pakai delta; jika tidak, pakai `sentbyte`/`rcvdbyte`.
3. **Validasi CPS & Sesi Selesai:**
   - Metrik **CPS (Connections Per Second)** WAJIB diambil eksklusif dari `fgt_device_health.setup_rate_cps` (`logid=0100040704`, field `setuprate`). `count()` pada log traffic adalah **EPS**, bukan CPS.
   - Sesi selesai dihitung dengan `countIf(logid NOT IN ('0000000015', '0000000020'))`.
4. **Normalisasi Field Khusus:**
   - `hw_vendor` $\leftarrow$ key FortiOS `srchwvendor`.
   - `dhost` $\leftarrow$ fallback berantai: `dstname` $\rightarrow$ `hostname` $\rightarrow$ `qname`.
   - `srcmac`, `mastersrcmac`, `dstmac` $\leftarrow$ normalisasi ke *lowercase* `aa:bb:cc:dd:ee:ff` dan simpan sebagai `FixedString(17)` (zero-bytes jika kosong).
5. **Parser `cfgattr` (`fgt_config_audit`):**
   - Harus *quote-aware* dan *bracket-depth-aware* (aman terhadap `[::/0]` dan escaped quotes).
   - Jika parsing gagal: set `cfgattr_parse_ok = 0`, biarkan array `changes.*` kosong, simpan `cfgattr_raw`, dan increment metrik Prometheus `fgt_cfgattr_parse_errors_total`.

### 4.3 Database ClickHouse & Query Guardrails
1. **DILARANG menggunakan `FINAL`** pada query tabel rollup (`agg_*`).
   - Untuk `SummingMergeTree` (`agg_traffic_bandwidth_1m`, `agg_traffic_services_5m`, `agg_traffic_policy_1h`): gunakan `sum(...)`.
   - Untuk `AggregatingMergeTree` (`agg_traffic_talkers_5m`, `agg_traffic_destinations_5m`, `agg_ip_mac_user_history`): gunakan `sumMerge(...)`, `uniqMerge(...)`, `minMerge(...)`, `maxMerge(...)`.
2. **Isolasi User:** `fgt-ingestor` memakai akun `fgt_ingestor`; `fgt-api` WAJIB memakai akun `fgt_reader` (`readonly=1` dengan batas `max_execution_time=30`, `max_memory_usage=2GB`, `max_rows_to_read=50M`).
3. **Geolokasi:**
   - Peta negara (Choropleth): gunakan tabel pemetaan statis *FortiOS Country Name -> ISO 3166-1* (tangani `"Reserved"` / RFC1918).
   - Koordinat kota (Attack Map): jalankan lookup `.mmdb` (MaxMind GeoLite2-City / DB-IP Lite) di `fgt-api` **hanya pada hasil Top-N IP publik**. Jangan lakukan lookup GeoIP saat ingest.

### 4.4 Pemetaan 5 Modul Dashboard (API & Frontend)
1. **Network, Traffic & Endpoint Tracing:** Bandwidth per interface & SD-WAN (`vwlname`) vs kapasitas link ISP (dari PostgreSQL), Top Talkers + scan detection (`uniq_dst_ips`, `uniq_dst_ports`), Top Destinations, Top Services/Apps (`apprisk`), Policy Hygiene (`poluuid`), dan Forensik `IP <-> MAC <-> User` (1 tahun).
2. **Security & Threat Operations (UTM):** IPS (`attack_name`, `severity`, `cve`), WebFilter (`dhost`, `url`), DNS, AV, App Control, DoS.
3. **VPN & Auth:** SSL-VPN concurrent users, brute-force (`ssl-login-fail`), IPsec flapping, FSSO/LDAP/RADIUS failures.
4. **SD-WAN & ISP SLA:** Historis `latency_ms`, `jitter_ms`, `packetloss_pc`, dan timeline failover ISP.
5. **Device Health & Config Audit:** CPU, RAM, Disk, Sessions, **CPS (`setup_rate_cps`)**, Conserve Mode, serta Config Audit Trail (`0100044544`–`0100044548`) dengan visualisasi diff *Before vs After*.

---

## 5. Standar Kualitas & Pengujian (Definition of Done)

Sebelum menyatakan sebuah task selesai, agent WAJIB memastikan:
1. **Unit Test Go (`go test -race ./...`):**
   - Wajib ada test untuk: `eventtime` (19-digit, 10-digit, fallback), normalisasi delta (`0000000015`, `sentdelta=0` saat idle, tanpa delta), normalisasi MAC, fallback `dhost`, dan edge-case parser `cfgattr` (bracket, quotes, malformed fallback).
2. **Benchmark Parser:** Pastikan alokasi memori parser minimal (`go test -bench=. -benchmem ./internal/syslog`).
3. **Validasi SQL & Compose:** Pastikan seluruh DDL ClickHouse valid tanpa syntax error dan `docker-compose.yml` mempertahankan seluruh hardening (`user: 65532:65532`, `read_only: true`, `cap_drop: ALL`, `GOMEMLIMIT`).
4. **UI/UX Dual-Persona:**
   - Executive Dashboard menampilkan KPI ringkas, status warna jelas (hijau/kuning/merah), dan label bisnis (nama Site/ISP dari PostgreSQL).
   - Engineer View menyediakan filter cepat (`devid`, `vd`, `srcip`, `dstip`, `srcmac`, `user`, `dhost`, time range), tabel sortable, dan copy-to-clipboard untuk forensik.

---

## 6. Cara Berinteraksi dalam Sesi Ini

1. Kerjakan **hanya** scope/fase yang diminta pada prompt saat ini. Jangan melompat ke fase berikutnya sebelum diverifikasi.
2. Jika ada ambiguitas pada requirement atau edge case, nyatakan asumsi secara eksplisit sebelum menulis kode.
3. Setelah selesai mengerjakan satu task, berikan ringkasan singkat berisi:
   - File yang dibuat/diubah.
   - Hasil eksekusi test/validasi (`go test`, build, lint).
   - Catatan penting atau potensi risiko untuk fase berikutnya.

---

## UI Design System Rules

- Follow `docs/ui/design-system.md` as the single source of truth for UI tokens, typography, spacing, contrast, interactive states, copy, and ECharts theming.
- Consume semantic Tailwind/theme tokens (`bg-card`, `text-foreground`, `border-border`, `--success-*`, etc.); never hardcode hex/rgb/hsl colors, named Tailwind palette colors (`red-*`, `emerald-*`, `amber-*`, `black/*`, `text-white`), or arbitrary Tailwind values in components.
- Keep assets 100% self-hosted (`@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`; no CDN URLs). Inter is the UI sans; JetBrains Mono is for forensic/data text.
- Use `buildEChartsTheme(mode)` and the 8-color categorical palette from `web/src/lib/charts/theme.ts`; never pass `var(--...)` strings into ECharts canvas options.
- Respect WCAG 2.1 AA: normal text >= 4.5:1; large text/UI/borders/focus/icons/chart series >= 3.0:1; 2px focus ring + 2px offset; 44x44px effective touch targets (see exception policy); 12px text floor.
- Use skeleton loading for regions, inline spinners only inside buttons, real last-updated timestamps, friendly error guidance (never raw error codes as headlines), sentence-case English copy, and the locked glossary (CPS = `setup_rate_cps` only; bandwidth = syslog-based Traffic Volume Accounting, never wire-rate).
- Run `npm --prefix web run lint`, `check:contrast`, `check:tokens`, `typecheck`, `test`, and `build` before completing UI work. The `check:tokens` baseline is legacy-only and must shrink to zero by Phase 6.
- Do not add gradients, glassmorphism, neon glows, decorative animations, emoji in UI, inline `style={{}}` except CSS custom-property passing, or clickable `div`/`span`.
- Keep the frozen auth, 15 routes, API/DTOs, and `useGlobalFilters()` 7 URL parameters unchanged unless a later phase explicitly approves a change.