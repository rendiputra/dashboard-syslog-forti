import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { ToastProvider, Toaster } from "@/components/ui/toast";
import { AlertsPage, validateAlertInput } from "./AlertsPage";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import { alertRulesFixture } from "@/test/msw/fixtures";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

function AuthGate({ children }: { children: ReactNode }) {
  const { ready, user } = useAuth();
  if (!ready || !user) return <div>Loading session</div>;
  return <>{children}</>;
}

function renderAlerts(token = "token-admin") {
  sessionStorage.setItem("fgt-token", token);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  return render(
    <ToastProvider>
      <AuthProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/alerts"]}>
            <Routes>
              <Route
                path="/alerts"
                element={
                  <AuthGate>
                    <AlertsPage />
                  </AuthGate>
                }
              />
            </Routes>
          </MemoryRouter>
          <Toaster />
        </QueryClientProvider>
      </AuthProvider>
    </ToastProvider>,
  );
}

describe("AlertsPage", () => {
  beforeAll(() => {
    startMockServer();
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    stopMockServer();
  });

  it("renders alert rules with SeverityBadge/StatusBadge and actions for admin", async () => {
    const { container } = renderAlerts();
    expect(await screen.findByRole("heading", { level: 1, name: "Alert rules" })).toBeVisible();
    const table = await screen.findByRole("table", { name: "Alert rules" });
    expect(within(table).getByText("UTM high spike")).toBeVisible();
    expect(within(table).getByText("VPN brute force")).toBeVisible();
    expect(within(table).getByText("Warning")).toBeVisible();
    expect(within(table).getByText("Critical")).toBeVisible();
    expect(within(table).getByText("Warning").parentElement?.querySelector("svg")).toBeInTheDocument();
    expect(within(table).getByText("Enabled")).toBeVisible();
    expect(within(table).getByText("Disabled")).toBeVisible();
    expect(within(table).getByText("Enabled").parentElement?.querySelector("svg")).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: "Disable alert rule UTM high spike" })).toBeVisible();
    expect(within(table).getByRole("button", { name: "Edit alert rule UTM high spike" })).toBeVisible();
    expect(within(table).getByRole("button", { name: "Delete alert rule VPN brute force" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Create alert rule" })).toBeVisible();
    expect(screen.queryByText(/Aktif|Nonaktif|Simpan|Hapus/i)).not.toBeInTheDocument();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("is read-only for the executive role", async () => {
    renderAlerts("token-executive");
    expect(await screen.findByRole("heading", { level: 1, name: "Alert rules" })).toBeVisible();
    expect(await screen.findByText(/Read-only view of alert rules/i)).toBeVisible();
    const table = await screen.findByRole("table", { name: "Alert rules" });
    expect(within(table).getByText("UTM high spike")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create alert rule" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit alert rule/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete alert rule/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /alert rule UTM/i })).not.toBeInTheDocument();
  });

  it("toggles a rule using the full PUT payload contract and shows a success toast", async () => {
    const user = userEvent.setup();
    let capturedBody: Record<string, unknown> | null = null;
    server.use(
      http.put("*/api/v1/alerts/rules/1", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ data: { ...alertRulesFixture()[0], ...capturedBody } });
      }),
    );
    renderAlerts();
    const table = await screen.findByRole("table", { name: "Alert rules" });
    await user.click(within(table).getByRole("button", { name: "Disable alert rule UTM high spike" }));
    await waitFor(() => expect(capturedBody).not.toBeNull());
    expect(capturedBody).toEqual({
      name: "UTM high spike",
      module: "security",
      condition: { threshold: 10, severity: "high" },
      severity: "warning",
      is_enabled: false,
    });
    expect(await screen.findByText("Alert rule disabled")).toBeVisible();
  });

  it("validates create/edit forms, saves with JSON object condition and reports mutation errors via toast", async () => {
    const user = userEvent.setup();
    let createdBody: Record<string, unknown> | null = null;
    server.use(
      http.post("*/api/v1/alerts/rules", async ({ request }) => {
        createdBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ data: { id: 99, ...createdBody } }, { status: 201 });
      }),
      http.put("*/api/v1/alerts/rules/1", () => apiError("conflict", "duplicate rule", 409)),
    );
    renderAlerts();
    await screen.findByRole("table", { name: "Alert rules" });
    await user.click(screen.getByRole("button", { name: "Create alert rule" }));
    const dialog = await screen.findByRole("dialog", { name: "Create alert rule" });
    await user.click(within(dialog).getByRole("button", { name: "Save rule" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Name is required.");
    expect(within(dialog).getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");

    await user.type(within(dialog).getByLabelText("Name"), "DNS anomaly");
    await user.type(within(dialog).getByLabelText("Module"), "security");
    const condition = within(dialog).getByLabelText("Condition (JSON object)");
    fireEvent.change(condition, { target: { value: "[]" } });
    await user.click(within(dialog).getByRole("button", { name: "Save rule" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Condition must be a JSON object.");

    fireEvent.change(condition, { target: { value: '{"threshold": 5' } });
    await user.click(within(dialog).getByRole("button", { name: "Save rule" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/valid JSON/i);

    fireEvent.change(condition, { target: { value: '{"threshold":5}' } });
    await user.click(within(dialog).getByLabelText("Severity"));
    await user.click(await screen.findByRole("option", { name: "Critical" }));
    await user.click(within(dialog).getByRole("button", { name: "Save rule" }));
    await waitFor(() => expect(createdBody).not.toBeNull());
    expect(createdBody).toMatchObject({
      name: "DNS anomaly",
      module: "security",
      condition: { threshold: 5 },
      severity: "critical",
      is_enabled: true,
    });
    expect(await screen.findByText("Alert rule created")).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Create alert rule" })).not.toBeInTheDocument(),
    );

    const table = screen.getByRole("table", { name: "Alert rules" });
    await user.click(within(table).getByRole("button", { name: "Edit alert rule UTM high spike" }));
    const editDialog = await screen.findByRole("dialog", { name: "Edit alert rule" });
    await user.click(within(editDialog).getByRole("button", { name: "Save rule" }));
    expect(await within(editDialog).findByRole("alert")).toHaveTextContent(
      "A record with the same identifier already exists.",
    );
    expect(await screen.findByText("Couldn't save alert rule")).toBeVisible();
    expect(screen.getByRole("dialog", { name: "Edit alert rule" })).toBeVisible();
    expect(within(editDialog).getByRole("button", { name: "Save rule" })).toBeEnabled();
  });

  it("is error-safe when delete is rejected and closes on successful delete", async () => {
    const user = userEvent.setup();
    let failDelete = true;
    let deleteCalls = 0;
    server.use(
      http.delete("*/api/v1/alerts/rules/2", () => {
        deleteCalls += 1;
        if (failDelete) return apiError("internal", "delete failed", 500);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderAlerts();
    const table = await screen.findByRole("table", { name: "Alert rules" });
    await user.click(within(table).getByRole("button", { name: "Delete alert rule VPN brute force" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete alert rule?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete alert rule" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Couldn't delete the alert rule. Try again.",
    );
    expect(await screen.findByText("Couldn't delete alert rule")).toBeVisible();
    expect(screen.getByRole("dialog", { name: "Delete alert rule?" })).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Delete alert rule" })).toBeEnabled();

    failDelete = false;
    await user.click(within(dialog).getByRole("button", { name: "Delete alert rule" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Delete alert rule?" })).not.toBeInTheDocument(),
    );
    expect(deleteCalls).toBe(2);
    expect(await screen.findByText("Alert rule deleted")).toBeVisible();
  });

  it("shows loading, empty and error states with retry", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("*/api/v1/alerts/rules", async () => {
        await delay(120);
        return HttpResponse.json({ data: alertRulesFixture() });
      }),
    );
    const first = renderAlerts();
    expect(await screen.findByRole("status", { name: "Loading table" })).toBeVisible();
    expect(await screen.findByRole("table", { name: "Alert rules" })).toBeVisible();
    first.unmount();

    server.use(
      http.get("*/api/v1/alerts/rules", () => HttpResponse.json({ data: [] })),
    );
    const second = renderAlerts();
    expect(await screen.findByText(/No alert rules exist yet/i)).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Create alert rule" }).length).toBeGreaterThanOrEqual(2);
    second.unmount();

    let allowSuccess = false;
    server.use(
      http.get("*/api/v1/alerts/rules", () =>
        allowSuccess
          ? HttpResponse.json({ data: alertRulesFixture() })
          : apiError("clickhouse_timeout", "context deadline exceeded", 504),
      ),
    );
    renderAlerts();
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
    expect(await screen.findByRole("table", { name: "Alert rules" })).toBeVisible();
  });

  it("validates alert input helper messages", () => {
    expect(validateAlertInput({ name: "", module: "m", severity: "warning", conditionText: "{}" })).toBe(
      "Name is required.",
    );
    expect(validateAlertInput({ name: "n", module: "m", severity: "bad", conditionText: "{}" })).toMatch(
      /Severity must be/i,
    );
    expect(validateAlertInput({ name: "n", module: "m", severity: "warning", conditionText: "[]" })).toBe(
      "Condition must be a JSON object.",
    );
    expect(validateAlertInput({ name: "n", module: "m", severity: "warning", conditionText: "{" })).toBe(
      "Condition is not valid JSON.",
    );
    expect(validateAlertInput({ name: "n", module: "m", severity: "warning", conditionText: '{"a":1}' })).toBeNull();
  });
});
