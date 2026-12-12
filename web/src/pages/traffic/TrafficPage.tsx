import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Filter } from "lucide-react";
import { useAuth } from "@/providers/AuthProvider";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import {
  useBandwidth,
  useDestinations,
  usePolicies,
  useSankey,
  useServices,
  useTalkers,
} from "@/lib/api/moduleQueries";
import type { BandwidthRow } from "@/lib/api/moduleTypes";
import { formatBytes, formatDateTime, formatNumber } from "@/lib/format";
import { ApiError } from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ChartCard } from "@/components/primitives/ChartCard";
import { ChartContainer } from "@/components/primitives/ChartContainer";
import { CopyableMono } from "@/components/primitives/CopyableMono";
import { DataTableShell } from "@/components/primitives/DataTableShell";
import { MetricMethodologyBadge } from "@/components/primitives/MetricMethodologyBadge";
import { SankeyChart } from "@/components/charts/SankeyChart";

function errMsg(error: unknown): string {
  return error instanceof ApiError ? error.hint : "Gagal memuat data. Coba lagi beberapa saat.";
}

function BandwidthTrend({ rows }: { rows: BandwidthRow[] }) {
  const option = useMemo(() => {
    const sorted = [...rows].sort((a, b) => a.bucket.localeCompare(b.bucket));
    return {
      tooltip: { trigger: "axis" },
      legend: { data: ["Kirim (sent)", "Terima (received)", "Total"] },
      grid: { left: 56, right: 16, top: 36, bottom: 28 },
      xAxis: {
        type: "time",
        axisLabel: { formatter: (v: number) => new Date(v).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) },
      },
      yAxis: {
        type: "value",
        axisLabel: { formatter: (v: number) => formatBytes(v) },
      },
      series: [
        {
          name: "Kirim (sent)",
          type: "line",
          smooth: true,
          areaStyle: { opacity: 0.25 },
          data: sorted.map((r) => [new Date(r.bucket).getTime(), r.sent_bytes]),
        },
        {
          name: "Terima (received)",
          type: "line",
          smooth: true,
          areaStyle: { opacity: 0.15 },
          data: sorted.map((r) => [new Date(r.bucket).getTime(), r.rcvd_bytes]),
        },
        {
          name: "Total",
          type: "line",
          smooth: true,
          data: sorted.map((r) => [new Date(r.bucket).getTime(), r.sent_bytes + r.rcvd_bytes]),
        },
      ],
    } as Record<string, unknown>;
  }, [rows]);

  return <ChartContainer kind="base" option={option} height={280} ariaLabel="Tren volume trafik kirim dan terima per menit" />;
}

