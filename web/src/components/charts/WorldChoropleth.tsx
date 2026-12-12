import { useEffect, useMemo, useState } from "react";
import * as echarts from "echarts/core";
import { registerGeoMapCharts } from "./echartsSetup";
import { convertWorldTopoToGeoJson, type WorldFeatureCollection } from "./worldMap";
import { useTheme } from "@/providers/ThemeProvider";
import { cn } from "@/lib/utils";
import { ChartContainer } from "@/components/primitives/ChartContainer";

export interface ChoroplethDatum {
  /** ISO-3 dari backend (iso3) atau null untuk Reserved/tidak dikenal. */
  iso3: string | null;
  name: string;
  value: number;
}

export interface AttackPoint {
  name: string;
  value: [number, number, number]; // [lon, lat, count]
}

let cachedGeoJson: WorldFeatureCollection | null = null;

/** Memuat + mengonversi dataset lokal sekali (chunk Security saja; tanpa CDN). */
async function loadWorldGeoJson(): Promise<WorldFeatureCollection> {
  if (cachedGeoJson) return cachedGeoJson;
  const mod = await import("world-atlas/countries-50m.json");
  const topo = (mod as { default: unknown }).default ?? mod;
  cachedGeoJson = convertWorldTopoToGeoJson(topo);
  return cachedGeoJson;
}

interface WorldChoroplethProps {
  data: ChoroplethDatum[];
  /** Titik serangan (hanya bila geoip tersedia; kosong = choropleth saja). */
  points?: AttackPoint[];
  height?: number;
  className?: string;
}

/**
 * Peta dunia offline: Choropleth per ISO-3 + overlay scatter serangan.
 * Negara `iso3=null` (Reserved/RFC1918/tidak dikenal) digabungkan dalam
 * daftar teks pemanggil agar tidak hilang dan tidak diwarnai seolah nyata.
 */
export function WorldChoropleth({ data, points = [], height = 380, className }: WorldChoroplethProps) {
  const { theme } = useTheme();
  const [geoJson, setGeoJson] = useState<WorldFeatureCollection | null>(cachedGeoJson);

  useEffect(() => {
    let cancelled = false;
    loadWorldGeoJson()
      .then((g) => {
        if (!cancelled) setGeoJson(g);
      })
      .catch(() => {
        /* dataset gagal dimuat: pemanggil menampilkan tabel fallback */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const option = useMemo<Record<string, unknown> | null>(() => {
    if (!geoJson) return null;
    const known = data.filter((d) => d.iso3);
    const series: Record<string, unknown>[] = [
      {
        name: "Ancaman per negara",
        type: "map",
        map: "world",
        roam: true,
        emphasis: { label: { show: true } },
        itemStyle: { areaColor: "var(--muted)", borderColor: "var(--border)" },
        select: { disabled: true },
        data: known.map((d) => ({ name: d.iso3, value: d.value })),
      },
    ];
    if (points.length > 0) {
      series.push({
        name: "Serangan (GeoIP kota)",
        type: "effectScatter",
        coordinateSystem: "geo",
        data: points.map((p) => ({ name: p.name, value: p.value })),
        symbolSize: (val: number[]) => Math.min(26, 6 + Math.sqrt(val[2] ?? 0) * 2),
        rippleEffect: { brushType: "stroke" },
        tooltip: { formatter: (p: { name: string; value: number[] }) => `${p.name}: ${p.value[2]}` },
      });
    }
    return {
      tooltip: { trigger: "item" },
      visualMap: {
        min: 0,
        max: Math.max(...known.map((d) => d.value), 1),
        left: "left",
        top: "bottom",
        text: ["Banyak", "Sedikit"],
        calculable: true,
        inRange: { color: ["var(--chart-2)", "var(--chart-4)", "var(--destructive)"] },
      },
      geo: {
        map: "world",
        roam: true,
        itemStyle: { areaColor: "var(--muted)", borderColor: "var(--border)" },
        emphasis: { label: { show: false } },
      },
      series,
    };
  }, [geoJson, data, points]);

  useEffect(() => {
    if (!geoJson) return;
    void registerGeoMapCharts().then(() => {
      echarts.registerMap("world", geoJson as never);
    });
  }, [geoJson]);

  return (
    <div
      role="img"
      aria-label="Peta dunia ancaman per negara"
      className={cn("w-full", className)}
      style={{ minHeight: height }}
    >
      <ChartCanvas option={option} height={height} themeDark={theme === "noc-dark"} />
    </div>
  );
}

function ChartCanvas({ option, height, themeDark }: { option: Record<string, unknown> | null; height: number; themeDark: boolean }) {
  void themeDark;
  if (!option) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground" role="status">
        Memuat peta dunia…
      </p>
    );
  }
  return <ChartContainer kind="geo" option={option} height={height} ariaLabel="Peta choropleth ancaman per negara" />;
}
