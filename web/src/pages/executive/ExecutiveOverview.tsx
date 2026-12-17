import { useMemo, type ReactNode } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  FileSearch,
  Gauge,
  Globe2,
  HeartPulse,
  MonitorSmartphone,
  Network,
  RefreshCw,
  ScrollText,
  ServerCog,
  Shield,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/providers/AuthProvider";
import { useGlobalFilters, type GlobalFilters } from "@/hooks/useGlobalFilters";
import { useLastUpdated } from "@/hooks/useLastUpdated";
import {
  useBandwidth,
  useDestinations,
  useExecutiveOverview,
  useSankey,
  useTalkers,
} from "@/lib/api/moduleQueries";
import type { BandwidthRow, DestinationRow, SankeyData, TalkerRow } from "@/lib/api/moduleTypes";
import type { ExecutiveOverview as ExecutiveData, WanInterface } from "@/lib/api/types";
import { formatBytes, formatNumber } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { ChartCard, type ChartTableData } from "@/components/primitives/ChartCard";
import { ChartContainer } from "@/components/primitives/ChartContainer";
import { CopyButton } from "@/components/primitives/CopyButton";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { KpiCard } from "@/components/primitives/KpiCard";
import { MetricMethodologyBadge } from "@/components/primitives/MetricMethodologyBadge";
import { MonoText } from "@/components/primitives/MonoText";
import { PageHeader } from "@/components/primitives/PageHeader";
import { Section } from "@/components/primitives/Section";
import { StatusBadge, type StatusBadgeStatus } from "@/components/primitives/StatusBadge";
import { EmptyState } from "@/components/feedback/EmptyState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { LastUpdated } from "@/components/feedback/LastUpdated";
import { SkeletonKpi } from "@/components/feedback/SkeletonKpi";
import { SkeletonList } from "@/components/feedback/SkeletonList";
import { SankeyChart, buildSankeyTableData } from "@/components/charts/SankeyChart";

const EMPTY_WAN: WanInterface[] = [];
const EMPTY_TALKERS: TalkerRow[] = [];
const EMPTY_DESTINATIONS: DestinationRow[] = [];
const EMPTY_SANKEY: SankeyData = { nodes: [], links: [] };

function displayCalculationNote(note: string | undefined): string {
  if (!note) return "Utilization compares syslog traffic volume against provisioned ISP capacity.";
  if (/^Utilisasi berbasis Traffic Volume Accounting/i.test(note)) {
    return "Utilization uses syslog Traffic Volume Accounting (eff_sentbyte/eff_rcvdbyte), not wire-rate SNMP. Peak utilization compares per-minute max(tx, rx) against provisioned capacity.";
  }
  return note;
}

