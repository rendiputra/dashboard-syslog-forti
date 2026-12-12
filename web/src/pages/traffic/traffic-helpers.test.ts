import { describe, expect, it } from "vitest";
import { filteredPolicies } from "./TrafficPage";
import { normalizeMacInput } from "./EndpointTracePage";
import { clampSkewWindow } from "../system/SystemHealthPage";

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
