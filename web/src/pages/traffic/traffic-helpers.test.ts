import { describe, expect, it } from "vitest";
import { filteredPolicies } from "./TrafficPage";
import { normalizeMacInput } from "./EndpointTracePage";
import { clampSkewWindow } from "../system/SystemHealthPage";
import { aggregateServiceRows } from "./components/ServicesPanel";
import { formatPolicyDirection } from "./components/PoliciesPanel";
import { countryPresentation } from "./traffic-utils";

describe("Fase 5 kritis: helper", () => {
  it("zero-hit policy filter: hanya zero-hit/hit_count=0 saat toggle aktif", () => {
    const rows = [
      { policyid: 1, zero_hit: true, hit_count: 0 },
      { policyid: 2, zero_hit: false, hit_count: 7 },
      { policyid: 3, zero_hit: false, hit_count: 0 },
    ];
    expect(filteredPolicies(rows, true).map((r) => r.policyid)).toEqual([1, 3]);
    expect(filteredPolicies(rows, false)).toHaveLength(3);
  });

  it("validasi MAC endpoint-trace menerima uppercase dan menolak invalid", () => {
    expect(normalizeMacInput("AA:BB:CC:DD:EE:FF")).toEqual({ ok: true, value: "aa:bb:cc:dd:ee:ff" });
    expect(normalizeMacInput("not-a-mac").ok).toBe(false);
    expect(normalizeMacInput("").ok).toBe(true);
  });

  it("clock-skew auto-clamp ke 1 jam terakhir", () => {
    const clamped = clampSkewWindow("2026-12-12T00:00:00.000Z", "2026-12-12T12:00:00.000Z");
    expect(clamped.clamped).toBe(true);
    expect(clamped.from).toBe("2026-12-12T11:00:00.000Z");
    expect(clamped.to).toBe("2026-12-12T12:00:00.000Z");

    const exact = clampSkewWindow("2026-12-12T11:00:00.000Z", "2026-12-12T12:00:00.000Z");
    expect(exact.clamped).toBe(false);
  });
});

describe("visual QA helpers", () => {
  it("aggregates services by service/app/port/proto and produces unique Y labels", () => {
    const base = {
      vd: "root",
      appcat: "Web",
      apprisk: "low",
      dstport: 443,
      proto: 6,
      action: "accept",
      closed_cnt: 1,
    };
    const rows = [
      { ...base, devid: "FGT-01", service: "HTTPS", app: "Web browsing", sent_bytes: 100, rcvd_bytes: 400 },
      { ...base, devid: "FGT-02", service: "HTTPS", app: "Web browsing", sent_bytes: 50, rcvd_bytes: 50 },
      { ...base, devid: "FGT-01", service: "HTTPS", app: "", apprisk: "high", sent_bytes: 10, rcvd_bytes: 20 },
      { ...base, devid: "FGT-01", service: "HTTPS", app: "SSL", proto: 17, sent_bytes: 5, rcvd_bytes: 5 },
      { ...base, devid: "FGT-01", service: "HTTPS", app: "SSL", proto: 6, sent_bytes: 5, rcvd_bytes: 5 },
    ];
    const aggregated = aggregateServiceRows(rows);
    const labels = aggregated.map((item) => item.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toContain("HTTPS:443 · Web browsing");
    expect(labels).toContain("HTTPS:443 · Unknown");
    expect(labels).toContain("HTTPS:443 · SSL · UDP");
    expect(labels).toContain("HTTPS:443 · SSL · TCP");
    const web = aggregated.find((item) => item.label === "HTTPS:443 · Web browsing");
    expect(web).toMatchObject({ sent_bytes: 150, rcvd_bytes: 450, closed_cnt: 2 });
    const unknown = aggregated.find((item) => item.label === "HTTPS:443 · Unknown");
    expect(unknown?.apprisk).toBe("high");
  });

  it("keeps country/city presentation free of duplicate Reserved / Unknown", () => {
    const reserved = countryPresentation({ dstcountry: "Reserved", iso2: null, city: null });
    expect(reserved).toMatchObject({
      known: false,
      countryLabel: "Reserved / Unknown",
      iso2: null,
      city: null,
    });

    const knownWithoutIso = countryPresentation({
      dstcountry: "United States",
      iso2: null,
      city: null,
    });
    expect(knownWithoutIso).toEqual({
      known: true,
      countryLabel: "United States",
      iso2: null,
      city: null,
    });

    const isoOnly = countryPresentation({ dstcountry: "US", iso2: "US", city: null });
    expect(isoOnly).toMatchObject({ known: true, countryLabel: "US", iso2: null, city: null });

    const withCity = countryPresentation({
      dstcountry: "United States",
      iso2: "US",
      city: { city: "Ashburn" },
    });
    expect(withCity).toMatchObject({ iso2: "US", city: "Ashburn" });
  });

  it("formats policy direction with a single em dash when both interfaces are empty", () => {
    expect(formatPolicyDirection("", "")).toBe("—");
    expect(formatPolicyDirection("port1", "")).toBe("port1 → —");
    expect(formatPolicyDirection("port1", "wan1")).toBe("port1 → wan1");
  });
});
