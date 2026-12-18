import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const SITES = [
  { id: 1, code: "JKT", name: "Jakarta", timezone: "Asia/Jakarta", is_active: true, created_at: "", updated_at: "" },
  { id: 2, code: "SBY", name: "Surabaya", timezone: "Asia/Jakarta", is_active: true, created_at: "", updated_at: "" },
];

const DEVICES = [
  { devid: "FGT-01", vd: "root", site_id: 1, executive_label: "Jakarta HQ", active_in_clickhouse: true, created_at: "", updated_at: "" },
  { devid: "FGT-02", vd: "root", site_id: 2, executive_label: "Surabaya DC", active_in_clickhouse: true, created_at: "", updated_at: "" },
];

const AUTH_USER = { id: 1, username: "qa-admin", role: "admin" };

function overviewFixture() {
  return {
    active_devices: 2,
    active_device_vdoms: ["FGT-01/root", "FGT-02/root"],
    total_sent_bytes: 4 * 1024 ** 3,
    total_rcvd_bytes: 6 * 1024 ** 3,
    total_bytes: 10 * 1024 ** 3,
    wan_interfaces: [
      {
        devid: "FGT-01",
        vd: "root",
        interface_name: "wan1",
        display_label: "Jakarta HQ — Primary ISP",
        capacity_mbps: 1000,
        tx_mbps: 120,
        rx_mbps: 420,
        total_mbps: 540,
        utilization_pct: 42,
        peak_utilization_pct: 68,
      },
    ],
    threats_high_critical: 3,
    sdwan: {
      healthchecks: [
        { healthcheck: "INET-HQ", status: "up", latency_ms: 18, jitter_ms: 2, packetloss_pc: 0, last_ts: "2026-12-18T08:00:00.000Z" },
      ],
    },
    conserve_mode_active: false,
    config_changes_non_system: 2,
    device_site_labels: { "FGT-01\u0000root": { site_id: 1, executive_label: "Jakarta HQ" } },
    calculation_note:
      "Utilization uses syslog Traffic Volume Accounting (eff_sentbyte/eff_rcvdbyte), not wire-rate SNMP.",
    geoip_city_available: true,
  };
}

function bandwidthFixture() {
  return [
    {
      bucket: "2026-12-18T00:00:00.000Z",
      devid: "FGT-01",
      vd: "root",
      vwlname: "INET-HQ",
      sent_bytes: 400 * 1024 ** 2,
      rcvd_bytes: 800 * 1024 ** 2,
      closed_cnt: 120,
      log_cnt: 180,
    },
    {
      bucket: "2026-12-18T00:05:00.000Z",
      devid: "FGT-01",
      vd: "root",
      vwlname: "INET-HQ",
      sent_bytes: 520 * 1024 ** 2,
      rcvd_bytes: 700 * 1024 ** 2,
      closed_cnt: 132,
      log_cnt: 190,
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
      devid: "FGT-02",
      vd: "root",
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
      city: null,
    },
  ];
}

function servicesFixture() {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      service: "HTTPS",
      app: "Web browsing",
      appcat: "Web",
      apprisk: "medium",
      dstport: 443,
      proto: 6,
      action: "accept",
      sent_bytes: 500_000_000,
      rcvd_bytes: 1_400_000_000,
      closed_cnt: 900,
    },
  ];
}

function policiesFixture() {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      policyid: 101,
      policyname: "Allow web outbound",
      srcintf: "port1",
      dstintf: "wan1",
      status: "accept",
      hit_count: 980,
      total_bytes: 1_900_000_000,
      zero_hit: false,
    },
  ];
}

function sankeyFixture() {
  return {
    nodes: ["port1", "Web", "wan1/INET-HQ", "accept"],
    links: [
      { source: "port1", target: "Web", value_bytes: 1024 ** 3, closed_cnt: 2000 },
      { source: "Web", target: "wan1/INET-HQ", value_bytes: 1024 ** 3, closed_cnt: 2000 },
      { source: "wan1/INET-HQ", target: "accept", value_bytes: 1024 ** 3, closed_cnt: 2000 },
    ],
  };
}

