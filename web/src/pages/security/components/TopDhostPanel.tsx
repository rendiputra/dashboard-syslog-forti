import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { UtmTopDhostRow } from "@/lib/api/moduleTypes";
import { formatNumber } from "@/lib/format";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { MonoText } from "@/components/primitives/MonoText";
import { SeverityBadge } from "@/components/primitives/SeverityBadge";
import { emptyGuidance } from "@/lib/empty-guidance";
import { severityLabel, severityLevel } from "../security-utils";

interface TopDhostPanelProps {
  filters: GlobalFilters;
  query: UseQueryResult<UtmTopDhostRow[]>;
}

const COLUMNS: DataTableColumn<UtmTopDhostRow>[] = [
  {
    key: "dhost",
    header: "Domain",
    sortValue: (row) => row.dhost,
    cell: (row) => <MonoText value={row.dhost || "—"} label="blocked domain" copyable={Boolean(row.dhost)} />,
  },
  {
    key: "category",
    header: "Category",
    sortValue: (row) => row.category,
    cell: (row) => <span className="text-foreground">{row.category || "Uncategorized"}</span>,
  },
  {
    key: "severity",
    header: "Severity",
    sortValue: (row) => row.severity,
    cell: (row) => (
      <SeverityBadge severity={severityLevel(row.severity)} label={severityLabel(row.severity)} />
    ),
  },
  {
    key: "count",
    header: "Events",
    align: "right",
    sortValue: (row) => row.count,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.count)}</span>,
  },
];

export function TopDhostPanel({ filters, query }: TopDhostPanelProps) {
  const guidance = emptyGuidance(filters, () => void query.refetch());
  return (
    <section aria-label="Top blocked domains">
      <ChartCard
        title="Top blocked domains"
        description="Highest-volume domains observed in UTM events for the selected range."
      >
        <DataTable
          columns={COLUMNS}
          rows={query.data ?? []}
          rowKey={(row) => `${row.dhost}/${row.category}/${row.severity}`}
          caption="Top blocked domains by UTM event count"
          ariaLabel="Top blocked domains"
          isLoading={query.isPending}
          isError={query.isError}
          error={query.error}
          onRetry={() => void query.refetch()}
          emptyDescription="No blocked domains matched this range and filters."
          emptyActionLabel={guidance.label}
          onEmptyAction={guidance.onAction}
        />
      </ChartCard>
    </section>
  );
}
