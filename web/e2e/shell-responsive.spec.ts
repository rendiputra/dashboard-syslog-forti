import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const SITES = [
  { id: 1, code: "JKT", name: "Jakarta", timezone: "Asia/Jakarta", is_active: true, created_at: "", updated_at: "" },
  { id: 2, code: "SBY", name: "Surabaya", timezone: "Asia/Jakarta", is_active: true, created_at: "", updated_at: "" },
];

const DEVICES = [
  {
    devid: "FGT-01",
    vd: "root",
    site_id: 1,
    executive_label: "Jakarta HQ",
    active_in_clickhouse: true,
    created_at: "",
    updated_at: "",
  },
  {
    devid: "FGT-01",
    vd: "vdom2",
    site_id: 1,
    executive_label: "Jakarta HQ",
    active_in_clickhouse: true,
    created_at: "",
    updated_at: "",
  },
  {
    devid: "FGT-02",
    vd: "root",
    site_id: 2,
    executive_label: "Surabaya DC",
    active_in_clickhouse: true,
    created_at: "",
    updated_at: "",
  },
];

function tallTalkerRows() {
  return Array.from({ length: 60 }, (_, index) => ({
    devid: index % 2 === 0 ? "FGT-01" : "FGT-02",
    vd: "root",
    srcip: `10.10.20.${index + 10}`,
    user: "alice",
    app: "Web browsing",
    appcat: "Web",
    apprisk: "medium",
    dstcountry: "United States",
    action: "accept",
    sent_bytes: 420_000_000,
    rcvd_bytes: 1_800_000_000,
    closed_cnt: 1240,
    uniq_dst_ips: 24,
    uniq_dst_ports: 48,
    scan_suspected: false,
  }));
}

async function mockApi(page: Page, overrides: Record<string, unknown> = {}) {
  await page.addInitScript(() => {
    sessionStorage.setItem("fgt-token", "e2e-token");
  });

  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    let data: unknown = [];

    if (path === "/auth/me") {
      data = { id: 1, username: "e2e-admin", role: "admin" };
    } else if (path === "/metadata/sites") {
      data = SITES;
    } else if (path === "/metadata/devices") {
      data = DEVICES;
    } else if (path === "/traffic/sankey") {
      data = { nodes: [], links: [] };
    } else if (path === "/executive/overview") {
      data = {
        active_devices: 4,
        active_device_vdoms: ["root"],
        total_sent_bytes: 0,
        total_rcvd_bytes: 0,
        total_bytes: 0,
        wan_interfaces: [],
        threats_high_critical: 0,
        sdwan: { healthchecks: [] },
        conserve_mode_active: false,
        config_changes_non_system: 0,
        device_site_labels: {},
        calculation_note: "Syslog-based traffic volume accounting",
        geoip_city_available: false,
      };
    }

    if (path in overrides) data = overrides[path];

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data }),
    });
  });
}

async function expectNoHorizontalOverflow(page: Page) {
  const hasNoOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(hasNoOverflow).toBe(true);
}

async function activeElementInfo(page: Page) {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    return {
      text: element?.innerText?.trim() ?? "",
      ariaLabel: element?.getAttribute("aria-label") ?? "",
      id: element?.id ?? "",
    };
  });
}

async function tabUntil(page: Page, matcher: RegExp, maxPresses = 100) {
  for (let index = 0; index < maxPresses; index += 1) {
    await page.keyboard.press("Tab");
    const info = await activeElementInfo(page);
    if (matcher.test(info.ariaLabel) || matcher.test(info.text) || matcher.test(info.id)) {
      return info;
    }
  }
  throw new Error(`Could not reach ${matcher.toString()} via Tab within ${maxPresses} presses`);
}

async function axeShellViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .include("header")
    .include("aside")
    .include("nav")
    .include("section[aria-label='Global filters']")
    .analyze();
  return results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
}

