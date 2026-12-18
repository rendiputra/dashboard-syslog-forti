import { test, expect, type Page, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const AUTH_USER = { id: 1, username: "admin", role: "admin" };

function sites() {
  return [
    { id: 1, code: "JKT", name: "Jakarta", timezone: "Asia/Jakarta", is_active: true, created_at: "", updated_at: "" },
    { id: 2, code: "SBY", name: "Surabaya", timezone: "Asia/Jakarta", is_active: true, created_at: "", updated_at: "" },
  ];
}

function haGroups() {
  return [
    { id: 1, site_id: 1, name: "HQ-HA", created_at: "", updated_at: "" },
    { id: 2, site_id: 2, name: "DC-HA", created_at: "", updated_at: "" },
  ];
}

function devices() {
  return [
    { devid: "FGT-01", vd: "root", site_id: 1, executive_label: "Jakarta HQ", active_in_clickhouse: true, created_at: "", updated_at: "" },
    { devid: "FGT-01", vd: "vdom2", site_id: 1, executive_label: "Jakarta HQ", active_in_clickhouse: true, created_at: "", updated_at: "" },
    { devid: "FGT-02", vd: "root", site_id: 2, executive_label: "Surabaya DC", active_in_clickhouse: true, created_at: "", updated_at: "" },
  ];
}

function interfaces() {
  return [
    { devid: "FGT-01", vd: "root", interface_name: "wan1", vwlname: "INET-HQ", capacity_mbps: 1000, display_label: "Jakarta HQ — Primary ISP", is_wan: true },
    { devid: "FGT-01", vd: "root", interface_name: "port1", vwlname: null, capacity_mbps: 1000, display_label: "LAN core", is_wan: false },
  ];
}

function overview() {
  return {
    active_devices: 3,
    active_device_vdoms: ["FGT-01/root", "FGT-01/vdom2", "FGT-02/root"],
    total_sent_bytes: 0,
    total_rcvd_bytes: 0,
    total_bytes: 0,
    wan_interfaces: [],
    threats_high_critical: 19,
    sdwan: { healthchecks: [] },
    conserve_mode_active: false,
    config_changes_non_system: 0,
    device_site_labels: { "FGT-01": "Jakarta HQ", "FGT-02": "Surabaya DC" },
    calculation_note: "Syslog-based traffic volume accounting",
    geoip_city_available: true,
  };
}

function securitySummary() {
  return [
    { subtype: "ips", severity: "critical", count: 4 },
    { subtype: "ips", severity: "high", count: 9 },
    { subtype: "webfilter", severity: "high", count: 6 },
    { subtype: "dns", severity: "medium", count: 11 },
    { subtype: "app-ctrl", severity: "low", count: 5 },
    { subtype: "dos", severity: "info", count: 2 },
  ];
}

function utmCountries() {
  return [
    { country_name: "Indonesia", iso2: "ID", iso3: "IDN", handled: true, count: 30 },
    { country_name: "United States", iso2: "US", iso3: "USA", handled: true, count: 8 },
    { country_name: "Singapore", iso2: "SG", iso3: "SGP", handled: true, count: 4 },
    { country_name: "Reserved", iso2: null, iso3: null, handled: false, count: 3 },
  ];
}

function attackMap() {
  return [
    {
      srcip: "203.0.113.20",
      count: 12,
      city: { ip: "203.0.113.20", city: "Amsterdam", country: "Netherlands", iso2: "NL", lat: 52.37, lon: 4.9 },
    },
    {
      srcip: "198.51.100.30",
      count: 5,
      city: { ip: "198.51.100.30", city: "Singapore", country: "Singapore", iso2: "SG", lat: 1.35, lon: 103.82 },
    },
  ];
}

function utmTopDhost() {
  return [
    { dhost: "malware.example", category: "Malware", severity: "critical", count: 42 },
    { dhost: "phishing.example", category: "Phishing", severity: "high", count: 17 },
  ];
}

function utmEvents() {
  return [
    {
      ts: "2026-12-18T08:00:00.000Z",
      devid: "FGT-01",
      vd: "root",
      subtype: "ips",
      severity: "critical",
      action: "blocked",
      srcip: "203.0.113.20",
      dstip: "10.10.20.15",
      dstport: 443,
      user: "alice",
      srccountry: "Netherlands",
      dstcountry: "Indonesia",
      policyid: 101,
      attack_name: "Apache Log4j RCE",
      cve: "CVE-2021-44228",
      category: "Malware",
      dhost: "malware.example",
      url: "https://malware.example/exploit",
      filename: "",
      direction: "incoming",
      sessionid: 9001,
      msg: "IPS signature matched",
    },
  ];
}

function vpnSummary() {
  return [
    { subtype: "vpn", action: "tunnel-up", count: 12 },
    { subtype: "vpn", action: "tunnel-down", count: 3 },
    { subtype: "user", action: "login-success", count: 20 },
    { subtype: "user", action: "ssl-login-fail", count: 7 },
  ];
}

function vpnBruteForce() {
  return [
    {
      remip: "203.0.113.20",
      user: "bob",
      remcountry: "Netherlands",
      iso2: "NL",
      fails: 12,
      city: { ip: "203.0.113.20", city: "Amsterdam", country: "Netherlands", iso2: "NL", lat: 52.37, lon: 4.9 },
    },
    { remip: "198.51.100.30", user: "", remcountry: "Singapore", iso2: "SG", fails: 4, city: null },
    { remip: "192.0.2.44", user: "alice", remcountry: "Reserved", iso2: null, fails: 1, city: null },
  ];
}

function vpnEvents() {
  return [
    {
      ts: "2026-12-18T08:01:00.000Z",
      devid: "FGT-01",
      vd: "root",
      subtype: "vpn",
      action: "ssl-login-fail",
      tunneltype: "ssl",
      tunnelname: "SSL-VPN",
      user: "bob",
      user_group: "remoteusers",
      remip: "203.0.113.20",
      remcountry: "Netherlands",
      tunnelip: "10.20.0.5",
      duration: 0,
      sentbyte: 0,
      rcvdbyte: 0,
      reason: "ssl-login-fail",
      msg: "SSL VPN login failed",
    },
  ];
}

function sdwanSeries() {
  return [
    { ts: "2026-12-18T08:00:00.000Z", devid: "FGT-01", vd: "root", healthcheck: "INET-HQ", interface: "wan1", eventtype: "probe", status: "up", latency_ms: 18, jitter_ms: 2, packetloss_pc: 0 },
    { ts: "2026-12-18T08:05:00.000Z", devid: "FGT-01", vd: "root", healthcheck: "INET-HQ", interface: "wan1", eventtype: "probe", status: "down", latency_ms: 120, jitter_ms: 30, packetloss_pc: 5 },
    { ts: "2026-12-18T08:10:00.000Z", devid: "FGT-01", vd: "root", healthcheck: "INET-HQ", interface: "wan1", eventtype: "probe", status: "up", latency_ms: 20, jitter_ms: 3, packetloss_pc: 0 },
    { ts: "2026-12-18T08:00:00.000Z", devid: "FGT-02", vd: "root", healthcheck: "MPLS-DC", interface: "wan2", eventtype: "probe", status: "up", latency_ms: 25, jitter_ms: 4, packetloss_pc: 0 },
    { ts: "2026-12-18T08:10:00.000Z", devid: "FGT-02", vd: "root", healthcheck: "MPLS-DC", interface: "wan2", eventtype: "failover", status: "down", latency_ms: 80, jitter_ms: 20, packetloss_pc: 2 },
  ];
}

function health() {
  return [
    { ts: "2026-12-18T07:50:00.000Z", devid: "FGT-01", devname: "FGT-JKT-01", vd: "root", cpu_pct: 48, mem_pct: 60, disk_pct: 42, total_sessions: 900, setup_rate_cps: 60, conserve_mode: 0 },
    { ts: "2026-12-18T08:00:00.000Z", devid: "FGT-01", devname: "FGT-JKT-01", vd: "root", cpu_pct: 62, mem_pct: 70, disk_pct: 44, total_sessions: 1200, setup_rate_cps: 84, conserve_mode: 0 },
    { ts: "2026-12-18T08:00:00.000Z", devid: "FGT-02", devname: "FGT-SBY-01", vd: "root", cpu_pct: 38, mem_pct: 52, disk_pct: 30, total_sessions: 400, setup_rate_cps: 25, conserve_mode: 0 },
  ];
}

function clockSkew() {
  return [
    { devid: "FGT-01", p95_abs_skew_sec: 1.2, max_abs_skew_sec: 2.5, avg_signed_skew_sec: -0.4, samples: 120 },
    { devid: "FGT-02", p95_abs_skew_sec: 8.4, max_abs_skew_sec: 12.1, avg_signed_skew_sec: 3.2, samples: 90 },
  ];
}

function alertRules() {
  return [
    { id: 1, name: "UTM high spike", module: "security", condition: { threshold: 10, severity: "high" }, severity: "warning", is_enabled: true, created_by: 1, created_at: "2026-12-17T08:00:00.000Z", updated_at: "2026-12-17T08:00:00.000Z" },
    { id: 2, name: "VPN brute force", module: "vpn", condition: { fails: 5 }, severity: "critical", is_enabled: false, created_by: 1, created_at: "2026-12-17T09:00:00.000Z", updated_at: "2026-12-17T09:00:00.000Z" },
  ];
}

function adminUsers() {
  return [
    { id: 1, username: "admin", role: "admin", display_name: "Platform Admin", is_active: true, created_at: "2026-12-01T08:00:00.000Z", updated_at: "2026-12-01T08:00:00.000Z" },
    { id: 2, username: "engineer", role: "network_engineer", display_name: "Network Engineer", is_active: true, created_at: "2026-12-02T08:00:00.000Z", updated_at: "2026-12-02T08:00:00.000Z" },
    { id: 3, username: "executive", role: "executive", display_name: "Board Executive", is_active: false, created_at: "2026-12-03T08:00:00.000Z", updated_at: "2026-12-03T08:00:00.000Z" },
  ];
}

function auditLog() {
  return [
    { id: 1, user_id: 1, action: "alert_rule.create", target_type: "alert_rule", target_id: "1", details: { name: "UTM high spike", module: "security" }, ip: "10.10.1.50", created_at: "2026-12-18T08:00:00.000Z" },
    { id: 2, user_id: 2, action: "metadata.site.update", target_type: "site", target_id: "1", details: null, ip: "10.10.1.60", created_at: "2026-12-18T08:05:00.000Z" },
    { id: 3, user_id: 3, action: "user.deactivate", target_type: "user", target_id: "3", details: "legacy detail text", ip: "10.10.1.70", created_at: "2026-12-18T08:10:00.000Z" },
  ];
}

async function fulfillJson(route: Route, data: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify({ data }),
  });
}

