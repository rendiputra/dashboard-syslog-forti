# Phase 0 — Frontend UI Design-System Audit

- Date: 2026-12-16
- Branch: `feat/ui-design-system`
- Base branch: `main` at `ad0d60f`
- Scope: read-only audit of `web/`, its API contract, and auth/runtime behavior; only this document is added.

## Assumptions (stated before writing this audit)

1. **Dependency versions:** "Declared" versions come from `web/package.json`; "installed" versions come from `npm --prefix web ls --depth=0 --json` and `web/package-lock.json`.
2. **Phase labels used for mapping:** Phase 1 = tokens/foundation/typography; Phase 2 = shared primitives, feedback and data-state components; Phase 3 = app shell, navigation, global filter bar and responsive layout; Phase 4 = executive/auth entry routes; Phase 5 = engineer analytics routes; Phase 6 = admin/governance routes; Phase 7 = QA, accessibility, performance and polish. Each route below is mapped to Phase 4, 5, or 6 as required by the Phase 0 brief.
3. **Frozen decisions are applied as given:** JWT/RBAC auth, all 15 existing route paths, and all 7 `useGlobalFilters()` URL params/cascading-reset behavior stay unchanged. This audit does not propose renaming routes or removing URL params.
4. **Language baseline is reported, not changed:** the current app is `<html lang="id">` with predominantly Indonesian copy plus mixed English terms. If the target UI language is English, that is a later copy migration and is flagged below; Phase 0 changes no copy.
5. **Read-only scope:** no application source, `package.json`, Go, SQL, Docker, Nginx, or `AGENTS.md` changes were made. Dependencies listed in §6 are proposals only and were not installed.

---

## 1. Executive Summary & Frozen Decisions

### 1.1 Resolved decisions (frozen, no longer open blockers)

| Decision | Frozen behavior | Evidence |
| :--- | :--- | :--- |
| Authentication | Keep JWT + RBAC with roles `executive`, `network_engineer`, `admin`; keep `/login`, `ProtectedRoute`, 401 handling. | Go API: public routes are only `GET /api/v1/healthz`, `GET /api/v1/readyz`, `POST /api/v1/auth/login` (`internal/api/handlers/server.go:114-118`); all business routes are inside `RequireAuth` + `RequireRole` (`server.go:120-236`, `internal/api/auth/middleware.go:53-92`). OpenAPI declares `bearerAuth` (`docs/openapi.yaml:12-16,40-41`). Frontend: `AuthProvider` restores `/auth/me` and logs in via `/auth/login` (`web/src/providers/AuthProvider.tsx:76-111`), `ApiClient` adds `Authorization: Bearer` and handles 401 (`web/src/lib/api/client.ts:58-94`), router redirects/unauthorized handler (`web/src/router.tsx:64-89`), and `ProtectedRoute` enforces login/403 (`web/src/components/layout/ProtectedRoute.tsx:19-53`). |
| Routes | Keep exactly these 15 paths: `/`, `/login`, `/executive`, `/traffic`, `/traffic/endpoint-trace`, `/traffic/raw-search`, `/security`, `/vpn`, `/sdwan`, `/system/health`, `/system/config-audit`, `/alerts`, `/admin/metadata`, `/admin/users`, `/admin/audit-log`. | Registered in `web/src/router.tsx:92-111`. No `/logs`, `/mac-lookup`, `/audit`, or `/health` route exists or should be added in this refactor. |
| Global filters | Keep all 7 URL params (`range`, `from`, `to`, `site`, `devid`, `vd`, `refresh`) and cascading reset behavior unchanged. | `web/src/hooks/useGlobalFilters.ts:4-178`; tests in `web/src/hooks/useGlobalFilters.test.tsx:13-75`. |
| Conflict resolution | The Blueprint's "tanpa autentikasi" wording (`blueprint_arsitektur_dashboard_syslog_fortigate_go_clickhouse.md:3,11,14,977`) is overridden by the running Go API + frozen decision: JWT/RBAC remains active. | Same evidence as Authentication row above. This is resolved, not a Phase 1 blocker. |

### 1.2 Language baseline

- `web/index.html:2` currently has `<html lang="id">`.
- Copy is predominantly Indonesian across pages/shell (`web/src/components/layout/AppShell.tsx:63-76`, `web/src/pages/Login.tsx:55-61,107-109`, etc.) with mixed English technical labels (examples: `Top Talkers & Deteksi Scan` at `web/src/pages/traffic/TrafficPage.tsx:138`, `Top Services & Applications` at `TrafficPage.tsx:240`, `Zero-Hit Policies Only` at `TrafficPage.tsx:303`, `Before (lama)` / `After (baru)` at `web/src/pages/system/ConfigAuditPage.tsx:193-194`, English metadata tab labels at `web/src/pages/admin/MetadataPage.tsx:41-46`).
- Formatting uses `id-ID` (`web/src/lib/format.ts:5-17`) and chart axes use `toLocaleTimeString("id-ID", ...)` (e.g. `web/src/pages/executive/ExecutiveOverview.tsx:26`).
- If the target design language is English, a route-wide copy/format pass is needed in Phases 4–6; it is flagged as P1-4.

### 1.3 Baseline health

| Check | Result |
| :--- | :--- |
| `npm --prefix web run typecheck` | Passed (exit 0; no diagnostics) |
| `npm --prefix web test` | Passed: 9 test files, 25 tests |
| `npm --prefix web run build` | Passed (exit 0), but Vite warns two chunks exceed 500 kB (`echarts` 1,054.75 kB / 347.02 kB gzip; `countries-50m` 756.51 kB / 242.86 kB gzip) |
| Go API operations | 49 operations (33 GET, 5 POST, 5 PUT, 6 DELETE) in `web/src`-relevant router `internal/api/handlers/server.go:114-236`; OpenAPI lists the same 49 operations |
| Frontend runtime coverage | 45 of 49 operations invoked by `web/src`; 4 not called (`healthz`, `readyz`, `security/timeline`, `system/config-audit/detail`) |
| Tests | Unit/component-only Vitest + Testing Library (9 files, 25 tests); no ESLint, axe, MSW, or Playwright configured |

---

## 2. Frozen API Endpoint Contract

### 2.1 Shared contract rules

- Base URL: `/api/v1` (`web/src/lib/api/client.ts:42`); Vite dev proxy sends `/api` to `http://127.0.0.1:8080` (`web/vite.config.ts:34-41`); Nginx proxies `/api/` with 35s read timeout against the API's 30s ClickHouse guardrail (`web/nginx.conf:19-31`).
- Success envelope: `{ data, meta? }`; error envelope: `{ error: { code, message } }` (`web/src/lib/api/types.ts:8-19`, parsed in `web/src/lib/api/client.ts:82-113`).
- `ApiClient` omits query params whose value is `undefined`, `null`, or `""` (`web/src/lib/api/client.ts:48-55`).
- All analytics GET handlers using `filterFromRequest` require RFC3339 `from` and `to` (400 otherwise) (`internal/api/handlers/util.go:45-64`). The shared backend filter parser also tolerates additional keys (`srcip`, `mac`, `user`, `dhost`, `srcname`, `action`, `subtype`, `severity`, `attack_name`, `cve`, `group_by`, `hide_system`, `limit`, `offset`, `ui_channel`, `cfgpath`, `admin_ip`) (`util.go:57-95`); the **Query params** column below is the frozen contract actually sent by `web/src` plus endpoint-specific documented params.
- Auth legend: **Public** = no bearer token; **Auth** = any authenticated role; **ALL** = `admin`, `network_engineer`, `executive`; **ENG** = `admin`, `network_engineer`; **ADM** = `admin` only. Role enforcement is in `internal/api/handlers/server.go:117-236`.
- DTO files: `types.ts` = `web/src/lib/api/types.ts`; `moduleTypes.ts` = `web/src/lib/api/moduleTypes.ts`. Callers are in `web/src/lib/api/moduleQueries.ts` unless noted; direct page calls are noted.

### 2.2 Endpoint table (49 operations)

