import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/client";
import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { AppShell } from "./AppShell";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

function LocationEcho() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function PersonaProbe() {
  const { persona } = useAuth();
  return <output data-testid="persona">{persona}</output>;
}

function mockApi(role: "admin" | "network_engineer" | "executive" = "admin") {
  vi.spyOn(api, "get").mockImplementation((path: string) => {
    if (path === "/auth/me") {
      return Promise.resolve({ id: 1, username: "admin1", role } as never);
    }
    return Promise.resolve([] as never);
  });
}

function renderShell(path: string, role: "admin" | "network_engineer" | "executive" = "admin") {
  mockApi(role);
  sessionStorage.setItem("fgt-token", "test-token");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider>
      <AuthProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={[path]}>
            <LocationEcho />
            <PersonaProbe />
            <Routes>
              <Route
                path="*"
                element={
                  <AppShell>
                    <div>Page content</div>
                  </AppShell>
                }
              />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </AuthProvider>
    </ThemeProvider>,
  );
}

describe("AppShell", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.classList.remove("dark");
  });

  it("renders semantic landmarks, sticky sidebar, skip link and responsive navigation shells", async () => {
    const { container } = renderShell("/traffic?range=6h");
    const sidebar = await screen.findByRole("complementary", { name: "Sidebar" });

    expect(sidebar).toHaveClass(
      "sticky",
      "top-0",
      "self-start",
      "h-dvh",
      "shrink-0",
      "overflow-y-auto",
    );
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Mobile primary navigation" })).toBeInTheDocument();
    const skipLink = screen.getByRole("link", { name: "Skip to main content" });
    expect(skipLink).toHaveAttribute("href", "#main-content");
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).toHaveAttribute("tabindex", "-1");
    expect(screen.getByText("Page content")).toBeVisible();

    const primaryNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(primaryNav).getByRole("link", { name: "Overview" })).toHaveAttribute(
      "href",
      "/executive",
    );

    const mobileNav = screen.getByRole("navigation", { name: "Mobile primary navigation" });
    expect(within(mobileNav).getByRole("link", { name: "Traffic" })).toBeInTheDocument();
    expect(within(mobileNav).getByRole("link", { name: "Security" })).toBeInTheDocument();
    expect(within(mobileNav).getByRole("link", { name: "VPN" })).toBeInTheDocument();
    expect(within(mobileNav).getByRole("link", { name: "SD-WAN" })).toBeInTheDocument();
    expect(within(mobileNav).getByRole("button", { name: "More" })).toBeInTheDocument();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("has no Executive/Engineer view switcher for admin and derives engineer persona from role", async () => {
    renderShell("/traffic?range=6h&view=exec");
    await screen.findByRole("complementary", { name: "Sidebar" });

    expect(screen.queryByRole("group", { name: "View" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Executive" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Engineer" })).not.toBeInTheDocument();
    expect(screen.getByTestId("persona")).toHaveTextContent("engineer");
    expect(screen.getByTestId("location")).toHaveTextContent("/traffic?range=6h&view=exec");
  });

  it("derives engineer persona for network_engineer role with no view switcher", async () => {
    renderShell("/traffic?range=6h", "network_engineer");
    await screen.findByRole("complementary", { name: "Sidebar" });

    expect(screen.queryByRole("group", { name: "View" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Executive" })).not.toBeInTheDocument();
    expect(screen.getByTestId("persona")).toHaveTextContent("engineer");
  });

  it("derives executive persona from executive role and has no view switcher", async () => {
    renderShell("/traffic?view=eng", "executive");
    await screen.findByRole("complementary", { name: "Sidebar" });

    expect(screen.queryByRole("group", { name: "View" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Executive" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Engineer" })).not.toBeInTheDocument();
    expect(screen.getByTestId("persona")).toHaveTextContent("executive");
  });

  it("opens the mobile More sheet with secondary links, theme and sign out but no view switcher", async () => {
    const user = userEvent.setup();
    renderShell("/traffic");
    await screen.findByRole("complementary", { name: "Sidebar" });

    await user.click(screen.getByRole("button", { name: "More" }));
    const dialog = await screen.findByRole("dialog", { name: "More" });
    expect(within(dialog).getByRole("link", { name: "Endpoint trace" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Alert rules" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("group", { name: "View" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Executive" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Engineer" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sign out" })).toBeInTheDocument();

    const themeButton = within(dialog).getByRole("button", { name: "Switch to Dark theme" });
    await user.click(themeButton);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(within(dialog).getByRole("button", { name: "Switch to Light theme" })).toBeInTheDocument();
  });
});
