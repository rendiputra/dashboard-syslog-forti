import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AuditLogPage, formatDetails } from "./AuditLogPage";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import { auditLogFixture } from "@/test/msw/fixtures";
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

function renderAuditLog() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuditLogPage />
    </QueryClientProvider>,
  );
}

describe("AuditLogPage", () => {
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

  it("renders rows on desktop, expands inline JSON safely, and copies details", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    mockViewportWidth(1440);
    const { container } = renderAuditLog();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Application audit log" }),
    ).toBeVisible();
    const table = await screen.findByRole("table", { name: "Audit log" });
    expect(within(table).getByText("alert_rule.create")).toBeVisible();
    expect(within(table).getByText("metadata.site.update")).toBeVisible();
    expect(within(table).getByText("user.deactivate")).toBeVisible();
    expect(within(table).getByText("10.10.1.50")).toBeVisible();
    expect(within(table).getAllByText("User #1").length).toBeGreaterThan(0);
    expect(
      screen.getByText(
        /Showing 3 returned rows · request limit 100 of 500 · no more rows to load/,
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Load more audit rows" })).toBeDisabled();

    const desktop = screen.getByTestId("data-table-desktop");
    const detailButtons = within(desktop).getAllByRole("button", { name: "Show row details" });
    expect(detailButtons).toHaveLength(3);
    await user.click(detailButtons[0]!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(desktop).getByText("Details (JSON)")).toBeVisible();
    expect(within(desktop).getByText(/"name": "UTM high spike"/)).toBeVisible();
    const copyDetails = within(desktop).getByRole("button", {
      name: "Copy audit details JSON",
    });
    await user.click(copyDetails);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('"name": "UTM high spike"'));
    expect(
      within(desktop).getByRole("button", { name: "Copied to clipboard" }),
    ).toBeInTheDocument();

    await user.click(detailButtons[1]!);
    expect(
      within(desktop).getByText("No additional details were recorded for this action."),
    ).toBeVisible();
    expect(within(desktop).getAllByText("{}").length).toBeGreaterThan(0);

    await user.click(detailButtons[2]!);
    expect(within(desktop).getByText("legacy detail text")).toBeVisible();
    const emptyNotes = within(desktop).getAllByText(
      "No additional details were recorded for this action.",
    );
    expect(emptyNotes).toHaveLength(1);

    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("opens a bottom Sheet on mobile and a right Sheet on tablet with copy support", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    mockViewportWidth(390);
    const first = renderAuditLog();
    const mobileList = await screen.findByTestId("data-table-mobile");
    await user.click(
      within(mobileList).getByRole("button", { name: "Show details for alert_rule.create" }),
    );
    const bottomDialog = await screen.findByRole("dialog", { name: "Audit log details" });
    expect(bottomDialog.className).toContain("bottom-0");
    expect(within(bottomDialog).getByText("Details (JSON)")).toBeVisible();
    expect(within(bottomDialog).getByText(/"name": "UTM high spike"/)).toBeVisible();
    await user.click(
      within(bottomDialog).getByRole("button", { name: "Copy audit details JSON" }),
    );
    expect(writeText).toHaveBeenCalled();
    await expectNoSeriousOrCriticalAxeViolations(bottomDialog);
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Audit log details" })).not.toBeInTheDocument(),
    );
    first.unmount();

    mockViewportWidth(768);
    renderAuditLog();
    const tabletList = await screen.findByTestId("data-table-mobile");
    await user.click(
      within(tabletList).getByRole("button", { name: "Show details for user.deactivate" }),
    );
    const rightDialog = await screen.findByRole("dialog", { name: "Audit log details" });
    expect(rightDialog.className).toContain("right-0");
    expect(within(rightDialog).getByText("legacy detail text")).toBeVisible();
  });

  it("loads more rows by doubling the limit until capped at 500 without fabricating a total", async () => {
    const user = userEvent.setup();
    const requestedLimits: string[] = [];
    server.use(
      http.get("*/api/v1/admin/audit-log", ({ request }) => {
        const params = new URL(request.url).searchParams;
        const limit = params.get("limit") ?? "100";
        requestedLimits.push(limit);
        const count = Number(limit);
        return HttpResponse.json({
          data: Array.from({ length: count }, (_, index) => ({
            ...auditLogFixture()[0],
            id: index + 1,
            action: `action.${index + 1}`,
            details: {},
            target_id: String(index + 1),
          })),
        });
      }),
    );
    mockViewportWidth(1440);
    renderAuditLog();
    await screen.findByRole("table", { name: "Audit log" });
    expect(requestedLimits).toContain("100");
    expect(screen.getByRole("button", { name: "Load more audit rows" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Load more audit rows" }));
    await waitFor(() => expect(requestedLimits).toContain("200"));
    await user.click(screen.getByRole("button", { name: "Load more audit rows" }));
    await waitFor(() => expect(requestedLimits).toContain("400"));
    await user.click(screen.getByRole("button", { name: "Load more audit rows" }));
    await waitFor(() => expect(requestedLimits).toContain("500"));
    expect(screen.getByText(/request limit 500 of 500 · no more rows to load/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Load more audit rows" })).toBeDisabled();
    expect(document.body.textContent).not.toMatch(/total of|of total/i);
  }, 30_000);

  it("shows loading, empty and error states with retry", async () => {
    const user = userEvent.setup();
    mockViewportWidth(1440);
    server.use(
      http.get("*/api/v1/admin/audit-log", async () => {
        await delay(120);
        return HttpResponse.json({ data: auditLogFixture() });
      }),
    );
    const first = renderAuditLog();
    expect(await screen.findByRole("status", { name: "Loading table" })).toBeVisible();
    expect(await screen.findByRole("table", { name: "Audit log" })).toBeVisible();
    first.unmount();

    server.use(
      http.get("*/api/v1/admin/audit-log", () => HttpResponse.json({ data: [] })),
    );
    const second = renderAuditLog();
    expect(await screen.findByText(/No mutation actions have been recorded yet/i)).toBeVisible();
    expect(screen.getByRole("button", { name: "Refresh data" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Load more audit rows" })).toBeDisabled();
    second.unmount();

    let allowSuccess = false;
    server.use(
      http.get("*/api/v1/admin/audit-log", () =>
        allowSuccess
          ? HttpResponse.json({ data: auditLogFixture() })
          : apiError("clickhouse_timeout", "context deadline exceeded", 504),
      ),
    );
    renderAuditLog();
    expect(await screen.findByText("The query took too long")).toBeVisible();
    expect(
      screen.getByText("This query is too large. Try a shorter time range or add a filter."),
    ).toBeVisible();
    const details = document.querySelector("details");
    expect(details).not.toHaveAttribute("open");
    await user.click(screen.getByText("Technical details"));
    expect(details).toHaveAttribute("open");
    expect(screen.getByText(/clickhouse_timeout/)).toBeVisible();
    allowSuccess = true;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table", { name: "Audit log" })).toBeVisible();
  });

  it("formats empty, null, non-object and circular details safely", () => {
    expect(formatDetails(undefined)).toBe("{}");
    expect(formatDetails(null)).toBe("{}");
    expect(formatDetails("legacy detail text")).toBe("legacy detail text");
    expect(formatDetails(42)).toBe("42");
    expect(formatDetails({ a: 1 })).toBe('{\n  "a": 1\n}');
    expect(formatDetails([1, 2])).toBe("[\n  1,\n  2\n]");
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(formatDetails(circular)).toBe("[object Object]");
  });
});
