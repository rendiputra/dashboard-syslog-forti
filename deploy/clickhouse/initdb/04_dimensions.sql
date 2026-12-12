USE fortigate_syslog;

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
