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

const AUTH_USERS = {
  admin: { id: 1, username: "admin", role: "admin" },
  engineer: { id: 2, username: "engineer", role: "network_engineer" },
  executive: { id: 3, username: "executive", role: "executive" },
} as const;

function bandwidthRows() {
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
      devid: "FGT-02",
      vd: "root",
      vwlname: "INET-DC",
      sent_bytes: 520 * MIB,
      rcvd_bytes: 700 * MIB,
      closed_cnt: 1320,
      log_cnt: 1900,
    },
  ];
}

function talkerRows() {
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

function destinationRows() {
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

function serviceRows() {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      service: "HTTPS",
      app: "Web browsing",
      appcat: "Web",
      apprisk: "low",
      dstport: 443,
      proto: 6,
      action: "accept",
      sent_bytes: 300 * MIB,
      rcvd_bytes: 900 * MIB,
      closed_cnt: 1200,
    },
    {
      devid: "FGT-01",
      vd: "root",
      service: "SSH",
      app: "Remote access",
      appcat: "Remote Access",
      apprisk: "high",
      dstport: 22,
      proto: 6,
      action: "accept",
      sent_bytes: 120 * MIB,
      rcvd_bytes: 80 * MIB,
      closed_cnt: 40,
    },
  ];
}

function policyRows() {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      policyid: 101,
      policyname: "Allow web outbound",
      srcintf: "port1",
      dstintf: "wan1",
      status: "enabled",
      hit_count: 1500,
      total_bytes: 4 * GIB,
      zero_hit: false,
    },
    {
      devid: "FGT-01",
      vd: "root",
      policyid: 102,
      policyname: "Unused guest rule",
      srcintf: "guest",
      dstintf: "wan1",
      status: "enabled",
      hit_count: 0,
      total_bytes: 0,
      zero_hit: true,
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
    ],
  };
}

function rawLogRow(overrides: Record<string, unknown> = {}) {
  return {
    ts: "2026-12-18T08:00:00.000Z",
    ingest_ts: "2026-12-18T08:00:01.250Z",
    devid: "FGT-01",
    devname: "fgt-jkt-01",
    vd: "root",
    logid: "0000000013",
    type: "traffic",
    subtype: "forward",
    level: "notice",
    action: "accept",
    sessionid: 4321,
    srcip: "10.10.20.15",
    srcport: 51234,
    srcintf: "port1",
    dstip: "203.0.113.10",
    dstport: 443,
    dstintf: "wan1",
    vwlname: "INET-HQ",
    policyid: 101,
    policyname: "Allow web outbound",
    service: "HTTPS",
    app: "Web browsing",
    apprisk: "low",
    user: "alice",
    srcmac: "aa:bb:cc:dd:ee:01",
    mastersrcmac: "aa:bb:cc:dd:ee:ff",
    dstmac: "ff:ee:dd:cc:bb:aa",
    dhost: "api.example.com",
    proto: 6,
    sentbyte: 1200,
    rcvdbyte: 4800,
    eff_sentbyte: 800,
    eff_rcvdbyte: 3200,
    duration: 42,
    msg: "session closed",
    ...overrides,
  };
}

function rawLogRows() {
  return [
    rawLogRow(),
    rawLogRow({
      ts: "2026-12-18T08:05:00.000Z",
      ingest_ts: "2026-12-18T08:05:00.900Z",
      logid: "0000000015",
      action: "deny",
      sessionid: 4322,
      srcip: "10.10.20.16",
      srcport: 51444,
      dstip: "198.51.100.24",
      dstport: 53,
      dstintf: "wan2",
      vwlname: "INET-DC",
      policyid: 102,
      policyname: "Unused guest rule",
      service: "DNS",
      app: "DNS",
      apprisk: "medium",
      user: "",
      srcmac: "",
      mastersrcmac: "",
      dstmac: "",
      dhost: "cdn.example.net",
      proto: 17,
      sentbyte: 64,
      rcvdbyte: 128,
      eff_sentbyte: 64,
      eff_rcvdbyte: 128,
      duration: 0,
      msg: "blocked by policy",
    }),
  ];
}