| # | Method & path | Query params (frozen frontend usage) | Auth / roles | Frontend caller | Request/response DTO file |
| ---: | :--- | :--- | :--- | :--- | :--- |
| 1 | `GET /api/v1/healthz` | — | Public | Not called by web | — |
| 2 | `GET /api/v1/readyz` | — | Public | Not called by web | — |
| 3 | `POST /api/v1/auth/login` | Body: `{username,password}` | Public | `AuthProvider.login` (`providers/AuthProvider.tsx:102-111`) | `LoginResponse` `types.ts:29-33`; request inline in caller / Go `loginRequest` `auth.go:10-13` |
| 4 | `GET /api/v1/auth/me` | — | Auth | `AuthProvider` restore + post-login (`AuthProvider.tsx:85,106`) | `MeResponse` `types.ts:35-39` |
| 5 | `GET /api/v1/executive/overview` | `from,to`; optional `devid,vd` | ALL | `useExecutiveOverview` (`moduleQueries.ts:65-72`) | `ExecutiveOverview` `types.ts:104-118` |
| 6 | `GET /api/v1/traffic/bandwidth` | `from,to`; optional `devid,vd,group_by` (`vwlname\|interface`) | ALL | `useBandwidth` (`moduleQueries.ts:75-82`) | `BandwidthRow[]` `moduleTypes.ts:11-20` |
| 7 | `GET /api/v1/traffic/talkers` | `from,to`; optional `devid,vd,limit` | ALL | `useTalkers` (`moduleQueries.ts:84-91`) | `TalkerRow[]` `moduleTypes.ts:22-38` |
| 8 | `GET /api/v1/traffic/destinations` | `from,to`; optional `devid,vd,limit` | ALL | `useDestinations` (`moduleQueries.ts:93-100`) | `DestinationRow[]` `moduleTypes.ts:49-66` |
| 9 | `GET /api/v1/traffic/services` | `from,to`; optional `devid,vd,limit` | ALL | `useServices` (`moduleQueries.ts:102-109`) | `ServiceRow[]` `moduleTypes.ts:68-81` |
| 10 | `GET /api/v1/traffic/sankey` | `from,to`; optional `devid,vd,limit` | ALL | `useSankey` (`moduleQueries.ts:111-118`) | `SankeyData` / `SankeyLink` `moduleTypes.ts:83-93` |
| 11 | `GET /api/v1/traffic/policies` | `from,to`; optional `devid,vd,limit` | ALL | `usePolicies` (`moduleQueries.ts:120-127`) | `PolicyRow[]` `moduleTypes.ts:95-106` |
| 12 | `GET /api/v1/traffic/endpoint-trace` | `from,to`; optional `devid,vd,ip,mac,user,srcname,limit` (backend also accepts `srcip` alias for `ip`) | ENG | `useEndpointTrace` (`moduleQueries.ts:129-151`) | `EndpointTraceRow[]` `moduleTypes.ts:108-126` |
| 13 | `GET /api/v1/traffic/raw-search` | `from,to`; optional `devid,vd,srcip,dhost,user,limit,offset` | ENG | `useRawSearch` (`moduleQueries.ts:153-175`) | `RawLogRow[]` `moduleTypes.ts:128-164` |
| 14 | `GET /api/v1/security/summary` | `from,to`; optional `devid,vd` | ALL | `useUtmSummary` (`moduleQueries.ts:178-180`) | `UtmSummaryRow[]` `moduleTypes.ts:168-172` |
| 15 | `GET /api/v1/security/timeline` | `from,to`; optional `devid,vd` | ALL | Not called by web (backend aliases summary, `security.go:55-59`) | `UtmSummaryRow[]` `moduleTypes.ts:168-172` |
| 16 | `GET /api/v1/security/top-dhost` | `from,to`; optional `devid,vd,limit` | ALL | `useUtmTopDhost` (`moduleQueries.ts:182-189`) | `UtmTopDhostRow[]` `moduleTypes.ts:174-179` |
| 17 | `GET /api/v1/security/countries` | `from,to`; optional `devid,vd` | ALL | `useUtmCountries` (`moduleQueries.ts:191-193`) | `UtmCountryRow[]` `moduleTypes.ts:181-187` |
| 18 | `GET /api/v1/security/attack-map` | `from,to`; optional `devid,vd,limit` | ALL | `useAttackMap` (`moduleQueries.ts:195-202`) | `AttackMapRow[]` `moduleTypes.ts:189-193` |
| 19 | `GET /api/v1/security/events` | `from,to`; optional `devid,vd,subtype,severity,limit,offset` | ENG | `useUtmEvents` (`moduleQueries.ts:204-224`) | `UtmEventRow[]` `moduleTypes.ts:195-218` |
| 20 | `GET /api/v1/vpn/summary` | `from,to`; optional `devid,vd` | ALL | `useVpnSummary` (`moduleQueries.ts:227-229`) | `VpnSummaryRow[]` `moduleTypes.ts:222-226` |
| 21 | `GET /api/v1/vpn/brute-force` | `from,to`; optional `devid,vd,limit` | ALL | `useVpnBruteForce` (`moduleQueries.ts:231-238`) | `VpnBruteForceRow[]` `moduleTypes.ts:228-235` |
| 22 | `GET /api/v1/vpn/events` | `from,to`; optional `devid,vd,subtype,action,user,limit,offset` | ENG | `useVpnEvents` (`moduleQueries.ts:240-262`) | `VpnEventRow[]` `moduleTypes.ts:237-255` |
| 23 | `GET /api/v1/sdwan/series` | `from,to`; optional `devid,vd,limit` | ALL | `useSdwanSeries` (`moduleQueries.ts:265-272`) | `SdwanPoint[]` `moduleTypes.ts:259-270` |
| 24 | `GET /api/v1/system/health` | `from,to`; optional `devid,vd,limit` | ALL | `useHealth` (`moduleQueries.ts:275-282`) | `HealthPoint[]` `moduleTypes.ts:274-285` |
| 25 | `GET /api/v1/system/clock-skew` | `from,to` required; optional `devid` (backend rejects range > 1 hour, `vpn_sdwan_system.go:268-277`) | ENG | `useClockSkew` (`moduleQueries.ts:284-293`) | `ClockSkewRow[]` `moduleTypes.ts:287-293` |
| 26 | `GET /api/v1/system/config-audit` | `from,to`; optional `devid,vd,hide_system,user,ui_channel,admin_ip,cfgpath,limit,offset` | ALL | `useConfigAuditList` (`moduleQueries.ts:305-322`) | `ConfigAuditRow[]` `moduleTypes.ts:301-321` |
| 27 | `GET /api/v1/system/config-audit/detail` | `devid,cfgobj,from` required | ENG | Hook exists but unused: `useConfigAuditDetail` (`moduleQueries.ts:324-332`) | `ConfigAuditRow[]` `moduleTypes.ts:301-321` |
| 28 | `GET /api/v1/metadata/sites` | — | ALL | `useSites` (`moduleQueries.ts:335-341`) + direct query in `GlobalFilterBar.tsx:61-65` | `Site[]` `types.ts:41-49` |
| 29 | `GET /api/v1/metadata/ha-groups` | optional `site_id` in backend; frontend sends none | ALL | `useHaGroups` (`moduleQueries.ts:343-349`) | `HAGroup[]` `types.ts:51-57` |
| 30 | `GET /api/v1/metadata/devices` | — | ALL | `useMergedDevices` (`moduleQueries.ts:351-357`) + direct query in `GlobalFilterBar.tsx:66-70` | `MergedDeviceRow[]` `moduleTypes.ts:347-356`; duplicate caller types `DeviceMetadata[]` `types.ts:59-68` |
| 31 | `GET /api/v1/metadata/interfaces` | optional `wan_only` (`"true"`); current page calls `useInterfaces(false)` without it | ALL | `useInterfaces` (`moduleQueries.ts:359-366`) | `InterfaceCapacity[]` `types.ts:70-80` |
| 32 | `GET /api/v1/alerts/rules` | — | ALL (read) | `useAlertRules` (`moduleQueries.ts:368-374`) | `AlertRule[]` `types.ts:120-130` |
| 33 | `POST /api/v1/metadata/sites` | Body site fields | ADM | `MetadataPage.tsx:98` | Request `Partial<Site>` `types.ts:41-49`; response `Site` |
| 34 | `PUT /api/v1/metadata/sites/{id}` | Path `id`; body site fields | ADM | `MetadataPage.tsx:99` | Request `Partial<Site>` `types.ts:41-49`; response `Site` |
| 35 | `DELETE /api/v1/metadata/sites/{id}` | Path `id` | ADM | `MetadataPage.tsx:100` | — |
| 36 | `POST /api/v1/metadata/ha-groups` | Body `{site_id,name}` | ADM | `MetadataPage.tsx:178` | Request inline; response `HAGroup` `types.ts:51-57` |
| 37 | `DELETE /api/v1/metadata/ha-groups/{id}` | Path `id` | ADM | `MetadataPage.tsx:179` | — |
| 38 | `PUT /api/v1/metadata/devices` | Body device metadata | ADM | `MetadataPage.tsx:240` | `DeviceMetadata` `types.ts:59-68` |
| 39 | `DELETE /api/v1/metadata/devices` | Query `devid,vd` | ADM | `MetadataPage.tsx:241` | — |
| 40 | `PUT /api/v1/metadata/interfaces` | Body interface capacity | ADM | `MetadataPage.tsx:314` | `InterfaceCapacity` `types.ts:70-80` |
| 41 | `DELETE /api/v1/metadata/interfaces` | Query `devid,vd,interface_name` | ADM | `MetadataPage.tsx:315` | — |
| 42 | `POST /api/v1/alerts/rules` | Body `AlertRuleInput` | ENG | `AlertsPage.tsx:42-45` | `AlertRuleInput` `moduleTypes.ts:359-365`; response `AlertRule[]` element `types.ts:120-130` |
| 43 | `PUT /api/v1/alerts/rules/{id}` | Path `id`; body `AlertRuleInput` | ENG | `AlertsPage.tsx:46-49` | `AlertRuleInput` `moduleTypes.ts:359-365`; response `AlertRule` |
| 44 | `DELETE /api/v1/alerts/rules/{id}` | Path `id` | ENG | `AlertsPage.tsx:50-53` | — |
| 45 | `GET /api/v1/admin/users` | — | ADM | `useUsers` (`moduleQueries.ts:376-383`) | `AppUser[]` `moduleTypes.ts:325-333` |
| 46 | `POST /api/v1/admin/users` | Body `{username,password,role,display_name,is_active}` | ADM | `UsersPage.tsx:36-40` | Request inline; response `AppUser` `moduleTypes.ts:325-333` |
| 47 | `PUT /api/v1/admin/users/{id}` | Path `id`; body `{username,role,display_name,is_active,password?}` | ADM | `UsersPage.tsx:41-45` | Request inline; response `AppUser` `moduleTypes.ts:325-333` |
| 48 | `DELETE /api/v1/admin/users/{id}` | Path `id` | ADM | `UsersPage.tsx:46-49` | — |
| 49 | `GET /api/v1/admin/audit-log` | optional `limit` (default 100 in hook/backend; capped 500 in UI) | ADM | `useAuditLog` (`moduleQueries.ts:385-392`), `AuditLogPage.tsx:11-26` | `AuditLogRow[]` `moduleTypes.ts:335-344` |

### 2.3 Contract discrepancies found

