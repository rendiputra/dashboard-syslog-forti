import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/client";
import { AuthProvider } from "@/providers/AuthProvider";
import { ProtectedRoute } from "./ProtectedRoute";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

describe("ProtectedRoute", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it("shows a semantic skeleton while restoring the session", () => {
    sessionStorage.setItem("fgt-token", "tok-loading");
    vi.spyOn(api, "get").mockImplementation(() => new Promise(() => undefined));

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/traffic"]}>
          <Routes>
            <Route
              path="/traffic"
              element={
                <ProtectedRoute allow={["admin"]}>
                  <div>Protected content</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    const loading = screen.getByRole("main", { name: "Loading session" });
    expect(loading).toHaveAttribute("aria-busy", "true");
    expect(loading.querySelectorAll("[aria-hidden='true']").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("Loading your session…")).toBeInTheDocument();
  });

  it("renders an accessible English 403 card with a link to the allowed home", async () => {
    sessionStorage.setItem("fgt-token", "tok-exec");
    vi.spyOn(api, "get").mockResolvedValue({ id: 9, username: "exec1", role: "executive" } as never);

    const { container } = render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/admin/users"]}>
          <Routes>
            <Route path="/executive" element={<div>Executive home</div>} />
            <Route
              path="/admin/users"
              element={
                <ProtectedRoute allow={["admin"]}>
                  <div>Admin content</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Access denied/i);
    expect(screen.getByText(/executive/i)).toBeInTheDocument();
    const homeLink = screen.getByRole("link", { name: "Go to your home page" });
    expect(homeLink).toHaveAttribute("href", "/executive");
    await waitFor(() => expect(screen.queryByText("Admin content")).not.toBeInTheDocument());
    await expectNoSeriousOrCriticalAxeViolations(container);
  });
});