function endpointTraceRows() {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      srcintf: "port1",
      srcip: "10.20.30.40",
      effective_mac: "aa:bb:cc:dd:ee:ff",
      mastersrcmac: "aa:bb:cc:dd:ee:ff",
      srcmac: "aa:bb:cc:dd:ee:01",
      user: "bob",
      unauthuser: "",
      srcname: "laptop-bob",
      osname: "Windows 11",
      devtype: "Laptop",
      hw_vendor: "Dell",
      first_seen: "2026-12-17T08:00:00.000Z",
      last_seen: "2026-12-18T08:00:00.000Z",
      closed_cnt: 120,
      total_bytes: 2 * GIB,
    },
    {
      devid: "FGT-02",
      vd: "root",
      srcintf: "port2",
      srcip: "192.168.50.12",
      effective_mac: "00:00:00:00:00:00",
      mastersrcmac: "",
      srcmac: "",
      user: "",
      unauthuser: "guest",
      srcname: "",
      osname: "",
      devtype: "",
      hw_vendor: "",
      first_seen: "2026-12-18T09:00:00.000Z",
      last_seen: "2026-12-18T10:00:00.000Z",
      closed_cnt: 5,
      total_bytes: 5000,
    },
  ];
}

function configAuditRows() {
  return [
    {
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
      cfgattr_raw: "edit firewall.policy 101: action deny -> accept; logtraffic disable -> all",
      cfgattr_parse_ok: true,
      changes: [
        { attr: "action", old_val: "deny", new_val: "accept" },
        { attr: "logtraffic", old_val: "disable", new_val: "all" },
      ],
      cli_command: "config firewall policy",
      msg: "Policy edited by admin",
    },
    {
      ts: "2026-12-18T08:35:00.000Z",
      ingest_ts: "2026-12-18T08:35:01.000Z",
      devid: "FGT-02",
      devname: "fgt-sby-01",
      vd: "root",
      logid: "0100044546",
      admin_user: "ops",
      ui_raw: "CLI",
      ui_channel: "CLI",
      admin_ip: "10.10.1.60",
      is_system_event: false,
      action: "edit",
      cfgpath: "system.interface",
      cfgobj: "wan1",
      cfgattr_raw: 'edit "wan1"\n set alias "ISP Primary"\nnext',
      cfgattr_parse_ok: false,
      changes: [],
      cli_command: "config system interface",
      msg: "Interface edited by ops",
    },
    {
      ts: "2026-12-18T08:40:00.000Z",
      ingest_ts: "2026-12-18T08:40:01.000Z",
      devid: "FGT-01",
      devname: "fgt-jkt-01",
      vd: "root",
      logid: "0100044547",
      admin_user: "",
      ui_raw: "SYSTEM",
      ui_channel: "SYSTEM",
      admin_ip: "0.0.0.0",
      is_system_event: true,
      action: "system",
      cfgpath: "system.global",
      cfgobj: "global",
      cfgattr_raw: "system event",
      cfgattr_parse_ok: true,
      changes: [],
      cli_command: "",
      msg: "System event",
    },
  ];
}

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

