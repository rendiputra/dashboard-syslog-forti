import type { GlobalFilters } from "@/hooks/useGlobalFilters";

export interface EmptyGuidance {
  label: string;
  onAction: () => void;
}

/** Shared empty-state guidance: expand to 24h, clear device/VDOM filters, or refresh. */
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
