import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { VpnSummaryRow } from "@/lib/api/moduleTypes";
import { formatNumber } from "@/lib/format";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { emptyGuidance } from "@/lib/empty-guidance";

interface VpnSummaryPanelProps {
  filters: GlobalFilters;
  query: UseQueryResult<VpnSummaryRow[]>;
}

const COLUMNS: DataTableColumn<VpnSummaryRow>[] = [
  {
    key: "subtype",
    header: "Subtype",
    sortValue: (row) => row.subtype,
    cell: (row) => <span className="font-medium text-foreground">{row.subtype || "Unknown"}</span>,
  },
  {
    key: "action",
    header: "Action",
    sortValue: (row) => row.action,
    cell: (row) => <span className="text-foreground">{row.action || "—"}</span>,
  },
  {
    key: "count",
    header: "Events",
    align: "right",
    sortValue: (row) => row.count,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.count)}</span>,
  },
];

export function VpnSummaryPanel({ filters, query }: VpnSummaryPanelProps) {
  const guidance = emptyGuidance(filters, () => void query.refetch());
  return (
    <section aria-label="VPN summary">
      <ChartCard
        title="VPN & auth summary"
        description="Event counts grouped by FortiGate VPN/authentication subtype and action."
      >
        <DataTable
          columns={COLUMNS}
          rows={query.data ?? []}
          rowKey={(row) => `${row.subtype}/${row.action}`}
          caption="VPN and authentication summary by subtype and action"
          ariaLabel="VPN summary"
          isLoading={query.isPending}
          isError={query.isError}
          error={query.error}
          onRetry={() => void query.refetch()}
          emptyDescription="No VPN or authentication summary rows matched this range and filters."
          emptyActionLabel={guidance.label}
          onEmptyAction={guidance.onAction}
        />
      </ChartCard>
    </section>
  );
}