export function TrafficPage() {
  const filters = useGlobalFilters();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canPivot = user?.role === "admin" || user?.role === "network_engineer";
  const [groupBy, setGroupBy] = useState<"" | "vwlname">("");
  const [zeroHitOnly, setZeroHitOnly] = useState(false);

  const bandwidth = useBandwidth(filters, groupBy || undefined);
  const talkers = useTalkers(filters, 20);
  const destinations = useDestinations(filters, 20);
  const services = useServices(filters, 20);
  const sankey = useSankey(filters, 50);
  const policies = usePolicies(filters, 100);

  const retryAll = () => void queryClient.invalidateQueries();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-balance">Traffic &amp; Endpoint Tracing</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground text-pretty">
            Volume per menit, talker teratas dengan deteksi scan, tujuan, layanan, alur Sankey, dan higienitas policy.
          </p>
        </div>
        <MetricMethodologyBadge />
      </div>

      <ChartCard
        title="Volume & Accounting Bandwidth"
        description="Bytes per menit dari agg_traffic_bandwidth_1m (eff_sentbyte/eff_rcvdbyte). Breakdown SD-WAN memakai group_by=vwlname."
        isLoading={bandwidth.isPending}
        isError={bandwidth.isError}
        errorMessage={bandwidth.error ? errMsg(bandwidth.error) : undefined}
        isEmpty={!bandwidth.isPending && (bandwidth.data?.length ?? 0) === 0}
        onRetry={() => void bandwidth.refetch()}
        action={
          <div className="flex items-center gap-2">
            <Label htmlFor="bw-group" className="text-xs">Kelompokan per</Label>
            <select
              id="bw-group"
              aria-label="Kelompokkan bandwidth per"
              className="h-8 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as "" | "vwlname")}
            >
              <option value="">Waktu (semua)</option>
              <option value="vwlname">SD-WAN (vwlname)</option>
            </select>
          </div>
        }
      >
        <BandwidthTrend rows={bandwidth.data ?? []} />
        {groupBy === "vwlname" && (bandwidth.data?.length ?? 0) > 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {bandwidth.data?.length} titik per vwlname; total baris dapat melebihi satu deret waktu karena pengelompokan.
          </p>
        ) : null}
      </ChartCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title="Top Talkers & Deteksi Scan"
          description="Diurutkan sent_bytes terbesar. Indikator scan aktif bila uniq_dst_ips atau uniq_dst_ports ≥ 50."
          isLoading={talkers.isPending}
          isError={talkers.isError}
          errorMessage={talkers.error ? errMsg(talkers.error) : undefined}
          isEmpty={!talkers.isPending && (talkers.data?.length ?? 0) === 0}
          onRetry={() => void talkers.refetch()}
        >
          <DataTableShell isEmpty={(talkers.data?.length ?? 0) === 0}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="px-3 py-2 font-medium">Sumber</th>
                  <th scope="col" className="px-3 py-2 font-medium">Aplikasi</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Unik DST IP</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Unik Port</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Volume</th>
                </tr>
              </thead>
              <tbody>
                {(talkers.data ?? []).map((t, i) => (
                  <tr key={`${t.srcip}-${t.user}-${t.app}-${i}`} className="border-b last:border-0">
                    <td className="px-3 py-2">
                      <span className="flex flex-wrap items-center gap-2">
                        <CopyableMono value={t.srcip} label="IP sumber" />
                        {t.scan_suspected ? (
                          <Badge variant="destructive"><AlertTriangle className="h-3 w-3" aria-hidden="true" /> Dugaan scan</Badge>
                        ) : null}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {t.user || "tanpa user"} · {t.devid}/{t.vd}
                      </span>
                      {canPivot ? (
                        <Link
                          to={`/traffic/endpoint-trace?ip=${encodeURIComponent(t.srcip)}`}
                          className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                        >
                          Lacak endpoint <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-medium">{t.app || "—"}</span>
                      <span className="block text-xs text-muted-foreground">{t.appcat} · risiko {t.apprisk || "—"}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatNumber(t.uniq_dst_ips)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatNumber(t.uniq_dst_ports)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatBytes(t.sent_bytes + t.rcvd_bytes)}
                      <span className="block text-xs text-muted-foreground">{formatNumber(t.closed_cnt)} sesi selesai</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        </ChartCard>

        <ChartCard
          title="Top Destinations"
          description="Tujuan teratas dengan negara ISO dan kota bila GeoIP tersedia."
          isLoading={destinations.isPending}
          isError={destinations.isError}
          errorMessage={destinations.error ? errMsg(destinations.error) : undefined}
          isEmpty={!destinations.isPending && (destinations.data?.length ?? 0) === 0}
          onRetry={() => void destinations.refetch()}
        >
          <DataTableShell isEmpty={(destinations.data?.length ?? 0) === 0}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="px-3 py-2 font-medium">Tujuan</th>
                  <th scope="col" className="px-3 py-2 font-medium">Layanan</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Dari (unik)</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Volume</th>
                </tr>
              </thead>
              <tbody>
                {(destinations.data ?? []).map((d, i) => (
                  <tr key={`${d.dstip}-${d.dhost}-${i}`} className="border-b last:border-0">
                    <td className="px-3 py-2">
                      <CopyableMono value={d.dstip} label="IP tujuan" />
                      <span className="block text-xs text-muted-foreground">
                        {d.dhost || "tanpa nama host"} · {d.dstcountry}
                        {d.iso2 ? <Badge variant="outline" className="ml-2">{d.iso2}</Badge> : null}
                        {d.city ? <span className="ml-2">{d.city.city}, {d.city.country}</span> : null}
                      </span>
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {d.service} <span className="text-muted-foreground">:{d.dstport}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatNumber(d.uniq_src_ips)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatBytes(d.sent_bytes + d.rcvd_bytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        </ChartCard>
      </div>

      <ChartCard
        title="Top Services & Applications"
        description="Layanan, aplikasi, dan risiko teratas pada rentang terpilih."
        isLoading={services.isPending}
        isError={services.isError}
        errorMessage={services.error ? errMsg(services.error) : undefined}
        isEmpty={!services.isPending && (services.data?.length ?? 0) === 0}
        onRetry={() => void services.refetch()}
      >
        <ServicesBar rows={services.data ?? []} />
      </ChartCard>

      <ChartCard
        title="Alur Trafik (Sankey)"
        description="Antarmuka sumber → kategori aplikasi → tujuan/vwlname → aksi. Graf disanitasi dari self-loop/siklus."
        isLoading={sankey.isPending}
        isError={sankey.isError}
        errorMessage={sankey.error ? errMsg(sankey.error) : undefined}
        isEmpty={!sankey.isPending && (sankey.data?.links.length ?? 0) === 0}
        onRetry={() => void sankey.refetch()}
      >
        {sankey.data ? <SankeyChart data={sankey.data} /> : null}
        {sankey.data && sankey.data.links.length > 0 ? (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1">
              Tabel ringkasan alur ({sankey.data.links.length} tautan)
            </summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-sm">
                <tbody>
                  {sankey.data.links.slice(0, 30).map((l, i) => (
                    <tr key={i} className="border-b last:border-0">
                      <td className="px-3 py-1.5">{l.source}</td>
                      <td className="px-3 py-1.5" aria-hidden="true">→</td>
                      <td className="px-3 py-1.5">{l.target}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{formatBytes(l.value_bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ) : null}
      </ChartCard>

      <ChartCard
        title="Efektivitas Policy & Higiene Rule"
        description="Hit policy 1 jam dari rollup; policy tanpa hit ditandai zero-hit."
        isLoading={policies.isPending}
        isError={policies.isError}
        errorMessage={policies.error ? errMsg(policies.error) : undefined}
        isEmpty={!policies.isPending && filteredPolicies(policies.data ?? [], zeroHitOnly).length === 0}
        emptyMessage={zeroHitOnly ? "Tidak ada policy zero-hit pada filter ini." : undefined}
        onRetry={() => void policies.refetch()}
        action={
          <div className="flex items-center gap-2">
            <Checkbox
              id="zero-hit-only"
              checked={zeroHitOnly}
              onCheckedChange={(v) => setZeroHitOnly(v === true)}
              aria-label="Tampilkan hanya policy zero-hit"
            />
            <Label htmlFor="zero-hit-only" className="cursor-pointer text-sm">
              <Filter className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
              Zero-Hit Policies Only
            </Label>
          </div>
        }
      >
        <DataTableShell isEmpty={filteredPolicies(policies.data ?? [], zeroHitOnly).length === 0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">Policy</th>
                <th scope="col" className="px-3 py-2 font-medium">Arah</th>
                <th scope="col" className="px-3 py-2 font-medium">Status</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Hit</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Volume</th>
              </tr>
            </thead>
            <tbody>
              {filteredPolicies(policies.data ?? [], zeroHitOnly).map((p, i) => (
                <tr key={`${p.devid}-${p.policyid}-${i}`} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    <span className="font-medium">{p.policyname || `Policy ${p.policyid}`}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      #{p.policyid} · {p.devid}/{p.vd}
                    </span>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{p.srcintf || "—"} → {p.dstintf || "—"}</td>
                  <td className="px-3 py-2">
                    <Badge variant={p.zero_hit ? "outline" : "secondary"}>{p.zero_hit ? "Zero-hit" : p.status || "aktif"}</Badge>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium">{formatNumber(p.hit_count)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatBytes(p.total_bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      </ChartCard>

      <p className="text-xs text-muted-foreground">
        Terakhir diperbarui {formatDateTime(new Date().toISOString())}.{" "}
        <button type="button" className="underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" onClick={retryAll}>
          Muat ulang semua panel
        </button>
      </p>
    </div>
  );
}

export function filteredPolicies<T extends { zero_hit: boolean; hit_count: number }>(rows: T[], zeroHitOnly: boolean): T[] {
  if (!zeroHitOnly) return rows;
  return rows.filter((r) => r.zero_hit || r.hit_count === 0);
}

function ServicesBar({ rows }: { rows: import("@/lib/api/moduleTypes").ServiceRow[] }) {
  const option = useMemo(() => {
    const top = [...rows]
      .sort((a, b) => b.sent_bytes + b.rcvd_bytes - (a.sent_bytes + a.rcvd_bytes))
      .slice(0, 12)
      .reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 150, right: 24, top: 16, bottom: 28 },
      xAxis: { type: "value", axisLabel: { formatter: (v: number) => formatBytes(v) } },
      yAxis: {
        type: "category",
        data: top.map((r) => `${r.service || r.app || "—"}:${r.dstport}`),
        axisLabel: { width: 140, overflow: "truncate" },
      },
      series: [
        {
          name: "Volume",
          type: "bar",
          data: top.map((r) => r.sent_bytes + r.rcvd_bytes),
          itemStyle: { borderRadius: [0, 4, 4, 0] },
        },
      ],
    } as Record<string, unknown>;
  }, [rows]);

  return (
    <div className="space-y-4">
      <ChartContainer kind="base" option={option} height={280} ariaLabel="Bar horizontal layanan teratas berdasarkan volume" />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="px-3 py-2 font-medium">Layanan / Aplikasi</th>
              <th scope="col" className="px-3 py-2 font-medium">Kategori</th>
              <th scope="col" className="px-3 py-2 font-medium">Risiko</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Port</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Volume</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 15).map((r, i) => (
              <tr key={i} className="border-b last:border-0">
                <td className="px-3 py-2">
                  <span className="font-medium">{r.service}</span>
                  <span className="block text-xs text-muted-foreground">{r.app}</span>
                </td>
                <td className="px-3 py-2">{r.appcat || "—"}</td>
                <td className="px-3 py-2">
                  <Badge variant={r.apprisk === "high" || r.apprisk === "critical" ? "destructive" : r.apprisk === "medium" ? "outline" : "secondary"}>
                    {r.apprisk || "—"}
                  </Badge>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{r.dstport}/{r.proto}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatBytes(r.sent_bytes + r.rcvd_bytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function zeroHitOnlyPolicies<T extends { zero_hit: boolean }>(rows: T[]): T[] {
  return rows.filter((r) => r.zero_hit);
}
