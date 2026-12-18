# Frontend UI Design-System — Changelog (Phases 0–7)

Branch: `feat/ui-design-system` (base `main` at `ad0d60f`)
Status: **Phase 7 complete on the feature branch; merge to `main` held for final orchestrator audit.**

All phases preserved the frozen contract: no route path renames/new routes, no `useGlobalFilters()` URL-param changes, no API endpoint/DTO changes, no `web/package.json` dependency changes after Phase 1 foundation, and no Go/SQL/Docker/Nginx/OpenAPI/blueprint changes.

| Phase | Commit | Summary |
| :--- | :--- | :--- |
| 0 | `9050a5d` | `docs(ui): add phase 0 frontend design-system audit` — read-only audit, endpoint/route/URL-param inventories, P0/P1/P2 issue list, dependency proposals. |
| 1 | `9aa7c85` | `feat(ui): add phase 1 design system tokens, contrast gate, and docs` — Light/Dark semantic color tokens (`themes.css`), spacing/typography/radius/elevation/motion tokens (`tokens.css`), self-hosted Inter/JetBrains Mono variable fonts, WCAG contrast gate (316 pairs), token-hygiene gate, ECharts theme builder (`lib/charts/theme.ts`), design-system documentation. |
| 2 | `7b1eb6b` | `feat(ui): add phase 2 design system primitives, ui states, and dev showcase` — semantic shadcn/Radix primitives, 44px touch targets, shared primitives (`PageHeader`, `Section`, `KpiCard`, `StatusBadge`, `SeverityBadge`, `ChartCard`, `DataTable`, `ExpandableRow`, `ErrorState`, `EmptyState`, skeletons, dialogs, pagination), dev-only `/design-system` showcase, Vitest/axe/MSW baseline. |
| 3 | `f646f41` | `feat(ui): add phase 3 responsive app shell, navigation, and global filters` — responsive desktop/tablet/mobile shell (collapsible rail, bottom navigation, `More` sheet), global filter bar, skip link/keyboard navigation, shell E2E coverage across 360/390/768/1024/1440. |
| 4 | `079b37f` | `feat(ui): refactor phase 4 login and dual-persona overview` — English login flow, dual-persona Executive/Engineer overview, real last-updated timestamps, table alternatives, loading/empty/error states, axe Light/Dark coverage. |
| 5 | `3239ecf` | `feat(ui): refactor phase 5 engineer core pages and e2e flows` — Traffic, Endpoint Trace, Raw Search, Config Audit refactored onto the design system with forensic copy/table/detail flows and E2E coverage. |
| 6 | `7f34e4f` | `feat(ui): refactor phase 6 ops and admin pages with zero legacy token debt` — Security/WorldChoropleth, VPN, SD-WAN, System Health, Alerts, Metadata (Radix Tabs), Users, Audit Log refactored; error-safe ConfirmDialog and toast CRUD flows; zero legacy baseline / zero ESLint exceptions. |
| 7 | current commit | `chore(ui): complete phase 7 qa hardening, dead-code cleanup, and handover docs` — English copy sweep (`errors.ts`, `client.ts`, comments/tests), dead-code removal (`PlaceholderPage`, `DataTableShell`, `useConfigAuditDetail`), strict-by-default token gate, clean jsdom canvas stub, latin-only font subsetting (2 WOFF2 files), Vite `codeSplitting` fix to keep ECharts lazy, touch-target/skip-link/sort-header polish, `qa-hardening.spec.ts` (reduced motion, keyboard/landmarks, touch targets, `/design-system` Light/Dark axe), Lighthouse audit, updated `design-system.md`, `HANDOVER.md`, and this changelog. |

## Phase 7 highlights

- **English copy:** all remaining Indonesian user-facing strings and comments in `web/src/lib/api/errors.ts`, `web/src/lib/api/client.ts`, and non-test source comments were translated; the Indonesian-keyword audit across non-test source returns zero matches (some existing unit tests intentionally retain Indonesian fixture strings/titles for legacy negative assertions; they are not user-facing). `client.test.ts` assertions/names updated; `error.code` and API behavior unchanged.
- **Dead-code cleanup:** removed orphan `web/src/pages/placeholders/PlaceholderPage.tsx` (and directory), unused `web/src/components/primitives/DataTableShell.tsx`, and unused `useConfigAuditDetail` hook. `CopyableMono` and `formatRange` were deliberately retained because they are test-covered public-kit compatibility helpers (verified references).
- **Strict gates:** `web/scripts/check-tokens.mjs` now always enforces 0 violations (legacy baseline scaffolding removed; `--strict` remains an identical alias). `web/eslint.config.js` has zero legacy exceptions and no disabled a11y rules.
- **Clean tests:** `web/src/test/setup.ts` stubs `HTMLCanvasElement.prototype.getContext` to return `null` silently, preserving jsdom behavior while eliminating 47 repetitive warning lines per Vitest run.
- **Typography/bundle:** latin-only WOFF2 faces cut font payload from 12 files / 303,056 bytes to 2 files / 88,772 bytes while retaining weights 400/500/600. Vite 8 `codeSplitting` groups isolate shared `tslib`/Radix support code into `vendor-utils`, so the entry no longer preloads the 1,053.52 kB ECharts chunk; ECharts remains strictly modular (zero full `"echarts"` imports).
- **QA hardening E2E:** `web/e2e/qa-hardening.spec.ts` covers reduced-motion instant durations, heading hierarchy (`1 h1`, no skipped levels), landmarks/live regions/`aria-sort`, keyboard login and route traversal, 44px touch targets at 1440/360, and `/design-system` Light/Dark axe + font loading + console hygiene. Full E2E suite: **63 tests passed**.
- **Performance audit:** Lighthouse 13.9.0 against the production `dist` build (default mobile emulation, local authenticated fixture server): `/login` **100 performance / 100 accessibility**; `/executive` **68 performance / 100 accessibility** (68–72 across throttled runs; LCP dominated by the ECharts chunk loaded by the route). Raw metrics and non-frontend follow-ups are recorded in `docs/ui/HANDOVER.md`; no scores were fabricated.

## Contract preservation

- `web/package.json` dependencies/scripts: **unchanged** in Phase 7 (no new packages).
- Routes, RBAC guards, `useGlobalFilters()` 7 URL params, API paths/DTOs, Go code, SQL, Docker, Nginx, `docs/openapi.yaml`, and blueprint: **untouched** in Phase 7.
- Dev-only `/design-system` route remains excluded from production builds (`rg -i "DesignSystemPage|Design system" web/dist` → 0 matches).
- Merge to `main` intentionally held for orchestrator sign-off.
