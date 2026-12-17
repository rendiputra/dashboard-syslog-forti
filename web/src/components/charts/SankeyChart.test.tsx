import { render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

describe("SankeyChart", () => {
  beforeEach(() => {
    localStorage.setItem("fgt-theme", "boardroom-light");
    chartMocks.init.mockClear();
    chartMocks.chart.setOption.mockClear();
  });

  it("renders a token-themed desktop chart plus a ranked mobile flow list", async () => {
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

    const desktop = screen.getByTestId("sankey-chart");
    expect(desktop).toHaveClass("hidden", "sm:block");
    expect(screen.getByRole("img", { name: /sankey diagram/i })).toBeInTheDocument();

    const mobile = screen.getByTestId("sankey-ranked-list");
    expect(mobile).toHaveClass("sm:hidden");
    const ranked = within(mobile).getByRole("list", { name: /ranked traffic flows/i });
    expect(within(ranked).getAllByRole("listitem")).toHaveLength(2);
    expect(within(ranked).getByText("2.00 KB")).toBeVisible();
    expect(within(ranked).getAllByText(/Web/).length).toBeGreaterThan(0);

    await waitFor(() => expect(chartMocks.init).toHaveBeenCalled());
    const theme = chartMocks.init.mock.calls[0]?.[1] ?? {};
    expect(JSON.stringify(theme)).not.toContain("var(");
    expect((theme.color as unknown[]).length).toBe(8);
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("limits compact mode to the largest flows", async () => {
    render(
      <ThemeProvider>
        <SankeyChart data={sankeyFixture()} compact maxLinks={3} />
      </ThemeProvider>,
    );

    await waitFor(() => expect(chartMocks.chart.setOption).toHaveBeenCalled());
    const option = chartMocks.chart.setOption.mock.calls[0]?.[0] as {
      series: Array<{ links: unknown[]; data: unknown[] }>;
    };
    expect(option.series[0]?.links).toHaveLength(3);
    expect(option.series[0]?.data.length).toBeGreaterThan(0);

    const ranked = within(screen.getByTestId("sankey-ranked-list")).getByRole("list", {
      name: /ranked traffic flows/i,
    });
    expect(within(ranked).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("img", { name: /sankey diagram/i })).toBeInTheDocument();
  });
});