function configAuditFixture() {
  const base = {
    ts: "2026-12-18T08:30:00.000Z",
    ingest_ts: "2026-12-18T08:30:01.000Z",
    devid: "FGT-01",
    devname: "fgt-jkt-01",
    vd: "root",
    logid: "0100044544",
    admin_user: "admin",
    ui_raw: "GUI",
    ui_channel: "GUI",
    admin_ip: "10.10.1.50",
    is_system_event: false,
    action: "edit",
    cfgpath: "firewall.policy",
    cfgobj: "101",
    cfgattr_raw: "edit firewall.policy 101: action deny -> accept",
    cfgattr_parse_ok: true,
    changes: [{ attr: "action", old_val: "deny", new_val: "accept" }],
    cli_command: "config firewall policy",
    msg: "Policy edited by admin",
  };
  return [
    base,
    {
      ...base,
      ts: "2026-12-18T08:35:00.000Z",
      cfgobj: "wan1",
      cfgpath: "system.interface",
      logid: "0100044546",
      admin_user: "ops",
      ui_raw: "CLI",
      ui_channel: "CLI",
      cfgattr_raw: 'edit "wan1"\n set alias "ISP Primary"\nnext',
      cfgattr_parse_ok: false,
      changes: [],
      cli_command: "config system interface",
      msg: "Interface edited by ops",
    },
  ];
}

async function fulfillJson(route: Parameters<Parameters<Page["route"]>[1]>[0], data: unknown, status = 200) {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ data }) });
}

async function mockApi(page: Page) {
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const method = request.method();

    if (path === "/auth/login" && method === "POST") {
      const body = request.postDataJSON() as { username?: string; password?: string };
      if (body.username === "admin" && body.password === "secret") {
        await fulfillJson(route, { token: "token-admin", token_type: "Bearer", user: AUTH_USER });
      } else {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "unauthorized", message: "Invalid credentials" } }),
        });
      }
      return;
    }
    if (path === "/auth/me") return fulfillJson(route, AUTH_USER);
    if (path === "/metadata/sites") return fulfillJson(route, SITES);
    if (path === "/metadata/devices") return fulfillJson(route, DEVICES);
    if (path === "/metadata/ha-groups") return fulfillJson(route, []);
    if (path === "/metadata/interfaces") return fulfillJson(route, []);

    if (path === "/executive/overview") return fulfillJson(route, overviewFixture());
    if (path === "/traffic/bandwidth") return fulfillJson(route, bandwidthFixture());
    if (path === "/traffic/talkers") return fulfillJson(route, talkersFixture());
    if (path === "/traffic/destinations") return fulfillJson(route, destinationsFixture());
    if (path === "/traffic/services") return fulfillJson(route, servicesFixture());
    if (path === "/traffic/policies") return fulfillJson(route, policiesFixture());
    if (path === "/traffic/sankey") return fulfillJson(route, sankeyFixture());

    if (path === "/security/summary") {
      return fulfillJson(route, [
        { subtype: "ips", severity: "critical", count: 4 },
        { subtype: "webfilter", severity: "high", count: 6 },
      ]);
    }
    if (path === "/security/top-dhost") {
      return fulfillJson(route, [
        { dhost: "malware.example", category: "Malware", severity: "critical", count: 42 },
      ]);
    }
    if (path === "/security/countries") {
      return fulfillJson(route, [
        { country_name: "Indonesia", iso2: "ID", iso3: "IDN", handled: true, count: 30 },
        { country_name: "Reserved", iso2: null, iso3: null, handled: false, count: 3 },
      ]);
    }
    if (path === "/security/attack-map") {
      return fulfillJson(route, [
        {
          srcip: "203.0.113.20",
          count: 12,
          city: { ip: "203.0.113.20", city: "Amsterdam", country: "Netherlands", iso2: "NL", lat: 52.37, lon: 4.9 },
        },
      ]);
    }
    if (path === "/security/events") return fulfillJson(route, []);

    if (path === "/system/health") {
      return fulfillJson(route, [
        { ts: "2026-12-18T08:00:00.000Z", devid: "FGT-01", devname: "FGT-JKT-01", vd: "root", cpu_pct: 62, mem_pct: 70, disk_pct: 44, total_sessions: 1200, setup_rate_cps: 84, conserve_mode: 0 },
        { ts: "2026-12-18T08:00:00.000Z", devid: "FGT-02", devname: "FGT-SBY-01", vd: "root", cpu_pct: 38, mem_pct: 52, disk_pct: 30, total_sessions: 400, setup_rate_cps: 25, conserve_mode: 0 },
      ]);
    }
    if (path === "/system/clock-skew") {
      return fulfillJson(route, [
        { devid: "FGT-01", p95_abs_skew_sec: 1.2, max_abs_skew_sec: 2.5, avg_signed_skew_sec: -0.4, samples: 120 },
        { devid: "FGT-02", p95_abs_skew_sec: 8.4, max_abs_skew_sec: 12.1, avg_signed_skew_sec: 3.2, samples: 90 },
      ]);
    }
    if (path === "/system/config-audit") return fulfillJson(route, configAuditFixture());

    return fulfillJson(route, []);
  });
}

