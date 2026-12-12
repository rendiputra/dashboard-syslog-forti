/**
 * Tipe kontrak fgt-api Fase 3 (sumber kebenaran: handler Go + docs/openapi.yaml).
 * Respons sukses: { data, meta? } — error: { error: { code, message } }.
 */

export type Role = "admin" | "network_engineer" | "executive";

export interface ApiEnvelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface Meta {
  from?: string;
  to?: string;
  devid?: string;
  vd?: string;
  [key: string]: unknown;
}

export interface LoginResponse {
  token: string;
  token_type: string;
  user: { id: number; username: string; role: Role };
}

export interface MeResponse {
  id: number;
  username: string;
  role: Role;
}

export interface Site {
  id: number;
  code: string;
  name: string;
  timezone: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface HAGroup {
  id: number;
  site_id: number;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface DeviceMetadata {
  devid: string;
  vd: string;
  site_id: number;
  ha_group_id?: number | null;
  executive_label?: string;
  active_in_clickhouse?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface InterfaceCapacity {
  devid: string;
  vd: string;
  interface_name: string;
  vwlname?: string | null;
  capacity_mbps: number;
  display_label?: string;
  is_wan: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface WanInterface {
  devid: string;
  vd: string;
  interface_name: string;
  display_label?: string;
  capacity_mbps: number | null;
  tx_mbps: number;
  rx_mbps: number;
  total_mbps: number;
  utilization_pct: number | null;
  peak_utilization_pct: number | null;
}

export interface SdwanHealthcheck {
  healthcheck: string;
  status: string;
  latency_ms: number;
  jitter_ms: number;
  packetloss_pc: number;
  last_ts: string;
}

export interface ExecutiveOverview {
  active_devices: number;
  active_device_vdoms: string[];
  total_sent_bytes: number;
  total_rcvd_bytes: number;
  total_bytes: number;
  wan_interfaces: WanInterface[];
  threats_high_critical: number;
  sdwan: { healthchecks: SdwanHealthcheck[] };
  conserve_mode_active: boolean;
  config_changes_non_system: number;
  device_site_labels: Record<string, { site_id?: number; executive_label?: string }>;
  calculation_note: string;
  geoip_city_available: boolean;
}

export interface AlertRule {
  id: number;
  name: string;
  module: string;
  condition: Record<string, unknown>;
  severity: string;
  is_enabled: boolean;
  created_by?: number | null;
  created_at?: string;
  updated_at?: string;
}