1. **`site` is a UI-only URL param; it is never sent to the API.** `useGlobalFilters()` stores/resets `site` (`web/src/hooks/useGlobalFilters.ts:118-129,167`), but `globalParams()` forwards only `from`, `to`, `devid`, `vd` (`web/src/lib/api/moduleQueries.ts:34-42`), and Go `parseFilter` has no `site` query handling (`internal/api/handlers/util.go:57-95`). Changing the Site filter currently changes the URL and resets Device/VDOM but does not change returned data. See P0-1.
2. **OpenAPI vs router: operations match, documentation shape does not.** `server.go` and `docs/openapi.yaml` both contain 49 operations with no operation-set differences. However, OpenAPI has **9 duplicate path keys** split by method (e.g. `/api/v1/metadata/sites` appears twice, `/api/v1/metadata/devices` three times), only `/api/v1/system/config-audit` declares its query parameters, the reusable `components.parameters` are never referenced, and `healthz`/`readyz` inherit global `security: bearerAuth` despite their "tanpa auth" summaries (`docs/openapi.yaml:40-64,353-407`). The repo test only searches path strings (`internal/api/handlers/openapi_test.go:30-63`) and does not validate method pairing, duplicate keys, or query parameters.
3. **Some handlers accept `devid`/`vd` but issue time-only SQL.** `GET /api/v1/security/countries` queries only `WHERE ts >= ? AND ts < ?` (`internal/api/handlers/security.go:120-122`), and `GET /api/v1/security/attack-map` does the same (`security.go:171-173`). The frontend sends `devid`/`vd` globally (`moduleQueries.ts:34-42`), so those two Security panels are not filtered by device/VDOM even though the request includes the params.
4. **Unused endpoints/hooks:** `GET /api/v1/security/timeline`, `GET /api/v1/system/config-audit/detail` (hook defined at `moduleQueries.ts:324-332` but not called by any page), and probes `healthz`/`readyz` are not invoked by `web/src`. All frontend-called endpoints exist in the Go router and OpenAPI.
5. **Duplicate metadata query definitions:** `GlobalFilterBar` fetches `/metadata/devices` with `["metadata-devices"]` and type `DeviceMetadata[]` (`GlobalFilterBar.tsx:61-76`), while `useMergedDevices()` uses the same key and path with `MergedDeviceRow[]` (`moduleQueries.ts:351-357`). The backend returns merged device rows (`internal/api/handlers/metadata.go:129-163`). Types and cache ownership should be unified in a later phase.
6. **Role/UI nuance:** `GET /api/v1/alerts/rules` permits ALL roles on the backend (`server.go:186-195`), but `/alerts` is guarded `ENG` in the router (`router.tsx:34-36,107`), and the page hides write actions for non-writers (`AlertsPage.tsx:36-37,135-140`). This is consistent with the frozen route decision; noted for Phase 5/6.

---

## 3. Frozen `useGlobalFilters()` Contract

Source: `web/src/hooks/useGlobalFilters.ts:1-179`; tests: `web/src/hooks/useGlobalFilters.test.tsx:13-75`.

| URL param | Values / default | Read behavior | Writer behavior |
| :--- | :--- | :--- | :--- |
| `range` | Preset `15m \| 1h \| 6h \| 24h \| 7d \| 30d`; absent unless chosen | Valid preset is used only when both `from` and `to` are absent (`isPreset = rangePreset !== null && !fromParam && !toParam`, line 60). Invalid/unknown value is ignored and falls back to non-preset 24h fallback (lines 55-72). | `setPreset(p)` sets `range`, deletes `from` and `to` (lines 96-105). |
| `from` | ISO UTC string; custom fallback is `now - 24h` when not preset | Used verbatim when present; if preset active, computed as `now - preset duration` on each render/query (`useMemo` lines 62-76). | `setCustomRange(from,to)` sets both and deletes `range` (lines 107-116). |
| `to` | ISO UTC string; custom fallback is `now` | Used verbatim when present; if preset active, computed as `now` on each render/query. | Same as `from`. |
| `site` | String; default `""` | Returned as `site` (line 167); **not forwarded to API** by `globalParams()` (`moduleQueries.ts:34-42`). | `setSite(v)` sets/deletes `site` and always deletes `devid` + `vd` (cascading reset, lines 119-129). |
| `devid` | String; default `""` | Forwarded by `globalParams()` when non-empty; included in module query keys. | `setDevid(v)` sets/deletes `devid` and always deletes `vd` (lines 131-140). |
| `vd` | String; default `""` | Forwarded by `globalParams()` when non-empty; included in module query keys. | `setVd(v)` sets/deletes `vd` (lines 142-150). |
| `refresh` | `30 \| 60 \| 300` seconds; anything else/invalid → `0`; default `0` (Off) | `effectiveRefreshSeconds = isPreset ? refreshSeconds : 0` (line 171), so custom range always pauses auto-refresh. | `setRefresh(seconds)` sets the value if `> 0`, otherwise deletes the param (lines 152-160). |

Other frozen behavior:

- Presets: `15m`, `1h`, `6h`, `24h` ("24 jam"), `7d`, `30d` (`useGlobalFilters.ts:4-13`); computed window is sliding on every render (`useGlobalFilters.ts:62-76`).
- URL updates use `setSearchParams(..., { replace: true })` and preserve unrelated params (`useGlobalFilters.ts:82-94`).
- Cascading reset: `site` → clears `devid` + `vd`; `devid` → clears `vd` (`useGlobalFilters.ts:118-150`; covered by tests `useGlobalFilters.test.tsx:42-57`).
- **Default URL edge case:** with no query params, `rangePreset` is null and `isPreset` is false while `from/to` fall back to the last 24h (`useGlobalFilters.ts:56-72`). The bar therefore renders as `"custom"` and reports auto-refresh paused (`GlobalFilterBar.tsx:105,114,215-218`) even before the user chose a custom range. Preserve behavior if frozen; verify copy in Phase 3.
- **Query keys include `site`?** No: module query keys use `from,to,devid,vd` (and extras), not `site` (e.g. `moduleQueries.ts:66-70,75-81,178-179`), consistent with `site` not being sent.
- Per-endpoint extras added by hooks are listed in §2.2 (e.g. `group_by`, `limit`, `offset`, `subtype`, `severity`, `srcip`, `dhost`, `ip`, `mac`, `srcname`, `hide_system`, `ui_channel`, `admin_ip`, `cfgpath`, `wan_only`).

---

## 4. Current Routes Inventory (15 frozen routes, mapped to Phases 4–6)

All routes are in `web/src/router.tsx:92-111`. Role arrays: `ALL = [admin, network_engineer, executive]`, `ENG = [admin, network_engineer]`, `ADM = [admin]` (`router.tsx:34-36`). All module routes use `lazyElement(allow, shell(ProtectedRoute + AppShell + Suspense))` (`router.tsx:54-62`); page components are lazy-loaded (`router.tsx:11-32`). `ProtectedRoute` waits for auth restore, redirects unauthenticated users to `/login?redirect=<path+query>`, and renders an explicit 403 view for disallowed roles (`ProtectedRoute.tsx:19-53`).

| # | Path | Component file | Guard | Lazy | Phase | Notes |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `/` | `HomeRedirect` (`router.tsx:64-69`) | Redirects to `/login` if unauthenticated; otherwise `/executive` for executive role, `/traffic` otherwise | No | 4 | Root does not render a page; frozen behavior. |
| 2 | `/login` | `web/src/pages/Login.tsx` | Public | No | 4 | Username/password form; safe redirect; sessionStorage token; 401 focus handling. |
| 3 | `/executive` | `web/src/pages/executive/ExecutiveOverview.tsx` | ALL | Yes | 4 | KPI cards, WAN table, trend chart, methodology badge. |
| 4 | `/traffic` | `web/src/pages/traffic/TrafficPage.tsx` | ALL | Yes | 5 | Bandwidth, talkers/scan, destinations, services, Sankey, policy hygiene. |
| 5 | `/traffic/endpoint-trace` | `web/src/pages/traffic/EndpointTracePage.tsx` | ENG | Yes | 5 | IP/MAC/User forensic search; accepts `?ip=` prefill from TrafficPage (`TrafficPage.tsx:170-176`). |
| 6 | `/traffic/raw-search` | `web/src/pages/traffic/RawSearchPage.tsx` | ENG | Yes | 5 | Raw log search, expandable raw-vs-effective detail, pagination. |
| 7 | `/security` | `web/src/pages/security/SecurityPage.tsx` | ALL | Yes | 5 | UTM KPIs, world map/attack map, top blocked domains, engineer-only event table. |
| 8 | `/vpn` | `web/src/pages/vpn/VpnPage.tsx` | ALL | Yes | 5 | SSL-VPN/IPsec summary, brute-force, engineer-only events. |
| 9 | `/sdwan` | `web/src/pages/sdwan/SdwanPage.tsx` | ALL | Yes | 5 | Latency/jitter/loss chart, latest status table, failover timeline. |
| 10 | `/system/health` | `web/src/pages/system/SystemHealthPage.tsx` | ALL | Yes | 5 | CPU/RAM/disk/sessions/CPS chart + latest table + NTP clock-skew panel. |
| 11 | `/system/config-audit` | `web/src/pages/system/ConfigAuditPage.tsx` | ALL | Yes | 5 | Config changes list, before/after diff expansion, raw fallback, pagination. |
| 12 | `/alerts` | `web/src/pages/alerts/AlertsPage.tsx` | ENG | Yes | 5 | Alert rule CRUD via dialogs; write for engineer/admin. |
| 13 | `/admin/metadata` | `web/src/pages/admin/MetadataPage.tsx` | ADM | Yes | 6 | Sites, HA groups, devices, interfaces/WAN tabs with CRUD. |
| 14 | `/admin/users` | `web/src/pages/admin/UsersPage.tsx` | ADM | Yes | 6 | User CRUD, role and active status, password reset. |
| 15 | `/admin/audit-log` | `web/src/pages/admin/AuditLogPage.tsx` | ADM | Yes | 6 | Mutation audit log, detail JSON, load-more up to 500. |

Additional existing behavior: `AppShell` navigation lists 13 module links (not `/`, `/login`; `/traffic/endpoint-trace` and `/traffic/raw-search` are separate links) filtered by role (`AppShell.tsx:63-77,88-90`). `web/src/pages/placeholders/PlaceholderPage.tsx` exists but is not imported by the router (orphan; see P2-9). No `/logs`, `/mac-lookup`, `/audit`, or `/health` route is registered; these names are intentionally not added.

---

## 5. Current Inventory

### 5.1 Dependencies & tooling

Declared source: `web/package.json:6-52`; installed resolution: `npm --prefix web ls --depth=0 --json` + `web/package-lock.json`.

