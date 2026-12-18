import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, tokenStore } from "@/lib/api/client";
import type { LoginResponse, MeResponse, Role } from "@/lib/api/types";

export type Persona = "executive" | "engineer";

export interface AuthUser {
  id: number;
  username: string;
  role: Role;
}

interface AuthContextValue {
  user: AuthUser | null;
  persona: Persona;
  /** false while session restoration from sessionStorage is still running. */
  ready: boolean;
  hasSession: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  logout: () => void;
  setPersona: (p: Persona) => void;
  canAccess: (roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Validates a post-login redirect target (anti open-redirect):
 * only a relative path starting with a single "/" and not "//" is allowed.
 */
export function safeRedirectPath(raw: string | null | undefined, fallback: string): string {
  if (!raw) return fallback;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return fallback;
  }
  if (!decoded.startsWith("/") || decoded.startsWith("//") || decoded.startsWith("/\\")) {
    return fallback;
  }
  // Reject any scheme (for example javascript:) — relative paths always start with "/".
  return decoded;
}

export function defaultHomeFor(user: AuthUser, persona: Persona): string {
  if (user.role === "executive" || persona === "executive") return "/executive";
  return "/traffic";
}

function defaultPersonaFor(role: Role): Persona {
  return role === "executive" ? "executive" : "engineer";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [persona, setPersonaState] = useState<Persona>("engineer");
  const [ready, setReady] = useState(false);
  const loggingOutRef = useRef(false);

  const logout = useCallback(() => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    tokenStore.clear();
    setUser(null);
    // Navigation is handled by the caller (router) so the provider does not loop.
    setTimeout(() => {
      loggingOutRef.current = false;
    }, 0);
  }, []);

  // The global 401 handler is registered by RootLayout inside the router (it needs navigate):
  // RootLayout calls this logout() and then redirects to /login?redirect=...

  // Restore the session from sessionStorage on mount (refresh keeps the user signed in).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = tokenStore.get();
      if (!token) {
        if (!cancelled) setReady(true);
        return;
      }
      try {
        const me = await api.get<MeResponse>("/auth/me");
        if (cancelled) return;
        const u: AuthUser = { id: me.id, username: me.username, role: me.role };
        setUser(u);
        setPersonaState(defaultPersonaFor(u.role));
      } catch {
        tokenStore.clear();
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.post<LoginResponse>("/auth/login", { username, password });
    tokenStore.set(res.token);
    // Profile verification is a separate call per contract (GET /auth/me).
    const me = await api.get<MeResponse>("/auth/me");
    const u: AuthUser = { id: me.id, username: me.username, role: me.role };
    setUser(u);
    setPersonaState(defaultPersonaFor(u.role));
    return u;
  }, []);

  const setPersona = useCallback(
    (p: Persona) => {
      // The executive role can never enter engineer mode.
      if (user?.role === "executive") {
        setPersonaState("executive");
        return;
      }
      setPersonaState(p);
    },
    [user?.role],
  );

  const canAccess = useCallback(
    (roles: Role[]) => !!user && roles.includes(user.role),
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ user, persona, ready, hasSession: ready && !!user, login, logout, setPersona, canAccess }),
    [user, persona, ready, login, logout, setPersona, canAccess],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/** Optional variant for hooks that also run outside an AuthProvider (tests, public pages). */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
