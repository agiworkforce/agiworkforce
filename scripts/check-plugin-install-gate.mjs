#!/usr/bin/env node
/**
 * Every path that admits a plugin version onto an installation clears the
 * package gate first.
 *
 * The write sites are enumerated from the source, not listed here: any
 * statement that inserts an installation row or sets `installed_version` on one
 * is a path by which a member ends up running a package. An awaited gate call
 * has to run on every path to the write, in the writing function or, for a
 * private helper, at every call to it in its module. The gate calls are the only
 * places a signature is verified and a recorded scan verdict is read; a gate in
 * a comment, after the write or in a branch that may not run admits nothing.
 *
 * This exists because the first install refused an unsigned or unscanned
 * package while the update path moved the same installation onto one, so the
 * whole gate was reachable around.
 *
 * The baseline records the paths that are open today, each with a reason and
 * the file that has to change. It may shrink and never grow.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { gateCoverage, parseSource } from './lib/eval-safety-floor.mjs';

export const SCAN_ROOTS = ['apps/web/lib/services', 'apps/web/features/plugins/server'];
export const BASELINE_FILE = 'scripts/config/plugin-install-gate-baseline.json';

export const GATE_CALLS = ['assertPluginPackageInstallable', 'assertMarketplaceEntryInstallable'];

const INSTALLATION_TABLES = ['plugin_installations', 'plugin_marketplace_installations'];

const ADMITTING_WRITE = new RegExp(
  `(?:insert\\s+into\\s+public\\.(?:${INSTALLATION_TABLES.join('|')})\\b[^\`]*?installed_version` +
    `|set\\s+installed_version\\s*=)`,
  'is',
);

function isScannable(name) {
  return /\.ts$/.test(name) && !/\.(test|spec)\.ts$/.test(name);
}

export function walk(root) {
  if (!fs.existsSync(root)) return [];
  const out = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      out.push(...walk(full));
      continue;
    }
    if (isScannable(entry.name)) out.push(full);
  }
  return out;
}

const REFUSAL_ERRORS = ['PluginPackageRefusedError'];

function isAdmittingWrite(node) {
  if (
    !ts.isNoSubstitutionTemplateLiteral(node) &&
    !ts.isTemplateExpression(node) &&
    !ts.isStringLiteral(node)
  ) {
    return false;
  }
  return ADMITTING_WRITE.test(node.getText());
}

/** Each function in a module that writes an installation version, and whether it is gated. */
export function moduleWrites(source, fileName = 'module.ts') {
  const { sites } = gateCoverage(parseSource(source, fileName), {
    gates: GATE_CALLS,
    refusal: 'throws',
    refusalErrors: REFUSAL_ERRORS,
    isWrite: isAdmittingWrite,
  });
  const byUnit = new Map();
  for (const site of sites) {
    byUnit.set(site.unit, (byUnit.get(site.unit) ?? true) && site.covered);
  }
  return [...byUnit].map(([name, gated]) => ({ name, gated }));
}

export function ungatedWrites(scanRoot) {
  const open = [];
  let writes = 0;
  for (const root of SCAN_ROOTS) {
    for (const file of walk(path.join(scanRoot, root))) {
      const source = fs.readFileSync(file, 'utf8');
      if (!ADMITTING_WRITE.test(source)) continue;
      const relative = path.relative(scanRoot, file);
      for (const fn of moduleWrites(source, relative)) {
        writes += 1;
        if (!fn.gated) open.push(`${relative}#${fn.name}`);
      }
    }
  }
  return { writes, open: open.sort() };
}

export function compareToBaseline(open, baseline) {
  const recorded = new Map(Object.entries(baseline.ungated ?? {}));
  return {
    missingReason: [...recorded.entries()]
      .filter(([, entry]) => !entry?.reason || !entry?.gateIn)
      .map(([key]) => key),
    grown: open.filter((key) => !recorded.has(key)),
    fixed: [...recorded.keys()].filter((key) => !open.includes(key)),
  };
}

function main() {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const rootIndex = process.argv.indexOf('--root');
  const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

  const { writes, open } = ungatedWrites(scanRoot);
  if (writes === 0) {
    console.error(
      'check-plugin-install-gate: no installation write was found, which cannot be right.',
    );
    process.exit(1);
  }

  const baselinePath = path.join(scanRoot, BASELINE_FILE);
  const baseline = fs.existsSync(baselinePath)
    ? JSON.parse(fs.readFileSync(baselinePath, 'utf8'))
    : { ungated: {} };
  const { missingReason, grown, fixed } = compareToBaseline(open, baseline);

  if (missingReason.length > 0) {
    console.error('Every baselined path needs a reason and the file that gates it:');
    for (const key of missingReason) console.error(`  ${key}`);
    process.exit(1);
  }
  if (grown.length > 0) {
    console.error(`${grown.length} path(s) admit a plugin version with no package gate:`);
    for (const key of grown) console.error(`  ${key}`);
    console.error(`Call one of ${GATE_CALLS.join(' or ')}, or record it in the baseline.`);
    process.exit(1);
  }
  if (fixed.length > 0) {
    console.error(
      `${fixed.length} baselined path(s) are now gated. Remove them from the baseline:`,
    );
    for (const key of fixed) console.error(`  ${key}`);
    process.exit(1);
  }

  console.log(
    `check-plugin-install-gate: ${writes} installation write(s), ` +
      `${writes - open.length} gated, ${open.length} baselined.`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
