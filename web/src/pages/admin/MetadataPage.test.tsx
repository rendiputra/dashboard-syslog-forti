import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { ToastProvider, Toaster } from "@/components/ui/toast";
import { MetadataPage, validateInterfaceInput, validateSiteInput } from "./MetadataPage";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import {
  haGroupsFixture,
  interfacesFixture,
  sitesFixture,
} from "@/test/msw/fixtures";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

function renderMetadata() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  return render(
    <ToastProvider>
      <QueryClientProvider client={queryClient}>
        <MetadataPage />
        <Toaster />
      </QueryClientProvider>
    </ToastProvider>,
  );
}

describe("MetadataPage", () => {
  beforeAll(() => {
    startMockServer();
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    stopMockServer();
  });

  it("uses accessible Radix tabs with keyboard navigation and renders all metadata categories", async () => {
    const user = userEvent.setup();
    const { container } = renderMetadata();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Network metadata" }),
    ).toBeVisible();
    const tablist = screen.getByRole("tablist", { name: "Metadata categories" });
    const sitesTab = within(tablist).getByRole("tab", { name: "Sites" });
    const haTab = within(tablist).getByRole("tab", { name: "HA groups" });
    const devicesTab = within(tablist).getByRole("tab", { name: "Devices" });
    const interfacesTab = within(tablist).getByRole("tab", { name: "Interfaces / WAN" });
    expect(sitesTab).toHaveAttribute("aria-selected", "true");

    const sitesTable = await screen.findByRole("table", { name: "Sites" });
    expect(within(sitesTable).getByText("Jakarta")).toBeVisible();
    expect(within(sitesTable).getByText("Surabaya")).toBeVisible();
    expect(within(sitesTable).getAllByText("Active").length).toBeGreaterThan(0);

    sitesTab.focus();
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(haTab).toHaveAttribute("aria-selected", "true"));
    expect(sitesTab).toHaveAttribute("aria-selected", "false");
    const haTable = await screen.findByRole("table", { name: "HA groups" });
    expect(within(haTable).getByText("HQ-HA")).toBeVisible();

    await user.click(devicesTab);
    expect(devicesTab).toHaveAttribute("aria-selected", "true");
    const devicesTable = await screen.findByRole("table", { name: "Devices" });
    expect(within(devicesTable).getAllByText("Jakarta HQ").length).toBeGreaterThan(0);
    expect(within(devicesTable).getAllByText("Active in ClickHouse").length).toBeGreaterThan(0);
    expect(
      within(devicesTable)
        .getAllByText("Active in ClickHouse")[0]
        ?.parentElement?.querySelector("svg"),
    ).toBeInTheDocument();

    await user.click(interfacesTab);
    expect(interfacesTab).toHaveAttribute("aria-selected", "true");
    const interfacesTable = await screen.findByRole("table", { name: "Interface capacities" });
    expect(within(interfacesTable).getByText("Jakarta HQ — Primary ISP")).toBeVisible();
    expect(within(interfacesTable).getAllByText("1,000 Mbps").length).toBeGreaterThan(0);

    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("shows loading, empty and error states for metadata tables", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("*/api/v1/metadata/sites", async () => {
        await delay(120);
        return HttpResponse.json({ data: sitesFixture });
      }),
    );
    const first = renderMetadata();
    expect(await screen.findByRole("status", { name: "Loading table" })).toBeVisible();
    expect(await screen.findByRole("table", { name: "Sites" })).toBeVisible();
    first.unmount();

    let allowSuccess = false;
    server.use(
      http.get("*/api/v1/metadata/sites", () =>
        allowSuccess
          ? HttpResponse.json({ data: sitesFixture })
          : apiError("clickhouse_timeout", "context deadline exceeded", 504),
      ),
    );
    renderMetadata();
    expect(await screen.findByText("The query took too long")).toBeVisible();
    expect(
      screen.getByText("This query is too large. Try a shorter time range or add a filter."),
    ).toBeVisible();
    const details = document.querySelector("details");
    expect(details).not.toHaveAttribute("open");
    await user.click(screen.getByText("Technical details"));
    expect(details).toHaveAttribute("open");
    allowSuccess = true;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table", { name: "Sites" })).toBeVisible();
  });

  it("shows an empty state when no sites exist and opens the create dialog from it", async () => {
    const user = userEvent.setup();
    server.use(http.get("*/api/v1/metadata/sites", () => HttpResponse.json({ data: [] })));
    renderMetadata();
    expect(await screen.findByText(/No sites exist yet/i)).toBeVisible();
    const createButtons = await screen.findAllByRole("button", { name: "Create site" });
    expect(createButtons.length).toBeGreaterThanOrEqual(2);
    await user.click(createButtons[0]!);
    expect(await screen.findByRole("dialog", { name: "Create site" })).toBeVisible();
  });

  it("creates, validates, edits and error-safely deletes sites with toasts", async () => {
    const user = userEvent.setup();
    let createdBody: Record<string, unknown> | null = null;
    let updatedBody: Record<string, unknown> | null = null;
    let failCreate = false;
    let failDelete = true;
    let deleteCalls = 0;

    server.use(
      http.post("*/api/v1/metadata/sites", async ({ request }) => {
        createdBody = (await request.json()) as Record<string, unknown>;
        if (failCreate) return apiError("conflict", "duplicate code", 409);
        return HttpResponse.json({ data: { id: 99, ...createdBody } }, { status: 201 });
      }),
      http.put("*/api/v1/metadata/sites/1", async ({ request }) => {
        updatedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ data: { id: 1, ...updatedBody } });
      }),
      http.delete("*/api/v1/metadata/sites/2", () => {
        deleteCalls += 1;
        if (failDelete) return apiError("internal", "delete failed", 500);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderMetadata();
    const sitesTable = await screen.findByRole("table", { name: "Sites" });

    await user.click(screen.getByRole("button", { name: "Create site" }));
    const dialog = await screen.findByRole("dialog", { name: "Create site" });
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Site code is required.");
    expect(within(dialog).getByLabelText("Code")).toHaveAttribute("aria-invalid", "true");

    await user.type(within(dialog).getByLabelText("Code"), "MDN");
    await user.type(within(dialog).getByLabelText("Name"), "Medan");
    fireEvent.change(within(dialog).getByLabelText("Timezone"), {
      target: { value: "Asia/Jakarta" },
    });
    failCreate = true;
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "A record with the same identifier already exists.",
    );
    expect(await screen.findByText("Couldn't save site")).toBeVisible();
    expect(screen.getByRole("dialog", { name: "Create site" })).toBeVisible();

    failCreate = false;
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(createdBody).not.toBeNull());
    expect(createdBody).toEqual({
      code: "MDN",
      name: "Medan",
      timezone: "Asia/Jakarta",
      is_active: true,
    });
    expect(await screen.findByText("Site created")).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Create site" })).not.toBeInTheDocument(),
    );

    await user.click(within(sitesTable).getByRole("button", { name: "Edit site Jakarta" }));
    const editDialog = await screen.findByRole("dialog", { name: "Edit site" });
    const nameInput = within(editDialog).getByLabelText("Name");
    await user.clear(nameInput);
    await user.type(nameInput, "Jakarta HQ");
    await user.click(within(editDialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(updatedBody).not.toBeNull());
    expect(updatedBody).toMatchObject({ code: "JKT", name: "Jakarta HQ", is_active: true });
    expect(await screen.findByText("Site updated")).toBeVisible();

    await user.click(within(sitesTable).getByRole("button", { name: "Delete site Surabaya" }));
    const deleteDialog = await screen.findByRole("dialog", { name: "Delete site?" });
    await user.click(within(deleteDialog).getByRole("button", { name: "Delete site" }));
    expect(await within(deleteDialog).findByRole("alert")).toHaveTextContent(
      "Couldn't delete the site. Try again.",
    );
    expect(await screen.findByText("Couldn't delete site")).toBeVisible();
    expect(screen.getByRole("dialog", { name: "Delete site?" })).toBeVisible();

    failDelete = false;
    await user.click(within(deleteDialog).getByRole("button", { name: "Delete site" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Delete site?" })).not.toBeInTheDocument(),
    );
    expect(deleteCalls).toBe(2);
    expect(await screen.findByText("Site deleted")).toBeVisible();
  });

  it("creates an HA group and upserts/deletes devices and interfaces with exact payloads", async () => {
    const user = userEvent.setup();
    let haBody: Record<string, unknown> | null = null;
    let deviceBody: Record<string, unknown> | null = null;
    let interfaceBody: Record<string, unknown> | null = null;
    let deletedDeviceUrl = "";
    let deletedInterfaceUrl = "";

    server.use(
      http.post("*/api/v1/metadata/ha-groups", async ({ request }) => {
        haBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ data: { id: 99, ...haBody } }, { status: 201 });
      }),
      http.get("*/api/v1/metadata/ha-groups", () => HttpResponse.json({ data: haGroupsFixture() })),
      http.put("*/api/v1/metadata/devices", async ({ request }) => {
        deviceBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ data: deviceBody });
      }),
      http.delete("*/api/v1/metadata/devices", ({ request }) => {
        deletedDeviceUrl = request.url;
        return new HttpResponse(null, { status: 204 });
      }),
      http.put("*/api/v1/metadata/interfaces", async ({ request }) => {
        interfaceBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ data: interfaceBody });
      }),
      http.delete("*/api/v1/metadata/interfaces", ({ request }) => {
        deletedInterfaceUrl = request.url;
        return new HttpResponse(null, { status: 204 });
      }),
      http.get("*/api/v1/metadata/interfaces", () =>
        HttpResponse.json({ data: interfacesFixture() }),
      ),
    );

    renderMetadata();
    const tablist = screen.getByRole("tablist", { name: "Metadata categories" });
    await user.click(within(tablist).getByRole("tab", { name: "HA groups" }));
    await screen.findByRole("table", { name: "HA groups" });
    await user.click(screen.getByRole("button", { name: "Create HA group" }));
    const haDialog = await screen.findByRole("dialog", { name: "Create HA group" });
    await user.click(within(haDialog).getByRole("button", { name: "Save changes" }));
    expect(await within(haDialog).findByRole("alert")).toHaveTextContent(
      "Site and name are required.",
    );
    await user.click(within(haDialog).getByRole("combobox", { name: "Site" }));
    await user.click(await screen.findByRole("option", { name: "Jakarta (JKT)" }));
    await user.type(within(haDialog).getByLabelText("Name"), "JKT-HA");
    await user.click(within(haDialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(haBody).not.toBeNull());
    expect(haBody).toEqual({ site_id: 1, name: "JKT-HA" });
    expect(await screen.findByText("HA group created")).toBeVisible();

    await user.click(within(tablist).getByRole("tab", { name: "Devices" }));
    const devicesTable = await screen.findByRole("table", { name: "Devices" });
    await user.click(
      within(devicesTable).getByRole("button", { name: "Edit device mapping FGT-01/root" }),
    );
    const deviceDialog = await screen.findByRole("dialog", { name: "Edit device mapping" });
    fireEvent.change(within(deviceDialog).getByLabelText("Executive label"), {
      target: { value: "Jakarta Core" },
    });
    await user.click(within(deviceDialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(deviceBody).not.toBeNull());
    expect(deviceBody).toEqual({
      devid: "FGT-01",
      vd: "root",
      site_id: 1,
      executive_label: "Jakarta Core",
    });
    expect(await screen.findByText("Device mapping updated")).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Edit device mapping" })).not.toBeInTheDocument(),
    );

    await user.click(
      within(devicesTable).getByRole("button", { name: "Delete device mapping FGT-01/vdom2" }),
    );
    const deviceDeleteDialog = await screen.findByRole("dialog", {
      name: "Delete device mapping?",
    });
    await user.click(
      within(deviceDeleteDialog).getByRole("button", { name: "Delete device mapping" }),
    );
    await waitFor(() => expect(deletedDeviceUrl).not.toBe(""));
    expect(new URL(deletedDeviceUrl).searchParams.get("devid")).toBe("FGT-01");
    expect(new URL(deletedDeviceUrl).searchParams.get("vd")).toBe("vdom2");
    expect(await screen.findByText("Device mapping deleted")).toBeVisible();

    await user.click(within(tablist).getByRole("tab", { name: "Interfaces / WAN" }));
    const interfaceTable = await screen.findByRole("table", { name: "Interface capacities" });
    await user.click(screen.getByRole("button", { name: "Create capacity" }));
    const ifaceDialog = await screen.findByRole("dialog", { name: "Create interface capacity" });
    await user.type(within(ifaceDialog).getByLabelText("DevID"), "FGT-02");
    await user.type(within(ifaceDialog).getByLabelText("Interface"), "wan2");
    fireEvent.change(within(ifaceDialog).getByLabelText("Capacity (Mbps)"), {
      target: { value: "500" },
    });
    await user.click(within(ifaceDialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(interfaceBody).not.toBeNull());
    expect(interfaceBody).toMatchObject({
      devid: "FGT-02",
      vd: "root",
      interface_name: "wan2",
      capacity_mbps: 500,
      is_wan: true,
    });
    expect(await screen.findByText("Interface capacity created")).toBeVisible();
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Create interface capacity" }),
      ).not.toBeInTheDocument(),
    );

    await user.click(within(interfaceTable).getByRole("button", { name: "Delete capacity wan1" }));
    const ifaceDeleteDialog = await screen.findByRole("dialog", {
      name: "Delete interface capacity?",
    });
    await user.click(
      within(ifaceDeleteDialog).getByRole("button", { name: "Delete capacity" }),
    );
    await waitFor(() => expect(deletedInterfaceUrl).not.toBe(""));
    expect(new URL(deletedInterfaceUrl).searchParams.get("interface_name")).toBe("wan1");
    expect(await screen.findByText("Interface capacity deleted")).toBeVisible();
  });

  it("keeps exported validators with English messages", () => {
    expect(validateSiteInput({ code: "", name: "x", timezone: "UTC" })).toBe(
      "Site code is required.",
    );
    expect(validateSiteInput({ code: "JKT", name: "", timezone: "UTC" })).toBe(
      "Site name is required.",
    );
    expect(validateSiteInput({ code: "JKT", name: "Jakarta", timezone: "" })).toBe(
      "Timezone is required.",
    );
    expect(validateSiteInput({ code: "JKT", name: "Jakarta", timezone: "Asia/Jakarta" })).toBeNull();
    expect(
      validateInterfaceInput({ devid: "", vd: "root", interface_name: "wan1", capacity_mbps: 100 }),
    ).toBe("DevID is required.");
    expect(
      validateInterfaceInput({ devid: "FGT", vd: "", interface_name: "wan1", capacity_mbps: 100 }),
    ).toBe("VDOM is required.");
    expect(
      validateInterfaceInput({
        devid: "FGT",
        vd: "root",
        interface_name: "",
        capacity_mbps: 100,
      }),
    ).toBe("Interface name is required.");
    expect(
      validateInterfaceInput({
        devid: "FGT",
        vd: "root",
        interface_name: "wan1",
        capacity_mbps: 0,
      }),
    ).toBe("Capacity must be greater than 0.");
    expect(
      validateInterfaceInput({
        devid: "FGT",
        vd: "root",
        interface_name: "wan1",
        capacity_mbps: 100,
      }),
    ).toBeNull();
  });
});
