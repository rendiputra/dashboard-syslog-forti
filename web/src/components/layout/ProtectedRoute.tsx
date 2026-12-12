import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "@/providers/AuthProvider";
import type { Role } from "@/lib/api/types";
import { Button } from "@/components/ui/button";
import { Link } from "react-router";

interface ProtectedRouteProps {
  children: ReactNode;
  /** Role yang diizinkan. Kosong = semua role terautentikasi. */
  allow?: Role[];
}

/**
 * Guard rute: belum login -> /login?redirect=<path+search saat ini>;
 * role tidak berhak -> halaman 403 eksplisit (bukan redirect diam-diam).
 */
export function ProtectedRoute({ children, allow }: ProtectedRouteProps) {
  const { user, ready } = useAuth();
  const location = useLocation();

  // Jangan redirect sebelum pemulihan sesi selesai (hindari lemparan login sesaat saat F5).
  if (!ready) {
    return (
      <main className="mx-auto flex max-w-lg flex-col items-center gap-3 px-4 py-16 text-center" aria-busy="true">
        <p className="text-sm text-muted-foreground" role="status">Memuat sesi…</p>
      </main>
    );
  }

  if (!user) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }

  if (allow && allow.length > 0 && !allow.includes(user.role)) {
    return (
      <main className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-16 text-center" role="alert">
        <ShieldAlert className="h-10 w-10 text-destructive" aria-hidden="true" />
        <h1 className="text-xl font-semibold tracking-tight">Akses ditolak</h1>
        <p className="text-sm text-muted-foreground">
          Role <span className="font-medium text-foreground">{user.role}</span> tidak memiliki akses ke halaman ini.
          Bila Anda memerlukan akses, hubungi administrator.
        </p>
        <Button asChild variant="outline">
          <Link to="/">Kembali ke beranda</Link>
        </Button>
      </main>
    );
  }

  return <>{children}</>;
}
