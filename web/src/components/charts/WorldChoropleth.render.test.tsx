import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider, useTheme } from "@/providers/ThemeProvider";
import {
  WorldChoropleth,
  buildChoroplethTableData,
  formatCountryTooltip,
  formatWorldTooltip,
  resetWorldChoroplethCache,
  type ChoroplethDatum,
  type WorldTooltipParams,
} from "./WorldChoropleth";
import type { WorldFeatureCollection } from "./worldMap";
import { resolveChartTokens } from "@/lib/charts/theme";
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

  it("binds map and scatter series to one geo component with token hover accents and accessible visualMap", async () => {
    render(
      <ThemeProvider>
        <WorldChoropleth
          data={DATA}
          points={[{ name: "203.0.113.20 — Amsterdam, Netherlands", value: [4.9, 52.37, 12] }]}
        />
      </ThemeProvider>,
    );
    await screen.findByRole("img", { name: "World choropleth map of threats by country" });
    await waitFor(() => expect(mocks.chart.setOption).toHaveBeenCalled());
    const option = mocks.chart.setOption.mock.calls.at(-1)?.[0] as {
      geo: {
        map: string;
        roam: boolean;
        scaleLimit: { min: number; max: number };
        layoutCenter: [string, string];
        layoutSize: string;
        emphasis: {
          label: { show: boolean };
          itemStyle: { areaColor: string; borderColor: string; borderWidth: number };
        };
        select: { disabled: boolean };
      };
      series: Array<Record<string, unknown>>;
      visualMap: {
        show: boolean;
        textStyle: { color: string };
        inRange: { color: string[] };
        max: number;
      };
      tooltip: { formatter: (params: WorldTooltipParams | WorldTooltipParams[]) => string };
    };
    const tokens = resolveChartTokens("light");

    expect(option.geo).toMatchObject({
      map: "world",
      roam: true,
      scaleLimit: { min: 1, max: 8 },
      layoutCenter: ["50%", "52%"],
      layoutSize: "100%",
      select: { disabled: true },
    });
    expect(option.geo.emphasis).toEqual({
      label: { show: false },
      itemStyle: {
        areaColor: tokens.accentHover,
        borderColor: tokens.textPrimary,
        borderWidth: 1,
      },
    });

    const mapSeries = option.series.find((item) => item.type === "map");
    expect(mapSeries).toBeDefined();
    expect(mapSeries?.geoIndex).toBe(0);
    expect(mapSeries?.map).toBeUndefined();
    expect(mapSeries?.roam).toBeUndefined();
    expect(mapSeries?.select).toEqual({ disabled: true });
    expect(mapSeries?.emphasis).toEqual(option.geo.emphasis);

    const scatter = option.series.find((item) => item.type === "effectScatter");
    expect(scatter).toBeDefined();
    expect(scatter?.coordinateSystem).toBe("geo");
    expect(scatter?.geoIndex).toBe(0);

    expect(option.visualMap.show).toBe(true);
    expect(option.visualMap.textStyle.color).toBe(tokens.textPrimary);
    expect(option.visualMap.inRange.color).toEqual([
      tokens.warningBg,
      tokens.warningBorder,
      tokens.dangerFg,
    ]);

    expect(
      option.tooltip.formatter({
        seriesType: "map",
        name: "BRA",
        value: 0,
        data: { iso3: "BRA", displayName: "Brazil", value: 0 },
      }),
    ).toBe("Brazil (BRA): 0 events");
    expect(
      option.tooltip.formatter({
        seriesType: "map",
        name: "RUS",
        value: 198,
        data: { iso3: "RUS", displayName: "Russia", value: 198 },
      }),
    ).toBe("Russia (RUS): 198 events");
    expect(
      option.tooltip.formatter({
        seriesType: "effectScatter",
        name: "203.0.113.20 — Amsterdam, Netherlands",
        value: [4.9, 52.37, 12],
      }),
    ).toBe("203.0.113.20 — Amsterdam, Netherlands: 12 events");
  });

  it("hides the visualMap ramp when all mapped counts are zero", async () => {
    render(
      <ThemeProvider>
        <WorldChoropleth data={[{ iso3: "IDN", name: "Indonesia", value: 0 }]} />
      </ThemeProvider>,
    );
    await screen.findByRole("img", { name: "World choropleth map of threats by country" });
    await waitFor(() => expect(mocks.chart.setOption).toHaveBeenCalled());
    const option = mocks.chart.setOption.mock.calls.at(-1)?.[0] as {
      visualMap: { show: boolean; max: number };
    };
    expect(option.visualMap.show).toBe(false);
    expect(option.visualMap.max).toBe(1);
  });

  it("offers an accessible Reset view control that resets the chart option", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <WorldChoropleth data={DATA} />
      </ThemeProvider>,
    );
    await screen.findByRole("img", { name: "World choropleth map of threats by country" });
    await waitFor(() => expect(mocks.chart.setOption).toHaveBeenCalled());
    const resetButton = screen.getByRole("button", { name: "Reset view" });
    expect(resetButton).toHaveClass("min-h-11");
    await user.click(resetButton);
    await waitFor(() =>
      expect(mocks.chart.setOption).toHaveBeenLastCalledWith(
        expect.objectContaining({ geo: expect.any(Object) }),
        { notMerge: true },
      ),
    );
  });

  it("formats readable country tooltips without raw ISO-3 dashes", () => {
    expect(formatCountryTooltip("BRA", 0, "Brazil")).toBe("Brazil (BRA): 0 events");
    expect(formatWorldTooltip({ seriesType: "map", name: "BRA", value: 0 })).toBe(
      "Brazil (BRA): 0 events",
    );
    expect(
      formatWorldTooltip({ seriesType: "map", name: "RUS", value: 198 }),
    ).toBe("Russia (RUS): 198 events");
    expect(formatWorldTooltip({ seriesType: "map", name: "IDN", value: 30 })).toBe(
      "Indonesia (IDN): 30 events",
    );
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
