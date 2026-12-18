# Frontend UI Design-System — Phase 7 Handover

- Branch: `feat/ui-design-system`
- Phase 7 commit: `chore(ui): complete phase 7 qa hardening, dead-code cleanup, and handover docs`
- Base: `main` at `ad0d60f` (merge intentionally **held** for orchestrator final audit)
- Environment: macOS arm64, Node 22+/26 CLI, Vite 8.4.2, Vitest 5.1.2, Playwright 1.66 + Chromium 1259, Lighthouse 13.9.0, no new npm packages
- Scope of Phase 7: QA hardening, English copy sweep, dead-code removal, strict token gate, clean test setup, latin font subsetting + modular bundle audit, QA E2E, Lighthouse audit, and handover docs. No Go/SQL/Docker/Nginx/OpenAPI/blueprint/package changes.

---

## 1. Final QA & verification matrix

| Check | Command | Result / evidence |
| :--- | :--- | :--- |
| TypeScript | `npm --prefix web run typecheck` | **PASS** (exit 0, no diagnostics) |
| ESLint | `npm --prefix web run lint` | **PASS** (`eslint src --max-warnings=0`; 0 errors/warnings; `eslint.config.js` has 0 legacy exceptions, 0 disabled a11y rules, no inline eslint-disable comments in `src/` or `e2e/`) |
| Contrast | `npm --prefix web run check:contrast` | **PASS** — 316 pairs, 0 failures. Min ratios: Light text 5.92 / UI 4.34 / chart-light 3.74 / chart-dark 3.18; Dark text 4.83 / UI 3.03 / chart-light 3.74 / chart-dark 3.18 |
| Token hygiene | `npm --prefix web run check:tokens` | **PASS** — strict 0-violation mode by default; 153 files scanned; colors 0, arbitrary 0, palette 0, inlineStyle 0, clickable 0; `node web/scripts/check-tokens.mjs --strict` identical pass |
| Unit/component tests | `npm --prefix web test` | **PASS** — 37 files / 183 tests; output clean with zero `HTMLCanvasElement.getContext` warnings (canvas stub in `web/src/test/setup.ts`) |
| Production build | `npm --prefix web run build` | **PASS** (exit 0); Vite warns only for the two known lazy chunks >500 kB (`echarts`, `countries-50m`); `DesignSystemPage` absent from `web/dist/` |
| Browser E2E | `npm --prefix web run test:e2e` | **PASS** — 63 tests (5 Playwright specs: `shell-responsive`, `overview`, `engineer-core`, `ops-and-admin`, `qa-hardening`) across Chromium; includes all Phase 4–6 flows plus Phase 7 QA hardening |
| Lighthouse | `npx --yes lighthouse` against production `dist` + local fixture server | Raw scores in §3; accessibility 100/100 both pages; performance login 100, executive 68–72 (simulated mobile throttling) |
| Copy audit | Indonesian-keyword grep across non-test production source in `web/src` | **PASS** — 0 matches; `errors.ts`/`client.ts` and source comments translated to English (some existing unit tests retain intentional Indonesian negative-assertion fixtures/titles; not user-facing) |
| Strict greps | `style={{`, hex/rgb/hsl, palette, clickable div/span, `id-ID`, full `echarts` imports, `msw` in prod, `DesignSystemPage` in dist | All pass: only 2 allowed CSS custom-property inline styles (`--chart-height` in `ChartContainer.tsx` and `WorldChoropleth.tsx`); all other greps 0 matches |
| Reduced motion | `web/e2e/qa-hardening.spec.ts` | **PASS** — `prefers-reduced-motion: reduce` yields computed transition/animation durations <= 0.001s for all rendered elements and root `scroll-behavior: auto`; normal mode retains >0.05s transitions |
| Heading/landmark sanity | `web/e2e/qa-hardening.spec.ts` | **PASS** for `/login`, `/executive`, `/traffic`, `/security`, `/system/health`, `/system/config-audit`, `/admin/metadata`: exactly 1 visible `h1`, no skipped heading levels, 1 `main`, header/nav landmarks, live regions, and `aria-sort` headers on sortable tables |
| Keyboard traversal | `web/e2e/qa-hardening.spec.ts` | **PASS** — keyboard-only login (Tab username → password → Sign in → Enter → `/executive?view=exec`), skip link first tab stop + `#main-content` focus traversal on all 6 shell routes, sidebar keyboard navigation Traffic → Executive overview |
| Touch targets | `web/e2e/qa-hardening.spec.ts` | **PASS** — 1440px and 360px audits across 6 key routes in loaded default state (at least 5 controls audited per route): 0 offenders (<43.5px); 44px minimum effective target on all visible interactive controls (**zero exceptions found in audited scope**) |
| `/design-system` showcase | `web/e2e/qa-hardening.spec.ts` | **PASS** — Light & Dark at 1440×1000: 0 serious/critical axe violations, 0 console errors/warnings; `document.fonts.load` returns loaded FontFaces for weights 400/500/600 and loaded faces include both families (`Inter Variable`, `JetBrains Mono Variable`) |
| Responsive + console | Existing `shell-responsive`, `overview`, `engineer-core`, `ops-and-admin` specs | **PASS** — routed pages at 360/390/768/1024/1440px (shell chrome 360/768/1024/1440 + filter sheets) with 0 page horizontal overflow and 0 console errors/warnings; axe scans at 1440×1000 Light/Dark across shell, login, Executive, engineer core, ops/admin, and `/design-system`: 0 serious/critical |
| English UI | Manual + automated sweep | All Phase 4–6 pages and shared components use English `en-US` copy; `format.ts` uses `en-US`; chart axes `en-US`; 0 `id-ID` matches; non-test source Indonesian-keyword audit 0 matches |