function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${formatNumber(value)}%`;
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

function formatClock(value: number): string {
  return new Date(value).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function peakUtilization(data: ExecutiveData): number | null {
  let best: number | null = null;
  for (const item of data.wan_interfaces) {
    const value = item.peak_utilization_pct ?? item.utilization_pct;
    if (value !== null && (best === null || value > best)) best = value;
  }
  return best;
}

function overviewIsEmpty(data: ExecutiveData): boolean {
  return (
    data.active_devices === 0 &&
    data.active_device_vdoms.length === 0 &&
    data.total_bytes === 0 &&
    data.wan_interfaces.length === 0 &&
    data.threats_high_critical === 0 &&
    data.sdwan.healthchecks.length === 0 &&
    !data.conserve_mode_active &&
    data.config_changes_non_system === 0
  );
}

interface UtilizationAssessment {
  status: Exclude<StatusBadgeStatus, "info">;
  label: string;
}

function utilizationStatus(value: number | null | undefined): UtilizationAssessment {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return { status: "neutral", label: "Not measured" };
  }
  if (value > 100) return { status: "danger", label: "Above capacity" };
  if (value >= 80) return { status: "warning", label: "Near capacity" };
  return { status: "ok", label: "Within capacity" };
}

function siteLabelFor(
  data: ExecutiveData | undefined,
  devid: string,
  vd: string,
): string | undefined {
  if (!data) return undefined;
  return (
    data.device_site_labels[`${devid}\u0000${vd}`]?.executive_label ??
    data.device_site_labels[`${devid}/${vd}`]?.executive_label ??
    data.device_site_labels[devid]?.executive_label
  );
}

function siteSummaryFor(data: ExecutiveData): string {
  const labels = [
    ...new Set(
      Object.values(data.device_site_labels)
        .map((entry) => entry.executive_label)
        .filter((label): label is string => Boolean(label)),
    ),
  ];
  return labels.join(", ");
}

function buildFilterHref(
  path: string,
  filters: GlobalFilters,
  extra?: Record<string, string>,
): string {
  const params = new URLSearchParams();
  if (filters.isPreset && filters.rangePreset) {
    params.set("range", filters.rangePreset);
  } else {
    params.set("from", filters.from);
    params.set("to", filters.to);
  }
  if (filters.devid) params.set("devid", filters.devid);
  if (filters.vd) params.set("vd", filters.vd);
  for (const [key, value] of Object.entries(extra ?? {})) params.set(key, value);
  params.set("view", "eng");
  return `${path}?${params.toString()}`;
}

interface EmptyGuidance {
  label: string;
  onAction: () => void;
}

function emptyGuidance(filters: GlobalFilters, refetch: () => void): EmptyGuidance {
  if (!(filters.isPreset && filters.rangePreset === "24h")) {
    return {
      label: "Expand to last 24 hours",
      onAction: () => filters.setPreset("24h"),
    };
  }
  if (filters.devid || filters.vd) {
    return {
      label: "Clear filters",
      onAction: () => filters.setDevid(""),
    };
  }
  return { label: "Refresh data", onAction: refetch };
}

function buildTrendTable(rows: BandwidthRow[]): ChartTableData {
  const sorted = [...rows].sort((left, right) => left.bucket.localeCompare(right.bucket));
  return {
    columns: [
      { key: "time", label: "Time" },
      { key: "sent", label: "Sent", align: "right" },
      { key: "received", label: "Received", align: "right" },
      { key: "total", label: "Total", align: "right" },
    ],
    rows: sorted.map((row) => ({
      time: formatBucket(row.bucket),
      sent: formatBytes(row.sent_bytes),
      received: formatBytes(row.rcvd_bytes),
      total: formatBytes(row.sent_bytes + row.rcvd_bytes),
    })),
  };
}

function TrafficVolumeTrendChart({ rows }: { rows: BandwidthRow[] }) {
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
      ariaLabel="Traffic volume trend in bytes per minute"
    />
  );
}

function buildWanColumns(
  isEngineer: boolean,
  data: ExecutiveData | undefined,
): DataTableColumn<WanInterface>[] {
  const linkColumn: DataTableColumn<WanInterface> = {
    key: "link",
    header: "ISP link",
    sortValue: (row) => row.display_label || row.interface_name,
    cell: (row) => (
      <div className="min-w-32">
        <span className="font-medium text-foreground">
          {row.display_label || row.interface_name}
        </span>
        <span className="block text-xs text-muted-foreground">{row.interface_name}</span>
      </div>
    ),
  };

  const utilizationColumn = (
    key: string,
    header: string,
    getValue: (row: WanInterface) => number | null,
  ): DataTableColumn<WanInterface> => ({
    key,
    header,
    align: "right",
    sortValue: (row) => getValue(row) ?? -1,
    cell: (row) => <span className="tabular-nums">{formatPercent(getValue(row))}</span>,
  });

  const statusColumn: DataTableColumn<WanInterface> = {
    key: "status",
    header: "Status",
    sortValue: (row) => row.peak_utilization_pct ?? row.utilization_pct ?? -1,
    cell: (row) => {
      const assessment = utilizationStatus(row.peak_utilization_pct ?? row.utilization_pct);
      return <StatusBadge status={assessment.status} label={assessment.label} />;
    },
  };

  if (isEngineer) {
    return [
      linkColumn,
      {
        key: "device",
        header: "Device",
        sortValue: (row) => row.devid,
        cell: (row) => <MonoText value={row.devid} label="device" copyable />,
      },
      {
        key: "vd",
        header: "VDOM",
        sortValue: (row) => row.vd,
        cell: (row) => <MonoText value={row.vd} label="VDOM" copyable />,
      },
      {
        key: "tx",
        header: "TX (Mbps)",
        align: "right",
        sortValue: (row) => row.tx_mbps,
        cell: (row) => <span className="tabular-nums">{formatNumber(row.tx_mbps)}</span>,
      },
      {
        key: "rx",
        header: "RX (Mbps)",
        align: "right",
        sortValue: (row) => row.rx_mbps,
        cell: (row) => <span className="tabular-nums">{formatNumber(row.rx_mbps)}</span>,
      },
      {
        key: "capacity",
        header: "Capacity",
        align: "right",
        sortValue: (row) => row.capacity_mbps ?? -1,
        cell: (row) => (
          <span className="tabular-nums">
            {row.capacity_mbps === null ? "—" : `${formatNumber(row.capacity_mbps)} Mbps`}
          </span>
        ),
      },
      utilizationColumn("utilization", "Utilization", (row) => row.utilization_pct),
      utilizationColumn("peak", "Peak utilization", (row) => row.peak_utilization_pct),
      statusColumn,
    ];
  }

  return [
    linkColumn,
    {
      key: "site",
      header: "Site",
      sortValue: (row) => siteLabelFor(data, row.devid, row.vd) ?? row.devid,
      cell: (row) => (
        <div>
          <span className="text-foreground">
            {siteLabelFor(data, row.devid, row.vd) ?? row.devid}
          </span>
          <span className="block text-xs text-muted-foreground">
            {row.devid} / {row.vd}
          </span>
        </div>
      ),
    },
    {
      key: "capacity",
      header: "Capacity",
      align: "right",
      sortValue: (row) => row.capacity_mbps ?? -1,
      cell: (row) => (
        <span className="tabular-nums">
          {row.capacity_mbps === null ? "Not set" : `${formatNumber(row.capacity_mbps)} Mbps`}
        </span>
      ),
    },
    utilizationColumn("utilization", "Utilization", (row) => row.utilization_pct),
    utilizationColumn("peak", "Peak utilization", (row) => row.peak_utilization_pct),
    statusColumn,
  ];
}

function DeviceFilterCell({ devid, filters }: { devid: string; filters: GlobalFilters }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <button
        type="button"
        onClick={() => filters.setDevid(devid)}
        aria-label={`Filter by device ${devid}`}
        className="type-mono-data inline-flex min-h-11 min-w-11 items-center rounded-sm px-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {devid}
      </button>
      <CopyButton value={devid} label="device" />
    </span>
  );
}

function buildTalkerColumns(
  filters: GlobalFilters,
  traceHref: (ip: string) => string,
): DataTableColumn<TalkerRow>[] {
  return [
    {
      key: "srcip",
      header: "Source IP",
      sortValue: (row) => row.srcip,
      cell: (row) => (
        <span className="inline-flex min-w-0 items-center gap-1">
          <Link
            to={traceHref(row.srcip)}
            aria-label={`Trace source IP ${row.srcip}`}
            className="type-mono-data inline-flex min-h-11 items-center rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {row.srcip}
          </Link>
          <CopyButton value={row.srcip} label="source IP" />
        </span>
      ),
    },
    {
      key: "device",
      header: "Device",
      sortValue: (row) => row.devid,
      cell: (row) => <DeviceFilterCell devid={row.devid} filters={filters} />,
    },
    {
      key: "vd",
      header: "VDOM",
      sortValue: (row) => row.vd,
      cell: (row) => <MonoText value={row.vd} label="VDOM" copyable />,
    },
    {
      key: "app",
      header: "Application",
      sortValue: (row) => row.app,
      cell: (row) => (
        <div className="min-w-32">
          <span className="text-foreground">{row.app || "Unknown"}</span>
          <span className="block text-xs text-muted-foreground">
            {row.appcat || "Uncategorized"} · risk {row.apprisk || "unknown"}
          </span>
        </div>
      ),
    },
    {
      key: "sent",
      header: "Sent",
      align: "right",
      sortValue: (row) => row.sent_bytes,
      cell: (row) => <span className="tabular-nums">{formatBytes(row.sent_bytes)}</span>,
    },
    {
      key: "received",
      header: "Received",
      align: "right",
      sortValue: (row) => row.rcvd_bytes,
      cell: (row) => <span className="tabular-nums">{formatBytes(row.rcvd_bytes)}</span>,
    },
    {
      key: "uniq_dst_ips",
      header: "Unique destination IPs",
      align: "right",
      sortValue: (row) => row.uniq_dst_ips,
      cell: (row) => <span className="tabular-nums">{formatNumber(row.uniq_dst_ips)}</span>,
    },
    {
      key: "uniq_dst_ports",
      header: "Unique destination ports",
      align: "right",
      sortValue: (row) => row.uniq_dst_ports,
      cell: (row) => <span className="tabular-nums">{formatNumber(row.uniq_dst_ports)}</span>,
    },
    {
      key: "scan",
      header: "Scan status",
      sortValue: (row) => (row.scan_suspected ? 1 : 0),
      cell: (row) => (
        <StatusBadge
          status={row.scan_suspected ? "warning" : "neutral"}
          label={row.scan_suspected ? "Scan suspected" : "Normal"}
        />
      ),
    },
  ];
}

function buildDestinationColumns(
  filters: GlobalFilters,
  traceHref: (ip: string) => string,
): DataTableColumn<DestinationRow>[] {
  return [
    {
      key: "dstip",
      header: "Destination IP",
      sortValue: (row) => row.dstip,
      cell: (row) => (
        <span className="inline-flex min-w-0 items-center gap-1">
          <Link
            to={traceHref(row.dstip)}
            aria-label={`Trace destination IP ${row.dstip}`}
            className="type-mono-data inline-flex min-h-11 items-center rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {row.dstip}
          </Link>
          <CopyButton value={row.dstip} label="destination IP" />
        </span>
      ),
    },
    {
      key: "dhost",
      header: "Hostname",
      sortValue: (row) => row.dhost || row.dstip,
      cell: (row) =>
        row.dhost ? (
          <MonoText value={row.dhost} label="hostname" copyable />
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "country",
      header: "Country / city",
      sortValue: (row) => row.dstcountry,
      cell: (row) => (
        <div className="min-w-28">
          <span className="text-foreground">{row.dstcountry || "Unknown"}</span>
          {row.city?.city ? (
            <span className="block text-xs text-muted-foreground">{row.city.city}</span>
          ) : null}
        </div>
      ),
    },
    {
      key: "service",
      header: "Service",
      sortValue: (row) => row.service,
      cell: (row) => (
        <div>
          <span className="text-foreground">{row.service || "Unknown"}</span>
          <span className="block text-xs tabular-nums text-muted-foreground">
            {row.dstport}/{row.proto}
          </span>
        </div>
      ),
    },
    {
      key: "device",
      header: "Device",
      sortValue: (row) => row.devid,
      cell: (row) => <DeviceFilterCell devid={row.devid} filters={filters} />,
    },
    {
      key: "vd",
      header: "VDOM",
      sortValue: (row) => row.vd,
      cell: (row) => <MonoText value={row.vd} label="VDOM" copyable />,
    },
    {
      key: "traffic",
      header: "Traffic volume",
      align: "right",
      sortValue: (row) => row.sent_bytes + row.rcvd_bytes,
      cell: (row) => (
        <span className="tabular-nums">{formatBytes(row.sent_bytes + row.rcvd_bytes)}</span>
      ),
    },
    {
      key: "uniq_src_ips",
      header: "Unique source IPs",
      align: "right",
      sortValue: (row) => row.uniq_src_ips,
      cell: (row) => <span className="tabular-nums">{formatNumber(row.uniq_src_ips)}</span>,
    },
  ];
}

interface PostureCardProps {
  title: string;
  value: string;
  status: Exclude<StatusBadgeStatus, "info">;
  statusLabel: string;
  description: string;
  icon: LucideIcon;
  infoLabel: string;
  infoContent: string;
  link?: { to: string; label: string };
}

function PostureCard({
  title,
  value,
  status,
  statusLabel,
  description,
  icon: Icon,
  infoLabel,
  infoContent,
  link,
}: PostureCardProps) {
  return (
    <Card>
      <CardHeader className="space-y-1 pb-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
          <div className="flex shrink-0 items-center gap-1">
            <InfoTooltip label={infoLabel} content={infoContent} />
            <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="type-kpi-value">{value}</span>
          <StatusBadge status={status} label={statusLabel} />
        </div>
        <p className="text-xs text-muted-foreground text-pretty">{description}</p>
        {link ? (
          <Link
            to={link.to}
            className="inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {link.label}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}

interface ExecSummaryPanelProps<T> {
  title: string;
  description: string;
  items: T[];
  rowKey: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  emptyDescription: string;
  guidance: EmptyGuidance;
}

function ExecSummaryPanel<T>({
  title,
  description,
  items,
  rowKey,
  renderItem,
  isLoading,
  isError,
  error,
  onRetry,
  emptyDescription,
  guidance,
}: ExecSummaryPanelProps<T>) {
  return (
    <section aria-label={title}>
      <Card className="h-full">
        <CardHeader className="pb-2">
          <h2 className="type-card-title">{title}</h2>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <SkeletonList items={5} />
          ) : isError ? (
            <ErrorState error={error} onRetry={onRetry} />
          ) : items.length === 0 ? (
            <EmptyState
              description={emptyDescription}
              actionLabel={guidance.label}
              onAction={guidance.onAction}
            />
          ) : (
            <ol className="space-y-3">
              {items.map((item, index) => (
                <li
                  key={rowKey(item)}
                  className="border-b border-border pb-3 last:border-0 last:pb-0"
                >
                  {renderItem(item, index)}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

export function ExecutiveOverviewPage() {
  const filters = useGlobalFilters();
  const { canAccess } = useAuth();
  const queryClient = useQueryClient();
  const { lastUpdatedAt, isRefreshing } = useLastUpdated();

  const overview = useExecutiveOverview(filters);
  const trend = useBandwidth(filters);
  const talkers = useTalkers(filters, 20);
  const destinations = useDestinations(filters, 20);
  const sankey = useSankey(filters, 50);

  const canUseEngineerView = canAccess(["admin", "network_engineer"]);
  const isEngineer = filters.view === "eng" && canUseEngineerView;
  const data = overview.data;
  const overviewEmpty = data ? overviewIsEmpty(data) : false;

  const peak = data ? peakUtilization(data) : null;
  const peakAssessment = utilizationStatus(peak);
  const siteSummary = data ? siteSummaryFor(data) : "";

  const trendRows = trend.data ?? [];
  const trendTable = useMemo(() => buildTrendTable(trend.data ?? []), [trend.data]);

  const sankeyMaxLinks = isEngineer ? 50 : 6;
  const sankeyTable = useMemo(
    () => buildSankeyTableData(sankey.data ?? EMPTY_SANKEY, sankeyMaxLinks),
    [sankey.data, sankeyMaxLinks],
  );
  const sankeyEmpty =
    !sankey.isPending && !sankey.isError && sankeyTable.rows.length === 0;

  const guidance = {
    overview: emptyGuidance(filters, () => void overview.refetch()),
    trend: emptyGuidance(filters, () => void trend.refetch()),
    talkers: emptyGuidance(filters, () => void talkers.refetch()),
    destinations: emptyGuidance(filters, () => void destinations.refetch()),
    sankey: emptyGuidance(filters, () => void sankey.refetch()),
  };

  const traceHref = (ip: string) => buildFilterHref("/traffic/endpoint-trace", filters, { ip });
  const wanColumns = buildWanColumns(isEngineer, data);

  const title = isEngineer ? "Engineer overview" : "Executive overview";
  const subtitle = isEngineer
    ? "Operational overview of traffic, WAN capacity, security posture, and top flows for the selected range."
    : "Network health, security, and ISP capacity at a glance for the selected time range.";

  const refreshButton = (
    <Button
      type="button"
      variant="outline"
      onClick={() => void queryClient.invalidateQueries()}
      disabled={isRefreshing}
      aria-busy={isRefreshing || undefined}
    >
      <RefreshCw className={isRefreshing ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden="true" />
      Refresh
    </Button>
  );

  const healthchecks = data?.sdwan.healthchecks ?? [];
  const sdwanDegraded = healthchecks.some((item) => item.status !== "up");
  const sdwanDescription =
    healthchecks.length === 0
      ? "No SD-WAN healthcheck telemetry in this range."
      : healthchecks
          .map(
            (item) =>
              `${item.healthcheck}: ${item.status} (${formatNumber(item.latency_ms)} ms, ${formatNumber(item.packetloss_pc)}% loss)`,
          )
          .join(" · ");

  const canReviewSecurity = canAccess(["admin", "network_engineer", "executive"]);
  const canReviewSdwan = canAccess(["admin", "network_engineer", "executive"]);
  const canReviewHealth = canAccess(["admin", "network_engineer", "executive"]);
  const canReviewConfig = canAccess(["admin", "network_engineer", "executive"]);
  const canOpenTraffic = canAccess(["admin", "network_engineer", "executive"]);
  const canOpenForensics = canAccess(["admin", "network_engineer"]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        subtitle={subtitle}
        metadata={
          <>
            <Badge variant="secondary" className="min-h-11 px-3">
              {isEngineer ? "Engineer view" : "Executive view"}
            </Badge>
            <MetricMethodologyBadge />
            <LastUpdated updatedAt={lastUpdatedAt} isFetching={isRefreshing} />
          </>
        }
        actions={refreshButton}
      />

      <Section
        title="Status summary"
        description="Key health indicators for the selected range."
        actions={
          <InfoTooltip
            label="About overview metrics"
            content="Active devices counts reporting VDOMs. Traffic volume is syslog-based accounting, not wire-rate SNMP. Peak WAN utilization compares traffic volume with provisioned ISP capacity. High and critical threats counts UTM events."
          />
        }
      >
        {overview.isPending ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <SkeletonKpi key={index} />
            ))}
          </div>
        ) : overview.isError ? (
          <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
        ) : !data || overviewEmpty ? (
          <EmptyState
            description="No device telemetry arrived in this range. Expand the time range or check the UDP 5142 ingestor."
            actionLabel={guidance.overview.label}
            onAction={guidance.overview.onAction}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              title="Active devices"
              value={formatNumber(data.active_devices)}
              description={`${formatNumber(data.active_device_vdoms.length)} VDOMs reporting telemetry${siteSummary ? ` across ${siteSummary}` : ""}`}
              status={data.active_devices > 0 ? "ok" : "neutral"}
              statusLabel={data.active_devices > 0 ? "Reporting" : "No telemetry"}
              icon={<ServerCog className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
            />
            <KpiCard
              title="Traffic volume"
              value={formatBytes(data.total_bytes)}
              description={`Sent ${formatBytes(data.total_sent_bytes)} · Received ${formatBytes(data.total_rcvd_bytes)} (syslog volume accounting)`}
              status="info"
              statusLabel="Syslog-based"
              icon={<Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
            />
            <KpiCard
              title="Peak WAN utilization"
              value={peak === null ? "—" : formatPercent(peak)}
              description={
                peak === null
                  ? "Add interface capacity in network metadata to measure WAN utilization."
                  : `Highest utilization across ${formatNumber(data.wan_interfaces.length)} WAN interfaces against provisioned capacity.`
              }
              status={peakAssessment.status}
              statusLabel={peakAssessment.label}
              icon={<Gauge className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
            />
            <KpiCard
              title="High & critical threats"
              value={formatNumber(data.threats_high_critical)}
              description="UTM events rated high or critical in the selected range."
              status={data.threats_high_critical > 0 ? "critical" : "ok"}
              statusLabel={data.threats_high_critical > 0 ? "Needs attention" : "None detected"}
              icon={<AlertTriangle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
            />
          </div>
        )}
      </Section>

      <section aria-label="Traffic volume trend">
        <ChartCard
          title="Traffic volume (syslog-based)"
          description="Bytes per minute from normalized syslog volume accounting (eff_sentbyte/eff_rcvdbyte)."
          info={
            <InfoTooltip
              label="About traffic volume accounting"
              content="Traffic volume comes from FortiGate syslog volume accounting (eff_sentbyte/eff_rcvdbyte), not wire-rate or SNMP ifHCInOctets precision."
            />
          }
          isLoading={trend.isPending}
          isError={trend.isError}
          error={trend.error}
          onRetry={() => void trend.refetch()}
          isEmpty={!trend.isPending && !trend.isError && trendRows.length === 0}
          emptyMessage="No traffic volume points matched this range and filters."
          emptyActionLabel={guidance.trend.label}
          onEmptyAction={guidance.trend.onAction}
          tableData={trendTable}
          tableCaption="Traffic volume (syslog-based) data table"
        >
          <TrafficVolumeTrendChart rows={trendRows} />
        </ChartCard>
      </section>

      <section aria-label="WAN utilization">
        <Card>
          <CardHeader className="pb-2">
            <h2 className="type-card-title">WAN utilization &amp; ISP capacity</h2>
            <CardDescription>{displayCalculationNote(data?.calculation_note)}</CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={wanColumns}
              rows={data?.wan_interfaces ?? EMPTY_WAN}
              rowKey={(row) => `${row.devid}/${row.vd}/${row.interface_name}`}
              caption="WAN interface utilization and provisioned ISP capacity"
              ariaLabel="WAN interface utilization"
              isLoading={overview.isPending}
              isError={overview.isError}
              error={overview.error}
              onRetry={() => void overview.refetch()}
              emptyDescription="No WAN interface data matched this range and filters."
              emptyActionLabel={guidance.overview.label}
              onEmptyAction={guidance.overview.onAction}
            />
          </CardContent>
        </Card>
      </section>

      <Section
        title="Security & operational posture"
        description="Security, SD-WAN, device mode, and configuration activity for the selected range."
      >
        {overview.isPending ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <SkeletonKpi key={index} />
            ))}
          </div>
        ) : overview.isError ? (
          <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
        ) : !data || overviewEmpty ? (
          <EmptyState
            description="No security, SD-WAN, or device posture telemetry for this range."
            actionLabel={guidance.overview.label}
            onAction={guidance.overview.onAction}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <PostureCard
              title="Security posture"
              value={formatNumber(data.threats_high_critical)}
              status={data.threats_high_critical > 0 ? "danger" : "ok"}
              statusLabel={data.threats_high_critical > 0 ? "Needs attention" : "None detected"}
              description={
                data.threats_high_critical > 0
                  ? "High or critical UTM events were detected in the selected range."
                  : "No high or critical UTM events were detected in the selected range."
              }
              icon={Shield}
              infoLabel="About high and critical threats"
              infoContent="UTM events from IPS, web filtering, DNS, antivirus, application control, and DoS rated high or critical."
              link={
                canReviewSecurity ? { to: "/security", label: "Review security" } : undefined
              }
            />
            <PostureCard
              title="SD-WAN status"
              value={`${formatNumber(healthchecks.length)} healthchecks`}
              status={
                healthchecks.length === 0 ? "neutral" : sdwanDegraded ? "warning" : "ok"
              }
              statusLabel={
                healthchecks.length === 0 ? "No data" : sdwanDegraded ? "Degraded" : "All up"
              }
              description={sdwanDescription}
              icon={MonitorSmartphone}
              infoLabel="About SD-WAN healthchecks"
              infoContent="SD-WAN healthchecks are performance probes that measure latency, jitter, and packet loss across ISP links."
              link={canReviewSdwan ? { to: "/sdwan", label: "Review SD-WAN" } : undefined}
            />
            <PostureCard
              title="Conserve mode"
              value={data.conserve_mode_active ? "Active" : "Normal"}
              status={data.conserve_mode_active ? "warning" : "ok"}
              statusLabel={data.conserve_mode_active ? "Needs attention" : "Healthy"}
              description={
                data.conserve_mode_active
                  ? "At least one device reports conserve mode in the latest telemetry."
                  : "No devices report conserve mode in the latest telemetry."
              }
              icon={HeartPulse}
              infoLabel="About conserve mode"
              infoContent="Conserve mode is a FortiGate protection state that reduces session capacity when memory or disk is low."
              link={
                canReviewHealth
                  ? { to: "/system/health", label: "Review device health" }
                  : undefined
              }
            />
            <PostureCard
              title="Admin config changes"
              value={formatNumber(data.config_changes_non_system)}
              status={data.config_changes_non_system > 20 ? "warning" : "neutral"}
              statusLabel={
                data.config_changes_non_system > 20 ? "Review changes" : "Non-system changes"
              }
              description="Non-system configuration changes by human administrators in the selected range; the default overview window is 24 hours."
              icon={ScrollText}
              infoLabel="About admin config changes"
              infoContent="Non-system configuration changes made by human administrators in the selected time range."
              link={
                canReviewConfig
                  ? { to: "/system/config-audit", label: "Review config audit" }
                  : undefined
              }
            />
          </div>
        )}
      </Section>

      {isEngineer ? (
        <>
          <section aria-label="Top talkers">
            <Card>
              <CardHeader className="pb-2">
                <h2 className="type-card-title">Top talkers</h2>
                <CardDescription>
                  Largest source talkers ranked by syslog traffic volume, with scan indicators and
                  forensic actions.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={buildTalkerColumns(filters, traceHref)}
                  rows={talkers.data ?? EMPTY_TALKERS}
                  rowKey={(row) => `${row.devid}/${row.vd}/${row.srcip}/${row.app}`}
                  caption="Top source talkers by traffic volume"
                  ariaLabel="Top talkers"
                  isLoading={talkers.isPending}
                  isError={talkers.isError}
                  error={talkers.error}
                  onRetry={() => void talkers.refetch()}
                  emptyDescription="No source talkers matched this range and filters."
                  emptyActionLabel={guidance.talkers.label}
                  onEmptyAction={guidance.talkers.onAction}
                />
              </CardContent>
            </Card>
          </section>

          <section aria-label="Top destinations">
            <Card>
              <CardHeader className="pb-2">
                <h2 className="type-card-title">Top destinations</h2>
                <CardDescription>
                  Largest destination endpoints ranked by syslog traffic volume, with device filters
                  and forensic actions.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={buildDestinationColumns(filters, traceHref)}
                  rows={destinations.data ?? EMPTY_DESTINATIONS}
                  rowKey={(row) => `${row.devid}/${row.vd}/${row.dstip}/${row.dstport}`}
                  caption="Top destinations by traffic volume"
                  ariaLabel="Top destinations"
                  isLoading={destinations.isPending}
                  isError={destinations.isError}
                  error={destinations.error}
                  onRetry={() => void destinations.refetch()}
                  emptyDescription="No destination traffic matched this range and filters."
                  emptyActionLabel={guidance.destinations.label}
                  onEmptyAction={guidance.destinations.onAction}
                />
              </CardContent>
            </Card>
          </section>
        </>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <ExecSummaryPanel<TalkerRow>
            title="Top talkers"
            description="Top five source talkers by syslog traffic volume."
            items={(talkers.data ?? EMPTY_TALKERS).slice(0, 5)}
            rowKey={(row) => `${row.devid}/${row.vd}/${row.srcip}/${row.app}`}
            isLoading={talkers.isPending}
            isError={talkers.isError}
            error={talkers.error}
            onRetry={() => void talkers.refetch()}
            emptyDescription="No source talkers matched this range and filters."
            guidance={guidance.talkers}
            renderItem={(row, index) => {
              const siteLabel = siteLabelFor(data, row.devid, row.vd);
              return (
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 w-6 shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
                    {index + 1}.
                  </span>
                  <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="type-mono-data text-foreground">{row.srcip}</code>
                        <span className="text-sm text-muted-foreground">
                          {row.app || "Unknown application"}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {siteLabel ?? row.devid} · {row.vd} ·{" "}
                        {row.user || "unauthenticated"}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                      {formatBytes(row.sent_bytes + row.rcvd_bytes)}
                    </span>
                  </div>
                </div>
              );
            }}
          />
          <ExecSummaryPanel<DestinationRow>
            title="Top destinations"
            description="Top five destinations by syslog traffic volume."
            items={(destinations.data ?? EMPTY_DESTINATIONS).slice(0, 5)}
            rowKey={(row) => `${row.devid}/${row.vd}/${row.dstip}/${row.dstport}`}
            isLoading={destinations.isPending}
            isError={destinations.isError}
            error={destinations.error}
            onRetry={() => void destinations.refetch()}
            emptyDescription="No destination traffic matched this range and filters."
            guidance={guidance.destinations}
            renderItem={(row, index) => {
              const siteLabel = siteLabelFor(data, row.devid, row.vd);
              return (
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 w-6 shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
                    {index + 1}.
                  </span>
                  <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="break-words text-sm font-medium text-foreground">
                        {row.dhost || "No hostname"}
                      </p>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <code className="type-mono-data">{row.dstip}</code>
                        <span>{row.dstcountry || "Unknown country"}</span>
                        <span>{row.service || "Unknown service"}</span>
                        <span>{siteLabel ?? row.devid}</span>
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                      {formatBytes(row.sent_bytes + row.rcvd_bytes)}
                    </span>
                  </div>
                </div>
              );
            }}
          />
        </div>
      )}

      <section aria-label="Traffic flows">
        <ChartCard
          title="Traffic flows"
          description={
            isEngineer
              ? "Full flow ranking from source interface through application category and destination to action."
              : "Top flow paths from source interface through application category and destination to action."
          }
          info={
            <InfoTooltip
              label="About traffic flows"
              content="Flow paths combine source interface, application category, destination interface or SD-WAN link, and action, ranked by syslog traffic volume."
            />
          }
          isLoading={sankey.isPending}
          isError={sankey.isError}
          error={sankey.error}
          onRetry={() => void sankey.refetch()}
          isEmpty={sankeyEmpty}
          emptyMessage="No traffic flows matched this range and filters."
          emptyActionLabel={guidance.sankey.label}
          onEmptyAction={guidance.sankey.onAction}
          tableData={sankeyTable}
          tableCaption="Traffic flows data table"
        >
          {sankey.data ? (
            <SankeyChart
              data={sankey.data}
              compact={!isEngineer}
              maxLinks={sankeyMaxLinks}
              height={isEngineer ? 340 : 280}
              ariaLabel="Traffic flow Sankey diagram"
            />
          ) : null}
        </ChartCard>
      </section>

      {isEngineer ? (
        <Section
          title="Forensic shortcuts"
          description="Open detailed engineering views with the current time range and device filters."
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {canOpenTraffic ? (
              <Button asChild variant="outline">
                <Link to={buildFilterHref("/traffic", filters)}>
                  <Network className="h-4 w-4" aria-hidden="true" />
                  Open traffic analytics
                </Link>
              </Button>
            ) : null}
            {canOpenForensics ? (
              <>
                <Button asChild variant="outline">
                  <Link to={buildFilterHref("/traffic/endpoint-trace", filters)}>
                    <Globe2 className="h-4 w-4" aria-hidden="true" />
                    Trace endpoints
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to={buildFilterHref("/traffic/raw-search", filters)}>
                    <FileSearch className="h-4 w-4" aria-hidden="true" />
                    Search raw logs
                  </Link>
                </Button>
              </>
            ) : null}
            {canReviewConfig ? (
              <Button asChild variant="outline">
                <Link to={buildFilterHref("/system/config-audit", filters)}>
                  <ScrollText className="h-4 w-4" aria-hidden="true" />
                  Review config changes
                </Link>
              </Button>
            ) : null}
          </div>
        </Section>
      ) : null}
    </div>
  );
}
