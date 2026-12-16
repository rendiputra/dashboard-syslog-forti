# Blueprint Arsitektur: Dashboard Syslog FortiGate (Golang + ClickHouse)

Dokumen ini merangkum desain arsitektur produksi untuk membangun aplikasi web **Syslog Analytics & Audit Dashboard** bagi **4 perangkat FortiGate** pada port `5142/UDP` dengan pendekatan **100% Passive Syslog (One-Way Push)** tanpa ketergantungan pada FortiGate REST API, berjalan di **jaringan internal/tepercaya tanpa autentikasi**, serta dibangun dengan pendekatan **Test-Driven Development (TDD)**.

## 1. Prinsip Arsitektur & Tech Stack

Kombinasi **Golang + ClickHouse + React SPA** dipilih untuk menangani *ingestion* real-time dengan *memory footprint* rendah, kompresi log masif, dan latensi query dashboard *sub-second*.

* **Ingestion & Backend API:** **Golang** (single UDP socket `5142` dengan `ReadBatch` / `recvmmsg` via `golang.org/x/net/ipv4`, *low-alloc key-value parser* dengan `sync.Pool`, *worker pool*, *batch inserter* via `clickhouse-go/v2` native protocol).
* **Analytical Database:** **ClickHouse** (rilis LTS aktif berbasis Debian/Ubuntu dengan tag patch di-pin) khusus data log *append-only* dan agregasi analitik.
* **Application Metadata Database:** **PostgreSQL** (ringan) khusus metadata bisnis (nama site, pengelompokan HA, kapasitas bandwidth ISP, dan konfigurasi alert). **Tidak ada tabel user/RBAC maupun autentikasi.**
* **Frontend:** **React 19 + Vite + TypeScript (`strict: true`)** (SPA murni, bukan SSR), **TanStack Query v5**, **Apache ECharts 5.5** (import modular), **Tailwind CSS v4 + shadcn/ui**, **React Router v8**, dan **`lucide-react`**.
* **Containerization:** **Docker & Docker Compose** dengan *security hardening*, rotasi log wajib, batas memori/CPU, dan `network_mode: host` khusus pada `fgt-ingestor` di Linux produksi.
* **Security Posture:** 100% Passive Syslog (tanpa API token FortiGate). Aplikasi diasumsikan berjalan di **jaringan internal/tepercaya** tanpa login/JWT; pembatasan akses web dilakukan di level jaringan internal/firewall.

### Aliran Data (Ingestion vs Rollup)

```text
4x FortiGate (Syslog 5142/UDP - One-Way Push)
        │
        ▼
Golang Ingestor (Single UDP Socket + ReadBatch/recvmmsg + IP Allowlist)
        │  └─ Fan-out ke Parser Worker Pool (Low-Alloc + sync.Pool)
        │     (eventtime -> ts, Delta Normalization, MAC Normalization, cfgattr Parser)
        │
        ├──[All Raw Logs]──────▶ fgt_logs_raw (TTL 30d)
        │                             ├──(MV)──▶ agg_traffic_bandwidth_1m    (TTL 90d)
        │                             ├──(MV)──▶ agg_traffic_talkers_5m      (TTL 90d)
        │                             ├──(MV)──▶ agg_traffic_destinations_5m (TTL 90d)
        │                             ├──(MV)──▶ agg_traffic_services_5m     (TTL 180d)
        │                             ├──(MV)──▶ agg_traffic_sankey_5m       (TTL 90d)
        │                             ├──(MV)──▶ agg_traffic_policy_1h       (TTL 365d)
        │                             └──(MV)──▶ agg_ip_mac_user_history     (TTL 365d)
        │
        ├──[Config Events]─────▶ fgt_config_audit    (TTL 3 Tahun)
        │                             └──(Sync State)──▶ dim_firewall_policies
        │
        ├──[Cached Heartbeat]──▶ dim_devices         (In-Memory Cache Go -> Flush per 10m / saat berubah)
        ├──[Security / UTM]────▶ fgt_utm_events      (TTL 180d)
        ├──[Device Health]─────▶ fgt_device_health   (TTL 180d)  <-- Sumber valid CPS (setuprate)
        ├──[VPN & Auth]────────▶ fgt_vpn_auth_events (TTL 365d)
        └──[SD-WAN SLA]────────▶ fgt_sdwan_sla       (TTL 180d)

PostgreSQL (Metadata Only - No Auth)
  └── Metadata Bisnis (Site/HA Group, Kapasitas Link Mbps) & Alert Rules
```

## 2. Format Syslog, Waktu, Akurasi Metrik & Geolokasi

### 2.1 Native `default` vs CEF

Sistem menggunakan format **`default` (native Key-Value FortiOS)** dan **tidak menggunakan CEF**. Format `default` memungkinkan *single-pass parsing* di Go, payload 20–40% lebih ringkas, dan menjaga seluruh field spesifik FortiOS (`srcmac`, `mastersrcmac`, `srchwvendor`, `vwlname`, `poluuid`, `sentdelta`, `cfgattr`) tetap utuh.

### 2.2 Penanganan Waktu, Timezone & Clock Skew

* **Sumber Utama `ts`:** Gunakan **`eventtime`** (epoch nanodetik UTC pada FortiOS modern, sepenuhnya independen terhadap zona waktu perangkat; cek panjang digit: 19 digit = nanodetik, 10 digit = detik untuk firmware lama).
* **Fallback:** Jika `eventtime` absen, gabungkan `date` + `time` + `tz`.
* **Observabilitas Drift & Replay:** Setiap baris log mencatat **`ingest_ts`** (waktu server Go menerima paket) dan **`src_addr`** (IP pengirim paket UDP dari `ReadBatch`). Selisih `abs(dateDiff('second', ts, ingest_ts))` yang besar menjadi indikator langsung adanya **NTP clock skew** pada FortiGate atau **log replay** pasca gangguan jaringan.

### 2.3 Mapping Field Khusus & Normalisasi di Parser Golang

* **`hw_vendor`:** Diambil dari key FortiOS **`srchwvendor`**.
* **`dhost`:** Fallback berantai **`dstname`** (traffic) $\rightarrow$ **`hostname`** (webfilter/ssl) $\rightarrow$ **`qname`** (DNS).
* **`srcmac`, `mastersrcmac`, `dstmac`:** Dinormalisasi di Go ke format *lowercase* standar (`aa:bb:cc:dd:ee:ff`) dan disimpan sebagai **`FixedString(17)`** (zero-bytes jika kosong) agar *fixed-width* dan efisien di-index. *(Alternatif: `UInt64` 48-bit jika seluruh akses dilakukan lewat Go API dan mengutamakan efisiensi ruang maksimal).*
* **`total_bytes`:** Kolom **`ALIAS`** (`sentbyte + rcvdbyte`) di ClickHouse (0 byte overhead disk).
* **Field FortiOS Bernilai Tinggi Tambahan:** `sentdelta`, `rcvddelta`, `has_delta`, `poluuid` (`UUID`), `vwlname` (nama SD-WAN rule/ISP), `utmaction`, `apprisk`, dan `tz`.

### 2.4 Aturan Akurasi Metrik Traffic (Anti Double-Count & Validasi CPS)

