import { useMemo } from "react";
import { AlertTriangle } from "lucide-react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useClockSkew, useHealth } from "@/lib/api/moduleQueries";
import type { HealthPoint } from "@/lib/api/moduleTypes";
import { formatDateTime, formatNumber } from "@/lib/format";
import { ApiError } from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { ChartCard } from "@/components/primitives/ChartCard";
import { ChartContainer } from "@/components/primitives/ChartContainer";
import { DataTableShell } from "@/components/primitives/DataTableShell";
import { KpiCard } from "@/components/primitives/KpiCard";
import { MetricMethodologyBadge } from "@/components/primitives/MetricMethodologyBadge";

function errMsg(error: unknown): string {
  return error instanceof ApiError ? error.hint : "Gagal memuat data. Coba lagi beberapa saat.";
}

const ONE_HOUR_MS = 60 * 60 * 1000;

/** Koreksi wajib: jendela drift backend maksimal 1 jam — clamp otomatis + badge info. */
export function clampSkewWindow(fromIso: string, toIso: string): { from: string; to: string; clamped: boolean } {
  const to = new Date(toIso);
  const from = new Date(fromIso);
  if (Number.isNaN(to.getTime()) || Number.isNaN(from.getTime())) {
    return { from: fromIso, to: toIso, clamped: false };
  }
  if (to.getTime() - from.getTime() <= ONE_HOUR_MS) return { from: fromIso, to: toIso, clamped: false };
  return {
    from: new Date(to.getTime() - ONE_HOUR_MS).toISOString(),
    to: toIso,
    clamped: true,
  };
}