| Package | Declared | Installed | Notes |
| :--- | :--- | :--- | :--- |
| `react` / `react-dom` | `19.3.1` | `19.3.1` | React 19 + StrictMode (`web/src/main.tsx:1-12`). |
| `react-router` | `8.5.4` | `8.5.4` | Uses `createBrowserRouter`, lazy routes, `useSearchParams` (not `react-router-dom`). |
| `@tanstack/react-query` | `5.108.7` | `5.108.7` | Global defaults: staleTime 15s, no window-focus refetch, retry once for non-4xx (`web/src/App.tsx:7-19`). |
| `echarts` | `6.1.0` | `6.1.0` | Modular `echarts/core` imports; lazy Sankey/geo registration. |
| `lucide-react` | `1.91.0` | `1.91.0` | Icons throughout. |
| `tailwindcss` / `@tailwindcss/vite` | `4.3.5` | `4.3.5` | Tailwind v4 CSS-first config; no `tailwind.config.*`. |
| `typescript` | `^6.0.3` | `6.0.3` | `strict`, `noUncheckedIndexedAccess`, `noUnusedLocals/Parameters` (`web/tsconfig.json:14-20`). |
| `vite` | `8.4.2` | `8.4.2` | Manual vendor chunks for ECharts/Radix/router/query/React (`web/vite.config.ts:14-33`). |
| `@vitejs/plugin-react` | `6.3.1` | `6.3.1` | React plugin. |
| `vitest` | `5.1.2` | `5.1.2` | jsdom environment + globals + setup file (`vite.config.ts:43-48`). |
| `jsdom` | `^30.0.0` | `30.1.3` | Test DOM. |
| `@testing-library/react` | `16.3.3` | `16.3.3` | Component tests. |
| `@testing-library/jest-dom` | `^6.9.1` | `6.9.1` | DOM matchers. |
| `@testing-library/user-event` | `^14.6.15` | `14.6.15` | User-event helpers. |
| `@radix-ui/react-checkbox` | `^1.4.4` | `1.4.4` | Shadcn checkbox primitive. |
| `@radix-ui/react-dialog` | `^1.3.4` | `1.3.4` | Dialog/ConfirmDialog/MegaDialog. |
| `@radix-ui/react-dropdown-menu` | `^2.1.20` | `2.2.4` | User menu. |
| `@radix-ui/react-label` | `^2.1.8` | `2.1.20` | Label primitive. |
| `@radix-ui/react-select` | `^2.3.1` | `2.4.4` | Global filter select. |
| `@radix-ui/react-separator` | `^1.1.11` | `1.2.3` | AppShell separators. |
| `@radix-ui/react-slot` | `^1.3.0` | `1.5.3` | `Button asChild`. |
| `@radix-ui/react-tooltip` | `^1.2.12` | `1.4.4` | Methodology tooltip. |
| `class-variance-authority` | `^0.7.1` | `0.7.1` | Button/badge variants. |
| `clsx` / `tailwind-merge` | `^2.1.1` / `^3.5.0` | `2.1.1` / `3.7.3` | `cn()` utility (`web/src/lib/utils.ts:1-6`). |
| `topojson-client` / `world-atlas` | `^3.1.0` / `^2.0.2` | `3.1.0` / `2.0.2` | Offline world map (`countries-50m.json`). |
| `@types/*` | ranges in `package.json` | `@types/react 19.3.3`, `@types/react-dom 19.3.0`, `@types/node 22.20.8`, `@types/topojson-client 3.1.5` | Type packages only. |

**Missing QA/tooling (confirmed):**

- No `lint` script in `web/package.json:9-16`; no `eslint` dependency or ESLint config file. Only two `eslint-disable-next-line` comments exist (`useGlobalFilters.ts:75`, `ChartContainer.tsx:53`) with no linter enforcing them.
- No `@axe-core/*`, `vitest-axe`, `jest-axe` (no axe integration).
- No top-level `msw` dependency/configuration (only an optional peer mention inside `web/package-lock.json`).
- No `@playwright/test` dependency or `playwright.config.*`.
- No self-hosted font package or `@font-face` rules; typography uses system fonts.

Scripts: `dev`, `build` (`tsc -b && vite build`), `preview`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `test:watch` (`web/package.json:9-16`). Node engine `>=22.12.0`.

### 5.2 Components inventory

- **`web/src/components/ui/` — 11 shadcn primitives:**
  `badge.tsx`, `button.tsx`, `card.tsx`, `checkbox.tsx`, `dropdown-menu.tsx`, `input.tsx`, `label.tsx`, `select.tsx`, `separator.tsx`, `skeleton.tsx`, `tooltip.tsx`.
  `web/components.json` config: style `new-york`, `rsc: false`, Tailwind CSS `src/index.css`, baseColor `slate`, CSS variables on, icon library `lucide`.
  Missing primitives for dense enterprise UI: no `table`, `tabs`, `toast/sonner`, `sheet/drawer` (mobile nav), `popover`, or `command`; tables/tabs are hand-rolled across pages (e.g. `MetadataPage.tsx:57-71` uses `Button role="tab"` without `aria-controls`; tables repeat raw `<table className="w-full text-sm">`).
- **`web/src/components/primitives/` — 6 shared primitives:**
  `ChartCard.tsx` (standard skeleton/error/empty card, `ChartCard.tsx:26-79`), `ChartContainer.tsx` (ECharts wrapper, ResizeObserver, theme re-init, `role="img"`), `CopyableMono.tsx` (copy-to-clipboard with aria-live), `DataTableShell.tsx` (overflow wrapper, empty state, pagination; loading is text not skeleton, lines 39-52), `KpiCard.tsx` (status badge), `MetricMethodologyBadge.tsx` (syslog volume/CPS methodology tooltip).
- **`web/src/components/layout/` — 3 layout components:**
  `AppShell.tsx` (skip link, fixed sidebar, persona switch, theme toggle, user dropdown, header), `GlobalFilterBar.tsx` (7 URL filters, custom range form, manual refresh), `ProtectedRoute.tsx` (auth restore, login redirect, 403 view).
- **`web/src/components/crud/` — 3 shared CRUD components:**
  `ConfirmDialog.tsx`, `MegaDialog.tsx`, `PaginationBar.tsx` (+ `PaginationBar.test.tsx`).
- **`web/src/components/charts/` — 2 chart components + 3 chart helpers:**
  `SankeyChart.tsx` (+ test), `WorldChoropleth.tsx` (+ test), `echartsSetup.ts`, `worldMap.ts`, `worldMapIso.ts`. No third-party React chart wrapper; direct ECharts integration.
- **Pages — 14 routed page components + 1 orphan:** routed pages are listed in §4; orphan `src/pages/placeholders/PlaceholderPage.tsx` is unused.
- **Providers/hooks/lib:** `AuthProvider.tsx`, `ThemeProvider.tsx`; `hooks/useGlobalFilters.ts`; `lib/api/{client,types,moduleTypes,moduleQueries,errors}.ts`; `lib/format.ts`; `lib/utils.ts`.
- **Tests:** 9 files / 25 tests: `client.test.ts` (72 lines), `useGlobalFilters.test.tsx` (75), `AuthProvider.test.tsx` (88), `ThemeProvider.test.tsx` (51), `sankey.test.ts` (48), `WorldChoropleth.test.tsx` (34), `PaginationBar.test.tsx` (22), `traffic-helpers.test.ts` (32), `smoke.test.tsx` (10). No page-level integration/E2E/a11y tests.

### 5.3 Styling, themes, fonts

- Tailwind v4 via `@import "tailwindcss"` and `@theme inline` mapping CSS variables to Tailwind color/radius tokens (`web/src/index.css:1-32`).
- Two named themes: `boardroom-light` (`:root`, `index.css:34-61`) and `noc-dark` (`.dark`, `index.css:63-89`), both defined in `oklch`, with `color-scheme` and `@custom-variant dark` (`index.css:3`).
- ThemeProvider stores `fgt-theme` in `localStorage`, defaults to `prefers-color-scheme: dark` when no saved value, toggles `.dark` and `colorScheme` (`web/src/providers/ThemeProvider.tsx:3-57`). `web/index.html:8-14` applies the saved dark class before first paint to avoid flash.
- Base body font is a system stack: `font-family: ui-sans-system, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;` (`index.css:98-101`). **`ui-sans-system` is not a valid generic family** (the standard keyword is `ui-sans-serif`), so it falls through to `system-ui` etc.; monospace uses Tailwind `font-mono`. No `@font-face`, no self-hosted fonts.
- No external/CDN requests in `web/src/` or `web/index.html` (see raw grep in §8). Offline-safe map dataset is bundled through `world-atlas/countries-50m.json` (`WorldChoropleth.tsx:23-30`).
- Current token debt: 2 inline style usages, 0 hex/rgb/hsl literals, but 10 source lines use named Tailwind palette utilities (red/emerald/amber/black/white) outside the token system (see §8 and P2-2). 16 lines match the arbitrary-value regex, mostly shadcn/Radix `data-[state]` and variable sizing utilities (`§8`).

### 5.4 Charts

| Chart | Builder / location | Registration | Theme handling | Accessibility / fallback |
| :--- | :--- | :--- | :--- | :--- |
| Executive trend | `ExecutiveOverview.tsx:17-37` (line chart) | `kind="base"` → `LineChart/BarChart` + grid/tooltip/legend/visualMap/canvas (`echartsSetup.ts:17-21`) | `ChartContainer` re-inits with ECharts `"dark"` for `noc-dark`, default otherwise (`ChartContainer.tsx:28-54`) | `role="img"` + `aria-label`; **no table/text alternative** for series values. |
| Traffic bandwidth | `TrafficPage.tsx:32-73` | base | same | `role="img"` + aria-label; no table alternative. |
| Services bar | `TrafficPage.tsx:356-418` | base | same | Chart + visible table (top 15) below chart. |
| Sankey flow | `SankeyChart.tsx:62-90`; sanitizer removes self-loops/cycles (`17-54`) | lazy `registerSankeyChart` via dynamic `echarts/charts` (`echartsSetup.ts:23-31`) | same | `role="img"` + aria-label; caller renders `<details>` summary table capped at 30 links (`TrafficPage.tsx:261-281`). |
| World map/choropleth + attack scatter | `WorldChoropleth.tsx:45-139` | lazy `registerGeoMapCharts`; offline `countries-50m.json` via TopoJSON→GeoJSON (`worldMap.ts:35-54`); local map registered with ECharts (`WorldChoropleth.tsx:110-115`) | map uses CSS custom properties as ECharts canvas colors (`WorldChoropleth.tsx:73,98,103`); canvas does not resolve CSS vars reliably (see P1-2) | Outer `role="img"` + aria-label; **no country data table**; load failure silently swallowed (`.catch` at `49-61`) leaving loading text. |
| SD-WAN SLA | `SdwanPage.tsx:183-205` | base | same | Chart aria-label; latest-status table separately rendered; timeline list. |
| System health CPU/CPS | `SystemHealthPage.tsx:214-252` | base | same | Chart aria-label; latest-per-device table separately rendered. |

