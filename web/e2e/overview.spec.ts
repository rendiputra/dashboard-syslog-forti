import { test, expect, type Page, type Request, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

const SITES = [
  { id: 1, code: "JKT", name: "Jakarta", timezone: "Asia/Jakarta", is_active: true, created_at: "", updated_at: "" },
  { id: 2, code: "SBY", name: "Surabaya", timezone: "Asia/Jakarta", is_active: true, created_at: "", updated_at: "" },
];

const DEVICES = [
  { devid: "FGT-01", vd: "root", site_id: 1, executive_label: "Jakarta HQ", active_in_clickhouse: true, created_at: "", updated_at: "" },
  { devid: "FGT-01", vd: "vdom2", site_id: 1, executive_label: "Jakarta HQ", active_in_clickhouse: true, created_at: "", updated_at: "" },
  { devid: "FGT-02", vd: "root", site_id: 2, executive_label: "Surabaya DC", active_in_clickhouse: true, created_at: "", updated_at: "" },
];

function overviewFixture(overrides: Record<string, unknown> = {}) {
  return {
    active_devices: 4,
    active_device_vdoms: ["FGT-01/root", "FGT-01/vdom2", "FGT-02/root", "FGT-03/root"],
    total_sent_bytes: 4 * GIB,
    total_rcvd_bytes: 6 * GIB,
    total_bytes: 10 * GIB,
    wan_interfaces: [
      {
        devid: "FGT-01",
        vd: "root",
        interface_name: "wan1",
        display_label: "Jakarta HQ — Primary ISP",
        capacity_mbps: 1000,
        tx_mbps: 120.5,
        rx_mbps: 420.25,
        total_mbps: 540.75,
        utilization_pct: 42,
        peak_utilization_pct: 68.4,
      },
      {
        devid: "FGT-02",
        vd: "root",
        interface_name: "wan2",
        display_label: "Surabaya DC — Backup ISP",
        capacity_mbps: 500,
        tx_mbps: 85.2,
        rx_mbps: 360.8,
        total_mbps: 446,
        utilization_pct: 72.2,
        peak_utilization_pct: 86.5,
      },
    ],
    threats_high_critical: 3,
    sdwan: {
      healthchecks: [
        {
          healthcheck: "INET-HQ",
          status: "up",
          latency_ms: 18.4,
          jitter_ms: 2.1,
          packetloss_pc: 0,
          last_ts: "2026-12-18T08:00:00.000Z",
        },
        {
          healthcheck: "MPLS-DC",
          status: "up",
          latency_ms: 24.7,
          jitter_ms: 3.4,
          packetloss_pc: 0.2,
          last_ts: "2026-12-18T08:00:00.000Z",
        },
      ],
    },
    conserve_mode_active: false,
    config_changes_non_system: 7,
    device_site_labels: {
      "FGT-01\u0000root": { site_id: 1, executive_label: "Jakarta HQ" },
      "FGT-01\u0000vdom2": { site_id: 1, executive_label: "Jakarta HQ" },
      "FGT-02\u0000root": { site_id: 2, executive_label: "Surabaya DC" },
    },
    calculation_note:
      "Utilization uses syslog Traffic Volume Accounting (eff_sentbyte/eff_rcvdbyte), not wire-rate SNMP; peak compares per-minute max(tx, rx) against provisioned capacity.",
    geoip_city_available: true,
    ...overrides,
  };
}

function emptyOverviewFixture() {
  return overviewFixture({
    active_devices: 0,
    active_device_vdoms: [],
    total_sent_bytes: 0,
    total_rcvd_bytes: 0,
    total_bytes: 0,
    wan_interfaces: [],
    threats_high_critical: 0,
    sdwan: { healthchecks: [] },
    conserve_mode_active: false,
    config_changes_non_system: 0,
    device_site_labels: {},
  });
}

function bandwidthFixture() {
  return [
    {
      bucket: "2026-12-18T00:00:00.000Z",
      devid: "FGT-01",
      vd: "root",
      vwlname: "INET-HQ",
      sent_bytes: 400 * MIB,
      rcvd_bytes: 800 * MIB,
      closed_cnt: 1240,
      log_cnt: 1800,
    },
    {
      bucket: "2026-12-18T00:05:00.000Z",
      devid: "FGT-01",
      vd: "root",
      vwlname: "INET-HQ",
      sent_bytes: 520 * MIB,
      rcvd_bytes: 700 * MIB,
      closed_cnt: 1320,
      log_cnt: 1900,
    },
    {
      bucket: "2026-12-18T00:10:00.000Z",
      devid: "FGT-02",
      vd: "root",
      vwlname: "INET-DC",
      sent_bytes: 640 * MIB,
      rcvd_bytes: 1024 * MIB,
      closed_cnt: 980,
      log_cnt: 1400,
    },
  ];
}

function talkersFixture() {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      srcip: "10.10.20.15",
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
    },
    {
      devid: "FGT-01",
      vd: "vdom2",
      srcip: "10.20.30.40",
      user: "bob",
      app: "Remote access",
      appcat: "Remote Access",
      apprisk: "high",
      dstcountry: "Singapore",
      action: "accept",
      sent_bytes: 1_200_000_000,
      rcvd_bytes: 900_000_000,
      closed_cnt: 420,
      uniq_dst_ips: 310,
      uniq_dst_ports: 540,
      scan_suspected: true,
    },
    {
      devid: "FGT-02",
      vd: "root",
      srcip: "192.168.50.12",
      user: "carol",
      app: "File sharing",
      appcat: "File Sharing",
      apprisk: "low",
      dstcountry: "Japan",
      action: "accept",
      sent_bytes: 350_000_000,
      rcvd_bytes: 410_000_000,
      closed_cnt: 88,
      uniq_dst_ips: 12,
      uniq_dst_ports: 20,
      scan_suspected: false,
    },
  ];
}

