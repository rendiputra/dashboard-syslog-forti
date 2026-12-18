import { useMemo } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { BandwidthRow } from "@/lib/api/moduleTypes";
import { formatBytes, formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ChartCard, type ChartTableData } from "@/components/primitives/ChartCard";
import { ChartContainer } from "@/components/primitives/ChartContainer";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { emptyGuidance } from "../traffic-utils";

export type BandwidthGroupBy = "" | "vwlname";

interface BandwidthPanelProps {
  filters: GlobalFilters;
  groupBy: BandwidthGroupBy;
  onGroupByChange: (value: BandwidthGroupBy) => void;
  query: UseQueryResult<BandwidthRow[]>;
}

function formatClock(value: number): string {
  return new Date(value).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatBucket(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function buildBandwidthTable(rows: BandwidthRow[], groupBy: BandwidthGroupBy): ChartTableData {
  const sorted = [...rows].sort(
    (left, right) =>
      left.bucket.localeCompare(right.bucket) ||
      (left.vwlname ?? "").localeCompare(right.vwlname ?? "") ||
      left.devid.localeCompare(right.devid) ||
      left.vd.localeCompare(right.vd),
  );
  return {
    columns: [
      { key: "time", label: "Time" },
      ...(groupBy === "vwlname" ? [{ key: "vwlname", label: "SD-WAN rule" }] : []),
      { key: "device", label: "Device / VDOM" },
      { key: "sent", label: "Sent", align: "right" },
      { key: "received", label: "Received", align: "right" },
      { key: "volume", label: "Volume", align: "right" },
    ],
    rows: sorted.map((row) => ({
      time: formatBucket(row.bucket),
      ...(groupBy === "vwlname" ? { vwlname: row.vwlname || "—" } : {}),
      device: `${row.devid} / ${row.vd}`,
      sent: formatBytes(row.sent_bytes),
      received: formatBytes(row.rcvd_bytes),
      volume: formatBytes(row.sent_bytes + row.rcvd_bytes),
    })),
  };
}

function BandwidthTrendChart({ rows }: { rows: BandwidthRow[] }) {
  const option = useMemo(() => {
    const sorted = [...rows].sort((left, right) => left.bucket.localeCompare(right.bucket));
    return {
      tooltip: { trigger: "axis" },
      legend: { data: ["Sent", "Received", "Total"] },
      grid: { left: 56, right: 16, top: 36, bottom: 26 },
      xAxis: {
        type: "time",
        axisLabel: { formatter: (value: number) => formatClock(value) },
      },
      yAxis: {
        type: "value",
        axisLabel: { formatter: (value: number) => formatBytes(value) },
      },
      series: [
        {
          name: "Sent",
          type: "line",
          smooth: true,
          areaStyle: { opacity: 0.2 },
          data: sorted.map((row) => [new Date(row.bucket).getTime(), row.sent_bytes]),
        },
        {
          name: "Received",
          type: "line",
          smooth: true,
          areaStyle: { opacity: 0.1 },
          data: sorted.map((row) => [new Date(row.bucket).getTime(), row.rcvd_bytes]),
        },
        {
          name: "Total",
          type: "line",
          smooth: true,
          data: sorted.map((row) => [
            new Date(row.bucket).getTime(),
            row.sent_bytes + row.rcvd_bytes,
          ]),
        },
      ],
    } as Record<string, unknown>;
  }, [rows]);

  return (
    <ChartContainer
      kind="base"
      option={option}
      height={256}
      ariaLabel="Traffic volume trend in bytes per minute (syslog-based)"
    />
  );
}

export function BandwidthPanel({
  filters,
  groupBy,
  onGroupByChange,
  query,
}: BandwidthPanelProps) {
  const tableData = useMemo(
    () => buildBandwidthTable(query.data ?? [], groupBy),
    [query.data, groupBy],
  );
  const guidance = emptyGuidance(filters, () => void query.refetch());
  const isEmpty = !query.isPending && !query.isError && (query.data?.length ?? 0) === 0;

  return (
    <section aria-label="Traffic volume trend">
      <ChartCard
        title="Traffic volume (syslog-based)"
        description="Bytes per minute from normalized syslog volume accounting (eff_sentbyte/eff_rcvdbyte); not wire-rate SNMP."
        info={
          <InfoTooltip
            label="About traffic volume accounting"
            content="Traffic volume is syslog-based accounting (eff_sentbyte/eff_rcvdbyte), not wire-rate or SNMP ifHCInOctets precision. Closed sessions exclude session-start and keep-alive log IDs. CPS comes only from device health setup_rate_cps telemetry."
          />
        }
        isLoading={query.isPending}
        isError={query.isError}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={isEmpty}
        emptyMessage="No traffic volume points matched this range and filters."
        emptyActionLabel={guidance.label}
        onEmptyAction={guidance.onAction}
        tableData={tableData}
        action={
          <div
            className="flex items-center gap-1 rounded-md border border-border p-1"
            role="group"
            aria-label="Bandwidth grouping"
          >
            <Button
              type="button"
              size="sm"
              variant={groupBy === "" ? "default" : "ghost"}
              aria-pressed={groupBy === ""}
              onClick={() => onGroupByChange("")}
            >
              Total
            </Button>
            <Button
              type="button"
              size="sm"
              variant={groupBy === "vwlname" ? "default" : "ghost"}
              aria-pressed={groupBy === "vwlname"}
              onClick={() => onGroupByChange("vwlname")}
            >
              SD-WAN rule (vwlname)
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <BandwidthTrendChart rows={query.data ?? []} />
          {groupBy === "vwlname" && (query.data?.length ?? 0) > 0 ? (
            <p className="text-xs text-muted-foreground text-pretty">
              Rows are grouped by SD-WAN rule (vwlname); {formatNumber(query.data?.length ?? 0)}{" "}
              grouped rows can include multiple devices per time bucket.
            </p>
          ) : null}
        </div>
      </ChartCard>
    </section>
  );
}
