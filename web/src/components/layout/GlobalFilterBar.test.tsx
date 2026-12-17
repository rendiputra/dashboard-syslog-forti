import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/client";
import { GlobalFilterBar } from "./GlobalFilterBar";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

const originalMatchMedia = window.matchMedia;

function mockViewport(width: number) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => {
      const min = /min-width:\s*(\d+)px/.exec(query);
      const max = /max-width:\s*(\d+)px/.exec(query);
      const matches =
        (!min || width >= Number(min[1])) && (!max || width <= Number(max[1]));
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

const SITES = [
  { id: 1, code: "JKT", name: "Jakarta", timezone: "Asia/Jakarta", is_active: true, created_at: "", updated_at: "" },
  { id: 2, code: "SBY", name: "Surabaya", timezone: "Asia/Jakarta", is_active: true, created_at: "", updated_at: "" },
];

const DEVICES = [
  { devid: "FGT-01", vd: "root", site_id: 1, executive_label: "Jakarta HQ", active_in_clickhouse: true, created_at: "", updated_at: "" },
  { devid: "FGT-01", vd: "vdom2", site_id: 1, executive_label: "Jakarta HQ", active_in_clickhouse: true, created_at: "", updated_at: "" },
  { devid: "FGT-02", vd: "root", site_id: 2, executive_label: "Surabaya DC", active_in_clickhouse: true, created_at: "", updated_at: "" },
];

function mockMetadataApi() {
  vi.spyOn(api, "get").mockImplementation((path: string) => {
    if (path === "/metadata/sites") return Promise.resolve(SITES as never);
    if (path === "/metadata/devices") return Promise.resolve(DEVICES as never);
    return Promise.resolve([] as never);
  });
}

function LocationEcho() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderFilterBar(path: string) {
  mockMetadataApi();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <LocationEcho />
        <GlobalFilterBar />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("GlobalFilterBar", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    if (originalMatchMedia) {
      Object.defineProperty(window, "matchMedia", { writable: true, configurable: true, value: originalMatchMedia });
    } else {
      Reflect.deleteProperty(window, "matchMedia");
    }
  });

  it("desktop: shows inline controls, real LastUpdated, More filters disclosure and refreshed data", async () => {
    mockViewport(1440);
    const { container } = renderFilterBar("/traffic?view=eng");
    expect(await screen.findByText(/Last updated:/)).toBeVisible();
    await waitFor(() => expect(screen.queryByText("Not updated yet")).not.toBeInTheDocument());
    expect(screen.getByRole("combobox", { name: "Time range" })).toHaveTextContent("Last 24 hours");
    expect(screen.getByRole("combobox", { name: "Device" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh data now" })).toBeEnabled();

    const more = screen.getByRole("button", { name: "More filters" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await userEvent.setup().click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText(/Filters the device list by site/i)).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Site" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "VDOM" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Auto-refresh" })).toBeInTheDocument();
    expect(screen.getByLabelText("From")).toBeInTheDocument();
    expect(screen.getByLabelText("To")).toBeInTheDocument();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("scopes and deduplicates Device options by the selected site", async () => {
    mockViewport(1440);
    const user = userEvent.setup();
    renderFilterBar("/traffic?site=Jakarta&view=eng");

    await user.click(screen.getByRole("button", { name: "More filters" }));
    expect(screen.getByRole("combobox", { name: "Site" })).toHaveTextContent("Jakarta (JKT)");
    await user.click(screen.getByRole("combobox", { name: "Device" }));

    const option = await screen.findByRole("option", { name: /Jakarta HQ \(FGT-01\)/i });
    expect(option).toBeInTheDocument();
    expect(screen.getAllByRole("option", { name: /FGT-01/ })).toHaveLength(1);
    expect(screen.queryByRole("option", { name: /Surabaya DC/i })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "All devices" })).toBeInTheDocument();
  });

  it("shows removable chips and cascading reset removes dependent params", async () => {
    mockViewport(1440);
    const user = userEvent.setup();
    renderFilterBar("/traffic?range=6h&site=Jakarta&devid=FGT-01&vd=root&refresh=60&view=eng");

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove Site: Jakarta filter" })).toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: "Remove Device: FGT-01 filter" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove VDOM: root filter" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Auto-refresh: 60s filter" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove Site: Jakarta filter" }));
    await waitFor(() => {
      const search = screen.getByTestId("location").textContent ?? "";
      expect(search).toContain("range=6h");
      expect(search).toContain("refresh=60");
      expect(search).not.toContain("site=");
      expect(search).not.toContain("devid=");
      expect(search).not.toContain("vd=");
    });
    expect(screen.queryByRole("button", { name: "Remove Device: FGT-01 filter" })).not.toBeInTheDocument();
  });

  it("mobile: Filters sheet opens and applies a custom range to the URL", async () => {
    mockViewport(360);
    const user = userEvent.setup();
    renderFilterBar("/traffic?range=6h&view=eng");

    expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Time range" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Last 6 hours filter" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh data now" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Filters" }));
    const dialog = await screen.findByRole("dialog", { name: "Filters" });
    expect(within(dialog).getByRole("combobox", { name: "Time range" })).toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: "Site" })).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("From"), { target: { value: "2026-12-16T10:00" } });
    fireEvent.change(within(dialog).getByLabelText("To"), { target: { value: "2026-12-16T12:00" } });
    await user.click(within(dialog).getByRole("button", { name: "Apply range" }));
    await waitFor(() => {
      const search = screen.getByTestId("location").textContent ?? "";
      expect(search).toContain("from=2026-12-16T");
      expect(search).toContain("to=2026-12-16T");
      expect(search).not.toContain("range=");
    });
    expect(screen.getByRole("button", { name: "Remove Custom range filter" })).toBeInTheDocument();
  });

  it("tablet: compact inline bar plus More filters sheet", async () => {
    mockViewport(768);
    const user = userEvent.setup();
    renderFilterBar("/traffic?view=eng");
    expect(screen.getByRole("combobox", { name: "Time range" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Device" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh data now" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Site" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "More filters" }));
    const dialog = await screen.findByRole("dialog", { name: "More filters" });
    expect(within(dialog).getByRole("combobox", { name: "Site" })).toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: "VDOM" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Apply range" })).toBeInTheDocument();
  });
});
