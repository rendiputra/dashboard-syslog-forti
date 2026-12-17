import { useCallback, useMemo } from "react";
import { useLocation, useSearchParams } from "react-router";
import { useOptionalAuth } from "@/providers/AuthProvider";

export type GlobalView = "exec" | "eng";

export type RangePreset = "15m" | "1h" | "6h" | "24h" | "7d" | "30d";

export const RANGE_PRESETS: { value: RangePreset; label: string; ms: number }[] = [
  { value: "15m", label: "Last 15 minutes", ms: 15 * 60 * 1000 },
  { value: "1h", label: "Last hour", ms: 60 * 60 * 1000 },
  { value: "6h", label: "Last 6 hours", ms: 6 * 60 * 60 * 1000 },
  { value: "24h", label: "Last 24 hours", ms: 24 * 60 * 60 * 1000 },
  { value: "7d", label: "Last 7 days", ms: 7 * 24 * 60 * 60 * 1000 },
  { value: "30d", label: "Last 30 days", ms: 30 * 24 * 60 * 60 * 1000 },
];

const PRESET_SET = new Set<string>(RANGE_PRESETS.map((p) => p.value));

export type RefreshInterval = 0 | 30 | 60 | 300;

export interface GlobalFilters {
  /** Active preset; bare URLs default to the 24h sliding window. */
  rangePreset: RangePreset | null;
  isPreset: boolean;
  /** Effective ISO UTC range for queries (computed dynamically in preset mode). */
  from: string;
  to: string;
  site: string;
  devid: string;
  vd: string;
  /** View mode from ?view=exec|eng (defaults by route/role). */
  view: GlobalView;
  /** Auto-refresh seconds; 0 = Off. */
  refreshSeconds: RefreshInterval;
  /** Effective TanStack refresh interval: 0 in custom range mode (paused). */
  effectiveRefreshSeconds: number;
  setPreset: (preset: RangePreset) => void;
  setCustomRange: (fromIso: string, toIso: string) => void;
  setSite: (site: string) => void;
  setDevid: (devid: string) => void;
  setVd: (vd: string) => void;
  setView: (view: GlobalView) => void;
  setRefresh: (seconds: RefreshInterval) => void;
}

function presetMs(preset: RangePreset): number {
  return RANGE_PRESETS.find((p) => p.value === preset)?.ms ?? 3600000;
}

function currentTimeMs(): number {
  const now = new Date();
  return now.getTime();
}

/**
 * Single source of truth for global filters = URL search params.
 * - Bare URL (no range/from/to) behaves as the 24h sliding preset.
 * - Preset mode computes from/to dynamically on each render/fetch.
 * - Explicit from+to keeps custom range and pauses auto-refresh.
 * - site -> clears devid+vd; devid -> clears vd (cascading reset).
 */
export function useGlobalFilters(): GlobalFilters {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const auth = useOptionalAuth();
  const role = auth?.user?.role;

  const rangeRaw = params.get("range");
  const requestedPreset =
    rangeRaw && PRESET_SET.has(rangeRaw) ? (rangeRaw as RangePreset) : null;
  const fromParam = params.get("from");
  const toParam = params.get("to");
  const hasFrom = Boolean(fromParam);
  const hasTo = Boolean(toParam);
  const hasExplicitRange = hasFrom || hasTo;
  const rangePreset: RangePreset | null =
    requestedPreset ?? (!hasExplicitRange ? "24h" : null);
  const isPreset = rangePreset !== null && !hasFrom && !hasTo;

  const { from, to } = useMemo(() => {
    if (isPreset && rangePreset) {
      const now = currentTimeMs();
      return {
        from: new Date(now - presetMs(rangePreset)).toISOString(),
        to: new Date(now).toISOString(),
      };
    }
    const fallbackTo = new Date().toISOString();
    const fallbackFrom = new Date(currentTimeMs() - presetMs("24h")).toISOString();
    return {
      from: fromParam || fallbackFrom,
      to: toParam || fallbackTo,
    };
    // Explicit dependencies: URL param changes recompute; preset mode recomputes on each access.
  }, [fromParam, isPreset, rangePreset, toParam]);

  const viewParam = params.get("view");
  const explicitView: GlobalView | null =
    viewParam === "exec" || viewParam === "eng" ? viewParam : null;
  const defaultView: GlobalView =
    role === "executive" || location.pathname === "/executive" ? "exec" : "eng";
  const view: GlobalView = role === "executive" ? "exec" : (explicitView ?? defaultView);

  const refreshRaw = Number(params.get("refresh") ?? "0");
  const refreshSeconds: RefreshInterval =
    refreshRaw === 30 || refreshRaw === 60 || refreshRaw === 300 ? refreshRaw : 0;

  const update = useCallback(
    (mutate: (next: URLSearchParams) => void) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          mutate(next);
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const setPreset = useCallback(
    (preset: RangePreset) => {
      update((next) => {
        next.set("range", preset);
        next.delete("from");
        next.delete("to");
      });
    },
    [update],
  );

  const setCustomRange = useCallback(
    (fromIso: string, toIso: string) => {
      update((next) => {
        next.set("from", fromIso);
        next.set("to", toIso);
        next.delete("range");
      });
    },
    [update],
  );

  const setSite = useCallback(
    (site: string) => {
      update((next) => {
        if (site) next.set("site", site);
        else next.delete("site");
        next.delete("devid");
        next.delete("vd");
      });
    },
    [update],
  );

  const setDevid = useCallback(
    (devid: string) => {
      update((next) => {
        if (devid) next.set("devid", devid);
        else next.delete("devid");
        next.delete("vd");
      });
    },
    [update],
  );

  const setVd = useCallback(
    (vd: string) => {
      update((next) => {
        if (vd) next.set("vd", vd);
        else next.delete("vd");
      });
    },
    [update],
  );

  const setView = useCallback(
    (nextView: GlobalView) => {
      update((next) => {
        next.set("view", nextView);
      });
    },
    [update],
  );

  const setRefresh = useCallback(
    (seconds: RefreshInterval) => {
      update((next) => {
        if (seconds > 0) next.set("refresh", String(seconds));
        else next.delete("refresh");
      });
    },
    [update],
  );

  return {
    rangePreset,
    isPreset,
    from,
    to,
    site: params.get("site") ?? "",
    devid: params.get("devid") ?? "",
    vd: params.get("vd") ?? "",
    view,
    refreshSeconds,
    effectiveRefreshSeconds: isPreset ? refreshSeconds : 0,
    setPreset,
    setCustomRange,
    setSite,
    setDevid,
    setVd,
    setView,
    setRefresh,
  };
}
