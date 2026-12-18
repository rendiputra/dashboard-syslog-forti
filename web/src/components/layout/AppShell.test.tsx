import { render, screen, waitFor, within } from "@testing-library/react";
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

  it("renders semantic landmarks, skip link and responsive navigation shells", async () => {
    const { container } = renderShell("/traffic?range=6h&view=eng");
    await screen.findByRole("complementary", { name: "Sidebar" });

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Mobile primary navigation" })).toBeInTheDocument();
    const skipLink = screen.getByRole("link", { name: "Skip to main content" });
    expect(skipLink).toHaveAttribute("href", "#main-content");
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).toHaveAttribute("tabindex", "-1");
    expect(screen.getByText("Page content")).toBeVisible();

    const mobileNav = screen.getByRole("navigation", { name: "Mobile primary navigation" });
    expect(within(mobileNav).getByRole("link", { name: "Traffic" })).toBeInTheDocument();
    expect(within(mobileNav).getByRole("link", { name: "Security" })).toBeInTheDocument();
    expect(within(mobileNav).getByRole("link", { name: "VPN" })).toBeInTheDocument();
    expect(within(mobileNav).getByRole("link", { name: "SD-WAN" })).toBeInTheDocument();
    expect(within(mobileNav).getByRole("button", { name: "More" })).toBeInTheDocument();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("renders the desktop View switcher, switches ?view=exec|eng, syncs persona and names the sidebar link Overview", async () => {
    const user = userEvent.setup();
    renderShell("/traffic?range=6h&view=eng");
    await screen.findByRole("complementary", { name: "Sidebar" });

    const primaryNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(primaryNav).getByRole("link", { name: "Overview" })).toHaveAttribute(
      "href",
      "/executive",
    );

    const viewGroup = screen.getByRole("group", { name: "View" });
    expect(within(viewGroup).getByRole("button", { name: "Executive" })).toHaveClass("min-h-11");
    expect(within(viewGroup).getByRole("button", { name: "Engineer" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("persona")).toHaveTextContent("engineer");

    await user.click(within(viewGroup).getByRole("button", { name: "Executive" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/traffic?range=6h&view=exec");
    await waitFor(() => expect(screen.getByTestId("persona")).toHaveTextContent("executive"));

    await user.click(within(viewGroup).getByRole("button", { name: "Engineer" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/traffic?range=6h&view=eng");
    await waitFor(() => expect(screen.getByTestId("persona")).toHaveTextContent("engineer"));
  });

  it("renders the View switcher for network_engineer role", async () => {
    renderShell("/traffic?range=6h", "network_engineer");
    await screen.findByRole("complementary", { name: "Sidebar" });

    expect(screen.getByRole("group", { name: "View" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Engineer" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("persona")).toHaveTextContent("engineer");
  });

  it("locks executive role to Executive view and normalizes ?view=eng without switcher controls", async () => {
    renderShell("/traffic?view=eng", "executive");
    await screen.findByRole("complementary", { name: "Sidebar" });

    expect(screen.queryByRole("group", { name: "View" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Engineer" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("view=exec"));
    expect(screen.getByTestId("persona")).toHaveTextContent("executive");
  });

  it("opens the mobile More sheet with secondary links, view switcher, theme and sign out", async () => {
    const user = userEvent.setup();
    renderShell("/traffic?view=eng");
    await screen.findByRole("complementary", { name: "Sidebar" });

    await user.click(screen.getByRole("button", { name: "More" }));
    const dialog = await screen.findByRole("dialog", { name: "More" });
    expect(within(dialog).getByRole("link", { name: "Endpoint trace" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Alert rules" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Executive" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Engineer" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sign out" })).toBeInTheDocument();

    const themeButton = within(dialog).getByRole("button", { name: "Switch to Dark theme" });
    await user.click(themeButton);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(within(dialog).getByRole("button", { name: "Switch to Light theme" })).toBeInTheDocument();
  });
});