### Unused/dead code audit (Phase 7)

Removed:
- `web/src/pages/placeholders/PlaceholderPage.tsx` (+ empty `placeholders/` directory) — 0 importers.
- `web/src/components/primitives/DataTableShell.tsx` — 0 importers/tests after Phase 6 refactor.
- `useConfigAuditDetail` from `web/src/lib/api/moduleQueries.ts` — 0 callers/tests.

Deliberately retained (documented public-kit compatibility, test-covered):
- `web/src/components/primitives/CopyableMono.tsx` — backward-compatible wrapper over `MonoText` + `CopyButton`, covered by `primitives.test.tsx`; no production imports.
- `formatRange` in `web/src/lib/format.ts` — covered by `format.test.ts` as a public formatter helper.

---

## 2. Bundle & font audit (before → after)

### 2.1 Latin-only font subsetting

Fontsource 5.3.x packages expose per-subset WOFF2 files (not a latin-only CSS entry). `web/src/styles/fonts.css` now declares two latin `@font-face` rules using the packages' exported WOFF2 files, preserving variable weight axes (Inter 100–900, JetBrains Mono 100–800; weights 400/500/600 covered) and `font-display: swap`:

| Metric | Before (Phase 6) | After (Phase 7) | Delta |
| :--- | ---: | ---: | ---: |
| Emitted WOFF2 files | 12 files (all subsets) | 2 files (latin only) | −10 files |
| Total WOFF2 bytes | 303,056 B | 88,772 B | −214,284 B (−70.71%) |
| `inter-latin-wght-normal` | 48,368 B (included) | 48,368 B | unchanged |
| `jetbrains-mono-latin-wght-normal` | 40,404 B (included) | 40,404 B | unchanged |
| CSS bundle | 47.76 kB (gzip 11.77 kB) | 41.53 kB (gzip 8.72 kB) | −6.23 kB (gzip −3.05 kB) |

### 2.2 Production chunks (final build, `web/dist/assets`)