async function mockApi(
  page: Page,
  overrides: Record<string, ApiOverride> = {},
): Promise<URL[]> {
  const requests: URL[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push(url);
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
      await fulfillJson(route, { token: `token-${body.username}`, token_type: "Bearer", user });
      return;
    }

    if (path === "/auth/me") {
      const header = request.headers()["authorization"] ?? "";
      const token = header.replace(/^Bearer\s+/i, "");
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
    if (path === "/traffic/bandwidth") {
      await fulfillJson(route, bandwidthRows());
      return;
    }
    if (path === "/traffic/talkers") {
      await fulfillJson(route, talkerRows());
      return;
    }
    if (path === "/traffic/destinations") {
      await fulfillJson(route, destinationRows());
      return;
    }
    if (path === "/traffic/services") {
      await fulfillJson(route, serviceRows());
      return;
    }
    if (path === "/traffic/policies") {
      await fulfillJson(route, policyRows());
      return;
    }
    if (path === "/traffic/sankey") {
      await fulfillJson(route, sankeyFixture());
      return;
    }
    if (path === "/traffic/raw-search") {
      const srcip = url.searchParams.get("srcip") ?? "";
      const dhost = url.searchParams.get("dhost") ?? "";
      const user = url.searchParams.get("user") ?? "";
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? "50") || 50));
      const offset = Math.max(0, Number(url.searchParams.get("offset") ?? "0") || 0);
      const rows = rawLogRows().filter(
        (row) =>
          (!srcip || row.srcip.includes(srcip)) &&
          (!dhost || row.dhost.includes(dhost)) &&
          (!user || row.user.includes(user)),
      );
      await fulfillJson(route, rows.slice(offset, offset + limit));
      return;
    }
    if (path === "/traffic/endpoint-trace") {
      const ip = url.searchParams.get("ip") ?? "";
      const mac = url.searchParams.get("mac") ?? "";
      const user = url.searchParams.get("user") ?? "";
      const srcname = url.searchParams.get("srcname") ?? "";
      const rows = endpointTraceRows().filter(
        (row) =>
          (!ip || row.srcip === ip) &&
          (!mac || row.effective_mac.toLowerCase() === mac.toLowerCase()) &&
          (!user || row.user === user) &&
          (!srcname || row.srcname === srcname),
      );
      await fulfillJson(route, rows);
      return;
    }
    if (path === "/system/config-audit") {
      const hideSystem = url.searchParams.get("hide_system") !== "false";
      const user = url.searchParams.get("user") ?? "";
      const uiChannel = url.searchParams.get("ui_channel") ?? "";
      const adminIp = url.searchParams.get("admin_ip") ?? "";
      const cfgpath = url.searchParams.get("cfgpath") ?? "";
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? "50") || 50));
      const offset = Math.max(0, Number(url.searchParams.get("offset") ?? "0") || 0);
      const rows = configAuditRows().filter(
        (row) =>
          (!hideSystem || !row.is_system_event) &&
          (!user || row.admin_user === user) &&
          (!uiChannel || row.ui_channel === uiChannel) &&
          (!adminIp || row.admin_ip === adminIp) &&
          (!cfgpath || row.cfgpath === cfgpath),
      );
      await fulfillJson(route, rows.slice(offset, offset + limit));
      return;
    }
    await fulfillJson(route, []);
  });
  return requests;
}

