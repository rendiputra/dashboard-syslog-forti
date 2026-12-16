import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChartContainer } from "@/components/primitives/ChartContainer";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

const chartMocks = vi.hoisted(() => {
  const chart = {
    setOption: vi.fn(),
    resize: vi.fn(),
    dispose: vi.fn(),
  };
  return {
    chart,
    init: vi.fn<(dom: HTMLElement, theme: Record<string, unknown>, opts?: Record<string, unknown>) => typeof chart>(
      () => chart,
    ),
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

describe("ChartContainer", () => {
  beforeEach(() => {
    localStorage.setItem("fgt-theme", "boardroom-light");
    chartMocks.init.mockClear();
    chartMocks.chart.setOption.mockClear();
  });

  it("uses token-backed ECharts theme and CSS custom-property height", async () => {
    const { container } = render(
      <ThemeProvider>
        <ChartContainer option={{ series: [] }} height={240} ariaLabel="Demo traffic chart" />
      </ThemeProvider>,
    );

    const chartElement = screen.getByRole("img", { name: "Demo traffic chart" });
    expect(chartElement).toHaveClass("chart-frame");
    expect(chartElement.style.getPropertyValue("--chart-height")).toBe("240px");
    expect(chartElement.style.height).toBe("");

    await waitFor(() => expect(chartMocks.init).toHaveBeenCalled());
    const call = chartMocks.init.mock.calls[0];
    expect(call).toBeDefined();
    const theme = call ? call[1] : {};
    expect(theme).toMatchObject({ color: expect.any(Array) });
    expect((theme.color as unknown[]).length).toBe(8);
    expect(JSON.stringify(theme)).not.toContain("var(");
    expect(chartMocks.chart.setOption).toHaveBeenCalledWith({ series: [] });
    await expectNoSeriousOrCriticalAxeViolations(container);
  });
});