| Asset | Raw | Gzip | Notes |
| :--- | ---: | ---: | :--- |
| `index-BoWBOXt-.js` (entry) | 54.49 kB | 16.33 kB | Entry module; entry `index.html` preloads runtime, vendor-utils, react-vendor, radix-ui, query-vendor, router-vendor, format |
| `index-DYQRc3V-.css` | 41.53 kB | 8.72 kB | Tailwind v4 compiled CSS |
| `inter-latin-wght-normal` | 48.36 kB | — | 48,368 B |
| `jetbrains-mono-latin-wght-normal` | 40.40 kB | — | 40,404 B |
| `react-vendor` | 206.21 kB | 64.67 kB | React/react-dom/scheduler |
| `radix-ui` | 109.40 kB | 32.31 kB | Radix primitives |
| `router-vendor` | 96.85 kB | 31.71 kB | React Router |
| `vendor-utils` | 44.63 kB | 16.15 kB | Shared `tslib` + Radix support libs (isolated so Radix does not depend on ECharts) |
| `format` | 45.18 kB | 14.84 kB | Shared formatters + vendor-emitted utilities |
| `query-vendor` | 35.62 kB | 10.45 kB | TanStack Query |
| **`echarts` (lazy)** | **1,053.52 kB** | **346.61 kB** | Loaded only by chart route/component chunks; **not** modulepreloaded by `index.html` |
| **`countries-50m` (lazy)** | **756.51 kB** | **242.86 kB** | Offline world map dataset; loaded with Security map |
| `ExecutiveOverview` | 29.95 kB | 7.85 kB | Lazy route |
| `SecurityPage` | 20.87 kB | 7.98 kB | Lazy route |

Modularity proof:
- `rg -n "from [\"']echarts[\"']" web/src/` → **0 matches**. Production imports use only `echarts/core`, `echarts/charts`, `echarts/components`, `echarts/renderers`.
- `rg -i "DesignSystemPage|Design system" web/dist` → **0 matches** (dev showcase excluded from production).
- Entry `web/dist/index.html` modulepreload list no longer contains the ECharts chunk; Vite `codeSplitting` groups keep ECharts lazy while isolating shared `tslib`/Radix support utilities in `vendor-utils`.
- Vite still emits its >500 kB chunk warning for `echarts` and `countries-50m` (both lazy); no warning suppression was added.

---

## 3. Lighthouse / performance audit

**How it was run:** `npm --prefix web run build` then Lighthouse 13.9.0 via `npx --yes lighthouse` against the production `web/dist` assets served by a temporary local Node fixture server (no app code modified for auditing; `/api/v1/*` fixture responses; session injected only for `/executive` page loads; `/login` audited unauthenticated). Lighthouse default **mobile** emulation, flags `--only-categories=accessibility,performance --chrome-flags="--headless=new --no-sandbox"`, Playwright Chromium 1259 binary. Raw JSON reports were written under the session temp directory outside the repo.

Latest pre-commit raw summary:

