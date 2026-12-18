import { useEffect, useMemo, useState } from "react";
import * as echarts from "echarts/core";
import { registerGeoMapCharts } from "./echartsSetup";
import { convertWorldTopoToGeoJson, WORLD_FEATURE_INDEX, type WorldFeatureCollection } from "./worldMap";
import { useTheme } from "@/providers/ThemeProvider";
import { cn } from "@/lib/utils";
import { resolveChartTokens } from "@/lib/charts/theme";
import { formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ChartContainer } from "@/components/primitives/ChartContainer";
import type { ChartTableData } from "@/components/primitives/ChartCard";
import { ErrorState } from "@/components/feedback/ErrorState";
import { SkeletonChart } from "@/components/feedback/SkeletonChart";

export interface ChoroplethDatum {
  /** ISO-3 from backend (iso3) or null for Reserved / unknown. */
  iso3: string | null;
  name: string;
  value: number;
}

export interface AttackPoint {
  name: string;
  value: [number, number, number]; // [lon, lat, count]
}

let cachedGeoJson: WorldFeatureCollection | null = null;

/** Test helper: clears the in-memory dataset cache. */
export function resetWorldChoroplethCache(): void {
  cachedGeoJson = null;
}

/** Loads and converts the bundled offline dataset once (no CDN). */
async function loadWorldGeoJson(): Promise<WorldFeatureCollection> {
  if (cachedGeoJson) return cachedGeoJson;
  const mod = await import("world-atlas/countries-50m.json");
  const topo = (mod as { default: unknown }).default ?? mod;
  const converted = await convertWorldTopoToGeoJson(topo);
  cachedGeoJson = converted;
  return converted;
}

interface WorldChoroplethProps {
  data: ChoroplethDatum[];
  /** Attack origin points (only when GeoIP city is available). */
  points?: AttackPoint[];
  height?: number;
  className?: string;
}

/** Fallback readable labels when the bundled map index is not populated (tests/partial loads). */
const ISO3_FALLBACK_LABELS: Record<string, string> = {
  AUS: "Australia",
  BRA: "Brazil",
  CAN: "Canada",
  CHN: "China",
  DEU: "Germany",
  FRA: "France",
  GBR: "United Kingdom",
  IDN: "Indonesia",
  IND: "India",
  JPN: "Japan",
  NLD: "Netherlands",
  RUS: "Russia",
  SGP: "Singapore",
  USA: "United States",
};

export function countryLabelForIso3(iso3: string | null | undefined, fallbackName?: string): string {
  const code = (iso3 ?? "").trim().toUpperCase();
  const trimmedFallback = fallbackName?.trim();
  if (!code) return trimmedFallback || "Reserved / Unknown";
  return (
    WORLD_FEATURE_INDEX.get(code)?.label ??
    (trimmedFallback && trimmedFallback !== code ? trimmedFallback : undefined) ??
    ISO3_FALLBACK_LABELS[code] ??
    code
  );
}

/** Formats a country hover tooltip as "Brazil (BRA): 0 events". */
export function formatCountryTooltip(
  iso3: string | null | undefined,
  count: number,
  fallbackName?: string,
): string {
  const code = (iso3 ?? "").trim().toUpperCase();
  const label = countryLabelForIso3(code, fallbackName);
  const safeCount = Number.isFinite(count) ? count : 0;
  return `${label} (${code || "—"}): ${formatNumber(safeCount)} events`;
}

export interface WorldTooltipParams {
  seriesType?: string;
  name?: string;
  value?: unknown;
  data?: {
    iso3?: string;
    displayName?: string;
    value?: number;
  };
}

/** Global item tooltip formatter: readable country labels + city attack points. */
export function formatWorldTooltip(
  params: WorldTooltipParams | WorldTooltipParams[],
): string {
  const item = Array.isArray(params) ? params[0] : params;
  if (!item) return "";
  if (item.seriesType === "effectScatter" || item.seriesType === "scatter") {
    const count = Array.isArray(item.value) ? Number(item.value[2] ?? 0) : Number(item.value ?? 0);
    return `${item.name ?? "Unknown"}: ${formatNumber(Number.isFinite(count) ? count : 0)} events`;
  }
  const iso3 = item.data?.iso3 ?? (typeof item.name === "string" ? item.name : "");
  const rawValue = Array.isArray(item.value) ? item.value[2] : item.value;
  const numeric = typeof rawValue === "number" ? rawValue : Number(rawValue);
  return formatCountryTooltip(iso3, Number.isFinite(numeric) ? numeric : 0, item.data?.displayName);
}

