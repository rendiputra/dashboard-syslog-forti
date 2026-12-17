import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { AlertCircle, ShieldCheck } from "lucide-react";
import { useAuth, safeRedirectPath, defaultHomeFor } from "@/providers/AuthProvider";
import { ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ERROR_ID = "login-error";

type InvalidField = "username" | "password" | null;

function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.code === "unauthorized") {
      return "Incorrect username or password. Check your details and try again.";
    }
    if (error.status === 0 || error.code === "network") {
      return "Unable to reach the server. Check your connection and try again.";
    }
    if (error.status === 403 || error.code === "forbidden") {
      return "Your account does not have access to this dashboard.";
    }
    if (error.code === "validation") {
      return "Enter a valid username and password.";
    }
  }
  return "We couldn't sign you in. Try again in a moment.";
}

export function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<InvalidField>(null);
  const [submitting, setSubmitting] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Already signed in (for example returning via Back) -> go straight to the target.
  useEffect(() => {
    if (!user) return;
    const redirect = new URLSearchParams(location.search).get("redirect");
    const target = safeRedirectPath(
      redirect,
      defaultHomeFor(user, user.role === "executive" ? "executive" : "engineer"),
    );
    navigate(target, { replace: true });
  }, [user, location.search, navigate]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    if (!username.trim() || !password) {
      const missing = !username.trim() ? "username" : "password";
      setInvalidField(missing);
      setError("Enter your username and password.");
      (missing === "username" ? usernameRef : passwordRef).current?.focus();
      return;
    }

    setError(null);
    setInvalidField(null);
    setSubmitting(true);
    try {
      const me = await login(username, password);
      const redirect = new URLSearchParams(location.search).get("redirect");
      const target = safeRedirectPath(
        redirect,
        defaultHomeFor(me, me.role === "executive" ? "executive" : "engineer"),
      );
      navigate(target, { replace: true });
    } catch (err) {
      const message = loginErrorMessage(err);
      setError(message);
      const focusUsername =
        !(err instanceof ApiError) ||
        err.status === 401 ||
        err.code === "unauthorized" ||
        err.code === "validation";
      const field: InvalidField = focusUsername ? "username" : "password";
      setInvalidField(field);
      (focusUsername ? usernameRef : passwordRef).current?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <Card className="w-full max-w-md rounded-xl border-border bg-card">
        <CardHeader className="items-center space-y-3 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-secondary">
            <ShieldCheck className="h-6 w-6 text-primary" aria-hidden="true" />
          </span>
          <h1 className="type-page-title text-balance">FortiGate Syslog Dashboard</h1>
          <CardDescription className="text-pretty">
            Sign in to view network and security analytics.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                ref={usernameRef}
                name="username"
                autoComplete="username"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter your username"
                required
                aria-invalid={invalidField === "username" ? true : undefined}
                aria-describedby={error ? ERROR_ID : undefined}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                ref={passwordRef}
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
                aria-invalid={invalidField === "password" ? true : undefined}
                aria-describedby={error ? ERROR_ID : undefined}
              />
            </div>
            {error ? (
              <div
                id={ERROR_ID}
                role="alert"
                aria-live="polite"
                className="flex items-start gap-2 rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger-fg"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}
            <Button type="submit" className="w-full" isLoading={submitting}>
              {submitting ? "Signing in…" : "Sign in"}
            </Button>
          </form>
          <p className="mt-4 text-center text-xs text-muted-foreground text-pretty">
            Restricted to internal network access. Your session token is stored for this browser
            tab only.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
