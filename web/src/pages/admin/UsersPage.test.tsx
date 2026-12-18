import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { ToastProvider, Toaster } from "@/components/ui/toast";
import { UsersPage, validateUserForm } from "./UsersPage";
import { server, startMockServer, stopMockServer, apiError } from "@/test/msw/server";
import { adminUsersFixture } from "@/test/msw/fixtures";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

function AuthGate({ children }: { children: ReactNode }) {
  const { ready, user } = useAuth();
  if (!ready || !user) return <div>Loading session</div>;
  return <>{children}</>;
}

function renderUsers(token = "token-admin") {
  sessionStorage.setItem("fgt-token", token);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  return render(
    <ToastProvider>
      <AuthProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/admin/users"]}>
            <Routes>
              <Route
                path="/admin/users"
                element={
                  <AuthGate>
                    <UsersPage />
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

describe("UsersPage", () => {
  beforeAll(() => {
    startMockServer();
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    stopMockServer();
  });

  it("renders readable role labels, status badges and no password/hash fields", async () => {
    const { container } = renderUsers();
    expect(
      await screen.findByRole("heading", { level: 1, name: "User management" }),
    ).toBeVisible();
    const table = await screen.findByRole("table", { name: "Users" });
    expect(within(table).getByText("admin")).toBeVisible();
    expect(within(table).getByText("engineer")).toBeVisible();
    expect(within(table).getByText("Administrator")).toBeVisible();
    expect(within(table).getByText("Network engineer")).toBeVisible();
    expect(within(table).getByText("Executive")).toBeVisible();
    expect(within(table).queryByText("network_engineer")).not.toBeInTheDocument();
    expect(within(table).getAllByText("Active").length).toBeGreaterThan(0);
    expect(within(table).getByText("Inactive")).toBeVisible();
    expect(
      within(table).getByText("Inactive").parentElement?.querySelector("svg"),
    ).toBeInTheDocument();
    expect(within(table).queryByText(/password|hash/i)).not.toBeInTheDocument();
    expect(within(table).getByRole("button", { name: "Edit user admin" })).toBeVisible();
    expect(within(table).getByRole("button", { name: "Deactivate user admin" })).toBeVisible();
    expect(within(table).getByRole("button", { name: "Delete user executive" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Create user" })).toBeVisible();

    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("shows a read-only note for non-admin users without requesting the user list", async () => {
    let requests = 0;
    server.use(
      http.get("*/api/v1/admin/users", () => {
        requests += 1;
        return HttpResponse.json({ data: adminUsersFixture() });
      }),
    );
    renderUsers("token-engineer");
    expect(
      await screen.findByRole("heading", { level: 1, name: "User management" }),
    ).toBeVisible();
    expect(await screen.findByText(/available to administrators/i)).toBeVisible();
    expect(screen.queryByRole("table", { name: "Users" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create user" })).not.toBeInTheDocument();
    expect(requests).toBe(0);
  });

  it("validates and creates a user with the exact enum payload and error-safe toast", async () => {
    const user = userEvent.setup();
    let createdBody: Record<string, unknown> | null = null;
    let failCreate = true;
    server.use(
      http.post("*/api/v1/admin/users", async ({ request }) => {
        createdBody = (await request.json()) as Record<string, unknown>;
        if (failCreate) return apiError("conflict", "duplicate username", 409);
        return HttpResponse.json({ data: { id: 99, ...createdBody } }, { status: 201 });
      }),
    );
    renderUsers();
    await screen.findByRole("table", { name: "Users" });
    await user.click(screen.getByRole("button", { name: "Create user" }));
    const dialog = await screen.findByRole("dialog", { name: "Create user" });
    await user.click(within(dialog).getByRole("button", { name: "Save user" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Username is required.");
    expect(within(dialog).getByLabelText("Username")).toHaveAttribute("aria-invalid", "true");

    await user.type(within(dialog).getByLabelText("Username"), "newengineer");
    await user.click(within(dialog).getByRole("button", { name: "Save user" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Password is required for a new user.",
    );
    await user.type(within(dialog).getByLabelText("Password"), "short");
    await user.click(within(dialog).getByRole("button", { name: "Save user" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Password must be at least 8 characters.",
    );

    await user.clear(within(dialog).getByLabelText("Password"));
    await user.type(within(dialog).getByLabelText("Password"), "longenough1");
    await user.type(within(dialog).getByLabelText("Display name"), "New Engineer");
    await user.click(within(dialog).getByRole("combobox", { name: "Role" }));
    await user.click(await screen.findByRole("option", { name: "Network engineer" }));
    await user.click(within(dialog).getByRole("button", { name: "Save user" }));
    await waitFor(() => expect(createdBody).not.toBeNull());
    expect(createdBody).toEqual({
      username: "newengineer",
      password: "longenough1",
      role: "network_engineer",
      display_name: "New Engineer",
      is_active: true,
    });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "A record with the same identifier already exists.",
    );
    expect(await screen.findByText("Couldn't save user")).toBeVisible();
    expect(screen.getByRole("dialog", { name: "Create user" })).toBeVisible();

    failCreate = false;
    await user.click(within(dialog).getByRole("button", { name: "Save user" }));
    expect(await screen.findByText("User created")).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Create user" })).not.toBeInTheDocument(),
    );
  });

  it("edits a user without rendering passwords or hash; blank password is omitted from PUT", async () => {
    const user = userEvent.setup();
    const bodies: Array<{ id: string; body: Record<string, unknown> }> = [];
    server.use(
      http.put("*/api/v1/admin/users/:id", async ({ request, params }) => {
        const body = (await request.json()) as Record<string, unknown>;
        bodies.push({ id: String(params.id), body });
        return HttpResponse.json({ data: { ...adminUsersFixture()[1], ...body } });
      }),
    );
    renderUsers();
    const table = await screen.findByRole("table", { name: "Users" });
    await user.click(within(table).getByRole("button", { name: "Edit user engineer" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit user" });
    expect(within(dialog).getByLabelText("New password (leave blank to keep current)")).toHaveValue(
      "",
    );
    expect(within(dialog).getByRole("combobox", { name: "Role" })).toHaveTextContent(
      "Network engineer",
    );
    expect(within(dialog).queryByText(/password_hash|\$2[aby]\$/)).not.toBeInTheDocument();

    const displayName = within(dialog).getByLabelText("Display name");
    await user.clear(displayName);
    await user.type(displayName, "NOC Engineer");
    await user.click(within(dialog).getByRole("button", { name: "Save user" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]?.id).toBe("2");
    expect(bodies[0]?.body).toEqual({
      username: "engineer",
      role: "network_engineer",
      display_name: "NOC Engineer",
      is_active: true,
    });
    expect(bodies[0]?.body).not.toHaveProperty("password");
    expect(await screen.findByText("User updated")).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Edit user" })).not.toBeInTheDocument(),
    );

    await user.click(within(table).getByRole("button", { name: "Edit user engineer" }));
    const secondDialog = await screen.findByRole("dialog", { name: "Edit user" });
    await user.type(
      within(secondDialog).getByLabelText("New password (leave blank to keep current)"),
      "resetpass1",
    );
    await user.click(within(secondDialog).getByRole("button", { name: "Save user" }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]?.body).toMatchObject({ password: "resetpass1" });
  });

  it("confirms deactivate/activate with full PUT payload and handles rejected mutations safely", async () => {
    const user = userEvent.setup();
    const puts: Array<{ id: string; body: Record<string, unknown> }> = [];
    let failToggle = true;
    server.use(
      http.put("*/api/v1/admin/users/:id", async ({ request, params }) => {
        const body = (await request.json()) as Record<string, unknown>;
        puts.push({ id: String(params.id), body });
        if (failToggle) return apiError("internal", "update failed", 500);
        return HttpResponse.json({ data: { ...adminUsersFixture()[1], ...body } });
      }),
    );
    renderUsers();
    const table = await screen.findByRole("table", { name: "Users" });
    await user.click(within(table).getByRole("button", { name: "Deactivate user engineer" }));
    const dialog = await screen.findByRole("dialog", { name: "Deactivate user?" });
    expect(within(dialog).getByText(/will no longer be able to sign in/i)).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: "Deactivate user" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Couldn't update the user. Try again.",
    );
    expect(await screen.findByText("Couldn't update user")).toBeVisible();
    expect(screen.getByRole("dialog", { name: "Deactivate user?" })).toBeVisible();
    expect(puts[0]?.body).toEqual({
      username: "engineer",
      role: "network_engineer",
      display_name: "Network Engineer",
      is_active: false,
    });

    failToggle = false;
    await user.click(within(dialog).getByRole("button", { name: "Deactivate user" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Deactivate user?" })).not.toBeInTheDocument(),
    );
    expect(await screen.findByText("User deactivated")).toBeVisible();

    await user.click(within(table).getByRole("button", { name: "Activate user executive" }));
    const activateDialog = await screen.findByRole("dialog", { name: "Activate user?" });
    expect(within(activateDialog).getByText(/able to sign in again/i)).toBeVisible();
    await user.click(within(activateDialog).getByRole("button", { name: "Activate user" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Activate user?" })).not.toBeInTheDocument(),
    );
    expect(puts[2]).toEqual({
      id: "3",
      body: {
        username: "executive",
        role: "executive",
        display_name: "Board Executive",
        is_active: true,
      },
    });
    expect(await screen.findByText("User activated")).toBeVisible();
  });

  it("deletes a user with an error-safe confirmation dialog", async () => {
    const user = userEvent.setup();
    let failDelete = true;
    let calls = 0;
    server.use(
      http.delete("*/api/v1/admin/users/3", () => {
        calls += 1;
        if (failDelete) return apiError("internal", "delete failed", 500);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderUsers();
    const table = await screen.findByRole("table", { name: "Users" });
    await user.click(within(table).getByRole("button", { name: "Delete user executive" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete user?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete user" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Couldn't delete the user. Try again.",
    );
    expect(await screen.findByText("Couldn't delete user")).toBeVisible();
    expect(screen.getByRole("dialog", { name: "Delete user?" })).toBeVisible();

    failDelete = false;
    await user.click(within(dialog).getByRole("button", { name: "Delete user" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Delete user?" })).not.toBeInTheDocument(),
    );
    expect(calls).toBe(2);
    expect(await screen.findByText("User deleted")).toBeVisible();
  });

  it("shows loading, empty and error states with retry", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("*/api/v1/admin/users", async () => {
        await delay(120);
        return HttpResponse.json({ data: adminUsersFixture() });
      }),
    );
    const first = renderUsers();
    expect(await screen.findByRole("status", { name: "Loading table" })).toBeVisible();
    expect(await screen.findByRole("table", { name: "Users" })).toBeVisible();
    first.unmount();

    server.use(http.get("*/api/v1/admin/users", () => HttpResponse.json({ data: [] })));
    const second = renderUsers();
    expect(await screen.findByText(/No users exist beyond the initial bootstrap/i)).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Create user" }).length).toBeGreaterThanOrEqual(2);
    second.unmount();

    let allowSuccess = false;
    server.use(
      http.get("*/api/v1/admin/users", () =>
        allowSuccess
          ? HttpResponse.json({ data: adminUsersFixture() })
          : apiError("clickhouse_timeout", "context deadline exceeded", 504),
      ),
    );
    renderUsers();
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
    expect(await screen.findByRole("table", { name: "Users" })).toBeVisible();
  });

  it("keeps exported validators in English", () => {
    expect(validateUserForm({ username: "", password: "", requirePassword: true })).toBe(
      "Username is required.",
    );
    expect(validateUserForm({ username: "u", password: "", requirePassword: true })).toBe(
      "Password is required for a new user.",
    );
    expect(validateUserForm({ username: "u", password: "1234567", requirePassword: false })).toBe(
      "Password must be at least 8 characters.",
    );
    expect(validateUserForm({ username: "u", password: "", requirePassword: false })).toBeNull();
  });
});