function destinationsFixture() {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      dstip: "203.0.113.10",
      dhost: "api.example.com",
      dstcountry: "United States",
      iso2: "US",
      iso3: "USA",
      service: "HTTPS",
      dstport: 443,
      proto: 6,
      action: "accept",
      sent_bytes: 320_000_000,
      rcvd_bytes: 1_500_000_000,
      closed_cnt: 980,
      uniq_src_ips: 42,
      city: { ip: "203.0.113.10", city: "Ashburn", country: "United States", iso2: "US", lat: 39.04, lon: -77.48 },
    },
    {
      devid: "FGT-02",
      vd: "root",
      dstip: "198.51.100.24",
      dhost: "cdn.example.net",
      dstcountry: "Singapore",
      iso2: "SG",
      iso3: "SGP",
      service: "HTTPS",
      dstport: 443,
      proto: 6,
      action: "accept",
      sent_bytes: 210_000_000,
      rcvd_bytes: 800_000_000,
      closed_cnt: 512,
      uniq_src_ips: 18,
      city: null,
    },
    {
      devid: "FGT-01",
      vd: "vdom2",
      dstip: "192.0.2.53",
      dhost: "",
      dstcountry: "Reserved",
      iso2: null,
      iso3: null,
      service: "DNS",
      dstport: 53,
      proto: 17,
      action: "accept",
      sent_bytes: 50_000_000,
      rcvd_bytes: 30_000_000,
      closed_cnt: 250,
      uniq_src_ips: 12,
      city: null,
    },
  ];
}

function sankeyFixture() {
  return {
    nodes: ["port1", "port2", "Web", "Remote Access", "wan1/INET-HQ", "wan2/INET-DC", "accept", "deny"],
    links: [
      { source: "port1", target: "Web", value_bytes: 900 * MIB, closed_cnt: 2000 },
      { source: "Web", target: "wan1/INET-HQ", value_bytes: 900 * MIB, closed_cnt: 2000 },
      { source: "wan1/INET-HQ", target: "accept", value_bytes: 900 * MIB, closed_cnt: 2000 },
      { source: "port1", target: "Remote Access", value_bytes: 450 * MIB, closed_cnt: 800 },
      { source: "Remote Access", target: "wan2/INET-DC", value_bytes: 450 * MIB, closed_cnt: 800 },
      { source: "wan2/INET-DC", target: "accept", value_bytes: 400 * MIB, closed_cnt: 720 },
      { source: "wan2/INET-DC", target: "deny", value_bytes: 50 * MIB, closed_cnt: 80 },
      { source: "port2", target: "Web", value_bytes: 250 * MIB, closed_cnt: 600 },
      { source: "Web", target: "wan2/INET-DC", value_bytes: 250 * MIB, closed_cnt: 600 },
    ],
  };
}

