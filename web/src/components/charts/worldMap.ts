import { feature } from "topojson-client";
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon, Position } from "geojson";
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

const ANTIMERIDIAN = 180;
const MAX_LAT = 90;

function closeRing(points: Position[]): Position[] {
  if (points.length === 0) return [];
  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (first[0] === last[0] && first[1] === last[1]) return points;
  return [...points, [first[0]!, first[1]!]];
}

function isClosedRingValid(ring: Position[]): boolean {
  if (ring.length < 4) return false;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    if (!Number.isFinite(a[0]) || !Number.isFinite(a[1])) return false;
    if (!Number.isFinite(b[0]) || !Number.isFinite(b[1])) return false;
    if (Math.abs((b[0] as number) - (a[0] as number)) > ANTIMERIDIAN) return false;
    if (Math.abs(a[0] as number) > ANTIMERIDIAN + 0.000001) return false;
  }
  return true;
}

/** Unwraps longitudes so consecutive points never jump more than 180 degrees. */
function unwrapRing(points: Position[]): Position[] {
  const out: Position[] = [];
  let previousLon: number | null = null;
  for (const point of points) {
    let lon = Number(point[0]);
    const lat = Number(point[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    if (previousLon !== null) {
      while (lon - previousLon > ANTIMERIDIAN) lon -= 360;
      while (lon - previousLon < -ANTIMERIDIAN) lon += 360;
    }
    out.push([lon, lat]);
    previousLon = lon;
  }
  // Drop duplicate closing point for clipping; re-added after clipping.
  if (out.length > 1) {
    const first = out[0]!;
    const last = out[out.length - 1]!;
    if (first[0] === last[0] && first[1] === last[1]) out.pop();
  }
  return out;
}

function intersectX(a: Position, b: Position, x: number): Position {
  const ax = a[0] as number;
  const bx = b[0] as number;
  const ay = a[1] as number;
  const by = b[1] as number;
  const dx = bx - ax;
  if (dx === 0) return [x, ay];
  const t = (x - ax) / dx;
  return [x, ay + t * (by - ay)];
}

function intersectY(a: Position, b: Position, y: number): Position {
  const ax = a[0] as number;
  const bx = b[0] as number;
  const ay = a[1] as number;
  const by = b[1] as number;
  const dy = by - ay;
  if (dy === 0) return [ax, y];
  const t = (y - ay) / dy;
  return [ax + t * (bx - ax), y];
}

function clipRingToRect(
  points: Position[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): Position[] {
  let output = points;
  const clip = (
    inside: (point: Position) => boolean,
    intersect: (a: Position, b: Position) => Position,
  ) => {
    if (output.length === 0) return;
    const input = output;
    output = [];
    for (let i = 0; i < input.length; i += 1) {
      const current = input[i]!;
      const previous = input[(i + input.length - 1) % input.length]!;
      const currentInside = inside(current);
      const previousInside = inside(previous);
      if (currentInside) {
        if (!previousInside) output.push(intersect(previous, current));
        output.push(current);
      } else if (previousInside) {
        output.push(intersect(previous, current));
      }
    }
  };
  clip(
    (point) => (point[0] as number) >= minX,
    (a, b) => intersectX(a, b, minX),
  );
  clip(
    (point) => (point[0] as number) <= maxX,
    (a, b) => intersectX(a, b, maxX),
  );
  clip(
    (point) => (point[1] as number) >= minY,
    (a, b) => intersectY(a, b, minY),
  );
  clip(
    (point) => (point[1] as number) <= maxY,
    (a, b) => intersectY(a, b, maxY),
  );
  const deduped: Position[] = [];
  for (const point of output) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev[0] === point[0] && prev[1] === point[1]) continue;
    deduped.push(point);
  }
  if (deduped.length > 1) {
    const first = deduped[0]!;
    const last = deduped[deduped.length - 1]!;
    if (first[0] === last[0] && first[1] === last[1]) deduped.pop();
  }
  return deduped;
}

/**
 * Splits/clips one Polygon ring at the ±180° antimeridian so every resulting
 * ring is closed, stays within [-180, 180], and has no adjacent longitude jump > 180°.
 */
export function splitRingAtAntimeridian(rawRing: Position[]): Position[][] {
  const points = unwrapRing(rawRing);
  if (points.length < 3) return [];
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  for (const point of points) {
    const x = point[0] as number;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  const minK = Math.floor((minX - ANTIMERIDIAN) / 360);
  const maxK = Math.ceil((maxX + ANTIMERIDIAN) / 360);
  const rings: Position[][] = [];
  for (let k = minK; k <= maxK; k += 1) {
    const shift = -360 * k;
    const shifted: Position[] = points.map((point) => [
      (point[0] as number) + shift,
      point[1] as number,
    ]);
    const clipped = clipRingToRect(shifted, -ANTIMERIDIAN, ANTIMERIDIAN, -MAX_LAT, MAX_LAT);
    if (clipped.length < 3) continue;
    const closed = closeRing(clipped);
    if (isClosedRingValid(closed)) rings.push(closed);
  }
  return rings;
}

function normalizePolygonRings(rings: Position[][]): Position[][][] {
  if (rings.length === 0) return [];
  const outerRings = splitRingAtAntimeridian(rings[0] ?? []);
  if (outerRings.length === 0) return [];
  const holes = rings.slice(1).flatMap((ring) => splitRingAtAntimeridian(ring));
  if (outerRings.length === 1) {
    return [[outerRings[0]!, ...holes]];
  }
  return outerRings.map((outer, index) => (index === 0 ? [outer, ...holes] : [outer]));
}

function normalizeGeometry(geometry: Geometry): Geometry | null {
  if (geometry.type === "Polygon") {
    const polygons = normalizePolygonRings(geometry.coordinates as Position[][]);
    if (polygons.length === 0) return null;
    if (polygons.length === 1) {
      return { ...geometry, type: "Polygon", coordinates: polygons[0]! } as Polygon;
    }
    return { ...geometry, type: "MultiPolygon", coordinates: polygons } as MultiPolygon;
  }
  if (geometry.type === "MultiPolygon") {
    const polygons: Position[][][] = [];
    for (const polygon of geometry.coordinates as Position[][][]) {
      polygons.push(...normalizePolygonRings(polygon));
    }
    if (polygons.length === 0) return null;
    if (polygons.length === 1) {
      return { ...geometry, type: "Polygon", coordinates: polygons[0]! } as Polygon;
    }
    return { ...geometry, type: "MultiPolygon", coordinates: polygons } as MultiPolygon;
  }
  return geometry;
}

/**
 * Converts TopoJSON world-atlas to GeoJSON for echarts.registerMap.
 * - `feature.id` in the dataset is the ISO numeric code ("360"); mapped to ISO-3.
 * - `properties.name` is filled with ISO-3 (what ECharts matches on).
 * - `properties.label` stores the original name for tooltips.
 * - Antarctica (010/ATA) is removed and rings crossing ±180° are split/clipped
 *   so ECharts never draws horizontal antimeridian streaks.
 * Unmapped geometries are still included with name = numeric ID
 * (they remain visible as neutral countries and do not disappear from the map).
 */
export function convertWorldTopoToGeoJson(topo: unknown): WorldFeatureCollection {
  const fc = feature(topo as never, (topo as { objects: { countries: never } }).objects.countries) as unknown as FeatureCollection<
    Geometry,
    { name?: string }
  >;
  const features: WorldFeature[] = [];
  for (const f of fc.features ?? []) {
    const rawId = (f as { id?: unknown }).id;
    const numericId = rawId === null || rawId === undefined ? "" : String(rawId);
    const label = typeof f.properties?.name === "string" ? f.properties.name : numericId;
    const iso3 = WORLD_NUMERIC_TO_ISO3[numericId] ?? WORLD_NAME_TO_ISO3[label] ?? numericId;
    if (numericId === "010" || iso3 === "ATA" || /^antarctica$/i.test(label)) continue;
    const geometry = normalizeGeometry(f.geometry);
    if (!geometry) continue;
    if ((WORLD_NUMERIC_TO_ISO3[numericId] || WORLD_NAME_TO_ISO3[label]) && !WORLD_FEATURE_INDEX.has(iso3)) {
      WORLD_FEATURE_INDEX.set(iso3, { label, numericId });
    }
    features.push({
      ...f,
      geometry,
      properties: { name: iso3, label, numericId },
    } as WorldFeature);
  }
  return { type: "FeatureCollection", features };
}

/** Max absolute longitude step over all ring edges (including closing edge). */
export function maxAntimeridianJump(collection: WorldFeatureCollection): number {
  let maxJump = 0;
  const visitRing = (ring: Position[]) => {
    if (ring.length === 0) return;
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const jump = Math.abs((b[0] as number) - (a[0] as number));
      if (jump > maxJump) maxJump = jump;
    }
  };
  for (const f of collection.features) {
    if (f.geometry.type === "Polygon") {
      for (const ring of f.geometry.coordinates as Position[][]) visitRing(ring);
    } else if (f.geometry.type === "MultiPolygon") {
      for (const polygon of f.geometry.coordinates as Position[][][]) {
        for (const ring of polygon) visitRing(ring);
      }
    }
  }
  return maxJump;
}
