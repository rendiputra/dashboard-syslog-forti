import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { DestinationRow } from "@/lib/api/moduleTypes";
import { formatBytes, formatNumber } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { MonoText } from "@/components/primitives/MonoText";
import { DeviceFilterCell } from "./DeviceFilterCell";
import { TableCard } from "./TableCard";
import { emptyGuidance } from "../traffic-utils";

interface DestinationsPanelProps {
  filters: GlobalFilters;
  isEngineer: boolean;
  query: UseQueryResult<DestinationRow[]>;
}

const EMPTY_DESTINATIONS: DestinationRow[] = [];

function CountryCell({ row }: { row: DestinationRow }) {
  const iso2 = row.iso2?.trim();
  return (
    <div className="min-w-32">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-foreground">{row.dstcountry || "Reserved / Unknown"}</span>
        {iso2 ? (
          <Badge variant="outline">{iso2}</Badge>
        ) : (
          <span className="text-xs text-muted-foreground">Reserved / Unknown</span>
        )}
      </div>
      {row.city?.city ? (
        <span className="block text-xs text-muted-foreground">{row.city.city}</span>
      ) : null}
    </div>
  );
}

function buildDestinationColumns(
  filters: GlobalFilters,
  isEngineer: boolean,
): DataTableColumn<DestinationRow>[] {
  const serviceColumn: DataTableColumn<DestinationRow> = {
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
  };
  const sourcesColumn: DataTableColumn<DestinationRow> = {
    key: "uniq_src_ips",
    header: "Unique source IPs",
    align: "right",
    sortValue: (row) => row.uniq_src_ips,
    cell: (row) => <span className="tabular-nums">{formatNumber(row.uniq_src_ips)}</span>,
  };
  const volumeColumn: DataTableColumn<DestinationRow> = {
    key: "volume",
    header: "Volume",
    align: "right",
    sortValue: (row) => row.sent_bytes + row.rcvd_bytes,
    cell: (row) => (
      <span className="tabular-nums">{formatBytes(row.sent_bytes + row.rcvd_bytes)}</span>
    ),
  };

  if (!isEngineer) {
    return [
      {
        key: "destination",
        header: "Destination",
        sortValue: (row) => row.dhost || row.dstip,
        cell: (row) => (
          <div className="min-w-36">
            <span className="font-medium text-foreground">{row.dhost || "No hostname"}</span>
            <span className="block">
              <code className="type-mono-data">{row.dstip}</code>
            </span>
            <span className="block text-xs text-muted-foreground">
              {row.dstcountry || "Reserved / Unknown"}
              {row.iso2 ? ` · ${row.iso2}` : ""}
            </span>
          </div>
        ),
      },
      serviceColumn,
      sourcesColumn,
      volumeColumn,
    ];
  }

  return [
    {
      key: "dstip",
      header: "Destination IP",
      sortValue: (row) => row.dstip,
      cell: (row) => <MonoText value={row.dstip} label="destination IP" copyable />,
    },
    {
      key: "dhost",
      header: "Hostname",
      sortValue: (row) => row.dhost || row.dstip,
      cell: (row) =>
        row.dhost ? (
          <MonoText value={row.dhost} label="hostname" copyable />
        ) : (
          <span className="text-muted-foreground">No hostname</span>
        ),
    },
    {
      key: "country",
      header: "Country / city",
      sortValue: (row) => row.dstcountry,
      cell: (row) => <CountryCell row={row} />,
    },
    serviceColumn,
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
    sourcesColumn,
    volumeColumn,
  ];
}

export function DestinationsPanel({ filters, isEngineer, query }: DestinationsPanelProps) {
  const guidance = emptyGuidance(filters, () => void query.refetch());
  return (
    <section aria-label="Top destinations" className="min-w-0">
      <TableCard
        title="Top destinations"
        description="Top destination endpoints ranked by syslog traffic volume, with ISO country and GeoIP city when available."
      >
        <DataTable
          columns={buildDestinationColumns(filters, isEngineer)}
          rows={query.data ?? EMPTY_DESTINATIONS}
          rowKey={(row) => `${row.devid}/${row.vd}/${row.dstip}/${row.dstport}`}
          caption="Top destinations by traffic volume"
          ariaLabel="Top destinations"
          isLoading={query.isPending}
          isError={query.isError}
          error={query.error}
          onRetry={() => void query.refetch()}
          emptyDescription="No destination traffic matched this range and filters."
          emptyActionLabel={guidance.label}
          onEmptyAction={guidance.onAction}
        />
      </TableCard>
    </section>
  );
}