async function mockApi(page: Page, options: { geoipAvailable?: boolean } = {}) {
  const state = {
    sites: sites(),
    haGroups: haGroups(),
    devices: devices(),
    interfaces: interfaces(),
    alerts: alertRules(),
    users: adminUsers(),
    audit: auditLog(),
    nextId: 100,
  };

  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const method = request.method();

    if (path === "/auth/me") {
      await fulfillJson(route, AUTH_USER);
      return;
    }
    if (path === "/metadata/sites") {
      if (method === "GET") return fulfillJson(route, state.sites);
      if (method === "POST") {
        const body = request.postDataJSON() as Record<string, unknown>;
        const created = { ...body, id: state.nextId++, created_at: "2026-12-18T08:00:00.000Z", updated_at: "2026-12-18T08:00:00.000Z" };
        state.sites.push(created as (typeof state.sites)[number]);
        return fulfillJson(route, created, 201);
      }
    }
    const siteMatch = /^\/metadata\/sites\/(\d+)$/.exec(path);
    if (siteMatch) {
      const id = Number(siteMatch[1]);
      if (method === "PUT") {
        const body = request.postDataJSON() as Record<string, unknown>;
        state.sites = state.sites.map((site) => (site.id === id ? { ...site, ...body } : site)) as typeof state.sites;
        return fulfillJson(route, { ...state.sites.find((site) => site.id === id) });
      }
      if (method === "DELETE") {
        state.sites = state.sites.filter((site) => site.id !== id);
        return route.fulfill({ status: 204, body: "" });
      }
    }
    if (path === "/metadata/ha-groups") return fulfillJson(route, state.haGroups);
    if (path === "/metadata/devices") return fulfillJson(route, state.devices);
    if (path === "/metadata/interfaces") {
      const wanOnly = url.searchParams.get("wan_only") === "true";
      return fulfillJson(route, state.interfaces.filter((item) => !wanOnly || item.is_wan));
    }
    if (path === "/executive/overview") {
      return fulfillJson(route, { ...overview(), geoip_city_available: options.geoipAvailable ?? true });
    }

    if (path === "/security/summary") return fulfillJson(route, securitySummary());
    if (path === "/security/top-dhost") return fulfillJson(route, utmTopDhost());
    if (path === "/security/countries") return fulfillJson(route, utmCountries());
    if (path === "/security/attack-map") return fulfillJson(route, attackMap());
    if (path === "/security/events") return fulfillJson(route, utmEvents());

    if (path === "/vpn/summary") return fulfillJson(route, vpnSummary());
    if (path === "/vpn/brute-force") return fulfillJson(route, vpnBruteForce());
    if (path === "/vpn/events") return fulfillJson(route, vpnEvents());

    if (path === "/sdwan/series") return fulfillJson(route, sdwanSeries());
    if (path === "/system/health") return fulfillJson(route, health());
    if (path === "/system/clock-skew") return fulfillJson(route, clockSkew());

    if (path === "/alerts/rules") {
      if (method === "GET") return fulfillJson(route, state.alerts);
      if (method === "POST") {
        const body = request.postDataJSON() as Record<string, unknown>;
        const created = {
          ...body,
          id: state.nextId++,
          created_by: 1,
          created_at: "2026-12-18T08:00:00.000Z",
          updated_at: "2026-12-18T08:00:00.000Z",
        };
        state.alerts.push(created as (typeof state.alerts)[number]);
        return fulfillJson(route, created, 201);
      }
    }
    const alertMatch = /^\/alerts\/rules\/(\d+)$/.exec(path);
    if (alertMatch) {
      const id = Number(alertMatch[1]);
      if (method === "PUT") {
        const body = request.postDataJSON() as Record<string, unknown>;
        state.alerts = state.alerts.map((rule) => (rule.id === id ? { ...rule, ...body } : rule)) as typeof state.alerts;
        return fulfillJson(route, state.alerts.find((rule) => rule.id === id));
      }
      if (method === "DELETE") {
        state.alerts = state.alerts.filter((rule) => rule.id !== id);
        return route.fulfill({ status: 204, body: "" });
      }
    }

    if (path === "/admin/users") {
      if (method === "GET") return fulfillJson(route, state.users);
      if (method === "POST") {
        const body = request.postDataJSON() as Record<string, unknown>;
        const { password: _password, ...safe } = body;
        void _password;
        const created = {
          ...safe,
          id: state.nextId++,
          created_at: "2026-12-18T08:00:00.000Z",
          updated_at: "2026-12-18T08:00:00.000Z",
        };
        state.users.push(created as (typeof state.users)[number]);
        return fulfillJson(route, created, 201);
      }
    }
    const userMatch = /^\/admin\/users\/(\d+)$/.exec(path);
    if (userMatch) {
      const id = Number(userMatch[1]);
      if (method === "PUT") {
        const body = request.postDataJSON() as Record<string, unknown>;
        state.users = state.users.map((user) => (user.id === id ? { ...user, ...body } : user)) as typeof state.users;
        return fulfillJson(route, state.users.find((user) => user.id === id));
      }
      if (method === "DELETE") {
        state.users = state.users.filter((user) => user.id !== id);
        return route.fulfill({ status: 204, body: "" });
      }
    }

    if (path === "/admin/audit-log") {
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? "100") || 100));
      return fulfillJson(route, state.audit.slice(0, limit));
    }

    if (path === "/traffic/sankey") return fulfillJson(route, { nodes: [], links: [] });
    return fulfillJson(route, []);
  });
}

