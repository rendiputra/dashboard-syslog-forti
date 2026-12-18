import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { TrafficPage } from "./TrafficPage";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import {
  bandwidthFixture,
  destinationsFixture,
  policiesFixture,
  sankeyFixture,
  servicesFixture,
  talkersFixture,
} from "@/test/msw/fixtures";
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

function renderTraffic(path = "/traffic?range=6h", token = "token-admin") {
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
                path="/traffic"
                element={
                  <AuthGate>
                    <TrafficPage />
                  </AuthGate>
                }
              />
              <Route path="/traffic/endpoint-trace" element={<div>Endpoint trace destination</div>} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </AuthProvider>
    </ThemeProvider>,
  );
}

function locationText(): string {
  return screen.getByTestId("location").textContent ?? "";
}

function locationSearch(): URLSearchParams {
  const text = locationText();
  const queryIndex = text.indexOf("?");
  return new URLSearchParams(queryIndex >= 0 ? text.slice(queryIndex + 1) : "");
}

function isShortRange(request: Request): boolean {
  const url = new URL(request.url);
  const from = new Date(url.searchParams.get("from") ?? 0).getTime();
  const to = new Date(url.searchParams.get("to") ?? 0).getTime();
  return Number.isFinite(from) && Number.isFinite(to) && to - from < 60 * 60 * 1000;
}

