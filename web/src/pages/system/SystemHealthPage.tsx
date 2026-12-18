import { useMemo } from "react";
import { AlertTriangle } from "lucide-react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useAuth } from "@/providers/AuthProvider";
import { useClockSkew, useHealth } from "@/lib/api/moduleQueries";
import type { HealthPoint } from "@/lib/api/moduleTypes";
import { formatDateTime, formatNumber } from "@/lib/format";
import { ChartCard, type ChartTableData } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { KpiCard } from "@/components/primitives/KpiCard";
import { MetricMethodologyBadge } from "@/components/primitives/MetricMethodologyBadge";
import { MonoText } from "@/components/primitives/MonoText";
import { PageHeader } from "@/components/primitives/PageHeader";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { emptyGuidance } from "@/lib/empty-guidance";
import { ClockSkewPanel } from "./components/ClockSkewPanel";
import { HealthTrendChart, buildHealthTableData } from "./components/HealthChart";

const ONE_HOUR_MS = 60 * 60 * 1000;
const EMPTY_HEALTH: HealthPoint[] = [];

/** Auto-clamps the clock-skew window to the last hour (ClickHouse guardrail). */
export function clampSkewWindow(
  fromIso: string,
  toIso: string,
): { from: string; to: string; clamped: boolean } {
  const to = new Date(toIso);
  const from = new Date(fromIso);
  if (Number.isNaN(to.getTime()) || Number.isNaN(from.getTime())) {
    return { from: fromIso, to: toIso, clamped: false };
  }
  if (to.getTime() - from.getTime() <= ONE_HOUR_MS) return { from: fromIso, to: toIso, clamped: false };
  return {
    from: new Date(to.getTime() - ONE_HOUR_MS).toISOString(),
    to: toIso,
    clamped: true,
  };
}

function latestPerDevice(rows: HealthPoint[]): HealthPoint[] {
  const map = new Map<string, HealthPoint>();
  for (const row of rows) {
    const key = `${row.devid}/${row.vd}`;
    const previous = map.get(key);
    if (!previous || row.ts > previous.ts) map.set(key, row);
  }
  return [...map.values()].sort(
    (left, right) => left.devid.localeCompare(right.devid) || left.vd.localeCompare(right.vd),
  );
}

const LATEST_COLUMNS: DataTableColumn<HealthPoint>[] = [
  {
    key: "device",
    header: "Device",
    sortValue: (row) => row.devid,
    cell: (row) => (
      <div className="min-w-36">
        <span className="block font-medium text-foreground">{row.devname || row.devid}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          <MonoText value={row.devid} label="device" copyable />
          <span>
            · {row.vd} · {formatDateTime(row.ts)}
          </span>
        </span>
      </div>
    ),
  },
  {
    key: "cpu",
    header: "CPU (%)",
    align: "right",
    sortValue: (row) => row.cpu_pct,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.cpu_pct)}%</span>,
  },
  {
    key: "memory",
    header: "Memory (%)",
    align: "right",
    sortValue: (row) => row.mem_pct,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.mem_pct)}%</span>,
  },
  {
    key: "disk",
    header: "Disk (%)",
    align: "right",
    sortValue: (row) => row.disk_pct,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.disk_pct)}%</span>,
  },
  {
    key: "sessions",
    header: "Sessions",
    align: "right",
    sortValue: (row) => row.total_sessions,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.total_sessions)}</span>,
  },
  {
    key: "cps",
    header: "CPS (setup_rate_cps)",
    align: "right",
    sortValue: (row) => row.setup_rate_cps,
    cell: (row) => <span className="tabular-nums font-medium">{formatNumber(row.setup_rate_cps)}</span>,
  },
  {
    key: "mode",
    header: "Mode",
    sortValue: (row) => row.conserve_mode,
    cell: (row) => (
      <StatusBadge
        status={row.conserve_mode === 1 ? "danger" : "ok"}
        label={row.conserve_mode === 1 ? "Conserve mode" : "Normal"}
      />
    ),
  },
];

