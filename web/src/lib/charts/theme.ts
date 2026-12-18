import themesCss from "../../styles/themes.css?raw";

export type ChartThemeMode = "light" | "dark";

export type ChartPalette = readonly [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

export interface ResolvedChartTokens {
  background: string;
  foreground: string;
  card: string;
  popover: string;
  popoverForeground: string;
  border: string;
  muted: string;
  mutedForeground: string;
  accentHover: string;
  textPrimary: string;
  textSecondary: string;
  warningBg: string;
  warningBorder: string;
  dangerFg: string;
  chart: ChartPalette;
}

interface AxisTheme {
  axisLine: { show: boolean; lineStyle: { color: string } };
  axisTick: { show: boolean; lineStyle: { color: string } };
  axisLabel: { color: string };
  splitLine: { show: boolean; lineStyle: { color: string } };
  splitArea: { show: boolean };
}

export interface EChartsTheme {
  color: ChartPalette;
  backgroundColor: string;
  textStyle: { fontFamily: string; color: string; fontSize: number };
  title: {
    textStyle: { color: string; fontWeight: number };
    subtextStyle: { color: string };
  };
  legend: {
    textStyle: { color: string };
    inactiveColor: string;
    pageTextStyle: { color: string };
  };
  tooltip: {
    backgroundColor: string;
    borderColor: string;
    borderWidth: number;
    textStyle: { color: string; fontFamily: string };
    axisPointer: {
      lineStyle: { color: string };
      crossStyle: { color: string };
    };
  };
  grid: { borderColor: string; containLabel: boolean };
  categoryAxis: AxisTheme;
  valueAxis: AxisTheme;
  timeAxis: AxisTheme;
  logAxis: AxisTheme;
}

const CHART_FONT_FAMILY = "Inter Variable, ui-sans-serif, system-ui, sans-serif";
const CHART_TOKEN_NAMES = [
  "--chart-1",
  "--chart-2",
  "--chart-3",
  "--chart-4",
  "--chart-5",
  "--chart-6",
  "--chart-7",
  "--chart-8",
] as const;

const SIMPLE_TOKEN_MAP = {
  background: "--background",
  foreground: "--foreground",
  card: "--card",
  popover: "--popover",
  popoverForeground: "--popover-foreground",
  border: "--border",
  muted: "--muted",
  mutedForeground: "--muted-foreground",
  accentHover: "--accent-hover",
  textPrimary: "--foreground",
  textSecondary: "--muted-foreground",
  warningBg: "--warning-bg",
  warningBorder: "--warning-border",
  dangerFg: "--danger-fg",
} as const satisfies Record<Exclude<keyof ResolvedChartTokens, "chart">, string>;

const SELECTOR_BY_MODE: Record<ChartThemeMode, string> = {
  light: ":root",
  dark: ".dark",
};

type SimpleTokenKey = Exclude<keyof ResolvedChartTokens, "chart">;

const SIMPLE_TOKEN_KEYS = Object.keys(SIMPLE_TOKEN_MAP) as SimpleTokenKey[];

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function extractBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([\\s\\S]*?)\\}`));
  if (!match?.[1]) {
    throw new Error(`Unable to read CSS token block "${selector}" from themes.css`);
  }
  return match[1];
}

function parseRawTokens(css: string, selector: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const declaration of extractBlock(stripCssComments(css), selector).split(";")) {
    const trimmed = declaration.trim();
    if (!trimmed.startsWith("--")) continue;
    const colon = trimmed.indexOf(":");
    if (colon < 0) continue;
    const name = trimmed.slice(0, colon).trim();
    const value = trimmed.slice(colon + 1).trim();
    if (name && value) tokens[name] = value;
  }
  return tokens;
}

function assertConcreteColor(value: string, label: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${label} resolved to an empty color`);
  if (trimmed.includes("var(")) {
    throw new Error(`${label} must resolve to a concrete color, got "${trimmed}"`);
  }
  return trimmed;
}

function readRawToken(
  tokens: Record<string, string>,
  name: string,
  label: string,
): string {
  const value = tokens[name];
  if (!value) throw new Error(`Missing ${name} in ${label}`);
  return assertConcreteColor(value, `${label} ${name}`);
}

function buildFallbackTokens(mode: ChartThemeMode): ResolvedChartTokens {
  const raw = parseRawTokens(themesCss, SELECTOR_BY_MODE[mode]);
  const simple = Object.fromEntries(
    Object.entries(SIMPLE_TOKEN_MAP).map(([key, cssVar]) => [
      key,
      readRawToken(raw, cssVar, `${mode} token fallback`),
    ]),
  ) as Record<Exclude<keyof ResolvedChartTokens, "chart">, string>;
  const chart = CHART_TOKEN_NAMES.map((name) =>
    readRawToken(raw, name, `${mode} chart token fallback`),
  ) as unknown as ChartPalette;

  return {
    ...simple,
    chart,
  };
}

