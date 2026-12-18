import type { UseQueryResult } from "@tanstack/react-query";
import { Link } from "react-router";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { TalkerRow } from "@/lib/api/moduleTypes";
import { formatBytes, formatNumber } from "@/lib/format";
import { CopyButton } from "@/components/primitives/CopyButton";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { MonoText } from "@/components/primitives/MonoText";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { DeviceFilterCell } from "./DeviceFilterCell";
import { TableCard } from "./TableCard";
import {
  emptyGuidance,
  endpointTraceHref,
  isScanSuspected,
} from "../traffic-utils";

interface TalkersPanelProps {
  filters: GlobalFilters;
  isEngineer: boolean;
  query: UseQueryResult<TalkerRow[]>;
}

const EMPTY_TALKERS: TalkerRow[] = [];

function buildTalkerColumns(
  filters: GlobalFilters,
  isEngineer: boolean,
): DataTableColumn<TalkerRow>[] {
  const scanColumn: DataTableColumn<TalkerRow> = {
    key: "scan",
    header: "Scan status",
    sortValue: (row) => (isScanSuspected(row) ? 1 : 0),
    cell: (row) => {
      const suspected = isScanSuspected(row);
      return (
        <StatusBadge
          status={suspected ? "warning" : "neutral"}
          label={suspected ? "Scan suspected" : "Normal"}
        />
      );
    },
  };

  if (!isEngineer) {
    return [
      {
        key: "source",
        header: "Source",
        sortValue: (row) => row.srcip,
        cell: (row) => (
          <div className="min-w-36">
            <code className="type-mono-data whitespace-nowrap text-foreground">{row.srcip}</code>
            <span className="block text-xs text-muted-foreground">
              {row.app || "Unknown application"} · {row.user || "Unauthenticated"}
            </span>
          </div>
        ),
      },
      {
        key: "device",
        header: "Device / VDOM",
        sortValue: (row) => `${row.devid}/${row.vd}`,
        cell: (row) => (
          <span className="whitespace-nowrap text-sm text-foreground">
            {row.devid} / {row.vd}
          </span>
        ),
      },
      {
        key: "volume",
        header: "Volume",
        align: "right",
        sortValue: (row) => row.sent_bytes + row.rcvd_bytes,
        cell: (row) => (
          <span className="whitespace-nowrap tabular-nums">
            {formatBytes(row.sent_bytes + row.rcvd_bytes)}
            <span className="block whitespace-nowrap text-xs text-muted-foreground">
              {formatNumber(row.closed_cnt)} closed sessions
            </span>
          </span>
        ),
      },
      scanColumn,
    ];
  }

  return [
    {
      key: "srcip",
      header: "Source IP",
      sortValue: (row) => row.srcip,
      cell: (row) => (
        <span className="inline-flex min-w-0 items-center gap-1">
          <Link
            to={endpointTraceHref(filters, row.srcip)}
            aria-label={`Trace source IP ${row.srcip}`}
            className="type-mono-data inline-flex min-h-11 items-center whitespace-nowrap rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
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
        <div className="min-w-36">
          <span className="whitespace-nowrap text-foreground">{row.app || "Unknown"}</span>
          <span className="block text-xs text-muted-foreground">
            {row.appcat || "Uncategorized"} · risk {row.apprisk || "unknown"} ·{" "}
            {row.user || "unauthenticated"}
          </span>
        </div>
      ),
    },
    {
      key: "sent",
      header: "Sent",
      align: "right",
      sortValue: (row) => row.sent_bytes,
      cell: (row) => (
        <span className="whitespace-nowrap tabular-nums">{formatBytes(row.sent_bytes)}</span>
      ),
    },
    {
      key: "received",
      header: "Received",
      align: "right",
      sortValue: (row) => row.rcvd_bytes,
      cell: (row) => (
        <span className="whitespace-nowrap tabular-nums">{formatBytes(row.rcvd_bytes)}</span>
      ),
    },
    {
      key: "uniq_dst_ips",
      header: "Unique destination IPs",
      align: "right",
      sortValue: (row) => row.uniq_dst_ips,
      cell: (row) => (
        <span className="whitespace-nowrap tabular-nums">{formatNumber(row.uniq_dst_ips)}</span>
      ),
    },
    {
      key: "uniq_dst_ports",
      header: "Unique destination ports",
      align: "right",
      sortValue: (row) => row.uniq_dst_ports,
      cell: (row) => (
        <span className="whitespace-nowrap tabular-nums">{formatNumber(row.uniq_dst_ports)}</span>
      ),
    },
    scanColumn,
  ];
}

export function TalkersPanel({ filters, isEngineer, query }: TalkersPanelProps) {
  const guidance = emptyGuidance(filters, () => void query.refetch());
  return (
    <section aria-label="Top talkers" className="min-w-0">
      <TableCard
        title="Top talkers & scan detection"
        description="Source talkers ranked by syslog traffic volume. Scan suspicion uses the backend flag or high unique destination IP and port counts."
      >
        <DataTable
          columns={buildTalkerColumns(filters, isEngineer)}
          rows={query.data ?? EMPTY_TALKERS}
          rowKey={(row) => `${row.devid}/${row.vd}/${row.srcip}/${row.user}/${row.app}`}
          caption="Top source talkers by traffic volume"
          ariaLabel="Top talkers"
          isLoading={query.isPending}
          isError={query.isError}
          error={query.error}
          onRetry={() => void query.refetch()}
          emptyDescription="No source talkers matched this range and filters."
          emptyActionLabel={guidance.label}
          onEmptyAction={guidance.onAction}
        />
      </TableCard>
    </section>
  );
}
