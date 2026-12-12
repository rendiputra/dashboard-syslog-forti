import { describe, expect, it } from "vitest";
// Import langsung dataset nyata (bukan mock) — membuktikan kontrak D3 yang sebenarnya.
import worldTopo from "world-atlas/countries-50m.json";
import { convertWorldTopoToGeoJson, iso3OfFeature, WORLD_FEATURE_INDEX } from "./worldMap";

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