const AUTH_USERS = {
  admin: { id: 1, username: "admin", role: "admin" },
  engineer: { id: 2, username: "engineer", role: "network_engineer" },
  executive: { id: 3, username: "executive", role: "executive" },
} as const;

type ApiOverride = (route: Route, request: Request, url: URL) => Promise<void> | void;

async function fulfillJson(route: Route, data: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify({ data }),
  });
}

async function fulfillError(route: Route, code: string, message: string, status: number) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify({ error: { code, message } }),
  });
}

async function mockApi(page: Page, overrides: Record<string, ApiOverride> = {}) {
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const override = overrides[path];
    if (override) {
      await override(route, request, url);
      return;
    }

    if (path === "/auth/login") {
      const body = request.postDataJSON() as { username?: string; password?: string };
      const user =
        body.username === "admin"
          ? AUTH_USERS.admin
          : body.username === "engineer"
            ? AUTH_USERS.engineer
            : body.username === "executive"
              ? AUTH_USERS.executive
              : undefined;
      if (!user || body.password !== "secret") {
        await fulfillError(route, "unauthorized", "invalid username or password", 401);
        return;
      }
      await fulfillJson(route, {
        token: `token-${body.username}`,
        token_type: "Bearer",
        user,
      });
      return;
    }

    if (path === "/auth/me") {
      const authHeader = request.headers()["authorization"] ?? "";
      const token = authHeader.replace(/^Bearer\s+/i, "");
      const user =
        token === "token-executive"
          ? AUTH_USERS.executive
          : token === "token-engineer"
            ? AUTH_USERS.engineer
            : AUTH_USERS.admin;
      await fulfillJson(route, user);
      return;
    }

    if (path === "/metadata/sites") {
      await fulfillJson(route, SITES);
      return;
    }
    if (path === "/metadata/devices") {
      await fulfillJson(route, DEVICES);
      return;
    }
    if (path === "/executive/overview") {
      await fulfillJson(route, overviewFixture());
      return;
    }
    if (path === "/traffic/bandwidth") {
      await fulfillJson(route, bandwidthFixture());
      return;
    }
    if (path === "/traffic/talkers") {
      await fulfillJson(route, talkersFixture());
      return;
    }
    if (path === "/traffic/destinations") {
      await fulfillJson(route, destinationsFixture());
      return;
    }
    if (path === "/traffic/sankey") {
      await fulfillJson(route, sankeyFixture());
      return;
    }
    await fulfillJson(route, []);
  });
}

async function setAuthedSession(page: Page, token: "token-admin" | "token-engineer" | "token-executive" = "token-admin") {
  await page.addInitScript((value) => {
    sessionStorage.setItem("fgt-token", value);
    localStorage.setItem("fgt-theme", "boardroom-light");
  }, token);
}

async function expectNoHorizontalOverflow(page: Page) {
  const hasNoOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(hasNoOverflow).toBe(true);
}

async function seriousOrCriticalAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
}

function isShortRange(url: URL): boolean {
  const from = new Date(url.searchParams.get("from") ?? 0).getTime();
  const to = new Date(url.searchParams.get("to") ?? 0).getTime();
  return Number.isFinite(from) && Number.isFinite(to) && to - from < 60 * 60 * 1000;
}

test.describe("login flow and accessibility", () => {
  test("invalid credentials show inline English error, then valid login follows redirect", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page);
    await page.goto("/login?redirect=%2Fexecutive%3Frange%3D6h");

    await expect(
      page.getByRole("heading", { level: 1, name: "FortiGate Syslog Dashboard" }),
    ).toBeVisible();
    await expect(page.getByLabel("Username")).toHaveClass(/text-base/);
    await expect(page.getByRole("button", { name: "Sign in" })).toHaveClass(/min-h-11/);

    await page.getByLabel("Username").fill("wrong");
    await page.getByLabel("Password").fill("nope");
    await page.getByRole("button", { name: "Sign in" }).click();

    const alert = page.getByRole("alert");
    await expect(alert).toContainText("Incorrect username or password");
    await expect(alert).toHaveAttribute("aria-live", "polite");
    await expect(page.getByLabel("Username")).toBeFocused();
    await expect(page.getByLabel("Username")).toHaveAttribute("aria-invalid", "true");

    await page.getByLabel("Username").fill("admin");
    await page.getByLabel("Password").fill("secret");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/executive\?range=6h/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Engineer overview" }),
    ).toBeVisible();
    await expect(page.getByText("10.00 GB")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`/login has zero serious/critical axe violations in ${theme} theme`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.addInitScript((value) => {
        localStorage.setItem("fgt-theme", value === "dark" ? "noc-dark" : "boardroom-light");
      }, theme);
      await mockApi(page);
      await page.goto("/login");
      await expect(
        page.getByRole("heading", { level: 1, name: "FortiGate Syslog Dashboard" }),
      ).toBeVisible();
      if (theme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
      expect(await seriousOrCriticalAxeViolations(page)).toEqual([]);
    });
  }
});