1. **CPS / Koneksi Baru Wajib dari `perf-stat` (`logid=0100040704`):**
   * `count()` pada log traffic adalah **EPS**, bukan CPS. Metrik CPS valid diambil **eksklusif** dari `fgt_device_health.setup_rate_cps` (`setuprate`, interval default ~5 menit).
   * Seluruh Materialized View traffic menghitung sesi selesai dengan `countIf(logid NOT IN ('0000000015', '0000000020'))`.
2. **Normalisasi `eff_sentbyte` & `eff_rcvdbyte`:**
   * Pada sesi panjang dengan *interim logging* (`0000000020`), `sentbyte`/`rcvdbyte` bersifat **kumulatif**, sedangkan `sentdelta`/`rcvddelta` bersifat **incremental**.
   * **Aturan Kritis:** Cek **keberadaan key** `sentdelta`/`rcvddelta` (`hasSentDelta`), **bukan** nilainya `> 0` (karena sesi *idle* mengirim `sentdelta=0` bersama `sentbyte` kumulatif besar).
   * *Catatan:* Grafik bandwidth berbasis syslog adalah **Traffic Volume Accounting**, bukan *real-time wire-rate throughput* sepresisi counter SNMP `ifHCInOctets`.

```go
// Logika normalisasi delta di Golang Ingestion Parser
if logID == "0000000015" { // Session Start Log
    rec.EffSentByte = 0
    rec.EffRcvdByte = 0
} else {
    if hasSentDelta {
        rec.EffSentByte = parsedSentDelta
    } else {
        rec.EffSentByte = parsedSentByte
    }

    if hasRcvdDelta {
        rec.EffRcvdByte = parsedRcvdDelta
    } else {
        rec.EffRcvdByte = parsedRcvdByte
    }
}
```

### 2.5 Strategi Geolokasi

FortiGate hanya mengirim nama negara teks bebas (`srccountry`, `dstcountry`), tanpa kode ISO maupun koordinat.

* **Level Negara (Choropleth Map):** Gunakan tabel pemetaan statis *FortiOS Country Name* $\rightarrow$ *ISO 3166-1 alpha-2/alpha-3* di `fgt-api`/frontend (dengan penanganan khusus `"Reserved"` / RFC1918).
* **Level Kota / Koordinat (Attack Map):** Jalankan lookup **MaxMind GeoLite2-City** atau **DB-IP Lite** (`.mmdb`) di layer `fgt-api` khusus untuk hasil **Top-N IP publik** (tidak perlu lookup per baris raw saat ingest). Jadwalkan pembaruan `.mmdb` berkala via sidecar/cron (`geoipupdate`) dengan mematuhi lisensi masing-masing penyedia.

## 3. Pemetaan 5 Modul Utama Dashboard

1. **Network, Traffic & Endpoint Tracing (`type=traffic`):** KPI ringkas, timeline hit & bandwidth per interface / SD-WAN ISP (`vwlname`), Top N (Talkers, Destinations, Apps, Services), **Sankey Flow** (`srcintf` $\rightarrow$ `appcat` $\rightarrow$ `dstintf`/`vwlname` $\rightarrow$ `action`), Policy Effectiveness (`poluuid`, `policyname`), expandable raw log explorer, serta halaman khusus **MAC Lookup** (IP $\leftrightarrow$ MAC $\leftrightarrow$ User Tracing hingga 1 tahun).
2. **Security & Threat Operations / UTM (`type=utm`):** IPS (`attack`, `severity`, `cve`), WebFilter (`dhost`, `url`, `catdesc`), DNS (`NXDOMAIN` / DGA), Antivirus, App Control (`apprisk`, `utmaction`), dan DoS Anomaly.
3. **VPN, Remote Access & Auth (`type=event`, `subtype=vpn/user`):** SSL-VPN concurrent users & *brute-force* (`ssl-login-fail`), IPsec *tunnel flapping*, dan kegagalan autentikasi FSSO/LDAP/RADIUS.
4. **SD-WAN & ISP SLA (`type=event`, `subtype=sdwan`):** Historis `latency`, `jitter`, `packetloss`, dan timeline failover ISP.
5. **Device Health & Configuration Audit (`type=event`, `subtype=system`):** CPU, RAM, Sessions, **CPS (`setuprate`)**, *Conserve Mode*, serta **Config Audit Trail** (`0100044544`–`0100044548`) dengan diff *Before vs After*.

## 4. Konfigurasi Prasyarat di Keempat FortiGate

```text
config log syslogd setting
    set status enable
    set server "<IP_DOCKER_HOST>"
    set mode udp
    set port 5142
    set format default
end

config log syslogd filter
    set severity information
end

config log setting
    set log-policy-name enable
    set resolve-ip disable
end

config system global
    set cli-audit-log enable
end

# Wajib aktif di setiap interface LAN/User untuk srcmac, mastersrcmac, srchwvendor, osname, devtype:
config system interface
    edit "<NAMA_INTERFACE_LAN>"
        set device-identification enable
    next
end
```

## 5. Desain Skema Database ClickHouse (DDL Lengkap)

### 5.1 Tabel Raw Forensik (`fgt_logs_raw`)

