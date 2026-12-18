import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate, useSearchParams } from "react-router";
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
  Menu,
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
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import type { Role } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { GlobalFilterBar } from "./GlobalFilterBar";

interface NavItem {
  to: string;
  label: string;
  shortLabel?: string;
  icon: LucideIcon;
  roles: Role[];
}

const ALL_ROLES: Role[] = ["admin", "network_engineer", "executive"];
const ENG_ADMIN: Role[] = ["admin", "network_engineer"];

const NAV: NavItem[] = [
  { to: "/executive", label: "Executive overview", shortLabel: "Executive", icon: LayoutDashboard, roles: ALL_ROLES },
  { to: "/traffic", label: "Traffic & endpoints", shortLabel: "Traffic", icon: Network, roles: ALL_ROLES },
  { to: "/traffic/endpoint-trace", label: "Endpoint trace", shortLabel: "Trace", icon: Globe2, roles: ENG_ADMIN },
  { to: "/traffic/raw-search", label: "Raw log search", shortLabel: "Logs", icon: FileSearch, roles: ENG_ADMIN },
  { to: "/security", label: "Security & UTM", shortLabel: "Security", icon: Shield, roles: ALL_ROLES },
  { to: "/vpn", label: "VPN & authentication", shortLabel: "VPN", icon: Activity, roles: ALL_ROLES },
  { to: "/sdwan", label: "SD-WAN & ISP SLA", shortLabel: "SD-WAN", icon: Wifi, roles: ALL_ROLES },
  { to: "/system/health", label: "Device health", shortLabel: "Health", icon: HeartPulse, roles: ALL_ROLES },
  { to: "/system/config-audit", label: "Config audit", shortLabel: "Audit", icon: ScrollText, roles: ALL_ROLES },
  { to: "/alerts", label: "Alert rules", shortLabel: "Alerts", icon: BellRing, roles: ENG_ADMIN },
  { to: "/admin/metadata", label: "Network metadata", shortLabel: "Metadata", icon: Network, roles: ["admin"] },
  { to: "/admin/users", label: "Users", shortLabel: "Users", icon: Users, roles: ["admin"] },
  { to: "/admin/audit-log", label: "Application audit log", shortLabel: "App log", icon: ScrollText, roles: ["admin"] },
];

const MOBILE_PRIMARY_PATHS: Record<Role, readonly string[]> = {
  executive: ["/executive", "/traffic", "/security", "/sdwan"],
  network_engineer: ["/traffic", "/security", "/vpn", "/sdwan"],
  admin: ["/traffic", "/security", "/vpn", "/sdwan"],
};

interface ViewSwitcherProps {
  view: "exec" | "eng";
  canSwitch: boolean;
  onChange: (view: "exec" | "eng") => void;
  className?: string;
}

function ViewSwitcher({ view, canSwitch, onChange, className }: ViewSwitcherProps) {
  return (
    <div
      className={cn("flex items-center gap-1 rounded-md border border-border p-1", className)}
      role="group"
      aria-label="View"
    >
      {canSwitch ? (
        <>
          <Button
            type="button"
            size="sm"
            variant={view === "exec" ? "default" : "ghost"}
            aria-pressed={view === "exec"}
            onClick={() => onChange("exec")}
          >
            Executive
          </Button>
          <Button
            type="button"
            size="sm"
            variant={view === "eng" ? "default" : "ghost"}
            aria-pressed={view === "eng"}
            onClick={() => onChange("eng")}
          >
            Engineer
          </Button>
        </>
      ) : (
        <Badge variant="secondary" className="min-h-11 px-3">
          Executive
        </Badge>
      )}
    </div>
  );
}

