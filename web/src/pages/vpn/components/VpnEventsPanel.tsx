import { useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useVpnEvents, type VpnEventParams } from "@/lib/api/moduleQueries";
import type { VpnEventRow } from "@/lib/api/moduleTypes";
import { formatBytes, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { MonoText } from "@/components/primitives/MonoText";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { EmptyState } from "@/components/feedback/EmptyState";
import { PaginationBar } from "@/components/crud/PaginationBar";
import { emptyGuidance } from "@/lib/empty-guidance";

const PAGE_LIMIT = 50;

function isFailure(row: VpnEventRow): boolean {
  const combined = `${row.action} ${row.reason}`.toLowerCase();
  return ["fail", "deny", "reject", "blocked", "error"].some((token) => combined.includes(token));
}

const COLUMNS: DataTableColumn<VpnEventRow>[] = [
  {
    key: "time",
    header: "Time",
    sortValue: (row) => row.ts,
    cell: (row) => (
      <div className="min-w-36">
        <span className="tabular-nums">{formatDateTime(row.ts)}</span>
        <span className="block text-xs text-muted-foreground">
          {row.devid}/{row.vd}
        </span>
      </div>
    ),
  },
  {
    key: "tunnel",
    header: "Tunnel / user",
    sortValue: (row) => row.tunnelname || row.tunneltype || row.subtype,
    cell: (row) => (
      <div className="min-w-36">
        <span className="block font-medium text-foreground">
          {row.tunnelname || row.tunneltype || row.subtype || "VPN event"}
        </span>
        <span className="block text-xs text-muted-foreground">
          {row.user || "Unauthenticated"} · {row.user_group || "No group"}
        </span>
        <span className="block text-xs text-muted-foreground">
          {row.subtype} · {row.tunneltype || "unknown tunnel"}
        </span>
      </div>
    ),
  },
  {
    key: "remote",
    header: "Remote",
    sortValue: (row) => row.remip,
    cell: (row) => (
      <div className="min-w-36">
        <MonoText value={row.remip || "—"} label="remote IP" copyable={Boolean(row.remip)} />
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {row.remcountry || "Unknown country"} · tunnel {row.tunnelip || "—"}
        </span>
      </div>
    ),
  },
  {
    key: "result",
    header: "Result",
    sortValue: (row) => row.action,
    cell: (row) => {
      const failed = isFailure(row);
      return (
        <div className="min-w-32 space-y-1">
          <StatusBadge
            status={failed ? "danger" : "ok"}
            label={row.action || (failed ? "Failed" : "Recorded")}
          />
          {row.reason ? (
            <span className="block text-xs text-muted-foreground">{row.reason}</span>
          ) : null}
          {row.msg ? (
            <span className="block text-xs text-muted-foreground">{row.msg}</span>
          ) : null}
          <span className="block text-xs tabular-nums text-muted-foreground">
            {formatBytes((row.sentbyte ?? 0) + (row.rcvdbyte ?? 0))} · {row.duration ?? 0} s
          </span>
        </div>
      );
    },
  },
];

export function VpnEventsPanel() {
  const filters = useGlobalFilters();
  const [subtypeInput, setSubtypeInput] = useState("");
  const [actionInput, setActionInput] = useState("");
  const [userInput, setUserInput] = useState("");
  const [offset, setOffset] = useState(0);
  const [submitted, setSubmitted] = useState<VpnEventParams | null>(null);

  const params: VpnEventParams = {
    ...(submitted ?? {}),
    limit: PAGE_LIMIT,
    offset,
  };
  const query = useVpnEvents(filters, params, submitted !== null);
  const rows = query.data ?? [];
  const guidance = emptyGuidance(filters, () => void query.refetch());

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOffset(0);
    setSubmitted({
      ...(subtypeInput.trim() ? { subtype: subtypeInput.trim() } : {}),
      ...(actionInput.trim() ? { action: actionInput.trim() } : {}),
      ...(userInput.trim() ? { user: userInput.trim() } : {}),
    });
  }

  function onClear() {
    setSubtypeInput("");
    setActionInput("");
    setUserInput("");
    setOffset(0);
    setSubmitted(null);
  }

  const showPagination =
    submitted !== null && !query.isPending && !query.isError && (rows.length > 0 || offset > 0);

  return (
    <section aria-label="VPN events">
      <ChartCard
        title="VPN & authentication events"
        description="Engineer-only VPN and authentication event records. Next is enabled only when a full page of 50 rows is returned."
        action={
          <form
            onSubmit={onSubmit}
            className="flex flex-wrap items-end gap-2"
            aria-label="VPN event filters"
          >
            <div className="space-y-1">
              <Label htmlFor="vpn-subtype">Subtype</Label>
              <Input
                id="vpn-subtype"
                value={subtypeInput}
                onChange={(event) => setSubtypeInput(event.target.value)}
                placeholder="e.g. vpn"
                className="w-28"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="vpn-action">Action</Label>
              <Input
                id="vpn-action"
                value={actionInput}
                onChange={(event) => setActionInput(event.target.value)}
                placeholder="e.g. ssl-login-fail"
                className="w-40"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="vpn-user">User</Label>
              <Input
                id="vpn-user"
                value={userInput}
                onChange={(event) => setUserInput(event.target.value)}
                placeholder="e.g. bob"
                className="w-32"
              />
            </div>
            <Button type="submit" size="sm">
              <Search className="h-4 w-4" aria-hidden="true" />
              Apply filters
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={onClear}>
              Clear filters
            </Button>
          </form>
        }
      >
        {submitted === null ? (
          <EmptyState description="Apply filters to load VPN and authentication events. Leave filters empty to load all events." />
        ) : (
          <div className="space-y-4">
            <DataTable
              columns={COLUMNS}
              rows={rows}
              rowKey={(row) => `${row.ts}-${row.remip}-${row.action}-${row.tunnelname}`}
              caption="VPN and authentication events"
              ariaLabel="VPN events"
              isLoading={query.isPending}
              isError={query.isError}
              error={query.error}
              onRetry={() => void query.refetch()}
              emptyDescription="No VPN or authentication events matched the selected range and filters."
              emptyActionLabel={guidance.label}
              onEmptyAction={guidance.onAction}
            />
            {showPagination ? (
              <PaginationBar
                rowsReturned={rows.length}
                limit={PAGE_LIMIT}
                offset={offset}
                onOffsetChange={setOffset}
              />
            ) : null}
          </div>
        )}
      </ChartCard>
    </section>
  );
}
