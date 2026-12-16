import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

interface ContrastSummaryRow {
  theme: string;
  category: string;
  pairs: number;
  minRatio: number;
  required: number;
  passed: boolean;
}

interface ContrastFailure {
  theme: string;
  category: string;
  label: string;
  ratio: number;
  required: number;
}

interface ContrastPair {
  theme: string;
  category: string;
  label: string;
  ratio: number;
  required: number;
  passed: boolean;
}

interface ContrastReport {
  themes: string[];
  totalPairs: number;
  summary: ContrastSummaryRow[];
  failures: ContrastFailure[];
  pairs: ContrastPair[];
}

const CATEGORIES = [
  "Text, buttons & badges",
  "UI borders, focus & icons",
  "Chart palette vs light card",
  "Chart palette vs dark card",
];
const CONTRAST_SCRIPT = resolve(process.cwd(), "scripts/check-contrast.mjs");

function runContrastGate(): ContrastReport {
  const stdout = execFileSync(process.execPath, [CONTRAST_SCRIPT, "--json"], {
    encoding: "utf8",
  });
  return JSON.parse(stdout) as ContrastReport;
}

describe("design token WCAG 2.1 AA contrast gate", () => {
  const report = runContrastGate();

  it("covers Light and Dark themes with zero failures", () => {
    expect(report.themes).toEqual(["light", "dark"]);
    expect(report.failures).toEqual([]);
    expect(report.totalPairs).toBeGreaterThan(300);
  });

  it("passes every category at its required threshold", () => {
    for (const theme of ["light", "dark"]) {
      for (const category of CATEGORIES) {
        const row = report.summary.find(
          (entry) => entry.theme === theme && entry.category === category,
        );
        expect(row).toBeDefined();
        if (!row) continue;
        expect(row.pairs).toBeGreaterThan(0);
        expect(row.passed).toBe(true);
        expect(row.minRatio).toBeGreaterThanOrEqual(row.required);
      }
    }
  });

  it("checks every chart token against both Light and Dark card surfaces", () => {
    for (const category of ["Chart palette vs light card", "Chart palette vs dark card"]) {
      const chartPairs = report.pairs.filter(
        (pair) => pair.theme === "dark" && pair.category === category,
      );
      expect(chartPairs).toHaveLength(8);
      expect(chartPairs.every((pair) => pair.passed)).toBe(true);
    }
  });
});
