import { feature } from "topojson-client";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { WORLD_NUMERIC_TO_ISO3, WORLD_NAME_TO_ISO3 } from "./worldMapIso";

export interface WorldFeatureProperties {
  /** ISO-3 yang diinjeksikan untuk pencocokan ECharts. */
  name: string;
  /** Nama asli Natural Earth untuk tooltip/label. */
  label: string;
  /** Id numerik asli dataset (string). */
  numericId?: string;
  [key: string]: unknown;
}

export type WorldFeature = Feature<Geometry, WorldFeatureProperties>;
export type WorldFeatureCollection = FeatureCollection<Geometry, WorldFeatureProperties>;

/** Indeks ISO3 -> {label asli, numericId} untuk tooltip dan audit dataset. */
export const WORLD_FEATURE_INDEX = new Map<string, { label: string; numericId: string }>();

/** ISO-3 untuk satu fitur GeoJSON hasil konversi (null bila tak terpetakan). */
export function iso3OfFeature(f: { properties?: { name?: unknown } | null }): string | null {
  const n = f?.properties?.name;
  return typeof n === "string" && n !== "" ? n : null;
}

/**
 * Mengonversi TopoJSON world-atlas -> GeoJSON untuk echarts.registerMap.
 * - `feature.id` dataset adalah ISO numeric ("360"); dipetakan ke ISO-3.
 * - `properties.name` diisi ISO-3 (yang dicocokkan ECharts).
 * - `properties.label` menyimpan nama asli untuk tooltip.
 * Geometri tanpa pemetaan tetap disertakan dengan name = id numerik
 * (tetap terlihat sebagai negara netral, tidak hilang dari peta).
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
