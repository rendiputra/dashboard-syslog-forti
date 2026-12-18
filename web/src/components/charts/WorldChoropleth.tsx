import { useEffect, useMemo, useState, type CSSProperties } from "react";
import * as echarts from "echarts/core";
import { registerGeoMapCharts } from "./echartsSetup";
import { convertWorldTopoToGeoJson, type WorldFeatureCollection } from "./worldMap";
import { useTheme } from "@/providers/ThemeProvider";
import { cn } from "@/lib/utils";
import { resolveChartTokens } from "@/lib/charts/theme";
import { formatNumber } from "@/lib/format";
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
    const series: Record<string, unknown>[] = [
      {
        name: "Threats by country",
        type: "map",
        map: "world",
        roam: true,
        emphasis: { label: { show: true } },
        itemStyle: { areaColor: tokens.muted, borderColor: tokens.border },
        select: { disabled: true },
        data: known.map((item) => ({ name: item.iso3, value: item.value })),
      },
    ];
    if (points.length > 0) {
      series.push({
        name: "Attack origin cities (GeoIP)",
        type: "effectScatter",
        coordinateSystem: "geo",
        data: points.map((point) => ({ name: point.name, value: point.value })),
        symbolSize: (value: number[]) => Math.min(26, 6 + Math.sqrt(value[2] ?? 0) * 2),
        rippleEffect: { brushType: "stroke" },
        itemStyle: { color: tokens.chart[1] },
        tooltip: {
          formatter: (params: { name: string; value: number[] }) =>
            `${params.name}: ${formatNumber(params.value[2] ?? 0)} events`,
        },
      });
    }
    return {
      tooltip: { trigger: "item" },
      visualMap: {
        min: 0,
        max: Math.max(...known.map((item) => item.value), 1),
        left: "left",
        bottom: 8,
        text: ["High", "Low"],
        calculable: true,
        inRange: { color: [tokens.chart[1], tokens.chart[3], tokens.chart[6]] },
      },
      geo: {
        map: "world",
        roam: true,
        itemStyle: { areaColor: tokens.muted, borderColor: tokens.border },
        emphasis: { label: { show: false }, itemStyle: { areaColor: tokens.chart[0] } },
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
    <div
      data-testid="world-choropleth"
      className={cn("chart-frame w-full", className)}
      style={{ "--chart-height": `${height}px` } as CSSProperties}
    >
      <ChartContainer
        kind="geo"
        option={option}
        height={height}
        ariaLabel="World choropleth map of threats by country"
      />
    </div>
  );
}
