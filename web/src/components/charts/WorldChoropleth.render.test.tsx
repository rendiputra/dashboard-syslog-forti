import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider, useTheme } from "@/providers/ThemeProvider";
import {
  WorldChoropleth,
  buildChoroplethTableData,
  resetWorldChoroplethCache,
  type ChoroplethDatum,
} from "./WorldChoropleth";
import type { WorldFeatureCollection } from "./worldMap";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

const featureCollection: WorldFeatureCollection = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { name: "IDN", label: "Indonesia", numericId: "360" },
      geometry: { type: "Polygon", coordinates: [] },
    },
    {
      type: "Feature",
      properties: { name: "USA", label: "United States of America", numericId: "840" },
      geometry: { type: "Polygon", coordinates: [] },
    },
  ],
};

const mocks = vi.hoisted(() => {
  const convert = vi.fn();
  const chart = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
  return {
    convert,
    chart,
    init: vi.fn<
      (dom: HTMLElement, theme: Record<string, unknown>, opts?: Record<string, unknown>) => typeof chart
    >(() => chart),
    registerMap: vi.fn(),
    registerBaseCharts: vi.fn(),
    registerGeoMapCharts: vi.fn(async () => undefined),
    registerSankeyChart: vi.fn(async () => undefined),
  };
});

vi.mock("./worldMap", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./worldMap")>();
  return { ...actual, convertWorldTopoToGeoJson: mocks.convert };
});
vi.mock("echarts/core", () => ({ init: mocks.init, registerMap: mocks.registerMap }));
vi.mock("@/components/charts/echartsSetup", () => ({
  registerBaseCharts: mocks.registerBaseCharts,
  registerGeoMapCharts: mocks.registerGeoMapCharts,
  registerSankeyChart: mocks.registerSankeyChart,
}));

const DATA: ChoroplethDatum[] = [
  { iso3: "IDN", name: "Indonesia", value: 30 },
  { iso3: "USA", name: "United States", value: 8 },
];

function ThemeToggle() {
  const { toggle } = useTheme();
  return (
    <button type="button" onClick={toggle}>
      Toggle theme
    </button>
  );
}

describe("WorldChoropleth (render, theme, errors, table)", () => {
  beforeEach(() => {
    localStorage.setItem("fgt-theme", "boardroom-light");
    resetWorldChoroplethCache();
    mocks.convert.mockReset();
    mocks.convert.mockResolvedValue(featureCollection);
    mocks.init.mockClear();
    mocks.chart.setOption.mockClear();
    mocks.registerMap.mockClear();
    mocks.registerGeoMapCharts.mockClear();
  });

  afterEach(() => {
    document.documentElement.classList.remove("dark");
  });

  it("shows a skeleton while loading the offline dataset and passes concrete theme colors to ECharts", async () => {
    let resolveConvert: ((value: WorldFeatureCollection) => void) | undefined;
    mocks.convert.mockImplementation(
      () =>
        new Promise<WorldFeatureCollection>((resolve) => {
          resolveConvert = resolve;
        }),
    );
    const { container } = render(
      <ThemeProvider>
        <WorldChoropleth data={DATA} height={360} />
      </ThemeProvider>,
    );

    expect(screen.getByRole("status", { name: "Loading chart" })).toBeVisible();
    await waitFor(() => expect(mocks.convert).toHaveBeenCalled());
    resolveConvert?.(featureCollection);

    const chart = await screen.findByRole("img", {
      name: "World choropleth map of threats by country",
    });
    expect(chart).toBeInTheDocument();
    const frame = container.querySelector(".chart-frame");
    expect(frame?.getAttribute("style")).toContain("--chart-height: 360px");

    await waitFor(() => expect(mocks.chart.setOption).toHaveBeenCalled());
    const option = mocks.chart.setOption.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    const serialized = JSON.stringify(option);
    expect(serialized).not.toContain("var(");
    expect((option.geo as { itemStyle: { areaColor: string; borderColor: string } }).itemStyle)
      .toMatchObject({
        areaColor: expect.stringMatching(/^#|rgb/i),
        borderColor: expect.stringMatching(/^#|rgb/i),
      });
    const visualMap = option.visualMap as { inRange: { color: string[] } };
    expect(visualMap.inRange.color).toHaveLength(3);
    for (const color of visualMap.inRange.color) {
      expect(color).not.toContain("var(");
    }
  });

  it("renders ErrorState with retry when the dataset fails, then recovers", async () => {
    const user = userEvent.setup();
    mocks.convert.mockRejectedValueOnce(new Error("dataset load failed"));
    render(
      <ThemeProvider>
        <WorldChoropleth data={DATA} />
      </ThemeProvider>,
    );

    expect(await screen.findByText("Unable to load the world map")).toBeVisible();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(mocks.init).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("img", { name: "World choropleth map of threats by country" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Unable to load the world map")).not.toBeInTheDocument();
  });

  it("updates concrete colors on theme switch and has no serious axe violations", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ThemeProvider>
        <div>
          <ThemeToggle />
          <WorldChoropleth
            data={DATA}
            points={[{ name: "203.0.113.20 — Amsterdam, Netherlands", value: [4.9, 52.37, 12] }]}
          />
        </div>
      </ThemeProvider>,
    );
    await screen.findByRole("img", { name: "World choropleth map of threats by country" });
    await waitFor(() => expect(mocks.chart.setOption).toHaveBeenCalled());
    const lightOption = mocks.chart.setOption.mock.calls.at(-1)?.[0] as {
      geo: { itemStyle: { areaColor: string } };
    };
    expect(JSON.stringify(lightOption)).not.toContain("var(");

    await user.click(screen.getByRole("button", { name: "Toggle theme" }));
    await waitFor(() => expect(document.documentElement.classList.contains("dark")).toBe(true));
    await waitFor(() => {
      const latest = mocks.chart.setOption.mock.calls.at(-1)?.[0] as {
        geo: { itemStyle: { areaColor: string } };
      };
      expect(latest.geo.itemStyle.areaColor).not.toBe(lightOption.geo.itemStyle.areaColor);
      expect(JSON.stringify(latest)).not.toContain("var(");
    });
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("builds sorted country table rows including Reserved / Unknown fallback", () => {
    const table = buildChoroplethTableData([
      ...DATA,
      { iso3: null, name: "Reserved", value: 3 },
    ]);
    expect(table.columns.map((column) => column.label)).toEqual(["Country", "ISO-3", "Events"]);
    expect(table.rows).toEqual([
      { country: "Indonesia", iso3: "IDN", events: "30" },
      { country: "United States", iso3: "USA", events: "8" },
      { country: "Reserved", iso3: "Reserved / Unknown", events: "3" },
    ]);
  });
});
