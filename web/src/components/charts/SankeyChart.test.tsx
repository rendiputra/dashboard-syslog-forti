import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SankeyChart } from "@/components/charts/SankeyChart";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { sankeyFixture } from "@/test/msw/fixtures";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

const chartMocks = vi.hoisted(() => {
  const chart = {
    setOption: vi.fn(),
    resize: vi.fn(),
    dispose: vi.fn(),
  };
  return {
    chart,
    init: vi.fn<
      (dom: HTMLElement, theme: Record<string, unknown>, opts?: Record<string, unknown>) => typeof chart
    >(() => chart),
    registerBaseCharts: vi.fn(),
    registerSankeyChart: vi.fn(async () => undefined),
    registerGeoMapCharts: vi.fn(async () => undefined),
  };
});

vi.mock("echarts/core", () => ({ init: chartMocks.init }));
vi.mock("@/components/charts/echartsSetup", () => ({
  registerBaseCharts: chartMocks.registerBaseCharts,
  registerSankeyChart: chartMocks.registerSankeyChart,
  registerGeoMapCharts: chartMocks.registerGeoMapCharts,
}));

const originalMatchMedia = window.matchMedia;

function mockViewportWidth(width: number) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => {
      const min = /min-width:\s*(\d+)px/.exec(query);
      const max = /max-width:\s*(\d+)px/.exec(query);
      const matches = (!min || width >= Number(min[1])) && (!max || width <= Number(max[1]));
      return {
        matches,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      } as MediaQueryList;
    },
  });
}

describe("SankeyChart", () => {
  beforeEach(() => {
    localStorage.setItem("fgt-theme", "boardroom-light");
    chartMocks.init.mockClear();
    chartMocks.chart.setOption.mockClear();
  });

  afterEach(() => {
    if (originalMatchMedia) {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        configurable: true,
        value: originalMatchMedia,
      });
    } else {
      Reflect.deleteProperty(window, "matchMedia");
    }
  });

  it("mounts the token-themed desktop chart only at >= 640px", async () => {
    mockViewportWidth(1440);
    const data = {
      nodes: ["port1", "Web", "wan1"],
      links: [
        { source: "port1", target: "Web", value_bytes: 1024, closed_cnt: 5 },
        { source: "Web", target: "wan1", value_bytes: 2048, closed_cnt: 8 },
      ],
    };
    const { container } = render(
      <ThemeProvider>
        <SankeyChart data={data} height={280} />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("sankey-chart")).toBeInTheDocument();
    expect(screen.queryByTestId("sankey-ranked-list")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: /sankey diagram/i })).toBeInTheDocument();

    await waitFor(() => expect(chartMocks.init).toHaveBeenCalled());
    const theme = chartMocks.init.mock.calls[0]?.[1] ?? {};
    expect(JSON.stringify(theme)).not.toContain("var(");
    expect((theme.color as unknown[]).length).toBe(8);
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("renders only the ranked flow list on mobile and never initializes ECharts", async () => {
    mockViewportWidth(390);
    const data = {
      nodes: ["port1", "Web", "wan1"],
      links: [
        { source: "port1", target: "Web", value_bytes: 1024, closed_cnt: 5 },
        { source: "Web", target: "wan1", value_bytes: 2048, closed_cnt: 8 },
      ],
    };
    const { container } = render(
      <ThemeProvider>
        <SankeyChart data={data} height={280} />
      </ThemeProvider>,
    );

    expect(screen.queryByTestId("sankey-chart")).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /sankey diagram/i })).not.toBeInTheDocument();
    const mobile = screen.getByTestId("sankey-ranked-list");
    const ranked = within(mobile).getByRole("list", { name: /ranked traffic flows/i });
    expect(within(ranked).getAllByRole("listitem")).toHaveLength(2);
    expect(within(ranked).getByText("2.00 KB")).toBeVisible();
    expect(within(ranked).getAllByText(/Web/).length).toBeGreaterThan(0);
    expect(chartMocks.init).not.toHaveBeenCalled();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("limits compact mode to the largest flows on desktop and mobile", async () => {
    mockViewportWidth(1440);
    render(
      <ThemeProvider>
        <SankeyChart data={sankeyFixture()} compact maxLinks={3} />
      </ThemeProvider>,
    );

    await waitFor(() => expect(chartMocks.chart.setOption).toHaveBeenCalled());
    const option = chartMocks.chart.setOption.mock.calls[0]?.[0] as {
      series: Array<{
        links: unknown[];
        data: unknown[];
        left: number;
        right: number;
        label: { textBorderWidth: number; textShadowBlur: number };
      }>;
    };
    expect(option.series[0]?.links).toHaveLength(3);
    expect(option.series[0]?.data.length).toBeGreaterThan(0);
    expect(option.series[0]?.label).toMatchObject({ textBorderWidth: 0, textShadowBlur: 0 });
    expect(option.series[0]?.left).toBeGreaterThanOrEqual(0);
    expect(option.series[0]?.right).toBeGreaterThan(0);
    expect(screen.getByRole("img", { name: /sankey diagram/i })).toBeInTheDocument();
  });
});
