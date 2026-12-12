import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { Loader2, ShieldCheck } from "lucide-react";
import { useAuth, safeRedirectPath, defaultHomeFor } from "@/providers/AuthProvider";
import { ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Sudah login (mis. kembali via Back) -> langsung ke tujuan (effect, bukan render).
  useEffect(() => {
    if (!user) return;
    const redirect = new URLSearchParams(location.search).get("redirect");
    const target = safeRedirectPath(redirect, defaultHomeFor(user, user.role === "executive" ? "executive" : "engineer"));
    navigate(target, { replace: true });
  }, [user, location.search, navigate]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const me = await login(username, password);
      const redirect = new URLSearchParams(location.search).get("redirect");
      const target = safeRedirectPath(redirect, defaultHomeFor(me, me.role === "executive" ? "executive" : "engineer"));
      navigate(target, { replace: true });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Login gagal. Periksa username/password lalu coba lagi.";
      setError(message);
      // Fokus ke field pertama yang bermasalah (guideline: fokus error pertama).
      if (err instanceof ApiError && err.status === 401) usernameRef.current?.focus();
      else passwordRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center text-center">
          <ShieldCheck className="h-10 w-10 text-primary" aria-hidden="true" />
          <CardTitle className="text-xl">FortiGate Syslog Dashboard</CardTitle>
          <CardDescription>Masuk untuk melihat analitik jaringan &amp; keamanan</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="username">Nama pengguna</Label>
              <Input
                id="username"
                ref={usernameRef}
                name="username"
                autoComplete="username"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="mis. admin…"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Kata sandi</Label>
              <Input
                id="password"
                ref={passwordRef}
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Kata sandi Anda…"
                required
                aria-invalid={error ? true : undefined}
              />
            </div>
            {error ? (
              <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Memproses…
                </>
              ) : (
                "Masuk"
              )}
            </Button>
          </form>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            Akses terbatas jaringan internal. Token tersimpan hanya untuk sesi tab ini.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
