#!/usr/bin/env node
/**
 * Token/style hygiene gate.
 *
 * Scans web/src with binary-safe UTF-8 reads (NUL-bearing files are included)
 * and fails on new violations. Existing untouched Phase 2–6 files are allowed
 * only up to the explicit Phase 0 baseline below; --strict ignores the legacy
 * baseline so the debt must reach zero across Phases 2–6.
 *
 * Usage:
 *   node scripts/check-tokens.mjs
 *   node scripts/check-tokens.mjs --strict
 *   node scripts/check-tokens.mjs --print-baseline
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SRC_ROOT = join(WEB_ROOT, "src");
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".css"]);

/**
 * Phase 0 baseline for untouched Phase 2–6 legacy files ONLY.
 * New Phase 1 files (styles/, lib/charts/) and every file not listed here must
 * remain at zero. Counts are occurrences, not lines. Reduce to zero in Phases 2–6.
 */
const LEGACY_BASELINE = {
  "src/components/charts/WorldChoropleth.tsx": { inlineStyle: 1 },
  "src/components/crud/ConfirmDialog.tsx": { palette: 1 },
  "src/components/crud/MegaDialog.tsx": { arbitrary: 1, palette: 1 },
  "src/components/layout/AppShell.tsx": { arbitrary: 1 },
  "src/components/primitives/ChartContainer.tsx": { inlineStyle: 1 },
  "src/components/primitives/CopyableMono.tsx": { palette: 1 },
  "src/components/primitives/KpiCard.tsx": { palette: 3 },
  "src/components/ui/badge.tsx": { palette: 1 },
  "src/components/ui/button.tsx": { arbitrary: 3, palette: 1 },
  "src/components/ui/dropdown-menu.tsx": { arbitrary: 5 },
  "src/components/ui/select.tsx": { arbitrary: 4 },
  "src/pages/security/SecurityPage.tsx": { palette: 5 },
  "src/pages/system/ConfigAuditPage.tsx": { palette: 8 },
};

const RULES = ["colors", "arbitrary", "palette", "inlineStyle", "clickable"];
const RULE_LABELS = {
  colors: "hardcoded hex/rgb/hsl colors",
  arbitrary: "arbitrary Tailwind values",
  palette: "named Tailwind palette utilities",
  inlineStyle: "inline style={{}}",
  clickable: "clickable div/span",
};

const ARBITRARY_VALUE_RE = /\b[a-z][a-z0-9-]*-\[[^\]]+\]|\[&[^\]]+\]/g;
const NAMED_PALETTE_RE =
  /\b(?:bg|text|border|ring|from|via|to|fill|stroke|outline|divide|placeholder|accent|caret|decoration|shadow)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|black|white)(?:-\d{2,3})?(?:\/\d{1,3})?\b/g;
const HEX_COLOR_RE = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g;
const INLINE_STYLE_RE = /style=\{\{([\s\S]*?)\}\}/g;
const CLICKABLE_RE = /<(?:div|span)\b[^>]*\bonClick\s*=/g;

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) files.push(...walk(full));
    else if (SOURCE_EXTENSIONS.has(entry.slice(entry.lastIndexOf(".")))) files.push(full);
  }
  return files;
}

function lineNumberAt(content, index) {
  return content.slice(0, index).split("\n").length;
}

