import type { GlobalFilters } from "@/hooks/useGlobalFilters";

export interface AdminIpValidation {
  ok: boolean;
  value: string;
  error?: string;
}

function isValidIpv4(value: string): boolean {
  const parts = value.split(".");
  if (parts.length !== 4) return false;
  return parts.every(
    (part) =>
      /^\d{1,3}$/.test(part) &&
      (part.length === 1 || !part.startsWith("0")) &&
      Number(part) <= 255,
  );
}

export function validateAdminIp(value: string): AdminIpValidation {
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: "" };
  if (isValidIpv4(trimmed)) return { ok: true, value: trimmed };
  return {
    ok: false,
    value: trimmed,
    error: "Enter a valid IPv4 address for Admin IP.",
  };
}

export interface EmptyGuidance {
  label: string;
  onAction: () => void;
}

export function emptyGuidanceForConfigAudit(
  filters: GlobalFilters,
  refetch: () => void,
): EmptyGuidance {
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
