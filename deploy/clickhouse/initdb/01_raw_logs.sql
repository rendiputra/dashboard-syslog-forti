CREATE DATABASE IF NOT EXISTS fortigate_syslog;
USE fortigate_syslog;

-- Catatan: TIDAK ada GRANT SQL untuk fgt_ingestor/fgt_reader di sini.
-- Kedua user didefinisikan di XML (users.d/roles.xml); GRANT terhadap user XML
-- memicu ACCESS_STORAGE_READONLY. Hak akses diatur via allow_databases +
-- profile api_reader (readonly=1) di roles.xml.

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
