import { useMemo, useState } from "react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useSdwanSeries } from "@/lib/api/moduleQueries";
import type { SdwanPoint } from "@/lib/api/moduleTypes";
import { formatDateTime, formatNumber } from "@/lib/format";
import { ApiError } from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { ChartCard } from "@/components/primitives/ChartCard";
import { ChartContainer } from "@/components/primitives/ChartContainer";
import { KpiCard } from "@/components/primitives/KpiCard";

function errMsg(error: unknown): string {
  return error instanceof ApiError ? error.hint : "Gagal memuat data. Coba lagi beberapa saat.";
}

export function SdwanPage() {
  const filters = useGlobalFilters();
  const query = useSdwanSeries(filters, 500);
  const rows = query.data ?? [];

  const healthchecks = useMemo(
    () => [...new Set(rows.map((r) => r.healthcheck).filter(Boolean))].sort(),
    [rows],
  );
  const interfaces = useMemo(
    () => [...new Set(rows.map((r) => r.interface).filter(Boolean))].sort(),
    [rows],
  );

  const [hc, setHc] = useState<string>("");
  const [iface, setIface] = useState<string>("");

  const filtered = useMemo(
    () =>
      rows.filter(
        (r) => (!hc || r.healthcheck === hc) && (!iface || r.interface === iface),
      ),
    [rows, hc, iface],
  );

  const option = useMemo(() => buildOption(filtered), [filtered]);

  const lastByKey = useMemo(() => {
    const m = new Map<string, SdwanPoint>();
    for (const r of rows) m.set(`${r.healthcheck}/${r.interface}`, r);
    return [...m.values()];
  }, [rows]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-balance">SD-WAN &amp; SLA ISP</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground text-pretty">
          Latency, jitter, dan packet loss per healthcheck/antarmuka beserta status terakhir dan timeline failover.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard title="Healthcheck Terpantau" value={formatNumber(healthchecks.length)} description="Jumlah healthcheck unik pada rentang" status="neutral" />
        <KpiCard title="Titik Seri" value={formatNumber(filtered.length)} description="Baris setelah selector aktif" status="neutral" />
        <KpiCard
          title="Status Terakhir"
          value={lastByKey.length === 0 ? "—" : lastByKey.every((r) => r.status === "up") ? "Semua up" : "Ada tidak-up"}
          description={lastByKey.map((r) => `${r.healthcheck}: ${r.status}`).join(" · ") || "Belum ada data"}
          status={lastByKey.length > 0 && lastByKey.every((r) => r.status === "up") ? "ok" : lastByKey.length ? "warning" : "neutral"}
          statusLabel={lastByKey.length === 0 ? "Tidak ada data" : undefined}
        />
      </div>

      <ChartCard
        title="Latency, Jitter & Packet Loss"
        description="Dua aksis: ms (latency/jitter) dan % (packet loss). Pilih healthcheck/antarmuka untuk memperkecil deret."
        isLoading={query.isPending}
        isError={query.isError}
        errorMessage={query.error ? errMsg(query.error) : undefined}
        isEmpty={!query.isPending && filtered.length === 0}
        onRetry={() => void query.refetch()}
        action={
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="sdwan-hc">Healthcheck</Label>
              <select
                id="sdwan-hc"
                aria-label="Pilih healthcheck"
                className="h-8 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={hc}
                onChange={(e) => setHc(e.target.value)}
              >
                <option value="">Semua</option>
                {healthchecks.map((h) => (
                  <option key={h} value={h}>{h}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sdwan-iface">Antarmuka</Label>
              <select
                id="sdwan-iface"
                aria-label="Pilih antarmuka"
                className="h-8 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={iface}
                onChange={(e) => setIface(e.target.value)}
              >
                <option value="">Semua</option>
                {interfaces.map((i) => (
                  <option key={i} value={i}>{i}</option>
                ))}
              </select>
            </div>
          </div>
        }
      >
        <ChartContainer kind="base" option={option} height={320} ariaLabel="Grafik latency jitter dan packet loss SD-WAN terhadap waktu" />
      </ChartCard>

      <ChartCard
        title="Status Terakhir per Healthcheck"
        isLoading={query.isPending}
        isError={query.isError}
        errorMessage={query.error ? errMsg(query.error) : undefined}
        isEmpty={!query.isPending && lastByKey.length === 0}
        onRetry={() => void query.refetch()}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">Healthcheck</th>
                <th scope="col" className="px-3 py-2 font-medium">Antarmuka</th>
                <th scope="col" className="px-3 py-2 font-medium">Status</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Latency (ms)</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Jitter (ms)</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Loss (%)</th>
                <th scope="col" className="px-3 py-2 font-medium">Terakhir</th>
              </tr>
            </thead>
            <tbody>
              {lastByKey.map((r, i) => (
                <tr key={`${r.healthcheck}-${r.interface}-${i}`} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{r.healthcheck}</td>
                  <td className="px-3 py-2">{r.interface}</td>
                  <td className="px-3 py-2">
                    <Badge variant={r.status === "up" ? "secondary" : "destructive"}>{r.status}</Badge>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.latency_ms)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.jitter_ms)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.packetloss_pc)}</td>
                  <td className="px-3 py-2 text-xs tabular-nums">{formatDateTime(r.ts)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>

      <ChartCard
        title="Timeline Status / Failover"
        description="Perubahan status yang tercatat pada rentang terpilih (terbaru di atas)."
        isLoading={query.isPending}
        isError={query.isError}
        errorMessage={query.error ? errMsg(query.error) : undefined}
        isEmpty={!query.isPending && filtered.length === 0}
        onRetry={() => void query.refetch()}
      >
        <ol className="space-y-2">
          {[...filtered].reverse().slice(0, 30).map((r, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="tabular-nums text-xs text-muted-foreground">{formatDateTime(r.ts)}</span>
              <Badge variant={r.status === "up" ? "secondary" : "destructive"}>{r.status}</Badge>
              <span>{r.healthcheck} · {r.interface}</span>
              <span className="text-xs text-muted-foreground">
                {r.latency_ms}ms · jitter {r.jitter_ms}ms · loss {r.packetloss_pc}%
              </span>
            </li>
          ))}
        </ol>
      </ChartCard>
    </div>
  );
}

function buildOption(rows: SdwanPoint[]): Record<string, unknown> {
  const sorted = [...rows].sort((a, b) => a.ts.localeCompare(b.ts));
  const toXY = (pick: (r: SdwanPoint) => number) =>
    sorted.map((r) => [new Date(r.ts).getTime(), pick(r)] as [number, number]);
  return {
    tooltip: { trigger: "axis" },
    legend: { data: ["Latency (ms)", "Jitter (ms)", "Packet loss (%)"] },
    grid: { left: 48, right: 48, top: 36, bottom: 28 },
    xAxis: {
      type: "time",
      axisLabel: { formatter: (v: number) => new Date(v).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) },
    },
    yAxis: [
      { type: "value", name: "ms" },
      { type: "value", name: "%", axisLabel: { formatter: "{value}%" } },
    ],
    series: [
      { name: "Latency (ms)", type: "line", smooth: true, data: toXY((r) => r.latency_ms) },
      { name: "Jitter (ms)", type: "line", smooth: true, data: toXY((r) => r.jitter_ms) },
      { name: "Packet loss (%)", type: "line", smooth: true, yAxisIndex: 1, data: toXY((r) => r.packetloss_pc) },
    ],
  } as Record<string, unknown>;
}
