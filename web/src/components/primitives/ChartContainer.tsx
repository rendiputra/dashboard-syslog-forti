import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { LineChart, BarChart } from "echarts/charts";
import { GridComponent, TooltipComponent, LegendComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { useTheme } from "@/providers/ThemeProvider";
import { cn } from "@/lib/utils";

// Registrasi modular (guideline bundle): hanya jenis yang dirender Fase 4.
// Sankey/Map didaftarkan di Fase 5 bersama halamannya.
echarts.use([LineChart, BarChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer]);

interface ChartContainerProps {
  option: Record<string, unknown>;
  height?: number;
  className?: string;
  /** Label aksesibel untuk grafik (canvas tidak terbaca screen-reader). */
  ariaLabel?: string;
}

/** Wrapper ECharts responsif (ResizeObserver) + tema mengikuti ThemeProvider. */
export function ChartContainer({ option, height = 280, className, ariaLabel }: ChartContainerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const { theme } = useTheme();

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, theme === "noc-dark" ? "dark" : undefined, { renderer: "canvas" });
    chartRef.current = chart;
    chart.setOption(option);

    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
    // Option & tema memicu render ulang; ResizeObserver menangani ukuran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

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
