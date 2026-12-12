import { Suspense, lazy, useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router";
import {
  Activity,
  BellRing,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  Globe2,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Moon,
  Network,
  ScrollText,
  Shield,
  Sun,
  Users,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import { useAuth, type Persona } from "@/providers/AuthProvider";
import { useTheme } from "@/providers/ThemeProvider";
import type { Role } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
// Dropdown pengguna dimuat lazy agar Radix tidak berada di jalur awal.
const DropdownMenu = lazy(() =>
  import("@/components/ui/dropdown-menu").then((m) => ({ default: m.DropdownMenu })),
);
const DropdownMenuTrigger = lazy(() =>
  import("@/components/ui/dropdown-menu").then((m) => ({ default: m.DropdownMenuTrigger })),
);
const DropdownMenuContent = lazy(() =>
  import("@/components/ui/dropdown-menu").then((m) => ({ default: m.DropdownMenuContent })),
);
const DropdownMenuItem = lazy(() =>
  import("@/components/ui/dropdown-menu").then((m) => ({ default: m.DropdownMenuItem })),
);
const DropdownMenuLabel = lazy(() =>
  import("@/components/ui/dropdown-menu").then((m) => ({ default: m.DropdownMenuLabel })),
);
const DropdownMenuSeparator = lazy(() =>
  import("@/components/ui/dropdown-menu").then((m) => ({ default: m.DropdownMenuSeparator })),
);
import { GlobalFilterBar } from "./GlobalFilterBar";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Role yang boleh melihat item ini di menu. */
  roles: Role[];
  /** Persona mode yang menampilkan item (undefined = selalu). */
  personas?: Persona[];
}

const ALL_ROLES: Role[] = ["admin", "network_engineer", "executive"];
const ENG_ADMIN: Role[] = ["admin", "network_engineer"];

const NAV: NavItem[] = [
  { to: "/executive", label: "Ringkasan Eksekutif", icon: LayoutDashboard, roles: ALL_ROLES },
  { to: "/traffic", label: "Traffic & Endpoint", icon: Network, roles: ALL_ROLES },
  { to: "/traffic/endpoint-trace", label: "Lacak Endpoint", icon: Globe2, roles: ENG_ADMIN },
  { to: "/traffic/raw-search", label: "Pencarian Log Mentah", icon: FileSearch, roles: ENG_ADMIN },
  { to: "/security", label: "Keamanan / UTM", icon: Shield, roles: ALL_ROLES },
  { to: "/vpn", label: "VPN & Autentikasi", icon: Activity, roles: ALL_ROLES },
  { to: "/sdwan", label: "SD-WAN & SLA ISP", icon: Wifi, roles: ALL_ROLES },
  { to: "/system/health", label: "Kesehatan Perangkat", icon: HeartPulse, roles: ALL_ROLES },
  { to: "/system/config-audit", label: "Audit Konfigurasi", icon: ScrollText, roles: ALL_ROLES },
  { to: "/alerts", label: "Aturan Alert", icon: BellRing, roles: ENG_ADMIN },
  { to: "/admin/metadata", label: "Metadata Jaringan", icon: Network, roles: ["admin"] },
  { to: "/admin/users", label: "Pengguna", icon: Users, roles: ["admin"] },
  { to: "/admin/audit-log", label: "Log Audit Aplikasi", icon: ScrollText, roles: ["admin"] },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, persona, setPersona, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const navigate = useNavigate();

  if (!user) return <>{children}</>;

  const canSwitchPersona = user.role === "admin" || user.role === "network_engineer";
  const visibleNav = NAV.filter(
    (item) => item.roles.includes(user.role) && (!item.personas || item.personas.includes(persona)),
  );

  function onLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Lewati ke konten utama
      </a>

      <aside
        aria-label="Navigasi utama"
        className={cn(
          "sticky top-0 flex h-screen shrink-0 flex-col border-r bg-card transition-[width] duration-200",
          collapsed ? "w-16" : "w-64",
        )}
      >
        <div className="flex items-center justify-between gap-2 px-3 py-4">
          {!collapsed ? (
            <Link to={persona === "executive" ? "/executive" : "/traffic"} className="min-w-0 font-semibold leading-tight">
              <span className="block truncate">FortiGate Syslog</span>
              <span className="block text-xs font-normal text-muted-foreground">Dashboard Analitik</span>
            </Link>
          ) : (
            <span className="sr-only">FortiGate Syslog Dashboard</span>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" aria-hidden="true" /> : <ChevronLeft className="h-4 w-4" aria-hidden="true" />}
          </Button>
        </div>

        <Separator />

        <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-3" aria-label="Menu modul">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                    collapsed && "justify-center px-2",
                  )
                }
                aria-label={collapsed ? item.label : undefined}
                title={collapsed ? item.label : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {!collapsed ? <span className="truncate">{item.label}</span> : null}
              </NavLink>
            );
          })}
        </nav>

        <Separator />
        <p className={cn("px-3 py-3 text-xs text-muted-foreground", collapsed && "sr-only")}>
          100% Passive Syslog · UDP 5142
        </p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex flex-wrap items-center gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur">
          {canSwitchPersona ? (
            <div className="flex items-center gap-1 rounded-md border p-1" role="group" aria-label="Mode persona">
              <Button
                type="button"
                size="sm"
                variant={persona === "executive" ? "default" : "ghost"}
                aria-pressed={persona === "executive"}
                onClick={() => setPersona("executive")}
              >
                Eksekutif
              </Button>
              <Button
                type="button"
                size="sm"
                variant={persona === "engineer" ? "default" : "ghost"}
                aria-pressed={persona === "engineer"}
                onClick={() => setPersona("engineer")}
              >
                Engineer
              </Button>
            </div>
          ) : (
            <Badge variant="secondary">Mode Eksekutif</Badge>
          )}

          <div className="ml-auto flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggle}
              aria-label={theme === "noc-dark" ? "Beralih ke tema Boardroom Light" : "Beralih ke tema NOC Dark"}
            >
              {theme === "noc-dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>

            <Suspense
              fallback={
                <Button type="button" variant="outline" aria-label={`Menu pengguna ${user.username}`} disabled>
                  <span className="max-w-32 truncate">{user.username}</span>
                  <Badge variant="secondary" className="capitalize">
                    {user.role === "network_engineer" ? "Engineer" : user.role}
                  </Badge>
                </Button>
              }
            >
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" aria-label={`Menu pengguna ${user.username}`}>
                    <span className="max-w-32 truncate">{user.username}</span>
                    <Badge variant="secondary" className="capitalize">
                      {user.role === "network_engineer" ? "Engineer" : user.role}
                    </Badge>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>
                    {user.username}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {user.role === "network_engineer" ? "network_engineer" : user.role}
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={onLogout}>
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Keluar
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </Suspense>
          </div>
        </header>

        <GlobalFilterBar />

        <main id="main-content" className="min-w-0 flex-1 px-4 py-6" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
