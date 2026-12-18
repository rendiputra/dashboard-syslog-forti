import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { StatusBadgeStatus } from "@/components/primitives/StatusBadge";
import type { TalkerRow } from "@/lib/api/moduleTypes";

export interface EmptyGuidance {
  label: string;
  onAction: () => void;
}

/** Empty-state guidance shared by traffic panels: expand range, clear filters, or refresh. */
export function emptyGuidance(filters: GlobalFilters, refetch: () => void): EmptyGuidance {
  if (!(filters.isPreset && filters.rangePreset === "24h")) {
    return {
      label: "Expand to last 24 hours",
      onAction: () => filters.setPreset("24h"),
    };
  }
  if (filters.devid || filters.vd) {
    return {
      label: "Clear filters",
      onAction: () => filters.setDevid(""),
    };
  }
  return { label: "Refresh data", onAction: refetch };
}

/** Builds a link preserving the active global time/device filters and engineer view. */
export function buildFilterHref(
  path: string,
  filters: GlobalFilters,
  extra?: Record<string, string>,
): string {
  const params = new URLSearchParams();
  if (filters.isPreset && filters.rangePreset) {
    params.set("range", filters.rangePreset);
  } else {
    params.set("from", filters.from);
    params.set("to", filters.to);
  }
  if (filters.devid) params.set("devid", filters.devid);
  if (filters.vd) params.set("vd", filters.vd);
  for (const [key, value] of Object.entries(extra ?? {})) params.set(key, value);
  params.set("view", "eng");
  return `${path}?${params.toString()}`;
}

export function endpointTraceHref(filters: GlobalFilters, ip: string): string {
  return buildFilterHref("/traffic/endpoint-trace", filters, { ip });
}

export function isScanSuspected(
  row: Pick<TalkerRow, "scan_suspected" | "uniq_dst_ips" | "uniq_dst_ports">,
): boolean {
  return row.scan_suspected || row.uniq_dst_ips >= 50 || row.uniq_dst_ports >= 50;
}

export interface RiskPresentation {
  status: StatusBadgeStatus;
  label: string;
}

export function riskPresentation(risk: string): RiskPresentation {
  const normalized = risk.trim().toLowerCase();
  if (normalized === "critical") return { status: "danger", label: "Critical risk" };
  if (normalized === "high") return { status: "danger", label: "High risk" };
  if (normalized === "medium") return { status: "warning", label: "Medium risk" };
  if (normalized === "low") return { status: "ok", label: "Low risk" };
  return { status: "neutral", label: "Unknown risk" };
}

export interface PolicyStatusPresentation {
  status: StatusBadgeStatus;
  label: string;
}

export function policyStatus(row: {
  zero_hit: boolean;
  hit_count: number;
  status: string;
}): PolicyStatusPresentation {
  const normalized = (row.status || "").trim().toLowerCase();
  if (normalized.includes("disabled") || normalized.includes("inactive")) {
    return { status: "neutral", label: "Disabled" };
  }
  if (row.zero_hit || row.hit_count === 0) {
    return { status: "warning", label: "Zero-hit" };
  }
  return { status: "ok", label: "Active" };
}

export function filteredPolicies<T extends { zero_hit: boolean; hit_count: number }>(
  rows: T[],
  zeroHitOnly: boolean,
): T[] {
  if (!zeroHitOnly) return rows;
  return rows.filter((row) => row.zero_hit || row.hit_count === 0);
}

export interface CountryPresentation {
  known: boolean;
  countryLabel: string;
  iso2: string | null;
  city: string | null;
}

const UNKNOWN_COUNTRY_VALUES = new Set(["", "reserved", "unknown", "reserved / unknown"]);

/**
 * Resolves destination country/city display without duplicating "Reserved / Unknown"
 * or showing a fake unknown city under a known country.
 */
export function countryPresentation(row: {
  dstcountry: string;
  iso2: string | null;
  city: { city?: string } | null;
}): CountryPresentation {
  const country = row.dstcountry?.trim() ?? "";
  const iso2 = row.iso2?.trim() || null;
  const normalized = country.toLowerCase();
  const city = row.city?.city?.trim() || null;
  if (UNKNOWN_COUNTRY_VALUES.has(normalized)) {
    if (normalized === "" && iso2) {
      return { known: true, countryLabel: iso2, iso2: null, city };
    }
    return { known: false, countryLabel: "Reserved / Unknown", iso2: null, city: null };
  }
  const showIso = iso2 && iso2.toLowerCase() !== normalized ? iso2 : null;
  return { known: true, countryLabel: country, iso2: showIso, city };
}
