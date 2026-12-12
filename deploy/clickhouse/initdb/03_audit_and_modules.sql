USE fortigate_syslog;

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
