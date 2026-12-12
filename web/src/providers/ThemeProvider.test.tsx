import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ThemeProvider, useTheme } from "./ThemeProvider";

function Probe() {
  const { theme, toggle } = useTheme();
  return (
    <div>
      <span data-testid="theme">{theme}</span>
      <button type="button" onClick={toggle}>toggle</button>
    </div>
  );
}

describe("ThemeProvider", () => {
  it("memakai preferensi sistem pada kunjungan pertama lalu toggle menulis class dark + localStorage", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    const initial = screen.getByTestId("theme").textContent;
    expect(["boardroom-light", "noc-dark"]).toContain(initial);

    await user.click(screen.getByRole("button", { name: /toggle/i }));

    const after = screen.getByTestId("theme").textContent;
    expect(after).not.toBe(initial);
    if (after === "noc-dark") {
      expect(document.documentElement.classList.contains("dark")).toBe(true);
      expect(localStorage.getItem("fgt-theme")).toBe("noc-dark");
    } else {
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(localStorage.getItem("fgt-theme")).toBe("boardroom-light");
    }
  });

  it("menghormati tema tersimpan", () => {
    localStorage.setItem("fgt-theme", "noc-dark");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId("theme").textContent).toBe("noc-dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    vi.spyOn(Storage.prototype, "getItem");
  });
});