describe("TrafficPage", () => {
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

  it("renders the engineer view with English syslog-accounting copy, charts and View as table", async () => {
    const user = userEvent.setup();
    const { container } = renderTraffic("/traffic?range=6h");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Traffic & endpoint tracing" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: /syslog volume accounting/i }),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "About traffic volume and session metrics" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Kirim|Terima|Kelompokan|Tampilkan|Muat ulang|Terakhir diperbarui/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Last updated/i)).not.toBeInTheDocument();

    const bandwidth = await screen.findByRole("region", { name: "Traffic volume trend" });
    expect(
      await within(bandwidth).findByRole("heading", {
        level: 2,
        name: "Traffic volume (syslog-based)",
      }),
    ).toBeVisible();
    expect(
      within(bandwidth).getByRole("button", { name: "About traffic volume accounting" }),
    ).toBeVisible();
    expect(within(bandwidth).getByText(/not wire-rate SNMP/i)).toBeVisible();
    const totalToggle = within(bandwidth).getByRole("button", { name: "Total" });
    const sdwanToggle = within(bandwidth).getByRole("button", { name: "SD-WAN rule (vwlname)" });
    expect(totalToggle).toHaveAttribute("aria-pressed", "true");
    expect(sdwanToggle).toHaveAttribute("aria-pressed", "false");
    await user.click(within(bandwidth).getByRole("button", { name: "View as table" }));
    const bandwidthTable = within(bandwidth).getByRole("table", {
      name: "Traffic volume (syslog-based) data table",
    });
    expect(within(bandwidthTable).getByRole("columnheader", { name: "Bucket" })).toBeVisible();
    expect(within(bandwidthTable).getByRole("columnheader", { name: "Device" })).toBeVisible();
    expect(within(bandwidthTable).getByRole("columnheader", { name: "Sent" })).toBeVisible();
    expect(within(bandwidthTable).getByRole("columnheader", { name: "Received" })).toBeVisible();
    expect(within(bandwidthTable).getByRole("columnheader", { name: "Total" })).toBeVisible();
    expect(within(bandwidthTable).getAllByText("FGT-01").length).toBeGreaterThan(0);
    expect(within(bandwidthTable).getAllByText("FGT-02").length).toBeGreaterThan(0);
    expect(within(bandwidthTable).getByText("400.00 MB")).toBeVisible();
    await user.click(within(bandwidth).getByRole("button", { name: "View as chart" }));
    expect(within(bandwidth).queryByRole("table")).not.toBeInTheDocument();

    const services = await screen.findByRole("region", { name: "Top services" });
    expect(
      await within(services).findByRole("heading", {
        level: 2,
        name: "Top services & applications",
      }),
    ).toBeVisible();
    await user.click(within(services).getByRole("button", { name: "View as table" }));
    const servicesTable = within(services).getByRole("table", {
      name: "Top services & applications data table",
    });
    expect(within(servicesTable).getByRole("columnheader", { name: "Risk" })).toBeVisible();
    expect(within(servicesTable).getByText("High risk")).toBeVisible();
    expect(within(servicesTable).getByText("Low risk")).toBeVisible();
    expect(within(servicesTable).getByText("SSH")).toBeVisible();
    expect(within(servicesTable).getByText("22/6")).toBeVisible();

    const flows = await screen.findByRole("region", { name: "Traffic flows" });
    expect(
      await within(flows).findByRole("heading", {
        level: 2,
        name: "Traffic flows (Sankey)",
      }),
    ).toBeVisible();
    await user.click(within(flows).getByRole("button", { name: "View as table" }));
    const flowsTable = within(flows).getByRole("table", {
      name: "Traffic flows (Sankey) data table",
    });
    expect(within(flowsTable).getByRole("columnheader", { name: "Source" })).toBeVisible();
    expect(within(flowsTable).getAllByText("900.00 MB").length).toBeGreaterThan(0);

    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("shows scan badges, dense identifiers and click-to-filter/pivot actions in engineer view", async () => {
    const user = userEvent.setup();
    renderTraffic("/traffic?range=6h");

    const talkers = await screen.findByRole("region", { name: "Top talkers" });
    const talkersTable = await within(talkers).findByRole("table", { name: "Top talkers" });
    expect(
      within(talkers).getByRole("heading", { level: 2, name: "Top talkers & scan detection" }),
    ).toBeVisible();
    expect(within(talkersTable).getByText("Scan suspected")).toBeVisible();
    expect(within(talkersTable).getAllByText("Normal").length).toBeGreaterThan(0);
    expect(within(talkersTable).getByText("310")).toBeVisible();
    expect(within(talkersTable).getByText("540")).toBeVisible();
    expect(
      within(talkersTable).getAllByRole("button", { name: "Copy source IP" }).length,
    ).toBeGreaterThan(0);
    expect(
      within(talkersTable).getAllByRole("button", { name: "Copy device" }).length,
    ).toBeGreaterThan(0);

    const pivot = within(talkersTable).getByRole("link", {
      name: /trace source ip 10\.20\.30\.40/i,
    });
    expect(pivot.getAttribute("href")).toContain("/traffic/endpoint-trace?");
    expect(pivot.getAttribute("href")).toContain("ip=10.20.30.40");
    expect(pivot.getAttribute("href")).toContain("range=6h");
    expect(pivot.getAttribute("href")).not.toContain("view=");

    await user.click(
      within(talkersTable).getAllByRole("button", { name: "Filter by device FGT-01" })[0]!,
    );
    await waitFor(() => expect(locationSearch().get("devid")).toBe("FGT-01"));
    expect(locationSearch().get("range")).toBe("6h");
    expect(locationSearch().has("view")).toBe(false);

    const refreshedTalkers = screen.getByRole("region", { name: "Top talkers" });
    const refreshedTable = await within(refreshedTalkers).findByRole("table", {
      name: "Top talkers",
    });
    const refreshedPivot = await within(refreshedTable).findByRole("link", {
      name: /trace source ip 10\.20\.30\.40/i,
    });
    expect(refreshedPivot.getAttribute("href")).toContain("devid=FGT-01");
    await user.click(refreshedPivot);
    expect(await screen.findByText("Endpoint trace destination")).toBeVisible();
    expect(locationText()).toContain("/traffic/endpoint-trace?");
    expect(locationSearch().get("ip")).toBe("10.20.30.40");
    expect(locationSearch().get("range")).toBe("6h");
    expect(locationSearch().get("devid")).toBe("FGT-01");
  });

  it("sends group_by=vwlname and disambiguates rules by device in the table", async () => {
    const user = userEvent.setup();
    const MIB = 1024 ** 2;
    let capturedGroupBy: string | null = null;
    server.use(
      http.get("*/api/v1/traffic/bandwidth", ({ request }) => {
        capturedGroupBy = new URL(request.url).searchParams.get("group_by");
        return HttpResponse.json({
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
              vwlname: "INET-HQ",
              sent_bytes: 300 * MIB,
              rcvd_bytes: 500 * MIB,
              closed_cnt: 30,
              log_cnt: 40,
            },
            {
              bucket: "2026-12-18T00:00:00.000Z",
              devid: "FGT-03",
              vd: "root",
              vwlname: "INET-DC",
              sent_bytes: 80 * MIB,
              rcvd_bytes: 20 * MIB,
              closed_cnt: 5,
              log_cnt: 10,
            },
          ],
        });
      }),
    );
    renderTraffic("/traffic?range=6h");
    const bandwidth = await screen.findByRole("region", { name: "Traffic volume trend" });
    await user.click(
      await within(bandwidth).findByRole("button", { name: "SD-WAN rule (vwlname)" }),
    );
    await waitFor(() => expect(capturedGroupBy).toBe("vwlname"));
    expect(within(bandwidth).getByRole("button", { name: "SD-WAN rule (vwlname)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(bandwidth).getByRole("button", { name: "Total" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(within(bandwidth).getByText(/grouped by SD-WAN rule/i)).toBeVisible();

    await user.click(within(bandwidth).getByRole("button", { name: "View as table" }));
    const table = within(bandwidth).getByRole("table", {
      name: "Traffic volume (syslog-based) data table",
    });
    expect(within(table).getByRole("columnheader", { name: "Device" })).toBeVisible();
    expect(within(table).getByRole("columnheader", { name: "SD-WAN rule" })).toBeVisible();
    expect(within(table).getByText("INET-HQ (FGT-01)")).toBeVisible();
    expect(within(table).getByText("INET-HQ (FGT-02)")).toBeVisible();
    expect(within(table).getByText("INET-DC")).toBeVisible();
  });

  it("renders separate per-FortiGate bandwidth series and per-device table rows", async () => {
    const user = userEvent.setup();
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
    renderTraffic("/traffic?range=6h");
    const bandwidth = await screen.findByRole("region", { name: "Traffic volume trend" });
    await within(bandwidth).findByRole("img", { name: /traffic volume trend/i });

    let option: Record<string, unknown> | undefined;
    await waitFor(() => {
      option = chartMocks.chart.setOption.mock.calls
        .map((call) => call[0] as Record<string, unknown>)
        .find((candidate) => {
          const series = candidate.series as Array<{ name?: string }> | undefined;
          return Boolean(series?.some((item) => item.name === "Sent (FGT-01)"));
        });
      expect(option).toBeDefined();
    });

    const series = option?.series as Array<{ name: string; data: Array<[number, number]> }>;
    expect(series.map((item) => item.name)).toEqual([
      "Sent (FGT-01)",
      "Sent (FGT-02)",
      "Received (FGT-01)",
      "Received (FGT-02)",
      "Total (FGT-01)",
      "Total (FGT-02)",
    ]);
    expect(series[0]?.data[0]?.[1]).toBe(100 * MIB);
    expect(series[1]?.data[0]?.[1]).toBe(300 * MIB);
    expect(series[2]?.data[0]?.[1]).toBe(200 * MIB);
    expect(series[3]?.data[0]?.[1]).toBe(500 * MIB);
    expect(series[4]?.data[0]?.[1]).toBe(300 * MIB);
    expect(series[5]?.data[0]?.[1]).toBe(800 * MIB);

    const legend = option?.legend as { type: string; data: string[] };
    expect(legend.type).toBe("scroll");
    expect(legend.data).toEqual(series.map((item) => item.name));
    const grid = option?.grid as { top: number };
    expect(grid.top).toBeGreaterThanOrEqual(48);
    const tooltip = option?.tooltip as { formatter: (params: unknown) => string };
    const html = tooltip.formatter([
      {
        axisValue: new Date("2026-12-18T00:00:00.000Z").getTime(),
        marker: "",
        seriesName: "Sent (FGT-01)",
        value: [new Date("2026-12-18T00:00:00.000Z").getTime(), 100 * MIB],
      },
    ]);
    expect(html).toContain("Sent (FGT-01): 100.00 MB");

    await user.click(within(bandwidth).getByRole("button", { name: "View as table" }));
    const table = within(bandwidth).getByRole("table", {
      name: "Traffic volume (syslog-based) data table",
    });
    expect(within(table).getByRole("columnheader", { name: "Device" })).toBeVisible();
    expect(within(table).getAllByText("FGT-01").length).toBeGreaterThan(0);
    expect(within(table).getAllByText("FGT-02").length).toBeGreaterThan(0);
    expect(within(table).getByText("800.00 MB")).toBeVisible();
    expect(within(table).getAllByText("300.00 MB")).toHaveLength(2);
    expect(within(table).queryByText("400.00 MB")).not.toBeInTheDocument();
    expect(within(table).queryByText("700.00 MB")).not.toBeInTheDocument();
  });

  it("renders unique Services chart labels and formatted byte tooltips for rows sharing HTTPS:443", async () => {
    server.use(
      http.get("*/api/v1/traffic/services", () =>
        HttpResponse.json({
          data: [
            {
              devid: "FGT-01",
              vd: "root",
              service: "HTTPS",
              app: "Web browsing",
              appcat: "Web",
              apprisk: "low",
              dstport: 443,
              proto: 6,
              action: "accept",
              sent_bytes: 100 * 1024 ** 2,
              rcvd_bytes: 300 * 1024 ** 2,
              closed_cnt: 10,
            },
            {
              devid: "FGT-02",
              vd: "root",
              service: "HTTPS",
              app: "Web browsing",
              appcat: "Web",
              apprisk: "low",
              dstport: 443,
              proto: 6,
              action: "accept",
              sent_bytes: 50 * 1024 ** 2,
              rcvd_bytes: 50 * 1024 ** 2,
              closed_cnt: 5,
            },
            {
              devid: "FGT-01",
              vd: "root",
              service: "HTTPS",
              app: "",
              appcat: "Uncategorized",
              apprisk: "high",
              dstport: 443,
              proto: 6,
              action: "accept",
              sent_bytes: 10 * 1024 ** 2,
              rcvd_bytes: 10 * 1024 ** 2,
              closed_cnt: 1,
            },
            {
              devid: "FGT-01",
              vd: "root",
              service: "HTTPS",
              app: "SSL",
              appcat: "Web",
              apprisk: "low",
              dstport: 443,
              proto: 17,
              action: "accept",
              sent_bytes: 1 * 1024 ** 2,
              rcvd_bytes: 1 * 1024 ** 2,
              closed_cnt: 1,
            },
          ],
        }),
      ),
    );
    renderTraffic("/traffic?range=6h");
    await screen.findByRole("region", { name: "Top services" });

    let servicesOption: Record<string, unknown> | undefined;
    await waitFor(() => {
      servicesOption = chartMocks.chart.setOption.mock.calls
        .map((call) => call[0] as Record<string, unknown>)
        .find((option) => {
          const yAxis = option.yAxis as { type?: string } | undefined;
          return yAxis?.type === "category";
        });
      expect(servicesOption).toBeDefined();
    });

    const yAxis = servicesOption?.yAxis as { data: string[] };
    expect(yAxis.data).toHaveLength(3);
    expect(new Set(yAxis.data).size).toBe(yAxis.data.length);
    expect(yAxis.data).toContain("HTTPS:443 · Web browsing");
    expect(yAxis.data).toContain("HTTPS:443 · Unknown");
    expect(yAxis.data).toContain("HTTPS:443 · SSL");

    const tooltip = servicesOption?.tooltip as {
      formatter: (params: unknown) => string;
    };
    const html = tooltip.formatter([
      {
        axisValue: "HTTPS:443 · Web browsing",
        seriesName: "Volume",
        marker: "",
        value: 500 * 1024 ** 2,
      },
    ]);
    expect(html).toContain("HTTPS:443 · Web browsing");
    expect(html).toContain("500.00 MB");
  });

  it("renders destinations with ISO country badges and policies with status/zero-hit filtering", async () => {
    const user = userEvent.setup();
    renderTraffic("/traffic?range=6h");

    const destinations = await screen.findByRole("region", { name: "Top destinations" });
    const destinationsTable = await within(destinations).findByRole("table", {
      name: "Top destinations",
    });
    expect(within(destinationsTable).getByText("api.example.com")).toBeVisible();
    expect(within(destinationsTable).getByText("US")).toBeVisible();
    expect(within(destinationsTable).getByText("Reserved / Unknown")).toBeVisible();
    expect(
      within(destinationsTable).getAllByRole("button", { name: "Copy destination IP" }).length,
    ).toBeGreaterThan(0);

    const policies = screen.getByRole("region", { name: "Policy effectiveness" });
    const policyTable = await within(policies).findByRole("table", {
      name: "Policy effectiveness",
    });
    expect(within(policyTable).getByText("Allow web outbound")).toBeVisible();
    expect(within(policyTable).getByText("Active")).toBeVisible();
    expect(within(policyTable).getByText("Zero-hit")).toBeVisible();
    expect(within(policyTable).getByText("Disabled")).toBeVisible();
    expect(
      within(policyTable).getAllByRole("button", { name: "Copy policy ID" }).length,
    ).toBeGreaterThan(0);

    const toggle = within(policies).getByRole("checkbox", { name: "Zero-hit policies only" });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(toggle).toBeChecked();
    expect(within(policyTable).queryByText("Allow web outbound")).not.toBeInTheDocument();
    expect(within(policyTable).getByText("Unused guest rule")).toBeVisible();
    expect(within(policyTable).getByText("Disabled legacy rule")).toBeVisible();
  });

  it("renders country/city without duplicate Reserved / Unknown and shows one em dash for empty direction", async () => {
    const baseDestination = destinationsFixture()[0]!;
    const reservedDestination = destinationsFixture()[2]!;
    server.use(
      http.get("*/api/v1/traffic/destinations", () =>
        HttpResponse.json({
          data: [
            {
              ...baseDestination,
              dstip: "203.0.113.11",
              dhost: "known.example.com",
              dstcountry: "United States",
              iso2: null,
              city: null,
            },
            {
              ...reservedDestination,
              dstip: "192.0.2.99",
              dstcountry: "Reserved",
              iso2: null,
              city: null,
            },
          ],
        }),
      ),
      http.get("*/api/v1/traffic/policies", () =>
        HttpResponse.json({
          data: [
            {
              ...policiesFixture()[0]!,
              policyid: 201,
              policyname: "Empty interface rule",
              srcintf: "",
              dstintf: "",
            },
          ],
        }),
      ),
    );
    renderTraffic("/traffic?range=6h");

    const destinations = await screen.findByRole("region", { name: "Top destinations" });
    const destinationsTable = await within(destinations).findByRole("table", {
      name: "Top destinations",
    });
    await within(destinationsTable).findByText("known.example.com");
    const knownRow = within(destinationsTable)
      .getByText("known.example.com")
      .closest("tr") as HTMLElement;
    expect(within(knownRow).getByText("United States")).toBeVisible();
    expect(within(knownRow).queryByText("Reserved / Unknown")).not.toBeInTheDocument();

    const reservedRow = within(destinationsTable)
      .getByText("192.0.2.99")
      .closest("tr") as HTMLElement;
    expect(within(reservedRow).getAllByText("Reserved / Unknown")).toHaveLength(1);

    const policies = await screen.findByRole("region", { name: "Policy effectiveness" });
    const policyTable = await within(policies).findByRole("table", {
      name: "Policy effectiveness",
    });
    const policyRow = within(policyTable)
      .getByText("Empty interface rule")
      .closest("tr") as HTMLElement;
    const directionCell = within(policyRow).getAllByRole("cell")[1] as HTMLElement;
    expect(directionCell).toHaveTextContent("—");
    expect(directionCell).not.toHaveTextContent("→");
  });

  it("shows an empty zero-hit filter state with a reset action", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("*/api/v1/traffic/policies", () =>
        HttpResponse.json({ data: [policiesFixture()[0]] }),
      ),
    );
    renderTraffic("/traffic?range=6h");
    const policies = await screen.findByRole("region", { name: "Policy effectiveness" });
    await within(policies).findByRole("table", { name: "Policy effectiveness" });
    await user.click(within(policies).getByRole("checkbox", { name: "Zero-hit policies only" }));

    expect(await within(policies).findByText(/no zero-hit policies matched/i)).toBeVisible();
    expect(within(policies).getByRole("button", { name: "Show all policies" })).toBeVisible();
    await user.click(within(policies).getByRole("button", { name: "Show all policies" }));
    expect(
      await within(policies).findByRole("table", { name: "Policy effectiveness" }),
    ).toBeVisible();
    expect(within(policies).getByRole("checkbox", { name: "Zero-hit policies only" })).not.toBeChecked();
  });

  it("hides engineer-only copy actions, pivots and device filters for executive role", async () => {
    renderTraffic("/traffic?range=6h", "token-executive");
    const talkers = await screen.findByRole("region", { name: "Top talkers" });
    const talkersTable = await within(talkers).findByRole("table", { name: "Top talkers" });
    expect(within(talkersTable).queryByRole("link", { name: /trace source ip/i })).not.toBeInTheDocument();
    expect(within(talkersTable).queryByRole("button", { name: /filter by device/i })).not.toBeInTheDocument();
    expect(within(talkersTable).queryByRole("button", { name: /copy source ip/i })).not.toBeInTheDocument();
    expect(within(talkersTable).getByText(/Remote access/)).toBeVisible();
  });

  it("keeps admin in engineer layout even with ?view=exec and executive ignores ?view=eng", async () => {
    const adminRender = renderTraffic("/traffic?view=exec&range=6h", "token-admin");
    const adminTalkers = await screen.findByRole("region", { name: "Top talkers" });
    await within(adminTalkers).findByRole("table", { name: "Top talkers" });
    expect(
      within(adminTalkers).getAllByRole("link", { name: /trace source ip 10\.20\.30\.40/i }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("Executive view")).not.toBeInTheDocument();
    adminRender.unmount();

    renderTraffic("/traffic?view=eng&range=6h", "token-executive");
    const talkers = await screen.findByRole("region", { name: "Top talkers" });
    await within(talkers).findByRole("table", { name: "Top talkers" });
    expect(within(talkers).queryByRole("link", { name: /trace source ip/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Executive view")).not.toBeInTheDocument();
  });

  it("shows loading skeletons while queries are pending", async () => {
    const slow = (data: unknown) => async () => {
      await delay(150);
      return HttpResponse.json({ data });
    };
    server.use(
      http.get("*/api/v1/traffic/bandwidth", slow(bandwidthFixture())),
      http.get("*/api/v1/traffic/talkers", slow(talkersFixture())),
      http.get("*/api/v1/traffic/destinations", slow(destinationsFixture())),
      http.get("*/api/v1/traffic/services", slow(servicesFixture())),
      http.get("*/api/v1/traffic/sankey", slow(sankeyFixture())),
      http.get("*/api/v1/traffic/policies", slow(policiesFixture())),
    );
    renderTraffic("/traffic?range=6h");
    expect(await screen.findByRole("heading", { level: 1, name: "Traffic & endpoint tracing" })).toBeVisible();
    expect(screen.getAllByRole("status", { name: "Loading chart" }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole("status", { name: "Loading table" }).length).toBeGreaterThanOrEqual(3);
    const policyTable = await screen.findByRole("table", { name: "Policy effectiveness" });
    expect(within(policyTable).getByText("Allow web outbound")).toBeVisible();
  });

  it("shows empty states with a guidance action that expands the range", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("*/api/v1/traffic/bandwidth", ({ request }) =>
        HttpResponse.json({ data: isShortRange(request) ? [] : bandwidthFixture() }),
      ),
      http.get("*/api/v1/traffic/talkers", ({ request }) =>
        HttpResponse.json({ data: isShortRange(request) ? [] : talkersFixture() }),
      ),
      http.get("*/api/v1/traffic/destinations", ({ request }) =>
        HttpResponse.json({ data: isShortRange(request) ? [] : destinationsFixture() }),
      ),
      http.get("*/api/v1/traffic/services", ({ request }) =>
        HttpResponse.json({ data: isShortRange(request) ? [] : servicesFixture() }),
      ),
      http.get("*/api/v1/traffic/sankey", ({ request }) =>
        HttpResponse.json({
          data: isShortRange(request) ? { nodes: [], links: [] } : sankeyFixture(),
        }),
      ),
      http.get("*/api/v1/traffic/policies", ({ request }) =>
        HttpResponse.json({ data: isShortRange(request) ? [] : policiesFixture() }),
      ),
    );
    renderTraffic("/traffic?range=15m");

    expect(await screen.findByText(/no traffic volume points matched/i)).toBeVisible();
    expect(screen.getByText(/no source talkers matched/i)).toBeVisible();
    expect(screen.getByText(/no destination traffic matched/i)).toBeVisible();
    expect(screen.getByText(/no service or application traffic matched/i)).toBeVisible();
    expect(screen.getByText(/no traffic flows matched/i)).toBeVisible();
    expect(screen.getByText(/no policy data matched/i)).toBeVisible();

    const bandwidth = screen.getByRole("region", { name: "Traffic volume trend" });
    await user.click(within(bandwidth).getByRole("button", { name: "Expand to last 24 hours" }));
    expect(locationSearch().get("range")).toBe("24h");
    const policyTable = await screen.findByRole("table", { name: "Policy effectiveness" });
    expect(within(policyTable).getByText("Allow web outbound")).toBeVisible();
  });

  it("maps ClickHouse guardrail errors with guidance, technical details and retry", async () => {
    const user = userEvent.setup();
    let allowBandwidthSuccess = false;
    server.use(
      http.get("*/api/v1/traffic/bandwidth", () =>
        allowBandwidthSuccess
          ? HttpResponse.json({ data: bandwidthFixture() })
          : apiError("clickhouse_limit", "read limit exceeded", 422),
      ),
      http.get("*/api/v1/traffic/talkers", () =>
        apiError("clickhouse_timeout", "context deadline exceeded", 504),
      ),
    );
    const { container } = renderTraffic("/traffic?range=6h");

    const bandwidth = await screen.findByRole("region", { name: "Traffic volume trend" });
    expect(await within(bandwidth).findByText("The query reached the data limit")).toBeVisible();
    expect(within(bandwidth).getByText(/50 million row/i)).toBeVisible();
    expect(
      within(bandwidth).getByText(
        "This query is too large. Try a shorter time range or add a filter.",
      ),
    ).toBeVisible();

    const talkers = screen.getByRole("region", { name: "Top talkers" });
    expect(await within(talkers).findByText("The query took too long")).toBeVisible();
    const details = talkers.querySelector("details");
    expect(details).toBeInTheDocument();
    expect(details).not.toHaveAttribute("open");
    await user.click(within(talkers).getByText("Technical details"));
    expect(details).toHaveAttribute("open");
    expect(within(talkers).getByText(/clickhouse_timeout/)).toBeVisible();

    const destinationsTable = await within(
      screen.getByRole("region", { name: "Top destinations" }),
    ).findByRole("table", { name: "Top destinations" });
    expect(within(destinationsTable).getByText("api.example.com")).toBeVisible();

    allowBandwidthSuccess = true;
    await user.click(within(bandwidth).getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(
        within(bandwidth).getByRole("img", { name: /traffic volume trend/i }),
      ).toBeInTheDocument(),
    );

    await expectNoSeriousOrCriticalAxeViolations(container);
  });
});
