import { useQuery } from "@tanstack/react-query";
import { api } from "./client";
import type {
  AppUser,
  AttackMapRow,
  AuditLogRow,
  BandwidthRow,
  ClockSkewRow,
  ConfigAuditRow,
  DestinationRow,
  EndpointTraceRow,
  HealthPoint,
  MergedDeviceRow,
  PolicyRow,
  RawLogRow,
  SankeyData,
  SdwanPoint,
  ServiceRow,
  TalkerRow,
  UtmCountryRow,
  UtmEventRow,
  UtmSummaryRow,
  UtmTopDhostRow,
  VpnBruteForceRow,
  VpnEventRow,
  VpnSummaryRow,
} from "./moduleTypes";
import type { ExecutiveOverview, HAGroup, Site, InterfaceCapacity, AlertRule, DeviceMetadata } from "./types";
import type { useGlobalFilters } from "@/hooks/useGlobalFilters";

type Filters = ReturnType<typeof useGlobalFilters>;

/** Parameter query bersama dari filter global (rentang sliding dihitung hook). */
export function globalParams(f: Filters): Record<string, string | number | boolean | undefined> {
  const p: Record<string, string | number | boolean | undefined> = {
    from: f.from,
    to: f.to,
  };
  if (f.devid) p.devid = f.devid;
  if (f.vd) p.vd = f.vd;
  return p;
}

function refreshMs(f: Filters): number | false {
  return f.effectiveRefreshSeconds > 0 ? f.effectiveRefreshSeconds * 1000 : false;
}

function useModQuery<T>(
  key: unknown[],
  path: string,
  params: Record<string, string | number | boolean | undefined>,
  f: Filters,
  enabled = true,
) {
  return useQuery<T>({
    queryKey: key,
    queryFn: ({ signal }) => api.get<T>(path, params, signal),
    refetchInterval: refreshMs(f),
    staleTime: 15_000,
    enabled,
  });
}

/* ---- Executive ---- */
export function useExecutiveOverview(f: Filters) {
  return useModQuery<ExecutiveOverview>(
    ["executive-overview", f.from, f.to, f.devid, f.vd],
    "/executive/overview",
    globalParams(f),
    f,
  );
}

/* ---- Modul 1 ---- */
export function useBandwidth(f: Filters, groupBy?: "vwlname" | "interface") {
  return useModQuery<BandwidthRow[]>(
    ["traffic-bandwidth", f.from, f.to, f.devid, f.vd, groupBy ?? ""],
    "/traffic/bandwidth",
    { ...globalParams(f), ...(groupBy ? { group_by: groupBy } : {}) },
    f,
  );
}

export function useTalkers(f: Filters, limit = 20) {
  return useModQuery<TalkerRow[]>(
    ["traffic-talkers", f.from, f.to, f.devid, f.vd, limit],
    "/traffic/talkers",
    { ...globalParams(f), limit },
    f,
  );
}

export function useDestinations(f: Filters, limit = 20) {
  return useModQuery<DestinationRow[]>(
    ["traffic-destinations", f.from, f.to, f.devid, f.vd, limit],
    "/traffic/destinations",
    { ...globalParams(f), limit },
    f,
  );
}

export function useServices(f: Filters, limit = 20) {
  return useModQuery<ServiceRow[]>(
    ["traffic-services", f.from, f.to, f.devid, f.vd, limit],
    "/traffic/services",
    { ...globalParams(f), limit },
    f,
  );
}

export function useSankey(f: Filters, limit = 50) {
  return useModQuery<SankeyData>(
    ["traffic-sankey", f.from, f.to, f.devid, f.vd, limit],
    "/traffic/sankey",
    { ...globalParams(f), limit },
    f,
  );
}

export function usePolicies(f: Filters, limit = 100) {
  return useModQuery<PolicyRow[]>(
    ["traffic-policies", f.from, f.to, f.devid, f.vd, limit],
    "/traffic/policies",
    { ...globalParams(f), limit },
    f,
  );
}

export interface TraceParams {
  ip?: string;
  mac?: string;
  user?: string;
  srcname?: string;
  limit?: number;
}

export function useEndpointTrace(f: Filters, trace: TraceParams, enabled: boolean) {
  const params: Record<string, string | number | boolean | undefined> = { ...globalParams(f) };
  if (trace.ip) params.ip = trace.ip;
  if (trace.mac) params.mac = trace.mac;
  if (trace.user) params.user = trace.user;
  if (trace.srcname) params.srcname = trace.srcname;
  if (trace.limit) params.limit = trace.limit;
  return useModQuery<EndpointTraceRow[]>(
    ["endpoint-trace", f.from, f.to, JSON.stringify(trace)],
    "/traffic/endpoint-trace",
    params,
    f,
    enabled,
  );
}