/** Builds the accessible "View as table" alternative for country counts. */
export function buildChoroplethTableData(data: ChoroplethDatum[]): ChartTableData {
  const sorted = [...data].sort(
    (left, right) => right.value - left.value || left.name.localeCompare(right.name),
  );
  return {
    columns: [
      { key: "country", label: "Country" },
      { key: "iso3", label: "ISO-3" },
      { key: "events", label: "Events", align: "right" },
    ],
    rows: sorted.map((item) => ({
      country: item.name || "Reserved / Unknown",
      iso3: item.iso3 ?? "Reserved / Unknown",
      events: formatNumber(item.value),
    })),
  };
}

/**
 * Offline world map: ISO-3 choropleth plus optional attack-origin scatter.
 * Colors come from resolved chart tokens (concrete colors, never CSS var()).
 * One `geo` component owns roaming; both map and scatter series bind to geoIndex 0.
 */
export function WorldChoropleth({
  data,
  points = [],
  height = 380,
  className,
}: WorldChoroplethProps) {
  const { theme } = useTheme();
  const mode = theme === "noc-dark" ? "dark" : "light";
  const tokens = useMemo(() => resolveChartTokens(mode), [mode]);

  const [geoJson, setGeoJson] = useState<WorldFeatureCollection | null>(cachedGeoJson);
  const [mapReady, setMapReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [resetKey, setResetKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadWorldGeoJson()
      .then((loaded) => {
        if (!cancelled) setGeoJson(loaded);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "Failed to load the map dataset.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(() => {
    if (!geoJson) return;
    let cancelled = false;
    registerGeoMapCharts()
      .then(() => {
        if (cancelled) return;
        echarts.registerMap("world", geoJson as never);
        setMapReady(true);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "Failed to register the map.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [geoJson]);

  const option = useMemo<Record<string, unknown> | null>(() => {
    if (!geoJson) return null;
    const known = data.filter((item) => Boolean(item.iso3));
    const maxMappedCount = known.reduce(
      (highest, item) => (Number.isFinite(item.value) && item.value > highest ? item.value : highest),
      0,
    );
    const hasMappedCount = maxMappedCount > 0;

    const hoverEmphasis = {
      label: { show: false },
      itemStyle: {
        areaColor: tokens.accentHover,
        borderColor: tokens.textPrimary,
        borderWidth: 1,
      },
    };

    const series: Record<string, unknown>[] = [
      {
        name: "Threats by country",
        type: "map",
        geoIndex: 0,
        itemStyle: { areaColor: tokens.muted, borderColor: tokens.border },
        emphasis: hoverEmphasis,
        select: { disabled: true },
        data: known.map((item) => ({
          name: item.iso3,
          value: item.value,
          iso3: item.iso3,
          displayName: item.name,
        })),
      },
    ];
    if (points.length > 0) {
      series.push({
        name: "Attack origin cities (GeoIP)",
        type: "effectScatter",
        coordinateSystem: "geo",
        geoIndex: 0,
        data: points.map((point) => ({ name: point.name, value: point.value })),
        symbolSize: (value: number[]) => Math.min(26, 6 + Math.sqrt(value[2] ?? 0) * 2),
        rippleEffect: { brushType: "stroke" },
        itemStyle: { color: tokens.chart[1] },
      });
    }
    return {
      tooltip: { trigger: "item", formatter: formatWorldTooltip, confine: true },
      visualMap: {
        show: hasMappedCount,
        min: 0,
        max: Math.max(maxMappedCount, 1),
        left: "left",
        bottom: 8,
        text: ["High", "Low"],
        calculable: false,
        textStyle: { color: tokens.textPrimary, fontSize: 12 },
        inRange: {
          color: [tokens.warningBg, tokens.warningBorder, tokens.dangerFg],
        },
      },
      geo: {
        map: "world",
        roam: true,
        zoom: 1,
        scaleLimit: { min: 1, max: 8 },
        layoutCenter: ["50%", "52%"],
        layoutSize: "100%",
        itemStyle: { areaColor: tokens.muted, borderColor: tokens.border },
        emphasis: hoverEmphasis,
        select: { disabled: true },
      },
      series,
    };
  }, [geoJson, data, points, tokens]);

  function retry() {
    setLoadError(null);
    setMapReady(false);
    setGeoJson(null);
    setAttempt((value) => value + 1);
  }

  if (loadError) {
    return (
      <ErrorState
        className={className}
        title="Unable to load the world map"
        reason="The bundled offline world map dataset could not be loaded."
        guidance="Try again to reload the local map data."
        error={{ code: "map_dataset_error", message: loadError }}
        onRetry={retry}
      />
    );
  }

  if (!geoJson || !mapReady || !option) {
    return <SkeletonChart className={className} />;
  }

  return (
    <div data-testid="world-choropleth" className={cn("w-full space-y-2", className)}>
      <div className="flex justify-end">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11"
          onClick={() => setResetKey((value) => value + 1)}
        >
          Reset view
        </Button>
      </div>
      <ChartContainer
        kind="geo"
        option={option}
        height={height}
        ariaLabel="World choropleth map of threats by country"
        resetKey={resetKey}
      />
    </div>
  );
}
