import { Suspense, lazy, useEffect, type ReactNode } from "react";
import { createBrowserRouter, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { useAuth } from "@/providers/AuthProvider";
import { setUnauthorizedHandler } from "@/lib/api/client";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { AppShell } from "@/components/layout/AppShell";
import { LoginPage } from "@/pages/Login";
import { Skeleton } from "@/components/ui/skeleton";
import type { Role } from "@/lib/api/types";

// Module pages are lazy-loaded per route so the initial chunk only contains the shell + login + executive.
const ExecutiveOverviewPage = lazy(() =>
  import("@/pages/executive/ExecutiveOverview").then((m) => ({ default: m.ExecutiveOverviewPage })),
);
const TrafficPage = lazy(() => import("@/pages/traffic/TrafficPage").then((m) => ({ default: m.TrafficPage })));
const EndpointTracePage = lazy(() =>
  import("@/pages/traffic/EndpointTracePage").then((m) => ({ default: m.EndpointTracePage })),
);
const RawSearchPage = lazy(() => import("@/pages/traffic/RawSearchPage").then((m) => ({ default: m.RawSearchPage })));
const SecurityPage = lazy(() => import("@/pages/security/SecurityPage").then((m) => ({ default: m.SecurityPage })));
const VpnPage = lazy(() => import("@/pages/vpn/VpnPage").then((m) => ({ default: m.VpnPage })));
const SdwanPage = lazy(() => import("@/pages/sdwan/SdwanPage").then((m) => ({ default: m.SdwanPage })));
const SystemHealthPage = lazy(() =>
  import("@/pages/system/SystemHealthPage").then((m) => ({ default: m.SystemHealthPage })),
);
const ConfigAuditPage = lazy(() =>
  import("@/pages/system/ConfigAuditPage").then((m) => ({ default: m.ConfigAuditPage })),
);
const AlertsPage = lazy(() => import("@/pages/alerts/AlertsPage").then((m) => ({ default: m.AlertsPage })));
const MetadataPage = lazy(() => import("@/pages/admin/MetadataPage").then((m) => ({ default: m.MetadataPage })));
const UsersPage = lazy(() => import("@/pages/admin/UsersPage").then((m) => ({ default: m.UsersPage })));
const AuditLogPage = lazy(() => import("@/pages/admin/AuditLogPage").then((m) => ({ default: m.AuditLogPage })));

// Dev-only showcase: dynamically imported so production builds exclude it entirely.
const DesignSystemPage = import.meta.env.DEV
  ? lazy(() => import("@/pages/dev/DesignSystemPage").then((m) => ({ default: m.DesignSystemPage })))
  : null;

const ALL: Role[] = ["admin", "network_engineer", "executive"];
const ENG: Role[] = ["admin", "network_engineer"];
const ADM: Role[] = ["admin"];

function Shell({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}

function RouteFallback() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-40 w-full" />
      <p className="text-sm text-muted-foreground" role="status">
        Loading module…
      </p>
    </div>
  );
}

function lazyElement(allow: Role[], element: ReactNode) {
  return (
    <ProtectedRoute allow={allow}>
      <Shell>
        <Suspense fallback={<RouteFallback />}>{element}</Suspense>
      </Shell>
    </ProtectedRoute>
  );
}

export function HomeRedirect() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === "executive" ? "/executive" : "/traffic"} replace />;
}

/**
 * Root layout: bridges 401 responses from ApiClient to the router
 * (logout + redirect to /login?redirect=<current location> so filters are preserved).
 */
function RootLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout } = useAuth();

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout();
      const redirect = encodeURIComponent(location.pathname + location.search);
      navigate(`/login?redirect=${redirect}`, { replace: true });
    });
    return () => setUnauthorizedHandler(undefined);
  }, [logout, navigate, location.pathname, location.search]);

  return <Outlet />;
}

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { path: "/login", element: <LoginPage /> },
      { path: "/", element: <HomeRedirect /> },
      { path: "/executive", element: lazyElement(ALL, <ExecutiveOverviewPage />) },
      { path: "/traffic", element: lazyElement(ALL, <TrafficPage />) },
      { path: "/traffic/endpoint-trace", element: lazyElement(ENG, <EndpointTracePage />) },
      { path: "/traffic/raw-search", element: lazyElement(ENG, <RawSearchPage />) },
      { path: "/security", element: lazyElement(ALL, <SecurityPage />) },
      { path: "/vpn", element: lazyElement(ALL, <VpnPage />) },
      { path: "/sdwan", element: lazyElement(ALL, <SdwanPage />) },
      { path: "/system/health", element: lazyElement(ALL, <SystemHealthPage />) },
      { path: "/system/config-audit", element: lazyElement(ALL, <ConfigAuditPage />) },
      { path: "/alerts", element: lazyElement(ENG, <AlertsPage />) },
      { path: "/admin/metadata", element: lazyElement(ADM, <MetadataPage />) },
      { path: "/admin/users", element: lazyElement(ADM, <UsersPage />) },
      { path: "/admin/audit-log", element: lazyElement(ADM, <AuditLogPage />) },
      ...(DesignSystemPage
        ? [
            {
              path: "/design-system",
              element: (
                <Suspense fallback={<RouteFallback />}>
                  <DesignSystemPage />
                </Suspense>
              ),
            },
          ]
        : []),
    ],
  },
]);
