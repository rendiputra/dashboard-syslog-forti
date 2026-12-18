import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { SdwanPage, sdwanStatus } from "./SdwanPage";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import { sdwanSeriesFixture } from "@/test/msw/fixtures";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

const chartMocks = vi.hoisted(() => {
  const chart = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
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

function LocationEcho() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderSdwan(path = "/sdwan?range=6h&view=eng") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <LocationEcho />
          <Routes>
            <Route path="/sdwan" element={<SdwanPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

function locationSearch(): URLSearchParams {
  const text = screen.getByTestId("location").textContent ?? "";
  const index = text.indexOf("?");
  return new URLSearchParams(index >= 0 ? text.slice(index + 1) : "");
}

describe("SdwanPage", () => {
  beforeAll(() => {
    startMockServer();
  });

  beforeEach(() => {
    localStorage.setItem("fgt-theme", "boardroom-light");
    chartMocks.init.mockClear();
    chartMocks.chart.setOption.mockClear();
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    stopMockServer();
  });

  it("renders SLA KPIs, English chart with View as table, latest statuses and timeline", async () => {
    const user = userEvent.setup();
    const { container } = renderSdwan();

    expect(
      await screen.findByRole("heading", { level: 1, name: "SD-WAN & ISP SLA" }),
    ).toBeVisible();
    expect((await screen.findAllByText("2")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText("5")).length).toBeGreaterThan(0);
    expect(screen.getByText("Degraded")).toBeVisible();
    expect(screen.getByText("Needs attention")).toBeVisible();

    const chartSection = screen.getByRole("region", { name: "SD-WAN SLA chart" });
    expect(
      await within(chartSection).findByRole("heading", {
        level: 2,
        name: "Latency, jitter & packet loss",
      }),
    ).toBeVisible();
    const healthcheck = within(chartSection).getByRole("combobox", { name: "Healthcheck" });
    const iface = within(chartSection).getByRole("combobox", { name: "Interface" });
    expect(healthcheck).toBeVisible();
    expect(iface).toBeVisible();

    await waitFor(() => expect(chartMocks.chart.setOption).toHaveBeenCalled());
    const option = chartMocks.chart.setOption.mock.calls.at(-1)?.[0] as {
      xAxis: { axisLabel: { formatter: (value: number) => string } };
      series: Array<{ name: string }>;
    };
    expect(option.series.map((series) => series.name)).toEqual([
      "Latency (ms)",
      "Jitter (ms)",
      "Packet loss (%)",
    ]);
    expect(option.xAxis.axisLabel.formatter(Date.UTC(2026, 11, 18, 8, 5))).toMatch(/\d{1,2}:\d{2}/);

    await user.click(within(chartSection).getByRole("button", { name: "View as table" }));
    const table = within(chartSection).getByRole("table", {
      name: "Latency, jitter & packet loss data table",
    });
    expect(within(table).getByRole("columnheader", { name: "Latency (ms)" })).toBeVisible();
    expect(within(table).getAllByText("INET-HQ").length).toBeGreaterThan(0);
    expect(within(table).getAllByText("MPLS-DC").length).toBeGreaterThan(0);
    expect(within(table).getByText("failover")).toBeVisible();

    await user.click(healthcheck);
    await user.click(await screen.findByRole("option", { name: "INET-HQ" }));
    await waitFor(() => {
      const current = within(chartSection).getByRole("table", {
        name: "Latency, jitter & packet loss data table",
      });
      expect(within(current).queryByText("MPLS-DC")).not.toBeInTheDocument();
    });
    await user.click(within(chartSection).getByRole("button", { name: "View as chart" }));
    await user.click(healthcheck);
    await user.click(await screen.findByRole("option", { name: "All healthchecks" }));

    const latest = screen.getByRole("region", { name: "Latest SLA status" });
    const latestTable = await within(latest).findByRole("table", { name: "Latest SLA status" });
    expect(within(latestTable).getByText("INET-HQ")).toBeVisible();
    expect(within(latestTable).getByText("MPLS-DC")).toBeVisible();
    expect(within(latestTable).getByText("Down")).toBeVisible();
    expect(within(latestTable).getByText("Up")).toBeVisible();

    const timeline = screen.getByRole("region", { name: "Status and failover timeline" });
    const timelineList = await within(timeline).findByRole("list", {
      name: "Status and failover timeline",
    });
    expect(within(timelineList).getAllByRole("listitem").length).toBe(5);
    expect(within(timelineList).getByText("failover")).toBeVisible();

    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("shows loading skeletons while data is pending", async () => {
    server.use(
      http.get("*/api/v1/sdwan/series", async () => {
        await delay(120);
        return HttpResponse.json({ data: sdwanSeriesFixture() });
      }),
    );
    renderSdwan();
    expect(await screen.findByRole("heading", { level: 1, name: "SD-WAN & ISP SLA" })).toBeVisible();
    expect(screen.getAllByRole("status", { name: "Loading metric" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("status", { name: "Loading chart" }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("status", { name: "Loading table" }).length).toBeGreaterThanOrEqual(1);
    expect(await screen.findByRole("table", { name: "Latest SLA status" })).toBeVisible();
  });

  it("shows empty states with a range guidance action", async () => {
    const user = userEvent.setup();
    server.use(http.get("*/api/v1/sdwan/series", () => HttpResponse.json({ data: [] })));
    renderSdwan("/sdwan?range=15m&view=eng");
    expect(await screen.findByText(/No SD-WAN SLA points matched this selection/i)).toBeVisible();
    expect(screen.getAllByText(/No SD-WAN SLA samples matched this range/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/No status changes matched this selection/i)).toBeVisible();
    const chartSection = screen.getByRole("region", { name: "SD-WAN SLA chart" });
    await user.click(within(chartSection).getByRole("button", { name: "Expand to last 24 hours" }));
    expect(locationSearch().get("range")).toBe("24h");
  });

  it("maps ClickHouse errors with guidance, technical details and retry", async () => {
    const user = userEvent.setup();
    let allowSuccess = false;
    server.use(
      http.get("*/api/v1/sdwan/series", () =>
        allowSuccess
          ? HttpResponse.json({ data: sdwanSeriesFixture() })
          : apiError("clickhouse_timeout", "context deadline exceeded", 504),
      ),
    );
    renderSdwan();
    const chartSection = await screen.findByRole("region", { name: "SD-WAN SLA chart" });
    expect(await within(chartSection).findByText("The query took too long")).toBeVisible();
    expect(
      within(chartSection).getByText(
        "This query is too large. Try a shorter time range or add a filter.",
      ),
    ).toBeVisible();
    const details = chartSection.querySelector("details");
    expect(details).toBeInTheDocument();
    expect(details).not.toHaveAttribute("open");
    await user.click(within(chartSection).getByText("Technical details"));
    expect(details).toHaveAttribute("open");
    expect(within(chartSection).getByText(/clickhouse_timeout/)).toBeVisible();
    allowSuccess = true;
    await user.click(within(chartSection).getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(within(chartSection).queryByText("The query took too long")).not.toBeInTheDocument(),
    );
    expect(
      within(chartSection).getByRole("img", { name: /SD-WAN latency, jitter, and packet loss chart/i }),
    ).toBeInTheDocument();
  });

  it("maps SLA statuses and validates helpers", () => {
    expect(sdwanStatus("up")).toEqual({ status: "ok", label: "Up" });
    expect(sdwanStatus("down")).toEqual({ status: "danger", label: "Down" });
    expect(sdwanStatus("degraded")).toEqual({ status: "warning", label: "Degraded" });
    expect(sdwanStatus("")).toEqual({ status: "neutral", label: "Unknown" });
  });
});