```sql
CREATE TABLE fgt_logs_raw
(
    -- Waktu & Identitas Pengirim
    ts            DateTime64(3, 'UTC') CODEC(DoubleDelta, ZSTD(1)), -- dari eventtime (fallback date+time+tz)
    ingest_ts     DateTime64(3, 'UTC') CODEC(DoubleDelta, ZSTD(1)), -- waktu terima server Go
    eventtime     UInt64               CODEC(Delta, ZSTD(1)),
    tz            LowCardinality(String),
    src_addr      IPv4,                                             -- IP sumber paket UDP
    devid         LowCardinality(String),
    devname       LowCardinality(String),
    vd            LowCardinality(String),

    -- Klasifikasi Log
    logid         LowCardinality(String),
    type          LowCardinality(String),
    subtype       LowCardinality(String),
    level         LowCardinality(String),
    action        LowCardinality(String),
    utmaction     LowCardinality(String),

    -- Network 5-Tuple, MAC (Normalized) & Interface
    sessionid     UInt64               CODEC(T64, ZSTD(1)),
    srcip         IPv4,
    srcport       UInt16               CODEC(T64, ZSTD(1)),
    srcintf       LowCardinality(String),
    srcintfrole   LowCardinality(String),
    srcmac        FixedString(17)      CODEC(ZSTD(1)),
    mastersrcmac  FixedString(17)      CODEC(ZSTD(1)),
    dstip         IPv4,
    dstport       UInt16               CODEC(T64, ZSTD(1)),
    dstintf       LowCardinality(String),
    dstintfrole   LowCardinality(String),
    dstmac        FixedString(17)      CODEC(ZSTD(1)),
    dhost         String               CODEC(ZSTD(3)), -- dstname -> hostname -> qname
    proto         UInt8,
    transip       IPv4,
    transport     UInt16               CODEC(T64, ZSTD(1)),
    trandisp      LowCardinality(String),
    vwlname       LowCardinality(String),              -- SD-WAN rule / ISP member

    -- Konteks Policy, User, Endpoint & Aplikasi
    policyid      UInt32               CODEC(T64, ZSTD(1)),
    poluuid       UUID                 DEFAULT toUUID('00000000-0000-0000-0000-000000000000'),
    policyname    LowCardinality(String),
    service       LowCardinality(String),
    app           LowCardinality(String),
    appcat        LowCardinality(String),
    apprisk       LowCardinality(String),
    user          LowCardinality(String),
    unauthuser    LowCardinality(String),
    srcname       LowCardinality(String),
    osname        LowCardinality(String),
    devtype       LowCardinality(String),
    hw_vendor     LowCardinality(String),              -- dari srchwvendor
    srccountry    LowCardinality(String),
    dstcountry    LowCardinality(String),

    -- Metrik Traffic (Asli, Delta & Normalisasi) & Risk
    duration      UInt32               CODEC(T64, ZSTD(1)),
    sentbyte      UInt64               CODEC(T64, ZSTD(1)),
    rcvdbyte      UInt64               CODEC(T64, ZSTD(1)),
    sentdelta     UInt64               CODEC(T64, ZSTD(1)),
    rcvddelta     UInt64               CODEC(T64, ZSTD(1)),
    has_delta     UInt8,
    eff_sentbyte  UInt64               CODEC(T64, ZSTD(1)), -- untuk seluruh MV
    eff_rcvdbyte  UInt64               CODEC(T64, ZSTD(1)), -- untuk seluruh MV
    total_bytes   UInt64               ALIAS sentbyte + rcvdbyte,
    sentpkt       UInt32               CODEC(T64, ZSTD(1)),
    rcvdpkt       UInt32               CODEC(T64, ZSTD(1)),
    crscore       UInt32               DEFAULT 0 CODEC(T64, ZSTD(1)),

    -- Payload Tambahan & Forensik
    msg           String               CODEC(ZSTD(3)),
    extra         Map(LowCardinality(String), String) CODEC(ZSTD(3)),
    raw_log       String               CODEC(ZSTD(3)), -- Opsional: dapat dihapus pasca burn-in untuk hemat 40-55% disk

    -- Data Skipping Indexes
    INDEX idx_srcip        srcip        TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_dstip        dstip        TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_srcmac       srcmac       TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_mastersrcmac mastersrcmac TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_user         user         TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_srcname      srcname      TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_dhost        dhost        TYPE tokenbf_v1(32768, 3, 0) GRANULARITY 4,
    INDEX idx_sessionid    sessionid    TYPE minmax             GRANULARITY 4,
    INDEX idx_policyid     policyid     TYPE set(1000)          GRANULARITY 4
)
ENGINE = MergeTree()
PARTITION BY toYYYYMMDD(ts)
ORDER BY (devid, vd, type, subtype, toStartOfHour(ts), srcip, ts)
TTL toDateTime(ts) + INTERVAL 30 DAY DELETE
SETTINGS index_granularity = 8192, ttl_only_drop_parts = 1;
```

### 5.2 Tabel Dashboard Traffic, Sankey & Endpoint Tracing (Multi-MV Rollup)

#### A. Traffic Volume & Bandwidth per Interface / SD-WAN ISP (`agg_traffic_bandwidth_1m`)

```sql
CREATE TABLE agg_traffic_bandwidth_1m
(
    bucket_1m     DateTime('UTC') CODEC(DoubleDelta, ZSTD(1)),
    devid         LowCardinality(String),
    vd            LowCardinality(String),
    subtype       LowCardinality(String),
    srcintf       LowCardinality(String),
    dstintf       LowCardinality(String),
    vwlname       LowCardinality(String),
    action        LowCardinality(String),
    utmaction     LowCardinality(String),
    proto         UInt8,

    sent_bytes    UInt64,
    rcvd_bytes    UInt64,
    closed_cnt    UInt64,
    log_cnt       UInt64
)
ENGINE = SummingMergeTree((sent_bytes, rcvd_bytes, closed_cnt, log_cnt))
PARTITION BY toYYYYMM(bucket_1m)
ORDER BY (devid, vd, bucket_1m, vwlname, srcintf, dstintf, action, utmaction, subtype, proto)
TTL bucket_1m + INTERVAL 90 DAY DELETE
SETTINGS ttl_only_drop_parts = 1;

CREATE MATERIALIZED VIEW mv_traffic_bandwidth_1m TO agg_traffic_bandwidth_1m AS
SELECT
    toStartOfMinute(ts)                                AS bucket_1m,
    devid, vd, subtype, srcintf, dstintf, vwlname, action, utmaction, proto,
    sum(eff_sentbyte)                                  AS sent_bytes,
    sum(eff_rcvdbyte)                                  AS rcvd_bytes,
    countIf(logid NOT IN ('0000000015', '0000000020')) AS closed_cnt,
    count()                                            AS log_cnt
FROM fgt_logs_raw
WHERE type = 'traffic'
GROUP BY bucket_1m, devid, vd, subtype, srcintf, dstintf, vwlname, action, utmaction, proto;
```

#### B. Top Talkers, Applications & Scan Detection (`agg_traffic_talkers_5m`)

```sql
CREATE TABLE agg_traffic_talkers_5m
(
    bucket_5m      DateTime('UTC') CODEC(DoubleDelta, ZSTD(1)),
    devid          LowCardinality(String),
    vd             LowCardinality(String),
    srcip          IPv4,
    user           LowCardinality(String),
    app            LowCardinality(String),
    appcat         LowCardinality(String),
    apprisk        LowCardinality(String),
    dstcountry     LowCardinality(String),
    action         LowCardinality(String),

    sent_bytes     AggregateFunction(sum, UInt64),
    rcvd_bytes     AggregateFunction(sum, UInt64),
    closed_cnt     AggregateFunction(sum, UInt64),
    uniq_dst_ips   AggregateFunction(uniq, IPv4),
    uniq_dst_ports AggregateFunction(uniq, UInt16)
)
ENGINE = AggregatingMergeTree()
PARTITION BY toYYYYMM(bucket_5m)
ORDER BY (devid, vd, bucket_5m, action, apprisk, appcat, app, srcip, user, dstcountry)
TTL bucket_5m + INTERVAL 90 DAY DELETE
SETTINGS ttl_only_drop_parts = 1;

CREATE MATERIALIZED VIEW mv_traffic_talkers_5m TO agg_traffic_talkers_5m AS
SELECT
    toStartOfFiveMinutes(ts)                                      AS bucket_5m,
    devid, vd, srcip, user, app, appcat, apprisk, dstcountry, action,
    sumState(eff_sentbyte)                                        AS sent_bytes,
    sumState(eff_rcvdbyte)                                        AS rcvd_bytes,
    sumState(toUInt64(logid NOT IN ('0000000015', '0000000020'))) AS closed_cnt,
    uniqState(dstip)                                              AS uniq_dst_ips,
    uniqState(dstport)                                            AS uniq_dst_ports
FROM fgt_logs_raw
WHERE type = 'traffic'
GROUP BY bucket_5m, devid, vd, srcip, user, app, appcat, apprisk, dstcountry, action;
```

#### C. Top Destinations (`dstip` / `dhost`) & Host Fan-In (`agg_traffic_destinations_5m`)