export interface RawSearchParams {
  srcip?: string;
  dhost?: string;
  user?: string;
  limit?: number;
  offset?: number;
}

export function useRawSearch(f: Filters, extra: RawSearchParams, enabled: boolean) {
  const params: Record<string, string | number | boolean | undefined> = { ...globalParams(f) };
  if (extra.srcip) params.srcip = extra.srcip;
  if (extra.dhost) params.dhost = extra.dhost;
  if (extra.user) params.user = extra.user;
  if (extra.limit) params.limit = extra.limit;
  if (extra.offset) params.offset = extra.offset;
  return useModQuery<RawLogRow[]>(
    ["raw-search", f.from, f.to, f.devid, f.vd, JSON.stringify(extra)],
    "/traffic/raw-search",
    params,
    f,
    enabled,
  );
}

/* ---- Modul 2: Security ---- */
export function useUtmSummary(f: Filters) {
  return useModQuery<UtmSummaryRow[]>(["utm-summary", f.from, f.to, f.devid, f.vd], "/security/summary", globalParams(f), f);
}

export function useUtmTopDhost(f: Filters, limit = 15) {
  return useModQuery<UtmTopDhostRow[]>(
    ["utm-top-dhost", f.from, f.to, f.devid, f.vd, limit],
    "/security/top-dhost",
    { ...globalParams(f), limit },
    f,
  );
}

export function useUtmCountries(f: Filters) {
  return useModQuery<UtmCountryRow[]>(["utm-countries", f.from, f.to, f.devid, f.vd], "/security/countries", globalParams(f), f);
}

export function useAttackMap(f: Filters, limit = 30) {
  return useModQuery<AttackMapRow[]>(
    ["utm-attack-map", f.from, f.to, f.devid, f.vd, limit],
    "/security/attack-map",
    { ...globalParams(f), limit },
    f,
  );
}

export interface UtmEventParams {
  subtype?: string;
  severity?: string;
  limit?: number;
  offset?: number;
}

export function useUtmEvents(f: Filters, extra: UtmEventParams, enabled: boolean) {
  const params: Record<string, string | number | boolean | undefined> = { ...globalParams(f) };
  if (extra.subtype) params.subtype = extra.subtype;
  if (extra.severity) params.severity = extra.severity;
  if (extra.limit) params.limit = extra.limit;
  if (extra.offset) params.offset = extra.offset;
  return useModQuery<UtmEventRow[]>(
    ["utm-events", f.from, f.to, JSON.stringify(extra)],
    "/security/events",
    params,
    f,
    enabled,
  );
}

/* ---- Modul 3: VPN ---- */
export function useVpnSummary(f: Filters) {
  return useModQuery<VpnSummaryRow[]>(["vpn-summary", f.from, f.to, f.devid, f.vd], "/vpn/summary", globalParams(f), f);
}

export function useVpnBruteForce(f: Filters, limit = 15) {
  return useModQuery<VpnBruteForceRow[]>(
    ["vpn-brute-force", f.from, f.to, f.devid, f.vd, limit],
    "/vpn/brute-force",
    { ...globalParams(f), limit },
    f,
  );
}

export interface VpnEventParams {
  subtype?: string;
  action?: string;
  user?: string;
  limit?: number;
  offset?: number;
}

export function useVpnEvents(f: Filters, extra: VpnEventParams, enabled: boolean) {
  const params: Record<string, string | number | boolean | undefined> = { ...globalParams(f) };
  if (extra.subtype) params.subtype = extra.subtype;
  if (extra.action) params.action = extra.action;
  if (extra.user) params.user = extra.user;
  if (extra.limit) params.limit = extra.limit;
  if (extra.offset) params.offset = extra.offset;
  return useModQuery<VpnEventRow[]>(
    ["vpn-events", f.from, f.to, JSON.stringify(extra)],
    "/vpn/events",
    params,
    f,
    enabled,
  );
}

/* ---- Modul 4: SD-WAN ---- */
export function useSdwanSeries(f: Filters, limit = 500) {
  return useModQuery<SdwanPoint[]>(
    ["sdwan-series", f.from, f.to, f.devid, f.vd, limit],
    "/sdwan/series",
    { ...globalParams(f), limit },
    f,
  );
}

