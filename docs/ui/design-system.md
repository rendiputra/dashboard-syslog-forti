# FortiGate Syslog Dashboard — UI Design System

This document is the source of truth for the Phase 1 design foundation. It defines the shared tokens, typography, spacing, contrast rules, ECharts theme contract, responsive behavior, copy rules, and automated gates used by Phases 2–7.

## 1. Source files & commands

| Concern | Source |
| :--- | :--- |
| Fonts, self-hosted assets | `web/src/styles/fonts.css` + `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono` |
| Tailwind v4 `@theme`, spacing, typography, radii, elevation, motion, utility classes | `web/src/styles/tokens.css` |
| Light (`:root`) and Dark (`.dark`) semantic colors | `web/src/styles/themes.css` |
| CSS entry imported by `web/components.json` | `web/src/index.css` |
| ECharts theme builder + 8-color palette | `web/src/lib/charts/theme.ts` |
| Contrast gate | `web/scripts/check-contrast.mjs` + `web/src/styles/tokens.contrast.test.ts` |
| Style/token hygiene gate | `web/scripts/check-tokens.mjs` |
| ESLint flat config | `web/eslint.config.js` |

Commands (run from repo root):

```bash
npm --prefix web run lint
npm --prefix web run check:contrast
npm --prefix web run check:tokens
npm --prefix web run typecheck
npm --prefix web test
npm --prefix web run build
```

`check:tokens` uses binary-safe UTF-8 reads so NUL-bearing files (currently `EndpointTracePage.tsx`) are scanned. Legacy Phase 2–6 debt is capped by an explicit baseline in `scripts/check-tokens.mjs`; new files (including `src/styles/` and `src/lib/charts/`) have zero tolerance. `node scripts/check-tokens.mjs --strict` disables the legacy baseline and is expected to fail until Phases 2–6 reach zero.

ESLint enables `@eslint/js` + `typescript-eslint` recommended, React Hooks flat recommended, and `jsx-a11y` flat recommended rules, plus local rules banning raw inline styles (except CSS custom-property objects) and clickable `div`/`span`. No `jsx-a11y` rule is disabled. Narrow non-a11y exceptions exist only for untouched legacy files; they are commented in `web/eslint.config.js`.

## 2. Typography

Self-hosted fonts only (zero CDN requests):

- **Sans:** `"Inter Variable", ui-sans-serif, system-ui, sans-serif` (`--font-sans`)
- **Mono:** `"JetBrains Mono Variable", ui-monospace, SFMono-Regular, monospace` (`--font-mono`)

Weights are limited to **400 / 500 / 600**. Tailwind `font-bold` is mapped to 600 so existing `font-bold` usages cannot exceed the scale.

| Scale token | Size | Line-height | Usage |
| :--- | ---: | ---: | :--- |
| `--text-xs` / `--font-size-meta` | 12px | 1.5 | Caption/meta floor; never smaller than 12px |
| `--text-sm` / `--font-size-dense` | 14px | 1.5 | Dense tables, secondary/dense UI, monospace data |
| `--text-base` / `--font-size-body` | 16px | 1.5 | Body copy, inputs (16px prevents iOS zoom) |
| `--text-lg` | 18px | 1.5 | Card titles/emphasis |
| `--text-xl` | 20px | 1.25 | Section titles |
| `--text-2xl` / `--font-size-page-title` | 24px | 1.25 | Page title (`<h1>`) |
| `--text-3xl` / `--font-size-kpi-min` | 30px | 1.25 | KPI value minimum |
| `--text-4xl` / `--font-size-kpi-max` | 36px | 1.25 | KPI value maximum |

Semantic CSS classes (in `tokens.css`, `@layer components`):

| Class | Role | Key properties |
| :--- | :--- | :--- |
| `.type-page-title` | Page `<h1>` | 24px, 600, 1.25 line-height, `--foreground` |
| `.type-section-title` | Section `<h2>` | 20px, 600, 1.25, `--foreground` |
| `.type-card-title` | Card title | 18px, 600, 1.25, `--foreground` |
| `.type-body` | Body copy | 16px, 400, 1.5, `--foreground` |
| `.type-caption` | Meta/caption | 12px, 400, 1.5, `--muted-foreground` |
| `.type-kpi-value` | KPI number | 36px, 600, `tabular-nums`, tight tracking |
| `.type-mono-data` | IP/MAC/log/diff data | JetBrains Mono 14px, `tabular-nums` |

