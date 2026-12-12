-- Skema Application State (metadata bisnis + RBAC). Bukan log syslog.
-- DDL tidak idempotent-by-design untuk initdb sekali jalan; reset = wipe volume.

CREATE TABLE users (
    id            BIGSERIAL PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('admin', 'network_engineer', 'executive')),
    display_name  TEXT,
    is_active     BOOLEAN NOT NULL DEFAULT true,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sites (
    id         BIGSERIAL PRIMARY KEY,
    code       TEXT NOT NULL UNIQUE,
    name       TEXT NOT NULL,
    timezone   TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    is_active  BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ha_groups (
    id         BIGSERIAL PRIMARY KEY,
    site_id    BIGINT NOT NULL REFERENCES sites(id),
    name       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (site_id, name)
);

-- Mapping devid/VDOM FortiGate ke site + label ramah eksekutif.
CREATE TABLE device_metadata (
    devid            TEXT NOT NULL,
    vd               TEXT NOT NULL,
    site_id          BIGINT NOT NULL REFERENCES sites(id),
    ha_group_id      BIGINT REFERENCES ha_groups(id),
    executive_label  TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (devid, vd)
);

-- Kapasitas bandwidth per interface / SD-WAN member untuk utilisasi %.
-- is_wan memisahkan agregasi WAN eksekutif dari interface LAN.
CREATE TABLE interface_capacities (
    devid          TEXT NOT NULL,
    vd             TEXT NOT NULL,
    interface_name TEXT NOT NULL,
    vwlname        TEXT,
    capacity_mbps  NUMERIC(12, 3) NOT NULL CHECK (capacity_mbps > 0),
    display_label  TEXT,
    is_wan         BOOLEAN NOT NULL DEFAULT true,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (devid, vd, interface_name)
);

CREATE TABLE alert_rules (
    id         BIGSERIAL PRIMARY KEY,
    name       TEXT NOT NULL,
    module     TEXT NOT NULL,
    condition  JSONB NOT NULL DEFAULT '{}'::jsonb,
    severity   TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    created_by BIGINT REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_app_actions (
    id          BIGSERIAL PRIMARY KEY,
    user_id     BIGINT REFERENCES users(id),
    action      TEXT NOT NULL,
    target_type TEXT,
    target_id   TEXT,
    details     JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip          INET,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_app_actions_user ON audit_app_actions (user_id);
CREATE INDEX idx_audit_app_actions_created ON audit_app_actions (created_at DESC);
CREATE INDEX idx_device_metadata_site ON device_metadata (site_id);
CREATE INDEX idx_alert_rules_enabled ON alert_rules (is_enabled);
