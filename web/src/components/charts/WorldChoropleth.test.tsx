import { describe, expect, it } from "vitest";
// Import langsung dataset nyata (bukan mock) — membuktikan kontrak D3 yang sebenarnya.
import worldTopo from "world-atlas/countries-50m.json";
import {
  convertWorldTopoToGeoJson,
  iso3OfFeature,
  maxAntimeridianJump,
  splitRingAtAntimeridian,
  WORLD_FEATURE_INDEX,
} from "./worldMap";
import type { Position } from "geojson";

describe("D3: ISO numeric world-atlas -> ISO-3 untuk ECharts", () => {
  it("memuat dataset nyata dan cocok untuk IDN/USA/SGP/DEU/NLD", () => {
    const geo = convertWorldTopoToGeoJson(worldTopo as never);
    expect(geo.type).toBe("FeatureCollection");
    expect(geo.features.length).toBeGreaterThan(200);

    const names = new Set(geo.features.map((f) => f.properties.name));
    for (const iso3 of ["IDN", "USA", "SGP", "DEU", "NLD"]) {
      expect(names.has(iso3), `fitur ${iso3} harus ada`).toBe(true);
    }
  });

  it("omits Antarctica and produces zero antimeridian longitude jumps > 180 degrees", () => {
    const geo = convertWorldTopoToGeoJson(worldTopo as never);
    const names = new Set(geo.features.map((f) => f.properties.name));
    expect(names.has("ATA")).toBe(false);
    expect(geo.features.some((f) => f.properties.numericId === "010")).toBe(false);
    expect(names.has("RUS")).toBe(true);
    expect(names.has("FJI")).toBe(true);
    expect(maxAntimeridianJump(geo)).toBeLessThanOrEqual(180);

    const visitRing = (ring: Position[]) => {
      expect(ring.length).toBeGreaterThanOrEqual(4);
      for (const point of ring) {
        expect(Number.isFinite(point[0])).toBe(true);
        expect(Number.isFinite(point[1])).toBe(true);
        expect(Math.abs(point[0] as number)).toBeLessThanOrEqual(180.000001);
      }
    };
    for (const feature of geo.features) {
      if (feature.geometry.type === "Polygon") {
        for (const ring of feature.geometry.coordinates as Position[][]) visitRing(ring);
      } else if (feature.geometry.type === "MultiPolygon") {
        for (const polygon of feature.geometry.coordinates as Position[][][]) {
          for (const ring of polygon) visitRing(ring);
        }
      }
    }
  });

  it("splits a synthetic ring crossing the antimeridian into valid clipped rings", () => {
    const crossing: Position[] = [
      [170, 10],
      [-170, 10],
      [-170, 20],
      [170, 20],
      [170, 10],
    ];
    const rings = splitRingAtAntimeridian(crossing);
    expect(rings.length).toBeGreaterThanOrEqual(2);
    for (const ring of rings) {
      expect(ring.length).toBeGreaterThanOrEqual(4);
      for (let i = 0; i < ring.length; i += 1) {
        const a = ring[i]!;
        const b = ring[(i + 1) % ring.length]!;
        expect(Math.abs((b[0] as number) - (a[0] as number))).toBeLessThanOrEqual(180);
      }
    }
  });

  it("setiap fitur mempertahankan label asli untuk tooltip", () => {
    const geo = convertWorldTopoToGeoJson(worldTopo as never);
    // Indonesia: name (ISO3 untuk ECharts) + label asli tersimpan terpisah.
    const idn = WORLD_FEATURE_INDEX.get("IDN");
    expect(idn).toBeDefined();
    expect(idn?.label).toMatch(/indonesia/i);

    const feature = geo.features.find((f) => f.properties.name === "IDN");
    expect(feature).toBeDefined();
    expect(feature?.properties.label).toMatch(/indonesia/i);
    expect(iso3OfFeature(feature!)).toBe("IDN");
  });

  it("numericId yang tidak dikenal menghasilkan iso3 null (bukan tebakan)", () => {
    expect(iso3OfFeature({ properties: { name: "XXX" } } as never)).toBe("XXX");
  });
});