async function setAuthedSession(
  page: Page,
  token: "token-admin" | "token-engineer" | "token-executive" = "token-admin",
) {
  await page.addInitScript((value) => {
    sessionStorage.setItem("fgt-token", value);
    localStorage.setItem("fgt-theme", "boardroom-light");
  }, token);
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

test.describe("engineer core critical flows", () => {
  test("filtered URL persistence and reload work across all four pages", async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 1024, height: 768 });
    await setAuthedSession(page);
    const requests = await mockApi(page);
    const filters = "range=6h&devid=FGT-01&vd=root&view=eng";

    await page.goto(`/traffic?${filters}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Traffic & endpoint tracing" }),
    ).toBeVisible();
    await expect(page.getByRole("table", { name: "Top talkers" })).toBeAttached();
    await expect(page).toHaveURL(/\/traffic\?.*range=6h/);
    expect(requests.some((url) => url.pathname.endsWith("/traffic/talkers") && url.searchParams.get("devid") === "FGT-01" && url.searchParams.get("vd") === "root")).toBe(true);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Traffic & endpoint tracing" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Device" })).toContainText("FGT-01");
    await expect(page.getByRole("button", { name: "Remove VDOM: root filter" })).toBeVisible();
    await expect(page).toHaveURL(/range=6h/);

    await page.goto(`/traffic/raw-search?${filters}`);
    await expect(page.getByRole("heading", { level: 1, name: "Raw log search" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Raw log search" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Device" })).toContainText("FGT-01");
    await expect(page).toHaveURL(/devid=FGT-01/);

    await page.goto(`/traffic/endpoint-trace?${filters}&ip=10.20.30.40`);
    await expect(page.getByRole("heading", { level: 1, name: "Endpoint trace" })).toBeVisible();
    await expect(page.getByLabel("IP address")).toHaveValue("10.20.30.40");
    await expect(page.getByRole("table", { name: "Endpoint trace results" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Endpoint trace results" }).getByText("10.20.30.40")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("IP address")).toHaveValue("10.20.30.40");
    await expect(page.getByRole("table", { name: "Endpoint trace results" }).getByText("10.20.30.40")).toBeVisible();
    await expect(page).toHaveURL(/ip=10\.20\.30\.40/);
    await expect(page).toHaveURL(/devid=FGT-01/);

    await page.goto(`/system/config-audit?${filters}`);
    await expect(page.getByRole("heading", { level: 1, name: "Config audit" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Configuration changes" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("table", { name: "Configuration changes" }).getByText("firewall.policy")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Device" })).toContainText("FGT-01");
    await expect(page).toHaveURL(/vd=root/);
  });

  test("Top talker click pivots to endpoint trace with active filters and rendered results", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setAuthedSession(page);
    const requests = await mockApi(page);
    const issues = trackConsole(page);
    await page.goto("/traffic?range=6h&devid=FGT-01&vd=root&view=eng");

    const talkers = page.getByRole("region", { name: "Top talkers" });
    const desktopTable = talkers.getByTestId("data-table-desktop");
    await expect(desktopTable.getByRole("table", { name: "Top talkers" })).toBeVisible();
    await desktopTable
      .getByRole("link", { name: /Trace source IP 10\.20\.30\.40/i })
      .click();

    await expect(page).toHaveURL(/\/traffic\/endpoint-trace\?/);
    const url = new URL(page.url());
    expect(url.searchParams.get("ip")).toBe("10.20.30.40");
    expect(url.searchParams.get("range")).toBe("6h");
    expect(url.searchParams.get("devid")).toBe("FGT-01");
    expect(url.searchParams.get("vd")).toBe("root");
    expect(url.searchParams.get("view")).toBe("eng");
    await expect.poll(
      () =>
        requests.some(
          (requestUrl) =>
            requestUrl.pathname.endsWith("/traffic/endpoint-trace") &&
            requestUrl.searchParams.get("ip") === "10.20.30.40" &&
            requestUrl.searchParams.get("devid") === "FGT-01",
        ),
    ).toBe(true);
    await expect(
      page.getByRole("heading", { level: 1, name: "Endpoint trace" }),
    ).toBeVisible();
    const resultTable = page.getByRole("table", { name: "Endpoint trace results" });
    await expect(resultTable).toBeVisible();
    await expect(resultTable.getByText("10.20.30.40")).toBeVisible();
    expect(issues).toEqual([]);
  });

  test("raw log row expands inline on desktop with a working copy action", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setAuthedSession(page);
    await mockApi(page);
    const issues = trackConsole(page);
    await page.goto("/traffic/raw-search?range=6h&view=eng");

    await page.getByLabel("Source IP").fill("10.10.20.15");
    await page.getByRole("button", { name: "Apply filters" }).click();
    const desktop = page.getByTestId("data-table-desktop");
    await expect(desktop.getByRole("table", { name: "Raw log results" })).toBeVisible();
    await desktop.getByRole("button", { name: "Show row details" }).first().click();

    await expect(page.getByText("Byte accounting comparison").first()).toBeVisible();
    await expect(page.getByText("Normalized delta applied").first()).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await desktop.getByRole("button", { name: "Copy source IP" }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe("10.10.20.15");
    await expect(desktop.getByRole("button", { name: "Copied to clipboard" }).first()).toBeVisible();
    expect(issues).toEqual([]);
  });

  test("raw log row opens a bottom sheet on mobile with a working copy action", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 360, height: 800 });
    await setAuthedSession(page);
    await mockApi(page);
    const issues = trackConsole(page);
    await page.goto("/traffic/raw-search?range=6h&view=eng");

    await page.getByLabel("Source IP").fill("10.10.20.15");
    await page.getByRole("button", { name: "Apply filters" }).click();
    const mobile = page.getByTestId("data-table-mobile");
    await expect(mobile).toBeVisible();
    await mobile.getByRole("button", { name: "Show details for log 0000000013" }).click();

    const dialog = page.getByRole("dialog", { name: "Raw log details" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveClass(/bottom-0/);
    await expect(dialog.getByRole("heading", { name: "Byte accounting comparison" })).toBeVisible();
    await expect(dialog.getByText("Normalized delta applied")).toBeVisible();
    await dialog.getByRole("button", { name: "Copy source IP" }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe("10.10.20.15");
    await dialog.getByRole("button", { name: "Close panel" }).click();
    await expect(dialog).toBeHidden();
    expect(issues).toEqual([]);
  });

  test("IP/MAC trace blocks invalid MAC and renders valid trace with lowercase normalized MAC", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 1024, height: 768 });
    await setAuthedSession(page);
    const requests = await mockApi(page);
    const issues = trackConsole(page);
    await page.goto("/traffic/endpoint-trace?range=6h&view=eng");

    await page.getByLabel("MAC address").fill("not-a-mac");
    await page.getByRole("button", { name: "Trace endpoint" }).click();
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("valid MAC address");
    await expect(page.getByLabel("MAC address")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("MAC address")).toBeFocused();
    await page.waitForTimeout(200);
    expect(requests.filter((url) => url.pathname.endsWith("/traffic/endpoint-trace"))).toHaveLength(0);

    await page.getByLabel("IP address").fill("10.20.30.40");
    await page.getByLabel("MAC address").fill("AA:BB:CC:DD:EE:FF");
    await page.getByRole("button", { name: "Trace endpoint" }).click();

    const traceRequests = requests.filter((url) => url.pathname.endsWith("/traffic/endpoint-trace"));
    expect(traceRequests.length).toBeGreaterThan(0);
    const lastTrace = traceRequests[traceRequests.length - 1]!;
    expect(lastTrace.searchParams.get("mac")).toBe("aa:bb:cc:dd:ee:ff");
    expect(lastTrace.searchParams.get("ip")).toBe("10.20.30.40");
    const table = page.getByRole("table", { name: "Endpoint trace results" });
    await expect(table).toBeVisible();
    await expect(table.getByText("10.20.30.40")).toBeVisible();
    await table.getByRole("button", { name: "Copy effective MAC" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("aa:bb:cc:dd:ee:ff");
    expect(issues).toEqual([]);
  });

  test("config audit desktop: toggle system events, validate filters, side-by-side diff and raw fallback", async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setAuthedSession(page);
    const requests = await mockApi(page);
    const issues = trackConsole(page);
    await page.goto("/system/config-audit?range=6h&view=eng");

    const table = page.getByRole("table", { name: "Configuration changes" });
    await expect(table).toBeVisible();
    await expect(table.getByText("firewall.policy")).toBeVisible();
    await expect(table.getByText("system.interface")).toBeVisible();
    await expect(table.getByText("system.global")).toHaveCount(0);
    expect(requests.some((url) => url.pathname.endsWith("/system/config-audit") && url.searchParams.get("hide_system") === "true")).toBe(true);

    const parsedRow = table.getByRole("row").filter({ hasText: "firewall.policy" });
    await parsedRow.getByRole("button", { name: "Show row details" }).click();
    const desktopTable = page.getByTestId("data-table-desktop");
    const diffPanel = desktopTable.getByTestId("config-diff-panel").filter({ hasText: "firewall.policy" });
    const diffTable = diffPanel.getByRole("table", { name: "Before and after configuration diff" });
    await expect(diffTable).toBeVisible();
    await expect(diffTable.getByRole("columnheader", { name: "Before" })).toBeVisible();
    await expect(diffTable.getByRole("columnheader", { name: "After" })).toBeVisible();
    await expect(diffTable.getByText("deny").first()).toBeVisible();
    await expect(diffTable.getByText("accept").first()).toBeVisible();
    await expect(diffTable.locator("td.bg-diff-removed-bg").first()).toBeVisible();
    await expect(diffTable.locator("td.bg-diff-added-bg").first()).toBeVisible();
    await parsedRow.getByRole("button", { name: "Hide row details" }).click();

    const rawRow = table.getByRole("row").filter({ hasText: "system.interface" });
    await rawRow.getByRole("button", { name: "Show row details" }).click();
    const rawPanel = desktopTable.getByTestId("config-diff-panel").filter({ hasText: 'edit "wan1"' });
    await expect(rawPanel.getByText("Raw fallback")).toBeVisible();
    await expect(rawPanel.getByText('edit "wan1"')).toBeVisible();
    await expect(rawPanel.getByText("config system interface")).toBeVisible();
    await expect(rawPanel.getByRole("button", { name: "Copy raw cfgattr payload" })).toBeVisible();

    const hideSystem = page.getByRole("checkbox", { name: "Hide system events" });
    await expect(hideSystem).toBeChecked();
    await hideSystem.click();
    await expect(hideSystem).not.toBeChecked();
    await expect(table.getByText("system.global")).toBeVisible();
    expect(requests.some((url) => url.pathname.endsWith("/system/config-audit") && url.searchParams.get("hide_system") === "false")).toBe(true);
    await page.getByRole("button", { name: "Hide row details" }).first().click();

    await page.getByLabel("UI channel").fill("GUI");
    await page.getByLabel("Admin IP", { exact: true }).fill("999.1.1.1");
    await page.getByLabel("Config path").fill("firewall.policy");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByRole("alert")).toContainText("valid IPv4 address");
    await expect(page.getByLabel("Admin IP", { exact: true })).toHaveAttribute("aria-invalid", "true");
    expect(requests.some((url) => url.searchParams.get("admin_ip") === "999.1.1.1")).toBe(false);

    await page.getByLabel("Admin IP", { exact: true }).fill("10.10.1.50");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect
      .poll(() =>
        requests.some(
          (url) =>
            url.pathname.endsWith("/system/config-audit") &&
            url.searchParams.get("ui_channel") === "GUI" &&
            url.searchParams.get("admin_ip") === "10.10.1.50" &&
            url.searchParams.get("cfgpath") === "firewall.policy",
        ),
      )
      .toBe(true);
    await expect(table.getByText("firewall.policy")).toBeVisible();
    await expect(table.getByText("system.interface")).toHaveCount(0);
    expect(issues).toEqual([]);
  });

  test("config audit mobile reveals More filters and renders unified stacked diff", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await setAuthedSession(page);
    await mockApi(page);
    const issues = trackConsole(page);
    await page.goto("/system/config-audit?range=6h&view=eng");

    await expect(page.getByRole("heading", { level: 1, name: "Config audit" })).toBeVisible();
    const more = page.getByRole("button", { name: "More filters" });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByLabel("UI channel")).toBeVisible();
    await expect(page.getByLabel("Admin IP", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Config path")).toBeVisible();

    const mobileList = page.getByTestId("data-table-mobile");
    await expect(mobileList).toBeVisible();
    const parsedCard = mobileList.getByRole("listitem").filter({ hasText: "firewall.policy" });
    await parsedCard.getByRole("button", { name: "Row details" }).click();
    const unified = parsedCard.getByRole("list", { name: "Unified configuration diff" });
    await expect(unified).toBeVisible();
    await expect(unified.getByText("- Before").first()).toBeVisible();
    await expect(unified.getByText("+ After").first()).toBeVisible();
    await expect(page.getByRole("table", { name: "Before and after configuration diff" })).toHaveCount(0);
    expect(issues).toEqual([]);
  });
});

test.describe("engineer core responsive, console and accessibility", () => {
  for (const width of [360, 390, 768, 1024, 1440]) {
    test(`${width}px renders all four pages with zero horizontal overflow and zero console issues`, async ({ page }) => {
      test.setTimeout(60000);
      await page.setViewportSize({
        width,
        height: width < 640 ? 800 : width < 1024 ? 1024 : 900,
      });
      await setAuthedSession(page);
      await mockApi(page);
      const issues = trackConsole(page);

      await page.goto("/traffic?range=6h&view=eng");
      await expect(page.getByRole("heading", { level: 1, name: "Traffic & endpoint tracing" })).toBeVisible();
      if (width < 640) {
        await expect(page.getByTestId("data-table-mobile").first()).toBeVisible();
      } else {
        await expect(page.getByRole("table", { name: "Top talkers" })).toBeVisible();
      }
      await expect(page.getByRole("region", { name: "Traffic volume trend" }).getByRole("img", { name: /traffic volume trend/i })).toBeVisible();
      await expectNoHorizontalOverflow(page);

      await page.goto("/traffic/raw-search?range=6h&view=eng");
      await expect(page.getByRole("heading", { level: 1, name: "Raw log search" })).toBeVisible();
      await page.getByRole("button", { name: "Apply filters" }).click();
      if (width < 640) {
        await expect(page.getByTestId("data-table-mobile").first()).toBeVisible();
      } else {
        await expect(page.getByRole("table", { name: "Raw log results" })).toBeVisible();
      }
      await expectNoHorizontalOverflow(page);

      await page.goto("/traffic/endpoint-trace?range=6h&view=eng&ip=10.20.30.40");
      await expect(page.getByRole("heading", { level: 1, name: "Endpoint trace" })).toBeVisible();
      if (width < 640) {
        await expect(page.getByTestId("data-table-mobile").first()).toBeVisible();
      } else {
        await expect(page.getByRole("table", { name: "Endpoint trace results" })).toBeVisible();
      }
      await expectNoHorizontalOverflow(page);

      await page.goto("/system/config-audit?range=6h&view=eng");
      await expect(page.getByRole("heading", { level: 1, name: "Config audit" })).toBeVisible();
      if (width < 640) {
        await expect(page.getByTestId("data-table-mobile").first()).toBeVisible();
      } else {
        await expect(page.getByRole("table", { name: "Configuration changes" })).toBeVisible();
      }
      await expectNoHorizontalOverflow(page);

      await page.waitForTimeout(150);
      expect(issues).toEqual([]);
    });
  }

  const axePages: Array<{ name: string; path: string; prepare?: (page: Page) => Promise<void> }> = [
    {
      name: "traffic",
      path: "/traffic?range=6h&view=eng",
      prepare: async (page) => {
        await expect(page.getByRole("table", { name: "Top talkers" })).toBeAttached();
      },
    },
    {
      name: "raw-search",
      path: "/traffic/raw-search?range=6h&view=eng",
      prepare: async (page) => {
        await page.getByLabel("Source IP").fill("10.10.20.15");
        await page.getByRole("button", { name: "Apply filters" }).click();
        await expect(page.getByRole("table", { name: "Raw log results" })).toBeAttached();
      },
    },
    {
      name: "endpoint-trace",
      path: "/traffic/endpoint-trace?range=6h&view=eng&ip=10.20.30.40",
      prepare: async (page) => {
        await expect(page.getByRole("table", { name: "Endpoint trace results" })).toBeVisible();
      },
    },
    {
      name: "config-audit",
      path: "/system/config-audit?range=6h&view=eng",
      prepare: async (page) => {
        await expect(page.getByRole("table", { name: "Configuration changes" })).toBeVisible();
      },
    },
  ];

  for (const target of axePages) {
    for (const theme of ["light", "dark"] as const) {
      test(`${target.name} has zero serious/critical axe violations in ${theme} theme`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.addInitScript(
          (state) => {
            sessionStorage.setItem("fgt-token", "token-admin");
            localStorage.setItem(
              "fgt-theme",
              state.theme === "dark" ? "noc-dark" : "boardroom-light",
            );
          },
          { theme },
        );
        await mockApi(page);
        await page.goto(target.path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        if (target.prepare) await target.prepare(page);
        if (theme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
        expect(await seriousOrCriticalAxeViolations(page)).toEqual([]);
      });
    }
  }
});
