import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, Gauge, MonitorSmartphone, RefreshCw, ServerCog } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { ExecutiveOverview as ExecutiveData } from "@/lib/api/types";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { formatBytes, formatCompact, formatNumber } from "@/lib/format";
import { KpiCard } from "@/components/primitives/KpiCard";
import { ChartCard } from "@/components/primitives/ChartCard";
import { MetricMethodologyBadge } from "@/components/primitives/MetricMethodologyBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

function peakUtilization(data: ExecutiveData): number | null {
  let best: number | null = null;
  for (const i of data.wan_interfaces) {
    const v = i.peak_utilization_pct ?? i.utilization_pct;
    if (v !== null && (best === null || v > best)) best = v;
  }
  return best;
}

export function ExecutiveOverviewPage() {
  const filters = useGlobalFilters();
  const params: Record<string, string> = { from: filters.from, to: filters.to };
  if (filters.devid) params.devid = filters.devid;
  if (filters.vd) params.vd = filters.vd;

  const query = useQuery({
    queryKey: ["executive-overview", filters.from, filters.to, filters.devid, filters.vd],
    queryFn: ({ signal }) => api.get<ExecutiveData>("/executive/overview", params, signal),
    refetchInterval: filters.effectiveRefreshSeconds > 0 ? filters.effectiveRefreshSeconds * 1000 : false,
    staleTime: 15_000,
  });

  const data = query.data;

  if (query.isPending) {
    return (
      <div className="space-y-6" aria-busy="true">
        <h1 className="text-2xl font-bold tracking-tight text-balance">Ringkasan Eksekutif</h1>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
        <p className="text-sm text-muted-foreground" role="status">
          Memuat ringkasan…
        </p>
      </div>
    );
  }

  if (query.isError || !data) {
    const message =
      query.error instanceof ApiError
        ? query.error.hint
        : "Gagal memuat ringkasan eksekutif. Periksa koneksi ke fgt-api lalu coba lagi.";
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold tracking-tight">Ringkasan Eksekutif</h1>
        <ChartCard title="Ringkasan tidak tersedia" isError errorMessage={message} onRetry={() => void query.refetch()}>
          <span />
        </ChartCard>
      </div>
    );
  }

  const peak = peakUtilization(data);
  const threatStatus = data.threats_high_critical > 0 ? "critical" as const : "ok" as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-balance">Ringkasan Eksekutif</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kesehatan jaringan, keamanan, dan SD-WAN pada rentang terpilih. Klik kartu untuk detail di menu Engineer.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <MetricMethodologyBadge />
          <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()} aria-label="Muat ulang ringkasan">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Muat ulang
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          title="Perangkat Aktif"
          value={formatNumber(data.active_devices)}
          description={`${formatNumber(data.active_device_vdoms.length)} VDOM terdeteksi dari telemetri perangkat`}
          status="ok"
          statusLabel={data.active_devices > 0 ? "Terhubung" : "Tidak ada data"}
          icon={<ServerCog className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        />
        <KpiCard
          title="Total Volume Traffic"
          value={formatBytes(data.total_bytes)}
          description={`Kirim ${formatBytes(data.total_sent_bytes)} · Terima ${formatBytes(data.total_rcvd_bytes)} (accounting syslog)`}
          icon={<Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        />
        <KpiCard
          title="Utilisasi WAN Puncak"
          value={peak === null ? "—" : `${peak.toFixed(1).replace(".", ",")}%`}
          description={
            peak === null
              ? "Kapasitas WAN belum terisi pada metadata interface"
              : `Kapasitas terpasang dibandingkan maks(tx, rx) per menit; ${formatNumber(data.wan_interfaces.length)} antarmuka terukur`
          }
          status={peak !== null && peak > 100 ? "critical" : peak !== null && peak >= 80 ? "warning" : "ok"}
          statusLabel={peak === null ? "Belum terukur" : peak > 100 ? "Melebihi kapasitas" : peak >= 80 ? "Hampir penuh" : "Normal"}
          icon={<Gauge className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        />
        <KpiCard
          title="Ancaman Tinggi & Kritis"
          value={formatNumber(data.threats_high_critical)}
          description="Event UTM severity high/critical pada rentang terpilih"
          status={threatStatus}
          statusLabel={data.threats_high_critical > 0 ? "Perlu perhatian" : "Tidak ada"}
          icon={<AlertTriangle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        />
        <KpiCard
          title="Status SD-WAN"
          value={`${formatNumber(data.sdwan.healthchecks.length)} healthcheck`}
          description={
            data.sdwan.healthchecks.length > 0
              ? data.sdwan.healthchecks
                  .map((h) => `${h.healthcheck}: ${h.status} (${h.latency_ms}ms)`)
                  .join(" · ")
              : "Belum ada data SLA pada rentang terpilih"
          }
          status={data.sdwan.healthchecks.some((h) => h.status !== "up") ? "warning" : "ok"}
          statusLabel={data.sdwan.healthchecks.length === 0 ? "Tidak ada data" : "Terpantau"}
          icon={<MonitorSmartphone className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        />
        <KpiCard
          title="Perubahan Konfigurasi"
          value={formatNumber(data.config_changes_non_system)}
          description="Perubahan non-sistem (admin manusia) pada rentang terpilih"
          status={data.config_changes_non_system > 20 ? "warning" : "neutral"}
          statusLabel={data.conserve_mode_active ? "Conserve mode aktif" : "Perangkat normal"}
          icon={<Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        />
      </div>

      <ChartCard
        title="Kapasitas & Utilisasi WAN"
        description={`GeoIP kota ${data.geoip_city_available ? "tersedia" : "belum tersedia (koordinat kota disembunyikan)"}`}
        isEmpty={data.wan_interfaces.length === 0}
        emptyMessage="Tidak ada antarmuka WAN terukur pada rentang ini. Isi kapasitas di Metadata Jaringan (admin) untuk melihat utilisasi."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-medium">Antarmuka / Label</th>
                <th scope="col" className="py-2 pr-4 font-medium">Perangkat</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">TX</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">RX</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">Kapasitas</th>
                <th scope="col" className="py-2 text-right font-medium">Utilisasi</th>
              </tr>
            </thead>
            <tbody>
              {data.wan_interfaces.map((i) => (
                <tr key={`${i.devid}/${i.vd}/${i.interface_name}`} className="border-b last:border-0">
                  <td className="py-2 pr-4">
                    <span className="font-medium">{i.display_label || i.interface_name}</span>
                    <span className="block text-xs text-muted-foreground">{i.interface_name}</span>
                  </td>
                  <td className="py-2 pr-4 tabular-nums">{i.devid} / {i.vd}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatCompact(i.tx_mbps)} Mbps</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatCompact(i.rx_mbps)} Mbps</td>
                  <td className="py-2 pr-4 text-right tabular-nums">
                    {i.capacity_mbps === null ? "—" : `${formatNumber(i.capacity_mbps)} Mbps`}
                  </td>
                  <td className="py-2 text-right tabular-nums font-medium">
                    {i.utilization_pct === null ? "—" : `${i.utilization_pct.toFixed(1).replace(".", ",")}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>

      <p className="text-xs text-muted-foreground text-pretty" role="note">
        {data.calculation_note}
      </p>
    </div>
  );
}
