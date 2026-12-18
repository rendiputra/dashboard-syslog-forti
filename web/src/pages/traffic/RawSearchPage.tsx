import { useState, type FormEvent, type ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { RotateCcw, Search } from "lucide-react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useRawSearch, type RawSearchParams } from "@/lib/api/moduleQueries";
import type { RawLogRow } from "@/lib/api/moduleTypes";
import { formatBytes, formatDateTime, formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { ExpandableRow } from "@/components/primitives/ExpandableRow";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { MonoText } from "@/components/primitives/MonoText";
import { PageHeader } from "@/components/primitives/PageHeader";
import { StatusBadge, type StatusBadgeStatus } from "@/components/primitives/StatusBadge";
import { EmptyState } from "@/components/feedback/EmptyState";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { PaginationBar } from "@/components/crud/PaginationBar";
import { emptyGuidance } from "./traffic-utils";
import { TableCard } from "./components/TableCard";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const LIMIT_OPTIONS = [25, 50, 100, 200] as const;

const EMPTY_ROWS: RawLogRow[] = [];

function clampLimit(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.round(value)));
}

function actionStatus(action: string): StatusBadgeStatus {
  const normalized = action.trim().toLowerCase();
  if (["deny", "blocked", "drop", "close"].includes(normalized)) return "danger";
  if (["accept", "allow", "pass"].includes(normalized)) return "ok";
  return "info";
}

function displayAction(action: string): string {
  if (!action) return "Unknown";
  return `${action.charAt(0).toUpperCase()}${action.slice(1)}`;
}

function cleanMac(value: string): string | null {
  const cleaned = value.replaceAll("\u0000", "").trim();
  if (!cleaned || /^0{2}(:0{2}){5}$/i.test(cleaned)) return null;
  return cleaned;
}

