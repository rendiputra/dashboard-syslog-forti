import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useAuditLog } from "@/lib/api/moduleQueries";
import type { AuditLogRow } from "@/lib/api/moduleTypes";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { formatDateTime, formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { MonoText } from "@/components/primitives/MonoText";
import { PageHeader } from "@/components/primitives/PageHeader";

const INITIAL_LIMIT = 100;
const MAX_LIMIT = 500;

/** Formats audit details safely for empty/null primitives and arbitrary JSON. */
export function formatDetails(details: unknown): string {
  if (details === undefined || details === null) return "{}";
  if (typeof details === "string") return details;
  if (typeof details !== "object") return String(details);
  try {
    return JSON.stringify(details, null, 2);
  } catch {
    return String(details);
  }
}

function nextLimit(current: number): number {
  return Math.min(MAX_LIMIT, current * 2);
}

function AuditDetailsView({ row }: { row: AuditLogRow }) {
  const detailsText = formatDetails(row.details);
  const trimmed = detailsText.trim();
  const isEmpty =
    trimmed === "" ||
    trimmed === "{}" ||
    trimmed === "null" ||
    trimmed === "[]";

  return (
    <div className="min-w-0 space-y-3">
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-1">
          <dt className="text-xs font-medium text-muted-foreground">Action</dt>
          <dd className="min-w-0">
            <MonoText value={row.action || "—"} label="audit action" copyable={Boolean(row.action)} />
          </dd>
        </div>
        <div className="min-w-0 space-y-1">
          <dt className="text-xs font-medium text-muted-foreground">Target</dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-foreground">
            <span>{row.target_type || "—"}</span>
            {row.target_id ? (
              <MonoText value={row.target_id} label="target ID" copyable />
            ) : null}
          </dd>
        </div>
        <div className="min-w-0 space-y-1">
          <dt className="text-xs font-medium text-muted-foreground">Client IP</dt>
          <dd className="min-w-0">
            <MonoText
              value={row.ip || "—"}
              label="client IP"
              copyable={Boolean(row.ip)}
            />
          </dd>
        </div>
        <div className="min-w-0 space-y-1">
          <dt className="text-xs font-medium text-muted-foreground">Recorded at</dt>
          <dd className="text-sm tabular-nums text-foreground">
            {formatDateTime(row.created_at)}
          </dd>
        </div>
      </dl>
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">Details (JSON)</p>
        {isEmpty ? (
          <p className="text-xs text-muted-foreground">
            No additional details were recorded for this action.
          </p>
        ) : null}
        <MonoText
          value={trimmed === "" ? "{}" : detailsText}
          label="audit details JSON"
          copyable
          className="block whitespace-pre-wrap break-all"
        />
      </div>
    </div>
  );
}

export function AuditLogPage() {
  const isMobile = useMediaQuery("(max-width: 639px)");
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const [limit, setLimit] = useState(INITIAL_LIMIT);
  const [selectedRow, setSelectedRow] = useState<AuditLogRow | null>(null);
  const query = useAuditLog(limit, true);
  const rows = query.data ?? [];

  const columns: DataTableColumn<AuditLogRow>[] = [
    {
      key: "time",
      header: "Time / actor",
      sortValue: (row) => row.created_at ?? "",
      cell: (row) => (
        <div className="min-w-36">
          <span className="block text-xs tabular-nums text-foreground">
            {formatDateTime(row.created_at)}
          </span>
          <span className="block text-xs text-muted-foreground">
            {row.user_id ? `User #${row.user_id}` : "System"}
          </span>
        </div>
      ),
    },
    {
      key: "action",
      header: "Action",
      sortValue: (row) => row.action,
      cell: (row) => (
        <div className="min-w-40">
          <MonoText value={row.action || "—"} label="audit action" copyable={Boolean(row.action)} />
        </div>
      ),
    },
    {
      key: "target",
      header: "Target",
      sortValue: (row) => `${row.target_type ?? ""}/${row.target_id ?? ""}`,
      cell: (row) => (
        <div className="min-w-28 text-xs">
          <span className="block text-foreground">{row.target_type || "—"}</span>
          {row.target_id ? (
            <span className="mt-0.5 block">
              <MonoText value={row.target_id} label="target ID" copyable />
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "ip",
      header: "Client IP",
      sortValue: (row) => row.ip ?? "",
      cell: (row) => (
        <MonoText value={row.ip || "—"} label="client IP" copyable={Boolean(row.ip)} />
      ),
    },
  ];

  if (!isDesktop) {
    columns.push({
      key: "details",
      header: "Details",
      align: "right",
      cell: (row) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Show details for ${row.action}`}
          onClick={() => setSelectedRow(row)}
        >
          Details
        </Button>
      ),
    });
  }

  const canLoadMore = rows.length >= limit && limit < MAX_LIMIT;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Application audit log"
        subtitle="Audit trail of mutation actions with actor, target, and client IP. Details are sanitized by the backend and never contain passwords or hashes."
        metadata={
          <InfoTooltip
            label="About audit log pagination"
            content="The audit log endpoint returns at most 500 rows and does not return a total count. Load more increases the request limit from 100 to 200, 400, then 500; the button stays disabled when fewer rows than the current limit are returned."
          />
        }
      />

      <ChartCard
        title="Recent mutation actions"
        description="Open a row to inspect the sanitized JSON details. The request limit starts at 100 rows and is capped at 500."
      >
        <div className="space-y-4">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(row) => `${row.id ?? row.created_at ?? "row"}-${row.action}`}
            caption="Audit log of application mutation actions"
            ariaLabel="Audit log"
            isLoading={query.isPending}
            isError={query.isError}
            error={query.error}
            onRetry={() => void query.refetch()}
            emptyDescription="No mutation actions have been recorded yet."
            emptyActionLabel="Refresh data"
            onEmptyAction={() => void query.refetch()}
            renderExpanded={isDesktop ? (row) => <AuditDetailsView row={row} /> : undefined}
          />

          {!query.isPending && !query.isError ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
                Showing {formatNumber(rows.length)} returned row
                {rows.length === 1 ? "" : "s"} · request limit {formatNumber(limit)} of{" "}
                {formatNumber(MAX_LIMIT)}
                {!canLoadMore && rows.length > 0 ? " · no more rows to load" : ""}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canLoadMore}
                onClick={() => setLimit((current) => nextLimit(current))}
                aria-label="Load more audit rows"
              >
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                Load more
              </Button>
            </div>
          ) : null}
        </div>
      </ChartCard>

      {selectedRow && !isDesktop ? (
        <Sheet
          open={selectedRow !== null}
          onOpenChange={(open) => {
            if (!open) setSelectedRow(null);
          }}
        >
          <SheetContent
            side={isMobile ? "bottom" : "right"}
            title="Audit log details"
            description="Sanitized JSON details for the selected mutation action."
          >
            <AuditDetailsView row={selectedRow} />
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}
