import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RawSearchPage } from "./RawSearchPage";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import { rawLogFixture, rawLogsFixture } from "@/test/msw/fixtures";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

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

function LocationEcho() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderRawSearch(path = "/traffic/raw-search?range=6h&view=eng") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <LocationEcho />
        <Routes>
          <Route path="/traffic/raw-search" element={<RawSearchPage />} />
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

describe("RawSearchPage", () => {
  beforeAll(() => {
    startMockServer();
  });

  afterEach(() => {
    server.resetHandlers();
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

  afterAll(() => {
    stopMockServer();
  });

  it("renders English progressive-disclosure filters with visible labels and initial guidance", async () => {
    const user = userEvent.setup();
    mockViewportWidth(1440);
    const { container } = renderRawSearch();

    expect(await screen.findByRole("heading", { level: 1, name: "Raw log search" })).toBeVisible();
    expect(screen.getByLabelText("Source IP")).toHaveClass("text-base", "min-h-11");
    expect(screen.getByLabelText("Destination host")).toBeVisible();
    expect(screen.getByLabelText("User")).toBeVisible();
    expect(screen.getByRole("button", { name: "Apply filters" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeVisible();
    expect(
      screen.getByText(/enter one or more filters and choose apply filters/i),
    ).toBeVisible();

    const more = screen.getByRole("button", { name: "More filters" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await user.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Row limit")).toBeVisible();
    expect(screen.getByText(/maximum 200 rows per request/i)).toBeVisible();
    expect(screen.queryByText(/Cari log|IP sumber|Host tujuan|Pengguna/i)).not.toBeInTheDocument();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("applies filters with exact backend params, supports row limit and clears filters", async () => {
    const user = userEvent.setup();
    mockViewportWidth(1440);
    let capturedParams: URLSearchParams | null = null;
    const capturedRef: { current: URLSearchParams | null } = { current: null };
    server.use(
      http.get("*/api/v1/traffic/raw-search", ({ request }) => {
        capturedParams = new URL(request.url).searchParams;
        capturedRef.current = capturedParams;
        return HttpResponse.json({ data: rawLogsFixture() });
      }),
    );
    renderRawSearch();

    await user.type(screen.getByLabelText("Source IP"), "10.10.20.15");
    await user.type(screen.getByLabelText("Destination host"), "api.example.com");
    await user.type(screen.getByLabelText("User"), "alice");
    await user.click(screen.getByRole("button", { name: "More filters" }));
    await user.click(screen.getByLabelText("Row limit"));
    await user.click(await screen.findByRole("option", { name: "100 rows" }));
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => expect(capturedParams).not.toBeNull());
    const captured = capturedRef.current as URLSearchParams;
    expect(captured.get("srcip")).toBe("10.10.20.15");
    expect(captured.get("dhost")).toBe("api.example.com");
    expect(captured.get("user")).toBe("alice");
    expect(captured.get("limit")).toBe("100");
    expect(captured.get("offset") ?? "0").toBe("0");

    const table = await screen.findByRole("table", { name: "Raw log results" });
    expect(within(table).getByText("10.10.20.15")).toBeVisible();
    expect(within(table).getByText("api.example.com")).toBeVisible();
    expect(within(table).getByText(/Allow web outbound/)).toBeVisible();
    expect(within(table).getByText("Accept")).toBeVisible();
    expect(screen.getByText(/Page 1 · 2 rows \(limit 100\)/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByLabelText("Source IP")).toHaveValue("");
    expect(screen.getByLabelText("Destination host")).toHaveValue("");
    expect(screen.getByLabelText("User")).toHaveValue("");
    expect(screen.queryByRole("table", { name: "Raw log results" })).not.toBeInTheDocument();
    expect(
      screen.getByText(/enter one or more filters and choose apply filters/i),
    ).toBeVisible();
  });

  it("paginates offset by limit only when rowsReturned equals limit", async () => {
    const user = userEvent.setup();
    mockViewportWidth(1440);
    const offsets: string[] = [];
    const manyRows = Array.from({ length: 50 }, (_, index) =>
      rawLogFixture({
        ts: `2026-12-18T08:${String(index % 60).padStart(2, "0")}:00.000Z`,
        sessionid: 5000 + index,
        srcip: `10.10.20.${100 + index}`,
      }),
    );
    server.use(
      http.get("*/api/v1/traffic/raw-search", ({ request }) => {
        const params = new URL(request.url).searchParams;
        offsets.push(params.get("offset") ?? "0");
        return HttpResponse.json({ data: params.get("offset") === "50" ? [rawLogFixture()] : manyRows });
      }),
    );
    renderRawSearch();
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await screen.findByRole("table", { name: "Raw log results" });
    expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(screen.getByText(/Page 1 · 50 rows \(limit 50\)/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(offsets).toContain("50"));
    expect(screen.getByText(/Page 2 · 1 rows \(limit 50\)/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("shows loading skeleton, empty state with guidance action and expands the range", async () => {
    const user = userEvent.setup();
    mockViewportWidth(1440);
    const isShortRange = (request: Request) => {
      const url = new URL(request.url);
      const from = new Date(url.searchParams.get("from") ?? 0).getTime();
      const to = new Date(url.searchParams.get("to") ?? 0).getTime();
      return Number.isFinite(from) && Number.isFinite(to) && to - from < 60 * 60 * 1000;
    };
    server.use(
      http.get("*/api/v1/traffic/raw-search", async ({ request }) => {
        await delay(80);
        return HttpResponse.json({ data: isShortRange(request) ? [] : rawLogsFixture() });
      }),
    );
    renderRawSearch("/traffic/raw-search?range=15m&view=eng");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(await screen.findByRole("status", { name: "Loading table" })).toBeVisible();
    expect(await screen.findByText(/no raw logs matched/i)).toBeVisible();
    const results = screen.getByRole("region", { name: "Raw log results" });
    await user.click(within(results).getByRole("button", { name: "Expand to last 24 hours" }));
    expect(locationSearch().get("range")).toBe("24h");
    const table = await screen.findByRole("table", { name: "Raw log results" });
    expect(within(table).getByText("10.10.20.15")).toBeVisible();
  });

  it("maps ClickHouse timeout errors with guidance, Technical details and retry", async () => {
    const user = userEvent.setup();
    mockViewportWidth(1440);
    let allowSuccess = false;
    server.use(
      http.get("*/api/v1/traffic/raw-search", () =>
        allowSuccess
          ? HttpResponse.json({ data: rawLogsFixture() })
          : apiError("clickhouse_timeout", "context deadline exceeded", 504),
      ),
    );
    renderRawSearch();
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    const results = await screen.findByRole("region", { name: "Raw log results" });
    expect(await within(results).findByText("The query took too long")).toBeVisible();
    expect(
      within(results).getByText(
        "This query is too large. Try a shorter time range or add a filter.",
      ),
    ).toBeVisible();
    const details = results.querySelector("details");
    expect(details).toBeInTheDocument();
    expect(details).not.toHaveAttribute("open");
    await user.click(within(results).getByText("Technical details"));
    expect(details).toHaveAttribute("open");
    expect(within(results).getByText(/clickhouse_timeout/)).toBeVisible();
    allowSuccess = true;
    await user.click(within(results).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table", { name: "Raw log results" })).toBeVisible();
  });

  it("renders inline row details on desktop with raw vs effective byte comparison", async () => {
    const user = userEvent.setup();
    mockViewportWidth(1440);
    renderRawSearch();
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    const table = await screen.findByRole("table", { name: "Raw log results" });
    expect(within(table).getByRole("columnheader", { name: "Time" })).toHaveAttribute(
      "aria-sort",
      "none",
    );
    const detailButtons = within(screen.getByTestId("data-table-desktop")).getAllByRole(
      "button",
      { name: "Show row details" },
    );
    await user.click(detailButtons[0]!);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByText("Byte accounting comparison").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Normalized delta applied").length).toBeGreaterThan(0);
    expect(screen.getAllByText("10.10.20.15").length).toBeGreaterThan(0);
    expect(screen.getAllByText("aa:bb:cc:dd:ee:ff").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/src_addr/i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Copy source IP" }).length).toBeGreaterThan(0);
  });

  it("opens a bottom Sheet on mobile and a right Sheet on tablet with copy support", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    mockViewportWidth(390);
    const first = renderRawSearch();
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await screen.findByRole("table", { name: "Raw log results" });
    const mobileList = screen.getByTestId("data-table-mobile");
    await user.click(
      within(mobileList).getByRole("button", { name: "Show details for log 0000000013" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Raw log details" });
    expect(dialog.className).toContain("bottom-0");
    expect(within(dialog).getByText("Byte accounting comparison")).toBeVisible();
    expect(within(dialog).getByText("Normalized delta applied")).toBeVisible();
    expect(within(dialog).getByText("src_addr is not exposed by this endpoint's DTO.")).toBeVisible();
    const copySource = within(dialog).getByRole("button", { name: "Copy source IP" });
    await user.click(copySource);
    expect(writeText).toHaveBeenCalledWith("10.10.20.15");
    expect(within(dialog).getAllByRole("button", { name: "Copied to clipboard" }).length).toBeGreaterThan(0);
    await expectNoSeriousOrCriticalAxeViolations(dialog);
    first.unmount();

    mockViewportWidth(768);
    renderRawSearch();
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await screen.findByRole("table", { name: "Raw log results" });
    await user.click(
      within(screen.getByTestId("data-table-desktop")).getByRole("button", {
        name: "Show details for log 0000000015",
      }),
    );
    const tabletDialog = await screen.findByRole("dialog", { name: "Raw log details" });
    expect(tabletDialog.className).toContain("right-0");
    expect(within(tabletDialog).getByText("Effective equals raw")).toBeVisible();
  });
});
