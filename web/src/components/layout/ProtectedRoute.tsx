import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { ShieldAlert } from "lucide-react";
import { useAuth, defaultHomeFor } from "@/providers/AuthProvider";
import type { Role } from "@/lib/api/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface ProtectedRouteProps {
  children: ReactNode;
  /** Allowed roles; empty/omitted means any authenticated user. */
  allow?: Role[];
}

/**
 * Route guard: unauthenticated users go to /login?redirect=..., unauthorized
 * roles get an accessible 403 card with a link back to their allowed home.
 */
export function ProtectedRoute({ children, allow }: ProtectedRouteProps) {
  const { user, ready, persona } = useAuth();
  const location = useLocation();

  if (!ready) {
    return (
      <main
        className="mx-auto flex w-full max-w-lg flex-col gap-4 px-4 py-16"
        aria-busy="true"
        aria-label="Loading session"
      >
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <span className="sr-only" role="status">
          Loading your session…
        </span>
      </main>
    );
  }

  if (!user) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }

  if (allow && allow.length > 0 && !allow.includes(user.role)) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-4 py-16">
        <Card role="alert">
          <CardHeader className="items-center text-center">
            <ShieldAlert className="h-10 w-10 text-danger-fg" aria-hidden="true" />
            <CardTitle className="type-page-title">Access denied</CardTitle>
            <CardDescription>
              Your role does not have permission to view this page.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-4 text-center">
            <p className="text-sm text-muted-foreground text-pretty">
              Role <span className="font-medium text-foreground">{user.role}</span> cannot open
              this area. Contact an administrator if you need access.
            </p>
            <Button asChild variant="outline">
              <Link to={defaultHomeFor(user, persona)}>Go to your home page</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return <>{children}</>;
}