function isAllowedArbitrary(match) {
  return /(?:^|[-:])(?:data|aria)-\[/.test(match);
}

function isCssVariableInlineStyle(inner) {
  const parts = inner
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return false;
  return parts.every((part) => /^["']--[a-z0-9-]+["']\s*:/i.test(part));
}

function addMatchViolations(content, file, rule, regex, options = {}) {
  const violations = [];
  for (const match of content.matchAll(regex)) {
    const index = match.index ?? 0;
    if (options.skip && options.skip(match[0], content, index)) continue;
    violations.push({
      file,
      rule,
      line: lineNumberAt(content, index),
      text: match[0].replace(/\s+/g, " ").slice(0, 140),
    });
  }
  return violations;
}

function scanFile(fullPath) {
  const relativePath = relative(WEB_ROOT, fullPath).split(sep).join("/");
  const content = readFileSync(fullPath, "utf8");
  const isTs = relativePath.endsWith(".ts") || relativePath.endsWith(".tsx");
  const isTsx = relativePath.endsWith(".tsx");
  const violations = [];

  if (isTs) {
    violations.push(...addMatchViolations(content, relativePath, "colors", HEX_COLOR_RE));
    violations.push(
      ...addMatchViolations(content, relativePath, "arbitrary", ARBITRARY_VALUE_RE, {
        skip: (match) => isAllowedArbitrary(match),
      }),
    );
    violations.push(...addMatchViolations(content, relativePath, "palette", NAMED_PALETTE_RE));
  }
  if (isTsx) {
    for (const match of content.matchAll(INLINE_STYLE_RE)) {
      const inner = match[1] ?? "";
      if (isCssVariableInlineStyle(inner)) continue;
      const index = match.index ?? 0;
      violations.push({
        file: relativePath,
        rule: "inlineStyle",
        line: lineNumberAt(content, index),
        text: match[0].replace(/\s+/g, " ").slice(0, 140),
      });
    }
    violations.push(...addMatchViolations(content, relativePath, "clickable", CLICKABLE_RE));
  }
  return violations;
}

function scan() {
  return walk(SRC_ROOT).flatMap(scanFile);
}

function baselineCounts(violations) {
  const counts = {};
  for (const violation of violations) {
    counts[violation.file] ??= {};
    counts[violation.file][violation.rule] = (counts[violation.file][violation.rule] ?? 0) + 1;
  }
  return counts;
}

function isStrictPath(file) {
  return file.startsWith("src/styles/") || file.startsWith("src/lib/charts/");
}

function main() {
  const args = new Set(process.argv.slice(2));
  const strict = args.has("--strict");
  const violations = scan();

  if (args.has("--print-baseline")) {
    process.stdout.write(`${JSON.stringify(baselineCounts(violations), null, 2)}\n`);
    return;
  }

  const counts = baselineCounts(violations);
  const failures = [];
  const baselineUsed = {};
  for (const [file, rules] of Object.entries(counts)) {
    for (const [rule, count] of Object.entries(rules)) {
      const allowed = strict ? 0 : (LEGACY_BASELINE[file]?.[rule] ?? 0);
      if (count > allowed) {
        failures.push(
          ...violations.filter((violation) => violation.file === file && violation.rule === rule),
        );
      }
      if (!strict && allowed > 0) {
        baselineUsed[file] ??= {};
        baselineUsed[file][rule] = Math.min(count, allowed);
      }
    }
  }

  process.stdout.write(
    `Token hygiene check (${strict ? "strict: baseline disabled" : "baseline-capped legacy mode"})\n`,
  );
  process.stdout.write(`Scanned ${walk(SRC_ROOT).length} files under src/ (binary-safe UTF-8; NUL files included).\n\n`);
  for (const rule of RULES) {
    const total = violations.filter((violation) => violation.rule === rule).length;
    process.stdout.write(`  ${RULE_LABELS[rule]}: ${total}\n`);
  }
  process.stdout.write("\n");

  if (failures.length > 0) {
    process.stdout.write(`FAIL: ${failures.length} new/exceeded violation(s):\n`);
    for (const failure of failures) {
      process.stdout.write(`  ${failure.file}:${failure.line} [${failure.rule}] ${failure.text}\n`);
    }
    process.stdout.write(
      "\nFix new code immediately. For untouched legacy files, reduce the explicit Phase 0 baseline in scripts/check-tokens.mjs only after Phase 2–6 cleanup.\n",
    );
    process.exitCode = 1;
    return;
  }

  if (strict) {
    process.stdout.write("PASS: strict mode has 0 violations across all scanned files.\n");
    return;
  }

  const usedFiles = Object.keys(baselineUsed);
  const usedCount = Object.values(baselineUsed).reduce(
    (total, rules) => total + Object.values(rules).reduce((sum, count) => sum + count, 0),
    0,
  );
  process.stdout.write(
    `PASS: no new violations. Legacy baseline retained: ${usedCount} known violation(s) across ${usedFiles.length} untouched legacy file(s).\n`,
  );
}

main();
