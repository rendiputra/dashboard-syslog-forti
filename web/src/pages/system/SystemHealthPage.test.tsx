import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { SystemHealthPage } from "./SystemHealthPage";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import { clockSkewFixture, healthFixture } from "@/test/msw/fixtures";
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

function AuthGate({ children }: { children: ReactNode }) {
  const { ready, user } = useAuth();
  if (!ready || !user) return <div>Loading session</div>;
  return <>{children}</>;
}

function renderHealth(path = "/system/health?range=6h&view=eng", token = "token-admin") {
  sessionStorage.setItem("fgt-token", token);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <ThemeProvider>
      <AuthProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={[path]}>
            <LocationEcho />
            <Routes>
              <Route
                path="/system/health"
                element={
                  <AuthGate>
                    <SystemHealthPage />
                  </AuthGate>
                }
              />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </AuthProvider>
    </ThemeProvider>,
  );
}

function locationSearch(): URLSearchParams {
  const text = screen.getByTestId("location").textContent ?? "";
  const index = text.indexOf("?");
  return new URLSearchParams(index >= 0 ? text.slice(index + 1) : "");
}

describe("SystemHealthPage", () => {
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

  it("renders CPS methodology, chart table alternative, latest health and clamped clock-skew diagnostics", async () => {
    const user = userEvent.setup();
    const { container } = renderHealth();

    expect(await screen.findByRole("heading", { level: 1, name: "Device health" })).toBeVisible();
    expect(
      screen.getByText(/CPS comes exclusively from fgt_device_health\.setup_rate_cps \(perf-stat\), never from traffic log counts/i),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "About CPS and device health metrics" }),
    ).toBeVisible();
    expect((await screen.findAllByText("62%")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("70%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("84").length).toBeGreaterThan(0);
    expect(screen.getByText("perf-stat")).toBeVisible();

    const chartSection = screen.getByRole("region", { name: "Health metrics trend" });
    expect(
      await within(chartSection).findByRole("heading", {
        level: 2,
        name: "CPU, memory, disk, sessions & CPS",
      }),
    ).toBeVisible();
    expect(
      within(chartSection).getByText(
        /CPS comes exclusively from fgt_device_health\.setup_rate_cps \(perf-stat\)/i,
      ),
    ).toBeVisible();
    await waitFor(() => expect(chartMocks.chart.setOption).toHaveBeenCalled());
    const option = chartMocks.chart.setOption.mock.calls.at(-1)?.[0] as {
      series: Array<{ name: string }>;
    };
    expect(option.series.some((series) => /CPU \(%\)/.test(series.name))).toBe(true);
    expect(option.series.some((series) => /Memory \(%\)/.test(series.name))).toBe(true);
    expect(option.series.some((series) => /Disk \(%\)/.test(series.name))).toBe(true);
    expect(option.series.some((series) => /Sessions/.test(series.name))).toBe(true);
    expect(option.series.some((series) => /setup_rate_cps/.test(series.name))).toBe(true);

    await user.click(within(chartSection).getByRole("button", { name: "View as table" }));
    const chartTable = within(chartSection).getByRole("table", {
      name: "CPU, memory, disk, sessions & CPS data table",
    });
    expect(within(chartTable).getByRole("columnheader", { name: "CPS (setup_rate_cps)" })).toBeVisible();
    expect(within(chartTable).getByRole("columnheader", { name: "Sessions" })).toBeVisible();
    expect(within(chartTable).getAllByText("FGT-01/root").length).toBeGreaterThan(0);
    await user.click(within(chartSection).getByRole("button", { name: "View as chart" }));

    const latest = screen.getByRole("region", { name: "Latest device health" });
    const latestTable = await within(latest).findByRole("table", {
      name: "Latest health per device",
    });
    expect(within(latestTable).getByText("FGT-JKT-01")).toBeVisible();
    expect(within(latestTable).getByText("FGT-SBY-01")).toBeVisible();
    expect(within(latestTable).getAllByText("Normal").length).toBeGreaterThan(0);

    const skew = screen.getByRole("region", { name: "NTP clock-skew diagnostics" });
    expect(await within(skew).findByText("Clamped to 1-hour window")).toBeVisible();
    expect(within(skew).getByText(/selected range exceeds one hour/i)).toBeVisible();
    const skewTable = await within(skew).findByRole("table", {
      name: "Clock skew diagnostics",
    });
    expect(within(skewTable).getByText("Drift > 5 s")).toBeVisible();
    expect(within(skewTable).getByText("Normal")).toBeVisible();

    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("does not clamp or show the info badge for a range within one hour", async () => {
    renderHealth(
      "/system/health?from=2026-12-18T08:00:00.000Z&to=2026-12-18T08:30:00.000Z&view=eng",
    );
    const skew = await screen.findByRole("region", { name: "NTP clock-skew diagnostics" });
    await within(skew).findByRole("table", { name: "Clock skew diagnostics" });
    expect(within(skew).queryByText("Clamped to 1-hour window")).not.toBeInTheDocument();
    expect(within(skew).queryByText(/selected range exceeds one hour/i)).not.toBeInTheDocument();
  });

  it("shows a prominent danger banner when conserve mode is active", async () => {
    server.use(
      http.get("*/api/v1/system/health", () =>
        HttpResponse.json({ data: healthFixture({ conserve_mode: 1, cpu_pct: 92 }) }),
      ),
    );
    const { container } = renderHealth();
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Conserve mode active")).toBeVisible();
    expect(within(alert).getByText(/limits new sessions to protect memory/i)).toBeVisible();
    expect(alert.querySelector("svg")).toBeInTheDocument();
    expect((await screen.findAllByText("92%")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText("Critical")).length).toBeGreaterThan(0);
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("hides clock-skew diagnostics for the executive role without querying the endpoint", async () => {
    let skewRequests = 0;
    server.use(
      http.get("*/api/v1/system/clock-skew", () => {
        skewRequests += 1;
        return HttpResponse.json({ data: clockSkewFixture() });
      }),
    );
    renderHealth("/system/health?range=6h&view=exec", "token-executive");
    expect(await screen.findByRole("heading", { level: 1, name: "Device health" })).toBeVisible();
    expect(
      await screen.findByText(/Clock-skew diagnostics are available to network engineers/i),
    ).toBeVisible();
    expect(screen.queryByRole("region", { name: "NTP clock-skew diagnostics" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("status", { name: "Loading metric" })).not.toBeInTheDocument());
    expect(skewRequests).toBe(0);
  });

  it("shows loading skeletons and empty states with range action", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("*/api/v1/system/health", async () => {
        await delay(120);
        return HttpResponse.json({ data: healthFixture() });
      }),
      http.get("*/api/v1/system/clock-skew", async () => {
        await delay(120);
        return HttpResponse.json({ data: clockSkewFixture() });
      }),
    );
    const first = renderHealth();
    expect(await screen.findByRole("heading", { level: 1, name: "Device health" })).toBeVisible();
    expect(screen.getAllByRole("status", { name: "Loading metric" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("status", { name: "Loading chart" })).toBeInTheDocument();
    expect(screen.getAllByRole("status", { name: "Loading table" }).length).toBeGreaterThanOrEqual(2);
    first.unmount();

    server.use(
      http.get("*/api/v1/system/health", () => HttpResponse.json({ data: [] })),
      http.get("*/api/v1/system/clock-skew", () => HttpResponse.json({ data: [] })),
    );
    renderHealth("/system/health?range=15m&view=eng");
    expect((await screen.findAllByText(/No device health samples matched this range/i)).length).toBeGreaterThan(0);
    const latest = screen.getByRole("region", { name: "Latest device health" });
    expect(await within(latest).findByText(/No device health samples matched this range/i)).toBeVisible();
    const skew = screen.getByRole("region", { name: "NTP clock-skew diagnostics" });
    expect(await within(skew).findByText(/No clock-skew samples matched/i)).toBeVisible();
    const chartSection = screen.getByRole("region", { name: "Health metrics trend" });
    await user.click(within(chartSection).getByRole("button", { name: "Expand to last 24 hours" }));
    expect(locationSearch().get("range")).toBe("24h");
  });

  it("maps ClickHouse errors with guidance, details and retry", async () => {
    const user = userEvent.setup();
    let allowSuccess = false;
    server.use(
      http.get("*/api/v1/system/health", () =>
        allowSuccess
          ? HttpResponse.json({ data: healthFixture() })
          : apiError("clickhouse_timeout", "context deadline exceeded", 504),
      ),
    );
    renderHealth();
    const chartSection = await screen.findByRole("region", { name: "Health metrics trend" });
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
      within(chartSection).getByRole("img", {
        name: /Device health time series for CPU, memory, disk, sessions, and CPS/i,
      }),
    ).toBeInTheDocument();
  });
});