/* ---- Modul 5: System ---- */
export function useHealth(f: Filters, limit = 200) {
  return useModQuery<HealthPoint[]>(
    ["system-health", f.from, f.to, f.devid, f.vd, limit],
    "/system/health",
    { ...globalParams(f), limit },
    f,
  );
}

export function useClockSkew(fromIso: string, toIso: string, devid: string, enabled: boolean) {
  const params: Record<string, string | undefined> = { from: fromIso, to: toIso };
  if (devid) params.devid = devid;
  return useQuery<ClockSkewRow[]>({
    queryKey: ["clock-skew", fromIso, toIso, devid],
    queryFn: ({ signal }) => api.get<ClockSkewRow[]>("/system/clock-skew", params, signal),
    staleTime: 15_000,
    enabled,
  });
}

export interface ConfigAuditParams {
  hideSystem?: boolean;
  user?: string;
  uiChannel?: string;
  adminIp?: string;
  cfgpath?: string;
  limit?: number;
  offset?: number;
}

export function useConfigAuditList(f: Filters, extra: ConfigAuditParams, enabled: boolean) {
  const params: Record<string, string | number | boolean | undefined> = { ...globalParams(f) };
  // Selalu kirim eksplisit agar default UI (hide=true) tidak bergantung perilaku kosong.
  params.hide_system = extra.hideSystem ?? true;
  if (extra.user) params.user = extra.user;
  if (extra.uiChannel) params.ui_channel = extra.uiChannel;
  if (extra.adminIp) params.admin_ip = extra.adminIp;
  if (extra.cfgpath) params.cfgpath = extra.cfgpath;
  if (extra.limit) params.limit = extra.limit;
  if (extra.offset) params.offset = extra.offset;
  return useModQuery<ConfigAuditRow[]>(
    ["config-audit-list", f.from, f.to, f.devid, f.vd, JSON.stringify(extra)],
    "/system/config-audit",
    params,
    f,
    enabled,
  );
}

export function useConfigAuditDetail(devid: string, cfgobj: string, fromIso: string, enabled: boolean) {
  return useQuery<ConfigAuditRow[]>({
    queryKey: ["config-audit-detail", devid, cfgobj, fromIso],
    queryFn: ({ signal }) =>
      api.get<ConfigAuditRow[]>("/system/config-audit/detail", { devid, cfgobj, from: fromIso }, signal),
    staleTime: 15_000,
    enabled: enabled && !!devid && !!cfgobj,
  });
}

/* ---- Metadata / Alerts / Admin ---- */
export function useSites() {
  return useQuery<Site[]>({
    queryKey: ["metadata-sites"],
    queryFn: ({ signal }) => api.get<Site[]>("/metadata/sites", undefined, signal),
    staleTime: 60_000,
  });
}

export function useHaGroups() {
  return useQuery<HAGroup[]>({
    queryKey: ["metadata-ha-groups"],
    queryFn: ({ signal }) => api.get<HAGroup[]>("/metadata/ha-groups", undefined, signal),
    staleTime: 60_000,
  });
}

export function useMergedDevices() {
  return useQuery<MergedDeviceRow[]>({
    queryKey: ["metadata-devices"],
    queryFn: ({ signal }) => api.get<MergedDeviceRow[]>("/metadata/devices", undefined, signal),
    staleTime: 30_000,
  });
}

export function useInterfaces(wanOnly = false) {
  return useQuery<InterfaceCapacity[]>({
    queryKey: ["metadata-interfaces", wanOnly],
    queryFn: ({ signal }) =>
      api.get<InterfaceCapacity[]>("/metadata/interfaces", wanOnly ? { wan_only: "true" } : undefined, signal),
    staleTime: 60_000,
  });
}

export function useAlertRules() {
  return useQuery<AlertRule[]>({
    queryKey: ["alert-rules"],
    queryFn: ({ signal }) => api.get<AlertRule[]>("/alerts/rules", undefined, signal),
    staleTime: 30_000,
  });
}

export function useUsers(enabled: boolean) {
  return useQuery<AppUser[]>({
    queryKey: ["admin-users"],
    queryFn: ({ signal }) => api.get<AppUser[]>("/admin/users", undefined, signal),
    staleTime: 30_000,
    enabled,
  });
}

export function useAuditLog(limit: number, enabled: boolean) {
  return useQuery<AuditLogRow[]>({
    queryKey: ["admin-audit-log", limit],
    queryFn: ({ signal }) => api.get<AuditLogRow[]>("/admin/audit-log", { limit }, signal),
    staleTime: 30_000,
    enabled,
  });
}

export type { DeviceMetadata };
