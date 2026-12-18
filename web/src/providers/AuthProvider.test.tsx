import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/client";
import { AuthProvider, personaForRole, useAuth, safeRedirectPath } from "./AuthProvider";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";

function Probe() {
  const { user, persona } = useAuth();
  return <span data-testid="user">{user ? `${user.username}:${user.role}:${persona}` : "anon"}</span>;
}

describe("safeRedirectPath (anti open-redirect)", () => {
  it("menerima path relatif sah dan menolak //, absolut, dan skema", () => {
    expect(safeRedirectPath("/traffic/raw-search?range=24h", "/executive")).toBe("/traffic/raw-search?range=24h");
    expect(safeRedirectPath("//evil.example/steal", "/executive")).toBe("/executive");
    expect(safeRedirectPath("https://evil.example", "/executive")).toBe("/executive");
    expect(safeRedirectPath("/\\evil", "/executive")).toBe("/executive");
    expect(safeRedirectPath("", "/executive")).toBe("/executive");
    expect(safeRedirectPath(null, "/executive")).toBe("/executive");
    expect(safeRedirectPath(undefined, "/traffic")).toBe("/traffic");
  });
});

describe("personaForRole", () => {
  it("derives persona strictly from the authenticated role", () => {
    expect(personaForRole("executive")).toBe("executive");
    expect(personaForRole("network_engineer")).toBe("engineer");
    expect(personaForRole("admin")).toBe("engineer");
    expect(personaForRole(undefined)).toBe("engineer");
  });
});

describe("AuthProvider + ProtectedRoute", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("redirect ke /login?redirect= bila belum login, lalu memulihkan sesi dari sessionStorage", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ id: 1, username: "admin1", role: "admin" } as never);

    const ui = (
      <AuthProvider>
        <MemoryRouter initialEntries={["/traffic/raw-search?range=24h"]}>
          <Routes>
            <Route path="/login" element={<div>login-page</div>} />
            <Route
              path="/traffic/raw-search"
              element={
                <ProtectedRoute allow={["admin", "network_engineer"]}>
                  <Probe />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    // Belum login -> login-page (redirect membawa ?redirect= tersembunyi di URL router)
    const first = render(ui);
    expect(await screen.findByText("login-page")).toBeInTheDocument();

    // Token ada di sessionStorage (seperti setelah login sukses), remount memulihkan via /auth/me
    sessionStorage.setItem("fgt-token", "tok-abc");
    first.unmount();

    render(ui);
    await waitFor(() => expect(screen.getByTestId("user")).toHaveTextContent("admin1:admin:engineer"));
  });

  it("menampilkan 403 untuk role executive pada rute engineer", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ id: 2, username: "exec1", role: "executive" } as never);
    sessionStorage.setItem("fgt-token", "tok-exec");

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/traffic/raw-search"]}>
          <Routes>
            <Route path="/login" element={<div>login-page</div>} />
            <Route
              path="/traffic/raw-search"
              element={
                <ProtectedRoute allow={["admin", "network_engineer"]}>
                  <Probe />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/Access denied/i);
    expect(screen.queryByTestId("user")).not.toBeInTheDocument();
  });
});
