import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { ExecutiveOverviewPage } from "./ExecutiveOverview";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import {
  bandwidthFixture,
  destinationsFixture,
  emptyOverviewFixture,
  emptySankeyFixture,
  overviewFixture,
  sankeyFixture,
  talkersFixture,
} from "@/test/msw/fixtures";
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

function LocationEcho() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function AuthGate({ children }: { children: ReactNode }) {
  const { ready, user } = useAuth();
  if (!ready || !user) return <div>Loading session</div>;
  return <>{children}</>;
}

function renderOverview(path = "/executive?range=24h", token = "token-admin") {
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
                path="/executive"
                element={
                  <AuthGate>
                    <ExecutiveOverviewPage />
                  </AuthGate>
                }
              />
              <Route path="/traffic/endpoint-trace" element={<div>Endpoint trace destination</div>} />
              <Route path="/traffic" element={<div>Traffic destination</div>} />
              <Route path="/traffic/raw-search" element={<div>Raw search destination</div>} />
              <Route path="/system/config-audit" element={<div>Config audit destination</div>} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </AuthProvider>
    </ThemeProvider>,
  );
}

function locationSearch(): URLSearchParams {
  const text = screen.getByTestId("location").textContent ?? "";
  const queryIndex = text.indexOf("?");
  return new URLSearchParams(queryIndex >= 0 ? text.slice(queryIndex + 1) : "");
}

function mockEmptyFor15mOnly() {
  const isShortRange = (request: Request) => {
    const url = new URL(request.url);
    const from = new Date(url.searchParams.get("from") ?? 0).getTime();
    const to = new Date(url.searchParams.get("to") ?? 0).getTime();
    return Number.isFinite(from) && Number.isFinite(to) && to - from < 60 * 60 * 1000;
  };

  server.use(
    http.get("*/api/v1/executive/overview", ({ request }) =>
      HttpResponse.json({
        data: isShortRange(request) ? emptyOverviewFixture() : overviewFixture(),
      }),
    ),
    http.get("*/api/v1/traffic/bandwidth", ({ request }) =>
      HttpResponse.json({ data: isShortRange(request) ? [] : bandwidthFixture() }),
    ),
    http.get("*/api/v1/traffic/talkers", ({ request }) =>
      HttpResponse.json({ data: isShortRange(request) ? [] : talkersFixture() }),
    ),
    http.get("*/api/v1/traffic/destinations", ({ request }) =>
      HttpResponse.json({ data: isShortRange(request) ? [] : destinationsFixture() }),
    ),
    http.get("*/api/v1/traffic/sankey", ({ request }) =>
      HttpResponse.json({
        data: isShortRange(request) ? emptySankeyFixture() : sankeyFixture(),
      }),
    ),
  );
}

