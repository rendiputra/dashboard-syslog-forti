import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { ConfigAuditPage } from "./ConfigAuditPage";
import { validateAdminIp } from "./components/config-audit-utils";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import { configAuditFixture } from "@/test/msw/fixtures";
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

function renderConfigAudit(path = "/system/config-audit?range=6h&view=eng") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <LocationEcho />
        <Routes>
          <Route path="/system/config-audit" element={<ConfigAuditPage />} />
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

describe("ConfigAuditPage", () => {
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

  it("sends hide_system=true by default and toggles hide_system=false explicitly", async () => {
    const user = userEvent.setup();
    mockViewportWidth(1440);
    const requests: URLSearchParams[] = [];
    server.use(
      http.get("*/api/v1/system/config-audit", ({ request }) => {
        const params = new URL(request.url).searchParams;
        requests.push(params);
        const hideSystem = params.get("hide_system") === "true";
        return HttpResponse.json({
          data: configAuditFixture().filter((row) => !hideSystem || !row.is_system_event),
        });
      }),
    );
    renderConfigAudit();

    expect(await screen.findByRole("heading", { level: 1, name: "Config audit" })).toBeVisible();
    const table = await screen.findByRole("table", { name: "Configuration changes" });
    await waitFor(() => expect(requests.length).toBeGreaterThan(0));
    expect(requests[0]?.get("hide_system")).toBe("true");
    expect(within(table).getByText("firewall.policy")).toBeVisible();
    expect(within(table).getByText("system.interface")).toBeVisible();
    expect(within(table).queryByText("system.global")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Admin user")).toHaveClass("text-base", "min-h-11");
    expect(screen.getByLabelText("UI channel")).toBeVisible();
    expect(screen.getByLabelText("Admin IP")).toBeVisible();
    expect(screen.getByLabelText("Config path")).toBeVisible();
    expect(screen.queryByRole("button", { name: "More filters" })).not.toBeInTheDocument();

    const toggle = screen.getByRole("checkbox", { name: "Hide system events" });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    expect(toggle).not.toBeChecked();
    await waitFor(() => expect(requests.some((params) => params.get("hide_system") === "false")).toBe(true));
    const refreshedTable = await screen.findByRole("table", { name: "Configuration changes" });
    expect(await within(refreshedTable).findByText("system.global")).toBeVisible();
  });

  it("validates Admin IP as strict IPv4 before requesting and applies valid filters", async () => {
    const user = userEvent.setup();
    mockViewportWidth(1440);
    const requests: URLSearchParams[] = [];
    server.use(
      http.get("*/api/v1/system/config-audit", ({ request }) => {
        const params = new URL(request.url).searchParams;
        requests.push(params);
        return HttpResponse.json({
          data: configAuditFixture().filter((row) => !row.is_system_event),
        });
      }),
    );
    const { container } = renderConfigAudit();
    await screen.findByRole("table", { name: "Configuration changes" });
    const initialCount = requests.length;

    await user.type(screen.getByLabelText("Admin IP"), "999.10.1.50");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/valid ipv4 address/i);
    expect(screen.getByLabelText("Admin IP")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Admin IP")).toHaveFocus();
    expect(requests.length).toBe(initialCount);

    await user.clear(screen.getByLabelText("Admin IP"));
    await user.type(screen.getByLabelText("Admin IP"), "10.10.1.50");
    await user.type(screen.getByLabelText("Admin user"), "admin");
    await user.type(screen.getByLabelText("UI channel"), "GUI");
    await user.type(screen.getByLabelText("Config path"), "firewall.policy");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => {
      const last = requests[requests.length - 1];
      expect(last?.get("admin_ip")).toBe("10.10.1.50");
      expect(last?.get("user")).toBe("admin");
      expect(last?.get("ui_channel")).toBe("GUI");
      expect(last?.get("cfgpath")).toBe("firewall.policy");
      expect(last?.get("hide_system")).toBe("true");
    });
    expect(screen.getByLabelText("Admin IP")).not.toHaveAttribute("aria-invalid");
    await expectNoSeriousOrCriticalAxeViolations(container);

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByLabelText("Admin IP")).toHaveValue("");
    expect(screen.getByLabelText("Admin user")).toHaveValue("");
    expect(screen.getByLabelText("UI channel")).toHaveValue("");
    expect(screen.getByLabelText("Config path")).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: "Hide system events" })).toBeChecked();
    await waitFor(() => {
      const last = requests[requests.length - 1];
      expect(last?.get("admin_ip")).toBeNull();
      expect(last?.get("user")).toBeNull();
      expect(last?.get("hide_system")).toBe("true");
    });
  });

  it("reveals advanced filters through More filters on mobile and tablet", async () => {
    const user = userEvent.setup();
    mockViewportWidth(390);
    renderConfigAudit();
    expect(await screen.findByRole("heading", { level: 1, name: "Config audit" })).toBeVisible();
    const more = screen.getByRole("button", { name: "More filters" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await user.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("UI channel")).toBeVisible();
    expect(screen.getByLabelText("Admin IP")).toBeVisible();
    expect(screen.getByLabelText("Config path")).toBeVisible();
  });

  it("renders a side-by-side diff table on desktop and shows a raw fallback for cfgattr_parse_ok=false", async () => {
    const user = userEvent.setup();
    mockViewportWidth(1440);
    const { container } = renderConfigAudit();
    const table = await screen.findByRole("table", { name: "Configuration changes" });
    expect(within(table).getByText("Parsed")).toBeVisible();
    expect(within(table).getByText("Raw fallback")).toBeVisible();

    const parsedRow = within(table)
      .getAllByRole("row")
      .find((row) => within(row).queryByText("firewall.policy"));
    await user.click(within(parsedRow!).getByRole("button", { name: "Show row details" }));
    const desktopTable = screen.getByTestId("data-table-desktop");
    const diffPanel = within(desktopTable).getByTestId("config-diff-panel");
    const diffTable = within(diffPanel).getByRole("table", {
      name: "Before and after configuration diff",
    });
    expect(within(diffTable).getByRole("columnheader", { name: "Attribute" })).toBeVisible();
    expect(within(diffTable).getByRole("columnheader", { name: "Before" })).toBeVisible();
    expect(within(diffTable).getByRole("columnheader", { name: "After" })).toBeVisible();
    expect(within(diffTable).getByText("deny")).toBeVisible();
    expect(within(diffTable).getByText("accept")).toBeVisible();
    expect(within(diffTable).getByText("deny").closest("td")).toHaveClass("bg-diff-removed-bg", "text-diff-removed-fg");
    expect(within(diffTable).getByText("accept").closest("td")).toHaveClass("bg-diff-added-bg", "text-diff-added-fg");
    expect(within(diffTable).getAllByRole("button", { name: "Copy before value" }).length).toBeGreaterThanOrEqual(2);
    expect(within(diffTable).getAllByRole("button", { name: "Copy after value" }).length).toBeGreaterThanOrEqual(2);

    const rawRow = within(table)
      .getAllByRole("row")
      .find((row) => within(row).queryByText("system.interface"));
    await user.click(within(rawRow!).getByRole("button", { name: "Show row details" }));
    const panels = within(desktopTable).getAllByTestId("config-diff-panel");
    const rawPanel = panels.find((panel) => within(panel).queryByText(/edit "wan1"/));
    expect(rawPanel).toBeDefined();
    expect(within(rawPanel!).getByText("Raw fallback")).toBeVisible();
    expect(within(rawPanel!).getByText(/edit "wan1"/)).toBeVisible();
    expect(within(rawPanel!).getByText("config system interface")).toBeVisible();
    expect(
      within(rawPanel!).getByRole("button", { name: "Copy raw cfgattr payload" }),
    ).toBeVisible();
    expect(
      within(rawPanel!).getByRole("button", { name: "Copy CLI command" }),
    ).toBeVisible();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("renders a unified stacked diff below 1024px", async () => {
    const user = userEvent.setup();
    mockViewportWidth(390);
    renderConfigAudit();
    await screen.findByRole("table", { name: "Configuration changes" });
    const mobileList = screen.getByTestId("data-table-mobile");
    const firstCard = within(mobileList).getAllByRole("listitem")[0]!;
    await user.click(within(firstCard).getByRole("button", { name: "Row details" }));
    expect(within(firstCard).getAllByText("- Before").length).toBeGreaterThanOrEqual(2);
    expect(within(firstCard).getAllByText("+ After").length).toBeGreaterThanOrEqual(2);
    expect(within(firstCard).queryByRole("table")).not.toBeInTheDocument();
    expect(within(firstCard).getByText("deny").closest("div")).toBeTruthy();
    expect(
      within(firstCard).getByRole("list", { name: "Unified configuration diff" }),
    ).toBeVisible();
  });

  it("shows loading skeleton, empty state with range action, timeout error details and retry", async () => {
    const user = userEvent.setup();
    let mode: "delay" | "empty" | "error" | "success" = "delay";
    server.use(
      http.get("*/api/v1/system/config-audit", async ({ request }) => {
        if (mode === "delay") {
          await delay(100);
          return HttpResponse.json({ data: configAuditFixture() });
        }
        if (mode === "empty") {
          const url = new URL(request.url);
          const from = new Date(url.searchParams.get("from") ?? 0).getTime();
          const to = new Date(url.searchParams.get("to") ?? 0).getTime();
          const isShort = Number.isFinite(from) && Number.isFinite(to) && to - from < 60 * 60 * 1000;
          return HttpResponse.json({ data: isShort ? [] : configAuditFixture() });
        }
        if (mode === "error") {
          return apiError("clickhouse_timeout", "context deadline exceeded", 504);
        }
        return HttpResponse.json({ data: configAuditFixture() });
      }),
    );
    const first = renderConfigAudit("/system/config-audit?range=6h&view=eng");
    expect(await screen.findByRole("status", { name: "Loading table" })).toBeVisible();
    expect(await screen.findByRole("table", { name: "Configuration changes" })).toBeVisible();
    first.unmount();

    mode = "empty";
    renderConfigAudit("/system/config-audit?range=15m&view=eng");
    expect(await screen.findByText(/no configuration changes matched/i)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Expand to last 24 hours" }));
    expect(locationSearch().get("range")).toBe("24h");
    expect(await screen.findByRole("table", { name: "Configuration changes" })).toBeVisible();

    mode = "error";
    renderConfigAudit("/system/config-audit?range=6h&view=eng");
    const results = screen.getAllByRole("region", { name: "Config audit results" }).at(-1)!;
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
    mode = "success";
    await user.click(within(results).getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(within(results).queryByText("The query took too long")).not.toBeInTheDocument(),
    );
  });

  it("paginates with the offset/limit contract", async () => {
    const user = userEvent.setup();
    mockViewportWidth(1440);
    const offsets: string[] = [];
    const manyRows = Array.from({ length: 50 }, (_, index) => ({
      ...configAuditFixture()[0]!,
      ts: `2026-12-18T08:${String(index % 60).padStart(2, "0")}:00.000Z`,
      logid: `01000446${String(index).padStart(2, "0")}`,
      cfgobj: `object-${index}`,
    }));
    server.use(
      http.get("*/api/v1/system/config-audit", ({ request }) => {
        const params = new URL(request.url).searchParams;
        const offset = params.get("offset") ?? "0";
        offsets.push(offset);
        return HttpResponse.json({ data: offset === "50" ? [configAuditFixture()[0]] : manyRows });
      }),
    );
    renderConfigAudit();
    await screen.findByRole("table", { name: "Configuration changes" });
    expect(screen.getByText(/Page 1 · 50 rows \(limit 50\)/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(offsets).toContain("50"));
    expect(screen.getByText(/Page 2 · 1 rows \(limit 50\)/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("validates strict IPv4 helper", () => {
    expect(validateAdminIp("10.10.1.50")).toEqual({ ok: true, value: "10.10.1.50" });
    expect(validateAdminIp("")).toEqual({ ok: true, value: "" });
    expect(validateAdminIp("999.1.1.1").ok).toBe(false);
    expect(validateAdminIp("10.0.0.01").ok).toBe(false);
    expect(validateAdminIp("2001:db8::1").ok).toBe(false);
  });
});
