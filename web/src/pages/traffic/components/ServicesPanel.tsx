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

function rowVolume(row: ServiceRow): number {
  return row.sent_bytes + row.rcvd_bytes;
}

function ServicesBarChart({ rows }: { rows: ServiceRow[] }) {
  const option = useMemo(() => {
    const top = [...rows].sort((left, right) => rowVolume(right) - rowVolume(left)).slice(0, 10).reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 150, right: 24, top: 16, bottom: 28 },
      xAxis: {
        type: "value",
        axisLabel: { formatter: (value: number) => formatBytes(value) },
      },
      yAxis: {
        type: "category",
        data: top.map((row) => `${row.service || row.app || "Unknown"}:${row.dstport}`),
        axisLabel: { width: 140, overflow: "truncate" },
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
  const ranked = [...rows].sort((left, right) => rowVolume(right) - rowVolume(left));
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
