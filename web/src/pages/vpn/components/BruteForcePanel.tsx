import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { VpnBruteForceRow } from "@/lib/api/moduleTypes";
import { formatNumber } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { MonoText } from "@/components/primitives/MonoText";
import { StatusBadge, type StatusBadgeStatus } from "@/components/primitives/StatusBadge";
import { emptyGuidance } from "@/lib/empty-guidance";

interface BruteForcePanelProps {
  filters: GlobalFilters;
  query: UseQueryResult<VpnBruteForceRow[]>;
}

function failStatus(fails: number): { status: StatusBadgeStatus; label: string } {
  if (fails >= 10) return { status: "danger", label: "High volume" };
  if (fails >= 3) return { status: "warning", label: "Suspicious" };
  return { status: "neutral", label: "Observed" };
}

const COLUMNS: DataTableColumn<VpnBruteForceRow>[] = [
  {
    key: "remip",
    header: "Remote IP",
    sortValue: (row) => row.remip,
    cell: (row) => <MonoText value={row.remip || "—"} label="remote IP" copyable={Boolean(row.remip)} />,
  },
  {
    key: "user",
    header: "User",
    sortValue: (row) => row.user,
    cell: (row) => (
      <div className="min-w-32">
        <span className="block text-foreground">{row.user || "Unauthenticated"}</span>
        <span className="block text-xs text-muted-foreground">{row.remcountry || "Unknown country"}</span>
      </div>
    ),
  },
  {
    key: "country",
    header: "Country / city",
    sortValue: (row) => row.remcountry,
    cell: (row) => (
      <div className="min-w-32">
        <div className="flex flex-wrap items-center gap-2">
          {row.iso2 ? (
            <Badge variant="outline">{row.iso2}</Badge>
          ) : (
            <span className="text-xs text-muted-foreground">Reserved / Unknown</span>
          )}
        </div>
        {row.city?.city ? (
          <span className="mt-1 block text-xs text-muted-foreground">
            {row.city.city}, {row.city.country || row.remcountry}
          </span>
        ) : null}
      </div>
    ),
  },
  {
    key: "fails",
    header: "Failed attempts",
    align: "right",
    sortValue: (row) => row.fails,
    cell: (row) => {
      const assessment = failStatus(row.fails);
      return (
        <div className="flex flex-col items-end gap-1">
          <span className="tabular-nums font-medium text-foreground">{formatNumber(row.fails)}</span>
          <StatusBadge status={assessment.status} label={assessment.label} />
        </div>
      );
    },
  },
];

export function BruteForcePanel({ filters, query }: BruteForcePanelProps) {
  const guidance = emptyGuidance(filters, () => void query.refetch());
  return (
    <section aria-label="Brute-force detection">
      <ChartCard
        title="Brute-force detection (ssl-login-fail)"
        description="Failed SSL-VPN login attempts grouped by remote IP and user (FortiGate action or reason = ssl-login-fail)."
      >
        <DataTable
          columns={COLUMNS}
          rows={query.data ?? []}
          rowKey={(row) => `${row.remip}/${row.user}/${row.remcountry}`}
          caption="Brute-force sources ranked by failed SSL-VPN login attempts"
          ariaLabel="Brute-force detection"
          isLoading={query.isPending}
          isError={query.isError}
          error={query.error}
          onRetry={() => void query.refetch()}
          emptyDescription="No ssl-login-fail attempts matched this range and filters."
          emptyActionLabel={guidance.label}
          onEmptyAction={guidance.onAction}
          initialSort={{ key: "fails", direction: "descending" }}
        />
      </ChartCard>
    </section>
  );
}
