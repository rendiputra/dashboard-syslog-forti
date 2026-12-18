/**
 * Module DTOs — field names match the Phase 3 handler JSON tags exactly
 * (internal/api/handlers/*.go). Do not guess: verify against the backend structs/maps.
 */
import type { Role } from "./types";

export type { Role };

/* ---- Modul 1: Traffic ---- */

export interface BandwidthRow {
  bucket: string;
  devid: string;
  vd: string;
  vwlname?: string;
  sent_bytes: number;
  rcvd_bytes: number;
  closed_cnt: number;
  log_cnt: number;
}

export interface TalkerRow {
  devid: string;
  vd: string;
  srcip: string;
  user: string;
  app: string;
  appcat: string;
  apprisk: string;
  dstcountry: string;
  action: string;
  sent_bytes: number;
  rcvd_bytes: number;
  closed_cnt: number;
  uniq_dst_ips: number;
  uniq_dst_ports: number;
  scan_suspected: boolean;
}

export interface CityHit {
  ip: string;
  city?: string;
  country?: string;
  iso2?: string;
  lat: number;
  lon: number;
}

export interface DestinationRow {
  devid: string;
  vd: string;
  dstip: string;
  dhost: string;
  dstcountry: string;
  iso2: string | null;
  iso3: string | null;
  service: string;
  dstport: number;
  proto: number;
  action: string;
  sent_bytes: number;
  rcvd_bytes: number;
  closed_cnt: number;
  uniq_src_ips: number;
  city: CityHit | null;
}

export interface ServiceRow {
  devid: string;
  vd: string;
  service: string;
  app: string;
  appcat: string;
  apprisk: string;
  dstport: number;
  proto: number;
  action: string;
  sent_bytes: number;
  rcvd_bytes: number;
  closed_cnt: number;
}

export interface SankeyLink {
  source: string;
  target: string;
  value_bytes: number;
  closed_cnt: number;
}

export interface SankeyData {
  nodes: string[];
  links: SankeyLink[];
}

export interface PolicyRow {
  devid: string;
  vd: string;
  policyid: number;
  policyname: string;
  srcintf: string;
  dstintf: string;
  status: string;
  hit_count: number;
  total_bytes: number;
  zero_hit: boolean;
}

export interface EndpointTraceRow {
  devid: string;
  vd: string;
  srcintf: string;
  srcip: string;
  effective_mac: string;
  mastersrcmac: string;
  srcmac: string;
  user: string;
  unauthuser: string;
  srcname: string;
  osname: string;
  devtype: string;
  hw_vendor: string;
  first_seen: string;
  last_seen: string;
  closed_cnt: number;
  total_bytes: number;
}

export interface RawLogRow {
  ts: string;
  ingest_ts: string;
  devid: string;
  devname: string;
  vd: string;
  logid: string;
  type: string;
  subtype: string;
  level: string;
  action: string;
  sessionid: number;
  srcip: string;
  srcport: number;
  srcintf: string;
  dstip: string;
  dstport: number;
  dstintf: string;
  vwlname: string;
  policyid: number;
  policyname: string;
  service: string;
  app: string;
  apprisk: string;
  user: string;
  srcmac: string;
  mastersrcmac: string;
  dstmac: string;
  dhost: string;
  proto: number;
  sentbyte: number;
  rcvdbyte: number;
  eff_sentbyte: number;
  eff_rcvdbyte: number;
  duration: number;
  msg: string;
}

/* ---- Modul 2: Security ---- */

export interface UtmSummaryRow {
  subtype: string;
  severity: string;
  count: number;
}

export interface UtmTopDhostRow {
  dhost: string;
  category: string;
  severity: string;
  count: number;
}

export interface UtmCountryRow {
  country_name: string;
  iso2: string | null;
  iso3: string | null;
  handled: boolean;
  count: number;
}

export interface AttackMapRow {
  srcip: string;
  count: number;
  city: CityHit | null;
}

export interface UtmEventRow {
  ts: string;
  devid: string;
  vd: string;
  subtype: string;
  severity: string;
  action: string;
  srcip: string;
  dstip: string;
  dstport: number;
  user: string;
  srccountry: string;
  dstcountry: string;
  policyid: number;
  attack_name: string;
  cve: string;
  category: string;
  dhost: string;
  url: string;
  filename: string;
  direction: string;
  sessionid: number;
  msg: string;
}

/* ---- Modul 3: VPN ---- */

export interface VpnSummaryRow {
  subtype: string;
  action: string;
  count: number;
}

export interface VpnBruteForceRow {
  remip: string;
  user: string;
  remcountry: string;
  iso2: string | null;
  fails: number;
  city: CityHit | null;
}

export interface VpnEventRow {
  ts: string;
  devid: string;
  vd: string;
  subtype: string;
  action: string;
  tunneltype: string;
  tunnelname: string;
  user: string;
  user_group: string;
  remip: string;
  remcountry: string;
  tunnelip: string;
  duration: number;
  sentbyte: number;
  rcvdbyte: number;
  reason: string;
  msg: string;
}

/* ---- Modul 4: SD-WAN ---- */

export interface SdwanPoint {
  ts: string;
  devid: string;
  vd: string;
  healthcheck: string;
  interface: string;
  eventtype: string;
  status: string;
  latency_ms: number;
  jitter_ms: number;
  packetloss_pc: number;
}

/* ---- Modul 5: System ---- */

export interface HealthPoint {
  ts: string;
  devid: string;
  devname: string;
  vd: string;
  cpu_pct: number;
  mem_pct: number;
  disk_pct: number;
  total_sessions: number;
  setup_rate_cps: number;
  conserve_mode: number;
}

export interface ClockSkewRow {
  devid: string;
  p95_abs_skew_sec: number;
  max_abs_skew_sec: number;
  avg_signed_skew_sec: number;
  samples: number;
}

export interface ConfigChange {
  attr: string;
  old_val: string;
  new_val: string;
}

export interface ConfigAuditRow {
  ts: string;
  ingest_ts: string;
  devid: string;
  devname: string;
  vd: string;
  logid: string;
  admin_user: string;
  ui_raw: string;
  ui_channel: string;
  admin_ip: string;
  is_system_event: boolean;
  action: string;
  cfgpath: string;
  cfgobj: string;
  cfgattr_raw: string;
  cfgattr_parse_ok: boolean;
  changes: ConfigChange[];
  cli_command: string;
  msg: string;
}

/* ---- Admin / Audit ---- */

export interface AppUser {
  id: number;
  username: string;
  role: Role;
  display_name?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuditLogRow {
  id?: number;
  user_id?: number | null;
  action: string;
  target_type?: string;
  target_id?: string;
  details?: Record<string, unknown>;
  ip?: string;
  created_at?: string;
}

/** Baris devices ter-merge backend (metadata.go: devid/vd/site_id/... + active_in_clickhouse). */
export interface MergedDeviceRow {
  devid: string;
  vd: string;
  site_id: number;
  ha_group_id?: number | null;
  executive_label: string;
  active_in_clickhouse: boolean;
  created_at: string;
  updated_at: string;
}

/** Alert create/update payload — fields match the handler contract (postgres.AlertRule). */
export interface AlertRuleInput {
  name: string;
  module: string;
  condition: Record<string, unknown>;
  severity: string;
  is_enabled: boolean;
}
