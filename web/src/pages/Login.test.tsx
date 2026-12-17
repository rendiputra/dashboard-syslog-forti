import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AuthProvider } from "@/providers/AuthProvider";
import { HomeRedirect } from "@/router";
import { LoginPage } from "./Login";
import { server, startMockServer, stopMockServer } from "@/test/msw/server";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

function LocationEcho() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderLogin(initialPath = "/login") {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <LocationEcho />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/executive" element={<div>Executive destination</div>} />
          <Route path="/traffic" element={<div>Traffic destination</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("LoginPage", () => {
  beforeAll(() => {
    startMockServer();
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    stopMockServer();
  });

  it("renders token-driven English sign-in form with visible labels and accessible inputs", async () => {
    const { container } = renderLogin();

    expect(screen.getByRole("heading", { level: 1, name: /fortigate syslog/i })).toBeVisible();
    expect(screen.getByText(/sign in to view network and security analytics/i)).toBeVisible();
    expect(screen.queryByText(/masuk|kata sandi|nama pengguna/i)).not.toBeInTheDocument();

    const username = screen.getByLabelText("Username");
    const password = screen.getByLabelText("Password");
    expect(username).toHaveAttribute("autocomplete", "username");
    expect(username).toHaveClass("text-base", "min-h-11");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveClass("text-base", "min-h-11");

    const submit = screen.getByRole("button", { name: "Sign in" });
    expect(submit).toHaveClass("min-h-11", "w-full");
    expect(submit).toBeEnabled();

    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("shows an English inline error alert and focuses the invalid field on 401", async () => {
    const user = userEvent.setup();
    const { container } = renderLogin();

    await user.type(screen.getByLabelText("Username"), "unknown");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveAttribute("aria-live", "polite");
    expect(alert).toHaveTextContent(/incorrect username or password/i);
    expect(alert).not.toHaveTextContent(/unauthorized/i);
    expect(screen.getByLabelText("Username")).toHaveFocus();
    expect(screen.getByLabelText("Username")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Username")).toHaveAttribute("aria-describedby", alert.id);
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-describedby", alert.id);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();

    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("validates required fields before calling the API and focuses the missing field", async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/enter your username and password/i);
    expect(screen.getByLabelText("Username")).toHaveFocus();
    expect(screen.getByLabelText("Username")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows inline loading state while signing in and preserves the session token flow", async () => {
    const user = userEvent.setup();
    let releaseRequest: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      releaseRequest = resolve;
    });

    server.use(
      http.post("*/api/v1/auth/login", async () => {
        await gate;
        return HttpResponse.json({
          data: {
            token: "token-engineer",
            token_type: "Bearer",
            user: { id: 2, username: "engineer", role: "network_engineer" },
          },
        });
      }),
    );

    renderLogin("/login?redirect=%2Ftraffic%3Frange%3D6h");
    await user.type(screen.getByLabelText("Username"), "engineer");
    await user.type(screen.getByLabelText("Password"), "secret");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    const submitting = screen.getByRole("button", { name: "Signing in…" });
    expect(submitting).toHaveAttribute("aria-busy", "true");
    expect(submitting).toBeDisabled();
    expect(submitting).toHaveClass("min-h-11");

    releaseRequest();
    expect(await screen.findByText("Traffic destination")).toBeVisible();
    expect(screen.getByTestId("location")).toHaveTextContent("/traffic?range=6h");
    expect(sessionStorage.getItem("fgt-token")).toBe("token-engineer");
  });

  it("redirects an already authenticated user away from /login", async () => {
    sessionStorage.setItem("fgt-token", "token-executive");
    renderLogin("/login");

    expect(await screen.findByText("Executive destination")).toBeVisible();
    expect(screen.getByTestId("location")).toHaveTextContent("/executive");
  });
});

function renderHomeRedirect() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/"]}>
        <LocationEcho />
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/login" element={<div>Login destination</div>} />
          <Route path="/executive" element={<div>Executive destination</div>} />
          <Route path="/traffic" element={<div>Traffic destination</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("HomeRedirect (/)", () => {
  beforeAll(() => {
    startMockServer();
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    stopMockServer();
  });

  it("redirects unauthenticated visitors to /login", async () => {
    renderHomeRedirect();
    expect(await screen.findByText("Login destination")).toBeVisible();
    expect(screen.getByTestId("location")).toHaveTextContent("/login");
  });

  it("redirects executive users to /executive", async () => {
    sessionStorage.setItem("fgt-token", "token-executive");
    renderHomeRedirect();
    expect(await screen.findByText("Executive destination")).toBeVisible();
    expect(screen.getByTestId("location")).toHaveTextContent("/executive");
  });

  it.each([
    ["network engineer", "token-engineer"],
    ["admin", "test-token"],
  ])("redirects %s users to /traffic", async (_label, token) => {
    sessionStorage.setItem("fgt-token", token);
    renderHomeRedirect();
    expect(await screen.findByText("Traffic destination")).toBeVisible();
    expect(screen.getByTestId("location")).toHaveTextContent("/traffic");
  });
});