```sql
CREATE TABLE agg_traffic_destinations_5m
(
    bucket_5m      DateTime('UTC') CODEC(DoubleDelta, ZSTD(1)),
    devid          LowCardinality(String),
    vd             LowCardinality(String),
    dstip          IPv4,
    dhost          String CODEC(ZSTD(3)),
    dstcountry     LowCardinality(String),
    service        LowCardinality(String),
    dstport        UInt16,
    proto          UInt8,
    action         LowCardinality(String),

    sent_bytes     AggregateFunction(sum, UInt64),
    rcvd_bytes     AggregateFunction(sum, UInt64),
    closed_cnt     AggregateFunction(sum, UInt64),
    uniq_src_ips   AggregateFunction(uniq, IPv4),

    INDEX idx_dhost dhost TYPE tokenbf_v1(32768, 3, 0) GRANULARITY 4
)
ENGINE = AggregatingMergeTree()
PARTITION BY toYYYYMM(bucket_5m)
ORDER BY (devid, vd, bucket_5m, action, dstcountry, service, dstip, dhost, dstport, proto)
TTL bucket_5m + INTERVAL 90 DAY DELETE
SETTINGS ttl_only_drop_parts = 1;

CREATE MATERIALIZED VIEW mv_traffic_destinations_5m TO agg_traffic_destinations_5m AS
SELECT
    toStartOfFiveMinutes(ts)                                      AS bucket_5m,
    devid, vd, dstip, dhost, dstcountry, service, dstport, proto, action,
    sumState(eff_sentbyte)                                        AS sent_bytes,
    sumState(eff_rcvdbyte)                                        AS rcvd_bytes,
    sumState(toUInt64(logid NOT IN ('0000000015', '0000000020'))) AS closed_cnt,
    uniqState(srcip)                                              AS uniq_src_ips
FROM fgt_logs_raw
WHERE type = 'traffic'
GROUP BY bucket_5m, devid, vd, dstip, dhost, dstcountry, service, dstport, proto, action;
```

#### D. Top Services, Applications & Ports (`agg_traffic_services_5m`)

```sql
CREATE TABLE agg_traffic_services_5m
(
    bucket_5m      DateTime('UTC') CODEC(DoubleDelta, ZSTD(1)),
    devid          LowCardinality(String),
    vd             LowCardinality(String),
    service        LowCardinality(String),
    app            LowCardinality(String),
    appcat         LowCardinality(String),
    apprisk        LowCardinality(String),
    dstport        UInt16,
    proto          UInt8,
    action         LowCardinality(String),

    sent_bytes     UInt64,
    rcvd_bytes     UInt64,
    closed_cnt     UInt64
)
ENGINE = SummingMergeTree((sent_bytes, rcvd_bytes, closed_cnt))
PARTITION BY toYYYYMM(bucket_5m)
ORDER BY (devid, vd, bucket_5m, action, service, apprisk, appcat, app, dstport, proto)
TTL bucket_5m + INTERVAL 180 DAY DELETE
SETTINGS ttl_only_drop_parts = 1;

CREATE MATERIALIZED VIEW mv_traffic_services_5m TO agg_traffic_services_5m AS
SELECT
    toStartOfFiveMinutes(ts)                           AS bucket_5m,
    devid, vd, service, app, appcat, apprisk, dstport, proto, action,
    sum(eff_sentbyte)                                  AS sent_bytes,
    sum(eff_rcvdbyte)                                  AS rcvd_bytes,
    countIf(logid NOT IN ('0000000015', '0000000020')) AS closed_cnt
FROM fgt_logs_raw
WHERE type = 'traffic'
GROUP BY bucket_5m, devid, vd, service, app, appcat, apprisk, dstport, proto, action;
```

#### E. Sankey Flow Rollup (`agg_traffic_sankey_5m`)

Tabel ber-kardinalitas rendah khusus untuk merender diagram **Sankey Flow** di ECharts (`srcintf` $\rightarrow$ `appcat` $\rightarrow$ `dstintf`/`vwlname` $\rightarrow$ `action`) secara *sub-second* hingga 90 hari tanpa menyentuh tabel raw.

```sql
CREATE TABLE agg_traffic_sankey_5m
(
    bucket_5m      DateTime('UTC') CODEC(DoubleDelta, ZSTD(1)),
    devid          LowCardinality(String),
    vd             LowCardinality(String),
    srcintf        LowCardinality(String),
    appcat         LowCardinality(String),
    dstintf        LowCardinality(String),
    vwlname        LowCardinality(String),
    action         LowCardinality(String),

    total_bytes    UInt64,
    closed_cnt     UInt64
)
ENGINE = SummingMergeTree((total_bytes, closed_cnt))
PARTITION BY toYYYYMM(bucket_5m)
ORDER BY (devid, vd, bucket_5m, srcintf, appcat, dstintf, vwlname, action)
TTL bucket_5m + INTERVAL 90 DAY DELETE
SETTINGS ttl_only_drop_parts = 1;

CREATE MATERIALIZED VIEW mv_traffic_sankey_5m TO agg_traffic_sankey_5m AS
SELECT
    toStartOfFiveMinutes(ts)                           AS bucket_5m,
    devid, vd, srcintf, appcat, dstintf, vwlname, action,
    sum(eff_sentbyte + eff_rcvdbyte)                   AS total_bytes,
    countIf(logid NOT IN ('0000000015', '0000000020')) AS closed_cnt
FROM fgt_logs_raw
WHERE type = 'traffic'
GROUP BY bucket_5m, devid, vd, srcintf, appcat, dstintf, vwlname, action;
```

#### F. Policy Effectiveness & Rule Hygiene (`agg_traffic_policy_1h`)

```sql
CREATE TABLE agg_traffic_policy_1h
(
    bucket_1h     DateTime('UTC') CODEC(DoubleDelta, ZSTD(1)),
    devid         LowCardinality(String),
    vd            LowCardinality(String),
    policyid      UInt32,
    poluuid       UUID,
    policyname    LowCardinality(String),
    srcintf       LowCardinality(String),
    dstintf       LowCardinality(String),
    action        LowCardinality(String),

    hit_count     UInt64,
    total_bytes   UInt64
)
ENGINE = SummingMergeTree((hit_count, total_bytes))
PARTITION BY toYYYYMM(bucket_1h)
ORDER BY (devid, vd, policyid, poluuid, bucket_1h, action, srcintf, dstintf, policyname)
TTL bucket_1h + INTERVAL 365 DAY DELETE
SETTINGS ttl_only_drop_parts = 1;

CREATE MATERIALIZED VIEW mv_traffic_policy_1h TO agg_traffic_policy_1h AS
SELECT
    toStartOfHour(ts)                                  AS bucket_1h,
    devid, vd, policyid, poluuid, policyname, srcintf, dstintf, action,
    countIf(logid NOT IN ('0000000015', '0000000020')) AS hit_count,
    sum(eff_sentbyte + eff_rcvdbyte)                   AS total_bytes
FROM fgt_logs_raw
WHERE type = 'traffic'
GROUP BY bucket_1h, devid, vd, policyid, poluuid, policyname, srcintf, dstintf, action;
```

#### G. Forensik Pelacakan IP $\leftrightarrow$ MAC $\leftrightarrow$ User (`agg_ip_mac_user_history`)

