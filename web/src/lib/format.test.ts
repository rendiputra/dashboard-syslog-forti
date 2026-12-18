import { describe, expect, it } from "vitest";
import {
  browserTimezone,
  formatBytes,
  formatCompact,
  formatDateTime,
  formatMbps,
  formatNumber,
  formatRange,
} from "./format";

describe("en-US formatters", () => {
  it("formats numbers with English separators and handles nullish values", () => {
    expect(formatNumber(1234.5)).toBe("1,234.5");
    expect(formatNumber(null)).toBe("—");
    expect(formatCompact(12000)).toBe("12K");
    expect(formatCompact(undefined)).toBe("—");
  });

  it("formats bytes using decimal separators", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.50 KB");
    expect(formatBytes(1024 * 1024)).toBe("1.00 MB");
    expect(formatBytes(Number.NaN)).toBe("—");
  });

  it("formats timestamps and ranges in English", () => {
    const iso = "2026-12-16T12:00:00.000Z";
    const formatted = formatDateTime(iso);
    expect(formatted).toMatch(/2026/);
    expect(formatted).not.toMatch(/Des|Agu|Okt/);
    expect(formatDateTime("not-a-date")).toBe("—");
    expect(formatDateTime(null)).toBe("—");
    expect(formatRange(iso, "2026-12-16T13:00:00.000Z")).toContain("–");
  });

  it("formats small non-zero Mbps rates as < 0.01", () => {
    expect(formatMbps(0.004)).toBe("< 0.01");
    expect(formatMbps(0)).toBe("0");
    expect(formatMbps(0.01)).toBe("0.01");
    expect(formatMbps(120.5)).toBe("120.5");
    expect(formatMbps(null)).toBe("—");
  });

  it("returns a browser timezone or local fallback", () => {
    expect(browserTimezone().length).toBeGreaterThan(0);
  });
});