async function setSession(page: Page, theme: "light" | "dark" = "light") {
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

async function seriousOrCriticalAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
}


interface FocusedInfo {
  tag: string;
  name: string;
  visible: boolean;
  inMain: boolean;
}

async function focusedInfo(page: Page): Promise<FocusedInfo> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) {
      return { tag: "BODY", name: "", visible: false, inMain: false };
    }
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const labelEl = el.id
      ? document.querySelector(`label[for="${el.id.replace(/["\\]/g, "\\$&")}"]`)
      : null;
    const name = (
      el.getAttribute("aria-label") ||
      el.getAttribute("title") ||
      (labelEl?.textContent ?? "") ||
      el.innerText ||
      el.getAttribute("name") ||
      ""
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 100);
    return {
      tag: el.tagName,
      name,
      visible:
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden",
      inMain: Boolean(el.closest("main")),
    };
  });
}

test.describe("QA hardening: reduced motion, keyboard, landmarks, design-system showcase", () => {
  test("prefers-reduced-motion collapses transition and animation durations to instant", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await setSession(page);
    await mockApi(page);
    const issues = trackConsole(page);
    await page.goto("/executive?range=6h&view=exec");
    await expect(page.getByRole("heading", { level: 1, name: "Executive overview" })).toBeVisible();
    await expect(page.getByRole("table", { name: "WAN interface utilization" })).toBeVisible();

    await page.emulateMedia({ reducedMotion: "no-preference" });
    const normal = await page.evaluate(() => {
      let maxTransition = 0;
      for (const element of Array.from(document.querySelectorAll<HTMLElement>("*"))) {
        const style = getComputedStyle(element);
        for (const part of style.transitionDuration.split(",")) {
          const text = part.trim();
          const amount = Number.parseFloat(text);
          if (!Number.isFinite(amount)) continue;
          maxTransition = Math.max(maxTransition, text.endsWith("ms") ? amount / 1000 : amount);
        }
      }
      return {
        maxTransition,
        matches: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      };
    });
    expect(normal.matches).toBe(false);
    expect(normal.maxTransition).toBeGreaterThan(0.05);

    await page.emulateMedia({ reducedMotion: "reduce" });
    const reduced = await page.evaluate(() => {
      const elements = Array.from(document.querySelectorAll<HTMLElement>("*"));
      let maxTransition = 0;
      let maxAnimation = 0;
      for (const element of elements) {
        const style = getComputedStyle(element);
        const durationToSeconds = (value: string) =>
          Math.max(
            0,
            ...value.split(",").map((part) => {
              const text = part.trim();
              const amount = Number.parseFloat(text);
              if (!Number.isFinite(amount)) return 0;
              return text.endsWith("ms") ? amount / 1000 : amount;
            }),
          );
        maxTransition = Math.max(maxTransition, durationToSeconds(style.transitionDuration));
        maxAnimation = Math.max(maxAnimation, durationToSeconds(style.animationDuration));
      }
      return {
        matches: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
        maxTransition,
        maxAnimation,
      };
    });
    expect(reduced.matches).toBe(true);
    expect(reduced.scrollBehavior).toBe("auto");
    expect(reduced.maxTransition).toBeLessThanOrEqual(0.001);
    expect(reduced.maxAnimation).toBeLessThanOrEqual(0.001);

    await page.waitForTimeout(100);
    expect(issues).toEqual([]);
  });

  test("/login keyboard login flow and heading/landmark sanity", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await mockApi(page);
    const issues = trackConsole(page);
    await page.goto("/login?redirect=%2Fexecutive%3Fview%3Dexec");
    await expect(
      page.getByRole("heading", { level: 1, name: "FortiGate Syslog Dashboard" }),
    ).toBeVisible();

    const sanity = await page.evaluate(() => {
      const headings = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6"));
      return {
        h1Count: headings.filter((heading) => heading.tagName === "H1").length,
        levels: headings.map((heading) => Number(heading.tagName.slice(1))),
        mainCount: document.querySelectorAll("main").length,
      };
    });
    expect(sanity.h1Count).toBe(1);
    expect(sanity.levels[0]).toBe(1);
    for (let index = 1; index < sanity.levels.length; index += 1) {
      expect(sanity.levels[index]).toBeLessThanOrEqual((sanity.levels[index - 1] ?? 1) + 1);
    }
    expect(sanity.mainCount).toBe(1);

    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("username");
    await page.keyboard.type("admin");
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("password");
    await page.keyboard.type("secret");
    await page.keyboard.press("Tab");
    const submit = await focusedInfo(page);
    expect(submit.tag).toBe("BUTTON");
    expect(submit.name).toBe("Sign in");
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(/\/executive\?view=exec/);
    await expect(page.getByRole("heading", { level: 1, name: "Executive overview" })).toBeVisible();
    await page.waitForTimeout(100);
    expect(issues).toEqual([]);
  });

  test("shell routes pass heading hierarchy, landmarks, live regions, aria-sort and keyboard traversal", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 960 });
    await setSession(page);
    await mockApi(page);
    const issues = trackConsole(page);

    const routes = [
      {
        name: "executive",
        path: "/executive?range=6h&view=exec",
        heading: "Executive overview",
        prepare: async (target: Page) => {
          await expect(target.getByRole("table", { name: "WAN interface utilization" })).toBeVisible();
        },
        expectAriaSort: true,
      },
      {
        name: "traffic",
        path: "/traffic?range=6h&view=eng",
        heading: "Traffic & endpoint tracing",
        prepare: async (target: Page) => {
          await expect(target.getByRole("table", { name: "Top talkers" })).toBeVisible();
        },
        expectAriaSort: true,
      },
      {
        name: "security",
        path: "/security?range=6h&view=eng",
        heading: "Security & UTM",
        prepare: async (target: Page) => {
          await expect(target.getByRole("table", { name: "UTM summary" })).toBeVisible();
          await expect(
            target.getByRole("img", { name: "World choropleth map of threats by country" }),
          ).toBeVisible({ timeout: 15_000 });
        },
        expectAriaSort: true,
      },
      {
        name: "health",
        path: "/system/health?range=6h&view=eng",
        heading: "Device health",
        prepare: async (target: Page) => {
          await expect(target.getByRole("table", { name: "Latest health per device" })).toBeVisible();
        },
        expectAriaSort: true,
      },
      {
        name: "config-audit",
        path: "/system/config-audit?range=6h&view=eng",
        heading: "Config audit",
        prepare: async (target: Page) => {
          await expect(target.getByRole("table", { name: "Configuration changes" })).toBeVisible();
        },
        expectAriaSort: true,
      },
      {
        name: "metadata",
        path: "/admin/metadata",
        heading: "Network metadata",
        prepare: async (target: Page) => {
          await expect(target.getByRole("table", { name: "Sites" })).toBeVisible();
        },
        expectAriaSort: true,
      },
    ];

    for (const route of routes) {
      await page.goto(route.path);
      await expect(page.getByRole("heading", { level: 1, name: route.heading })).toBeVisible();
      await route.prepare(page);

      const audit = await page.evaluate(() => {
        const visible = (element: Element) => {
          const style = getComputedStyle(element);
          return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            element.getClientRects().length > 0
          );
        };
        const headingElements = Array.from(
          document.querySelectorAll("h1,h2,h3,h4,h5,h6"),
        ).filter(visible);
        return {
          levels: headingElements.map((heading) => Number(heading.tagName.slice(1))),
          h1Count: headingElements.filter((heading) => heading.tagName === "H1").length,
          mainCount: document.querySelectorAll("main").length,
          headerCount: document.querySelectorAll("header").length,
          navCount: document.querySelectorAll("nav").length,
          liveRegionCount: document.querySelectorAll(
            "[aria-live], [role='status'], [role='alert']",
          ).length,
          ariaSortCount: document.querySelectorAll("[aria-sort]").length,
        };
      });

      expect(audit.levels[0], `${route.name} starts with h1`).toBe(1);
      expect(audit.h1Count, `${route.name} has one h1`).toBe(1);
      for (let index = 1; index < audit.levels.length; index += 1) {
        expect(
          audit.levels[index],
          `${route.name} skipped heading level at index ${index}: ${audit.levels.join(",")}`,
        ).toBeLessThanOrEqual((audit.levels[index - 1] ?? 1) + 1);
      }
      expect(audit.mainCount, `${route.name} has one main`).toBe(1);
      expect(audit.headerCount, `${route.name} has a header landmark`).toBeGreaterThanOrEqual(1);
      expect(audit.navCount, `${route.name} has navigation landmarks`).toBeGreaterThanOrEqual(1);
      expect(audit.liveRegionCount, `${route.name} has live regions`).toBeGreaterThanOrEqual(1);
      if (route.expectAriaSort) {
        expect(audit.ariaSortCount, `${route.name} has aria-sort headers`).toBeGreaterThan(0);
      }

      await page.keyboard.press("Tab");
      const skipLink = await focusedInfo(page);
      expect(skipLink.name, `${route.name} first tab stop is skip link`).toMatch(
        /skip to main content/i,
      );
      await page.keyboard.press("Enter");
      await expect.poll(() => page.evaluate(() => location.hash)).toBe("#main-content");

      const stops: FocusedInfo[] = [];
      for (let index = 0; index < 10; index += 1) {
        await page.keyboard.press("Tab");
        stops.push(await focusedInfo(page));
      }
      expect(stops.every((stop) => stop.visible), `${route.name} focused elements stay visible`).toBe(true);
      expect(
        stops.every((stop) => stop.tag !== "BODY" && stop.name.length > 0),
        `${route.name} focused elements have accessible names: ${JSON.stringify(stops)}`,
      ).toBe(true);
      expect(
        stops.filter((stop) => stop.inMain).length,
        `${route.name} main content is reachable by keyboard: ${JSON.stringify(stops)}`,
      ).toBeGreaterThanOrEqual(5);
      expect(
        new Set(stops.map((stop) => `${stop.tag}:${stop.name}`)).size,
        `${route.name} traverses distinct interactive controls`,
      ).toBeGreaterThanOrEqual(5);

      await page.waitForTimeout(100);
      expect(issues, `${route.name} console issues`).toEqual([]);
    }
  });

  test("keyboard-only sidebar navigation moves from Traffic to Executive overview", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 960 });
    await setSession(page);
    await mockApi(page);
    const issues = trackConsole(page);
    await page.goto("/traffic?range=6h&view=eng");
    await expect(
      page.getByRole("heading", { level: 1, name: "Traffic & endpoint tracing" }),
    ).toBeVisible();

    let reached = false;
    for (let index = 0; index < 60; index += 1) {
      await page.keyboard.press("Tab");
      const info = await focusedInfo(page);
      if (info.tag === "A" && /executive overview/i.test(info.name)) {
        reached = true;
        break;
      }
    }
    expect(reached).toBe(true);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/executive/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForTimeout(100);
    expect(issues).toEqual([]);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`/design-system renders in ${theme} theme with fonts loaded, zero axe violations and zero console errors`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.addInitScript((value) => {
        localStorage.setItem("fgt-theme", value);
      }, theme === "dark" ? "noc-dark" : "boardroom-light");
      const issues = trackConsole(page);
      await page.goto("/design-system");
      await expect(page.getByRole("heading", { level: 1, name: "Design system" })).toBeVisible();
      await expect(
        page.getByText(`Theme: ${theme === "dark" ? "noc-dark" : "boardroom-light"}`),
      ).toBeVisible();
      if (theme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
      else await expect(page.locator("html")).not.toHaveClass(/dark/);

      const fonts = await page.evaluate(async () => {
        const [inter400, inter500, inter600, mono400, mono500, mono600] = await Promise.all([
          document.fonts.load('400 16px "Inter Variable"', "Design system"),
          document.fonts.load('500 16px "Inter Variable"', "Design system"),
          document.fonts.load('600 16px "Inter Variable"', "Design system"),
          document.fonts.load('400 14px "JetBrains Mono Variable"', "Design system"),
          document.fonts.load('500 14px "JetBrains Mono Variable"', "Design system"),
          document.fonts.load('600 14px "JetBrains Mono Variable"', "Design system"),
        ]);
        await document.fonts.ready;
        const loaded = Array.from(document.fonts)
          .filter((face) => face.status === "loaded")
          .map((face) => ({ family: face.family.replace(/["']/g, ""), weight: face.weight }));
        return {
          interCounts: [inter400.length, inter500.length, inter600.length],
          monoCounts: [mono400.length, mono500.length, mono600.length],
          loaded,
        };
      });
      expect(fonts.interCounts.every((count) => count > 0)).toBe(true);
      expect(fonts.monoCounts.every((count) => count > 0)).toBe(true);
      const loadedFamilies = new Set(fonts.loaded.map((face) => face.family));
      expect(loadedFamilies.has("Inter Variable")).toBe(true);
      expect(loadedFamilies.has("JetBrains Mono Variable")).toBe(true);

      const violations = await seriousOrCriticalAxeViolations(page);
      expect(violations, JSON.stringify(violations)).toEqual([]);
      await page.waitForTimeout(150);
      expect(issues).toEqual([]);
    });
  }
});

test.describe("QA hardening: touch-target audit", () => {
  for (const width of [1440, 360] as const) {
    test(`${width}px interactive controls meet the 44px effective target`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height: width < 640 ? 900 : 960 });
      await setSession(page);
      await mockApi(page);
      const tableLocator = (target: Page) =>
        target.locator(`[data-testid="${width < 640 ? "data-table-mobile" : "data-table-desktop"}"]`);
      const routes = [
        {
          path: "/executive?range=6h&view=exec",
          prepare: async (target: Page) => {
            await expect(
              tableLocator(target).filter({ hasText: "Jakarta HQ — Primary ISP" }).first(),
            ).toBeVisible();
          },
        },
        {
          path: "/traffic?range=6h&view=eng",
          prepare: async (target: Page) => {
            await expect(tableLocator(target).filter({ hasText: "10.10.20.15" }).first()).toBeVisible();
          },
        },
        {
          path: "/security?range=6h&view=eng",
          prepare: async (target: Page) => {
            await expect(
              target.getByRole("img", { name: "World choropleth map of threats by country" }),
            ).toBeVisible({ timeout: 15_000 });
            await expect(tableLocator(target).filter({ hasText: "ips" }).first()).toBeVisible();
          },
        },
        {
          path: "/system/health?range=6h&view=eng",
          prepare: async (target: Page) => {
            await expect(
              target.getByRole("img", {
                name: /Device health time series for CPU, memory, disk, sessions, and CPS/i,
              }),
            ).toBeVisible();
            await expect(tableLocator(target).filter({ hasText: "FGT-JKT-01" }).first()).toBeVisible();
          },
        },
        {
          path: "/system/config-audit?range=6h&view=eng",
          prepare: async (target: Page) => {
            await expect(
              tableLocator(target).filter({ hasText: "firewall.policy" }).first(),
            ).toBeVisible();
          },
        },
        {
          path: "/admin/metadata",
          prepare: async (target: Page) => {
            await expect(tableLocator(target).filter({ hasText: "Jakarta" }).first()).toBeVisible();
          },
        },
      ];
      for (const route of routes) {
        await page.goto(route.path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await route.prepare(page);
        const audit = await page.evaluate(() => {
          const selector =
            "a,button,input,select,textarea,summary,[role='button'],[role='checkbox'],[role='combobox'],[role='tab'],[role='menuitem'],[role='option'],[role='switch'],[role='radio']";
          const visible = (element: Element) => {
            const html = element as HTMLElement;
            if (html.closest(".sr-only") || html.closest('[aria-hidden="true"]')) return false;
            if (html.tabIndex < 0) return false;
            const style = getComputedStyle(element);
            if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
            const rect = element.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          };
          const items = Array.from(document.querySelectorAll(selector))
            .filter(visible)
            .map((element) => {
              const rect = element.getBoundingClientRect();
              return {
                tag: element.tagName,
                name:
                  (element.getAttribute("aria-label") ||
                    element.textContent ||
                    element.getAttribute("name") ||
                    "")
                    .replace(/\s+/g, " ")
                    .trim()
                    .slice(0, 60),
                width: Math.round(rect.width * 10) / 10,
                height: Math.round(rect.height * 10) / 10,
              };
            });
          return {
            audited: items.length,
            offenders: items.filter((item) => item.width < 43.5 || item.height < 43.5),
          };
        });
        expect(audit.audited, `${route.path} @ ${width}px audited controls`).toBeGreaterThanOrEqual(5);
        expect(
          audit.offenders,
          `${route.path} @ ${width}px: ${JSON.stringify(audit.offenders.slice(0, 12))}`,
        ).toEqual([]);
      }
    });
  }
});