function RawLogDetail({ row }: { row: RawLogRow }) {
  const deltaUsed = row.eff_sentbyte !== row.sentbyte || row.eff_rcvdbyte !== row.rcvdbyte;
  const srcmac = cleanMac(row.srcmac);
  const mastersrcmac = cleanMac(row.mastersrcmac);
  const dstmac = cleanMac(row.dstmac);

  return (
    <div className="space-y-5 text-sm">
      <section aria-label="Byte accounting comparison" className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">Byte accounting comparison</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          <DetailField label="Raw sent (sentbyte)" value={`${formatNumber(row.sentbyte)} B`} mono />
          <DetailField
            label="Raw received (rcvdbyte)"
            value={`${formatNumber(row.rcvdbyte)} B`}
            mono
          />
          <DetailField
            label="Effective sent (eff_sentbyte)"
            value={`${formatBytes(row.eff_sentbyte)} (${formatNumber(row.eff_sentbyte)} B)`}
            mono
          />
          <DetailField
            label="Effective received (eff_rcvdbyte)"
            value={`${formatBytes(row.eff_rcvdbyte)} (${formatNumber(row.eff_rcvdbyte)} B)`}
            mono
          />
        </dl>
        <StatusBadge
          status={deltaUsed ? "info" : "neutral"}
          label={deltaUsed ? "Normalized delta applied" : "Effective equals raw"}
        />
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">Event and network fields</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          <DetailField label="Timestamp (ts)" value={formatDateTime(row.ts)} mono />
          <DetailField label="Ingest time (ingest_ts)" value={formatDateTime(row.ingest_ts)} mono />
          <DetailField label="Device (devid)" value={row.devid} mono copyLabel="device" />
          <DetailField label="Device name (devname)" value={row.devname || "—"} />
          <DetailField label="VDOM (vd)" value={row.vd || "—"} mono copyLabel="VDOM" />
          <DetailField label="Log ID (logid)" value={row.logid || "—"} mono copyLabel="log ID" />
          <DetailField label="Type / subtype" value={`${row.type || "—"} / ${row.subtype || "—"}`} />
          <DetailField label="Level" value={row.level || "—"} />
          <DetailField label="Action" value={displayAction(row.action)} />
          <DetailField label="Session ID (sessionid)" value={String(row.sessionid)} mono copyLabel="session ID" />
          <DetailField label="Source IP (srcip)" value={row.srcip || "—"} mono copyLabel="source IP" />
          <DetailField label="Source port (srcport)" value={String(row.srcport)} mono />
          <DetailField label="Destination IP (dstip)" value={row.dstip || "—"} mono copyLabel="destination IP" />
          <DetailField label="Destination port (dstport)" value={String(row.dstport)} mono />
          <DetailField label="Protocol (proto)" value={String(row.proto)} mono />
          <DetailField label="Source interface (srcintf)" value={row.srcintf || "—"} />
          <DetailField label="Destination interface (dstintf)" value={row.dstintf || "—"} />
          <DetailField label="SD-WAN rule (vwlname)" value={row.vwlname || "—"} />
          <DetailField label="Destination host (dhost)" value={row.dhost || "—"} mono copyLabel="destination host" />
          <DetailField label="Policy ID (policyid)" value={String(row.policyid)} mono copyLabel="policy ID" />
          <DetailField label="Policy name (policyname)" value={row.policyname || "—"} />
          <DetailField label="Service" value={row.service || "—"} />
          <DetailField label="Application (app)" value={row.app || "—"} />
          <DetailField label="Application risk (apprisk)" value={row.apprisk || "—"} />
          <DetailField label="User (user)" value={row.user || "Unauthenticated"} />
          <DetailField label="Duration" value={`${formatNumber(row.duration)} s`} mono />
          <DetailField
            label="Source MAC (srcmac)"
            value={srcmac ?? "Not recorded"}
            mono={Boolean(srcmac)}
            copyLabel={srcmac ? "source MAC" : undefined}
          />
          <DetailField
            label="Master source MAC (mastersrcmac)"
            value={mastersrcmac ?? "Not recorded"}
            mono={Boolean(mastersrcmac)}
            copyLabel={mastersrcmac ? "master source MAC" : undefined}
          />
          <DetailField
            label="Destination MAC (dstmac)"
            value={dstmac ?? "Not recorded"}
            mono={Boolean(dstmac)}
            copyLabel={dstmac ? "destination MAC" : undefined}
          />
          <DetailField
            label="Message (msg)"
            value={
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0 break-words">{row.msg || "—"}</span>
                {row.msg ? <CopyValue value={row.msg} label="message" /> : null}
              </span>
            }
          />
        </dl>
        <p className="text-xs text-muted-foreground text-pretty">
          src_addr is not exposed by this endpoint&apos;s DTO.
        </p>
      </section>
    </div>
  );
}

interface DetailFieldProps {
  label: string;
  value: ReactNode;
  mono?: boolean;
  copyLabel?: string;
}

