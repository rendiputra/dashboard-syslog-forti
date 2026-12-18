import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  adminUsersFixture,
  alertRulesFixture,
  auditLogFixture,
  bandwidthFixture,
  clockSkewFixture,
  configAuditFixture,
  destinationsFixture,
  devicesFixture,
  endpointTraceFixture,
  haGroupsFixture,
  healthFixture,
  interfacesFixture,
  overviewFixture,
  policiesFixture,
  rawLogsFixture,
  sankeyFixture,
  sdwanSeriesFixture,
  servicesFixture,
  sitesFixture,
  talkersFixture,
  utmAttackMapFixture,
  utmCountriesFixture,
  utmEventsFixture,
  utmSummaryFixture,
  utmTopDhostFixture,
  vpnBruteForceFixture,
  vpnEventsFixture,
  vpnSummaryFixture,
} from "./fixtures";
import type { Role } from "@/lib/api/types";

interface AuthUser {
  id: number;
  username: string;
  role: Role;
}

const USERS: Record<string, AuthUser> = {
  admin: { id: 1, username: "admin", role: "admin" },
  engineer: { id: 2, username: "engineer", role: "network_engineer" },
  executive: { id: 3, username: "executive", role: "executive" },
};

function userFromToken(token: string): AuthUser {
  if (token === "token-executive") return USERS.executive!;
  if (token === "token-engineer") return USERS.engineer!;
  return USERS.admin!;
}

function ok<T>(data: T) {
  return HttpResponse.json({ data });
}

export function apiError(code: string, message: string, status: number) {
  return HttpResponse.json({ error: { code, message } }, { status });
}

const TEST_BASE_URL = "http://localhost";