function ThemeButton({ className, withLabel = false }: { className?: string; withLabel?: boolean }) {
  const { theme, toggle } = useTheme();
  const isDark = theme === "noc-dark";
  const label = isDark ? "Switch to Light theme" : "Switch to Dark theme";
  return (
    <Button
      type="button"
      variant={withLabel ? "outline" : "ghost"}
      size={withLabel ? "default" : "icon"}
      onClick={toggle}
      aria-label={withLabel ? undefined : label}
      className={cn(withLabel && "justify-start", className)}
    >
      {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
      {withLabel ? label : null}
    </Button>
  );
}

function navLinkClass(collapsed = false) {
  return ({ isActive }: { isActive: boolean }) =>
    cn(
      "flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      isActive
        ? "bg-primary text-primary-foreground"
        : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
      collapsed && "justify-center px-2",
    );
}

interface DashboardLinkProps {
  item: NavItem;
  collapsed?: boolean;
  onNavigate?: () => void;
}

function SidebarLink({ item, collapsed = false, onNavigate }: DashboardLinkProps) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      className={navLinkClass(collapsed)}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      onClick={onNavigate}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {!collapsed ? <span className="truncate">{item.label}</span> : null}
    </NavLink>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, persona, setPersona, logout } = useAuth();
  const { theme } = useTheme();
  const filters = useGlobalFilters();
  const { view, setView } = filters;
  const [searchParams] = useSearchParams();
  const rawView = searchParams.get("view");
  const navigate = useNavigate();
  const isCompactViewport = useMediaQuery("(max-width: 1023px)");
  const [userCollapsed, setUserCollapsed] = useState<boolean | null>(null);
  const collapsed = userCollapsed ?? isCompactViewport;

  const canSwitchView = user?.role === "admin" || user?.role === "network_engineer";

  useEffect(() => {
    if (!user) return;
    if (user.role === "executive") {
      if (rawView !== "exec") setView("exec");
      if (persona !== "executive") setPersona("executive");
      return;
    }
    const nextPersona: Persona = view === "exec" ? "executive" : "engineer";
    if (persona !== nextPersona) setPersona(nextPersona);
  }, [persona, rawView, setPersona, setView, user, view]);

  if (!user) return <>{children}</>;

  const visibleNav = NAV.filter((item) => item.roles.includes(user.role));
  const primaryPaths = MOBILE_PRIMARY_PATHS[user.role];
  const mobilePrimary = visibleNav.filter((item) => primaryPaths.includes(item.to));
  const mobileSecondary = visibleNav.filter((item) => !primaryPaths.includes(item.to));

  function onLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  const roleLabel =
    user.role === "network_engineer" ? "Engineer" : user.role === "admin" ? "Admin" : "Executive";

  function onViewChange(nextView: "exec" | "eng") {
    if (!canSwitchView) return;
    setView(nextView);
    setPersona(nextView === "exec" ? "executive" : "engineer");
  }

  const homePath = view === "exec" ? "/executive" : "/traffic";

  return (
    <div className="flex min-h-screen w-full bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      <aside
        aria-label="Sidebar"
        className={cn(
          "hidden h-screen shrink-0 flex-col border-r border-border bg-card transition-colors duration-200 ease-standard sm:flex",
          collapsed ? "w-16" : "w-64",
        )}
      >
        <div className="flex items-center justify-between gap-2 px-3 py-4">
          <Link
            to={homePath}
            aria-label={collapsed ? "FortiGate Syslog home" : undefined}
            className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md font-semibold leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {collapsed ? (
              <Shield className="h-5 w-5 text-primary" aria-hidden="true" />
            ) : (
              <span className="min-w-0">
                <span className="block truncate">FortiGate Syslog</span>
                <span className="block text-xs font-normal text-muted-foreground">Analytics &amp; audit</span>
              </span>
            )}
          </Link>
          {!collapsed ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setUserCollapsed(true)}
              aria-label="Collapse sidebar"
              aria-expanded={!collapsed}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
        {collapsed ? (
          <div className="flex justify-center pb-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setUserCollapsed(false)}
              aria-label="Expand sidebar"
              aria-expanded={!collapsed}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ) : null}

        <Separator />

        <nav className="flex-1 space-y-2 overflow-y-auto px-2 py-3" aria-label="Primary navigation">
          {visibleNav.map((item) => (
            <SidebarLink key={item.to} item={item} collapsed={collapsed} />
          ))}
        </nav>

        <Separator />
        <p className={cn("px-3 py-3 text-xs text-muted-foreground", collapsed && "sr-only")}>
          100% Passive Syslog · UDP 5142
        </p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b border-border bg-background/95 px-4 py-3 backdrop-blur sm:px-6 lg:px-8">
          <Link
            to={homePath}
            className="flex min-h-11 items-center rounded-md font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:hidden"
          >
            FortiGate Syslog
          </Link>
          <div className="hidden flex-wrap items-center gap-3 sm:flex">
            <ViewSwitcher view={view} canSwitch={canSwitchView} onChange={onViewChange} />
          </div>
          <div className="ml-auto hidden items-center gap-2 sm:flex">
            <ThemeButton />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline">
                  <span className="max-w-32 truncate">{user.username}</span>
                  <Badge variant="secondary">{roleLabel}</Badge>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>
                  {user.username}
                  <span className="block text-xs font-normal text-muted-foreground">{user.role}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onLogout}>
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <GlobalFilterBar />

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-6 focus:outline-none sm:px-6 sm:pb-10 lg:px-8"
        >
          {children}
        </main>
      </div>

      <nav
        aria-label="Mobile primary navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 gap-2 border-t border-border bg-card px-2 py-1.5 sm:hidden"
      >
        {mobilePrimary.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.shortLabel ?? item.label}</span>
            </NavLink>
          );
        })}
        <Sheet>
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="flex h-auto min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1.5 text-xs font-medium text-muted-foreground"
            >
              <Menu className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>More</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" title="More" description="Navigation and display settings.">
            <div className="space-y-4">
              <ViewSwitcher
                view={view}
                canSwitch={canSwitchView}
                onChange={onViewChange}
                className="w-full justify-between"
              />
              <ThemeButton withLabel className="w-full" />
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  More navigation
                </p>
                <nav aria-label="More navigation" className="grid gap-2">
                  {mobileSecondary.map((item) => (
                    <SheetClose asChild key={item.to}>
                      <SidebarLink item={item} />
                    </SheetClose>
                  ))}
                </nav>
              </div>
              <Separator />
              <Button type="button" variant="destructive" className="w-full" onClick={onLogout}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      </nav>
      <span className="sr-only" aria-live="polite">
        Current theme: {theme}
      </span>
    </div>
  );
}
