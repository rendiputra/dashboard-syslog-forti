#!/usr/bin/env node
/**
 * Token/style hygiene gate.
 *
 * Scans web/src with binary-safe UTF-8 reads (NUL-bearing files are included)
 * and fails on any violation. Strict 0-violation mode is always enforced; the
 * legacy baseline scaffolding was removed in Phase 7. `--strict` remains accepted
 * as a backwards-compatible alias with identical behavior.
 *
 * Usage:
 *   node scripts/check-tokens.mjs
 *   node scripts/check-tokens.mjs --strict
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SRC_ROOT = join(WEB_ROOT, "src");
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".css"]);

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

function main() {
  const args = process.argv.slice(2);
  const unknownArgs = args.filter((arg) => arg !== "--strict");
  if (unknownArgs.length > 0) {
    process.stdout.write(`Unknown argument(s): ${unknownArgs.join(" ")}\n`);
    process.stdout.write("Usage: node scripts/check-tokens.mjs [--strict]\n");
    process.exitCode = 2;
    return;
  }
  // Strict 0-violation mode is always enforced; --strict is accepted as a compatibility alias.
  const files = walk(SRC_ROOT);
  const violations = files.flatMap(scanFile);

  process.stdout.write("Token hygiene check (strict 0-violation mode)\n");
  process.stdout.write(
    `Scanned ${files.length} files under src/ (binary-safe UTF-8; NUL files included).\n\n`,
  );
  for (const rule of RULES) {
    const total = violations.filter((violation) => violation.rule === rule).length;
    process.stdout.write(`  ${RULE_LABELS[rule]}: ${total}\n`);
  }
  process.stdout.write("\n");

  if (violations.length > 0) {
    process.stdout.write(`FAIL: ${violations.length} violation(s):\n`);
    for (const failure of violations) {
      process.stdout.write(`  ${failure.file}:${failure.line} [${failure.rule}] ${failure.text}\n`);
    }
    process.exitCode = 1;
    return;
  }

  process.stdout.write("PASS: 0 violations across all scanned files.\n");
}

main();
