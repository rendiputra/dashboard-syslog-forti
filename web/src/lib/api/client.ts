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
 * API client bertipe ketat untuk fgt-api Fase 3.
 * - Otomatis Authorization Bearer dari getToken().
 * - 401 -> onUnauthorized (pemanggil membersihkan sesi + redirect login).
 * - Query params yang undefined/null/"" tidak dikirim.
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
      throw new ApiError(0, "network", "Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.");
    }

    if (response.status === 401) {
      this.onUnauthorized?.();
      let code = "unauthorized";
      let message = "Sesi berakhir. Silakan masuk kembali.";
      try {
        const parsed = (await response.json()) as ApiErrorBody;
        if (parsed?.error?.code) code = parsed.error.code;
        if (parsed?.error?.message) message = parsed.error.message;
      } catch {
        /* abaikan body non-JSON */
      }
      throw new ApiError(401, code, message);
    }

    if (!response.ok) {
      let code = "internal";
      let message = `Request gagal (${response.status})`;
      try {
        const parsed = (await response.json()) as ApiErrorBody;
        if (parsed?.error?.code) code = parsed.error.code;
        if (parsed?.error?.message) message = parsed.error.message;
      } catch {
        /* abaikan */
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

/** Singleton aplikasi; token dibaca dari sessionStorage (di-inject AuthProvider). */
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
      /* storage tidak tersedia (private mode) — token hanya di memori lewat closure */
    }
  },
  clear(): void {
    try {
      sessionStorage.removeItem(this.key);
    } catch {
      /* abaikan */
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