```sql
CREATE TABLE agg_ip_mac_user_history
(
    day_bucket    Date,
    devid         LowCardinality(String),
    vd            LowCardinality(String),
    srcintf       LowCardinality(String),
    srcip         IPv4,
    mastersrcmac  FixedString(17) CODEC(ZSTD(1)),
    srcmac        FixedString(17) CODEC(ZSTD(1)),
    user          LowCardinality(String),
    unauthuser    LowCardinality(String),
    srcname       LowCardinality(String),
    osname        LowCardinality(String),
    devtype       LowCardinality(String),
    hw_vendor     LowCardinality(String),

    first_seen    AggregateFunction(min, DateTime('UTC')),
    last_seen     AggregateFunction(max, DateTime('UTC')),
    closed_cnt    AggregateFunction(sum, UInt64),
    total_bytes   AggregateFunction(sum, UInt64),

    INDEX idx_mastersrcmac mastersrcmac TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_srcmac       srcmac       TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_user         user         TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_srcname      srcname      TYPE bloom_filter(0.01) GRANULARITY 4
)
ENGINE = AggregatingMergeTree()
PARTITION BY toYYYYMM(day_bucket)
ORDER BY (srcip, day_bucket, devid, vd, mastersrcmac, srcmac, user, unauthuser, srcname)
TTL day_bucket + INTERVAL 365 DAY DELETE
SETTINGS ttl_only_drop_parts = 1;

CREATE MATERIALIZED VIEW mv_ip_mac_user_history TO agg_ip_mac_user_history AS
SELECT
    toDate(ts)                                                    AS day_bucket,
    devid, vd, srcintf, srcip,
    mastersrcmac, srcmac, user, unauthuser,
    srcname, osname, devtype, hw_vendor,
    minState(toDateTime(ts))                                      AS first_seen,
    maxState(toDateTime(ts))                                      AS last_seen,
    sumState(toUInt64(logid NOT IN ('0000000015', '0000000020'))) AS closed_cnt,
    sumState(eff_sentbyte + eff_rcvdbyte)                         AS total_bytes
FROM fgt_logs_raw
-- Semua traffic ber-srcip valid masuk history endpoint, termasuk tanpa
-- srcmac/mastersrcmac/user (device-identification mati / NAT tanpa auth).
WHERE type = 'traffic'
  AND srcip != toIPv4('0.0.0.0')
GROUP BY
    day_bucket, devid, vd, srcintf, srcip,
    mastersrcmac, srcmac, user, unauthuser,
    srcname, osname, devtype, hw_vendor;
```

### 5.3 Tabel Audit Trail Perubahan Config (`fgt_config_audit`)

Parser `cfgattr` di Golang harus *quote-aware* dan *bracket-depth-aware* (menangani nilai ber-bracket seperti `[::/0]` atau kutip ter-escape). Jika parsing gagal, set `cfgattr_parse_ok = 0`, biarkan array `changes.*` kosong, tampilkan `cfgattr_raw` di UI, dan naikkan metrik Prometheus `fgt_cfgattr_parse_errors_total`.

```sql
CREATE TABLE fgt_config_audit
(
    ts               DateTime64(3, 'UTC') CODEC(DoubleDelta, ZSTD(1)),
    ingest_ts        DateTime64(3, 'UTC') CODEC(DoubleDelta, ZSTD(1)),
    src_addr         IPv4,
    devid            LowCardinality(String),
    devname          LowCardinality(String),
    vd               LowCardinality(String),
    logid            LowCardinality(String),

    admin_user       LowCardinality(String),
    ui_raw           LowCardinality(String),
    ui_channel       LowCardinality(String),
    admin_ip         IPv4,
    is_system_event  UInt8,

    action           LowCardinality(String),
    cfgpath          LowCardinality(String),
    cfgobj           String,
    cfgattr_raw      String CODEC(ZSTD(3)),
    cfgattr_parse_ok UInt8  DEFAULT 1, -- 0 jika fallback ke cfgattr_raw

    `changes.attr`    Array(LowCardinality(String)),
    `changes.old_val` Array(String),
    `changes.new_val` Array(String),

    cli_command      String CODEC(ZSTD(3)),
    msg              String CODEC(ZSTD(3)),

    INDEX idx_cfgobj  cfgobj         TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_adminip admin_ip       TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_attr    `changes.attr` TYPE bloom_filter(0.01) GRANULARITY 4
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (devid, vd, is_system_event, cfgpath, ts)
TTL toDateTime(ts) + INTERVAL 3 YEAR DELETE
SETTINGS index_granularity = 4096, ttl_only_drop_parts = 1;
```

### 5.4 Tabel Modul Tambahan (Security, Health/CPS, VPN, SD-WAN)

```sql
-- A. Security & Threat Operations
CREATE TABLE fgt_utm_events
(
    ts           DateTime64(3, 'UTC') CODEC(DoubleDelta, ZSTD(1)),
    devid        LowCardinality(String),
    vd           LowCardinality(String),
    subtype      LowCardinality(String),
    severity     LowCardinality(String),
    action       LowCardinality(String),
    srcip        IPv4,
    dstip        IPv4,
    dstport      UInt16,
    user         LowCardinality(String),
    srccountry   LowCardinality(String),
    dstcountry   LowCardinality(String),
    policyid     UInt32,
    attack_name  LowCardinality(String),
    cve          LowCardinality(String),
    category     LowCardinality(String),
    dhost        String CODEC(ZSTD(3)),
    url          String CODEC(ZSTD(3)),
    filename     String CODEC(ZSTD(3)),
    direction    LowCardinality(String),
    sessionid    UInt64,
    msg          String CODEC(ZSTD(3)),
    INDEX idx_srcip srcip TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_dhost dhost TYPE tokenbf_v1(32768, 3, 0) GRANULARITY 4,
    INDEX idx_cve   cve   TYPE set(1000) GRANULARITY 4
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (devid, subtype, severity, toStartOfHour(ts), attack_name, ts)
TTL toDateTime(ts) + INTERVAL 180 DAY DELETE
SETTINGS ttl_only_drop_parts = 1;

-- B. Device Health & Valid CPS Telemetry (logid 0100040704)
CREATE TABLE fgt_device_health
(
    ts             DateTime('UTC') CODEC(DoubleDelta, ZSTD(1)),
    devid          LowCardinality(String),
    devname        LowCardinality(String),
    vd             LowCardinality(String),
    cpu_pct        UInt8   CODEC(Delta, ZSTD(1)),
    mem_pct        UInt8   CODEC(Delta, ZSTD(1)),
    disk_pct       UInt8   CODEC(Delta, ZSTD(1)),
    total_sessions UInt32  CODEC(T64, ZSTD(1)),
    setup_rate_cps UInt32  CODEC(T64, ZSTD(1)),
    conserve_mode  UInt8
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (devid, ts)
TTL ts + INTERVAL 180 DAY DELETE
SETTINGS ttl_only_drop_parts = 1;

-- C. VPN & Authentication
CREATE TABLE fgt_vpn_auth_events
(
    ts          DateTime64(3, 'UTC') CODEC(DoubleDelta, ZSTD(1)),
    devid       LowCardinality(String),
    vd          LowCardinality(String),
    subtype     LowCardinality(String),
    action      LowCardinality(String),
    tunneltype  LowCardinality(String),
    tunnelname  LowCardinality(String),
    user        LowCardinality(String),
    user_group  LowCardinality(String),
    remip       IPv4,
    remcountry  LowCardinality(String),
    tunnelip    IPv4,
    duration    UInt32,
    sentbyte    UInt64,
    rcvdbyte    UInt64,
    reason      LowCardinality(String),
    msg         String CODEC(ZSTD(3)),
    INDEX idx_remip remip TYPE bloom_filter(0.01) GRANULARITY 4,
    INDEX idx_user  user  TYPE bloom_filter(0.01) GRANULARITY 4
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (devid, subtype, action, toStartOfHour(ts), tunnelname, ts)
TTL toDateTime(ts) + INTERVAL 365 DAY DELETE
SETTINGS ttl_only_drop_parts = 1;

-- D. SD-WAN & ISP SLA
CREATE TABLE fgt_sdwan_sla
(
    ts            DateTime('UTC') CODEC(DoubleDelta, ZSTD(1)),
    devid         LowCardinality(String),
    vd            LowCardinality(String),
    healthcheck   LowCardinality(String),
    interface     LowCardinality(String),
    eventtype     LowCardinality(String),
    status        LowCardinality(String),
    latency_ms    Float32 CODEC(Gorilla, ZSTD(1)),
    jitter_ms     Float32 CODEC(Gorilla, ZSTD(1)),
    packetloss_pc Float32 CODEC(Gorilla, ZSTD(1)),
    msg           String  CODEC(ZSTD(3))
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (devid, vd, healthcheck, interface, ts)
TTL ts + INTERVAL 180 DAY DELETE
SETTINGS ttl_only_drop_parts = 1;
```