describe("ExecutiveOverviewPage", () => {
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
    document.documentElement.classList.remove("dark");
  });

  afterAll(() => {
    stopMockServer();
  });

  it("renders the executive view with English copy, RAG KPIs, charts and table alternatives", async () => {
    const user = userEvent.setup();
    const { container } = renderOverview("/executive?range=24h", "token-executive");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Executive overview" }),
    ).toBeVisible();
    expect(await screen.findByText("10.00 GB")).toBeVisible();

    const summary = screen.getByRole("region", { name: "Status summary" });
    expect(within(summary).getByText("Active devices")).toBeVisible();
    expect(within(summary).getByText("Reporting")).toBeVisible();
    expect(within(summary).getByText("Traffic volume")).toBeVisible();
    expect(within(summary).getByText("Syslog-based")).toBeVisible();
    expect(within(summary).getByText("Peak WAN utilization")).toBeVisible();
    expect(within(summary).getByText("86.5%")).toBeVisible();
    expect(within(summary).getByText("Near capacity")).toBeVisible();
    expect(within(summary).getByText("High & critical threats")).toBeVisible();
    expect(within(summary).getByText("Needs attention")).toBeVisible();
    expect(within(summary).getByRole("button", { name: "About overview metrics" })).toBeVisible();

    const trend = screen.getByRole("region", { name: "Traffic volume trend" });
    expect(
      within(trend).getByRole("heading", { level: 2, name: "Traffic volume (syslog-based)" }),
    ).toBeVisible();
    expect(
      within(trend).getByRole("button", { name: "About traffic volume accounting" }),
    ).toBeVisible();
    expect(within(trend).getByRole("img", { name: /traffic volume trend/i })).toBeInTheDocument();
    await user.click(within(trend).getByRole("button", { name: "View as table" }));
    const trendTable = within(trend).getByRole("table", {
      name: "Traffic volume (syslog-based) data table",
    });
    expect(within(trendTable).getByRole("columnheader", { name: "Bucket" })).toBeVisible();
    expect(within(trendTable).getByRole("columnheader", { name: "Device" })).toBeVisible();
    expect(within(trendTable).getByRole("columnheader", { name: "Sent" })).toBeVisible();
    expect(within(trendTable).getByRole("columnheader", { name: "Received" })).toBeVisible();
    expect(within(trendTable).getByRole("columnheader", { name: "Total" })).toBeVisible();
    expect(within(trendTable).getByText("400.00 MB")).toBeVisible();
    expect(within(trendTable).getAllByText("FGT-01").length).toBeGreaterThan(0);
    await user.click(within(trend).getByRole("button", { name: "View as chart" }));
    expect(within(trend).queryByRole("table")).not.toBeInTheDocument();

    const wan = screen.getByRole("region", { name: "WAN utilization" });
    const wanTable = within(wan).getByRole("table", { name: "WAN interface utilization" });
    expect(within(wanTable).getByText("Jakarta HQ — Primary ISP")).toBeVisible();
    expect(within(wanTable).getByText("Surabaya DC — Backup ISP")).toBeVisible();
    expect(within(wanTable).getByText("Surabaya DC")).toBeVisible();
    expect(within(wanTable).getByText("Near capacity")).toBeVisible();
    expect(within(wan).getByText(/not wire-rate SNMP/i)).toBeVisible();

    const posture = screen.getByRole("region", { name: "Security & operational posture" });
    expect(within(posture).queryByRole("heading", { name: "Security posture" })).not.toBeInTheDocument();
    expect(within(posture).getByRole("heading", { name: "SD-WAN status" })).toBeVisible();
    expect(within(posture).getByRole("heading", { name: "Conserve mode" })).toBeVisible();
    expect(within(posture).getByRole("heading", { name: "Admin config changes" })).toBeVisible();
    expect(within(posture).getByText("7")).toBeVisible();
    expect(within(posture).getByText(/Active healthchecks/)).toBeVisible();
    expect(within(posture).queryByText(/1 healthchecks/)).not.toBeInTheDocument();
    expect(within(posture).getByRole("button", { name: "About operational posture" })).toBeVisible();
    expect(within(summary).getByRole("link", { name: "Review security" })).toHaveAttribute(
      "href",
      "/security",
    );
    expect(within(posture).getByRole("link", { name: /review sd-wan/i })).toHaveAttribute(
      "href",
      "/sdwan",
    );
    expect(within(posture).queryByRole("button", { name: /About high and critical threats/i })).not.toBeInTheDocument();
    expect(within(posture).queryByRole("button", { name: /About SD-WAN healthchecks/i })).not.toBeInTheDocument();

    const talkers = screen.getByRole("region", { name: "Top talkers" });
    expect(within(talkers).getByText("10.20.30.40")).toBeVisible();
    expect(within(talkers).getByText(/remote access/i)).toBeVisible();
    expect(within(talkers).queryByRole("table")).not.toBeInTheDocument();

    const destinations = screen.getByRole("region", { name: "Top destinations" });
    expect(within(destinations).getByText("api.example.com")).toBeVisible();
    expect(within(destinations).getByText("203.0.113.10")).toBeVisible();

    const flows = screen.getByRole("region", { name: "Traffic flows" });
    const ranked = within(flows).getByRole("list", { name: /ranked traffic flows/i });
    expect(within(ranked).getAllByRole("listitem")).toHaveLength(6);
    await user.click(within(flows).getByRole("button", { name: "View as table" }));
    const flowsTable = within(flows).getByRole("table", { name: "Traffic flows data table" });
    expect(within(flowsTable).getByRole("columnheader", { name: "Destination" })).toBeVisible();
    expect(within(flowsTable).getByRole("columnheader", { name: "Traffic volume" })).toBeVisible();
    expect(within(flowsTable).getAllByText("900.00 MB").length).toBeGreaterThan(0);

    expect(screen.queryByRole("region", { name: "Forensic shortcuts" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Kirim|Terima|Ringkasan|Masuk/i)).not.toBeInTheDocument();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("shows skeleton loaders while all queries are pending and then renders data", async () => {
    const slow = (responseData: unknown) =>
      async () => {
        await delay(150);
        return HttpResponse.json({ data: responseData });
      };

    server.use(
      http.get("*/api/v1/executive/overview", slow(overviewFixture())),
      http.get("*/api/v1/traffic/bandwidth", slow(bandwidthFixture())),
      http.get("*/api/v1/traffic/talkers", slow(talkersFixture())),
      http.get("*/api/v1/traffic/destinations", slow(destinationsFixture())),
      http.get("*/api/v1/traffic/sankey", slow(sankeyFixture())),
    );

    renderOverview("/executive?range=6h");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Engineer overview" }),
    ).toBeVisible();
    expect(screen.getAllByRole("status", { name: "Loading metric" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("status", { name: "Loading chart" }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole("status", { name: "Loading table" }).length).toBeGreaterThanOrEqual(3);
    expect(screen.queryByText(/Loading overview…/i)).not.toBeInTheDocument();

    expect(await screen.findByText("10.00 GB")).toBeVisible();
  });

  it("shows empty states with a guidance action that expands the time range", async () => {
    const user = userEvent.setup();
    mockEmptyFor15mOnly();
    renderOverview("/executive?range=15m", "token-executive");

    expect(await screen.findByText(/no device telemetry arrived in this range/i)).toBeVisible();
    expect(
      screen.getByText(/no security, sd-wan, or device posture telemetry/i),
    ).toBeVisible();
    expect(screen.getByText(/no wan interface data matched/i)).toBeVisible();
    expect(screen.getByText(/no traffic volume points matched/i)).toBeVisible();
    expect(screen.getByText(/no source talkers matched/i)).toBeVisible();
    expect(screen.getByText(/no destination traffic matched/i)).toBeVisible();
    expect(screen.getByText(/no traffic flows matched/i)).toBeVisible();

    const trend = screen.getByRole("region", { name: "Traffic volume trend" });
    await user.click(
      within(trend).getByRole("button", { name: "Expand to last 24 hours" }),
    );
    expect(locationSearch().get("range")).toBe("24h");
    expect(await screen.findByText("10.00 GB")).toBeVisible();
    expect((await screen.findAllByText("Jakarta HQ — Primary ISP")).length).toBeGreaterThan(0);
  });

  it("maps ClickHouse timeout and limit errors with plain guidance, details disclosure and retry", async () => {
    const user = userEvent.setup();
    let bandwidthAttempts = 0;
    server.use(
      http.get("*/api/v1/traffic/bandwidth", () => {
        bandwidthAttempts += 1;
        if (bandwidthAttempts === 1) {
          return apiError("clickhouse_timeout", "context deadline exceeded", 504);
        }
        return HttpResponse.json({ data: bandwidthFixture() });
      }),
      http.get("*/api/v1/traffic/destinations", () =>
        apiError("clickhouse_limit", "read limit exceeded", 422),
      ),
    );

    renderOverview("/executive?range=6h");

    const trend = await screen.findByRole("region", { name: "Traffic volume trend" });
    expect(await within(trend).findByText("The query took too long")).toBeVisible();
    expect(
      within(trend).getByText(
        "This query is too large. Try a shorter time range or add a filter.",
      ),
    ).toBeVisible();
    const details = trend.querySelector("details");
    expect(details).toBeInTheDocument();
    expect(details).not.toHaveAttribute("open");
    await user.click(within(trend).getByText("Technical details"));
    expect(details).toHaveAttribute("open");
    expect(within(trend).getByText(/context deadline exceeded/)).toBeVisible();
    expect(within(trend).getByText(/clickhouse_timeout/)).toBeVisible();

    const destinations = screen.getByRole("region", { name: "Top destinations" });
    expect(await within(destinations).findByText("The query reached the data limit")).toBeVisible();
    expect(within(destinations).getByText(/50 million row/i)).toBeVisible();
    expect(
      within(destinations).getByText(
        "This query is too large. Try a shorter time range or add a filter.",
      ),
    ).toBeVisible();

    // Healthy panels remain visible while two panels failed.
    expect(screen.getByText("10.00 GB")).toBeVisible();
    expect(screen.getAllByText("Jakarta HQ — Primary ISP").length).toBeGreaterThan(0);

    await user.click(within(trend).getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(within(trend).getByRole("img", { name: /traffic volume trend/i })).toBeInTheDocument(),
    );
    expect(within(trend).queryByText("The query took too long")).not.toBeInTheDocument();
  });

  it("keeps healthy panels rendered when one query fails (partial failure)", async () => {
    server.use(
      http.get("*/api/v1/traffic/talkers", () =>
        apiError("clickhouse_timeout", "talkers deadline exceeded", 504),
      ),
    );

    renderOverview("/executive?range=6h");

    const talkers = await screen.findByRole("region", { name: "Top talkers" });
    expect(await within(talkers).findByText("The query took too long")).toBeVisible();
    expect(screen.getByText("10.00 GB")).toBeVisible();
    expect(screen.getAllByText("Jakarta HQ — Primary ISP").length).toBeGreaterThan(0);
    const destinations = screen.getByRole("region", { name: "Top destinations" });
    const destinationsTable = await within(destinations).findByRole("table", {
      name: "Top destinations",
    });
    expect(within(destinationsTable).getByText("api.example.com")).toBeVisible();
    expect(
      within(screen.getByRole("region", { name: "Traffic volume trend" })).getByRole("img", {
        name: /traffic volume trend/i,
      }),
    ).toBeInTheDocument();
  });

  it("keeps non-overview panels available when the overview query fails", async () => {
    server.use(
      http.get("*/api/v1/executive/overview", () =>
        apiError("internal", "overview backend unavailable", 500),
      ),
    );

    renderOverview("/executive?range=6h");

    const summary = await screen.findByRole("region", { name: "Status summary" });
    expect(await within(summary).findByRole("alert")).toBeVisible();
    expect(
      within(screen.getByRole("region", { name: "WAN utilization" })).getByRole("alert"),
    ).toBeVisible();
    expect(
      within(screen.getByRole("region", { name: "Security & operational posture" })).getByRole(
        "alert",
      ),
    ).toBeVisible();

    const talkers = screen.getByRole("region", { name: "Top talkers" });
    const talkersTable = await within(talkers).findByRole("table", { name: "Top talkers" });
    expect(within(talkersTable).getByText("10.20.30.40")).toBeVisible();
    expect(
      within(screen.getByRole("region", { name: "Traffic volume trend" })).getByRole("img", {
        name: /traffic volume trend/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Traffic flows" })).getByRole("list", {
        name: /ranked traffic flows/i,
      }),
    ).toBeInTheDocument();
  });

  it("pluralizes SD-WAN status healthchecks and renders single-line KPI values", async () => {
    const fixture = overviewFixture();
    server.use(
      http.get("*/api/v1/executive/overview", () =>
        HttpResponse.json({
          data: {
            ...fixture,
            sdwan: { healthchecks: [fixture.sdwan.healthchecks[0]!] },
          },
        }),
      ),
    );
    renderOverview("/executive?range=6h");
    const posture = await screen.findByRole("region", { name: "Security & operational posture" });
    await within(posture).findByRole("heading", { name: "SD-WAN status" });
    expect(within(posture).getByText(/^Active healthcheck\./)).toBeVisible();
    expect(within(posture).queryByText(/Active healthchecks/)).not.toBeInTheDocument();
    expect(within(posture).queryByText(/1 healthchecks/)).not.toBeInTheDocument();
  });

  it("hides duplicate WAN interface subtitles and formats tiny non-zero Mbps rates", async () => {
    const fixture = overviewFixture();
    server.use(
      http.get("*/api/v1/executive/overview", () =>
        HttpResponse.json({
          data: {
            ...fixture,
            wan_interfaces: [
              {
                ...fixture.wan_interfaces[0]!,
                devid: "FGT-01",
                interface_name: "wan1",
                display_label: "wan1",
                tx_mbps: 0.004,
                rx_mbps: 0.0009,
              },
            ],
          },
        }),
      ),
    );
    renderOverview("/executive?range=6h");
    const wan = await screen.findByRole("region", { name: "WAN utilization" });
    const table = await within(wan).findByRole("table", { name: "WAN interface utilization" });
    expect(within(table).getAllByText("wan1")).toHaveLength(1);
    expect(within(table).getAllByText("< 0.01")).toHaveLength(2);
    expect(within(table).queryByText("0")).not.toBeInTheDocument();
  });

  it("renders separate per-FortiGate series at the same bucket and keeps per-device table rows", async () => {
    const MIB = 1024 ** 2;
    server.use(
      http.get("*/api/v1/traffic/bandwidth", () =>
        HttpResponse.json({
          data: [
            {
              bucket: "2026-12-18T00:00:00.000Z",
              devid: "FGT-01",
              vd: "root",
              vwlname: "INET-HQ",
              sent_bytes: 100 * MIB,
              rcvd_bytes: 200 * MIB,
              closed_cnt: 10,
              log_cnt: 20,
            },
            {
              bucket: "2026-12-18T00:00:00.000Z",
              devid: "FGT-02",
              vd: "root",
              vwlname: "INET-DC",
              sent_bytes: 300 * MIB,
              rcvd_bytes: 500 * MIB,
              closed_cnt: 30,
              log_cnt: 40,
            },
          ],
        }),
      ),
    );
    const user = userEvent.setup();
    renderOverview("/executive?range=6h");
    const trend = await screen.findByRole("region", { name: "Traffic volume trend" });
    await within(trend).findByRole("img", { name: /traffic volume trend/i });

    let trendOption: Record<string, unknown> | undefined;
    await waitFor(() => {
      trendOption = chartMocks.chart.setOption.mock.calls
        .map((call) => call[0] as Record<string, unknown>)
        .find((option) => {
          const series = option.series as Array<{ name?: string }> | undefined;
          return Boolean(series?.some((item) => item.name === "Sent (FGT-01)"));
        });
      expect(trendOption).toBeDefined();
    });

    const series = trendOption?.series as Array<{
      name: string;
      data: Array<[number, number]>;
    }>;
    expect(series.map((item) => item.name)).toEqual([
      "Sent (FGT-01)",
      "Sent (FGT-02)",
      "Received (FGT-01)",
      "Received (FGT-02)",
      "Total (FGT-01)",
      "Total (FGT-02)",
    ]);
    for (const item of series) {
      expect(item.data).toHaveLength(1);
    }
    expect(series[0]?.data[0]?.[1]).toBe(100 * MIB);
    expect(series[1]?.data[0]?.[1]).toBe(300 * MIB);
    expect(series[2]?.data[0]?.[1]).toBe(200 * MIB);
    expect(series[3]?.data[0]?.[1]).toBe(500 * MIB);
    expect(series[4]?.data[0]?.[1]).toBe(300 * MIB);
    expect(series[5]?.data[0]?.[1]).toBe(800 * MIB);

    const legend = trendOption?.legend as { type: string; data: string[]; top: number };
    expect(legend.type).toBe("scroll");
    expect(legend.top).toBe(0);
    expect(legend.data).toEqual(series.map((item) => item.name));
    const grid = trendOption?.grid as { top: number };
    expect(grid.top).toBeGreaterThanOrEqual(48);

    const tooltip = trendOption?.tooltip as { formatter: (params: unknown) => string };
    const html = tooltip.formatter([
      {
        axisValue: new Date("2026-12-18T00:00:00.000Z").getTime(),
        marker: "",
        seriesName: "Sent (FGT-01)",
        value: [new Date("2026-12-18T00:00:00.000Z").getTime(), 100 * MIB],
      },
      {
        marker: "",
        seriesName: "Sent (FGT-02)",
        value: [new Date("2026-12-18T00:00:00.000Z").getTime(), 300 * MIB],
      },
    ]);
    expect(html).toContain("Sent (FGT-01): 100.00 MB");
    expect(html).toContain("Sent (FGT-02): 300.00 MB");

    await user.click(within(trend).getByRole("button", { name: "View as table" }));
    const table = within(trend).getByRole("table", {
      name: "Traffic volume (syslog-based) data table",
    });
    expect(within(table).getByRole("columnheader", { name: "Bucket" })).toBeVisible();
    expect(within(table).getByRole("columnheader", { name: "Device" })).toBeVisible();
    expect(within(table).getAllByText("FGT-01").length).toBeGreaterThan(0);
    expect(within(table).getAllByText("FGT-02").length).toBeGreaterThan(0);
    expect(within(table).getByText("800.00 MB")).toBeVisible();
    expect(within(table).getAllByText("300.00 MB")).toHaveLength(2);
    expect(within(table).queryByText("400.00 MB")).not.toBeInTheDocument();
    expect(within(table).queryByText("700.00 MB")).not.toBeInTheDocument();
  });

  it("derives persona from role: admin stays engineer even with ?view=exec and header has no duplicate refresh controls", async () => {
    renderOverview("/executive?view=exec&range=6h");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Engineer overview" }),
    ).toBeVisible();
    expect(await screen.findByText("10.00 GB")).toBeVisible();
    expect(screen.queryByText("Engineer view")).not.toBeInTheDocument();
    expect(screen.queryByText("Executive view")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Refresh$/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Last updated:/)).not.toBeInTheDocument();
  });

  it("shows empty DataTable states with guidance actions in engineer view", async () => {
    mockEmptyFor15mOnly();
    renderOverview("/executive?range=15m");

    expect(await screen.findByText(/no wan interface data matched/i)).toBeVisible();
    expect(screen.getByText(/no source talkers matched/i)).toBeVisible();
    expect(screen.getByText(/no destination traffic matched/i)).toBeVisible();
    expect(
      screen.getAllByRole("button", { name: "Expand to last 24 hours" }).length,
    ).toBeGreaterThanOrEqual(3);
  });

  it("renders engineer dense tables, scan indicators, copy actions, click-to-filter and forensic links", async () => {
    const user = userEvent.setup();
    const { container } = renderOverview("/executive?range=6h");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Engineer overview" }),
    ).toBeVisible();
    expect(await screen.findByText("10.00 GB")).toBeVisible();

    const talkers = screen.getByRole("region", { name: "Top talkers" });
    const talkersTable = within(talkers).getByRole("table", { name: "Top talkers" });
    expect(within(talkersTable).getByText("Scan suspected")).toBeVisible();
    expect(within(talkersTable).getByText("310")).toBeVisible();
    expect(within(talkersTable).getByText("540")).toBeVisible();
    expect(
      within(talkersTable).getAllByRole("button", { name: "Copy source IP" }).length,
    ).toBeGreaterThan(0);
    expect(
      within(talkersTable).getAllByRole("button", { name: "Copy device" }).length,
    ).toBeGreaterThan(0);
    expect(
      within(talkersTable).getAllByRole("button", { name: "Copy VDOM" }).length,
    ).toBeGreaterThan(0);

    const sourceHeader = within(talkersTable).getByRole("columnheader", { name: /source ip/i });
    expect(sourceHeader).toHaveAttribute("aria-sort", "none");
    await user.click(within(sourceHeader).getByRole("button", { name: /source ip/i }));
    expect(sourceHeader).toHaveAttribute("aria-sort", "ascending");

    const destinations = screen.getByRole("region", { name: "Top destinations" });
    const destinationsTable = within(destinations).getByRole("table", {
      name: "Top destinations",
    });
    expect(within(destinationsTable).getByText("api.example.com")).toBeVisible();
    expect(within(destinationsTable).getByText("Ashburn")).toBeVisible();

    const flows = screen.getByRole("region", { name: "Traffic flows" });
    const ranked = within(flows).getByRole("list", { name: /ranked traffic flows/i });
    expect(within(ranked).getAllByRole("listitem")).toHaveLength(9);

    const shortcuts = screen.getByRole("region", { name: "Forensic shortcuts" });
    expect(
      within(shortcuts).getByRole("link", { name: "Open traffic analytics" }).getAttribute("href"),
    ).toContain("/traffic?");
    expect(
      within(shortcuts).getByRole("link", { name: "Trace endpoints" }).getAttribute("href"),
    ).toContain("/traffic/endpoint-trace?");
    expect(
      within(shortcuts).getByRole("link", { name: "Search raw logs" }).getAttribute("href"),
    ).toContain("/traffic/raw-search?");
    expect(
      within(shortcuts).getByRole("link", { name: "Review config changes" }).getAttribute("href"),
    ).toContain("/system/config-audit?");
    expect(
      within(shortcuts).getByRole("link", { name: "Open traffic analytics" }).getAttribute("href"),
    ).toContain("range=6h");

    await expectNoSeriousOrCriticalAxeViolations(container);

    await user.click(
      within(talkersTable).getAllByRole("button", { name: "Filter by device FGT-01" })[0]!,
    );
    await waitFor(() => expect(locationSearch().get("devid")).toBe("FGT-01"));
    expect(locationSearch().get("range")).toBe("6h");
    expect(screen.getByRole("heading", { level: 1, name: "Engineer overview" })).toBeVisible();

    const refreshedTalkers = screen.getByRole("region", { name: "Top talkers" });
    const refreshedTable = within(refreshedTalkers).getByRole("table", { name: "Top talkers" });
    const traceLink = await within(refreshedTable).findByRole("link", {
      name: /trace source ip 10\.20\.30\.40/i,
    });
    await user.click(traceLink);
    expect(await screen.findByText("Endpoint trace destination")).toBeVisible();
    const location = screen.getByTestId("location").textContent ?? "";
    expect(location).toContain("/traffic/endpoint-trace?");
    expect(locationSearch().get("ip")).toBe("10.20.30.40");
    expect(locationSearch().get("range")).toBe("6h");
    expect(locationSearch().get("devid")).toBe("FGT-01");
  });

  it("keeps executive role in the executive layout even when ?view=eng is requested", async () => {
    renderOverview("/executive?range=6h", "token-executive");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Executive overview" }),
    ).toBeVisible();
    expect(await screen.findByText("10.00 GB")).toBeVisible();
    expect(
      screen.queryByRole("heading", { level: 1, name: "Engineer overview" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Forensic shortcuts" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /search raw logs/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /scan status/i })).not.toBeInTheDocument();
  });
});
