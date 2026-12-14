USE fortigate_syslog;

-- A. Traffic Volume & Bandwidth per Interface / SD-WAN ISP (`agg_traffic_bandwidth_1m`)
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

-- B. Top Talkers, Applications & Scan Detection (`agg_traffic_talkers_5m`)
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

-- C. Top Destinations (`dstip` / `dhost`) & Host Fan-In (`agg_traffic_destinations_5m`)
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

-- D. Top Services, Applications & Ports (`agg_traffic_services_5m`)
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

-- E. Sankey Flow Rollup (`agg_traffic_sankey_5m`)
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

-- F. Policy Effectiveness & Rule Hygiene (`agg_traffic_policy_1h`)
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

-- G. Forensik Pelacakan IP <-> MAC <-> User (`agg_ip_mac_user_history`)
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
-- Ruling Fase 1: blueprint tidak menyertakan srcintf/osname/devtype/hw_vendor di ORDER BY;
-- ClickHouse 26.8 menolak kolom dimensi di luar sorting key (BAD_ARGUMENTS).
-- Keempat kolom ditambahkan di akhir sorting key agar merge tidak membuang nilai dimensinya.
ORDER BY (srcip, day_bucket, devid, vd, srcintf, mastersrcmac, srcmac, user, unauthuser, srcname, osname, devtype, hw_vendor)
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
-- Filter lama "(srcmac OR mastersrcmac OR user OR unauthuser terisi)" membuat
-- IP seperti itu terlihat di Top Talkers/Scan tetapi hilang dari Lacak Endpoint.
WHERE type = 'traffic'
  AND srcip != toIPv4('0.0.0.0')
GROUP BY
    day_bucket, devid, vd, srcintf, srcip,
    mastersrcmac, srcmac, user, unauthuser,
    srcname, osname, devtype, hw_vendor;
