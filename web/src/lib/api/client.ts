import { friendlyMessage } from "./errors";
import type { ApiEnvelope, ApiErrorBody } from "./types";

export { friendlyMessage };

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly hint: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.hint = friendlyMessage(code, message);
  }
}

export interface ApiClientOptions {
  baseUrl?: string;
  getToken: () => string | null;
  onUnauthorized?: () => void;
  fetchFn?: typeof fetch;
}

type QueryParams = Record<string, string | number | boolean | undefined | null>;

/**
 * Strictly typed API client for the fgt-api Phase 3 contract.
 * - Adds the Authorization Bearer token from getToken() automatically.
 * - 401 -> onUnauthorized (callers clear the session and redirect to login).
 * - Query params with undefined/null/"" values are omitted.
 */
export class ApiClient {
  private readonly baseUrl: string;
  private readonly getToken: () => string | null;
  private readonly onUnauthorized?: () => void;
  private readonly fetchFn: typeof fetch;

  constructor(opts: ApiClientOptions) {
    this.baseUrl = opts.baseUrl ?? "/api/v1";
    this.getToken = opts.getToken;
    this.onUnauthorized = opts.onUnauthorized;
    this.fetchFn = opts.fetchFn ?? ((...a) => fetch(...a));
  }

  private buildUrl(path: string, params?: QueryParams): string {
    const base = path.startsWith("http") ? path : `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    if (!params) return base;
    const url = new URL(base, "http://localhost");
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
    }
    return path.startsWith("http") ? url.toString() : `${url.pathname}${url.search}`;
  }

  async request<T>(method: string, path: string, init?: { params?: QueryParams; body?: unknown; signal?: AbortSignal }): Promise<T> {
    const headers = new Headers({ Accept: "application/json" });
    const token = this.getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);

    let body: string | undefined;
    if (init?.body !== undefined) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(init.body);
    }

    let response: Response;
    try {
      response = await this.fetchFn(this.buildUrl(path, init?.params), {
        method,
        headers,
        body,
        signal: init?.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      throw new ApiError(0, "network", "Unable to reach the server. Check your connection and try again.");
    }

    if (response.status === 401) {
      this.onUnauthorized?.();
      let code = "unauthorized";
      let message = "Your session has expired. Sign in again.";
      try {
        const parsed = (await response.json()) as ApiErrorBody;
        if (parsed?.error?.code) code = parsed.error.code;
        if (parsed?.error?.message) message = parsed.error.message;
      } catch {
        /* ignore non-JSON body */
      }
      throw new ApiError(401, code, message);
    }

    if (!response.ok) {
      let code = "internal";
      let message = `Request failed (${response.status})`;
      try {
        const parsed = (await response.json()) as ApiErrorBody;
        if (parsed?.error?.code) code = parsed.error.code;
        if (parsed?.error?.message) message = parsed.error.message;
      } catch {
        /* ignore */
      }
      throw new ApiError(response.status, code, message);
    }

    if (response.status === 204) return undefined as T;

    const envelope = (await response.json()) as ApiEnvelope<T>;
    return envelope.data;
  }

  get<T>(path: string, params?: QueryParams, signal?: AbortSignal): Promise<T> {
    return this.request<T>("GET", path, { params, signal });
  }

  post<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    return this.request<T>("POST", path, { body, signal });
  }

  put<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    return this.request<T>("PUT", path, { body, signal });
  }

  delete<T>(path: string, signal?: AbortSignal): Promise<T> {
    return this.request<T>("DELETE", path, { signal });
  }
}

/** Application singleton; the token is read from sessionStorage (injected by AuthProvider). */
export const tokenStore = {
  key: "fgt-token",
  get(): string | null {
    try {
      return sessionStorage.getItem(this.key);
    } catch {
      return null;
    }
  },
  set(token: string): void {
    try {
      sessionStorage.setItem(this.key, token);
    } catch {
      /* storage is unavailable (private mode) — keep the token in memory via closure */
    }
  },
  clear(): void {
    try {
      sessionStorage.removeItem(this.key);
    } catch {
      /* ignore */
    }
  },
};

let unauthorizedHandler: (() => void) | undefined;

export function setUnauthorizedHandler(handler: (() => void) | undefined): void {
  unauthorizedHandler = handler;
}

export const api = new ApiClient({
  getToken: () => tokenStore.get(),
  onUnauthorized: () => unauthorizedHandler?.(),
});
