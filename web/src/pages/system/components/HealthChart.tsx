import { useMemo } from "react";
import type { HealthPoint } from "@/lib/api/moduleTypes";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { ChartTableData } from "@/components/primitives/ChartCard";
import { ChartContainer } from "@/components/primitives/ChartContainer";

function formatClock(value: number): string {
  return new Date(value).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

export function buildHealthOption(rows: HealthPoint[]): Record<string, unknown> {
  const byDevice = new Map<string, HealthPoint[]>();
  for (const row of rows) {
    const key = `${row.devid}/${row.vd}`;
    const points = byDevice.get(key) ?? [];
    points.push(row);
    byDevice.set(key, points);
  }
  const series: Record<string, unknown>[] = [];
  for (const [key, points] of byDevice) {
    const sorted = [...points].sort((left, right) => left.ts.localeCompare(right.ts));
    const label = sorted[0]?.devname ? `${sorted[0].devname} (${key})` : key;
    const toXY = (pick: (row: HealthPoint) => number) =>
      sorted.map((row) => [new Date(row.ts).getTime(), pick(row)] as [number, number]);
    series.push(
      { name: `${label} CPU (%)`, type: "line", smooth: true, yAxisIndex: 0, data: toXY((row) => row.cpu_pct) },
      { name: `${label} Memory (%)`, type: "line", smooth: true, yAxisIndex: 0, data: toXY((row) => row.mem_pct) },
      { name: `${label} Disk (%)`, type: "line", smooth: true, yAxisIndex: 0, data: toXY((row) => row.disk_pct) },
      { name: `${label} Sessions`, type: "line", smooth: true, yAxisIndex: 2, data: toXY((row) => row.total_sessions) },
      {
        name: `${label} CPS (setup_rate_cps)`,
        type: "line",
        smooth: true,
        yAxisIndex: 1,
        data: toXY((row) => row.setup_rate_cps),
      },
    );
  }
  return {
    tooltip: { trigger: "axis" },
    legend: { type: "scroll" },
    grid: { left: 56, right: 64, top: 44, bottom: 28 },
    xAxis: {
      type: "time",
      axisLabel: { formatter: (value: number) => formatClock(value) },
    },
    yAxis: [
      { type: "value", name: "%", max: 100 },
      { type: "value", name: "CPS" },
      { type: "value", name: "Sessions" },
    ],
    series,
  };
}

export function buildHealthTableData(rows: HealthPoint[]): ChartTableData {
  const sorted = [...rows].sort(
    (left, right) =>
      left.ts.localeCompare(right.ts) ||
      left.devid.localeCompare(right.devid) ||
      left.vd.localeCompare(right.vd),
  );
  return {
    columns: [
      { key: "time", label: "Time" },
      { key: "device", label: "Device / VDOM" },
      { key: "cpu", label: "CPU (%)", align: "right" },
      { key: "memory", label: "Memory (%)", align: "right" },
      { key: "disk", label: "Disk (%)", align: "right" },
      { key: "sessions", label: "Sessions", align: "right" },
      { key: "cps", label: "CPS (setup_rate_cps)", align: "right" },
      { key: "mode", label: "Mode" },
    ],
    rows: sorted.map((row) => ({
      time: formatDateTime(row.ts),
      device: `${row.devid}/${row.vd}`,
      cpu: formatNumber(row.cpu_pct),
      memory: formatNumber(row.mem_pct),
      disk: formatNumber(row.disk_pct),
      sessions: formatNumber(row.total_sessions),
      cps: formatNumber(row.setup_rate_cps),
      mode: row.conserve_mode === 1 ? "Conserve mode" : "Normal",
    })),
  };
}

export function HealthTrendChart({ rows }: { rows: HealthPoint[] }) {
  const option = useMemo(() => buildHealthOption(rows), [rows]);
  return (
    <ChartContainer
      kind="base"
      option={option}
      height={340}
      ariaLabel="Device health time series for CPU, memory, disk, sessions, and CPS"
    />
  );
}
