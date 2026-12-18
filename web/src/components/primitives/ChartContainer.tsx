import { useEffect, useRef, type CSSProperties } from "react";
import * as echarts from "echarts/core";
import { useTheme } from "@/providers/ThemeProvider";
import { registerBaseCharts, registerGeoMapCharts, registerSankeyChart } from "@/components/charts/echartsSetup";
import { buildEChartsTheme } from "@/lib/charts/theme";
import { cn } from "@/lib/utils";

export type ChartKind = "base" | "sankey" | "geo";

interface ChartContainerProps {
  option: Record<string, unknown>;
  height?: number;
  className?: string;
  /** Accessible label for the chart (canvas is not readable by screen readers). */
  ariaLabel?: string;
  /** Which ECharts registrations this chart needs (default base). */
  kind?: ChartKind;
  /** Increment to re-apply the current option with notMerge (resets zoom/pan state). */
  resetKey?: number;
}

/**
 * Responsive ECharts wrapper (ResizeObserver) with token-backed Light/Dark theme.
 * Height is passed as a CSS custom property and resolved by the .chart-frame rule.
 */
export function ChartContainer({
  option,
  height = 280,
  className,
  ariaLabel,
  kind = "base",
  resetKey,
}: ChartContainerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const optionRef = useRef(option);
  const lastResetKeyRef = useRef(resetKey);
  const { theme } = useTheme();

  useEffect(() => {
    optionRef.current = option;
  }, [option]);

  useEffect(() => {
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    let chart: echarts.ECharts | null = null;

    (async () => {
      if (kind === "sankey") await registerSankeyChart();
      else if (kind === "geo") await registerGeoMapCharts();
      else registerBaseCharts();
      if (cancelled || !ref.current) return;

      const themeMode = theme === "noc-dark" ? "dark" : "light";
      chart = echarts.init(ref.current, buildEChartsTheme(themeMode), { renderer: "canvas" });
      chartRef.current = chart;
      chart.setOption(optionRef.current);
      ro = new ResizeObserver(() => chart?.resize());
      ro.observe(ref.current);
    })();

    return () => {
      cancelled = true;
      ro?.disconnect();
      chart?.dispose();
      if (chartRef.current === chart) chartRef.current = null;
    };
  }, [theme, kind]);

  useEffect(() => {
    chartRef.current?.setOption(option);
  }, [option]);

  useEffect(() => {
    if (resetKey === undefined || lastResetKeyRef.current === resetKey) return;
    lastResetKeyRef.current = resetKey;
    chartRef.current?.setOption(optionRef.current, { notMerge: true });
  }, [resetKey]);

  return (
    <div
      ref={ref}
      role="img"
      aria-label={ariaLabel ?? "Data chart"}
      className={cn("chart-frame w-full", className)}
      style={{ "--chart-height": `${height}px` } as CSSProperties}
    />
  );
}
