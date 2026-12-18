import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { VpnPage } from "./VpnPage";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import {
  vpnBruteForceFixture,
  vpnEventsFixture,
  vpnSummaryFixture,
} from "@/test/msw/fixtures";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

function LocationEcho() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function AuthGate({ children }: { children: ReactNode }) {
  const { ready, user } = useAuth();
  if (!ready || !user) return <div>Loading session</div>;
  return <>{children}</>;
}

function renderVpn(path = "/vpn?range=6h&view=eng", token = "token-admin") {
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
              path="/vpn"
              element={
                <AuthGate>
                  <VpnPage />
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

describe("VpnPage", () => {
  beforeAll(() => {
    startMockServer();
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    stopMockServer();
  });

  it("renders SSL-VPN/IPsec KPIs, brute-force statuses, ISO badges and filtered events", async () => {
    const user = userEvent.setup();
    const { container } = renderVpn();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "VPN, remote access & authentication",
      }),
    ).toBeVisible();
    expect(await screen.findByText("42")).toBeVisible();
    expect(screen.getByText("15")).toBeVisible();
    expect(screen.getByText("17")).toBeVisible();
    expect(screen.getAllByText("3").length).toBeGreaterThan(0);
    expect(screen.getByText("VPN telemetry")).toBeVisible();
    expect(screen.getByText("Needs attention")).toBeVisible();
    expect(screen.getByText("Review sources")).toBeVisible();

    const summary = screen.getByRole("region", { name: "VPN summary" });
    const summaryTable = await within(summary).findByRole("table", { name: "VPN summary" });
    expect(within(summaryTable).getByText("tunnel-up")).toBeVisible();
    expect(within(summaryTable).getByText("ssl-login-fail")).toBeVisible();

    const brute = screen.getByRole("region", { name: "Brute-force detection" });
    const bruteTable = await within(brute).findByRole("table", {
      name: "Brute-force detection",
    });
    expect(within(bruteTable).getByText("203.0.113.20")).toBeVisible();
    expect(within(bruteTable).getByText("NL")).toBeVisible();
    expect(within(bruteTable).getByText("Reserved / Unknown")).toBeVisible();
    expect(within(bruteTable).getByText("High volume")).toBeVisible();
    expect(within(bruteTable).getByText("Suspicious")).toBeVisible();
    expect(within(bruteTable).getByText("Observed")).toBeVisible();
    expect(
      within(bruteTable).getAllByRole("button", { name: "Copy remote IP" }).length,
    ).toBeGreaterThan(0);

    const events = screen.getByRole("region", { name: "VPN events" });
    expect(within(events).getByText(/apply filters to load vpn/i)).toBeVisible();
    await user.type(within(events).getByLabelText("Subtype"), "vpn");
    await user.type(within(events).getByLabelText("Action"), "ssl-login-fail");
    await user.type(within(events).getByLabelText("User"), "bob");
    await user.click(within(events).getByRole("button", { name: "Apply filters" }));
    const eventsTable = await within(events).findByRole("table", { name: "VPN events" });
    expect(within(eventsTable).getByText("SSL VPN login failed")).toBeVisible();
    expect(within(eventsTable).getByText("203.0.113.20")).toBeVisible();
    expect(within(eventsTable).queryByText("IPsec tunnel established")).not.toBeInTheDocument();
    await user.click(within(events).getByRole("button", { name: "Clear filters" }));
    expect(within(events).getByText(/apply filters to load vpn/i)).toBeVisible();

    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("hides engineer-only VPN events for the executive role", async () => {
    let eventRequests = 0;
    server.use(
      http.get("*/api/v1/vpn/events", () => {
        eventRequests += 1;
        return HttpResponse.json({ data: vpnEventsFixture() });
      }),
    );
    renderVpn("/vpn?range=6h&view=exec", "token-executive");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "VPN, remote access & authentication",
      }),
    ).toBeVisible();
    expect(await screen.findByText(/Detailed VPN event records are available/i)).toBeVisible();
    expect(screen.queryByRole("region", { name: "VPN events" })).not.toBeInTheDocument();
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
      http.get("*/api/v1/vpn/summary", slow(vpnSummaryFixture())),
      http.get("*/api/v1/vpn/brute-force", slow(vpnBruteForceFixture())),
    );
    const first = renderVpn();
    expect(await screen.findByRole("heading", { level: 1 })).toBeVisible();
    expect(screen.getAllByRole("status", { name: "Loading metric" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("status", { name: "Loading table" }).length).toBeGreaterThanOrEqual(2);
    first.unmount();

    server.use(
      http.get("*/api/v1/vpn/summary", () => HttpResponse.json({ data: [] })),
      http.get("*/api/v1/vpn/brute-force", () => HttpResponse.json({ data: [] })),
    );
    renderVpn("/vpn?range=15m&view=eng");
    expect(await screen.findByText(/No VPN or authentication summary rows matched/i)).toBeVisible();
    expect(screen.getByText(/No ssl-login-fail attempts matched/i)).toBeVisible();
    const summary = screen.getByRole("region", { name: "VPN summary" });
    await user.click(within(summary).getByRole("button", { name: "Expand to last 24 hours" }));
    expect(locationSearch().get("range")).toBe("24h");
  });

  it("maps ClickHouse errors with details and retry while healthy panels remain visible", async () => {
    const user = userEvent.setup();
    let allowSuccess = false;
    server.use(
      http.get("*/api/v1/vpn/summary", () =>
        allowSuccess
          ? HttpResponse.json({ data: vpnSummaryFixture() })
          : apiError("clickhouse_timeout", "context deadline exceeded", 504),
      ),
      http.get("*/api/v1/vpn/brute-force", () =>
        apiError("clickhouse_limit", "read limit exceeded", 422),
      ),
    );
    renderVpn();
    const summary = await screen.findByRole("region", { name: "VPN summary" });
    expect(await within(summary).findByText("The query took too long")).toBeVisible();
    expect(
      within(summary).getByText(
        "This query is too large. Try a shorter time range or add a filter.",
      ),
    ).toBeVisible();
    const details = summary.querySelector("details");
    expect(details).toBeInTheDocument();
    expect(details).not.toHaveAttribute("open");
    await user.click(within(summary).getByText("Technical details"));
    expect(details).toHaveAttribute("open");
    expect(within(summary).getByText(/clickhouse_timeout/)).toBeVisible();

    const brute = screen.getByRole("region", { name: "Brute-force detection" });
    expect(await within(brute).findByText("The query reached the data limit")).toBeVisible();
    expect(within(brute).getByText(/50 million row/i)).toBeVisible();

    allowSuccess = true;
    await user.click(within(summary).getByRole("button", { name: "Try again" }));
    expect(await within(summary).findByRole("table", { name: "VPN summary" })).toBeVisible();
  });

  it("paginates VPN events by offset with the existing PaginationBar contract", async () => {
    const user = userEvent.setup();
    const offsets: string[] = [];
    const many = Array.from({ length: 50 }, (_, index) => ({
      ...vpnEventsFixture()[0]!,
      ts: `2026-12-18T08:${String(index % 60).padStart(2, "0")}:00.000Z`,
      remip: `203.0.113.${index + 1}`,
      action: "ssl-login-fail",
    }));
    server.use(
      http.get("*/api/v1/vpn/events", ({ request }) => {
        const params = new URL(request.url).searchParams;
        const offset = params.get("offset") ?? "0";
        offsets.push(offset);
        return HttpResponse.json({
          data: offset === "50" ? [vpnEventsFixture()[0]] : many,
        });
      }),
    );
    renderVpn();
    const events = await screen.findByRole("region", { name: "VPN events" });
    await user.click(within(events).getByRole("button", { name: "Apply filters" }));
    await within(events).findByRole("table", { name: "VPN events" });
    expect(within(events).getByText(/Page 1 · 50 rows \(limit 50\)/)).toBeVisible();
    await user.click(within(events).getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(offsets).toContain("50"));
    expect(within(events).getByText(/Page 2 · 1 rows \(limit 50\)/)).toBeVisible();
    expect(within(events).getByRole("button", { name: "Previous page" })).toBeEnabled();
    expect(within(events).getByRole("button", { name: "Next page" })).toBeDisabled();
  });
});
