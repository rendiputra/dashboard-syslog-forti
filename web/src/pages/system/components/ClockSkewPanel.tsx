import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { ClockSkewRow } from "@/lib/api/moduleTypes";
import { formatNumber } from "@/lib/format";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { MonoText } from "@/components/primitives/MonoText";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { emptyGuidance } from "@/lib/empty-guidance";

interface ClockSkewPanelProps {
  filters: GlobalFilters;
  query: UseQueryResult<ClockSkewRow[]>;
  clamped: boolean;
}

const COLUMNS: DataTableColumn<ClockSkewRow>[] = [
  {
    key: "devid",
    header: "Device",
    sortValue: (row) => row.devid,
    cell: (row) => <MonoText value={row.devid || "—"} label="device" copyable={Boolean(row.devid)} />,
  },
  {
    key: "p95",
    header: "p95 |drift| (s)",
    align: "right",
    sortValue: (row) => row.p95_abs_skew_sec,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.p95_abs_skew_sec)}</span>,
  },
  {
    key: "max",
    header: "Max |drift| (s)",
    align: "right",
    sortValue: (row) => row.max_abs_skew_sec,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.max_abs_skew_sec)}</span>,
  },
  {
    key: "avg",
    header: "Mean signed drift (s)",
    align: "right",
    sortValue: (row) => row.avg_signed_skew_sec,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.avg_signed_skew_sec)}</span>,
  },
  {
    key: "samples",
    header: "Samples",
    align: "right",
    sortValue: (row) => row.samples,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.samples)}</span>,
  },
  {
    key: "status",
    header: "Status",
    sortValue: (row) => (row.p95_abs_skew_sec > 5 || row.max_abs_skew_sec > 5 ? 1 : 0),
    cell: (row) => {
      const drifted = row.p95_abs_skew_sec > 5 || row.max_abs_skew_sec > 5;
      return (
        <StatusBadge
          status={drifted ? "warning" : "ok"}
          label={drifted ? "Drift > 5 s" : "Normal"}
        />
      );
    },
  },
];

export function ClockSkewPanel({ filters, query, clamped }: ClockSkewPanelProps) {
  const guidance = emptyGuidance(filters, () => void query.refetch());
  return (
    <section aria-label="NTP clock-skew diagnostics">
      <ChartCard
        title="NTP clock-skew diagnostics"
        description="Absolute and signed skew between event timestamp and ingest timestamp per device from raw logs. Window is automatically clamped to the last hour because of the ClickHouse guardrail."
        action={
          clamped ? (
            <span role="status">
              <StatusBadge status="info" label="Clamped to 1-hour window" />
            </span>
          ) : undefined
        }
      >
        {clamped ? (
          <p className="mb-3 text-xs text-muted-foreground text-pretty" role="note">
            The selected range exceeds one hour, so this panel uses the last hour ending at the
            selected range end.
          </p>
        ) : null}
        <DataTable
          columns={COLUMNS}
          rows={query.data ?? []}
          rowKey={(row) => row.devid}
          caption="NTP clock-skew diagnostics per device"
          ariaLabel="Clock skew diagnostics"
          isLoading={query.isPending}
          isError={query.isError}
          error={query.error}
          onRetry={() => void query.refetch()}
          emptyDescription="No clock-skew samples matched this window."
          emptyActionLabel={guidance.label}
          onEmptyAction={guidance.onAction}
        />
      </ChartCard>
    </section>
  );
}
