import { useMemo, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useUtmEvents, type UtmEventParams } from "@/lib/api/moduleQueries";
import type { UtmEventRow, UtmSummaryRow } from "@/lib/api/moduleTypes";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { MonoText } from "@/components/primitives/MonoText";
import { SeverityBadge } from "@/components/primitives/SeverityBadge";
import { PaginationBar } from "@/components/crud/PaginationBar";
import { emptyGuidance } from "@/lib/empty-guidance";
import { severityLabel, severityLevel } from "../security-utils";

const ALL = "all";
const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
const STANDARD_SUBTYPES = [
  "ips",
  "webfilter",
  "dns",
  "virus",
  "app-ctrl",
  "anomaly",
  "dlp",
  "emailfilter",
] as const;
const PAGE_LIMIT = 50;

const COLUMNS: DataTableColumn<UtmEventRow>[] = [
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
    key: "event",
    header: "Event",
    sortValue: (row) => row.attack_name || row.category || row.subtype,
    cell: (row) => (
      <div className="min-w-44 space-y-1">
        <span className="block font-medium text-foreground">
          {row.attack_name || row.category || row.subtype || "Unknown event"}
        </span>
        <SeverityBadge severity={severityLevel(row.severity)} label={severityLabel(row.severity)} />
        <span className="block text-xs text-muted-foreground">
          {row.subtype} · {row.action}
          {row.cve ? ` · ${row.cve}` : ""}
        </span>
      </div>
    ),
  },
  {
    key: "source",
    header: "Source",
    sortValue: (row) => row.srcip,
    cell: (row) => (
      <div className="min-w-36 space-y-1">
        <MonoText value={row.srcip || "—"} label="source IP" copyable={Boolean(row.srcip)} />
        <span className="block text-xs text-muted-foreground">
          {row.srccountry || "Unknown"} → {row.dstcountry || "Unknown"} ·{" "}
          {row.user || "Unauthenticated"}
        </span>
      </div>
    ),
  },
  {
    key: "target",
    header: "Target",
    sortValue: (row) => row.dhost || row.dstip,
    cell: (row) => (
      <div className="min-w-36 space-y-1 text-xs">
        <span className="block break-all text-foreground">{row.dhost || "No hostname"}</span>
        {row.url ? <span className="block break-all text-muted-foreground">{row.url}</span> : null}
        <span className="block text-muted-foreground">
          <code className="type-mono-data">{row.dstip}</code>:{row.dstport}
        </span>
      </div>
    ),
  },
];

interface UtmEventsPanelProps {
  summaryRows: UtmSummaryRow[];
}

export function UtmEventsPanel({ summaryRows }: UtmEventsPanelProps) {
  const filters = useGlobalFilters();
  const [subtypeInput, setSubtypeInput] = useState(ALL);
  const [severityInput, setSeverityInput] = useState(ALL);
  const [offset, setOffset] = useState(0);
  const [submitted, setSubmitted] = useState<UtmEventParams>({});

  const subtypeOptions = useMemo(() => {
    const merged = new Set<string>(STANDARD_SUBTYPES);
    for (const row of summaryRows) {
      const value = row.subtype.trim();
      if (value) merged.add(value);
    }
    return [...merged];
  }, [summaryRows]);

  const params: UtmEventParams = {
    ...submitted,
    limit: PAGE_LIMIT,
    offset,
  };
  const query = useUtmEvents(filters, params, true);
  const rows = query.data ?? [];
  const guidance = emptyGuidance(filters, () => void query.refetch());

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOffset(0);
    setSubmitted({
      ...(subtypeInput !== ALL ? { subtype: subtypeInput } : {}),
      ...(severityInput !== ALL ? { severity: severityInput } : {}),
    });
  }

  function onClear() {
    setSubtypeInput(ALL);
    setSeverityInput(ALL);
    setOffset(0);
    setSubmitted({});
  }

  const showPagination = !query.isPending && !query.isError && (rows.length > 0 || offset > 0);

  return (
    <section aria-label="UTM events">
      <ChartCard
        title="UTM event details"
        description="Engineer-only event-level UTM records. Next is enabled only when a full page of 50 rows is returned."
        action={
          <form
            onSubmit={onSubmit}
            className="flex flex-wrap items-end gap-2"
            aria-label="UTM event filters"
          >
            <div className="space-y-1">
              <Label htmlFor="utm-subtype">Subtype</Label>
              <Select value={subtypeInput} onValueChange={setSubtypeInput}>
                <SelectTrigger id="utm-subtype" aria-label="Subtype" className="w-40">
                  <SelectValue placeholder="All subtypes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All subtypes</SelectItem>
                  {subtypeOptions.map((subtype) => (
                    <SelectItem key={subtype} value={subtype}>
                      {subtype}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="utm-severity">Severity</Label>
              <Select value={severityInput} onValueChange={setSeverityInput}>
                <SelectTrigger id="utm-severity" aria-label="Severity" className="w-36">
                  <SelectValue placeholder="All severities" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All severities</SelectItem>
                  {SEVERITIES.map((severity) => (
                    <SelectItem key={severity} value={severity}>
                      {severityLabel(severity)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
        <div className="space-y-4">
          <DataTable
            columns={COLUMNS}
            rows={rows}
            rowKey={(row) => `${row.ts}-${row.sessionid}-${row.srcip}-${row.subtype}`}
            caption="UTM event details"
            ariaLabel="UTM events"
            isLoading={query.isPending}
            isError={query.isError}
            error={query.error}
            onRetry={() => void query.refetch()}
            emptyDescription="No UTM events matched the selected range and filters."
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
      </ChartCard>
    </section>
  );
}