### 5.5 Tabel Dimensi Passive (Dengan In-Memory Caching di Go)

Worker Go menyimpan *in-memory cache* untuk `(devid, vd)` dan hanya melakukan *insert* ke `dim_devices` ketika perangkat/VDOM baru terdeteksi, `devname`/`src_addr` berubah, atau setiap interval *heartbeat* (misal **10 menit**) — tidak pernah per baris log.

```sql
CREATE TABLE dim_devices
(
    devid         LowCardinality(String),
    vd            LowCardinality(String),
    devname       LowCardinality(String),
    src_addr      IPv4,
    first_seen    DateTime('UTC'),
    last_seen     DateTime('UTC'),
    version       UInt64
)
ENGINE = ReplacingMergeTree(version)
ORDER BY (devid, vd);

CREATE TABLE dim_firewall_policies
(
    devid         LowCardinality(String),
    vd            LowCardinality(String),
    policyid      UInt32,
    poluuid       UUID,
    policyname    LowCardinality(String),
    srcintf       LowCardinality(String),
    dstintf       LowCardinality(String),
    status        LowCardinality(String),
    is_deleted    UInt8,
    updated_by    LowCardinality(String),
    updated_at    DateTime('UTC'),
    version       UInt64
)
ENGINE = ReplacingMergeTree(version)
ORDER BY (devid, vd, policyid);
```

## 6. Capacity Planning & Estimasi Storage

Sebelum menetapkan ukuran disk dan TTL produksi, lakukan pengukuran EPS riil dari 4 FortiGate selama **1–2 minggu**. Gunakan rumus berikut untuk menghitung kebutuhan storage:

$$
\text{Storage} = \frac{\text{EPS rata-rata} \times 86.400 \times \text{Bytes/Baris}}{\text{Rasio Kompresi}} \times \text{Hari Retensi}
$$

**Ilustrasi Perhitungan (2.000 EPS):**

* Volume harian: $2.000 \times 86.400 = 172,8\text{ juta baris/hari}$.
* Ukuran mentah ($\pm 800\text{ B/baris}$): $\approx 138\text{ GB/hari}$ tak terkompresi.
* Terkompresi di ClickHouse: $\approx \mathbf{10\text{--}15\text{ GB/hari}}$ (tanpa `raw_log`) atau $\approx \mathbf{15\text{--}22\text{ GB/hari}}$ (dengan `raw_log`).
* Retensi 30 hari: **300–650 GB** untuk `fgt_logs_raw`.
* Tambahkan **15–25%** untuk seluruh Materialized Views & indeks, serta **headroom 40–50%** untuk *background merge* ClickHouse (target pemakaian disk maksimal 70%).
* *Tips Optimasi:* Setelah validasi parser selesai, menghapus kolom `raw_log` dapat menghemat **40–55%** kapasitas disk tanpa kehilangan data field (karena seluruh key-value sudah tersimpan di kolom native + `extra` Map).

## 7. Deployment Docker Compose, Hardening & ClickHouse Guardrails

### 7.1 Kernel Tuning Linux untuk UDP (`5142/UDP`)

Tambahkan ke `/etc/sysctl.d/99-syslog-udp.conf` lalu jalankan `sudo sysctl --system`:

```ini
# Kernel Linux menggandakan nilai SO_RCVBUF yang diminta aplikasi dan membatasinya pada rmem_max.
# SetReadBuffer(32 MiB) di Go membutuhkan rmem_max >= 64 MiB.
net.core.rmem_max = 67108864
net.core.netdev_max_backlog = 65536
```

*Catatan:* `net.core.rmem_default` tidak perlu disetel karena Go memanggil `SetReadBuffer()` secara eksplisit. Pantau potensi *packet drop* secara berkala melalui kolom ke-2 `/proc/net/softnet_stat` dan `nstat -az UdpRcvbufErrors`.

### 7.2 Isolasi User & Query Guardrails (`deploy/clickhouse/users.d/roles.xml`)

Memisahkan akun `fgt_ingestor` dan `fgt_reader` agar query dashboard yang berat tidak pernah mematikan proses *ingestion*.

```xml
<clickhouse>
    <profiles>
        <api_reader>
            <readonly>1</readonly>
            <max_execution_time>30</max_execution_time>
            <max_memory_usage>2147483648</max_memory_usage>
            <max_rows_to_read>50000000</max_rows_to_read>
            <max_bytes_to_read>10737418240</max_bytes_to_read>
            <max_concurrent_queries_for_user>10</max_concurrent_queries_for_user>
            <max_threads>4</max_threads>
        </api_reader>
    </profiles>

    <users>
        <fgt_ingestor>
            <password_sha256_hex>REPLACE_WITH_INGESTOR_SHA256</password_sha256_hex>
            <networks><ip>::/0</ip></networks>
            <allow_databases><database>fortigate_syslog</database></allow_databases>
        </fgt_ingestor>

        <fgt_reader>
            <password_sha256_hex>REPLACE_WITH_READER_SHA256</password_sha256_hex>
            <profile>api_reader</profile>
            <networks><ip>::/0</ip></networks>
            <allow_databases><database>fortigate_syslog</database></allow_databases>
        </fgt_reader>
    </users>
</clickhouse>
```

### 7.3 Tuning Internal ClickHouse (`deploy/clickhouse/config.d/tuning.xml`)

```xml
<clickhouse>
    <max_server_memory_usage_to_ram_ratio>0.75</max_server_memory_usage_to_ram_ratio>
    <query_log>
        <ttl>event_date + INTERVAL 7 DAY DELETE</ttl>
    </query_log>
    <trace_log remove="1"/>
    <asynchronous_metric_log remove="1"/>
</clickhouse>
```

### 7.4 `docker-compose.yml` (Hardened, Pinned & Tanpa Auth)

Gunakan image **ClickHouse LTS aktif berbasis Debian/Ubuntu** dengan tag patch yang di-pin secara eksak (ganti `26.8.x.y` dengan versi patch LTS terkini saat deployment).

