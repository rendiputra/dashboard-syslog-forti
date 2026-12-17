import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  bandwidthFixture,
  destinationsFixture,
  devicesFixture,
  overviewFixture,
  sankeyFixture,
  sitesFixture,
  talkersFixture,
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
  http.get("*/api/v1/metadata/devices", () => ok(devicesFixture)),

  http.get("*/api/v1/executive/overview", () => ok(overviewFixture())),
  http.get("*/api/v1/traffic/bandwidth", () => ok(bandwidthFixture())),
  http.get("*/api/v1/traffic/talkers", () => ok(talkersFixture())),
  http.get("*/api/v1/traffic/destinations", () => ok(destinationsFixture())),
  http.get("*/api/v1/traffic/sankey", () => ok(sankeyFixture())),

  // Shell metadata queries that may be triggered when the page renders inside AppShell.
  http.get("*/api/v1/traffic/services", () => ok([])),
  http.get("*/api/v1/traffic/policies", () => ok([])),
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
