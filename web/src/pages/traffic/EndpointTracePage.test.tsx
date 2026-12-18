import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { EndpointTracePage, isZeroMac, normalizeIpInput } from "./EndpointTracePage";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import { endpointTraceFixture } from "@/test/msw/fixtures";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

function LocationEcho() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderEndpointTrace(path = "/traffic/endpoint-trace?range=6h&view=eng") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <LocationEcho />
        <Routes>
          <Route path="/traffic/endpoint-trace" element={<EndpointTracePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function locationSearch(): URLSearchParams {
  const text = screen.getByTestId("location").textContent ?? "";
  const index = text.indexOf("?");
  return new URLSearchParams(index >= 0 ? text.slice(index + 1) : "");
}

describe("EndpointTracePage", () => {
  beforeAll(() => {
    startMockServer();
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    stopMockServer();
  });

  it("validates IP and MAC client-side with inline aria-invalid errors before any request", async () => {
    const user = userEvent.setup();
    let requestCount = 0;
    server.use(
      http.get("*/api/v1/traffic/endpoint-trace", () => {
        requestCount += 1;
        return HttpResponse.json({ data: endpointTraceFixture() });
      }),
    );
    const { container } = renderEndpointTrace();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Endpoint trace" }),
    ).toBeVisible();
    expect(screen.getByLabelText("IP address")).toHaveClass("text-base", "min-h-11");
    expect(screen.getByLabelText("MAC address")).toBeVisible();
    expect(screen.getByLabelText("User")).toBeVisible();
    expect(screen.getByLabelText("Hostname")).toBeVisible();
    expect(screen.getByRole("button", { name: "Trace endpoint" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeVisible();
    expect(screen.queryByText(/Lacak|Alamat IP|Pengguna|Nama sumber/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("IP address"), "999.1.1.1");
    await user.click(screen.getByRole("button", { name: "Trace endpoint" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/valid IPv4 or IPv6 address/i);
    expect(screen.getByLabelText("IP address")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("IP address")).toHaveFocus();
    expect(requestCount).toBe(0);

    await user.clear(screen.getByLabelText("IP address"));
    await user.type(screen.getByLabelText("MAC address"), "not-a-mac");
    await user.click(screen.getByRole("button", { name: "Trace endpoint" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/valid MAC address/i);
    expect(screen.getByLabelText("MAC address")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("MAC address")).toHaveFocus();
    expect(requestCount).toBe(0);
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("normalizes valid uppercase MAC to lowercase and renders chronological results with copy actions", async () => {
    const user = userEvent.setup();
    let capturedParams: URLSearchParams | null = null;
    const capturedRef: { current: URLSearchParams | null } = { current: null };
    server.use(
      http.get("*/api/v1/traffic/endpoint-trace", ({ request }) => {
        capturedParams = new URL(request.url).searchParams;
        capturedRef.current = capturedParams;
        return HttpResponse.json({ data: [...endpointTraceFixture()].reverse() });
      }),
    );
    renderEndpointTrace();

    await user.type(screen.getByLabelText("IP address"), "10.20.30.40");
    await user.type(screen.getByLabelText("MAC address"), "AA:BB:CC:DD:EE:FF");
    await user.click(screen.getByRole("button", { name: "Trace endpoint" }));

    await waitFor(() => expect(capturedParams).not.toBeNull());
    const captured = capturedRef.current as URLSearchParams;
    expect(captured.get("ip")).toBe("10.20.30.40");
    expect(captured.get("mac")).toBe("aa:bb:cc:dd:ee:ff");
    expect(captured.get("limit")).toBe("100");
    expect(locationSearch().get("ip")).toBe("10.20.30.40");
    expect(locationSearch().get("range")).toBe("6h");

    const table = await screen.findByRole("table", { name: "Endpoint trace results" });
    const firstSeenHeader = within(table).getByRole("columnheader", { name: /first seen/i });
    expect(firstSeenHeader).toHaveAttribute("aria-sort", "ascending");
    const rows = within(table).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("10.20.30.40");
    expect(rows[2]).toHaveTextContent("192.168.50.12");
    expect(within(table).getAllByText("Not recorded").length).toBeGreaterThanOrEqual(3);
    expect(within(table).getByText(/guest/)).toBeVisible();
    expect(
      within(table).getAllByRole("button", { name: "Copy source IP" }).length,
    ).toBeGreaterThan(0);
    expect(
      within(table).getAllByRole("button", { name: "Copy effective MAC" }).length,
    ).toBeGreaterThan(0);
    expect(
      within(table).getAllByRole("button", { name: "Copy master source MAC" }).length,
    ).toBeGreaterThan(0);
    expect(
      within(table).getAllByRole("button", { name: "Copy source MAC" }).length,
    ).toBeGreaterThan(0);
  });

  it("prefills ?ip= and automatically runs the trace", async () => {
    let capturedIp: string | null = null;
    server.use(
      http.get("*/api/v1/traffic/endpoint-trace", ({ request }) => {
        const params = new URL(request.url).searchParams;
        capturedIp = params.get("ip");
        return HttpResponse.json({
          data: endpointTraceFixture().filter((row) => row.srcip === params.get("ip")),
        });
      }),
    );
    renderEndpointTrace("/traffic/endpoint-trace?ip=10.20.30.40&range=6h&view=eng");

    expect(await screen.findByLabelText("IP address")).toHaveValue("10.20.30.40");
    const table = await screen.findByRole("table", { name: "Endpoint trace results" });
    expect(within(table).getByText("10.20.30.40")).toBeVisible();
    expect(capturedIp).toBe("10.20.30.40");
  });

  it("shows a loading skeleton while the trace query is pending", async () => {
    server.use(
      http.get("*/api/v1/traffic/endpoint-trace", async () => {
        await delay(120);
        return HttpResponse.json({ data: endpointTraceFixture() });
      }),
    );
    renderEndpointTrace("/traffic/endpoint-trace?ip=10.20.30.40&range=6h&view=eng");
    expect(await screen.findByRole("status", { name: "Loading table" })).toBeVisible();
    const table = await screen.findByRole("table", { name: "Endpoint trace results" });
    expect(within(table).getByText("10.20.30.40")).toBeVisible();
  });

  it("maps ClickHouse timeout errors with guidance, Technical details and retry", async () => {
    const user = userEvent.setup();
    let allowSuccess = false;
    server.use(
      http.get("*/api/v1/traffic/endpoint-trace", () =>
        allowSuccess
          ? HttpResponse.json({ data: endpointTraceFixture() })
          : apiError("clickhouse_timeout", "context deadline exceeded", 504),
      ),
    );
    const { container } = renderEndpointTrace(
      "/traffic/endpoint-trace?ip=10.20.30.40&range=6h&view=eng",
    );
    const errorResults = await screen.findByRole("region", { name: "Endpoint trace results" });
    expect(await within(errorResults).findByText("The query took too long")).toBeVisible();
    expect(
      within(errorResults).getByText(
        "This query is too large. Try a shorter time range or add a filter.",
      ),
    ).toBeVisible();
    const details = errorResults.querySelector("details");
    expect(details).toBeInTheDocument();
    expect(details).not.toHaveAttribute("open");
    await user.click(within(errorResults).getByText("Technical details"));
    expect(details).toHaveAttribute("open");
    expect(within(errorResults).getByText(/clickhouse_timeout/)).toBeVisible();
    allowSuccess = true;
    await user.click(within(errorResults).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table", { name: "Endpoint trace results" })).toBeVisible();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("shows empty result guidance, expands range, and clears filters including ?ip=", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("*/api/v1/traffic/endpoint-trace", ({ request }) => {
        const url = new URL(request.url);
        const from = new Date(url.searchParams.get("from") ?? 0).getTime();
        const to = new Date(url.searchParams.get("to") ?? 0).getTime();
        const isShort = Number.isFinite(from) && Number.isFinite(to) && to - from < 60 * 60 * 1000;
        return HttpResponse.json({ data: isShort ? [] : endpointTraceFixture() });
      }),
    );
    renderEndpointTrace("/traffic/endpoint-trace?ip=10.20.30.40&range=15m&view=eng");

    const results = await screen.findByRole("region", { name: "Endpoint trace results" });
    expect(await within(results).findByText(/no endpoint history matched/i)).toBeVisible();
    await user.click(within(results).getByRole("button", { name: "Expand to last 24 hours" }));
    expect(locationSearch().get("range")).toBe("24h");
    expect(await screen.findByRole("table", { name: "Endpoint trace results" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByLabelText("IP address")).toHaveValue("");
    expect(screen.queryByRole("table", { name: "Endpoint trace results" })).not.toBeInTheDocument();
    expect(locationSearch().get("ip")).toBeNull();
    expect(locationSearch().get("range")).toBe("24h");
    expect(screen.getByText(/enter an ip address, mac address, user, or hostname/i)).toBeVisible();
  });

  it("helpers: IP/MAC validation and zero MAC detection", () => {
    expect(normalizeIpInput("10.0.0.1")).toEqual({ ok: true, value: "10.0.0.1" });
    expect(normalizeIpInput("2001:db8::1")).toEqual({ ok: true, value: "2001:db8::1" });
    expect(normalizeIpInput("010.0.0.1").ok).toBe(false);
    expect(normalizeIpInput("").ok).toBe(true);
    expect(isZeroMac("00:00:00:00:00:00")).toBe(true);
    expect(isZeroMac("\u0000\u0000")).toBe(true);
    expect(isZeroMac("aa:bb:cc:dd:ee:ff")).toBe(false);
  });
});
