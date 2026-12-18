import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import { countryPresentation } from "../traffic-utils";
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
  const country = countryPresentation(row);
  return (
    <div className="min-w-32">
      <div className="flex flex-wrap items-center gap-2">
        <span className="whitespace-nowrap text-foreground">{country.countryLabel}</span>
        {country.iso2 ? <Badge variant="outline">{country.iso2}</Badge> : null}
      </div>
      {country.city ? (
        <span className="block whitespace-nowrap text-xs text-muted-foreground">
          {country.city}
        </span>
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
        <span className="whitespace-nowrap text-foreground">{row.service || "Unknown"}</span>
        <span className="block whitespace-nowrap text-xs tabular-nums text-muted-foreground">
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
    cell: (row) => (
      <span className="whitespace-nowrap tabular-nums">{formatNumber(row.uniq_src_ips)}</span>
    ),
  };
  const volumeColumn: DataTableColumn<DestinationRow> = {
    key: "volume",
    header: "Volume",
    align: "right",
    sortValue: (row) => row.sent_bytes + row.rcvd_bytes,
    cell: (row) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatBytes(row.sent_bytes + row.rcvd_bytes)}
      </span>
    ),
  };

  if (!isEngineer) {
    return [
      {
        key: "destination",
        header: "Destination",
        sortValue: (row) => row.dhost || row.dstip,
        cell: (row) => {
          const country = countryPresentation(row);
          return (
            <div className="min-w-36">
              <span className="whitespace-nowrap font-medium text-foreground">
                {row.dhost || "No hostname"}
              </span>
              <span className="block whitespace-nowrap">
                <code className="type-mono-data whitespace-nowrap">{row.dstip}</code>
              </span>
              <span className="block whitespace-nowrap text-xs text-muted-foreground">
                {country.countryLabel}
                {country.iso2 ? ` · ${country.iso2}` : ""}
                {country.city ? ` · ${country.city}` : ""}
              </span>
            </div>
          );
        },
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
