import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { useTheme } from "@/providers/ThemeProvider";
import { registerBaseCharts, registerGeoMapCharts, registerSankeyChart } from "@/components/charts/echartsSetup";
import { cn } from "@/lib/utils";

export type ChartKind = "base" | "sankey" | "geo";

interface ChartContainerProps {
  option: Record<string, unknown>;
  height?: number;
  className?: string;
  /** Label aksesibel untuk grafik (canvas tidak terbaca screen-reader). */
  ariaLabel?: string;
  /** Jenis registrasi ECharts yang dibutuhkan halaman ini (default base). */
  kind?: ChartKind;
}

/**
 * Wrapper ECharts responsif (ResizeObserver) + tema mengikuti ThemeProvider.
 * Registrasi modular dipanggil sesuai `kind` agar Sankey/Map tidak masuk chunk awal.
 */
export function ChartContainer({ option, height = 280, className, ariaLabel, kind = "base" }: ChartContainerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const { theme } = useTheme();

  useEffect(() => {
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    let chart: echarts.ECharts | null = null;

    (async () => {
      if (kind === "sankey") await registerSankeyChart();
      else if (kind === "geo") await registerGeoMapCharts();
      else registerBaseCharts();
      if (cancelled || !ref.current) return;

      chart = echarts.init(ref.current, theme === "noc-dark" ? "dark" : undefined, { renderer: "canvas" });
      chartRef.current = chart;
      chart.setOption(option);
      ro = new ResizeObserver(() => chart?.resize());
      ro.observe(ref.current);
    })();

    return () => {
      cancelled = true;
      ro?.disconnect();
      chart?.dispose();
      if (chartRef.current === chart) chartRef.current = null;
    };
    // Option & tema memicu render ulang; ResizeObserver menangani ukuran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, kind]);

  useEffect(() => {
    chartRef.current?.setOption(option);
  }, [option]);

  return (
    <div
      ref={ref}
      role="img"
      aria-label={ariaLabel ?? "Grafik data"}
      className={cn("w-full", className)}
      style={{ height }}
    />
  );
}
