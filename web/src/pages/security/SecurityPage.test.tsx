import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { SecurityPage } from "./SecurityPage";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import {
  overviewFixture,
  utmAttackMapFixture,
  utmCountriesFixture,
  utmEventsFixture,
  utmSummaryFixture,
  utmTopDhostFixture,
} from "@/test/msw/fixtures";
import { formatUnmappedSummary } from "./security-utils";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

vi.mock("@/components/charts/WorldChoropleth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/charts/WorldChoropleth")>();
  return {
    ...actual,
    WorldChoropleth: ({
      data,
      points = [],
    }: {
      data: Array<{ name: string }>;
      points?: Array<{ name: string }>;
    }) => (
      <div role="img" aria-label="World choropleth map of threats by country">
        Map: {data.length} countries, {points.length} city points
      </div>
    ),
  };
});

function LocationEcho() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function AuthGate({ children }: { children: ReactNode }) {
  const { ready, user } = useAuth();
  if (!ready || !user) return <div>Loading session</div>;
  return <>{children}</>;
}

function renderSecurity(path = "/security?range=6h&view=eng", token = "token-admin") {
  sessionStorage.setItem("fgt-token", token);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <AuthProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <LocationEcho />
          <Routes>
            <Route
              path="/security"
              element={
                <AuthGate>
                  <SecurityPage />
                </AuthGate>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthProvider>,
  );
}

function locationSearch(): URLSearchParams {
  const text = screen.getByTestId("location").textContent ?? "";
  const index = text.indexOf("?");
  return new URLSearchParams(index >= 0 ? text.slice(index + 1) : "");
}

