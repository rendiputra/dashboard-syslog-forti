import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError, friendlyMessage } from "./client";

type FetchInit = RequestInit & { headers?: Headers };

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

describe("ApiClient", () => {
  const originalFetch = globalThis.fetch;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("attaches the Authorization Bearer header automatically", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { data: { ok: true } }));
    const client = new ApiClient({ getToken: () => "tok-123" });

    const result = await client.get<{ ok: boolean }>("/executive/overview");

    expect(result).toEqual({ ok: true });
    const init = fetchMock.mock.calls[0]?.[1] as FetchInit;
    expect(init.headers?.get("Authorization")).toBe("Bearer tok-123");
  });

  it("calls onUnauthorized and redirects to login on 401", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(401, { error: { code: "unauthorized", message: "invalid token" } }),
    );
    const onUnauthorized = vi.fn();
    const client = new ApiClient({ getToken: () => "expired", onUnauthorized });

    await expect(client.get("/executive/overview")).rejects.toMatchObject({
      status: 401,
      code: "unauthorized",
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("maps ClickHouse errors to messages that suggest narrowing the range", async () => {
    expect(friendlyMessage("clickhouse_timeout", "timeout")).toMatch(/narrow/i);
    expect(friendlyMessage("clickhouse_limit", "quota")).toMatch(/narrow/i);
    expect(friendlyMessage("forbidden", "access denied")).toMatch(/permission/i);
  });

  it("throws a structured ApiError for backend JSON errors", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(422, { error: { code: "clickhouse_limit", message: "too many rows" } }),
    );
    const client = new ApiClient({ getToken: () => "tok" });

    await expect(client.get("/traffic/bandwidth")).rejects.toBeInstanceOf(ApiError);
    await expect(client.get("/traffic/bandwidth")).rejects.toMatchObject({
      code: "clickhouse_limit",
      status: 422,
    });
  });
});
