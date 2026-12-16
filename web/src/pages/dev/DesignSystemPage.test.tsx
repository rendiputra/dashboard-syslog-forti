import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DesignSystemPage } from "@/pages/dev/DesignSystemPage";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

function renderPage(theme: "boardroom-light" | "noc-dark") {
  localStorage.setItem("fgt-theme", theme);
  return render(
    <ThemeProvider>
      <DesignSystemPage />
    </ThemeProvider>,
  );
}

describe("DesignSystemPage", () => {
  it.each([
    ["light", "boardroom-light"],
    ["dark", "noc-dark"],
  ] as const)("renders all primitives in %s theme without serious axe violations", async (label, themeName) => {
    const { container } = renderPage(themeName);
    expect(await screen.findByRole("heading", { level: 1, name: /design system/i })).toBeInTheDocument();
    expect(screen.getByText(`Theme: ${themeName}`)).toBeVisible();
    await waitFor(() => {
      expect(document.documentElement.classList.contains("dark")).toBe(label === "dark");
    });

    expect(screen.getByRole("heading", { level: 2, name: "Status & severity" })).toBeInTheDocument();
    expect(screen.getByText("Healthy")).toBeVisible();
    expect(screen.getAllByText("Critical").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("button", { name: "View as table" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Demo traffic table" })).toBeInTheDocument();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("toggles theme and opens interactive dialogs", async () => {
    const user = userEvent.setup();
    const { container } = renderPage("boardroom-light");
    const toggle = screen.getByRole("button", { name: "Toggle theme" });
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    await user.click(toggle);
    await waitFor(() => expect(document.documentElement.classList.contains("dark")).toBe(true));

    await user.click(screen.getByRole("button", { name: "Open confirm dialog" }));
    const confirmDialog = await screen.findByRole("dialog", { name: "Delete alert rule?" });
    expect(confirmDialog).toBeVisible();
    await expectNoSeriousOrCriticalAxeViolations(document.body);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Delete alert rule?" })).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: "Open form dialog" }));
    const formDialog = await screen.findByRole("dialog", { name: "Edit alert rule" });
    expect(formDialog).toBeVisible();
    expect(screen.getByLabelText("Rule name")).toBeVisible();
    await expectNoSeriousOrCriticalAxeViolations(document.body);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Edit alert rule" })).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: "Show success toast" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(screen.getByText("Alert rule updated.")).toBeVisible();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });
});