test.describe("overview responsive breakpoints", () => {
  for (const width of [360, 390, 768, 1024, 1440]) {
    test(`${width}px has no horizontal overflow, mobile cards and mobile ranked flows below 640px`, async ({ page }) => {
      await page.setViewportSize({
        width,
        height: width < 640 ? 800 : width < 1024 ? 1024 : 900,
      });
      await setAuthedSession(page);
      await mockApi(page);
      await page.goto("/executive?range=6h");

      await expect(
        page.getByRole("heading", { level: 1, name: "Engineer overview" }),
      ).toBeVisible();
      await expect(page.getByText("10.00 GB")).toBeVisible();

      const talkers = page.getByRole("region", { name: "Top talkers" });
      const flows = page.getByRole("region", { name: "Traffic flows" });
      const wan = page.getByRole("region", { name: "WAN utilization" });

      if (width < 640) {
        await expect(talkers.getByTestId("data-table-mobile")).toBeVisible();
        await expect(talkers.getByTestId("data-table-desktop")).toBeHidden();
        await expect(wan.getByTestId("data-table-mobile")).toBeVisible();
        await expect(wan.getByTestId("data-table-desktop")).toBeHidden();
        await expect(flows.getByTestId("sankey-ranked-list")).toBeVisible();
        await expect(flows.getByTestId("sankey-chart")).toBeHidden();
        await expect(flows.getByRole("list", { name: /ranked traffic flows/i })).toBeVisible();
      } else {
        await expect(talkers.getByTestId("data-table-mobile")).toBeHidden();
        await expect(talkers.getByTestId("data-table-desktop")).toBeVisible();
        await expect(wan.getByTestId("data-table-mobile")).toBeHidden();
        await expect(wan.getByTestId("data-table-desktop")).toBeVisible();
        await expect(flows.getByTestId("sankey-ranked-list")).toBeHidden();
        await expect(flows.getByTestId("sankey-chart")).toBeVisible();
      }

      await expectNoHorizontalOverflow(page);
    });
  }
});