- ECharts imports are modular (`echarts/core`, `echarts/charts`, `echarts/components`, `echarts/renderers` — `echartsSetup.ts:1-4`, `ChartContainer.tsx:1-5`), not the full `import * as echarts from "echarts"`. Lazy Sankey/geo imports keep map/Sankey registration off the initial path, but the Vite build still emits a 1,054.75 kB `echarts` chunk and a 756.51 kB `countries-50m` chunk (gzip 347.02 kB / 242.86 kB) and warns both exceed 500 kB.
- No chart theme token module; colors mostly rely on ECharts built-in themes, while scatter/map labels/tooltips are in Indonesian. Chart tooltips use locale `id-ID` time formatting on x-axes (e.g. `ExecutiveOverview.tsx:26`, `SdwanPage.tsx:193`, `SystemHealthPage.tsx:244`).

### 5.5 Data states, domain accuracy & copy

**Loading / empty / error / stale states:**

- `ChartCard` provides skeleton loading (`Skeleton` bars, `aria-busy`), error with retry, and empty state with icon/message (`ChartCard.tsx:49-75`). Most data cards pass `isLoading/isError/isEmpty/onRetry` (e.g. `TrafficPage.tsx:107-111`, `SecurityPage.tsx:125-129`, `SdwanPage.tsx:74-78`). Route fallback uses skeleton blocks (`router.tsx:42-52`); Executive initial query uses 6 KPI skeletons (`ExecutiveOverview.tsx:57-70`).
- `DataTableShell` loading renders only text "Memuat data…" (`DataTableShell.tsx:40-43`) rather than skeleton; pages currently hide it under ChartCard loading, but direct reuse is inconsistent. ProtectedRoute auth-restore uses text status (`ProtectedRoute.tsx:24-30`); World map loading uses text (`WorldChoropleth.tsx:131-137`).
- Error handling is friendly: `ApiError` computes `hint` via `friendlyMessage`, mapping `clickhouse_timeout` (504) and `clickhouse_limit` (422) to actionable ClickHouse guardrail guidance (`lib/api/errors.ts:1-25`), and pages display `error.hint` (e.g. `TrafficPage.tsx:28-30`, `SecurityPage.tsx:27-29`). No raw error code is used as a headline in audited pages. Nginx 35s timeout matches the API 30s ClickHouse timeout (`nginx.conf:19-31`).
- **Stale/last-updated:** no query displays real `dataUpdatedAt` or a "stale/fetching" indicator. `TrafficPage` shows `Terakhir diperbarui {formatDateTime(new Date().toISOString())}` (`TrafficPage.tsx:341-346`), which is render time, not data time; see P1-1. Global refresh button simply invalidates queries without in-flight/disabled/status feedback (`GlobalFilterBar.tsx:205-219`).
- Mutation feedback: forms in Alerts/Metadata/Users display inline errors on create/update (`AlertsPage.tsx:108-110`, `MetadataPage.tsx:118,188,254,331`, `UsersPage.tsx:89-91`) but there is no success toast; delete/toggle promise rejections are not caught in `ConfirmDialog` / `onToggle` (`ConfirmDialog.tsx:30-33`, `AlertsPage.tsx:113-122,266-278`). See P2-6.

**Domain accuracy checks:**

- **CPS is strictly `setup_rate_cps`.** DTO field is `setup_rate_cps` (`moduleTypes.ts:274-285`); System Health uses it for max KPI, chart series and table (`SystemHealthPage.tsx:54,82,101,143,235`), and copy explicitly says "perf-stat — bukan count log traffic" (`SystemHealthPage.tsx:65,82,101`; `MetricMethodologyBadge.tsx:19-21`). No `web/src` code derives CPS from traffic log row counts.
- **Bandwidth syslog accounting note is present.** `MetricMethodologyBadge` tooltip explains `eff_sentbyte/eff_rcvdbyte` is syslog volume accounting, not SNMP wire-rate (`MetricMethodologyBadge.tsx:17-22`); badge is shown on Executive, Traffic, Endpoint Trace, System Health, and placeholder pages (`ExecutiveOverview.tsx:101`, `TrafficPage.tsx:101`, `EndpointTracePage.tsx:68`, `SystemHealthPage.tsx:68`). Traffic chart heading/description also says "Bytes per menit dari agg_traffic_bandwidth_1m (eff_sentbyte/eff_rcvdbyte)" (`TrafficPage.tsx:104-106`). It is a page-level badge, not repeated directly inside each chart legend/caption; acceptable but worth keeping in Phase 4–5 polish.
- **Copy quality/localization:** mostly Indonesian with mixed English technical terms; `<html lang="id">` and `id-ID` formatting are baseline. Examples of inconsistency beyond §1.2: `TrafficPage.tsx:114` label `"Kelompokan per"` vs `aria-label` `"Kelompokkan bandwidth per"` at line 117 (spelling/terminology mismatch); `TrafficPage.tsx:138` `"Top Talkers & Deteksi Scan"`; `TrafficPage.tsx:303` `"Zero-Hit Policies Only"`; `AppShell.tsx:164` `"100% Passive Syslog · UDP 5142"`; `MetadataPage.tsx:42-45` `"Sites / HA Groups / Devices / Interface / WAN"`; `ConfigAuditPage.tsx:193-194` `"Before (lama)"` / `"After (baru)"`. Also `format.ts` hardcodes `id-ID`, and chart axes independently use `id-ID`, so a language migration must touch both copy and formatters.

### 5.6 Responsive audit (breakpoints: 360, 390, 768, 1024, 1440 px)

No viewport/E2E tests exist (no Playwright). Findings are from static layout classes and component structure:

| Width | Findings |
| :--- | :--- |
| **360 px** | `AppShell` root is a flex row with a non-collapsible-by-default `aside` `w-64` (256px) + `shrink-0` (`AppShell.tsx:98-112,136-166`). Main column has only `min-w-0 flex-1` (`168,247-251`), leaving ~104px before padding (32px) — content/cards/tables are squeezed or force horizontal overflow. No mobile drawer/breakpoint hides or overlays the sidebar. Header personas/user controls wrap (`169-244`) but compete for the same narrow content width. GlobalFilterBar wraps (`97`), but fixed-width selects (`w-44` = 176px, `w-36` = 144px, `GlobalFilterBar.tsx:115,136,156,173,193`) fit only one per row; custom `datetime-local` inputs have no width cap (`232-250`). Touch targets 24–36px (P1-3). |
| **390 px** | Same fixed 256px sidebar leaves ~134px before padding; still not usable for tables/charts/filters. Filter bar and cards wrap; DataTableShell has `overflow-x-auto` (`DataTableShell.tsx:39`), which helps tables inside it, but the page shell itself overflows/cramps. |
| **768 px** | Sidebar remains 256px; content ~512px (minus padding). `sm:grid-cols-2/3` applies at 640px (`ExecutiveOverview.tsx:109`, `SecurityPage.tsx:106`), producing narrow cards; `xl:grid-cols-2/3` (1280px) stacks two-column analytics into single column below 1280. Header/filter wraps; no top-level horizontal scroll expected from tables because wrappers scroll internally, but shell uses 1/3 of an iPad width. |
| **1024 px** | Sidebar still 256px; content ~768px. `xl` (1280px) two/three-column layouts stay single-column; charts render at full content width, Sankey labels still crowd without a minimum-height adjustment; fine functionally but wasted desktop/tablet space. No automatic collapse at `lg` breakpoint. |
| **1440 px** | Sidebar 256px + content ~1184px; `xl` 2/3-column grids active, tables inside overflow wrappers; generally usable. Page max-width is not constrained (main `min-w-0 flex-1 px-4 py-6`, `AppShell.tsx:249`), so charts stretch full width on very wide screens (no max-width/reading-width token). |

Component-specific responsive notes: DataTableShell/tables have internal horizontal scrolling (`DataTableShell.tsx:39`, plus explicit `overflow-x-auto` wrappers at `ExecutiveOverview.tsx:186`, `TrafficPage.tsx:385`, `SdwanPage.tsx:125`, `ConfigAuditPage.tsx:188`); config diff cells use `break-all` (`ConfigAuditPage.tsx:201-202`) and raw log detail switches to one column below `md` (`RawSearchPage.tsx:167`); Sankey/Choropleth resize via `ResizeObserver` (`ChartContainer.tsx:42-43`) but have no min-width/scroll container at mobile; raw log tables are inside DataTableShell but long forensic rows become horizontally scrollable rather than card/stack view. No media-query-based navigation exists in CSS (`index.css` has no breakpoints).

---

## 6. Proposed Dependencies for User Approval

Not installed in Phase 0. Existing stack already covers routing, data fetching, charts, Radix primitives, and Vitest/RTL; these additions target Phases 1–7 gaps. Each row is a proposal requiring approval before `package.json` changes.