```yaml
x-logging: &default-logging
  driver: json-file
  options:
    max-size: "50m"
    max-file: "5"

services:
  clickhouse:
    image: clickhouse/clickhouse-server:26.8.x.y # Pin exact Debian/Ubuntu LTS patch tag
    container_name: fgt_clickhouse
    restart: unless-stopped
    logging: *default-logging
    mem_limit: 8g
    cpus: 4.0
    environment:
      CLICKHOUSE_DB: fortigate_syslog
      CLICKHOUSE_USER: fgt_admin
      CLICKHOUSE_PASSWORD: ${CH_ADMIN_PASSWORD}
      CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT: 1
    ports:
      - "127.0.0.1:8123:8123"
      - "127.0.0.1:9000:9000"
    volumes:
      - ch_data:/var/lib/clickhouse
      - ch_logs:/var/log/clickhouse-server
      - ./deploy/clickhouse/config.d:/etc/clickhouse-server/config.d:ro
      - ./deploy/clickhouse/users.d:/etc/clickhouse-server/users.d:ro
      - ./deploy/clickhouse/initdb:/docker-entrypoint-initdb.d:ro
    ulimits:
      nofile:
        soft: 262144
        hard: 262144
    healthcheck:
      test: ["CMD", "clickhouse-client", "--query", "SELECT 1"]
      interval: 10s
      timeout: 5s
      retries: 5
    networks:
      - fgt_net

  postgres:
    image: postgres:16.6-bookworm # Pin exact patch tag
    container_name: fgt_postgres
    restart: unless-stopped
    logging: *default-logging
    mem_limit: 1g
    cpus: 1.0
    environment:
      POSTGRES_DB: fgt_dashboard
      POSTGRES_USER: fgt_app
      POSTGRES_PASSWORD: ${PG_PASSWORD}
    volumes:
      - pg_data:/var/lib/postgresql/data
      - ./deploy/postgres/initdb:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U fgt_app -d fgt_dashboard"]
      interval: 10s
      timeout: 5s
      retries: 5
    networks:
      - fgt_net

  fgt-ingestor:
    build:
      context: .
      dockerfile: deploy/Dockerfile.ingestor # Multi-stage -> distroless/static:nonroot
    container_name: fgt_ingestor
    restart: unless-stopped
    logging: *default-logging
    network_mode: host # Wajib di Linux produksi agar UDP 5142 bebas overhead docker-proxy
    user: "65532:65532"
    read_only: true
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    mem_limit: 2g
    cpus: 2.0
    depends_on:
      clickhouse:
        condition: service_healthy
    environment:
      GOMEMLIMIT: "1650MiB" # ~82% dari mem_limit
      SYSLOG_UDP_ADDR: "0.0.0.0:5142"
      ALLOWED_SOURCE_IPS: "10.10.0.1,10.10.0.2,10.10.0.3,10.10.0.4"
      UDP_READ_BUFFER_MB: "32"
      UDP_READBATCH_SIZE: "128" # Single socket recvmmsg batch size
      PARSER_WORKERS: "8"
      BATCH_MAX_ROWS: "15000"
      BATCH_FLUSH_INTERVAL: "1s"
      DEVICE_CACHE_TTL: "10m"
      CH_DSN: "clickhouse://fgt_ingestor:${CH_INGESTOR_PASSWORD}@127.0.0.1:9000/fortigate_syslog?compress=lz4"
      METRICS_ADDR: "127.0.0.1:9100"
      PPROF_ADDR: "127.0.0.1:6060"

  fgt-api:
    build:
      context: .
      dockerfile: deploy/Dockerfile.api # Multi-stage -> distroless/static:nonroot
    container_name: fgt_api
    restart: unless-stopped
    logging: *default-logging
    user: "65532:65532"
    read_only: true
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    mem_limit: 1g
    cpus: 2.0
    depends_on:
      clickhouse:
        condition: service_healthy
      postgres:
        condition: service_healthy
    environment:
      API_LISTEN_ADDR: ":8080"
      GOMEMLIMIT: "820MiB"
      CH_DSN: "clickhouse://fgt_reader:${CH_READER_PASSWORD}@clickhouse:9000/fortigate_syslog?compress=lz4"
      PG_DSN: "postgres://fgt_app:${PG_PASSWORD}@postgres:5432/fgt_dashboard?sslmode=disable"
      GEOIP_DB_PATH: "/data/geoip/GeoLite2-City.mmdb"
    volumes:
      - geoip_data:/data/geoip:ro
    networks:
      - fgt_net

  fgt-web:
    build:
      context: ./web
      dockerfile: Dockerfile # Multi-stage Vite build -> Nginx static SPA
    container_name: fgt_web
    restart: unless-stopped
    logging: *default-logging
    mem_limit: 512m
    cpus: 1.0
    depends_on:
      - fgt-api
    ports:
      - "80:80"
      - "443:443"
    networks:
      - fgt_net

volumes:
  ch_data:
  ch_logs:
  pg_data:
  geoip_data:

networks:
  fgt_net:
    driver: bridge
```

## 8. Arsitektur Frontend, Visualisasi & Halaman Khusus

### 8.1 Tech Stack Frontend (SPA)

| Layer | Teknologi | Catatan Implementasi |
| :--- | :--- | :--- |
| **Core** | **React 19, Vite, TypeScript (`strict: true`)** | SPA murni (bukan SSR), disajikan sebagai static bundle via Nginx (`try_files $uri /index.html`). |
| **Routing** | **React Router v8** | Client-side routing dengan *URL search params* sebagai *single source of truth* filter global. |
| **Data Fetching** | **TanStack Query v5** | `staleTime` 10–30 detik (sesuai interval refresh widget), *request cancellation* otomatis saat filter berubah, dan *keepPreviousData* untuk transisi mulus. |
| **Visualisasi** | **Apache ECharts 5.5 via `echarts-for-react`** | Wajib **import per-modul (`echarts/core`)** — hanya registrasi `LineChart`, `BarChart`, `SankeyChart`, `GridComponent`, `TooltipComponent`, `LegendComponent`, dan `CanvasRenderer` agar ukuran bundle kecil. |
| **UI & Styling** | **Tailwind CSS v4 + shadcn/ui (Radix)** | Konfigurasi komponen dikelola di `components.json`. |
| **Icons** | **`lucide-react`** | Tree-shakable icon set konsisten dengan shadcn/ui. |
| **Autentikasi** | **Tidak ada** | Aplikasi diasumsikan berjalan di jaringan internal/tepercaya; tanpa login, session, maupun JWT. |

### 8.2 Global Filter Tersimpan di URL (Shareable State)

Seluruh filter global disinkronkan secara dua arah ke **URL Query Parameters** melalui custom hook `useGlobalFilters()` berbasis React Router:

* **Parameter Standar:** `?devid=FG200F...&vd=root&range=24h` (atau `&from=...&to=...`), `&action=accept,deny`, `&srcip=...`, `&q=...`.
* **Keuntungan:** Engineer dapat langsung menyalin URL browser dan membagikannya ke tim lain (via Slack/Teams/tiket insiden) untuk membuka tampilan grafik, rentang waktu, dan hasil investigasi yang **100% identik**.
* **Integrasi TanStack Query:** Objek filter yang diparsing dari URL langsung menjadi bagian dari `queryKey` (misal `['traffic-timeline', filters]`), sehingga perubahan URL otomatis memicu fetch ulang atau mengambil cache.

