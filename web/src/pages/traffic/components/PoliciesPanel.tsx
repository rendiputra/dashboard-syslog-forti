import { useState } from "react";
import { Check } from "lucide-react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { PolicyRow } from "@/lib/api/moduleTypes";
import { formatBytes, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { MonoText } from "@/components/primitives/MonoText";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { TableCard } from "./TableCard";
import { emptyGuidance, filteredPolicies, policyStatus } from "../traffic-utils";

interface PoliciesPanelProps {
  filters: GlobalFilters;
  isEngineer: boolean;
  query: UseQueryResult<PolicyRow[]>;
}

const EMPTY_POLICIES: PolicyRow[] = [];

/** Renders a single em dash instead of "— → —" when both interfaces are empty. */
export function formatPolicyDirection(srcintf: string, dstintf: string): string {
  const src = srcintf.trim();
  const dst = dstintf.trim();
  if (!src && !dst) return "—";
  return `${src || "—"} → ${dst || "—"}`;
}

function buildColumns(isEngineer: boolean): DataTableColumn<PolicyRow>[] {
  const policyColumn: DataTableColumn<PolicyRow> = {
    key: "policy",
    header: "Policy",
    sortValue: (row) => row.policyname || row.policyid,
    cell: (row) => (
      <div className="min-w-36">
        <span className="font-medium text-foreground">
          {row.policyname || `Policy ${row.policyid}`}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          <span>#</span>
          {isEngineer ? (
            <MonoText value={String(row.policyid)} label="policy ID" copyable />
          ) : (
            <span className="tabular-nums">{row.policyid}</span>
          )}
          <span className="whitespace-nowrap">
            · {row.devid}/{row.vd}
          </span>
        </span>
      </div>
    ),
  };
  const directionColumn: DataTableColumn<PolicyRow> = {
    key: "direction",
    header: "Direction",
    sortValue: (row) => `${row.srcintf}/${row.dstintf}`,
    cell: (row) => (
      <span className="type-mono-data whitespace-nowrap text-xs">
        {formatPolicyDirection(row.srcintf, row.dstintf)}
      </span>
    ),
  };
  const statusColumn: DataTableColumn<PolicyRow> = {
    key: "status",
    header: "Status",
    sortValue: (row) => policyStatus(row).label,
    cell: (row) => {
      const status = policyStatus(row);
      return <StatusBadge status={status.status} label={status.label} />;
    },
  };
  const hitsColumn: DataTableColumn<PolicyRow> = {
    key: "hits",
    header: "Hits",
    align: "right",
    sortValue: (row) => row.hit_count,
    cell: (row) => (
      <span className="whitespace-nowrap tabular-nums">{formatNumber(row.hit_count)}</span>
    ),
  };
  const volumeColumn: DataTableColumn<PolicyRow> = {
    key: "volume",
    header: "Volume",
    align: "right",
    sortValue: (row) => row.total_bytes,
    cell: (row) => (
      <span className="whitespace-nowrap tabular-nums">{formatBytes(row.total_bytes)}</span>
    ),
  };

  if (!isEngineer) {
    return [policyColumn, directionColumn, statusColumn, hitsColumn, volumeColumn];
  }
  return [policyColumn, directionColumn, statusColumn, hitsColumn, volumeColumn];
}

export function PoliciesPanel({ filters, isEngineer, query }: PoliciesPanelProps) {
  const [zeroHitOnly, setZeroHitOnly] = useState(false);
  const allRows = query.data ?? EMPTY_POLICIES;
  const rows = filteredPolicies(allRows, zeroHitOnly);
  const guidance = emptyGuidance(filters, () => void query.refetch());
  const hasLocalReset = zeroHitOnly && allRows.length > 0;

  return (
    <section aria-label="Policy effectiveness">
      <TableCard
        title="Policy effectiveness & rule hygiene"
        description="Policy hits from the one-hour rollup. Policies with no hits are labeled zero-hit."
        actions={
          <button
            type="button"
            role="checkbox"
            aria-checked={zeroHitOnly}
            onClick={() => setZeroHitOnly((previous) => !previous)}
            className={cn(
              "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              zeroHitOnly
                ? "border-primary bg-secondary text-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border-2 transition-colors",
                zeroHitOnly
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background",
              )}
            >
              {zeroHitOnly ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
            </span>
            Zero-hit policies only
          </button>
        }
      >
        <DataTable
          columns={buildColumns(isEngineer)}
          rows={rows}
          rowKey={(row) => `${row.devid}/${row.vd}/${row.policyid}`}
          caption="Policy effectiveness and rule hygiene"
          ariaLabel="Policy effectiveness"
          isLoading={query.isPending}
          isError={query.isError}
          error={query.error}
          onRetry={() => void query.refetch()}
          emptyDescription={
            zeroHitOnly
              ? "No zero-hit policies matched this range and filters."
              : "No policy data matched this range and filters."
          }
          emptyActionLabel={hasLocalReset ? "Show all policies" : guidance.label}
          onEmptyAction={hasLocalReset ? () => setZeroHitOnly(false) : guidance.onAction}
        />
      </TableCard>
    </section>
  );
}
