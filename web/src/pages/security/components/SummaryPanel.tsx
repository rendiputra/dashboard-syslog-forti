import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { UtmSummaryRow } from "@/lib/api/moduleTypes";
import { formatNumber } from "@/lib/format";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { SeverityBadge } from "@/components/primitives/SeverityBadge";
import { emptyGuidance } from "@/lib/empty-guidance";
import { severityLabel, severityLevel } from "../security-utils";

interface SummaryPanelProps {
  filters: GlobalFilters;
  query: UseQueryResult<UtmSummaryRow[]>;
}

const COLUMNS: DataTableColumn<UtmSummaryRow>[] = [
  {
    key: "subtype",
    header: "Subtype",
    sortValue: (row) => row.subtype,
    cell: (row) => <span className="font-medium text-foreground">{row.subtype || "Unknown"}</span>,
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

export function SummaryPanel({ filters, query }: SummaryPanelProps) {
  const guidance = emptyGuidance(filters, () => void query.refetch());
  return (
    <section aria-label="UTM summary">
      <ChartCard
        title="UTM summary by subtype & severity"
        description="Event counts grouped by FortiGate UTM subtype and normalized severity."
      >
        <DataTable
          columns={COLUMNS}
          rows={query.data ?? []}
          rowKey={(row) => `${row.subtype}/${row.severity}`}
          caption="UTM summary by subtype and severity"
          ariaLabel="UTM summary"
          isLoading={query.isPending}
          isError={query.isError}
          error={query.error}
          onRetry={() => void query.refetch()}
          emptyDescription="No UTM summary rows matched this range and filters."
          emptyActionLabel={guidance.label}
          onEmptyAction={guidance.onAction}
        />
      </ChartCard>
    </section>
  );
}