test.describe("overview data states, chart alternatives and personas", () => {
  test("skeleton to populated transition keeps cumulative layout shift <= 0.1", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      sessionStorage.setItem("fgt-token", "token-executive");
      localStorage.setItem("fgt-theme", "boardroom-light");
      const target = window as unknown as { __cls?: number };
      target.__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
          if (!shift.hadRecentInput && typeof shift.value === "number") {
            target.__cls = (target.__cls ?? 0) + shift.value;
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
    });

    const delayed = async (route: Route, data: unknown) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      await fulfillJson(route, data);
    };
    await mockApi(page, {
      "/executive/overview": (route) => delayed(route, overviewFixture()),
      "/traffic/bandwidth": (route) => delayed(route, bandwidthFixture()),
      "/traffic/talkers": (route) => delayed(route, talkersFixture()),
      "/traffic/destinations": (route) => delayed(route, destinationsFixture()),
      "/traffic/sankey": (route) => delayed(route, sankeyFixture()),
    });

    await page.goto("/executive?range=6h");
    await expect(
      page.getByRole("heading", { level: 1, name: "Executive overview" }),
    ).toBeVisible();
    await expect(page.getByRole("status", { name: "Loading metric" }).first()).toBeVisible();
    await expect(page.getByRole("status", { name: "Loading chart" }).first()).toBeVisible();

    await expect(page.getByText("10.00 GB")).toBeVisible();
    await expect(
      page
        .getByRole("table", { name: "WAN interface utilization" })
        .getByText("Jakarta HQ — Primary ISP"),
    ).toBeVisible();
    await page.waitForTimeout(250);

    const cls = await page.evaluate(
      () => (window as unknown as { __cls?: number }).__cls ?? 0,
    );
    console.log(`[overview CLS] cumulative layout shift = ${cls.toFixed(4)}`);
    expect(cls).toBeLessThanOrEqual(0.1);
  });

  test("empty states expose guidance action that expands range and reloads data", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await setAuthedSession(page, "token-executive");
    await mockApi(page, {
      "/executive/overview": (route, _request, url) =>
        fulfillJson(route, isShortRange(url) ? emptyOverviewFixture() : overviewFixture()),
      "/traffic/bandwidth": (route, _request, url) =>
        fulfillJson(route, isShortRange(url) ? [] : bandwidthFixture()),
      "/traffic/talkers": (route, _request, url) =>
        fulfillJson(route, isShortRange(url) ? [] : talkersFixture()),
      "/traffic/destinations": (route, _request, url) =>
        fulfillJson(route, isShortRange(url) ? [] : destinationsFixture()),
      "/traffic/sankey": (route, _request, url) =>
        fulfillJson(route, isShortRange(url) ? { nodes: [], links: [] } : sankeyFixture()),
    });

    await page.goto("/executive?range=15m");
    await expect(page.getByText(/no device telemetry arrived in this range/i)).toBeVisible();
    await expect(page.getByText(/no wan interface data matched/i)).toBeVisible();
    const trend = page.getByRole("region", { name: "Traffic volume trend" });
    await expect(trend.getByText(/no traffic volume points matched/i)).toBeVisible();

    await trend.getByRole("button", { name: "Expand to last 24 hours" }).click();
    await expect(page).toHaveURL(/range=24h/);
    await expect(page.getByText("10.00 GB")).toBeVisible();
    await expect(
      page
        .getByRole("table", { name: "WAN interface utilization" })
        .getByText("Jakarta HQ — Primary ISP"),
    ).toBeVisible();
  });

  test("ClickHouse timeout shows guidance, collapsed technical details and retry recovers", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await setAuthedSession(page);
    let allowSuccess = false;
    await mockApi(page, {
      "/traffic/bandwidth": async (route) => {
        if (!allowSuccess) {
          await fulfillError(route, "clickhouse_timeout", "context deadline exceeded", 504);
        } else {
          await fulfillJson(route, bandwidthFixture());
        }
      },
    });

    await page.goto("/executive?range=6h");
    const trend = page.getByRole("region", { name: "Traffic volume trend" });
    await expect(trend.getByText("The query took too long")).toBeVisible({ timeout: 8000 });
    await expect(
      trend.getByText("This query is too large. Try a shorter time range or add a filter."),
    ).toBeVisible();
    const details = trend.locator("details");
    expect(await details.getAttribute("open")).toBeNull();

    await trend.getByText("Technical details").click();
    await expect(details).toHaveAttribute("open", "");
    await expect(details.getByText(/context deadline exceeded/)).toBeVisible();
    await expect(details.getByText(/clickhouse_timeout/)).toBeVisible();

    await expect(page.getByText("10.00 GB")).toBeVisible();
    allowSuccess = true;
    await trend.getByRole("button", { name: "Try again" }).click();
    await expect(trend.getByText("The query took too long")).toBeHidden();
    await expect(
      trend.getByRole("img", { name: /traffic volume trend/i }),
    ).toBeVisible();
  });

  test("partial panel failure leaves healthy panels visible", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setAuthedSession(page);
    await mockApi(page, {
      "/traffic/talkers": (route) =>
        fulfillError(route, "clickhouse_timeout", "talkers deadline exceeded", 504),
    });

    await page.goto("/executive?range=6h");
    await expect(page.getByText("10.00 GB")).toBeVisible();
    const talkers = page.getByRole("region", { name: "Top talkers" });
    await expect(talkers.getByText("The query took too long")).toBeVisible({ timeout: 8000 });
    await expect(
      page
        .getByRole("table", { name: "WAN interface utilization" })
        .getByText("Jakarta HQ — Primary ISP"),
    ).toBeVisible();
    await expect(
      page
        .getByRole("table", { name: "Top destinations" })
        .getByText("api.example.com"),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Traffic volume trend" }).getByRole("img", {
        name: /traffic volume trend/i,
      }),
    ).toBeVisible();
  });

  test("role strictly determines persona with zero Executive/Engineer view switcher", async ({ page, context }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setAuthedSession(page, "token-admin");
    await mockApi(page);
    await page.goto("/executive?range=6h");

    await expect(
      page.getByRole("heading", { level: 1, name: "Engineer overview" }),
    ).toBeVisible();
    await expect(page.getByText("10.00 GB")).toBeVisible();
    await expect(page.getByRole("region", { name: "Forensic shortcuts" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy source IP" }).first()).toBeVisible();
    await expect(page.getByRole("group", { name: "View" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Executive", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Engineer", exact: true })).toHaveCount(0);
    await expect(page.getByText("Engineer view", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Executive view", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Overview", exact: true }),
    ).toHaveAttribute("href", "/executive");

    const executivePage = await context.newPage();
    await executivePage.setViewportSize({ width: 1440, height: 900 });
    await setAuthedSession(executivePage, "token-executive");
    await mockApi(executivePage);
    await executivePage.goto("/executive?range=6h");

    await expect(
      executivePage.getByRole("heading", { level: 1, name: "Executive overview" }),
    ).toBeVisible();
    await expect(executivePage.getByText("10.00 GB")).toBeVisible();
    await expect(executivePage.getByRole("region", { name: "Forensic shortcuts" })).toHaveCount(0);
    await expect(executivePage.getByRole("group", { name: "View" })).toHaveCount(0);
    await expect(executivePage.getByRole("button", { name: "Executive", exact: true })).toHaveCount(0);
    await expect(executivePage.getByRole("button", { name: "Engineer", exact: true })).toHaveCount(0);
    await executivePage.close();

    const engineerPage = await context.newPage();
    await engineerPage.setViewportSize({ width: 1440, height: 900 });
    await setAuthedSession(engineerPage, "token-engineer");
    await mockApi(engineerPage);
    await engineerPage.goto("/executive?range=6h");

    await expect(
      engineerPage.getByRole("heading", { level: 1, name: "Engineer overview" }),
    ).toBeVisible();
    await expect(engineerPage.getByRole("group", { name: "View" })).toHaveCount(0);
    await expect(engineerPage.getByRole("button", { name: "Engineer", exact: true })).toHaveCount(0);
    await engineerPage.close();
  });

  test("charts expose accessible View as table alternatives", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setAuthedSession(page);
    await mockApi(page);
    await page.goto("/executive?range=6h");

    const trend = page.getByRole("region", { name: "Traffic volume trend" });
    await expect(trend.getByRole("img", { name: /traffic volume trend/i })).toBeVisible();
    await trend.getByRole("button", { name: "View as table" }).click();
    const trendTable = trend.getByRole("table", {
      name: "Traffic volume (syslog-based) data table",
    });
    await expect(trendTable).toBeVisible();
    await expect(trendTable.getByRole("columnheader", { name: "Device" })).toBeVisible();
    await expect(trendTable.getByText("400.00 MB")).toBeVisible();
    await trend.getByRole("button", { name: "View as chart" }).click();
    await expect(trend.getByRole("img", { name: /traffic volume trend/i })).toBeVisible();

    const flows = page.getByRole("region", { name: "Traffic flows" });
    await expect(flows.getByTestId("sankey-chart")).toBeVisible();
    await flows.getByRole("button", { name: "View as table" }).click();
    const flowsTable = flows.getByRole("table", { name: "Traffic flows data table" });
    await expect(flowsTable).toBeVisible();
    await expect(flowsTable.getByText("900.00 MB").first()).toBeVisible();
  });

  for (const theme of ["light", "dark"] as const) {
    for (const persona of ["executive", "engineer"] as const) {
      test(`/executive ${persona} has zero serious/critical axe violations in ${theme} theme`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.addInitScript(
          (state) => {
            sessionStorage.setItem(
              "fgt-token",
              state.persona === "executive" ? "token-executive" : "token-admin",
            );
            localStorage.setItem(
              "fgt-theme",
              state.theme === "dark" ? "noc-dark" : "boardroom-light",
            );
          },
          { theme, persona },
        );
        await mockApi(page);
        await page.goto("/executive?range=6h");
        await expect(
          page.getByRole("heading", {
            level: 1,
            name: persona === "engineer" ? "Engineer overview" : "Executive overview",
          }),
        ).toBeVisible();
        await expect(page.getByText("10.00 GB")).toBeVisible();
        if (theme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
        expect(await seriousOrCriticalAxeViolations(page)).toEqual([]);
      });
    }
  }
});