| Package | Phase(s) | One-line justification |
| :--- | :--- | :--- |
| `@tanstack/react-table` | 5 | Standard sortable/filterable/paginated table engine for engineer forensics/policy/raw-log views instead of repeated hand-rolled tables. |
| `@radix-ui/react-tabs` | 2, 6 | Accessible tab primitive for Metadata/admin sections replacing non-semantic `Button role="tab"` tabs (`MetadataPage.tsx:57-71`). |
| `@radix-ui/react-toast` | 2, 6 | Accessible success/error action feedback for CRUD mutations; current UI has no toast/notification pattern. |
| `@fontsource-variable/inter` | 1 | Self-hosted UI sans font (variable) for consistent cross-OS typography with zero CDN requests. |
| `@fontsource-variable/jetbrains-mono` | 1 | Self-hosted monospace for IP/MAC/log/diff forensic text; currently relies on generic `font-mono`. |
| `eslint` | 1, 7 | Core linter; `package.json` currently has no lint script/dependency (only orphan eslint-disable comments). |
| `@eslint/js` | 1, 7 | Official ESLint recommended config for flat config setup. |
| `typescript-eslint` | 1, 7 | Type-aware TypeScript lint rules matching TS 6 strict mode. |
| `eslint-plugin-react-hooks` | 1, 7 | Enforces hooks rules, including the existing `useGlobalFilters` and `ChartContainer` effect dependencies. |
| `eslint-plugin-jsx-a11y` | 1, 7 | Static accessibility linting for JSX (icon labels, roles, interactive elements). |
| `vitest-axe` | 2, 7 | Component-level axe assertions inside Vitest/RTL for primitives and states. |
| `msw` | 7 | Network-level API mocks for deterministic page tests covering auth, empty, ClickHouse timeout/limit errors, and query params. |
| `@playwright/test` | 7 | Browser E2E/viewport coverage at 360, 390, 768, 1024, 1440 px and route/RBAC flows. |
| `@axe-core/playwright` | 7 | Automated WCAG scans in Playwright for key routes and both themes. |

Notes: `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `vitest`, and `jsdom` are already present and sufficient for running the new tests; do not duplicate them. Radix `dialog`/`select`/`dropdown-menu`/`tooltip` already exist. No new chart/date/i18n library is proposed because ECharts, `Intl`, and existing Radix primitives cover current needs.

---

## 7. Prioritized Issue List (mapped to Phases 1–7)

### P0 Critical

| ID | Issue | Evidence | Phase(s) |
| :--- | :--- | :--- | :--- |
| P0-1 | **Site filter is a silent no-op end-to-end.** UI exposes a Site selector and resets devid/vd, but no API request carries `site`; backend has no `site` filter. Users can believe analytics are site-scoped when they are not. | `useGlobalFilters.ts:118-129,167`; `moduleQueries.ts:34-42`; `GlobalFilterBar.tsx:61-76,130-148`; `util.go:57-95`; grep confirms `site` only in hook/tests. | 3, 5 |
| P0-2 | **Shell is desktop-only; the app is not usable at 360/390/768/1024 px.** Fixed 256px non-shrinking sidebar has no mobile drawer/breakpoint, leaving 104–134px main content at phone widths and causing cramped content/horizontal page overflow; no responsive tests exist. | `AppShell.tsx:98-112,136-166,168,247-251`; no media queries in `index.css`; no responsive tests. | 3 |

### P1 High

| ID | Issue | Evidence | Phase(s) |
| :--- | :--- | :--- | :--- |
| P1-1 | **"Last updated" is fabricated and freshness is not tracked.** Traffic page renders `new Date().toISOString()` as last-updated; pages do not surface TanStack `dataUpdatedAt`, stale/fetching state, or refresh progress. | `TrafficPage.tsx:341-346`; `GlobalFilterBar.tsx:205-219`; no `dataUpdatedAt` usage in `web/src` (audited via grep). | 2, 3, 5 |
| P1-2 | **World map uses CSS variables in ECharts canvas and silently fails.** Canvas color options use `var(--muted)`, `var(--chart-2)`, etc.; dataset load errors are swallowed and leave loading text with no table fallback or error state. | `WorldChoropleth.tsx:49-61,73,98,103,131-138`; `SecurityPage.tsx:158-178` has only reserved-sum text, no country table. | 5 |
| P1-3 | **Interactive targets are below 44px throughout.** Button sizes: default `h-9` (36px), `sm` `h-8` (32px), `icon` `h-9` (36px), overridden icon buttons `h-6/h-7/h-8` (24/28/32px); checkbox is `h-4 w-4` (16px); dialog close icon button has no expanded hit area; NavLinks are `py-2 text-sm` (~36px). | `components/ui/button.tsx:18-23`; `checkbox.tsx:13`; `CopyableMono.tsx:35`; `MegaDialog.tsx:36-42`; `ConfirmDialog.tsx:54-61`; `RawSearchPage.tsx:107-117`; `ConfigAuditPage.tsx:125-135`; `AuditLogPage.tsx:65-75`; `AppShell.tsx:140-157`. | 2, 3, 7 |
| P1-4 | **Language/copy is mixed Indonesian + English and formatters are hardcoded `id-ID`.** `<html lang="id">`; page copy, tab labels, chart terms, and date formatting are inconsistent; if target is English, this touches every route. | `web/index.html:2`; `lib/format.ts:5-17`; `AppShell.tsx:63-76`; `TrafficPage.tsx:114,138,240,303`; `ConfigAuditPage.tsx:193-194`; `MetadataPage.tsx:41-46`; chart axis locales (`ExecutiveOverview.tsx:26`, `SdwanPage.tsx:193`, `SystemHealthPage.tsx:244`). | 4, 5, 6 |
| P1-5 | **OpenAPI contract document is structurally unreliable and some backend filters are ignored.** 9 duplicate path keys; query params documented only for config-audit; probes conflict with global bearer security; repo test checks path strings only. Security countries/attack-map accept but ignore `devid`/`vd`. | §2.3 items 2–3; `docs/openapi.yaml:40-64,353-407`; `internal/api/handlers/openapi_test.go:30-63`; `security.go:120-122,171-173`. | 1, 7 (contract test/docs outside Phase 0) |
| P1-6 | **Charts lack complete text/table alternatives.** Only Services and Sankey have tables; Executive trend, bandwidth trend, SD-WAN series, health series, and attack map/choropleth have no equivalent data table (canvas is only `role="img"` + label). | `ChartContainer.tsx:60-68`; alternatives at `TrafficPage.tsx:261-281,382-416`; absent in `ExecutiveOverview.tsx:17-37`, `SdwanPage.tsx:71-115`, `SystemHealthPage.tsx:99-109`, `SecurityPage.tsx:157-178`. | 2, 5 |
| P1-7 | **No automated lint, accessibility, API-mock, or browser/viewport QA gates.** Baseline only has 25 Vitest/RTL tests; no ESLint/axe/MSW/Playwright; responsive/a11y regressions cannot be gated. | `web/package.json:9-52`; no configs found; §5.1 missing-tooling list; §6 proposals. | 1, 7 |

### P2 Medium

| ID | Issue | Evidence | Phase(s) |
| :--- | :--- | :--- | :--- |
| P2-1 | **Literal NUL byte in `EndpointTracePage.tsx`.** File is treated as binary by text tools (the read tool failed); `rg` silently skips it by default unless `--text` is passed (e.g. `rg`'s page `<table>` scan returns 12 files instead of 13 with `--text`); build/typecheck still pass. Line 25 embeds `\x00` inside the regex literal instead of escaped `\0`. | `web/src/pages/traffic/EndpointTracePage.tsx:24-26` (byte check: 1 NUL byte); `file` reports `data`; `rg --text` needed for full-file grep coverage. | 5 |
| P2-2 | **Design-token debt: inline styles, named palette utilities, and arbitrary Tailwind values.** 2 inline styles; 0 hex/rgb/hsl literals; 10 lines of red/emerald/amber/black/white palette utilities; 16 lines matching arbitrary-value regex (mostly shadcn `data-[state]`/Radix variable classes and `transition-[width]`). | §8 grep outputs; `ChartContainer.tsx:66`; `WorldChoropleth.tsx:122`; palette examples `ConfigAuditPage.tsx:201-202`, `SecurityPage.tsx:306-307`, `KpiCard.tsx:38`, `CopyableMono.tsx:40`, `MegaDialog.tsx:20`, `ConfirmDialog.tsx:38`. | 1, 2 |
| P2-3 | **Font stack typo and no self-hosted typography.** `ui-sans-system` is invalid and silently falls through; no `@font-face`/font package; monospace falls back to generic `font-mono`. | `web/src/index.css:98-101`; `web/index.html` has no font links; §5.3. | 1 |
| P2-4 | **GlobalFilterBar lazy `Select` components outside Suspense.** Only `range` has a `Suspense` fallback (`GlobalFilterBar.tsx:100-127`); Site/Device/VDOM/Refresh lazy `Select` uses at `132-203` are not wrapped, so the shell can suspend blank on first load; fallback exists only for range. | `GlobalFilterBar.tsx:10-15,100-127,130-203`. | 3 |
| P2-5 | **Device filter duplicates and duplicate query cache/DTO.** Device options use key `devid/vd` but value `d.devid` (duplicate values for multi-VDOM devices); device list is not scoped by site (site no-op); `metadata-devices` has two query definitions with different DTOs. | `GlobalFilterBar.tsx:66-76,161-164`; `moduleQueries.ts:351-357`; `types.ts:59-68` vs `moduleTypes.ts:347-356`; `metadata.go:129-163`. | 3, 5 |
| P2-6 | **No success feedback and unhandled mutation rejections.** Delete/toggle `mutateAsync` calls lack catch/toast; `ConfirmDialog` awaits `onConfirm` without error handling; only forms have inline error text. | `ConfirmDialog.tsx:30-33`; `AlertsPage.tsx:113-122,266-278`; `MetadataPage.tsx:163,222,296,372`; `UsersPage.tsx:195-203`. | 2, 6 |
| P2-7 | **Table loading state is text, not skeleton; loading/state patterns are inconsistent.** `DataTableShell` uses "Memuat data…" text; ProtectedRoute uses text; map uses text; most pages rely on ChartCard skeletons. | `DataTableShell.tsx:40-43`; `ProtectedRoute.tsx:24-30`; `WorldChoropleth.tsx:131-137`; `ChartCard.tsx:49-54`. | 2 |
| P2-8 | **Oversized lazy chunks (Vite warning).** ECharts chunk 1,054.75 kB (347.02 kB gzip) and offline countries map 756.51 kB (242.86 kB gzip), both over 500 kB; relevant for field/NOC bandwidth and mobile. | Build output in §8; `vite.config.ts:17-30`; `WorldChoropleth.tsx:26`. | 7 |
| P2-9 | **Dead/unused code and duplicate helpers.** `PlaceholderPage.tsx` unused; `useConfigAuditDetail` unused; `zeroHitOnlyPolicies` and `formatRange` exported but unused; `themeDark` prop unused in `WorldChoropleth`'s `ChartCanvas`. | `pages/placeholders/PlaceholderPage.tsx`; `moduleQueries.ts:324-332`; `TrafficPage.tsx:420-422`; `lib/format.ts:57-60`; `WorldChoropleth.tsx:124,129-130`. | 1, 5, 6 |
| P2-10 | **Missing design-system primitives for dense UI.** No `Table`, `Tabs`, `Toast`, or mobile `Sheet` primitives; tables/tabs are repeated inline markup across pages, contributing to touch-target and a11y inconsistency. | `components/ui/` file list; `MetadataPage.tsx:57-71`; native `<table>` markup appears in 13 page files (`rg --text -l '<table' web/src/pages`); `EndpointTracePage.tsx` is missed by default `rg` due to P2-1. | 1, 2, 3 |

### Passed checks (no issue raised)

- Auth/RBAC runtime enforcement matches frozen decision (§1.1).
- CPS is exclusively `setup_rate_cps` with methodology copy (§5.5).
- Bandwidth accounting syslog note and `MetricMethodologyBadge` exist (§5.5).
- No external CDN/font URLs in runtime (`web/src/` + `web/index.html`; only 2 grep hits are a test string and `new URL` base).
- No clickable `<div>/<span onClick>`, no hex/rgb/hsl literals, no arbitrary sub-12px text classes, no raw error-code headlines, and no placeholders used as sole labels found in the audited JSX. 15 `size="icon"` button usages and both dialog close buttons carry `aria-label` (manual review; 63 `aria-label=` lines total with `rg --text`).
- ECharts imports are modular, with lazy Sankey/geo registration and an offline bundled map dataset (§5.4).

---

## 8. Raw Verification & Grep Audit Summary

### 8.1 Branch base and clean state (captured before writing this document)

```text
$ git rev-parse --short main && git status --short && git log -n 2 --oneline
ad0d60f
ad0d60f Merge pull request #1 from rendiputra/fix/endpoint-trace-no-mac-user
4439cfa fix(clickhouse): include last day in endpoint trace range