Rules:

- One `<h1>` per page; no skipped heading levels (`h1 → h2 → h3`).
- Use `tabular-nums` for KPI values, tables, timestamps, IPs/ports, and volumes.
- 12px is the absolute text floor; no `text-[10px]`/sub-12px text.
- Numbers use `Intl` formatters (`lib/format.ts`) rather than ad-hoc string math in new UI code.

## 3. Spacing & layout gutters

Base unit: **4px** (`--spacing: 4px`). Allowed scale:

| Token | Value |
| :--- | ---: |
| `--spacing-0` | 0px |
| `--spacing-1` | 4px |
| `--spacing-2` | 8px |
| `--spacing-3` | 12px |
| `--spacing-4` | 16px |
| `--spacing-6` | 24px |
| `--spacing-8` | 32px |
| `--spacing-12` | 48px |
| `--spacing-16` | 64px |
| `--spacing-24` | 96px |

Semantic roles:

| Token | Value | Usage |
| :--- | ---: | :--- |
| `--space-control-pad` | 12px | Control horizontal/vertical rhythm token |
| `--space-card-pad` | 24px | Card internal padding |
| `--space-item-gap` | 8px | Inline/stacked item gap |
| `--space-section-gap` | 24px | Gap between page sections |
| `--space-gutter-mobile` | 16px | Page gutter below 640px |
| `--space-gutter-tablet` | 24px | Page gutter 640–1023px |
| `--space-gutter-desktop` | 32px | Page gutter >=1024px |
| `--size-touch-target` | 44px (2.75rem) | Minimum touch target |
| `--gap-touch-min` | 8px | Minimum gap between touch targets |

## 4. Color tokens (Light & Dark)

All ratios below are measured by `scripts/check-contrast.mjs` using WCAG 2.1 relative luminance from the concrete token values in `themes.css` (>= 4.5:1 for normal text/buttons; >= 3.0:1 for UI/borders/focus/icons/charts). The gate checks **316 pairs** across both themes with **0 failures**.

### 4.1 Surfaces & core text

| Token | Light value | Dark value | Usage | Verified contrast (example) |
| :--- | :--- | :--- | :--- | :--- |
| `--surface-page` / `--background` | `#f8fafc` | `#0f172a` | Level 0 page surface | — |
| `--surface-card` / `--card` | `#ffffff` | `#1e293b` | Level 1 card surface | — |
| `--surface-popover` / `--popover` | `#ffffff` | `#1e293b` | Level 2 popover/dropdown/tooltip | — |
| `--surface-dialog` | `#ffffff` | `#1e293b` | Level 3 dialog surface | — |
| `--foreground` | `#0f172a` | `#f8fafc` | Primary text | on page 17.06 / 17.06; on card 17.85 / 13.98 |
| `--card-foreground` | `#0f172a` | `#f8fafc` | Text on card | on card 17.85 / 13.98 |
| `--popover-foreground` | `#0f172a` | `#f8fafc` | Text on popover | on popover 17.85 / 13.98 |
| `--muted` | `#f1f5f9` | `#334155` | Muted/disabled surface | — |
| `--muted-foreground` | `#475569` | `#cbd5e1` | Secondary text, captions | on page 7.24 / 12.02; on card 7.58 / 9.85 |
| `--secondary` | `#f1f5f9` | `#334155` | Secondary surface | — |
| `--secondary-foreground` | `#1e293b` | `#f8fafc` | Text on secondary | on secondary 13.35 / 9.90 |
| `--secondary-hover` | `#e2e8f0` | `#475569` | Secondary hover | hover 11.87 / 7.24 |
| `--accent` | `#e2e8f0` | `#334155` | Hover/selection surface | — |
| `--accent-foreground` | `#0f172a` | `#f8fafc` | Text on accent | on accent 14.48 / 9.90 |
| `--accent-hover` | `#cbd5e1` | `#475569` | Accent hover | hover 12.02 / 7.24 |
| `--primary` / `--brand` | `#1d4ed8` | `#60a5fa` | Enterprise Blue action/link | link text on page 6.41 / 7.02 |
| `--primary-foreground` / `--brand-foreground` | `#ffffff` | `#0f172a` | Text on primary/brand | button 6.70 / 7.02 |
| `--primary-hover` | `#1e40af` | `#93c5fd` | Primary hover | hover 8.72 / 9.90 |
| `--destructive` | `#b91c1c` | `#dc2626` | Destructive button/icon | button fg 6.47 / 4.83; icon on card >= 3.0 |
| `--destructive-foreground` | `#ffffff` | `#ffffff` | Text on destructive | button 6.47 / 4.83 |
| `--destructive-hover` | `#991b1b` | `#b91c1c` | Destructive hover | hover 8.31 / 6.47 |
| `--border` | `#64748b` | `#8493a8` | Default borders | on page 4.55 / 5.71; on card 4.76 / 4.68 |
| `--input` | `#64748b` | `#8493a8` | Input borders | on page 4.55 / 5.71 |
| `--ring` | `#2563eb` | `#60a5fa` | Focus ring | on page 4.94 / 7.02; on card 5.17 / 5.75 |
| `--overlay-scrim` | `rgba(15, 23, 42, 0.56)` | `rgba(2, 6, 23, 0.72)` | Modal/drawer scrim | — |

