import { useMemo } from "react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useAuth } from "@/providers/AuthProvider";
import {
  useAttackMap,
  useExecutiveOverview,
  useUtmCountries,
  useUtmSummary,
  useUtmTopDhost,
} from "@/lib/api/moduleQueries";
import { formatNumber } from "@/lib/format";
import { KpiCard } from "@/components/primitives/KpiCard";
import { PageHeader } from "@/components/primitives/PageHeader";
import { SummaryPanel } from "./components/SummaryPanel";
import { SecurityMapPanel } from "./components/SecurityMapPanel";
import { TopDhostPanel } from "./components/TopDhostPanel";
import { UtmEventsPanel } from "./components/UtmEventsPanel";
import {
  aggregateCountries,
  buildAttackPoints,
  buildSecurityMapTableData,
} from "./security-utils";

export function SecurityPage() {
  const filters = useGlobalFilters();
  const { user } = useAuth();
  const canEvents = user?.role === "admin" || user?.role === "network_engineer";

  const summary = useUtmSummary(filters);
  const topDhost = useUtmTopDhost(filters, 10);
  const countries = useUtmCountries(filters);
  const attackMap = useAttackMap(filters, 30);
  const overview = useExecutiveOverview(filters);

  const { choropleth, reservedRows, reservedTotal } = useMemo(
    () => aggregateCountries(countries.data ?? []),
    [countries.data],
  );
  const attackPoints = useMemo(
    () => buildAttackPoints(attackMap.data ?? []),
    [attackMap.data],
  );
  const geoipAvailable = overview.data?.geoip_city_available === true;
  const mapTableData = useMemo(
    () => buildSecurityMapTableData(choropleth, reservedRows, geoipAvailable ? attackPoints : []),
    [choropleth, reservedRows, attackPoints, geoipAvailable],
  );

  const summaryRows = summary.data ?? [];
  const totalThreats = summaryRows.reduce((total, row) => total + row.count, 0);
  const highCritical = summaryRows
    .filter((row) => row.severity === "high" || row.severity === "critical")
    .reduce((total, row) => total + row.count, 0);
  const geoipValue = overview.isPending
    ? "—"
    : overview.isError
      ? "—"
      : geoipAvailable
        ? "Active"
        : "Not installed";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security & UTM"
        subtitle="Unified threat events by subtype, severity, source country, blocked domain, and event-level detail for the selected range."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Total UTM events"
          value={formatNumber(totalThreats)}
          description="All UTM subtypes and severities in the selected range."
          status="info"
          statusLabel="All severities"
          isLoading={summary.isPending}
        />
        <KpiCard
          title="High & critical threats"
          value={formatNumber(highCritical)}
          description="Events rated high or critical severity."
          status={highCritical > 0 ? "critical" : "ok"}
          statusLabel={highCritical > 0 ? "Needs attention" : "None detected"}
          isLoading={summary.isPending}
        />
        <KpiCard
          title="Countries observed"
          value={formatNumber(choropleth.length)}
          description={
            reservedTotal > 0
              ? `${formatNumber(reservedTotal)} events are unmapped or reserved.`
              : "All events mapped to a country."
          }
          status={choropleth.length > 0 ? "info" : "neutral"}
          statusLabel={choropleth.length > 0 ? "GeoIP mapped" : "No data"}
          isLoading={countries.isPending}
        />
        <KpiCard
          title="GeoIP city overlay"
          value={geoipValue}
          description={
            geoipAvailable
              ? "City coordinates for public attack-source IPs."
              : "Add a GeoIP City .mmdb database on the API server."
          }
          status={overview.isPending || overview.isError ? "neutral" : geoipAvailable ? "ok" : "warning"}
          statusLabel={
            overview.isPending || overview.isError
              ? "Checking"
              : geoipAvailable
                ? "City overlay on"
                : "Country map only"
          }
          isLoading={overview.isPending}
        />
      </div>

      <SecurityMapPanel
        filters={filters}
        countries={countries}
        attackMap={attackMap}
        overview={overview}
        choropleth={choropleth}
        reservedRows={reservedRows}
        attackPoints={attackPoints}
        tableData={mapTableData}
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <SummaryPanel filters={filters} query={summary} />
        <TopDhostPanel filters={filters} query={topDhost} />
      </div>

      {canEvents ? (
        <UtmEventsPanel summaryRows={summaryRows} />
      ) : (
        <p className="text-sm text-muted-foreground text-pretty" role="note">
          Detailed UTM events are available to network engineers and administrators. Summary
          cards, the map, and top blocked domains remain visible.
        </p>
      )}
    </div>
  );
}