test.describe("responsive shell", () => {
  for (const viewport of [
    { name: "mobile 360", width: 360, height: 800, mode: "mobile" as const },
    { name: "tablet 768", width: 768, height: 1024, mode: "tablet" as const },
    { name: "desktop 1024", width: 1024, height: 768, mode: "desktop" as const },
    { name: "desktop 1440", width: 1440, height: 900, mode: "desktop" as const },
  ]) {
    test(`${viewport.name} renders correct navigation chrome with zero horizontal overflow`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await mockApi(page);
      await page.goto("/traffic?range=6h");
      await expect(page.locator("#main-content")).toBeVisible();

      const sidebar = page.getByRole("complementary", { name: "Sidebar", exact: true });
      const mobileNav = page.getByRole("navigation", { name: "Mobile primary navigation", exact: true });
      const primaryNav = page.getByRole("navigation", { name: "Primary navigation", exact: true });

      if (viewport.mode === "mobile") {
        await expect(mobileNav).toBeVisible();
        await expect(sidebar).toBeHidden();
        await expect(primaryNav).toBeHidden();
        await expect(page.getByRole("button", { name: "More" })).toBeVisible();
      } else if (viewport.mode === "tablet") {
        await expect(sidebar).toBeVisible();
        await expect(mobileNav).toBeHidden();
        await expect(primaryNav).toBeVisible();
        const box = await sidebar.boundingBox();
        expect(box?.width ?? 0).toBeLessThanOrEqual(80);
        await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
      } else {
        await expect(sidebar).toBeVisible();
        await expect(mobileNav).toBeHidden();
        await expect(primaryNav).toBeVisible();
        const box = await sidebar.boundingBox();
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(200);
        await expect(page.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();
      }

      await expect(page.getByRole("group", { name: "View" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Executive", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Engineer", exact: true })).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
    });
  }

  for (const viewport of [
    { name: "desktop 1440x900", width: 1440, height: 900 },
    { name: "tablet 768x1024", width: 768, height: 1024 },
  ]) {
    test(`${viewport.name} sidebar stays pinned at top on scroll`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await mockApi(page, { "/traffic/talkers": tallTalkerRows() });
      await page.goto("/traffic?range=6h");

      const sidebar = page.getByRole("complementary", { name: "Sidebar", exact: true });
      await expect(sidebar).toBeVisible();
      await expect(
        page.getByTestId("data-table-desktop").getByRole("table", { name: "Top talkers" }),
      ).toBeVisible();

      await page.evaluate(async () => {
        window.scrollTo(0, 1200);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      await page.waitForTimeout(100);

      const metrics = await page.evaluate(() => {
        const aside = document.querySelector('aside[aria-label="Sidebar"]');
        if (!(aside instanceof HTMLElement)) return null;
        const rect = aside.getBoundingClientRect();
        const style = getComputedStyle(aside);
        return {
          top: rect.top,
          bottom: rect.bottom,
          innerHeight: window.innerHeight,
          position: style.position,
          topStyle: style.top,
          scrollY: window.scrollY,
          maxScroll: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
        };
      });
      expect(metrics).not.toBeNull();
      expect(metrics?.position).toBe("sticky");
      expect(metrics?.topStyle).toBe("0px");
      expect(metrics?.maxScroll).toBeGreaterThan(0);
      expect(metrics?.scrollY).toBeGreaterThanOrEqual(
        Math.min(1200, metrics?.maxScroll ?? 0) - 2,
      );
      expect(metrics?.top).toBe(0);
      expect(metrics?.bottom).toBeLessThanOrEqual((metrics?.innerHeight ?? 0) + 1);
      await expectNoHorizontalOverflow(page);
    });
  }

  test("mobile Filters sheet opens and updates URL params; More sheet has no view switcher and Escape restores focus", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mockApi(page);
    await page.goto("/traffic");
    await expect(page.getByRole("navigation", { name: "Mobile primary navigation", exact: true })).toBeVisible();

    const filtersButton = page.getByRole("button", { name: "Filters", exact: true });
    await filtersButton.click();
    const filtersDialog = page.getByRole("dialog", { name: "Filters" });
    await expect(filtersDialog).toBeVisible();
    await filtersDialog.getByRole("combobox", { name: "Time range" }).click();
    await page.getByRole("option", { name: "Last 6 hours" }).click();
    await expect(page).toHaveURL(/range=6h/);
    await page.keyboard.press("Escape");
    await expect(filtersDialog).toBeHidden();
    await expect(filtersButton).toBeFocused();

    const moreButton = page.getByRole("button", { name: "More", exact: true });
    await moreButton.click();
    const moreDialog = page.getByRole("dialog", { name: "More" });
    await expect(moreDialog).toBeVisible();
    await expect(moreDialog.getByRole("link", { name: "Endpoint trace" })).toBeVisible();
    await expect(moreDialog.getByRole("group", { name: "View" })).toHaveCount(0);
    await expect(moreDialog.getByRole("button", { name: "Executive", exact: true })).toHaveCount(0);
    await expect(moreDialog.getByRole("button", { name: "Engineer", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(moreDialog).toBeHidden();
    await expect(moreButton).toBeFocused();
  });

  test("keyboard-only navigation: skip link, nav, theme toggle, filters and dropdown Escape", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await mockApi(page);
    await page.goto("/traffic");
    await expect(page.getByRole("navigation", { name: "Primary navigation", exact: true })).toBeVisible();
    await expect(page.getByRole("group", { name: "View" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Executive", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Engineer", exact: true })).toHaveCount(0);

    await page.keyboard.press("Tab");
    const skip = await activeElementInfo(page);
    expect(skip.text).toBe("Skip to main content");
    await page.keyboard.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();

    await page.reload();
    await expect(page.getByRole("navigation", { name: "Primary navigation", exact: true })).toBeVisible();

    await tabUntil(page, /^Security & UTM$/);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/security/);

    await page.goto("/traffic");
    await expect(page.getByRole("navigation", { name: "Primary navigation", exact: true })).toBeVisible();

    await tabUntil(page, /Switch to Dark theme/);
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveClass(/dark/);

    const userMenu = page.getByRole("button", { name: /e2e-admin/ });
    await tabUntil(page, /e2e-admin/);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(userMenu).toBeFocused();

    await page.keyboard.press("Tab");
    const filterFocus = await activeElementInfo(page);
    expect(filterFocus.ariaLabel || filterFocus.text).toContain("Time range");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toBeHidden();
  });

  test("URL share/restore preserves range, device and VDOM after reload", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await mockApi(page);
    const deepUrl = "/traffic?range=6h&devid=FGT-01&vd=root";
    await page.goto(deepUrl);
    await expect(page.getByRole("navigation", { name: "Primary navigation", exact: true })).toBeVisible();

    await expect(page.getByRole("combobox", { name: "Time range" })).toContainText("Last 6 hours");
    await expect(page.getByRole("combobox", { name: "Device" })).toContainText("FGT-01");
    await expect(page.getByRole("button", { name: "Remove VDOM: root filter" })).toBeVisible();
    await expect(page.getByRole("group", { name: "View" })).toHaveCount(0);
    await page.getByRole("button", { name: "More filters" }).click();
    await expect(page.getByRole("combobox", { name: "VDOM" })).toContainText("root");

    await page.reload();
    await expect(page.getByRole("navigation", { name: "Primary navigation", exact: true })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Time range" })).toContainText("Last 6 hours");
    await expect(page.getByRole("combobox", { name: "Device" })).toContainText("FGT-01");
    await expect(page.getByRole("button", { name: "Remove VDOM: root filter" })).toBeVisible();
    await expect(page).toHaveURL(/range=6h/);
    await expect(page).toHaveURL(/devid=FGT-01/);
    await expect(page).toHaveURL(/vd=root/);
  });

  test("axe scan on the shell reports zero serious/critical violations in Light and Dark themes", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockApi(page);
    await page.goto("/traffic");
    await expect(page.getByRole("navigation", { name: "Primary navigation", exact: true })).toBeVisible();

    expect(await axeShellViolations(page)).toEqual([]);

    await page.getByRole("button", { name: "Switch to Dark theme" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(
      page
        .getByRole("complementary", { name: "Sidebar", exact: true })
        .getByText("FortiGate Syslog", { exact: true }),
    ).toHaveCSS("color", "rgb(248, 250, 252)");
    expect(await axeShellViolations(page)).toEqual([]);
  });
});