async function setAuthedSession(page: Page, theme: "light" | "dark" = "light") {
  await page.addInitScript((value) => {
    sessionStorage.setItem("fgt-token", "token-admin");
    localStorage.setItem("fgt-theme", value);
  }, theme === "dark" ? "noc-dark" : "boardroom-light");
}

function trackConsole(page: Page): string[] {
  const issues: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      issues.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => issues.push(`pageerror: ${error.message}`));
  return issues;
}

async function expectNoHorizontalOverflow(page: Page) {
  const result = await page.evaluate(() => {
    const innerWidth = window.innerWidth;
    const offenders = Array.from(document.querySelectorAll("body *"))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName,
          className: typeof element.className === "string" ? element.className.slice(0, 160) : "",
          text: (element.textContent ?? "").trim().slice(0, 60),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        };
      })
      .filter((item) => item.right > innerWidth + 1)
      .slice(0, 12);
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth,
      offenders,
    };
  });
  expect(result.overflow, JSON.stringify(result)).toBe(false);
}

async function seriousOrCriticalAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
}

const OPS_PAGES = [
  {
    name: "security",
    path: "/security?range=6h&view=eng",
    heading: "Security & UTM",
    prepare: async (page: Page) => {
      await expect(page.getByRole("img", { name: "World choropleth map of threats by country" })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "vpn",
    path: "/vpn?range=6h&view=eng",
    heading: "VPN, remote access & authentication",
    prepare: async (page: Page) => {
      await expect(page.getByRole("table", { name: "Brute-force detection" })).toBeVisible();
    },
  },
  {
    name: "sdwan",
    path: "/sdwan?range=6h&view=eng",
    heading: "SD-WAN & ISP SLA",
    prepare: async (page: Page) => {
      await expect(page.getByRole("img", { name: "SD-WAN latency, jitter, and packet loss chart" })).toBeVisible();
    },
  },
  {
    name: "health",
    path: "/system/health?range=6h&view=eng",
    heading: "Device health",
    prepare: async (page: Page) => {
      await expect(
        page.getByRole("img", { name: /Device health time series for CPU, memory, disk, sessions, and CPS/i }),
      ).toBeVisible();
      await expect(page.getByRole("table", { name: "Latest health per device" })).toBeVisible();
    },
  },
  {
    name: "alerts",
    path: "/alerts",
    heading: "Alert rules",
    prepare: async (page: Page) => {
      await expect(page.getByRole("table", { name: "Alert rules" })).toBeVisible();
    },
  },
  {
    name: "metadata",
    path: "/admin/metadata",
    heading: "Network metadata",
    prepare: async (page: Page) => {
      await expect(page.getByRole("table", { name: "Sites" })).toBeVisible();
    },
  },
  {
    name: "users",
    path: "/admin/users",
    heading: "User management",
    prepare: async (page: Page) => {
      await expect(page.getByRole("table", { name: "Users" })).toBeVisible();
    },
  },
  {
    name: "audit-log",
    path: "/admin/audit-log",
    heading: "Application audit log",
    prepare: async (page: Page) => {
      await expect(page.getByRole("table", { name: "Audit log" })).toBeVisible();
    },
  },
];

test.describe("ops and admin responsive, view modes and console health", () => {
  for (const width of [360, 390, 768, 1024, 1440]) {
    test(`${width}px renders all eight pages with zero horizontal overflow and zero console issues`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({
        width,
        height: width < 640 ? 900 : width < 1024 ? 1024 : 960,
      });
      await setAuthedSession(page);
      await mockApi(page);
      const issues = trackConsole(page);

      await page.goto("/security?range=6h&view=eng");
      await expect(page.getByRole("heading", { level: 1, name: "Security & UTM" })).toBeVisible();
      await expect(page.getByRole("img", { name: "World choropleth map of threats by country" })).toBeVisible({ timeout: 15_000 });
      if (width < 640) {
        await expect(page.getByTestId("data-table-mobile").first()).toBeVisible();
      } else {
        await expect(page.getByRole("table", { name: "UTM summary" })).toBeVisible();
      }
      await expectNoHorizontalOverflow(page);
      await page.waitForTimeout(150);
      expect(issues, "security console issues").toEqual([]);

      await page.goto("/vpn?range=6h&view=eng");
      await expect(page.getByRole("heading", { level: 1, name: "VPN, remote access & authentication" })).toBeVisible();
      if (width < 640) {
        await expect(page.getByTestId("data-table-mobile").first()).toBeVisible();
      } else {
        await expect(page.getByRole("table", { name: "Brute-force detection" })).toBeVisible();
      }
      await expectNoHorizontalOverflow(page);
      await page.waitForTimeout(150);
      expect(issues, "vpn console issues").toEqual([]);

      await page.goto("/sdwan?range=6h&view=eng");
      await expect(page.getByRole("heading", { level: 1, name: "SD-WAN & ISP SLA" })).toBeVisible();
      await expect(page.getByRole("img", { name: "SD-WAN latency, jitter, and packet loss chart" })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await page.waitForTimeout(150);
      expect(issues, "sdwan console issues").toEqual([]);

      await page.goto("/system/health?range=6h&view=eng");
      await expect(page.getByRole("heading", { level: 1, name: "Device health" })).toBeVisible();
      await expect(
        page.getByRole("img", { name: /Device health time series for CPU, memory, disk, sessions, and CPS/i }),
      ).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await page.waitForTimeout(150);
      expect(issues, "health console issues").toEqual([]);

      await page.goto("/alerts");
      await expect(page.getByRole("heading", { level: 1, name: "Alert rules" })).toBeVisible();
      if (width < 640) {
        await expect(page.getByTestId("data-table-mobile").first()).toBeVisible();
      } else {
        await expect(page.getByRole("table", { name: "Alert rules" })).toBeVisible();
      }
      await expectNoHorizontalOverflow(page);
      await page.waitForTimeout(150);
      expect(issues, "alerts console issues").toEqual([]);

      await page.goto("/admin/metadata");
      await expect(page.getByRole("heading", { level: 1, name: "Network metadata" })).toBeVisible();
      if (width < 640) {
        await expect(page.getByTestId("data-table-mobile").first()).toBeVisible();
      } else {
        await expect(page.getByRole("table", { name: "Sites" })).toBeVisible();
      }
      await expectNoHorizontalOverflow(page);
      await page.waitForTimeout(150);
      expect(issues, "metadata console issues").toEqual([]);

      await page.goto("/admin/users");
      await expect(page.getByRole("heading", { level: 1, name: "User management" })).toBeVisible();
      if (width < 640) {
        await expect(page.getByTestId("data-table-mobile").first()).toBeVisible();
      } else {
        await expect(page.getByRole("table", { name: "Users" })).toBeVisible();
      }
      await expectNoHorizontalOverflow(page);
      await page.waitForTimeout(150);
      expect(issues, "users console issues").toEqual([]);

      await page.goto("/admin/audit-log");
      await expect(page.getByRole("heading", { level: 1, name: "Application audit log" })).toBeVisible();
      if (width < 640) {
        await expect(page.getByTestId("data-table-mobile").first()).toBeVisible();
      } else {
        await expect(page.getByRole("table", { name: "Audit log" })).toBeVisible();
      }
      await expectNoHorizontalOverflow(page);
      await page.waitForTimeout(150);
      expect(issues, "audit log console issues").toEqual([]);
    });
  }

  test("security, sdwan, and system health charts expose working View as table alternatives", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 960 });
    await setAuthedSession(page);
    await mockApi(page);

    await page.goto("/security?range=6h&view=eng");
    const securityMap = page.getByRole("region", { name: "Threat map" });
    await expect(securityMap.getByRole("img", { name: "World choropleth map of threats by country" })).toBeVisible({ timeout: 15_000 });
    await securityMap.getByRole("button", { name: "View as table" }).click();
    const securityTable = securityMap.getByRole("table", { name: "Threat map data table" });
    await expect(securityTable).toBeVisible();
    await expect(securityTable.getByText("Indonesia")).toBeVisible();
    await expect(securityTable.getByText("Reserved / Unknown").first()).toBeVisible();
    await expect(securityTable.getByText(/Amsterdam/)).toBeVisible();
    await securityMap.getByRole("button", { name: "View as chart" }).click();
    await expect(securityMap.getByRole("img", { name: "World choropleth map of threats by country" })).toBeVisible();
    await expect(securityMap.getByRole("button", { name: "Reset view" })).toBeVisible();

    const events = page.getByRole("region", { name: "UTM events" });
    const eventsTable = events.getByRole("table", { name: "UTM events" });
    await expect(eventsTable).toBeVisible();
    await expect(eventsTable.getByText("Apache Log4j RCE")).toBeVisible();
    const subtypeTrigger = events.getByRole("combobox", { name: "Subtype" });
    await expect(subtypeTrigger).toContainText("All subtypes");
    await subtypeTrigger.click();
    await expect(page.getByRole("option", { name: "ips", exact: true })).toBeVisible();
    await expect(page.getByRole("option", { name: "webfilter", exact: true })).toBeVisible();
    await expect(page.getByRole("option", { name: "virus", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/sdwan?range=6h&view=eng");
    const sla = page.getByRole("region", { name: "SD-WAN SLA chart" });
    await expect(sla.getByRole("img", { name: "SD-WAN latency, jitter, and packet loss chart" })).toBeVisible();
    await sla.getByRole("button", { name: "View as table" }).click();
    const slaTable = sla.getByRole("table", { name: "Latency, jitter & packet loss data table" });
    await expect(slaTable).toBeVisible();
    await expect(slaTable.getByRole("columnheader", { name: "Latency (ms)" })).toBeVisible();
    await expect(slaTable.getByText("INET-HQ").first()).toBeVisible();
    await expect(slaTable.getByText("failover").first()).toBeVisible();
    await sla.getByRole("button", { name: "View as chart" }).click();
    await expect(sla.getByRole("img", { name: "SD-WAN latency, jitter, and packet loss chart" })).toBeVisible();

    await page.goto("/system/health?range=6h&view=eng");
    const trend = page.getByRole("region", { name: "Health metrics trend" });
    await expect(
      trend.getByRole("img", { name: /Device health time series for CPU, memory, disk, sessions, and CPS/i }),
    ).toBeVisible();
    await trend.getByRole("button", { name: "View as table" }).click();
    const healthTable = trend.getByRole("table", { name: "CPU, memory, disk, sessions & CPS data table" });
    await expect(healthTable).toBeVisible();
    await expect(healthTable.getByRole("columnheader", { name: "CPS (setup_rate_cps)" })).toBeVisible();
    await expect(healthTable.getByText("FGT-01/root").first()).toBeVisible();
    await trend.getByRole("button", { name: "View as chart" }).click();
    await expect(
      trend.getByRole("img", { name: /Device health time series for CPU, memory, disk, sessions, and CPS/i }),
    ).toBeVisible();
  });

  test("security GeoIP unavailable state stays concise and keeps the country map", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await setAuthedSession(page);
    await mockApi(page, { geoipAvailable: false });
    await page.goto("/security?range=6h");
    await expect(page.getByRole("heading", { level: 1, name: "Security & UTM" })).toBeVisible();
    await expect(page.getByText("Not installed", { exact: true })).toBeVisible();
    await expect(page.getByText("Country map only", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "About UTM severity and map scope" }),
    ).toHaveCount(0);
    const map = page.getByRole("region", { name: "Threat map" });
    await expect(map.getByText("GeoIP City unavailable")).toBeVisible();
    await expect(map.getByText(/\.mmdb.*not installed/i)).toBeVisible();
    await expect(map.getByRole("img", { name: "World choropleth map of threats by country" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(map.getByRole("button", { name: "Reset view" })).toBeVisible();
    await expect(map.getByText(/aggregate across all devices/i)).toHaveCount(0);
  });

  test("alerts, metadata, and users CRUD dialogs show toasts and complete mutations", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 960 });
    await setAuthedSession(page);
    await mockApi(page);
    const issues = trackConsole(page);

    await page.goto("/alerts");
    const alertTable = page.getByRole("table", { name: "Alert rules" });
    await expect(alertTable).toBeVisible();
    await page.getByRole("button", { name: "Create alert rule" }).click();
    const alertDialog = page.getByRole("dialog", { name: "Create alert rule" });
    await expect(alertDialog).toBeVisible();
    await alertDialog.getByLabel("Name").fill("E2E alert");
    await alertDialog.getByLabel("Module").fill("security");
    await alertDialog.getByRole("button", { name: "Save rule" }).click();
    await expect(page.getByText("Alert rule created", { exact: true })).toBeVisible();
    await expect(alertDialog).toBeHidden();
    await expect(alertTable.getByText("E2E alert")).toBeVisible();
    await alertTable.getByRole("button", { name: "Disable alert rule E2E alert" }).click();
    await expect(page.getByText("Alert rule disabled", { exact: true })).toBeVisible();
    await expect(alertTable.getByRole("button", { name: "Enable alert rule E2E alert" })).toBeVisible();

    await page.goto("/admin/metadata");
    await expect(page.getByRole("table", { name: "Sites" })).toBeVisible();
    await page.getByRole("tab", { name: "Devices" }).click();
    const devicesTable = page.getByRole("table", { name: "Devices" });
    await expect(devicesTable).toBeVisible();
    await expect(devicesTable.getByText("Active in ClickHouse").first()).toBeVisible();
    await page.getByRole("tab", { name: "Sites" }).click();
    await expect(page.getByRole("table", { name: "Sites" })).toBeVisible();
    await page.getByRole("button", { name: "Create site" }).click();
    const siteDialog = page.getByRole("dialog", { name: "Create site" });
    await expect(siteDialog).toBeVisible();
    await siteDialog.getByLabel("Code").fill("MDN");
    await siteDialog.getByLabel("Name").fill("Medan");
    await siteDialog.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Site created", { exact: true })).toBeVisible();
    await expect(siteDialog).toBeHidden();
    await expect(page.getByRole("table", { name: "Sites" }).getByText("Medan")).toBeVisible();

    await page.goto("/admin/users");
    const userTable = page.getByRole("table", { name: "Users" });
    await expect(userTable).toBeVisible();
    await page.getByRole("button", { name: "Create user" }).click();
    const userDialog = page.getByRole("dialog", { name: "Create user" });
    await expect(userDialog).toBeVisible();
    await userDialog.getByLabel("Username").fill("e2euser");
    await userDialog.getByLabel("Password").fill("password123");
    await userDialog.getByRole("button", { name: "Save user" }).click();
    await expect(page.getByText("User created", { exact: true })).toBeVisible();
    await expect(userDialog).toBeHidden();
    await expect(userTable.getByText("e2euser")).toBeVisible();
    await userTable.getByRole("button", { name: "Delete user e2euser" }).click();
    const deleteDialog = page.getByRole("dialog", { name: "Delete user?" });
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole("button", { name: "Delete user" }).click();
    await expect(page.getByText("User deleted", { exact: true })).toBeVisible();
    await expect(deleteDialog).toBeHidden();
    await expect(userTable.getByText("e2euser")).toHaveCount(0);

    await page.waitForTimeout(150);
    expect(issues).toEqual([]);
  });
});

test.describe("ops and admin accessibility (Light & Dark)", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`all eight pages have zero serious/critical axe violations in ${theme} theme`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await setAuthedSession(page, theme);
      await mockApi(page);

      for (const target of OPS_PAGES) {
        await page.goto(target.path);
        await expect(page.getByRole("heading", { level: 1, name: target.heading })).toBeVisible();
        await target.prepare(page);
        if (theme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
        const violations = await seriousOrCriticalAxeViolations(page);
        expect(violations, `${target.name} (${theme}): ${JSON.stringify(violations)}`).toEqual([]);
      }
    });
  }
});