$ git switch -c feat/ui-design-system
Switched to a new branch 'feat/ui-design-system'

$ git status --short --branch
## feat/ui-design-system
```

### 8.2 Baseline scripts (raw output)

`npm --prefix web run typecheck`:

```text

> fgt-web@0.4.0 typecheck
> tsc --noEmit
```

`npm --prefix web test`:

```text

> fgt-web@0.4.0 test
> vitest run


 RUN  v5.1.2 /Users/rendiputra/Data/source_code/2026/golang/dashboard-syslogd-forti/web


 Test Files  9 passed (9)
      Tests  25 passed (25)
   Start at  21:39:31
   Duration  1.92s (environment 66%, import 15%, setup 11%, tests 5%, transform 3%)
```

`npm --prefix web run build`:

```text

> fgt-web@0.4.0 build
> tsc -b && vite build

vite v8.4.2 building client environment for production...
transforming...
✓ 3069 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                     1.21 kB │ gzip:   0.55 kB
dist/assets/index-C-GGVlLj.css                     33.48 kB │ gzip:   7.04 kB
dist/assets/check-BS22TyMh.js                       0.15 kB │ gzip:   0.16 kB
dist/assets/chevron-down-COJD-vSL.js                0.15 kB │ gzip:   0.16 kB
dist/assets/chevron-up-Q3OhlF2T.js                  0.15 kB │ gzip:   0.16 kB
dist/assets/arrow-right-CefE_EBF.js                 0.19 kB │ gzip:   0.18 kB
dist/assets/search--F01Uk1a.js                      0.20 kB │ gzip:   0.18 kB
dist/assets/info-COiGvRVP.js                        0.23 kB │ gzip:   0.19 kB
dist/assets/rolldown-runtime-BLXQ4ufn.js            0.77 kB │ gzip:   0.44 kB
dist/assets/checkbox-COsrDMCm.js                    0.78 kB │ gzip:   0.46 kB
dist/assets/PaginationBar-nqQZljYD.js               0.95 kB │ gzip:   0.50 kB
dist/assets/KpiCard--6F9KAW1.js                     0.98 kB │ gzip:   0.53 kB
dist/assets/CopyableMono-DdbAlmEM.js                1.19 kB │ gzip:   0.71 kB
dist/assets/MetricMethodologyBadge-BolAhmzH.js      1.47 kB │ gzip:   0.80 kB
dist/assets/ChartContainer-BaE2tg17.js              1.59 kB │ gzip:   0.81 kB
dist/assets/DataTableShell-CnNm9Roy.js              1.68 kB │ gzip:   0.77 kB
dist/assets/select-KJl9iYfd.js                      2.51 kB │ gzip:   1.07 kB
dist/assets/dropdown-menu-wIAzKkXV.js               2.78 kB │ gzip:   0.96 kB
dist/assets/MegaDialog-rPNRvuqa.js                  4.08 kB │ gzip:   1.40 kB
dist/assets/AuditLogPage-D18flbeq.js                4.15 kB │ gzip:   1.67 kB
dist/assets/EndpointTracePage-BxgfoTKN.js           5.90 kB │ gzip:   2.15 kB
dist/assets/SdwanPage-DpVCwQK9.js                   6.85 kB │ gzip:   2.25 kB
dist/assets/ChartCard-XmIyteij.js                   7.00 kB │ gzip:   2.25 kB
dist/assets/UsersPage-XTDZC18i.js                   7.28 kB │ gzip:   2.56 kB
dist/assets/VpnPage-DKlPMKNK.js                     7.98 kB │ gzip:   2.39 kB
dist/assets/AlertsPage-jgZSSJ-g.js                  8.13 kB │ gzip:   2.84 kB
dist/assets/SystemHealthPage-Cjg8mxwh.js            8.29 kB │ gzip:   2.71 kB
dist/assets/RawSearchPage-mTmVi-3p.js               8.30 kB │ gzip:   2.73 kB
dist/assets/ConfigAuditPage-yGuq3jpY.js             8.63 kB │ gzip:   2.67 kB
dist/assets/ExecutiveOverview-DnumwX7u.js          10.09 kB │ gzip:   3.55 kB
dist/assets/TrafficPage-Dabo0G3X.js                15.60 kB │ gzip:   4.49 kB
dist/assets/SecurityPage-BsWQMNp5.js               15.78 kB │ gzip:   6.14 kB
dist/assets/MetadataPage-CSFdUfi_.js               22.18 kB │ gzip:   4.72 kB
dist/assets/query-vendor-lACsYqC2.js               43.44 kB │ gzip:  13.18 kB
dist/assets/index-DOzYVLHO.js                      74.91 kB │ gzip:  24.27 kB
dist/assets/router-vendor-BEcvMkh6.js              96.85 kB │ gzip:  31.71 kB
dist/assets/radix-ui-oxmZQ7IJ.js                  130.44 kB │ gzip:  41.37 kB
dist/assets/react-vendor-CeZZebwZ.js              206.25 kB │ gzip:  64.69 kB
dist/assets/countries-50m-IEL1JSG2.js             756.51 kB │ gzip: 242.86 kB
dist/assets/echarts-DLDx4KML.js                 1,054.75 kB │ gzip: 347.02 kB

