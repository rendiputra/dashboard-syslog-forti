import { useMemo } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { BandwidthRow } from "@/lib/api/moduleTypes";
import { formatBytes, formatNumber } from "@/lib/format";
import {
  aggregateBandwidthRows,
  buildBandwidthChartOption,
  formatBandwidthBucketLabel,
} from "@/lib/charts/bandwidth";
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

function buildBandwidthTable(rows: BandwidthRow[], groupBy: BandwidthGroupBy): ChartTableData {
  const aggregated = aggregateBandwidthRows(rows, groupBy);
  return {
    columns: [
      { key: "bucket", label: "Bucket" },
      { key: "device", label: "Device" },
      ...(groupBy === "vwlname" ? [{ key: "vwlname", label: "SD-WAN rule" }] : []),
      { key: "sent", label: "Sent", align: "right" },
      { key: "received", label: "Received", align: "right" },
      { key: "total", label: "Total", align: "right" },
    ],
    rows: aggregated.map((row) => ({
      bucket: formatBandwidthBucketLabel(row.bucket),
      device: row.deviceKey,
      ...(groupBy === "vwlname" ? { vwlname: row.vwlnameLabel || "—" } : {}),
      sent: formatBytes(row.sent_bytes),
      received: formatBytes(row.rcvd_bytes),
      total: formatBytes(row.sent_bytes + row.rcvd_bytes),
    })),
  };
}

function BandwidthTrendChart({
  rows,
  groupBy,
}: {
  rows: BandwidthRow[];
  groupBy: BandwidthGroupBy;
}) {
  const option = useMemo(() => buildBandwidthChartOption(rows, groupBy), [rows, groupBy]);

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
          <BandwidthTrendChart rows={query.data ?? []} groupBy={groupBy} />
          {groupBy === "vwlname" && (query.data?.length ?? 0) > 0 ? (
            <p className="text-xs text-muted-foreground text-pretty">
              Rows are grouped by SD-WAN rule (vwlname) and device per time bucket; rules shared
              by multiple devices are labeled with the device, giving{" "}
              {formatNumber(query.data?.length ?? 0)} input rows. Chart lines remain separate per
              FortiGate.
            </p>
          ) : null}
        </div>
      </ChartCard>
    </section>
  );
}
