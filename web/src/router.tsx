import { useEffect } from "react";
import { createBrowserRouter, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { useAuth } from "@/providers/AuthProvider";
import { setUnauthorizedHandler } from "@/lib/api/client";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { AppShell } from "@/components/layout/AppShell";
import { LoginPage } from "@/pages/Login";
import { ExecutiveOverviewPage } from "@/pages/executive/ExecutiveOverview";
import { PlaceholderPage } from "@/pages/placeholders/PlaceholderPage";
import type { Role } from "@/lib/api/types";

const ALL: Role[] = ["admin", "network_engineer", "executive"];
const ENG: Role[] = ["admin", "network_engineer"];
const ADM: Role[] = ["admin"];

function Shell({ children }: { children: import("react").ReactNode }) {
  return <AppShell>{children}</AppShell>;
}

function HomeRedirect() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === "executive" ? "/executive" : "/traffic"} replace />;
}

/**
 * Layout akar: menjembatani 401 dari ApiClient ke router
 * (logout + redirect /login?redirect=<lokasi kini> agar filter tidak hilang).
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
      {
        path: "/",
        element: <HomeRedirect />,
      },
  {
    path: "/executive",
    element: (
      <ProtectedRoute allow={ALL}>
        <Shell>
          <ExecutiveOverviewPage />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/traffic",
    element: (
      <ProtectedRoute allow={ALL}>
        <Shell>
          <PlaceholderPage
            title="Traffic & Endpoint Tracing"
            description="Bandwidth per antarmuka/SD-WAN, Top Talkers/Destinations/Services, Sankey flow, dan efektivitas policy."
            scope={["Grafik bandwidth per interface dan vwlname", "Top Talkers dengan indikator scan", "Sankey dan hygiene policy (termasuk zero-hit)"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/traffic/endpoint-trace",
    element: (
      <ProtectedRoute allow={ENG}>
        <Shell>
          <PlaceholderPage
            title="Lacak Endpoint (IP ↔ MAC ↔ User)"
            description="Forensik satu tahun: lacak perpindahan IP, MAC, dan pengguna dari waktu ke waktu."
            scope={["Pencarian by IP/MAC/user/srcname", "Timeline first_seen–last_seen per perangkat"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/traffic/raw-search",
    element: (
      <ProtectedRoute allow={ENG}>
        <Shell>
          <PlaceholderPage
            title="Pencarian Log Mentah"
            description="Jelajahi baris log mentah dengan pagination dan detail per baris."
            scope={["Filter cepat devid/vd/srcip/dstip/user/dhost", "Expand per baris dengan extra Map"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/security",
    element: (
      <ProtectedRoute allow={ALL}>
        <Shell>
          <PlaceholderPage
            title="Keamanan / UTM"
            description="IPS, WebFilter, DNS, antivirus, dan DoS: ringkasan ancaman, choropleth negara, dan peta serangan."
            scope={["Timeline per subtype/severity", "Choropleth ISO dan attack map Top-N IP publik"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/vpn",
    element: (
      <ProtectedRoute allow={ALL}>
        <Shell>
          <PlaceholderPage
            title="VPN & Autentikasi"
            description="SSL-VPN, IPsec, deteksi brute-force, tunnel flapping, dan kegagalan FSSO/LDAP/RADIUS."
            scope={["Agregasi ssl-login-fail per IP/pengguna", "Kegagalan autentikasi terfilter"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/sdwan",
    element: (
      <ProtectedRoute allow={ALL}>
        <Shell>
          <PlaceholderPage
            title="SD-WAN & SLA ISP"
            description="Latency, jitter, dan packet loss per healthcheck/antarmuka beserta timeline failover."
            scope={["Series latency/jitter/packetloss", "Timeline peristiwa failover"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/system/health",
    element: (
      <ProtectedRoute allow={ALL}>
        <Shell>
          <PlaceholderPage
            title="Kesehatan Perangkat"
            description="CPU, RAM, disk, sesi, CPS valid dari perf-stat, conserve mode, dan drift jam NTP."
            scope={["Timeseries kesehatan + CPS setup_rate_cps", "Clock skew per perangkat (abs ts−ingest_ts)"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/system/config-audit",
    element: (
      <ProtectedRoute allow={ALL}>
        <Shell>
          <PlaceholderPage
            title="Audit Konfigurasi"
            description="Jejak perubahan konfigurasi dengan diff Before vs After dan fallback cfgattr mentah."
            scope={["Daftar + detail diff changes.*", "Filter admin/channel/IP dan event sistem"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/alerts",
    element: (
      <ProtectedRoute allow={ENG}>
        <Shell>
          <PlaceholderPage
            title="Aturan Alert"
            description="Kelola aturan alert (CRUD) untuk lima modul operasional."
            scope={["Daftar + formulir rule", "Severity info/warning/critical"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/admin/metadata",
    element: (
      <ProtectedRoute allow={ADM}>
        <Shell>
          <PlaceholderPage
            title="Metadata Jaringan"
            description="Kelola site, HA group, mapping perangkat, dan kapasitas WAN."
            scope={["CRUD sites dan ha_groups", "Device metadata + kapasitas interface (is_wan, display_label)"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/admin/users",
    element: (
      <ProtectedRoute allow={ADM}>
        <Shell>
          <PlaceholderPage
            title="Manajemen Pengguna"
            description="Kelola pengguna dan peran (admin, network_engineer, executive)."
            scope={["CRUD users tanpa pernah menampilkan hash", "Peran dan status aktif"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
  {
    path: "/admin/audit-log",
    element: (
      <ProtectedRoute allow={ADM}>
        <Shell>
          <PlaceholderPage
            title="Log Audit Aplikasi"
            description="Jejak semua aksi mutasi aplikasi beserta aktor dan IP klien."
            scope={["Daftar audit terbaru", "Filter aktor/target (Fase 5)"]}
          />
        </Shell>
      </ProtectedRoute>
    ),
  },
    ],
  },
]);
