import { useMemo } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { ServiceRow } from "@/lib/api/moduleTypes";
import { formatBytes } from "@/lib/format";
import { ChartCard, type ChartTableData } from "@/components/primitives/ChartCard";
import { ChartContainer } from "@/components/primitives/ChartContainer";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { emptyGuidance, riskPresentation } from "../traffic-utils";

interface ServicesPanelProps {
  filters: GlobalFilters;
  query: UseQueryResult<ServiceRow[]>;
}

export interface AggregatedServiceRow {
  key: string;
  service: string;
  app: string;
  appcat: string;
  apprisk: string;
  dstport: number;
  proto: number;
  sent_bytes: number;
  rcvd_bytes: number;
  closed_cnt: number;
  label: string;
}

const RISK_RANK: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function riskRank(risk: string): number {
  return RISK_RANK[risk.trim().toLowerCase()] ?? 0;
}

function protoLabel(proto: number): string {
  if (proto === 6) return "TCP";
  if (proto === 17) return "UDP";
  return String(proto);
}

function baseServiceLabel(row: AggregatedServiceRow): string {
  const service = row.service.trim();
  const app = row.app.trim();
  const primary = service || app || "Unknown";
  const appLabel = app || "Unknown";
  if (primary.toLowerCase() === appLabel.toLowerCase()) {
    return `${primary}:${row.dstport}`;
  }
  return `${primary}:${row.dstport} · ${appLabel}`;
}

/**
 * Aggregates rows across devices by (service, app, dstport, proto) so the
 * bar chart never shows duplicate labels like four separate "HTTPS:443" bars.
 * Labels are disambiguated with the protocol only if an aggregated label still
 * collides (for example TCP vs UDP on the same port).
 */
export function aggregateServiceRows(rows: ServiceRow[]): AggregatedServiceRow[] {
  const groups = new Map<string, AggregatedServiceRow>();
  for (const row of rows) {
    const service = row.service.trim();
    const app = row.app.trim();
    const appKey = app || "Unknown";
    const key = `${service}\u0000${appKey}\u0000${row.dstport}\u0000${row.proto}`;
    const existing = groups.get(key);
    if (existing) {
      existing.sent_bytes += row.sent_bytes;
      existing.rcvd_bytes += row.rcvd_bytes;
      existing.closed_cnt += row.closed_cnt;
      if (riskRank(row.apprisk) > riskRank(existing.apprisk)) existing.apprisk = row.apprisk;
      if (!existing.appcat && row.appcat) existing.appcat = row.appcat;
    } else {
      groups.set(key, {
        key,
        service,
        app,
        appcat: row.appcat,
        apprisk: row.apprisk,
        dstport: row.dstport,
        proto: row.proto,
        sent_bytes: row.sent_bytes,
        rcvd_bytes: row.rcvd_bytes,
        closed_cnt: row.closed_cnt,
        label: "",
      });
    }
  }
  const aggregated = [...groups.values()];
  const baseLabels = aggregated.map((row) => baseServiceLabel(row));
  const counts = new Map<string, number>();
  for (const label of baseLabels) counts.set(label, (counts.get(label) ?? 0) + 1);
  aggregated.forEach((row, index) => {
    const base = baseLabels[index] ?? baseServiceLabel(row);
    row.label = (counts.get(base) ?? 0) > 1 ? `${base} · ${protoLabel(row.proto)}` : base;
  });
  return aggregated;
}

function rowVolume(row: Pick<ServiceRow, "sent_bytes" | "rcvd_bytes">): number {
  return row.sent_bytes + row.rcvd_bytes;
}

interface ServiceTooltipParam {
  axisValue?: string;
  name?: string;
  seriesName?: string;
  marker?: string;
  value?: number | string | Array<number | string>;
}

function formatServiceTooltip(params: ServiceTooltipParam | ServiceTooltipParam[]): string {
  const items = Array.isArray(params) ? params : [params];
  const first = items[0];
  const label = first?.axisValue ?? first?.name ?? "";
  const lines = items.map((item) => {
    const raw = Array.isArray(item.value) ? item.value[1] : item.value;
    const numeric = typeof raw === "number" ? raw : Number(raw);
    const value = formatBytes(Number.isFinite(numeric) ? numeric : null);
    return `${item.marker ?? ""}${item.seriesName ?? "Volume"}: ${value}`;
  });
  return [label, ...lines].join("<br/>");
}

function ServicesBarChart({ rows }: { rows: ServiceRow[] }) {
  const option = useMemo(() => {
    const aggregated = aggregateServiceRows(rows);
    const top = [...aggregated]
      .sort((left, right) => rowVolume(right) - rowVolume(left))
      .slice(0, 10)
      .reverse();
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: formatServiceTooltip,
      },
      grid: { left: 8, right: 24, top: 16, bottom: 28, containLabel: true },
      xAxis: {
        type: "value",
        axisLabel: { formatter: (value: number) => formatBytes(value) },
      },
      yAxis: {
        type: "category",
        data: top.map((row) => row.label),
        axisLabel: { width: 150, overflow: "truncate" },
      },
      series: [
        {
          name: "Volume",
          type: "bar",
          data: top.map((row) => rowVolume(row)),
          itemStyle: { borderRadius: [0, 4, 4, 0] },
        },
      ],
    } as Record<string, unknown>;
  }, [rows]);

  return (
    <ChartContainer
      kind="base"
      option={option}
      height={280}
      ariaLabel="Top services and applications by traffic volume"
    />
  );
}

function buildServicesTableData(rows: ServiceRow[]): ChartTableData {
  const ranked = [...aggregateServiceRows(rows)].sort(
    (left, right) => rowVolume(right) - rowVolume(left),
  );
  return {
    columns: [
      { key: "service", label: "Service" },
      { key: "app", label: "Application" },
      { key: "category", label: "Category" },
      { key: "risk", label: "Risk" },
      { key: "port", label: "Port", align: "right" },
      { key: "volume", label: "Volume", align: "right" },
    ],
    rows: ranked.map((row) => {
      const risk = riskPresentation(row.apprisk);
      return {
        service: row.service || "Unknown",
        app: row.app || "—",
        category: row.appcat || "—",
        risk: <StatusBadge status={risk.status} label={risk.label} />,
        port: `${row.dstport}/${row.proto}`,
        volume: formatBytes(rowVolume(row)),
      };
    }),
  };
}

export function ServicesPanel({ filters, query }: ServicesPanelProps) {
  const rows = query.data ?? [];
  const tableData = useMemo(() => buildServicesTableData(query.data ?? []), [query.data]);
  const guidance = emptyGuidance(filters, () => void query.refetch());
  const isEmpty = !query.isPending && !query.isError && rows.length === 0;

  return (
    <section aria-label="Top services">
      <ChartCard
        title="Top services & applications"
        description="Top services and applications by syslog traffic volume, with destination ports and application risk ratings."
        isLoading={query.isPending}
        isError={query.isError}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={isEmpty}
        emptyMessage="No service or application traffic matched this range and filters."
        emptyActionLabel={guidance.label}
        onEmptyAction={guidance.onAction}
        tableData={tableData}
      >
        <ServicesBarChart rows={rows} />
      </ChartCard>
    </section>
  );
}