function DetailField({ label, value, mono, copyLabel }: DetailFieldProps) {
  const shouldCopy = Boolean(copyLabel) && typeof value === "string" && value !== "—";
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 min-w-0 break-words text-foreground">
        {shouldCopy ? (
          <MonoText value={String(value)} label={copyLabel} copyable />
        ) : mono ? (
          <code className="type-mono-data break-all">{value}</code>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}

function CopyValue({ value, label }: { value: string; label: string }) {
  return <MonoText value={value} label={label} copyable />;
}

function buildColumns(
  isDesktop: boolean,
  onShowDetails: (row: RawLogRow) => void,
): DataTableColumn<RawLogRow>[] {
  const columns: DataTableColumn<RawLogRow>[] = [
    {
      key: "time",
      header: "Time",
      sortValue: (row) => row.ts,
      cell: (row) => (
        <div className="min-w-36">
          <span className="tabular-nums">{formatDateTime(row.ts)}</span>
          <span className="block text-xs text-muted-foreground">
            {row.type}/{row.subtype} · logid <code className="type-mono-data">{row.logid}</code>
          </span>
        </div>
      ),
    },
    {
      key: "source",
      header: "Source → destination",
      sortValue: (row) => row.srcip,
      cell: (row) => (
        <div className="min-w-40">
          <span className="block">
            <code className="type-mono-data">{row.srcip}</code>
            <span className="text-muted-foreground">:{row.srcport}</span>
          </span>
          <span className="block text-xs text-muted-foreground">
            → <code className="type-mono-data">{row.dstip}</code>:{row.dstport}
          </span>
        </div>
      ),
    },
    {
      key: "dhost",
      header: "Destination host",
      headerClassName: "hidden lg:table-cell",
      cellClassName: "hidden lg:table-cell",
      sortValue: (row) => row.dhost,
      cell: (row) => row.dhost || "—",
    },
    {
      key: "device",
      header: "Device / VDOM",
      headerClassName: "hidden lg:table-cell",
      cellClassName: "hidden lg:table-cell",
      sortValue: (row) => `${row.devid}/${row.vd}`,
      cell: (row) => `${row.devid} / ${row.vd}`,
    },
    {
      key: "action",
      header: "Action",
      sortValue: (row) => row.action,
      cell: (row) => (
        <div className="space-y-1">
          <StatusBadge status={actionStatus(row.action)} label={displayAction(row.action)} />
          <span className="block text-xs text-muted-foreground">
            {row.policyname || "No policy"} · {row.user || "Unauthenticated"}
          </span>
        </div>
      ),
    },
    {
      key: "effective",
      header: "Effective volume",
      align: "right",
      sortValue: (row) => row.eff_sentbyte + row.eff_rcvdbyte,
      cell: (row) => (
        <span className="tabular-nums">
          {formatBytes(row.eff_sentbyte)} / {formatBytes(row.eff_rcvdbyte)}
        </span>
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
          aria-label={`Show details for log ${row.logid}`}
          onClick={() => onShowDetails(row)}
        >
          Details
        </Button>
      ),
    });
  }

  return columns;
}

export function RawSearchPage() {
  const filters = useGlobalFilters();
  const isMobile = useMediaQuery("(max-width: 639px)");
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const [srcip, setSrcip] = useState("");
  const [dhost, setDhost] = useState("");
  const [user, setUser] = useState("");
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [offset, setOffset] = useState(0);
  const [submitted, setSubmitted] = useState<RawSearchParams | null>(null);
  const [selectedRow, setSelectedRow] = useState<RawLogRow | null>(null);

  const params: RawSearchParams = {
    ...(submitted ?? {}),
    limit,
    offset,
  };
  const query: UseQueryResult<RawLogRow[]> = useRawSearch(filters, params, submitted !== null);
  const rows = query.data ?? EMPTY_ROWS;
  const guidance = emptyGuidance(filters, () => void query.refetch());

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOffset(0);
    setSelectedRow(null);
    const nextLimit = clampLimit(limit);
    setLimit(nextLimit);
    setSubmitted({
      ...(srcip.trim() ? { srcip: srcip.trim() } : {}),
      ...(dhost.trim() ? { dhost: dhost.trim() } : {}),
      ...(user.trim() ? { user: user.trim() } : {}),
      limit: nextLimit,
    });
  }

  function handleClear() {
    setSrcip("");
    setDhost("");
    setUser("");
    setLimit(DEFAULT_LIMIT);
    setOffset(0);
    setSubmitted(null);
    setSelectedRow(null);
  }

  const columns = buildColumns(isDesktop, setSelectedRow);
  const showPagination =
    submitted !== null &&
    !query.isPending &&
    !query.isError &&
    (rows.length > 0 || offset > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Raw log search"
        subtitle="Search raw FortiGate syslog rows within the selected global time range. The backend returns at most 200 rows per request."
        metadata={
          <InfoTooltip
            label="About raw and effective bytes"
            content="Raw sentbyte/rcvdbyte values come directly from the syslog record. Effective eff_sentbyte/eff_rcvdbyte values apply anti-double-count normalization for session start and delta accounting."
          />
        }
      />

      <form
        onSubmit={handleSubmit}
        aria-label="Raw log search filters"
        className="space-y-4 rounded-lg border border-border bg-card p-4"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="raw-srcip">Source IP</Label>
            <Input
              id="raw-srcip"
              name="srcip"
              autoComplete="off"
              spellCheck={false}
              value={srcip}
              onChange={(event) => setSrcip(event.target.value)}
              placeholder="e.g. 10.10.20.15"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="raw-dhost">Destination host</Label>
            <Input
              id="raw-dhost"
              name="dhost"
              autoComplete="off"
              spellCheck={false}
              value={dhost}
              onChange={(event) => setDhost(event.target.value)}
              placeholder="e.g. api.example.com"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="raw-user">User</Label>
            <Input
              id="raw-user"
              name="user"
              autoComplete="off"
              spellCheck={false}
              value={user}
              onChange={(event) => setUser(event.target.value)}
              placeholder="e.g. alice"
            />
          </div>
        </div>

        <ExpandableRow summary="More filters" toggleLabel="More filters">
          <div className="max-w-xs space-y-2">
            <Label htmlFor="raw-limit">Row limit</Label>
            <Select
              value={String(limit)}
              onValueChange={(value) => setLimit(clampLimit(Number(value)))}
            >
              <SelectTrigger id="raw-limit" aria-label="Row limit">
                <SelectValue placeholder="Select row limit" />
              </SelectTrigger>
              <SelectContent>
                {LIMIT_OPTIONS.map((option) => (
                  <SelectItem key={option} value={String(option)}>
                    {option} rows
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Maximum 200 rows per request.</p>
          </div>
        </ExpandableRow>

        <div className="flex flex-wrap gap-2">
          <Button type="submit">
            <Search className="h-4 w-4" aria-hidden="true" />
            Apply filters
          </Button>
          <Button type="button" variant="outline" onClick={handleClear}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Clear filters
          </Button>
        </div>
      </form>

      <section aria-label="Raw log results">
        <TableCard
          title="Search results"
          description="Select a row to inspect all raw log fields and compare raw vs effective bytes."
        >
          {submitted === null ? (
            <EmptyState description="Enter one or more filters and choose Apply filters to search raw logs for the selected range." />
          ) : (
            <div className="space-y-4">
              <DataTable
                columns={columns}
                rows={rows}
                rowKey={(row) => `${row.ts}-${row.sessionid}-${row.logid}-${row.srcip}`}
                caption="Raw log search results"
                ariaLabel="Raw log results"
                isLoading={query.isPending}
                isError={query.isError}
                error={query.error}
                onRetry={() => void query.refetch()}
                emptyDescription="No raw logs matched the selected range and filters."
                emptyActionLabel={guidance.label}
                onEmptyAction={guidance.onAction}
                renderExpanded={isDesktop ? (row) => <RawLogDetail row={row} /> : undefined}
              />
              {showPagination ? (
                <PaginationBar
                  rowsReturned={rows.length}
                  limit={limit}
                  offset={offset}
                  onOffsetChange={(next) => {
                    setOffset(next);
                    setSelectedRow(null);
                  }}
                />
              ) : null}
            </div>
          )}
        </TableCard>
      </section>

      {selectedRow && !isDesktop ? (
        <Sheet
          open={selectedRow !== null}
          onOpenChange={(open) => {
            if (!open) setSelectedRow(null);
          }}
        >
          <SheetContent
            side={isMobile ? "bottom" : "right"}
            title="Raw log details"
            description="Full raw log fields and byte accounting comparison."
          >
            <RawLogDetail row={selectedRow} />
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}
