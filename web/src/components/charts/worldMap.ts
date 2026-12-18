import { feature } from "topojson-client";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { WORLD_NUMERIC_TO_ISO3, WORLD_NAME_TO_ISO3 } from "./worldMapIso";

export interface WorldFeatureProperties {
  /** ISO-3 injected for ECharts matching. */
  name: string;
  /** Original Natural Earth name for tooltips/labels. */
  label: string;
  /** Original dataset numeric ID (string). */
  numericId?: string;
  [key: string]: unknown;
}

export type WorldFeature = Feature<Geometry, WorldFeatureProperties>;
export type WorldFeatureCollection = FeatureCollection<Geometry, WorldFeatureProperties>;

/** ISO3 -> {original label, numericId} index for tooltips and dataset audits. */
export const WORLD_FEATURE_INDEX = new Map<string, { label: string; numericId: string }>();

/** ISO-3 for one converted GeoJSON feature (null when unmapped). */
export function iso3OfFeature(f: { properties?: { name?: unknown } | null }): string | null {
  const n = f?.properties?.name;
  return typeof n === "string" && n !== "" ? n : null;
}

/**
 * Converts TopoJSON world-atlas to GeoJSON for echarts.registerMap.
 * - `feature.id` in the dataset is the ISO numeric code ("360"); mapped to ISO-3.
 * - `properties.name` is filled with ISO-3 (what ECharts matches on).
 * - `properties.label` stores the original name for tooltips.
 * Unmapped geometries are still included with name = numeric ID
 * (they remain visible as neutral countries and do not disappear from the map).
 */
export function convertWorldTopoToGeoJson(topo: unknown): WorldFeatureCollection {
  const fc = feature(topo as never, (topo as { objects: { countries: never } }).objects.countries) as unknown as FeatureCollection<
    Geometry,
    { name?: string }
  >;
  const features: WorldFeature[] = (fc.features ?? []).map((f) => {
    const rawId = (f as { id?: unknown }).id;
    const numericId = rawId === null || rawId === undefined ? "" : String(rawId);
    const label = typeof f.properties?.name === "string" ? f.properties.name : numericId;
    const iso3 = WORLD_NUMERIC_TO_ISO3[numericId] ?? WORLD_NAME_TO_ISO3[label] ?? numericId;
    if ((WORLD_NUMERIC_TO_ISO3[numericId] || WORLD_NAME_TO_ISO3[label]) && !WORLD_FEATURE_INDEX.has(iso3)) {
      WORLD_FEATURE_INDEX.set(iso3, { label, numericId });
    }
    return {
      ...f,
      properties: { name: iso3, label, numericId },
    } as WorldFeature;
  });
  return { type: "FeatureCollection", features };
}
