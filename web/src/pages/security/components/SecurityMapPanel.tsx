import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { AttackMapRow, UtmCountryRow } from "@/lib/api/moduleTypes";
import type { ExecutiveOverview } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { ChartCard, type ChartTableData } from "@/components/primitives/ChartCard";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { MonoText } from "@/components/primitives/MonoText";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import {
  WorldChoropleth,
  type AttackPoint,
  type ChoroplethDatum,
} from "@/components/charts/WorldChoropleth";
import { emptyGuidance } from "@/lib/empty-guidance";

interface SecurityMapPanelProps {
  filters: GlobalFilters;
  countries: UseQueryResult<UtmCountryRow[]>;
  attackMap: UseQueryResult<AttackMapRow[]>;
  overview: UseQueryResult<ExecutiveOverview>;
  choropleth: ChoroplethDatum[];
  reservedRows: UtmCountryRow[];
  attackPoints: AttackPoint[];
  tableData: ChartTableData;
}

export function SecurityMapPanel({
  filters,
  countries,
  attackMap,
  overview,
  choropleth,
  reservedRows,
  attackPoints,
  tableData,
}: SecurityMapPanelProps) {
  const loading = countries.isPending || attackMap.isPending;
  const hasError = countries.isError || attackMap.isError;
  const error = countries.error ?? attackMap.error;
  const isEmpty =
    !loading &&
    !hasError &&
    choropleth.length === 0 &&
    reservedRows.length === 0 &&
    attackPoints.length === 0;
  const guidance = emptyGuidance(filters, () => {
    void countries.refetch();
    void attackMap.refetch();
  });
  const geoipKnown = overview.isSuccess;
  const geoipAvailable = overview.data?.geoip_city_available === true;
  const cityRows = (attackMap.data ?? []).filter((row) => row.city !== null).slice(0, 5);
  const filterScoped = Boolean(filters.devid || filters.vd);
  const retry = () => {
    void countries.refetch();
    void attackMap.refetch();
  };

  return (
    <section aria-label="Threat map">
      <ChartCard
        title="Threat map & country distribution"
        description="Offline ISO-3 country choropleth with an optional GeoIP city attack-origin overlay."
        info={
          <InfoTooltip
            label="About threat map data"
            content="Country counts come from source-country aggregation. City coordinates require the optional GeoIP City .mmdb database on the API server."
          />
        }
        isLoading={loading}
        isError={hasError}
        error={error}
        onRetry={retry}
        isEmpty={isEmpty}
        emptyMessage="No country or attack-map data matched this range and filters."
        emptyActionLabel={guidance.label}
        onEmptyAction={guidance.onAction}
        tableData={tableData}
        tableCaption="Threat map data table"
      >
        <div className="space-y-4">
          {geoipKnown && !geoipAvailable ? (
            <div
              role="status"
              className="flex flex-col gap-2 rounded-lg border border-warning-border bg-warning-bg px-4 py-3 text-sm text-warning-fg sm:flex-row sm:items-start"
            >
              <StatusBadge status="warning" label="GeoIP City unavailable" />
              <p className="min-w-0 text-pretty">
                The GeoIP City (.mmdb) database is not installed on the server, so attack-origin
                city coordinates are hidden. The country choropleth remains fully functional.
              </p>
            </div>
          ) : null}
          {geoipKnown && geoipAvailable ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground text-pretty">
                {formatNumber(attackPoints.length)} city coordinate points from the top{" "}
                {formatNumber(attackMap.data?.length ?? 0)} public source IPs.
              </p>
              {cityRows.length > 0 ? (
                <ol
                  aria-label="Top attack-origin city coordinates"
                  className="space-y-1.5 rounded-lg border border-border bg-card p-3 text-xs"
                >
                  {cityRows.map((row) => (
                    <li key={row.srcip} className="flex flex-wrap items-center gap-2">
                      <MonoText value={row.srcip} label="source IP" copyable />
                      <span className="text-muted-foreground">
                        {row.city?.city || "Unknown city"},{" "}
                        {row.city?.country || "Unknown country"} ·{" "}
                        {formatNumber(row.city?.lat ?? 0)}, {formatNumber(row.city?.lon ?? 0)} ·{" "}
                        {formatNumber(row.count)} events
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
          ) : null}
          {filterScoped ? (
            <p className="text-xs text-muted-foreground text-pretty" role="note">
              Device and VDOM filters do not apply to the country and attack-map endpoints; both
              currently aggregate across all devices for the selected time range.
            </p>
          ) : null}
          <WorldChoropleth
            data={choropleth}
            points={geoipAvailable ? attackPoints : []}
            height={360}
          />
          <p className="text-xs text-muted-foreground text-pretty" role="note">
            Reserved / Unknown:{" "}
            {reservedRows.length > 0
              ? reservedRows
                  .map(
                    (row) =>
                      `${row.country_name || "Reserved / Unknown"} (${formatNumber(row.count)})`,
                  )
                  .join(" · ")
              : "0 events"}
          </p>
        </div>
      </ChartCard>
    </section>
  );
}