const FALLBACK_TOKENS: Record<ChartThemeMode, ResolvedChartTokens> = {
  light: buildFallbackTokens("light"),
  dark: buildFallbackTokens("dark"),
};

/** The 8-color colorblind-aware categorical palette from the shared token layer. */
export const CHART_PALETTE: ChartPalette = FALLBACK_TOKENS.light.chart;

function validateResolvedTokens(tokens: ResolvedChartTokens, label: string): ResolvedChartTokens {
  const validated = {} as Record<SimpleTokenKey, string>;
  for (const key of SIMPLE_TOKEN_KEYS) {
    validated[key] = assertConcreteColor(tokens[key], `${label}.${key}`);
  }
  if (tokens.chart.length !== 8) {
    throw new Error(`${label}.chart must contain exactly 8 colors`);
  }
  const chart = tokens.chart.map((color, index) =>
    assertConcreteColor(color, `${label}.chart[${index}]`),
  ) as unknown as ChartPalette;
  return { ...validated, chart };
}

interface DomTokenOverrides {
  simple: Partial<Record<SimpleTokenKey, string>>;
  chart: Array<string | undefined>;
}

function readDomTokenOverrides(mode: ChartThemeMode): DomTokenOverrides | null {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") {
    return null;
  }
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string): string | undefined => {
    const value = styles.getPropertyValue(name).trim();
    return value ? assertConcreteColor(value, `DOM ${mode} ${name}`) : undefined;
  };
  const simple: Partial<Record<SimpleTokenKey, string>> = {};
  for (const key of SIMPLE_TOKEN_KEYS) {
    const value = read(SIMPLE_TOKEN_MAP[key]);
    if (value) simple[key] = value;
  }
  return {
    simple,
    chart: CHART_TOKEN_NAMES.map((name) => read(name)),
  };
}

/**
 * Resolves chart tokens for a theme. Live CSS custom properties are read from
 * the DOM when available; deterministic fallbacks are parsed from the same
 * themes.css tokens so canvas rendering never receives `var(--...)`.
 */
export function resolveChartTokens(
  mode: ChartThemeMode,
  tokens?: ResolvedChartTokens,
): ResolvedChartTokens {
  if (tokens) return validateResolvedTokens(tokens, `chart-tokens-${mode}`);
  const fallback = FALLBACK_TOKENS[mode];
  const domOverrides = readDomTokenOverrides(mode);
  if (!domOverrides) return fallback;
  const chart = fallback.chart.map((color, index) => domOverrides.chart[index] ?? color) as unknown as ChartPalette;
  return validateResolvedTokens(
    {
      ...fallback,
      ...domOverrides.simple,
      chart,
    },
    `resolved-${mode}`,
  );
}

function buildAxisTheme(tokens: ResolvedChartTokens): AxisTheme {
  return {
    axisLine: { show: true, lineStyle: { color: tokens.border } },
    axisTick: { show: true, lineStyle: { color: tokens.border } },
    axisLabel: { color: tokens.mutedForeground },
    splitLine: { show: true, lineStyle: { color: tokens.border } },
    splitArea: { show: false },
  };
}

/**
 * Builds a concrete, token-backed ECharts theme object for Light or Dark mode.
 * The returned object contains no CSS `var(...)` strings, so it is safe for
 * ECharts canvas rendering.
 */
export function buildEChartsTheme(
  mode: ChartThemeMode,
  tokens?: ResolvedChartTokens,
): EChartsTheme {
  const resolved = resolveChartTokens(mode, tokens);
  const axis = buildAxisTheme(resolved);
  return {
    color: resolved.chart,
    backgroundColor: "transparent",
    textStyle: {
      fontFamily: CHART_FONT_FAMILY,
      color: resolved.foreground,
      fontSize: 12,
    },
    title: {
      textStyle: { color: resolved.foreground, fontWeight: 600 },
      subtextStyle: { color: resolved.mutedForeground },
    },
    legend: {
      textStyle: { color: resolved.foreground },
      inactiveColor: resolved.mutedForeground,
      pageTextStyle: { color: resolved.mutedForeground },
    },
    tooltip: {
      backgroundColor: resolved.popover,
      borderColor: resolved.border,
      borderWidth: 1,
      textStyle: { color: resolved.popoverForeground, fontFamily: CHART_FONT_FAMILY },
      axisPointer: {
        lineStyle: { color: resolved.border },
        crossStyle: { color: resolved.border },
      },
    },
    grid: { borderColor: resolved.border, containLabel: true },
    categoryAxis: axis,
    valueAxis: axis,
    timeAxis: axis,
    logAxis: axis,
  };
}
