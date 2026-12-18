import { useMemo, useState } from "react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useSdwanSeries } from "@/lib/api/moduleQueries";
import type { SdwanPoint } from "@/lib/api/moduleTypes";
import { formatDateTime, formatNumber } from "@/lib/format";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChartCard, type ChartTableData } from "@/components/primitives/ChartCard";
import { ChartContainer } from "@/components/primitives/ChartContainer";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { KpiCard } from "@/components/primitives/KpiCard";
import { PageHeader } from "@/components/primitives/PageHeader";
import { StatusBadge, type StatusBadgeStatus } from "@/components/primitives/StatusBadge";
import { emptyGuidance } from "@/lib/empty-guidance";

const ALL = "all";
const EMPTY_SDWAN: SdwanPoint[] = [];

export function sdwanStatus(status: string): { status: StatusBadgeStatus; label: string } {
  const normalized = status.trim().toLowerCase();
  if (normalized === "up") return { status: "ok", label: "Up" };
  if (normalized === "down" || normalized === "fail") return { status: "danger", label: "Down" };
  if (normalized === "degraded" || normalized === "warn") return { status: "warning", label: "Degraded" };
  return { status: "neutral", label: status ? `${status.charAt(0).toUpperCase()}${status.slice(1)}` : "Unknown" };
}

function formatClock(value: number): string {
  return new Date(value).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

function latestPerKey(rows: SdwanPoint[]): SdwanPoint[] {
  const map = new Map<string, SdwanPoint>();
  for (const row of rows) {
    const key = `${row.healthcheck}/${row.interface}`;
    const previous = map.get(key);
    if (!previous || row.ts > previous.ts) map.set(key, row);
  }
  return [...map.values()].sort(
    (left, right) =>
      left.healthcheck.localeCompare(right.healthcheck) ||
      left.interface.localeCompare(right.interface),
  );
}

function buildOption(rows: SdwanPoint[]): Record<string, unknown> {
  const sorted = [...rows].sort((left, right) => left.ts.localeCompare(right.ts));
  const toXY = (pick: (row: SdwanPoint) => number) =>
    sorted.map((row) => [new Date(row.ts).getTime(), pick(row)] as [number, number]);
  return {
    tooltip: { trigger: "axis" },
    legend: { data: ["Latency (ms)", "Jitter (ms)", "Packet loss (%)"], type: "scroll" },
    grid: { left: 48, right: 48, top: 36, bottom: 28 },
    xAxis: {
      type: "time",
      axisLabel: { formatter: (value: number) => formatClock(value) },
    },
    yAxis: [
      { type: "value", name: "ms" },
      { type: "value", name: "%", axisLabel: { formatter: "{value}%" } },
    ],
    series: [
      { name: "Latency (ms)", type: "line", smooth: true, data: toXY((row) => row.latency_ms) },
      { name: "Jitter (ms)", type: "line", smooth: true, data: toXY((row) => row.jitter_ms) },
      {
        name: "Packet loss (%)",
        type: "line",
        smooth: true,
        yAxisIndex: 1,
        data: toXY((row) => row.packetloss_pc),
      },
    ],
  };
}

function buildTableData(rows: SdwanPoint[]): ChartTableData {
  const sorted = [...rows].sort((left, right) => left.ts.localeCompare(right.ts));
  return {
    columns: [
      { key: "time", label: "Time" },
      { key: "healthcheck", label: "Healthcheck" },
      { key: "interface", label: "Interface" },
      { key: "status", label: "Status" },
      { key: "latency", label: "Latency (ms)", align: "right" },
      { key: "jitter", label: "Jitter (ms)", align: "right" },
      { key: "loss", label: "Packet loss (%)", align: "right" },
      { key: "event", label: "Event" },
    ],
    rows: sorted.map((row) => ({
      time: formatDateTime(row.ts),
      healthcheck: row.healthcheck,
      interface: row.interface,
      status: sdwanStatus(row.status).label,
      latency: formatNumber(row.latency_ms),
      jitter: formatNumber(row.jitter_ms),
      loss: formatNumber(row.packetloss_pc),
      event: row.eventtype || "probe",
    })),
  };
}

const LATEST_COLUMNS: DataTableColumn<SdwanPoint>[] = [
  {
    key: "healthcheck",
    header: "Healthcheck",
    sortValue: (row) => row.healthcheck,
    cell: (row) => <span className="font-medium text-foreground">{row.healthcheck || "—"}</span>,
  },
  {
    key: "interface",
    header: "Interface",
    sortValue: (row) => row.interface,
    cell: (row) => <span className="text-foreground">{row.interface || "—"}</span>,
  },
  {
    key: "status",
    header: "Status",
    sortValue: (row) => row.status,
    cell: (row) => {
      const assessment = sdwanStatus(row.status);
      return <StatusBadge status={assessment.status} label={assessment.label} />;
    },
  },
  {
    key: "latency",
    header: "Latency (ms)",
    align: "right",
    sortValue: (row) => row.latency_ms,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.latency_ms)}</span>,
  },
  {
    key: "jitter",
    header: "Jitter (ms)",
    align: "right",
    sortValue: (row) => row.jitter_ms,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.jitter_ms)}</span>,
  },
  {
    key: "loss",
    header: "Packet loss (%)",
    align: "right",
    sortValue: (row) => row.packetloss_pc,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.packetloss_pc)}</span>,
  },
  {
    key: "ts",
    header: "Last sample",
    sortValue: (row) => row.ts,
    cell: (row) => <span className="tabular-nums">{formatDateTime(row.ts)}</span>,
  },
];