[plugin builtin:vite-reporter]
(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rolldownOptions.output.codeSplitting to improve chunking: https://rolldown.rs/reference/OutputOptions.codeSplitting
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
✓ built in 428ms
```

### 8.3 Grep audit commands (raw output + counts)

1. Inline styles — **2 matches** in 2 files:
```text
$ rg -n "style=\{\{" web/src/
web/src/components/primitives/ChartContainer.tsx:66:      style={{ height }}
web/src/components/charts/WorldChoropleth.tsx:122:      style={{ minHeight: height }}
```

2. Hardcoded hex/rgb/hsl colors — **0 matches** (exit 1):
```text
$ rg -n "(#[0-9a-fA-F]{3,8}\b|rgb\(|rgba\(|hsl\(|hsla\()" web/src/
(no output; exit 1)
```
   Additional named-palette scan (not part of the required regex, but shows non-token Tailwind colors) — **10 lines / 8 files**:
```text
$ rg -n "(bg|text|border|ring)-(red|emerald|amber|rose|green|yellow|slate|gray|black|white)(-[0-9]+)?(/[0-9]+)?" web/src/
web/src/pages/system/ConfigAuditPage.tsx:201:                    <td className="px-3 py-2 break-all bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-200">{c.old_val || "—"}</td>
web/src/pages/system/ConfigAuditPage.tsx:202:                    <td className="px-3 py-2 break-all bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">{c.new_val || "—"}</td>
web/src/pages/security/SecurityPage.tsx:306:    <div className="flex items-start gap-3 rounded-xl border border-amber-600/40 bg-amber-50 px-4 py-3 text-sm dark:bg-amber-950/30" role="status">
web/src/pages/security/SecurityPage.tsx:307:      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
web/src/components/crud/MegaDialog.tsx:20:        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
web/src/components/crud/ConfirmDialog.tsx:38:        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
web/src/components/primitives/CopyableMono.tsx:40:          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
web/src/components/primitives/KpiCard.tsx:38:            <Badge variant={statusVariant[status]} className={cn(status === "ok" && "border-emerald-600/40 text-emerald-700 dark:text-emerald-300")}>
web/src/components/ui/button.tsx:12:        destructive: "bg-destructive text-white shadow-sm hover:bg-destructive/90",
web/src/components/ui/badge.tsx:12:        destructive: "border-transparent bg-destructive text-white shadow hover:bg-destructive/80",
```
   These palette utilities bypass semantic tokens for diff colors (`red-*`/`emerald-*`), warning banners (`amber-*`), and overlay scrim (`bg-black/60`); `text-white` on destructive buttons/badges is also hardcoded.

3. Arbitrary Tailwind values — **16 matches** across 7 files:
```text
$ rg -n "\b[a-z-]+-\[[^\]]+\]" web/src/
web/src/components/crud/MegaDialog.tsx:20:        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
web/src/components/crud/MegaDialog.tsx:23:            "fixed left-1/2 top-1/2 z-50 grid max-h-[90vh] w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-xl border bg-popover p-6 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
web/src/components/crud/ConfirmDialog.tsx:38:        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
web/src/components/crud/ConfirmDialog.tsx:41:            "fixed left-1/2 top-1/2 z-50 grid w-full max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border bg-popover p-6 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
web/src/components/ui/checkbox.tsx:13:      "peer h-4 w-4 shrink-0 rounded-sm border border-primary shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground",
web/src/components/ui/dropdown-menu.tsx:18:    className={cn("flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent data-[state=open]:bg-accent", inset && "pl-8", className)}
web/src/components/ui/dropdown-menu.tsx:30:    className={cn("z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0", className)}
web/src/components/ui/dropdown-menu.tsx:44:      className={cn("z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[8rem] overflow-y-auto overflow-x-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95", className)}
web/src/components/ui/dropdown-menu.tsx:57:    className={cn("relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&>svg]:size-4 [&>svg]:shrink-0", inset && "pl-8", className)}
web/src/components/ui/dropdown-menu.tsx:69:    className={cn("relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50", className)}
web/src/components/layout/AppShell.tsx:109:          "sticky top-0 flex h-screen shrink-0 flex-col border-r bg-card transition-[width] duration-200",
web/src/components/ui/select.tsx:38:        "relative z-50 max-h-96 min-w-[8rem] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
web/src/components/ui/select.tsx:39:        position === "popper" && "data-[side=bottom]:translate-y-1",
web/src/components/ui/select.tsx:45:      <SelectPrimitive.Viewport className={cn("p-1", position === "popper" && "h-[var(--radix-select-trigger-height)] w-full min-w-[var(--radix-select-trigger-width)]")}>
web/src/components/ui/select.tsx:68:      "relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
web/src/components/ui/tooltip.tsx:18:        "z-50 max-w-xs overflow-hidden rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground shadow-md animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:zoom-in-95",
```
   Note: most matches are Radix/shadcn `data-[state=...]` variants; token-relevant arbitrary values are `max-h-[90vh]`, `min-w-[8rem]`, `h-[var(...)]`, `min-w-[var(...)]`, `transition-[width]`.

4. Clickable non-semantic `div`/`span` — **0 matches** (exit 1):
```text
$ rg -n "<(div|span)[^>]*onClick" web/src/
(no output; exit 1)
```

5. External URLs / CDN candidates — **2 matches** (neither is a runtime CDN/asset URL):
```text
$ rg -n "https?://" web/src/ web/index.html
web/src/providers/AuthProvider.test.tsx:17:    expect(safeRedirectPath("https://evil.example", "/executive")).toBe("/executive");
web/src/lib/api/client.ts:51:    const url = new URL(base, "http://localhost");
```

6. Arbitrary text sizes below 12px — **0 matches** (exit 1):
```text
$ rg -n "text-\[[0-9]+px\]|text-\[0\.[0-9]+rem\]" web/src/
(no output; exit 1)
```
   Baseline utility `text-xs` = 12px is used widely; no class below 12px was found. Touch-target sizes are separately documented in P1-3 (`h-8` 32px, `h-9` 36px, `h-7` 28px, `h-6` 24px, checkbox 16px).

Additional audit command summaries (the six required patterns were also re-run with `--text`; counts were unchanged, confirming the NUL-bearing file adds none of those matches):

```text
$ rg -n "placeholder=" web/src/ | wc -l
36
$ rg -n --text "placeholder=" web/src/ | wc -l
40
$ rg -n "aria-label=" web/src/ | wc -l
62
$ rg -n --text "aria-label=" web/src/ | wc -l
63
$ rg -n "role=\"img\"" web/src/
web/src/components/primitives/ChartContainer.tsx:63:      role="img"
web/src/components/charts/WorldChoropleth.tsx:119:      role="img"
```
Default `rg` skips `web/src/pages/traffic/EndpointTracePage.tsx` as binary (P2-1); `--text` adds its 4 placeholder lines and 1 form `aria-label`, while all six required grep categories remain at the counts above. Manual review: placeholders in the 40 `--text` matches are examples (`mis. ...`), each paired with a `<Label>` or `aria-label`; no placeholder-as-sole-label found. 15 `size="icon"` button usages (plus 2 dialog close buttons) all carry `aria-label`.

```text
$ npm --prefix web ls --depth=0 --json
```
Key installed versions are tabulated in §5.1; full resolution is in `web/package-lock.json` and matches `web/package.json` semver ranges (notably Radix declared ranges resolve to `dialog 1.3.4`, `dropdown-menu 2.2.4`, `label 2.1.20`, `select 2.4.4`, `separator 1.2.3`, `slot 1.5.3`, `tooltip 1.4.4`).

---

## 9. Proposed Target `web/src/` File/Folder Structure

Goal: keep URL paths, API endpoints, DTO field names, and `useGlobalFilters()` contract intact while introducing a single design-system layer, consistent async states, responsive shell, and testable feature boundaries. File moves are refactor-only and can be staged in Phases 1–3.

```text
web/src/
├── app/
│   ├── router.tsx                      # Existing 15 routes + guards; no path renames
│   ├── App.tsx                         # Providers composition
│   └── providers/
│       ├── AuthProvider.tsx            # Keep JWT/sessionStorage/401 behavior
│       └── ThemeProvider.tsx           # boardroom-light / noc-dark
├── layouts/
│   ├── AppShell.tsx                    # Responsive sidebar/drawer + header + skip link
│   ├── GlobalFilterBar.tsx             # 7 frozen URL params; responsive filter grid
│   ├── AuthLayout.tsx                  # Login page shell
│   └── ProtectedRoute.tsx              # Login redirect + 403 view
├── components/
│   ├── ui/                             # shadcn/ui primitives (existing 11 + table, tabs, toast, sheet)
│   ├── primitives/                     # KpiCard, ChartCard, ChartContainer, DataTableShell, CopyableMono, MetricMethodologyBadge
│   ├── feedback/                       # AsyncState, SkeletonTable, EmptyState, ErrorState, LastUpdated, RetryButton
│   ├── charts/                         # echartsSetup, SankeyChart, WorldChoropleth, worldMap, worldMapIso (+ tests)
│   └── crud/                           # ConfirmDialog, MegaDialog, PaginationBar
├── features/                           # or keep pages/ during phased migration; map 1:1 to frozen routes
│   ├── auth/LoginPage.tsx
│   ├── executive/ExecutiveOverviewPage.tsx
│   ├── traffic/{TrafficPage,EndpointTracePage,RawSearchPage}.tsx
│   ├── security/SecurityPage.tsx
│   ├── vpn/VpnPage.tsx
│   ├── sdwan/SdwanPage.tsx
│   ├── system/{SystemHealthPage,ConfigAuditPage}.tsx
│   ├── alerts/AlertsPage.tsx
│   └── admin/{MetadataPage,UsersPage,AuditLogPage}.tsx
├── hooks/
│   ├── useGlobalFilters.ts             # Frozen 7-param contract + tests
│   └── useLastUpdated.ts               # dataUpdatedAt/fetching indicator helper
├── lib/
│   ├── api/
│   │   ├── client.ts, errors.ts        # Generic auth/401/envelope handling
│   │   ├── types.ts, moduleTypes.ts    # DTOs frozen against Go handlers/OpenAPI
│   │   └── moduleQueries.ts            # One query definition per endpoint/key
│   ├── format.ts                       # Locale-aware formatters (single source)
│   ├── utils.ts
│   └── copy/                           # Optional: single copy dictionary if English migration approved
├── styles/
│   ├── index.css                       # Tailwind import + entry
│   ├── tokens.css                      # @theme tokens, radii, spacing, chart/semantic colors
│   ├── themes.css                      # :root boardroom-light / .dark noc-dark
│   └── fonts.css                       # Self-hosted @font-face (if approved)
└── test/
    ├── setup.ts
    ├── msw/                            # handlers + fixtures (no real network)
    ├── a11y/                           # axe helpers
    └── fixtures/                       # deterministic domain DTO fixtures
```

Structural notes:

- Keep existing route paths, DTO property names, API paths/query names, and `useGlobalFilters()` behavior untouched; the target tree only changes file placement and adds design-system layers.
- Consolidate table markup into a `Table` primitive + `DataTableShell`; add sortable configuration in Phase 5 using `@tanstack/react-table` if approved.
- Put loading/empty/error/stale components in `components/feedback/` and use them uniformly across pages (replacing ad-hoc text states and the fabricated timestamp).
- Move theme/CSS tokens into `styles/` in Phase 1; replace named palette utilities (`red/emerald/amber/black/white`) with semantic tokens.
- Add `Sheet`/drawer-based mobile navigation in `AppShell` (can be built from existing `@radix-ui/react-dialog`; no new dependency required if approved scope prefers reuse).
- Make `GlobalFilterBar` suspend-safe by wrapping all lazy Radix `Select` usage or importing `Select` normally in the shell.
- Keep the generated OpenAPI/handler contract tests in Phase 7; update `docs/openapi.yaml` outside this Phase 0 commit when approved.

---

## 10. Phase 1 Handoff Notes / Risks

1. **Do not "fix" the frozen contract in Phase 1 without a user decision:** `site` being unsent (P0-1), the default `?` behavior (custom-looking fallback), JWT auth, and all 15 route paths are frozen decisions; Phase 1 should build tokens/primitives around them, not rename params or routes. Flag P0-1 to the user for a later phase decision because fixing it requires deciding how Site maps to backend filters (currently backend has no `site` param).
2. **Responsive shell is the highest visual-risk area:** `AppShell` is currently hard-coded desktop sidebar; Phases 1–3 should establish tokens and layout primitives before touching pages, with Playwright/axe approval enabling viewport gates.
3. **Language target is unresolved:** baseline is `lang="id"` with mixed copy. Confirm whether Phases 4–6 migrate to English or retain Indonesian; `format.ts` and chart locale strings must change together if English is chosen.
4. **OpenAPI/handler filter discrepancy is outside `web/`:** `security/countries` and `security/attack-map` ignore `devid`/`vd` (`security.go:120-122,171-173`); do not silently compensate in the frontend. Add a contract test in a later phase and note for backend.
5. **Baseline build is green but not warning-free:** the ECharts/offline map chunk-size warning should be tracked in Phase 7; splitting the map JSON or reducing chart imports can be evaluated then.
6. **No Phase 1 work was started here:** this commit contains only `docs/ui/00-audit.md`.