### 4.2 Semantic status roles

| Role | Token prefix | Light fg / bg / border | Dark fg / bg / border | Fg-on-bg contrast (L/D) |
| :--- | :--- | :--- | :--- | :--- |
| Success | `--success-` | `#166534` / `#dcfce7` / `#15803d` | `#86efac` / `#052e16` / `#22c55e` | 6.49 / 10.62 |
| Warning | `--warning-` | `#854d0e` / `#fef3c7` / `#a16207` | `#fde047` / `#422006` / `#eab308` | 6.15 / 11.06 |
| Danger | `--danger-` | `#991b1b` / `#fee2e2` / `#b91c1c` | `#fca5a5` / `#450a0a` / `#ef4444` | 6.80 / 8.51 |
| Info | `--info-` | `#1e40af` / `#dbeafe` / `#1d4ed8` | `#93c5fd` / `#172554` / `#60a5fa` | 7.15 / 8.15 |

### 4.3 UTM severity scale

| Severity | Token prefix | Light fg / bg / border | Dark fg / bg / border | Fg-on-bg (L/D) |
| :--- | :--- | :--- | :--- | :--- |
| Critical | `--severity-critical-` | `#7e22ce` / `#f3e8ff` / `#7e22ce` | `#d8b4fe` / `#3b0764` / `#c084fc` | 5.92 / 8.48 |
| High | `--severity-high-` | `#9a3412` / `#ffedd5` / `#c2410c` | `#fdba74` / `#431407` / `#fb923c` | 6.38 / 9.28 |
| Medium | `--severity-medium-` | `#854d0e` / `#fef3c7` / `#a16207` | `#fde047` / `#422006` / `#eab308` | 6.15 / 11.06 |
| Low | `--severity-low-` | `#1e40af` / `#dbeafe` / `#1d4ed8` | `#93c5fd` / `#172554` / `#60a5fa` | 7.15 / 8.15 |
| Info | `--severity-info-` | `#155e75` / `#cffafe` / `#0e7490` | `#67e8f9` / `#083344` / `#22d3ee` | 6.49 / 9.24 |

### 4.4 Diff colors

| Token | Light | Dark | Verified contrast |
| :--- | :--- | :--- | :--- |
| `--diff-removed-bg` / `--diff-removed-fg` | `#fee2e2` / `#991b1b` | `#450a0a` / `#fca5a5` | fg on bg 6.80 / 8.51 |
| `--diff-added-bg` / `--diff-added-fg` | `#dcfce7` / `#166534` | `#052e16` / `#86efac` | fg on bg 6.49 / 10.62 |

### 4.5 Categorical chart palette (8 colors)

The same colorblind-aware palette is used in both themes and verified against **both** card surfaces (`#ffffff` and `#1e293b`), so series remain readable in either mode. Do not rely on color alone: always include legends, labels, and a table/text alternative where data is actionable.