describe("SecurityPage", () => {
  beforeAll(() => {
    startMockServer();
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    stopMockServer();
  });

  it("renders KPIs, SeverityBadges, map table alternative, city coordinates and engineer events", async () => {
    const user = userEvent.setup();
    const { container } = renderSecurity();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Security & UTM" }),
    ).toBeVisible();
    expect(await screen.findByText("37")).toBeVisible();
    expect(screen.getByText("19")).toBeVisible();
    expect(screen.getByText("GeoIP city overlay")).toBeVisible();
    expect(screen.getByText("Active")).toBeVisible();
    expect(screen.getByText("2 city points from top public attack-source IPs.")).toBeVisible();
    expect(screen.getAllByText("All severities").length).toBeGreaterThan(0);
    expect(screen.getByText("Needs attention")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "About UTM severity and map scope" }),
    ).not.toBeInTheDocument();

    const summary = screen.getByRole("region", { name: "UTM summary" });
    const summaryTable = await within(summary).findByRole("table", { name: "UTM summary" });
    expect(within(summaryTable).getAllByText("Critical").length).toBeGreaterThan(0);
    expect(within(summaryTable).getAllByText("Critical")[0]?.parentElement?.querySelector("svg")).toBeInTheDocument();

    const map = screen.getByRole("region", { name: "Threat map" });
    expect(
      await within(map).findByRole("img", { name: "World choropleth map of threats by country" }),
    ).toBeVisible();
    expect(within(map).getByRole("list", { name: "Top attack-origin city coordinates" })).toBeVisible();
    expect(within(map).getByText(/Amsterdam/)).toBeVisible();
    expect(within(map).getByText("Unmapped / Reserved: 3")).toBeVisible();
    expect(within(map).queryByText(/Reserved \/ Unknown: Reserved/i)).not.toBeInTheDocument();
    expect(within(map).queryByText(/aggregate across all devices/i)).not.toBeInTheDocument();

    await user.click(within(map).getByRole("button", { name: "View as table" }));
    const mapTable = within(map).getByRole("table", { name: "Threat map data table" });
    expect(within(mapTable).getByRole("columnheader", { name: "Category" })).toBeVisible();
    expect(within(mapTable).getByText("Indonesia")).toBeVisible();
    expect(within(mapTable).getAllByText("Reserved / Unknown").length).toBeGreaterThan(0);
    expect(within(mapTable).getByText(/Amsterdam/)).toBeVisible();
    await user.click(within(map).getByRole("button", { name: "View as chart" }));

    const topDhost = screen.getByRole("region", { name: "Top blocked domains" });
    const topTable = await within(topDhost).findByRole("table", {
      name: "Top blocked domains",
    });
    expect(within(topTable).getByText("malware.example")).toBeVisible();
    expect(within(topTable).getAllByText("Critical").length).toBeGreaterThan(0);
    expect(
      within(topTable).getAllByRole("button", { name: "Copy blocked domain" }).length,
    ).toBeGreaterThan(0);

    const events = screen.getByRole("region", { name: "UTM events" });
    const eventsTable = await within(events).findByRole("table", { name: "UTM events" });
    expect(within(eventsTable).getByText("Apache Log4j RCE")).toBeVisible();
    expect(within(eventsTable).getByText("phishing.example")).toBeVisible();

    const subtypeTrigger = within(events).getByRole("combobox", { name: "Subtype" });
    expect(subtypeTrigger).toHaveTextContent("All subtypes");
    await user.click(subtypeTrigger);
    expect(await screen.findByRole("option", { name: "ips" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "webfilter" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "virus" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "emailfilter" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "dos" })).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "ips" }));
    await user.click(within(events).getByLabelText("Severity"));
    await user.click(await screen.findByRole("option", { name: "Critical" }));
    await user.click(within(events).getByRole("button", { name: "Apply filters" }));
    const filteredTable = await within(events).findByRole("table", { name: "UTM events" });
    expect(within(filteredTable).getByText("Apache Log4j RCE")).toBeVisible();
    expect(within(filteredTable).getByText(/CVE-2021-44228/)).toBeVisible();
    expect(within(filteredTable).queryByText("phishing.example")).not.toBeInTheDocument();
    await user.click(within(events).getByRole("button", { name: "Clear filters" }));
    const clearedTable = await within(events).findByRole("table", { name: "UTM events" });
    expect(await within(clearedTable).findByText("phishing.example")).toBeVisible();
    expect(within(events).getByRole("combobox", { name: "Subtype" })).toHaveTextContent("All subtypes");

    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("shows the concise GeoIP missing banner while keeping the country map", async () => {
    server.use(
      http.get("*/api/v1/executive/overview", () =>
        HttpResponse.json({ data: overviewFixture({ geoip_city_available: false }) }),
      ),
      http.get("*/api/v1/security/attack-map", () =>
        HttpResponse.json({ data: utmAttackMapFixture(false) }),
      ),
    );
    renderSecurity("/security?range=6h&devid=FGT-01&vd=root&view=eng");
    const map = await screen.findByRole("region", { name: "Threat map" });
    expect(
      await within(map).findByText("GeoIP City unavailable"),
    ).toBeVisible();
    expect(within(map).getByText(/\.mmdb.*not installed/i)).toBeVisible();
    expect(within(map).queryByRole("list", { name: "Top attack-origin city coordinates" })).not.toBeInTheDocument();
    expect(within(map).getByRole("img", { name: "World choropleth map of threats by country" })).toBeVisible();
    expect(within(map).queryByText(/aggregate across all devices/i)).not.toBeInTheDocument();
    expect(screen.getByText("Not installed")).toBeVisible();
    expect(screen.getByText("Country map only")).toBeVisible();
  });

  it("formats unmapped country summaries without duplicate Reserved / Unknown copy", () => {
    expect(
      formatUnmappedSummary([{ country_name: "Reserved", count: 394 }], 394),
    ).toBe("Unmapped / Reserved: 394");
    expect(
      formatUnmappedSummary(
        [
          { country_name: "Reserved", count: 394 },
          { country_name: "Atlantis", count: 2 },
          { country_name: "", count: 1 },
        ],
        397,
      ),
    ).toBe("Unmapped / Reserved: 397 · Atlantis (2)");
  });

  it("hides engineer-only UTM events for the executive role", async () => {
    let eventRequests = 0;
    server.use(
      http.get("*/api/v1/security/events", () => {
        eventRequests += 1;
        return HttpResponse.json({ data: utmEventsFixture() });
      }),
    );
    renderSecurity("/security?range=6h&view=exec", "token-executive");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Security & UTM" }),
    ).toBeVisible();
    expect(await screen.findByText(/Detailed UTM events are available to network engineers/i)).toBeVisible();
    expect(screen.queryByRole("region", { name: "UTM events" })).not.toBeInTheDocument();
    expect(screen.queryByText("UTM event details")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("status", { name: "Loading metric" })).not.toBeInTheDocument());
    expect(eventRequests).toBe(0);
  });

  it("shows loading skeletons and empty states with a range action", async () => {
    const user = userEvent.setup();
    const slow = (data: unknown) => async () => {
      await delay(120);
      return HttpResponse.json({ data });
    };
    server.use(
      http.get("*/api/v1/security/summary", slow(utmSummaryFixture())),
      http.get("*/api/v1/security/top-dhost", slow(utmTopDhostFixture())),
      http.get("*/api/v1/security/countries", slow(utmCountriesFixture())),
      http.get("*/api/v1/security/attack-map", slow(utmAttackMapFixture(true))),
    );
    const first = renderSecurity();
    expect(await screen.findByRole("heading", { level: 1, name: "Security & UTM" })).toBeVisible();
    expect(screen.getAllByRole("status", { name: "Loading metric" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("status", { name: "Loading table" }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("status", { name: "Loading chart" })).toBeInTheDocument();
    first.unmount();

    server.use(
      http.get("*/api/v1/security/summary", () => HttpResponse.json({ data: [] })),
      http.get("*/api/v1/security/top-dhost", () => HttpResponse.json({ data: [] })),
      http.get("*/api/v1/security/countries", () => HttpResponse.json({ data: [] })),
      http.get("*/api/v1/security/attack-map", () => HttpResponse.json({ data: [] })),
    );
    renderSecurity("/security?range=15m&view=eng");
    expect(await screen.findByText(/No UTM summary rows matched/i)).toBeVisible();
    expect(screen.getByText(/No blocked domains matched/i)).toBeVisible();
    const map = screen.getByRole("region", { name: "Threat map" });
    expect(await within(map).findByText(/No country or attack-map data matched/i)).toBeVisible();
    await user.click(within(map).getByRole("button", { name: "Expand to last 24 hours" }));
    expect(locationSearch().get("range")).toBe("24h");
  });

  it("paginates UTM events by offset with the existing PaginationBar contract", async () => {
    const user = userEvent.setup();
    const offsets: string[] = [];
    const many = Array.from({ length: 50 }, (_, index) => ({
      ...utmEventsFixture()[0]!,
      ts: `2026-12-18T08:${String(index % 60).padStart(2, "0")}:00.000Z`,
      sessionid: 9000 + index,
      srcip: `203.0.113.${index + 1}`,
    }));
    server.use(
      http.get("*/api/v1/security/events", ({ request }) => {
        const offset = new URL(request.url).searchParams.get("offset") ?? "0";
        offsets.push(offset);
        return HttpResponse.json({ data: offset === "50" ? [utmEventsFixture()[0]] : many });
      }),
    );
    renderSecurity();
    const events = await screen.findByRole("region", { name: "UTM events" });
    await user.click(within(events).getByRole("button", { name: "Apply filters" }));
    await within(events).findByRole("table", { name: "UTM events" });
    expect(within(events).getByText(/Page 1 · 50 rows \(limit 50\)/)).toBeVisible();
    await user.click(within(events).getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(offsets).toContain("50"));
    expect(within(events).getByText(/Page 2 · 1 rows \(limit 50\)/)).toBeVisible();
    expect(within(events).getByRole("button", { name: "Previous page" })).toBeEnabled();
    expect(within(events).getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("maps ClickHouse errors with Technical details and retry, leaving healthy panels visible", async () => {
    const user = userEvent.setup();
    let allowSummarySuccess = false;
    server.use(
      http.get("*/api/v1/security/summary", () =>
        allowSummarySuccess
          ? HttpResponse.json({ data: utmSummaryFixture() })
          : apiError("clickhouse_limit", "read limit exceeded", 422),
      ),
      http.get("*/api/v1/security/top-dhost", () =>
        apiError("clickhouse_timeout", "context deadline exceeded", 504),
      ),
    );
    renderSecurity();
    const summary = await screen.findByRole("region", { name: "UTM summary" });
    expect(await within(summary).findByText("The query reached the data limit")).toBeVisible();
    expect(within(summary).getByText(/50 million row/i)).toBeVisible();
    expect(
      within(summary).getByText(
        "This query is too large. Try a shorter time range or add a filter.",
      ),
    ).toBeVisible();
    const topDhost = screen.getByRole("region", { name: "Top blocked domains" });
    expect(await within(topDhost).findByText("The query took too long")).toBeVisible();
    const details = topDhost.querySelector("details");
    expect(details).toBeInTheDocument();
    expect(details).not.toHaveAttribute("open");
    await user.click(within(topDhost).getByText("Technical details"));
    expect(details).toHaveAttribute("open");
    expect(within(topDhost).getByText(/clickhouse_timeout/)).toBeVisible();

    expect(
      within(screen.getByRole("region", { name: "Threat map" })).getByRole("img", {
        name: "World choropleth map of threats by country",
      }),
    ).toBeVisible();

    allowSummarySuccess = true;
    await user.click(within(summary).getByRole("button", { name: "Try again" }));
    expect(await within(summary).findByRole("table", { name: "UTM summary" })).toBeVisible();
  });
});
