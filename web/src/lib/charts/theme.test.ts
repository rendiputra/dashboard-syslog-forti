import { afterEach, describe, expect, it } from "vitest";
import { buildEChartsTheme, CHART_PALETTE, resolveChartTokens } from "./theme";

describe("ECharts theme builder", () => {
  afterEach(() => {
    document.documentElement.style.removeProperty("--popover");
    document.documentElement.style.removeProperty("--chart-1");
  });

  it("exposes an 8-color concrete categorical palette", () => {
    expect(CHART_PALETTE).toHaveLength(8);
    expect(new Set(CHART_PALETTE).size).toBe(8);
    for (const color of CHART_PALETTE) {
      expect(color.length).toBeGreaterThan(0);
      expect(color).not.toContain("var(");
    }
  });

  it.each(["light", "dark"] as const)("builds a var-free %s theme", (mode) => {
    const theme = buildEChartsTheme(mode);
    expect(JSON.stringify(theme)).not.toContain("var(");
    expect(theme.color).toHaveLength(8);
    expect(theme.categoryAxis.axisLabel.color.length).toBeGreaterThan(0);
    expect(theme.tooltip.backgroundColor.length).toBeGreaterThan(0);
    expect(theme.legend.textStyle.color.length).toBeGreaterThan(0);
  });

  it("uses different surface/foreground tokens for light and dark themes", () => {
    const light = buildEChartsTheme("light");
    const dark = buildEChartsTheme("dark");
    expect(light.tooltip.backgroundColor).not.toBe(dark.tooltip.backgroundColor);
    expect(light.textStyle.color).not.toBe(dark.textStyle.color);
  });

  it("reads live CSS custom properties from the DOM", () => {
    document.documentElement.style.setProperty("--popover", "hotpink");
    document.documentElement.style.setProperty("--chart-1", "rebeccapurple");
    const theme = buildEChartsTheme("light");
    expect(theme.tooltip.backgroundColor).toBe("hotpink");
    expect(theme.color[0]).toBe("rebeccapurple");
  });

  it("rejects unresolved CSS var() token overrides", () => {
    const tokens = resolveChartTokens("light");
    expect(() => buildEChartsTheme("light", { ...tokens, popover: "var(--popover)" })).toThrow(
      /concrete color/,
    );
  });
});