| Token | Value | Suggested series role | Contrast vs light card | Contrast vs dark card |
| :--- | :--- | :--- | ---: | ---: |
| `--chart-1` | `#3478bd` | Blue | 4.60 | 3.18 |
| `--chart-2` | `#c05621` | Vermillion/orange | 4.57 | 3.20 |
| `--chart-3` | `#2a8cb8` | Sky/cyan | 3.79 | 3.86 |
| `--chart-4` | `#0f8f7e` | Bluish green/teal | 4.00 | 3.66 |
| `--chart-5` | `#9c8219` | Gold/amber | 3.74 | 3.92 |
| `--chart-6` | `#a855b0` | Purple/magenta | 4.57 | 3.20 |
| `--chart-7` | `#c05070` | Rose/crimson | 4.54 | 3.22 |
| `--chart-8` | `#8f6f52` | Brown/neutral | 4.60 | 3.18 |

## 5. Radii, elevation & motion

### Radius

| Token | Value | Usage |
| :--- | ---: | :--- |
| `--radius-sm` | 6px | Small controls/badges |
| `--radius-md` | 8px | Buttons, inputs, selects |
| `--radius-lg` | 12px | Cards/panels |
| `--radius-xl` | 16px | Dialogs/large containers |
| `--radius-full` | 9999px | Pills/avatars |

### Elevation

| Level | Tokens | Contract |
| :--- | :--- | :--- |
| 0 | `--surface-page`, `--elevation-0: none` | Page background; no shadow |
| 1 | `--surface-card`, `--elevation-1` | Card: 1px border + minimal shadow in Light; surface lightness + border in Dark (no shadow) |
| 2 | `--surface-popover`, `--elevation-2` | Popover/dropdown: 1px border + restrained shadow; Dark uses 1px border ring |
| 3 | `--surface-dialog`, `--overlay-scrim`, `--elevation-3` | Dialog over scrim; no glow/neon |

No glows, gradients, glassmorphism, or decorative drop shadows.

### Motion

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--duration-fast` | 150ms | Hover/focus/toggle micro-transitions |
| `--duration-normal` | 200ms | Disclosure/dialog transitions |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | Standard easing |
| `--disabled-opacity` | 0.5 | Disabled control opacity |

`web/src/index.css` preserves the global `@media (prefers-reduced-motion: reduce)` rule, reducing animation/transition durations to 0.01ms and disabling smooth scrolling. Do not add decorative/looping animations.

## 6. Focus, interactive states & touch targets

Focus standard: `--ring` color, **2px ring + 2px offset** (`--focus-ring-width: 2px`, `--focus-ring-offset: 2px`), using Tailwind `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2` or equivalent outline. Never remove the visible focus indicator.

| State | Contract | Tokens / behavior |
| :--- | :--- | :--- |
| Default | Resting component styling | Base semantic tokens; text >= 4.5:1 |
| Hover | Subtle background/border shift; no layout shift | `--primary-hover`, `--secondary-hover`, `--accent-hover`, `--destructive-hover`; keep text contrast |
| Focus-visible | Always visible for keyboard users | 2px `--ring` ring + 2px offset; never `outline-none` without a replacement |
| Active/pressed | Same hover token + pressed affordance; no bounce | Hover tokens; avoid transforms that move surrounding layout |
| Disabled | Non-interactive and clearly muted | `opacity: var(--disabled-opacity)`, `disabled` attribute, cursor not-allowed; never use disabled text as the only explanation |
| Loading | Preserve layout; announce status | Region: skeleton (`aria-busy`); button: inline spinner only when needed + disabled; no full-page spinner as primary loader |
| Selected | Persistent selected state, not color alone | `--accent`/`--primary` surface + checkmark/indicator or `aria-pressed`/`aria-selected` |
| Invalid | Field-level error with text + border + `aria-invalid` | `--danger-border`, `--danger-fg`, `--danger-bg`; error text linked via `aria-describedby` |

Touch target rule: every interactive control must provide an effective hit area of at least **44 × 44px** with at least **8px** between adjacent touch targets.

Exception policy:

- Inline text links inside prose may use the text line box, but must still have visible focus.
- Dense icon buttons in desktop data grids may display a 16–20px glyph, but must carry padding or an invisible hit target so the **effective** clickable box is >= 44 × 44px (pointer: coarse / touch screens must meet this without exception).
- Never shrink a primary action or navigation item below 44 × 44px.

## 7. ECharts theme builder

Use `web/src/lib/charts/theme.ts` for all ECharts options in Phases 2–6:

```ts
import { buildEChartsTheme, CHART_PALETTE, resolveChartTokens } from "@/lib/charts/theme";