### 8.3 Daftar Visualisasi & Struktur Halaman

1. **Overview & Traffic Dashboard (`/`):**
   * **KPI Cards:** Total Traffic Volume (Sent/Rcvd), Closed Sessions, Deny/Block Rate, Active FortiGates, dan CPS terkini (dari `fgt_device_health.setup_rate_cps`).
   * **Timeline Hit & Bandwidth (ECharts Line/Area):** Dual-axis atau stacked area dari `agg_traffic_bandwidth_1m` (mendukung breakdown per interface atau per SD-WAN `vwlname`).
   * **Top N Panels (ECharts Horizontal Bar):** Top Talkers (`srcip`/`user`), Top Destinations (`dstip`/`dhost`), Top Apps (`app`/`apprisk`), dan Top Services (`service`/`dstport`). Klik pada bar langsung menambahkan filter ke URL.
   * **Sankey Flow (ECharts Sankey):** Visualisasi alur trafik `srcintf` $\rightarrow$ `appcat` $\rightarrow$ `dstintf`/`vwlname` $\rightarrow$ `action` yang bersumber dari `agg_traffic_sankey_5m`.
2. **Expandable Log Explorer (`/logs`):**
   * Tabel log ber-paginasi (cursor/keyset pagination berdasarkan `ts`) yang membaca `fgt_logs_raw`.
   * Setiap baris **dapat di-expand** untuk menampilkan detail lengkap seluruh kolom native, diff/badge status, serta seluruh isi dinamis kolom `extra` (`Map`) dalam format key-value terstruktur yang mudah disalin.
3. **Halaman Khusus MAC Lookup (`/mac-lookup`):**
   * Dirancang khusus untuk **tracing history MAC address berdasarkan IP tertentu** (serta pencarian balik berdasarkan MAC, `srcname`, atau `user`) hingga **1 tahun ke belakang** dari `agg_ip_mac_user_history`.
   * Input pencarian utama: IP Address (misal `10.10.20.45`) + rentang tanggal (tersimpan di URL, misal `/mac-lookup?ip=10.10.20.45&days=30`).
   * Output: Tabel kronologis & timeline perpindahan perangkat yang menampilkan `effective_mac` (`mastersrcmac` / `srcmac`), `hw_vendor`, `osname`, `devtype`, `srcname`, `user`/`unauthuser`, `devid`/`srcintf`, serta rentang aktif (`first_seen` – `last_seen`) dan total sesi/byte.
4. **Config Audit Trail (`/audit`):**
   * Daftar perubahan konfigurasi dari `fgt_config_audit` dengan toggle *Hide System Events* (`is_system_event = 0`), tampilan diff *Before vs After* dari `changes.*`, serta fallback `cfgattr_raw` jika `cfgattr_parse_ok = 0`.
5. **Security / UTM (`/security`), VPN & SD-WAN (`/vpn`, `/sdwan`), dan Device Health (`/health`).**

## 9. Strategi Test-Driven Development (TDD)

Pengembangan backend maupun frontend mengikuti siklus **Red $\rightarrow$ Green $\rightarrow$ Refactor** dengan pemisahan piramida pengujian yang jelas:

### 9.1 Backend Golang (`fgt-ingestor` & `fgt-api`)

* **Unit Tests (Table-Driven — `testing` + `testify`):**
  * **KV Parser FortiOS:** Uji berbagai payload asli FortiOS (`traffic`, `utm`, `event`, kutip ter-escape, nilai kosong, dan field tak dikenal yang masuk ke `extra` Map).
  * **Delta Normalization:** Uji kasus `0000000015` (start), `0000000020` (interim dengan `sentdelta=0` vs `sentdelta > 0`), dan `0000000013` (close) untuk menjamin 0% double-count.
  * **MAC & Timestamp Normalization:** Uji konversi `eventtime` (19 digit ns vs 10 digit s), fallback `date+time+tz`, serta normalisasi MAC ke lowercase `FixedString(17)`.
  * **Parser `cfgattr`:** Uji *edge-case* bracket bersarang (`[::/0]`), kutip ter-escape, dan verifikasi fallback `cfgattr_parse_ok = 0` + inkremen metrik error.
  * **UDP Allowlist & Device Cache:** Uji drop paket dari IP di luar 4 FortiGate dan verifikasi `dim_devices` tidak melakukan flush berulang sebelum TTL cache.
* **Integration Tests (`testcontainers-go`):**
  * Jalankan container ClickHouse sementara di CI/lokal untuk mengeksekusi seluruh DDL (`01_schema.sql`), memasukkan batch data uji ke `fgt_logs_raw`, lalu memverifikasi bahwa seluruh Materialized Views (`agg_traffic_bandwidth_1m`, `agg_traffic_sankey_5m`, `agg_ip_mac_user_history`, dll.) menghasilkan angka agregasi yang tepat.
  * Uji endpoint REST API `fgt-api` (termasuk filter URL, paginasi `/logs`, `/sankey`, dan `/mac-lookup`) menggunakan `httptest`.

### 9.2 Frontend React (`web/`)

* **Unit & Component Tests (`Vitest` + `React Testing Library` + `MSW`):**
  * **URL Global Filter Hook (`useGlobalFilters`):** Uji sinkronisasi dua arah antara state UI dan `URLSearchParams`, validasi default value, serta *shareable URL parsing*.
  * **ECharts Option Builders:** Uji pure function pembuat konfigurasi ECharts (Timeline, Top N, Sankey nodes/links tanpa *cycle*) secara terpisah dari rendering DOM canvas.
  * **Expandable Log Table & MAC Lookup Page:** Gunakan **MSW (Mock Service Worker)** untuk memalsukan respons API Golang, lalu uji interaksi klik expand baris log, pencarian IP di `/mac-lookup`, *loading/empty/error states*, serta perilaku caching TanStack Query.
* **End-to-End (E2E) Tests (`Playwright`):**
  * Uji alur kritis: membuka dashboard dengan URL berfilter, klik Top N untuk memfilter ulang, membuka detail baris log yang di-expand, dan melakukan tracing IP pada halaman `/mac-lookup`.

## 10. Checklist Produksi Golang & ClickHouse

1. **Single UDP Socket + `ReadBatch` (`recvmmsg`):** Hindari `SO_REUSEPORT` untuk 4 pengirim karena keterbatasan 4 flow memicu ketimpangan distribusi hash. Gunakan 1 soket UDP dengan `ipv4.PacketConn.ReadBatch()` lalu *fan-out* ke worker pool.
2. **Go Runtime & Low-Alloc:** Tetapkan `GOMEMLIMIT` di 80–85% `mem_limit`, aktifkan `pprof` di `127.0.0.1:6060`, gunakan `sync.Pool` untuk buffer datagram, dan hindari Regex di *hot path*.
3. **Batch Insert Wajib:** Flush 10.000–50.000 baris atau tiap 1–2 detik per tabel via `clickhouse-go/v2` agar tidak memicu `Too many parts`.
4. **Query Rollup Tanpa `FINAL`:** Selalu gunakan `sum(...)` untuk `SummingMergeTree` dan `sumMerge(...)`/`uniqMerge(...)`/`minMerge(...)` untuk `AggregatingMergeTree`.