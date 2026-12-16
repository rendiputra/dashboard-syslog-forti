#!/usr/bin/env node
/**
 * WCAG 2.1 AA contrast gate for the Light/Dark design tokens.
 *
 * Reads concrete color tokens from src/styles/themes.css, converts sRGB hex,
 * rgb()/rgba(), and oklch() values to linear-light sRGB, and checks every
 * required pair. Normal text/button pairs require >= 4.5:1; large text, UI
 * borders, focus rings, icons, and chart series require >= 3.0:1.
 *
 * Usage:
 *   node scripts/check-contrast.mjs
 *   node scripts/check-contrast.mjs --json
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const THEMES_CSS_PATH = fileURLToPath(new URL("../src/styles/themes.css", import.meta.url));
const THEME_NAMES = ["light", "dark"];
const SELECTORS = { light: ":root", dark: ".dark" };

const CATEGORY_TEXT = "Text, buttons & badges";
const CATEGORY_UI = "UI borders, focus & icons";
const CATEGORY_CHART_LIGHT = "Chart palette vs light card";
const CATEGORY_CHART_DARK = "Chart palette vs dark card";
const CATEGORY_ORDER = [CATEGORY_TEXT, CATEGORY_UI, CATEGORY_CHART_LIGHT, CATEGORY_CHART_DARK];
const REQUIRED_TEXT = 4.5;
const REQUIRED_UI = 3.0;

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function extractCssBlock(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([\\s\\S]*?)\\}`));
  if (!match || !match[1]) {
    throw new Error(`Could not find CSS block "${selector}" in ${THEMES_CSS_PATH}`);
  }
  return match[1];
}

function parseTokenBlock(block) {
  const tokens = {};
  for (const declaration of block.split(";")) {
    const trimmed = declaration.trim();
    if (!trimmed.startsWith("--")) continue;
    const colon = trimmed.indexOf(":");
    if (colon === -1) continue;
    const name = trimmed.slice(2, colon).trim();
    const value = trimmed.slice(colon + 1).trim();
    if (name && value) tokens[name] = value;
  }
  return tokens;
}

function loadThemes() {
  const css = stripCssComments(readFileSync(THEMES_CSS_PATH, "utf8"));
  const themes = {};
  for (const name of THEME_NAMES) {
    themes[name] = parseTokenBlock(extractCssBlock(css, SELECTORS[name]));
  }
  return themes;
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function srgbChannelToLinear(channel) {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function parseAlpha(raw, label) {
  if (raw === undefined || raw.trim() === "") return 1;
  const text = raw.trim();
  const value = text.endsWith("%") ? Number.parseFloat(text.slice(0, -1)) / 100 : Number.parseFloat(text);
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${label}: invalid alpha "${raw}"`);
  }
  if (value < 1) {
    throw new Error(`${label}: translucent color "${raw}" is not supported in contrast pairs`);
  }
  return value;
}

function parseHexColor(raw, label) {
  const hex = raw.slice(1);
  let r;
  let g;
  let b;
  let alpha = 1;
  if (hex.length === 3 || hex.length === 4) {
    r = Number.parseInt(hex[0] + hex[0], 16);
    g = Number.parseInt(hex[1] + hex[1], 16);
    b = Number.parseInt(hex[2] + hex[2], 16);
    if (hex.length === 4) alpha = parseAlpha(String(Number.parseInt(hex[3] + hex[3], 16) / 255), label);
  } else if (hex.length === 6 || hex.length === 8) {
    r = Number.parseInt(hex.slice(0, 2), 16);
    g = Number.parseInt(hex.slice(2, 4), 16);
    b = Number.parseInt(hex.slice(4, 6), 16);
    if (hex.length === 8) alpha = parseAlpha(String(Number.parseInt(hex.slice(6, 8), 16) / 255), label);
  } else {
    throw new Error(`${label}: unsupported hex color "${raw}"`);
  }
  if ([r, g, b].some((part) => Number.isNaN(part))) {
    throw new Error(`${label}: invalid hex color "${raw}"`);
  }
  if (alpha < 1) throw new Error(`${label}: translucent color "${raw}" is not supported in contrast pairs`);
  return {
    rLin: srgbChannelToLinear(r / 255),
    gLin: srgbChannelToLinear(g / 255),
    bLin: srgbChannelToLinear(b / 255),
  };
}

function parseRgbComponent(raw, label) {
  const text = raw.trim();
  const value = text.endsWith("%") ? (Number.parseFloat(text.slice(0, -1)) / 100) * 255 : Number.parseFloat(text);
  if (!Number.isFinite(value) || value < 0 || value > 255) {
    throw new Error(`${label}: invalid rgb component "${raw}"`);
  }
  return value / 255;
}

function parseRgbColor(raw, label) {
  const open = raw.indexOf("(");
  const inner = raw.slice(open + 1, -1).trim();
  const slashParts = inner.split("/");
  const colorText = (slashParts[0] ?? "").trim();
  let alphaPart = slashParts[1];
  const parts = colorText.split(/[\s,]+/).filter(Boolean);
  if (parts.length === 4 && alphaPart === undefined) {
    alphaPart = parts.pop();
  }
  if (parts.length !== 3) {
    throw new Error(`${label}: invalid rgb color "${raw}"`);
  }
  parseAlpha(alphaPart, label);
  const r = parseRgbComponent(parts[0], label);
  const g = parseRgbComponent(parts[1], label);
  const b = parseRgbComponent(parts[2], label);
  return {
    rLin: srgbChannelToLinear(r),
    gLin: srgbChannelToLinear(g),
    bLin: srgbChannelToLinear(b),
  };
}

function parseAngleDegrees(raw, label) {
  const text = raw.trim().toLowerCase();
  let value;
  if (text.endsWith("deg")) value = Number.parseFloat(text.slice(0, -3));
  else if (text.endsWith("rad")) value = (Number.parseFloat(text.slice(0, -3)) * 180) / Math.PI;
  else if (text.endsWith("turn")) value = Number.parseFloat(text.slice(0, -4)) * 360;
  else value = Number.parseFloat(text);
  if (!Number.isFinite(value)) throw new Error(`${label}: invalid hue "${raw}"`);
  return value;
}

function parseOklchColor(raw, label) {
  const open = raw.indexOf("(");
  const inner = raw.slice(open + 1, -1).trim();
  const slashParts = inner.split("/");
  parseAlpha(slashParts[1], label);
  const parts = (slashParts[0] ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length !== 3) throw new Error(`${label}: invalid oklch color "${raw}"`);
  let lightness = Number.parseFloat(parts[0]);
  if (parts[0].endsWith("%")) lightness /= 100;
  let chroma = Number.parseFloat(parts[1]);
  if (parts[1].endsWith("%")) chroma = (chroma / 100) * 0.4;
  const hue = (parseAngleDegrees(parts[2], label) * Math.PI) / 180;
  if (!Number.isFinite(lightness) || !Number.isFinite(chroma)) {
    throw new Error(`${label}: invalid oklch color "${raw}"`);
  }
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const lPrime = lightness + 0.3963377774 * a + 0.2158037573 * b;
  const mPrime = lightness - 0.1055613458 * a - 0.0638541728 * b;
  const sPrime = lightness - 0.0894841775 * a - 1.291485548 * b;
  const l = lPrime ** 3;
  const m = mPrime ** 3;
  const s = sPrime ** 3;
  return {
    rLin: clamp01(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gLin: clamp01(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    bLin: clamp01(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

function parseColor(raw, label) {
  const value = raw.trim();
  if (value.startsWith("#")) return parseHexColor(value, label);
  if (/^rgba?\(/i.test(value)) return parseRgbColor(value, label);
  if (/^oklch\(/i.test(value)) return parseOklchColor(value, label);
  throw new Error(`${label}: unsupported color format "${raw}"`);
}

function relativeLuminance(color) {
  return 0.2126 * color.rLin + 0.7152 * color.gLin + 0.0722 * color.bLin;
}

function contrastRatio(foreground, background) {
  const fg = relativeLuminance(foreground);
  const bg = relativeLuminance(background);
  const lighter = Math.max(fg, bg);
  const darker = Math.min(fg, bg);
  return (lighter + 0.05) / (darker + 0.05);
}

function requireToken(tokens, theme, name) {
  const value = tokens[name];
  if (!value) throw new Error(`Missing token --${name} in ${theme} theme`);
  return value;
}

function buildPairs(themes) {
  const pairs = [];

  function addPairValues(theme, category, label, fgValue, bgValue, required) {
    const fg = parseColor(fgValue, `${theme} ${label} foreground`);
    const bg = parseColor(bgValue, `${theme} ${label} background`);
    const rawRatio = contrastRatio(fg, bg);
    pairs.push({
      theme,
      category,
      label,
      foreground: fgValue,
      background: bgValue,
      ratio: Number(rawRatio.toFixed(3)),
      required,
      passed: rawRatio + 1e-9 >= required,
    });
  }

  function addPair(theme, category, label, fgToken, bgToken, required) {
    const tokens = themes[theme];
    addPairValues(
      theme,
      category,
      label,
      requireToken(tokens, theme, fgToken),
      requireToken(tokens, theme, bgToken),
      required,
    );
  }

  for (const theme of THEME_NAMES) {
    const tokens = themes[theme];

    // Text foregrounds on their surfaces.
    for (const surface of ["background", "card", "popover", "surface-dialog"]) {
      addPair(theme, CATEGORY_TEXT, `foreground on ${surface}`, "foreground", surface, REQUIRED_TEXT);
      addPair(theme, CATEGORY_TEXT, `muted-foreground on ${surface}`, "muted-foreground", surface, REQUIRED_TEXT);
      addPair(theme, CATEGORY_TEXT, `primary link text on ${surface}`, "primary", surface, REQUIRED_TEXT);
      addPair(theme, CATEGORY_TEXT, `brand text on ${surface}`, "brand", surface, REQUIRED_TEXT);
    }
    addPair(theme, CATEGORY_TEXT, "foreground on muted", "foreground", "muted", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "muted-foreground on muted", "muted-foreground", "muted", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "card-foreground on card", "card-foreground", "card", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "popover-foreground on popover", "popover-foreground", "popover", REQUIRED_TEXT);

    // Buttons and badges.
    addPair(theme, CATEGORY_TEXT, "primary button", "primary-foreground", "primary", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "primary button hover", "primary-foreground", "primary-hover", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "brand button", "brand-foreground", "brand", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "secondary button", "secondary-foreground", "secondary", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "secondary button hover", "secondary-foreground", "secondary-hover", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "accent button", "accent-foreground", "accent", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "accent button hover", "accent-foreground", "accent-hover", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "destructive button", "destructive-foreground", "destructive", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "destructive button hover", "destructive-foreground", "destructive-hover", REQUIRED_TEXT);

    // Semantic status roles: success/warning/danger/info.
    for (const role of ["success", "warning", "danger", "info"]) {
      addPair(theme, CATEGORY_TEXT, `${role} text on bg`, `${role}-fg`, `${role}-bg`, REQUIRED_TEXT);
      for (const surface of ["background", "card", "popover", "surface-dialog"]) {
        addPair(theme, CATEGORY_TEXT, `${role} text on ${surface}`, `${role}-fg`, surface, REQUIRED_TEXT);
        addPair(theme, CATEGORY_UI, `${role} border on ${surface}`, `${role}-border`, surface, REQUIRED_UI);
      }
      addPair(theme, CATEGORY_UI, `${role} border on bg`, `${role}-border`, `${role}-bg`, REQUIRED_UI);
    }

    // UTM severity scale.
    for (const severity of ["critical", "high", "medium", "low", "info"]) {
      const prefix = `severity-${severity}`;
      addPair(theme, CATEGORY_TEXT, `${severity} text on bg`, `${prefix}-fg`, `${prefix}-bg`, REQUIRED_TEXT);
      for (const surface of ["background", "card", "popover", "surface-dialog"]) {
        addPair(theme, CATEGORY_TEXT, `${severity} text on ${surface}`, `${prefix}-fg`, surface, REQUIRED_TEXT);
        addPair(theme, CATEGORY_UI, `${severity} border on ${surface}`, `${prefix}-border`, surface, REQUIRED_UI);
      }
      addPair(theme, CATEGORY_UI, `${severity} border on bg`, `${prefix}-border`, `${prefix}-bg`, REQUIRED_UI);
    }

    // Diff colors.
    addPair(theme, CATEGORY_TEXT, "diff removed text on bg", "diff-removed-fg", "diff-removed-bg", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "diff added text on bg", "diff-added-fg", "diff-added-bg", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "diff removed text on card", "diff-removed-fg", "card", REQUIRED_TEXT);
    addPair(theme, CATEGORY_TEXT, "diff added text on card", "diff-added-fg", "card", REQUIRED_TEXT);

    // Borders, inputs, focus ring, and destructive icon usage.
    for (const token of ["border", "input", "ring"]) {
      for (const surface of ["background", "card", "popover", "surface-dialog", "muted"]) {
        addPair(theme, CATEGORY_UI, `${token} on ${surface}`, token, surface, REQUIRED_UI);
      }
    }
    for (const surface of ["background", "card", "popover", "surface-dialog"]) {
      addPair(theme, CATEGORY_UI, `destructive icon on ${surface}`, "destructive", surface, REQUIRED_UI);
    }

    // 8-color categorical chart palette checked against BOTH card surfaces.
    for (let index = 1; index <= 8; index += 1) {
      const chartToken = `chart-${index}`;
      const chartValue = requireToken(tokens, theme, chartToken);
      addPairValues(
        theme,
        CATEGORY_CHART_LIGHT,
        `${chartToken} on light card`,
        chartValue,
        requireToken(themes.light, "light", "card"),
        REQUIRED_UI,
      );
      addPairValues(
        theme,
        CATEGORY_CHART_DARK,
        `${chartToken} on dark card`,
        chartValue,
        requireToken(themes.dark, "dark", "card"),
        REQUIRED_UI,
      );
    }
  }

  return pairs;
}

function summarize(pairs) {
  const summary = [];
  for (const theme of THEME_NAMES) {
    for (const category of CATEGORY_ORDER) {
      const group = pairs.filter((pair) => pair.theme === theme && pair.category === category);
      if (group.length === 0) continue;
      const minRatio = Math.min(...group.map((pair) => pair.ratio));
      const required = group[0]?.required ?? 0;
      summary.push({
        theme,
        category,
        pairs: group.length,
        minRatio,
        required,
        passed: group.every((pair) => pair.passed),
      });
    }
  }
  return summary;
}

function formatSummaryTable(summary) {
  const columns = ["Theme", "Category", "Pairs", "Min ratio", "Required", "Result"];
  const rows = summary.map((row) => [
    row.theme,
    row.category,
    String(row.pairs),
    row.minRatio.toFixed(2),
    row.required.toFixed(1),
    row.passed ? "PASS" : "FAIL",
  ]);
  const widths = columns.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => (row[index] ?? "").length)),
  );
  const formatRow = (row) =>
    row
      .map((cell, index) => cell.padEnd(widths[index] ?? 0))
      .join("  ")
      .trimEnd();
  return [formatRow(columns), ...rows.map(formatRow)].join("\n");
}

function main() {
  const args = new Set(process.argv.slice(2));
  const themes = loadThemes();
  const pairs = buildPairs(themes);
  const summary = summarize(pairs);
  const failures = pairs.filter((pair) => !pair.passed);
  const report = {
    themes: THEME_NAMES,
    totalPairs: pairs.length,
    summary,
    failures,
    pairs,
  };

  if (args.has("--json")) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = failures.length > 0 ? 1 : 0;
    return;
  }

  process.stdout.write("WCAG 2.1 AA Contrast Gate\n");
  process.stdout.write(`Source: ${THEMES_CSS_PATH}\n\n`);
  process.stdout.write(`${formatSummaryTable(summary)}\n\n`);

  if (failures.length > 0) {
    process.stdout.write(`FAIL: ${failures.length} contrast failure(s):\n`);
    for (const failure of failures) {
      process.stdout.write(
        `  [${failure.theme}] ${failure.category} — ${failure.label}: ${failure.ratio.toFixed(2)} < ${failure.required.toFixed(1)} (${failure.foreground} on ${failure.background})\n`,
      );
    }
    process.exitCode = 1;
    return;
  }

  process.stdout.write(
    `PASS: 0 failures across ${pairs.length} pairs in Light and Dark themes (text >= 4.5:1; UI/borders/focus/chart >= 3.0:1).\n`,
  );
}

main();