export const handlers = [
  http.post("*/api/v1/auth/login", async ({ request }) => {
    const body = (await request.json()) as { username?: string; password?: string };
    const user = body.username ? USERS[body.username] : undefined;
    if (!user || body.password !== "secret") {
      return apiError("unauthorized", "invalid username or password", 401);
    }
    return ok({
      token: `token-${body.username}`,
      token_type: "Bearer",
      user,
    });
  }),

  http.get("*/api/v1/auth/me", ({ request }) => {
    const header = request.headers.get("authorization") ?? "";
    const token = header.replace(/^Bearer\s+/i, "");
    return ok(userFromToken(token));
  }),

  http.get("*/api/v1/metadata/sites", () => ok(sitesFixture)),
  http.get("*/api/v1/metadata/ha-groups", () => ok(haGroupsFixture())),
  http.get("*/api/v1/metadata/devices", () => ok(devicesFixture)),
  http.get("*/api/v1/metadata/interfaces", ({ request }) => {
    const url = new URL(request.url);
    const wanOnly = url.searchParams.get("wan_only") === "true";
    return ok(interfacesFixture().filter((item) => !wanOnly || item.is_wan));
  }),

  http.get("*/api/v1/executive/overview", () => ok(overviewFixture())),
  http.get("*/api/v1/traffic/bandwidth", () => ok(bandwidthFixture())),
  http.get("*/api/v1/traffic/talkers", () => ok(talkersFixture())),
  http.get("*/api/v1/traffic/destinations", () => ok(destinationsFixture())),
  http.get("*/api/v1/traffic/services", () => ok(servicesFixture())),
  http.get("*/api/v1/traffic/policies", () => ok(policiesFixture())),
  http.get("*/api/v1/traffic/sankey", () => ok(sankeyFixture())),

  http.get("*/api/v1/traffic/raw-search", ({ request }) => {
    const url = new URL(request.url);
    const srcip = url.searchParams.get("srcip") ?? "";
    const dhost = url.searchParams.get("dhost") ?? "";
    const user = url.searchParams.get("user") ?? "";
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? "50") || 50));
    const offset = Math.max(0, Number(url.searchParams.get("offset") ?? "0") || 0);
    const filtered = rawLogsFixture().filter(
      (row) =>
        (!srcip || row.srcip.includes(srcip)) &&
        (!dhost || row.dhost.includes(dhost)) &&
        (!user || row.user.includes(user)),
    );
    return ok(filtered.slice(offset, offset + limit));
  }),

  http.get("*/api/v1/traffic/endpoint-trace", ({ request }) => {
    const url = new URL(request.url);
    const ip = url.searchParams.get("ip") ?? "";
    const mac = url.searchParams.get("mac") ?? "";
    const user = url.searchParams.get("user") ?? "";
    const srcname = url.searchParams.get("srcname") ?? "";
    const filtered = endpointTraceFixture().filter(
      (row) =>
        (!ip || row.srcip === ip) &&
        (!mac || row.effective_mac.toLowerCase() === mac.toLowerCase()) &&
        (!user || row.user === user) &&
        (!srcname || row.srcname === srcname),
    );
    return ok(filtered);
  }),

  http.get("*/api/v1/system/config-audit", ({ request }) => {
    const url = new URL(request.url);
    const hideSystem = url.searchParams.get("hide_system") === "true";
    const user = url.searchParams.get("user") ?? "";
    const uiChannel = url.searchParams.get("ui_channel") ?? "";
    const adminIp = url.searchParams.get("admin_ip") ?? "";
    const cfgpath = url.searchParams.get("cfgpath") ?? "";
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? "50") || 50));
    const offset = Math.max(0, Number(url.searchParams.get("offset") ?? "0") || 0);
    const filtered = configAuditFixture().filter(
      (row) =>
        (!hideSystem || !row.is_system_event) &&
        (!user || row.admin_user === user) &&
        (!uiChannel || row.ui_channel === uiChannel) &&
        (!adminIp || row.admin_ip === adminIp) &&
        (!cfgpath || row.cfgpath === cfgpath),
    );
    return ok(filtered.slice(offset, offset + limit));
  }),

  /* ---- Phase 6 read handlers ---- */
  http.get("*/api/v1/security/summary", () => ok(utmSummaryFixture())),
  http.get("*/api/v1/security/top-dhost", () => ok(utmTopDhostFixture())),
  http.get("*/api/v1/security/countries", () => ok(utmCountriesFixture())),
  http.get("*/api/v1/security/attack-map", () => ok(utmAttackMapFixture(true))),
  http.get("*/api/v1/security/events", ({ request }) => {
    const url = new URL(request.url);
    const subtype = url.searchParams.get("subtype") ?? "";
    const severity = url.searchParams.get("severity") ?? "";
    const filtered = utmEventsFixture().filter(
      (row) =>
        (!subtype || row.subtype === subtype) && (!severity || row.severity === severity),
    );
    return ok(filtered);
  }),

  http.get("*/api/v1/vpn/summary", () => ok(vpnSummaryFixture())),
  http.get("*/api/v1/vpn/brute-force", () => ok(vpnBruteForceFixture())),
  http.get("*/api/v1/vpn/events", ({ request }) => {
    const url = new URL(request.url);
    const subtype = url.searchParams.get("subtype") ?? "";
    const action = url.searchParams.get("action") ?? "";
    const user = url.searchParams.get("user") ?? "";
    const filtered = vpnEventsFixture().filter(
      (row) =>
        (!subtype || row.subtype === subtype) &&
        (!action || row.action === action) &&
        (!user || row.user === user),
    );
    return ok(filtered);
  }),

  http.get("*/api/v1/sdwan/series", () => ok(sdwanSeriesFixture())),
  http.get("*/api/v1/system/health", () => ok(healthFixture())),
  http.get("*/api/v1/system/clock-skew", () => ok(clockSkewFixture())),

  http.get("*/api/v1/alerts/rules", () => ok(alertRulesFixture())),
  http.get("*/api/v1/admin/users", () => ok(adminUsersFixture())),
  http.get("*/api/v1/admin/audit-log", ({ request }) => {
    const url = new URL(request.url);
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? "100") || 100));
    return ok(auditLogFixture().slice(0, limit));
  }),

  /* ---- Phase 6 mutation defaults (tests override for payload assertions) ---- */
  http.post("*/api/v1/metadata/sites", async ({ request }) =>
    HttpResponse.json({ data: { id: 99, ...((await request.json()) as object) } }, { status: 201 }),
  ),
  http.put("*/api/v1/metadata/sites/:id", async ({ request }) =>
    HttpResponse.json({ data: { id: 1, ...((await request.json()) as object) } }),
  ),
  http.delete("*/api/v1/metadata/sites/:id", () => new HttpResponse(null, { status: 204 })),
  http.post("*/api/v1/metadata/ha-groups", async ({ request }) =>
    HttpResponse.json({ data: { id: 99, ...((await request.json()) as object) } }, { status: 201 }),
  ),
  http.delete("*/api/v1/metadata/ha-groups/:id", () => new HttpResponse(null, { status: 204 })),
  http.put("*/api/v1/metadata/devices", async ({ request }) =>
    HttpResponse.json({ data: await request.json() }),
  ),
  http.delete("*/api/v1/metadata/devices", () => new HttpResponse(null, { status: 204 })),
  http.put("*/api/v1/metadata/interfaces", async ({ request }) =>
    HttpResponse.json({ data: await request.json() }),
  ),
  http.delete("*/api/v1/metadata/interfaces", () => new HttpResponse(null, { status: 204 })),
  http.post("*/api/v1/alerts/rules", async ({ request }) =>
    HttpResponse.json({ data: { id: 99, ...((await request.json()) as object) } }, { status: 201 }),
  ),
  http.put("*/api/v1/alerts/rules/:id", async ({ request }) =>
    HttpResponse.json({ data: { id: 1, ...((await request.json()) as object) } }),
  ),
  http.delete("*/api/v1/alerts/rules/:id", () => new HttpResponse(null, { status: 204 })),
  http.post("*/api/v1/admin/users", async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    const safe = { ...body };
    delete safe.password;
    return HttpResponse.json(
      { data: { id: 99, ...safe, created_at: "2026-12-18T08:00:00.000Z" } },
      { status: 201 },
    );
  }),
  http.put("*/api/v1/admin/users/:id", async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    const safe = { ...body };
    delete safe.password;
    return HttpResponse.json({ data: { id: 1, ...safe } });
  }),
  http.delete("*/api/v1/admin/users/:id", () => new HttpResponse(null, { status: 204 })),
];

export const server = setupServer(...handlers);

let directFetch: typeof fetch | null = null;
let wrappedFetch: typeof fetch | null = null;

/**
 * Starts MSW interception in Node/jsdom. ApiClient issues relative `/api/v1/...`
 * URLs, so this test-only wrapper resolves them against a local origin before
 * handing the request to MSW's intercepted fetch.
 */
export function startMockServer() {
  server.listen({ onUnhandledFrame: "error" });
  directFetch = globalThis.fetch;
  const interceptedFetch = directFetch;
  wrappedFetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === "string" && input.startsWith("/")) {
      return interceptedFetch(`${TEST_BASE_URL}${input}`, init);
    }
    return interceptedFetch(input, init);
  }) as typeof fetch;
  globalThis.fetch = wrappedFetch;
}

export function stopMockServer() {
  if (wrappedFetch && globalThis.fetch === wrappedFetch) {
    globalThis.fetch = directFetch ?? globalThis.fetch;
  }
  wrappedFetch = null;
  directFetch = null;
  server.close();
}
