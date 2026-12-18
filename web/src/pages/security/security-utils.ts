import type {
  AttackMapRow,
  UtmCountryRow,
} from "@/lib/api/moduleTypes";
import type { ChoroplethDatum, AttackPoint } from "@/components/charts/WorldChoropleth";
import { buildChoroplethTableData } from "@/components/charts/WorldChoropleth";
import type { ChartTableData } from "@/components/primitives/ChartCard";
import type { SeverityLevel } from "@/components/primitives/SeverityBadge";
import { formatNumber } from "@/lib/format";

const SEVERITIES: readonly SeverityLevel[] = ["critical", "high", "medium", "low", "info"];

export function severityLevel(value: string): SeverityLevel {
  const normalized = value.trim().toLowerCase();
  return SEVERITIES.includes(normalized as SeverityLevel)
    ? (normalized as SeverityLevel)
    : "info";
}

export function severityLabel(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "Info";
  return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1).toLowerCase()}`;
}

export function aggregateCountries(rows: UtmCountryRow[]): {
  choropleth: ChoroplethDatum[];
  reservedRows: UtmCountryRow[];
  reservedTotal: number;
} {
  const map = new Map<string, ChoroplethDatum>();
  const reservedRows: UtmCountryRow[] = [];
  for (const row of rows) {
    if (row.iso3) {
      const previous = map.get(row.iso3);
      map.set(row.iso3, {
        iso3: row.iso3,
        name: row.country_name,
        value: (previous?.value ?? 0) + row.count,
      });
    } else {
      reservedRows.push(row);
    }
  }
  return {
    choropleth: [...map.values()],
    reservedRows,
    reservedTotal: reservedRows.reduce((total, row) => total + row.count, 0),
  };
}

export function formatUnmappedSummary(
  rows: Array<{ country_name: string; count: number }>,
  total: number,
): string {
  const base = `Unmapped / Reserved: ${formatNumber(total)}`;
  const extras = new Map<string, number>();
  for (const row of rows) {
    const raw = (row.country_name ?? "").trim();
    const normalized = raw.toLowerCase();
    if (!raw || normalized === "reserved" || normalized === "unknown" || normalized === "reserved / unknown") {
      continue;
    }
    extras.set(raw, (extras.get(raw) ?? 0) + row.count);
  }
  if (extras.size === 0) return base;
  const detail = [...extras.entries()]
    .map(([name, count]) => `${name} (${formatNumber(count)})`)
    .join(" · ");
  return `${base} · ${detail}`;
}

export function buildAttackPoints(rows: AttackMapRow[]): AttackPoint[] {
  return rows
    .filter((row) => row.city !== null)
    .map((row) => ({
      name: `${row.srcip} — ${row.city?.city ?? ""}, ${row.city?.country ?? ""}`,
      value: [row.city!.lon, row.city!.lat, row.count] as [number, number, number],
    }));
}

export function buildSecurityMapTableData(
  choropleth: ChoroplethDatum[],
  reservedRows: UtmCountryRow[],
  points: AttackPoint[],
): ChartTableData {
  const countryTable = buildChoroplethTableData(choropleth);
  return {
    columns: [
      { key: "category", label: "Category" },
      { key: "name", label: "Country / city" },
      { key: "reference", label: "ISO-3 / coordinates" },
      { key: "events", label: "Events", align: "right" },
    ],
    rows: [
      ...countryTable.rows.map((row) => ({
        category: "Country",
        name: row.country,
        reference: row.iso3,
        events: row.events,
      })),
      ...reservedRows.map((row) => ({
        category: "Reserved / Unknown",
        name: row.country_name || "Reserved / Unknown",
        reference: row.iso2 ?? "—",
        events: formatNumber(row.count),
      })),
      ...points.map((point) => ({
        category: "City coordinates",
        name: point.name,
        reference: `${formatNumber(point.value[1])}, ${formatNumber(point.value[0])}`,
        events: formatNumber(point.value[2]),
      })),
    ],
  };
}
