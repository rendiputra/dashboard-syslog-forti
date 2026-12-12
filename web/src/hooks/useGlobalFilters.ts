import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";

export type RangePreset = "15m" | "1h" | "6h" | "24h" | "7d" | "30d";

export const RANGE_PRESETS: { value: RangePreset; label: string; ms: number }[] = [
  { value: "15m", label: "15m", ms: 15 * 60 * 1000 },
  { value: "1h", label: "1 jam", ms: 60 * 60 * 1000 },
  { value: "6h", label: "6 jam", ms: 6 * 60 * 60 * 1000 },
  { value: "24h", label: "24 jam", ms: 24 * 60 * 60 * 1000 },
  { value: "7d", label: "7 hari", ms: 7 * 24 * 60 * 60 * 1000 },
  { value: "30d", label: "30 hari", ms: 30 * 24 * 60 * 60 * 1000 },
];

const PRESET_SET = new Set<string>(RANGE_PRESETS.map((p) => p.value));

export type RefreshInterval = 0 | 30 | 60 | 300;

export interface GlobalFilters {
  /** Mode preset aktif bila rangePreset terisi dan from/to tidak ada di URL. */
  rangePreset: RangePreset | null;
  isPreset: boolean;
  /** ISO UTC efektif untuk query (dihitung dinamis pada mode preset). */
  from: string;
  to: string;
  site: string;
  devid: string;
  vd: string;
  /** Pilihan kontrol auto-refresh (detik); 0 = Off. */
  refreshSeconds: RefreshInterval;
  /** Efektif untuk TanStack Query: 0 pada mode custom (pause). */
  effectiveRefreshSeconds: number;
  setPreset: (preset: RangePreset) => void;
  setCustomRange: (fromIso: string, toIso: string) => void;
  setSite: (site: string) => void;
  setDevid: (devid: string) => void;
  setVd: (vd: string) => void;
  setRefresh: (seconds: RefreshInterval) => void;
}

function presetMs(preset: RangePreset): number {
  return RANGE_PRESETS.find((p) => p.value === preset)?.ms ?? 3600000;
}

/**
 * Sumber kebenaran filter global = URL search params (blueprint §8.2).
 * - Preset: URL hanya ?range=<preset> (+filter lain). from/to dihitung
 *   ulang dari Date.now() pada SETIAP render/fetch, sehingga auto-refresh
 *   benar-benar menggeser jendela waktu.
 * - Custom: URL menyimpan ?from&to, ?range dihapus; auto-refresh dipause.
 */
export function useGlobalFilters(): GlobalFilters {
  const [params, setParams] = useSearchParams();

  const rangeRaw = params.get("range");
  const rangePreset: RangePreset | null =
    rangeRaw && PRESET_SET.has(rangeRaw) ? (rangeRaw as RangePreset) : null;
  const fromParam = params.get("from");
  const toParam = params.get("to");
  const isPreset = rangePreset !== null && !fromParam && !toParam;

  const { from, to } = useMemo(() => {
    if (isPreset && rangePreset) {
      const now = Date.now();
      return {
        from: new Date(now - presetMs(rangePreset)).toISOString(),
        to: new Date(now).toISOString(),
      };
    }
    const fallbackTo = new Date().toISOString();
    const fallbackFrom = new Date(Date.now() - presetMs("24h")).toISOString();
    return { from: fromParam ?? fallbackFrom, to: toParam ?? fallbackTo };
    // Sengaja tidak bergantung pada Date.now(): dihitung ulang tiap akses render
    // agar preset selalu sliding. eslint deps: params berubah memicu hitung ulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPreset, rangePreset, fromParam, toParam]);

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

  // Cascading reset: site -> reset devid+vd; devid -> reset vd.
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
    refreshSeconds,
    effectiveRefreshSeconds: isPreset ? refreshSeconds : 0,
    setPreset,
    setCustomRange,
    setSite,
    setDevid,
    setVd,
    setRefresh,
  };
}