export function SdwanPage() {
  const filters = useGlobalFilters();
  const query = useSdwanSeries(filters, 500);
  const rows = query.data ?? EMPTY_SDWAN;

  const healthchecks = useMemo(
    () => [...new Set(rows.map((row) => row.healthcheck).filter(Boolean))].sort(),
    [rows],
  );
  const interfaces = useMemo(
    () => [...new Set(rows.map((row) => row.interface).filter(Boolean))].sort(),
    [rows],
  );

  const [selectedHc, setSelectedHc] = useState(ALL);
  const [selectedInterface, setSelectedInterface] = useState(ALL);
  const effectiveHc = selectedHc !== ALL && healthchecks.includes(selectedHc) ? selectedHc : ALL;
  const effectiveInterface =
    selectedInterface !== ALL && interfaces.includes(selectedInterface) ? selectedInterface : ALL;

  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          (effectiveHc === ALL || row.healthcheck === effectiveHc) &&
          (effectiveInterface === ALL || row.interface === effectiveInterface),
      ),
    [rows, effectiveHc, effectiveInterface],
  );
  const option = useMemo(() => buildOption(filtered), [filtered]);
  const tableData = useMemo(() => buildTableData(filtered), [filtered]);
  const latest = useMemo(() => latestPerKey(rows), [rows]);
  const guidance = emptyGuidance(filters, () => void query.refetch());

  const allUp = latest.length > 0 && latest.every((row) => row.status.toLowerCase() === "up");
  const latestValue = latest.length === 0 ? "No data" : allUp ? "All up" : "Degraded";
  const latestStatus = latest.length === 0 ? "neutral" : allUp ? "ok" : "warning";
  const latestLabel = latest.length === 0 ? "No data" : allUp ? "Healthy" : "Needs attention";

  return (
    <div className="space-y-6">
      <PageHeader
        title="SD-WAN & ISP SLA"
        subtitle="Latency, jitter, and packet loss per healthcheck and interface, with latest SLA status and failover timeline."
        metadata={
          <InfoTooltip
            label="About SD-WAN SLA measurements"
            content="SD-WAN SLA telemetry comes from FortiGate healthcheck probes. Latency and jitter are measured in milliseconds; packet loss is measured in percent."
          />
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          title="Healthchecks monitored"
          value={formatNumber(healthchecks.length)}
          description="Distinct healthchecks observed in the selected range."
          status="info"
          statusLabel="Monitored"
          isLoading={query.isPending}
        />
        <KpiCard
          title="Series points"
          value={formatNumber(filtered.length)}
          description="SLA samples after active selectors."
          status="info"
          statusLabel="Selected series"
          isLoading={query.isPending}
        />
        <KpiCard
          title="Latest status"
          value={latestValue}
          description={
            latest.length === 0
              ? "No healthcheck samples in the selected range."
              : latest
                  .map((row) => `${row.healthcheck}/${row.interface}: ${sdwanStatus(row.status).label}`)
                  .join(" · ")
          }
          status={latestStatus}
          statusLabel={latestLabel}
          isLoading={query.isPending}
        />
      </div>

      <section aria-label="SD-WAN SLA chart">
        <ChartCard
          title="Latency, jitter & packet loss"
          description="Latency and jitter in milliseconds (left axis) and packet loss in percent (right axis) over time."
          isLoading={query.isPending}
          isError={query.isError}
          error={query.error}
          onRetry={() => void query.refetch()}
          isEmpty={!query.isPending && !query.isError && filtered.length === 0}
          emptyMessage="No SD-WAN SLA points matched this selection."
          emptyActionLabel={guidance.label}
          onEmptyAction={guidance.onAction}
          tableData={tableData}
          action={
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="sdwan-hc">Healthcheck</Label>
                <Select value={effectiveHc} onValueChange={setSelectedHc}>
                  <SelectTrigger id="sdwan-hc" aria-label="Healthcheck" className="w-40">
                    <SelectValue placeholder="All healthchecks" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All healthchecks</SelectItem>
                    {healthchecks.map((healthcheck) => (
                      <SelectItem key={healthcheck} value={healthcheck}>
                        {healthcheck}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sdwan-iface">Interface</Label>
                <Select value={effectiveInterface} onValueChange={setSelectedInterface}>
                  <SelectTrigger id="sdwan-iface" aria-label="Interface" className="w-36">
                    <SelectValue placeholder="All interfaces" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All interfaces</SelectItem>
                    {interfaces.map((iface) => (
                      <SelectItem key={iface} value={iface}>
                        {iface}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          }
        >
          <ChartContainer
            kind="base"
            option={option}
            height={320}
            ariaLabel="SD-WAN latency, jitter, and packet loss chart"
          />
        </ChartCard>
      </section>

      <section aria-label="Latest SLA status">
        <ChartCard
          title="Latest SLA status"
          description="Most recent sample per healthcheck and interface."
        >
          <DataTable
            columns={LATEST_COLUMNS}
            rows={latest}
            rowKey={(row) => `${row.healthcheck}/${row.interface}`}
            caption="Latest SD-WAN SLA status per healthcheck and interface"
            ariaLabel="Latest SLA status"
            isLoading={query.isPending}
            isError={query.isError}
            error={query.error}
            onRetry={() => void query.refetch()}
            emptyDescription="No SD-WAN SLA samples matched this range and filters."
            emptyActionLabel={guidance.label}
            onEmptyAction={guidance.onAction}
          />
        </ChartCard>
      </section>

      <section aria-label="Status and failover timeline">
        <ChartCard
          title="Status & failover timeline"
          description="Recent status changes and failover events, newest first."
          isLoading={query.isPending}
          isError={query.isError}
          error={query.error}
          onRetry={() => void query.refetch()}
          isEmpty={!query.isPending && !query.isError && filtered.length === 0}
          emptyMessage="No status changes matched this selection."
          emptyActionLabel={guidance.label}
          onEmptyAction={guidance.onAction}
        >
          <ol aria-label="Status and failover timeline" className="space-y-2">
            {[...filtered]
              .sort((left, right) => right.ts.localeCompare(left.ts))
              .slice(0, 30)
              .map((row, index) => {
                const assessment = sdwanStatus(row.status);
                return (
                  <li
                    key={`${row.ts}-${row.healthcheck}-${row.interface}-${index}`}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm"
                  >
                    <span className="tabular-nums text-xs text-muted-foreground">
                      {formatDateTime(row.ts)}
                    </span>
                    <StatusBadge status={assessment.status} label={assessment.label} />
                    <span className="font-medium text-foreground">
                      {row.healthcheck} · {row.interface}
                    </span>
                    {row.eventtype ? (
                      <span className="text-xs text-muted-foreground">{row.eventtype}</span>
                    ) : null}
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {formatNumber(row.latency_ms)} ms · jitter {formatNumber(row.jitter_ms)} ms ·
                      loss {formatNumber(row.packetloss_pc)}%
                    </span>
                  </li>
                );
              })}
          </ol>
        </ChartCard>
      </section>
    </div>
  );
}