| Page | Performance | Accessibility | FCP | LCP | CLS | TBT | Speed Index |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/login` | **100** | **100** | 0.9 s | 0.9 s | 0.001 | 10 ms | 0.9 s |
| `/executive?range=6h&view=exec` | **68** | **100** | 2.6 s | 11.3 s | 0 | 170 ms | 3.7 s |

Honest notes:
- Executive performance varied **68–72** across repeated runs due to Lighthouse simulated mobile throttling; accessibility stayed **100**.
- The dominant executive LCP issue is the eager import of `ChartContainer`/ECharts from `ExecutiveOverview` (the ECharts chunk is 1,053.52 kB / 346.61 kB gzip). ECharts is now genuinely lazy from the entry (`index.html` no longer preloads it; `/login` Speed Index improved from 1.6 s to 0.9 s and TBT from 30 ms to 10 ms), but chart routes still pay the ECharts download/parse cost.
- No scores were fabricated or hidden; the >500 kB chunk warning and mobile executive score remain visible as follow-ups below.

---

## 4. Known issues & non-frontend follow-ups

1. **`P0-1` — Site filter remains a UI-only URL param (backend no-op).** `useGlobalFilters()` still stores `site` and resets `devid`/`vd`, but `globalParams()` and Go `parseFilter` do not forward/implement a `site` API filter. The UI hint now accurately says it filters the device list by site; device-scoped analytics still require selecting a device. **Follow-up:** backend Go/SQL filter support (requires contract change approval) or product decision to remove the UI site semantics in a later API-approved phase. Frozen route/param contract was intentionally not changed.
2. **`P1-5` — OpenAPI structure and Security map device filters.** `docs/openapi.yaml` still has duplicate path keys/incomplete query param docs and `GET /api/v1/security/countries` + `/security/attack-map` accept but ignore `devid`/`vd` (`internal/api/handlers/security.go:120-122,171-173`). Frontend `/security` displays an honest scope caption when `devid`/`vd` is active; backend SQL/OpenAPI updates remain non-frontend follow-ups.
3. **Backend Indonesian `calculation_note` on base `ad0d60f`.** `internal/api/handlers/executive.go:283` returns an Indonesian `calculation_note` string. Frontend `displayCalculationNote` maps the known Indonesian prefix to English; backend should return English text in a follow-up. Backend validation/error messages may also be Indonesian and can appear inside the collapsed Technical details section; frontend headlines/guidance map known codes to English.
4. **Lazy chunk sizes / mobile chart performance.** `echarts` 1,053.52 kB (346.61 kB gzip) and `countries-50m` 756.51 kB (242.86 kB gzip) still exceed Vite's 500 kB warning threshold. ECharts is modular and lazy from entry, but `/executive` still loads it upfront for its trend/Sankey charts (Lighthouse mobile performance 68–72). Future optimization ideas (separate phase): dynamically import chart components below the fold, split world map dataset/chunk further, or lazy-load `ChartContainer` on first chart visibility.
5. **Retained helpers:** `CopyableMono` and `formatRange` remain in the public kit with unit test coverage (not dead code); `useConfigAuditDetail`, `PlaceholderPage`, and `DataTableShell` were removed.
6. **No `package.json` changes:** no new permanent dependencies were added in Phase 7; Lighthouse/Playwright use existing dev tooling and cached `npx` package.

---

## 5. Merge & production verification checklist

Do **not** merge `feat/ui-design-system` to `main` until the orchestrator completes final audit.

- [ ] Confirm clean working tree on `feat/ui-design-system` and Phase 7 commit present; review `git diff --stat 7f34e4f...HEAD`.
- [ ] Re-run all frontend gates on the exact commit to be merged:
  - `npm --prefix web run typecheck`
  - `npm --prefix web run lint` (`--max-warnings=0`)
  - `npm --prefix web run check:contrast` (316 pairs, 0 failures)
  - `npm --prefix web run check:tokens` (strict, 153 files, 0 violations)
  - `npm --prefix web test` (37 files / 183 tests, clean output)
  - `npm --prefix web run build`
  - `npm --prefix web run test:e2e` (63 tests)
- [ ] Confirm no protected-contract changes: `web/package.json` untouched; no diffs in Go, SQL, Docker, Nginx, `docs/openapi.yaml`, blueprint, routes, API DTOs, or URL parameters.
- [ ] Confirm production artifact checks: `rg -i "DesignSystemPage|Design system" web/dist` = 0; `web/dist/index.html` preload list excludes ECharts; exactly 2 latin WOFF2 files; `rg -n "from [\"']echarts[\"']" web/src/` = 0.
- [ ] Deploy with the existing hardened stack (Docker Compose/Nginx unchanged); verify `/api` reverse proxy, auth/RBAC redirect behavior, and all 15 frozen route paths in Light and Dark themes at 360/390/768/1024/1440px.
- [ ] Post-deploy smoke: check browser console clean on key routes, copy/inspect audit detail, alert/metadata/user CRUD toasts, and Security GeoIP missing banner behavior when `.mmdb` is absent.
- [ ] Track non-frontend follow-ups separately: `P0-1` site filter, `P1-5` Security `devid`/`vd` + OpenAPI cleanup, backend `calculation_note`/message localization, and optional chart lazy-loading improvement.

Handover prepared by Phase 7 QA pass. **Stop here — Phase 8/merge is not started.**