export function SystemHealthPage() {
  const filters = useGlobalFilters();
  const { user } = useAuth();
  const canSkew = user?.role === "admin" || user?.role === "network_engineer";

  const health = useHealth(filters, 200);
  const rows = health.data ?? EMPTY_HEALTH;

  const skewWindow = useMemo(
    () => clampSkewWindow(filters.from, filters.to),
    [filters.from, filters.to],
  );
  const skew = useClockSkew(skewWindow.from, skewWindow.to, filters.devid, canSkew);
  const latest = useMemo(() => latestPerDevice(rows), [rows]);
  const tableData = useMemo<ChartTableData>(() => buildHealthTableData(rows), [rows]);
  const guidance = emptyGuidance(filters, () => void health.refetch());

  const conserveActive = latest.some((row) => row.conserve_mode === 1);
  const maxCps = latest.reduce((best, row) => Math.max(best, row.setup_rate_cps), 0);
  const maxCpu = latest.reduce((best, row) => Math.max(best, row.cpu_pct), 0);
  const maxMem = latest.reduce((best, row) => Math.max(best, row.mem_pct), 0);

  const cpuStatus = maxCpu >= 90 ? "critical" : maxCpu >= 75 ? "warning" : "ok";
  const cpuLabel = maxCpu >= 90 ? "Critical" : maxCpu >= 75 ? "High" : "Normal";
  const memStatus = maxMem >= 90 ? "critical" : maxMem >= 75 ? "warning" : "ok";
  const memLabel = maxMem >= 90 ? "Critical" : maxMem >= 75 ? "High" : "Normal";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Device health"
        subtitle="CPU, memory, disk, sessions, and CPS from FortiGate device health telemetry, plus NTP clock-skew diagnostics. CPS comes exclusively from fgt_device_health.setup_rate_cps (perf-stat), never from traffic log counts."
        metadata={
          <>
            <MetricMethodologyBadge />
            <InfoTooltip
              label="About CPS and device health metrics"
              content="CPS (connections per second) comes exclusively from fgt_device_health.setup_rate_cps (perf-stat setuprate). It is never derived from traffic log row counts; traffic log count is EPS, not CPS."
            />
          </>
        }
      />

      {conserveActive ? (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-lg border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-fg sm:flex-row sm:items-start"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <StatusBadge status="danger" label="Conserve mode active" />
            <p className="font-semibold">At least one device is in conserve mode.</p>
            <p className="text-pretty">
              Conserve mode limits new sessions to protect memory. Review CPU, memory, and session
              counts below.
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Highest CPU"
          value={`${formatNumber(maxCpu)}%`}
          description="Highest latest sample across reporting devices."
          status={cpuStatus}
          statusLabel={cpuLabel}
          isLoading={health.isPending}
        />
        <KpiCard
          title="Highest memory"
          value={`${formatNumber(maxMem)}%`}
          description="Highest latest sample across reporting devices."
          status={memStatus}
          statusLabel={memLabel}
          isLoading={health.isPending}
        />
        <KpiCard
          title="Highest CPS (setup_rate_cps)"
          value={formatNumber(maxCps)}
          description="Exclusive source: setup_rate_cps from perf-stat telemetry; never derived from traffic log counts."
          status="info"
          statusLabel="perf-stat"
          isLoading={health.isPending}
        />
        <KpiCard
          title="Conserve mode"
          value={conserveActive ? "Active" : "Normal"}
          description="Based on the latest health sample per device."
          status={conserveActive ? "critical" : "ok"}
          statusLabel={conserveActive ? "Needs attention" : "Healthy"}
          isLoading={health.isPending}
        />
      </div>

      <section aria-label="Health metrics trend">
        <ChartCard
          title="CPU, memory, disk, sessions & CPS"
          description="CPS comes exclusively from fgt_device_health.setup_rate_cps (perf-stat), never from traffic log counts."
          info={
            <InfoTooltip
              label="About device health time series"
              content="CPU, memory, and disk are percentages. Sessions counts active sessions. CPS is taken exclusively from fgt_device_health.setup_rate_cps; traffic log row counts are EPS, not CPS."
            />
          }
          isLoading={health.isPending}
          isError={health.isError}
          error={health.error}
          onRetry={() => void health.refetch()}
          isEmpty={!health.isPending && !health.isError && rows.length === 0}
          emptyMessage="No device health samples matched this range and filters."
          emptyActionLabel={guidance.label}
          onEmptyAction={guidance.onAction}
          tableData={tableData}
        >
          <HealthTrendChart rows={rows} />
        </ChartCard>
      </section>

      <section aria-label="Latest device health">
        <ChartCard
          title="Latest health per device"
          description="Most recent sample per device and VDOM."
        >
          <DataTable
            columns={LATEST_COLUMNS}
            rows={latest}
            rowKey={(row) => `${row.devid}/${row.vd}`}
            caption="Latest device health metrics per device and VDOM"
            ariaLabel="Latest health per device"
            isLoading={health.isPending}
            isError={health.isError}
            error={health.error}
            onRetry={() => void health.refetch()}
            emptyDescription="No device health samples matched this range and filters."
            emptyActionLabel={guidance.label}
            onEmptyAction={guidance.onAction}
          />
        </ChartCard>
      </section>

      {canSkew ? (
        <ClockSkewPanel filters={filters} query={skew} clamped={skewWindow.clamped} />
      ) : (
        <p className="text-sm text-muted-foreground text-pretty" role="note">
          Clock-skew diagnostics are available to network engineers and administrators. Device
          health metrics remain visible.
        </p>
      )}
    </div>
  );
}