const theme = buildEChartsTheme(mode); // "light" | "dark"
```

Contract:

- `buildEChartsTheme(mode, tokens?)` resolves `--background`, `--foreground`, `--card`, `--popover`, `--popover-foreground`, `--border`, `--muted`, `--muted-foreground`, and `--chart-1..8`.
- It reads live CSS custom properties from `getComputedStyle(document.documentElement)` when available and falls back to deterministic values parsed from `themes.css` (`?raw`), so there is one token source of truth.
- The returned theme contains **zero** `var(--...)` strings: canvas gets concrete colors only. Passing an unresolved `var(...)` value throws.
- The theme includes the 8-color palette, axis/grid/tooltip/legend styles, and Inter font family.
- Components still need a `role="img"` + `aria-label` wrapper and a table/text alternative for actionable data (Phase 2/5 work; not changed in Phase 1).

## 8. Responsive behavior matrix

| Viewport | Gutter | Shell / navigation | Filters & cards | Tables / charts / detail |
| :--- | ---: | :--- | :--- | :--- |
| `<640px` (e.g. 360, 390) | 16px | Mobile header + drawer navigation (no fixed desktop sidebar); 44px targets | Filters stack full width; cards single column | Tables scroll horizontally inside their own container (no page-level horizontal scroll); charts use full width; diff/raw detail stack vertically |
| `640–1023px` (e.g. 768) | 24px | Drawer or compact rail; navigation remains reachable | Two-column filter/card grids where they fit | Tables stay inside overflow wrappers; Sankey/map get minimum readable height and optional scroll/table view |
| `>=1024px` (e.g. 1024, 1440) | 32px | Persistent sidebar; collapsible rail allowed | Multi-column KPI/card grids; filter bar wraps cleanly | Charts resize via ResizeObserver; wide pages use comfortable max-width, not edge-to-edge stretching |

Pages/primitives are updated in Phases 2–6; this matrix is the contract they must meet. No page should rely on a fixed 256px sidebar on phone widths.

## 9. Do / Don't checklist

**Do**

- Use semantic Tailwind/theme tokens (`bg-card`, `text-foreground`, `text-muted-foreground`, `bg-success-bg`, `text-danger-fg`, `border-border`, `ring-ring`).
- Use `--chart-1..8` via `buildEChartsTheme`, with legends/labels and table alternatives.
- Use self-hosted Inter/JetBrains Mono, semantic `.type-*` classes, and `tabular-nums` for data.
- Provide skeleton loading (`aria-busy`), explicit empty/error states, retry actions, and real last-updated timestamps (`dataUpdatedAt`).
- Use semantic `<button>`, `<a>`, `<label>`/`for`, `aria-label` for icon-only controls, and 44px touch targets.
- Use sentence-case English copy, active voice, and verb-first buttons (e.g. "Save changes", "Run query", "Export CSV").
- Keep friendly error guidance, especially for ClickHouse timeout/limit responses.

**Don't**

- No hardcoded hex/rgb/hsl in components; no named Tailwind palette classes (`red-*`, `emerald-*`, `amber-*`, `black/60`, `text-white`, etc.).
- No arbitrary Tailwind values like `max-h-[90vh]`, `min-w-[8rem]`, `transition-[width]`, `[&>svg]` (Radix `data-[...]`/`aria-[...]` selectors are allowed).
- No raw `style={{ ... }}` except CSS custom-property objects (`style={{ "--chart-height": value }}`).
- No clickable `<div>`/`<span>`; no icon-only button without `aria-label`; no placeholder as a label.
- No text below 12px; no effective touch target below 44px; no full-page spinner as primary loader; no raw error code as headline.
- No emoji in UI; no gradients, glassmorphism, neon glows, decorative animations, or heavy shadows.
- No external font/CDN URLs; no `any` types; no page-level horizontal scroll.
- No route/API/DTO/`useGlobalFilters()` param renames without explicit later-phase approval.

## 10. English copywriting rules & domain glossary

### Copywriting rules

1. Write in **English, sentence case** (headings, labels, buttons, empty states, errors); do not use Title Case for sentences or ALL CAPS for emphasis.
2. Use **active voice** and the second person sparingly; prefer direct instructions: "Narrow the time range or add a device filter."
3. Buttons are **verb-first** and 1–3 words: "Save changes", "Run query", "Retry", "Export CSV" (not "Submit" or "OK" for destructive actions).
4. Executive copy explains impact first, with minimal jargon; engineer copy may use precise protocol/field names in monospace.
5. Errors must state what happened, why (if known), and the next action; never surface raw backend error codes as the headline. Map `clickhouse_timeout`, `clickhouse_limit`, `forbidden`, `unauthorized`, `validation`, `not_found`, `conflict` via friendly guidance.
6. Use `Intl` for numbers/dates/bytes; keep units explicit (`ms`, `%`, `Mbps`, bytes) and avoid ambiguous abbreviations.

### Locked domain glossary

| Term | Locked meaning / rule |
| :--- | :--- |
| **CPS** | Connections per second, taken **exclusively** from `fgt_device_health.setup_rate_cps` (perf-stat `setuprate`, `logid` `0100040704`). Never derive CPS from traffic log row counts; traffic log count is EPS, not CPS. |
| **Bandwidth / Traffic Volume** | Syslog-based **Traffic Volume Accounting** from `eff_sentbyte`/`eff_rcvdbyte` (anti-double-count normalized). Never describe it as wire-rate or SNMP `ifHCInOctets` precision; keep the methodology note visible. |
| **Sessions completed** | Count of sessions excluding start/keep-alive log IDs (`logid NOT IN ('0000000015','0000000020')`), never raw traffic row count. |
| **ClickHouse guardrails** | API enforces 30s query timeout and 50M rows read limit. Error copy must advise narrowing the time range or adding `devid`/`vd` filters. |
| **Device / VDOM** | A FortiGate appliance (`devid`) and its virtual domain (`vd`). |
| **Site / HA Group** | Business metadata from PostgreSQL; used for executive labels, grouping, and ISP capacity links. |
| **SD-WAN / Healthcheck** | SD-WAN performance probe with `latency_ms`, `jitter_ms`, `packetloss_pc`, and status timeline; SLA capacity comes from ISP link metadata (`vwlname`). |
| **SSL-VPN / IPsec** | Remote-access and tunnel VPN telemetry. Brute-force copy refers to `ssl-login-fail`; IPsec copy refers to tunnel flapping. |
| **UTM** | Unified Threat Management events (IPS, WebFilter, DNS, AV, App Control, DoS). Severity scale: `critical`, `high`, `medium`, `low`, `info`. |
| **Config Audit / Before vs After** | Configuration change trail (`0100044544`–`0100044548`) with parsed diff; if `cfgattr_parse_ok=false`, show raw `cfgattr_raw` and label it as raw fallback. |
| **Top Talkers / Scan suspected** | Source talkers ranked by bytes; scan suspicion from high unique destination IP/port counts (`uniq_dst_ips`, `uniq_dst_ports`). |
| **Policy hygiene / Zero-hit** | Policies with no hits in the rollup window; label `zero-hit`, not "unused" without qualification. |
| **Passive syslog** | 100% passive reception on UDP `5142`; the product never calls FortiGate REST APIs and stores no firewall API tokens. |

## 11. Phase 1 migration notes (for Phase 2+)

- **Phase 2** should switch primitives (`Button`, `Badge`, `Card`, etc.) to semantic tokens and 44px targets; replace named palette utilities and inline height styles with tokens/CSS custom properties.
- **Phase 2/5** should wire `buildEChartsTheme()` into `ChartContainer`/chart builders and replace `var(--...)` canvas colors in `WorldChoropleth`; add table alternatives.
- **Phase 3** should rebuild `AppShell`/`GlobalFilterBar` responsive behavior per §8 and address the frozen `site` filter/contract decision separately.
- **Phase 4–6** should migrate copy to the English rules above and remove the remaining `id-ID` formatter/chart-axis strings where English is required.
- **Phase 5** should remove the NUL-byte regex in `EndpointTracePage.tsx` and the legacy ESLint/token baseline entries as they are fixed; never expand the baseline.
- **Phase 7** should monitor bundle/CSS/font size and keep the contrast/token gates green; consider latin-subset font imports if the bundled font payload is too large for field use.