export function SystemHealthPage() {
  const filters = useGlobalFilters();
  const health = useHealth(filters, 200);
  const rows = health.data ?? [];

  const skewWindow = useMemo(() => clampSkewWindow(filters.from, filters.to), [filters.from, filters.to]);
  const skew = useClockSkew(skewWindow.from, skewWindow.to, filters.devid, true);

  const latest = useMemo(() => {
    const m = new Map<string, HealthPoint>();
    for (const r of rows) {
      const prev = m.get(r.devid);
      if (!prev || r.ts > prev.ts) m.set(r.devid, r);
    }
    return [...m.values()];
  }, [rows]);

  const conserveActive = latest.some((r) => r.conserve_mode === 1);
  const maxCps = latest.reduce((a, r) => Math.max(a, r.setup_rate_cps), 0);
  const maxCpu = latest.reduce((a, r) => Math.max(a, r.cpu_pct), 0);

  const option = useMemo(() => buildHealthOption(rows), [rows]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-balance">Kesehatan Perangkat</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground text-pretty">
            CPU, memori, disk, sesi, dan CPS valid dari perf-stat; plus diagnostik drift jam NTP.
          </p>
        </div>
        <MetricMethodologyBadge />
      </div>

      {conserveActive ? (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm" role="alert">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
          <p className="text-pretty">
            <span className="font-semibold">Conserve mode aktif</span> pada minimal satu perangkat. Perangkat membatasi
            sesi baru untuk melindungi memori — periksa CPU/RAM dan sesi pada grafik di bawah.
          </p>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard title="CPS Tertinggi (perf-stat)" value={formatNumber(maxCps)} description="setup_rate_cps dari telemetri perf-stat — bukan count log traffic" status="neutral" />
        <KpiCard
          title="CPU Tertinggi"
          value={`${formatNumber(maxCpu)}%`}
          description="Nilai terbaru tertinggi antarperangkat pada rentang"
          status={maxCpu >= 90 ? "critical" : maxCpu >= 75 ? "warning" : "ok"}
          statusLabel={maxCpu >= 90 ? "Kritis" : maxCpu >= 75 ? "Tinggi" : "Normal"}
        />
        <KpiCard
          title="Conserve Mode"
          value={conserveActive ? "Aktif" : "Nonaktif"}
          description="Berdasarkan baris health terbaru per perangkat"
          status={conserveActive ? "critical" : "ok"}
          statusLabel={conserveActive ? "Perhatian" : "Normal"}
        />
      </div>

      <ChartCard
        title="CPU, Memori, Disk, Sesi & CPS"
        description="Seri terbaru per perangkat ditampilkan bersama; CPS valid eksklusif dari setup_rate_cps."
        isLoading={health.isPending}
        isError={health.isError}
        errorMessage={health.error ? errMsg(health.error) : undefined}
        isEmpty={!health.isPending && rows.length === 0}
        onRetry={() => void health.refetch()}
      >
        <ChartContainer kind="base" option={option} height={320} ariaLabel="Grafik kesehatan perangkat CPU memori disk sesi dan CPS" />
      </ChartCard>

      <ChartCard
        title="Status Terbaru per Perangkat"
        isLoading={health.isPending}
        isError={health.isError}
        errorMessage={health.error ? errMsg(health.error) : undefined}
        isEmpty={!health.isPending && latest.length === 0}
        onRetry={() => void health.refetch()}
      >
        <DataTableShell isEmpty={latest.length === 0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">Perangkat</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">CPU</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">RAM</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Disk</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Sesi</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">CPS</th>
                <th scope="col" className="px-3 py-2 font-medium">Mode</th>
              </tr>
            </thead>
            <tbody>
              {latest.map((r) => (
                <tr key={`${r.devid}-${r.vd}`} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    <span className="font-medium">{r.devname}</span>
                    <span className="block text-xs text-muted-foreground">{r.devid} · {r.vd} · {formatDateTime(r.ts)}</span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.cpu_pct)}%</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.mem_pct)}%</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.disk_pct)}%</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.total_sessions)}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium">{formatNumber(r.setup_rate_cps)}</td>
                  <td className="px-3 py-2">
                    <Badge variant={r.conserve_mode === 1 ? "destructive" : "secondary"}>
                      {r.conserve_mode === 1 ? "Conserve" : "Normal"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      </ChartCard>

      <ChartCard
        title="Diagnostik Drift Jam (NTP Clock Skew)"
        description="Selisih absolut ts − ingest_ts per perangkat dari log mentah."
        isLoading={skew.isPending}
        isError={skew.isError}
        errorMessage={skew.error ? errMsg(skew.error) : undefined}
        isEmpty={!skew.isPending && (skew.data?.length ?? 0) === 0}
        onRetry={() => void skew.refetch()}
        action={
          skewWindow.clamped ? (
            <Badge variant="outline" role="status">
              Jendela drift dibatasi 1 jam terakhir (guardrail ClickHouse)
            </Badge>
          ) : undefined
        }
      >
        {skewWindow.clamped ? (
          <p className="mb-3 text-xs text-muted-foreground" role="note">
            Rentang global melebihi 1 jam, sehingga panel drift otomatis memakai 1 jam terakhir dari titik akhir
            rentang terpilih. Persempit rentang global bila perlu drift spesifik.
          </p>
        ) : null}
        <DataTableShell isEmpty={(skew.data?.length ?? 0) === 0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">Perangkat</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">p95 |drift| (dtk)</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Maks |drift| (dtk)</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Rata-rata bertanda (dtk)</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Sampel</th>
                <th scope="col" className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {(skew.data ?? []).map((r) => {
                const bad = r.p95_abs_skew_sec > 5 || r.max_abs_skew_sec > 5;
                return (
                  <tr key={r.devid} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">{r.devid}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.p95_abs_skew_sec)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.max_abs_skew_sec)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.avg_signed_skew_sec)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.samples)}</td>
                    <td className="px-3 py-2">
                      <Badge variant={bad ? "destructive" : "secondary"}>{bad ? "Drift > 5 dtk" : "Normal"}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DataTableShell>
      </ChartCard>
    </div>
  );
}

function buildHealthOption(rows: HealthPoint[]): Record<string, unknown> {
  const latestByDevice = new Map<string, HealthPoint[]>();
  for (const r of rows) {
    const arr = latestByDevice.get(r.devid) ?? [];
    arr.push(r);
    latestByDevice.set(r.devid, arr);
  }
  const series: Record<string, unknown>[] = [];
  for (const [devid, points] of latestByDevice) {
    const sorted = [...points].sort((a, b) => a.ts.localeCompare(b.ts));
    series.push({
      name: `${devid} CPU%`,
      type: "line",
      smooth: true,
      data: sorted.map((r) => [new Date(r.ts).getTime(), r.cpu_pct]),
    });
    series.push({
      name: `${devid} CPS`,
      type: "line",
      smooth: true,
      yAxisIndex: 1,
      data: sorted.map((r) => [new Date(r.ts).getTime(), r.setup_rate_cps]),
    });
  }
  return {
    tooltip: { trigger: "axis" },
    legend: { type: "scroll" },
    grid: { left: 48, right: 48, top: 44, bottom: 28 },
    xAxis: {
      type: "time",
      axisLabel: { formatter: (v: number) => new Date(v).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) },
    },
    yAxis: [
      { type: "value", name: "%", max: 100 },
      { type: "value", name: "CPS" },
    ],
    series,
  } as Record<string, unknown>;
}
