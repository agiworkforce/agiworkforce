#!/usr/bin/env node
/**
 * Every first-party tool the model can be offered is declared once.
 *
 * `resolveToolMetadata` falls back to `UNKNOWN_TOOL_METADATA` for a name it
 * does not know, so a tool added without a declaration silently becomes an
 * irreversible write that accepts untrusted content and creates an egress
 * path. That is safe for approval and wrong for the trifecta: an undeclared
 * read raises the untrusted-content leg and escalates calls that follow it.
 *
 * The offerable names are read from the modules that declare them rather than
 * listed here, so a new tool constant joins the check by existing.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  literalText,
  parseSource,
  propertyNameText,
  topLevelDeclarations,
  typescript,
  unwrapExpression,
  walkNodes,
} from './lib/comment-scan.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

const METADATA_MODULE = 'apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts';
const NAME_ROOTS = ['apps/web/lib', 'packages/contracts', 'packages/tools'];
const LIST_CONSTANTS = ['DEVICE_STEP_TOOLS', 'EXECUTION_TOOLS', 'BROWSER_COMMANDS'];

const REQUIRED_FACETS = [
  'actionClass',
  'reversible',
  'acceptsUntrustedContent',
  'createsEgressPath',
  'declared',
];

const SKIP_DIR = /^(node_modules|\.next|\.turbo|coverage|dist|out|build)$/u;
const SOURCE_FILE = /\.ts$/u;
const TEST_FILE = /(?:\.test\.|\.spec\.|__tests__|__mocks__)/u;
const TOOL_NAME_VALUE = /^[a-z][a-z0-9_]*$/u;

/**
 * Tools offered today with no declaration. Each entry states why it is here;
 * the list may only shrink, and a name not on it fails the guard.
 */
export const UNDECLARED_BASELINE = new Map();

export function walkSources(dir) {
  if (!fs.existsSync(dir)) return [];
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIR.test(entry.name)) continue;
      found.push(...walkSources(full));
      continue;
    }
    if (SOURCE_FILE.test(entry.name) && !TEST_FILE.test(full)) found.push(full);
  }
  return found;
}

const TOOL_CONSTANT = /^[A-Z][A-Z0-9_]*_TOOL(?:_NAME)?$/u;

/**
 * `export const X_TOOL = 'name'` and `export const X_TOOL_NAME = 'name'`, read
 * as declarations: the same words in a comment or a string declare nothing.
 */
export function toolNameConstants(source) {
  if (!/_TOOL(?:_NAME)?\b/u.test(source)) return [];
  const names = [];
  for (const [name, declaration] of topLevelDeclarations(parseSource(source))) {
    if (declaration.kind !== 'const' || !declaration.exported || !TOOL_CONSTANT.test(name)) {
      continue;
    }
    const value = literalText(unwrapExpression(declaration.initializer));
    if (value !== null && TOOL_NAME_VALUE.test(value)) names.push(value);
  }
  return names;
}

/** The string members of a named array or set literal, wherever it is declared. */
export function toolNameList(source, constant) {
  if (!source.includes(constant)) return [];
  const ts = typescript();
  const names = [];
  walkNodes(parseSource(source), (node) => {
    if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name)) return;
    if (node.name.text !== constant) return;
    const value = unwrapExpression(node.initializer);
    if (!value || !ts.isArrayLiteralExpression(value)) return;
    for (const element of value.elements) {
      const text = literalText(element);
      if (text !== null && TOOL_NAME_VALUE.test(text)) names.push(text);
    }
  });
  return names;
}

/**
 * The entries of the real `PLATFORM_TOOL_METADATA` table, each with the facet
 * names it declares. A commented or quoted table before it supplies nothing.
 */
export function declaredTools(metadataSource) {
  const ts = typescript();
  const entries = new Map();
  const declaration = topLevelDeclarations(parseSource(metadataSource, METADATA_MODULE)).get(
    'PLATFORM_TOOL_METADATA',
  );
  if (!declaration || declaration.kind !== 'const') return entries;
  const table = unwrapExpression(declaration.initializer);
  if (!table || !ts.isObjectLiteralExpression(table)) return entries;
  for (const property of table.properties) {
    if (!ts.isPropertyAssignment(property)) continue;
    const name = propertyNameText(property.name);
    if (name === null || !TOOL_NAME_VALUE.test(name)) continue;
    const body = unwrapExpression(property.initializer);
    if (!ts.isObjectLiteralExpression(body)) continue;
    const facets = new Set();
    for (const facet of body.properties) {
      if (!ts.isPropertyAssignment(facet) && !ts.isShorthandPropertyAssignment(facet)) continue;
      const facetName = propertyNameText(facet.name);
      if (facetName !== null) facets.add(facetName);
    }
    entries.set(name, facets);
  }
  return entries;
}

export function offerableToolNames(root) {
  const names = new Set();
  for (const relative of NAME_ROOTS) {
    for (const file of walkSources(path.join(root, relative))) {
      const source = fs.readFileSync(file, 'utf8');
      for (const name of toolNameConstants(source)) names.add(name);
      for (const constant of LIST_CONSTANTS) {
        for (const name of toolNameList(source, constant)) names.add(name);
      }
    }
  }
  return names;
}

export function registryFailures(root, baseline = UNDECLARED_BASELINE) {
  const failures = [];
  const metadataPath = path.join(root, METADATA_MODULE);
  if (!fs.existsSync(metadataPath)) {
    return { failures: [`${METADATA_MODULE} is missing`], offered: 0, declared: 0 };
  }
  const declarations = declaredTools(fs.readFileSync(metadataPath, 'utf8'));
  if (declarations.size === 0) {
    return {
      failures: [`${METADATA_MODULE} declares no tools; the read is broken`],
      offered: 0,
      declared: 0,
    };
  }
  for (const [name, facets] of declarations) {
    for (const facet of REQUIRED_FACETS) {
      if (!facets.has(facet)) {
        failures.push(`${METADATA_MODULE}: "${name}" declares no ${facet}`);
      }
    }
  }
  const offered = offerableToolNames(root);
  for (const name of offered) {
    if (declarations.has(name)) continue;
    if (baseline.has(name)) continue;
    failures.push(
      `"${name}" can be offered to the model but has no PLATFORM_TOOL_METADATA entry, ` +
        `so it resolves to UNKNOWN_TOOL_METADATA`,
    );
  }
  for (const name of baseline.keys()) {
    if (declarations.has(name)) {
      failures.push(
        `"${name}" is declared now; remove it from UNDECLARED_BASELINE so the list keeps shrinking`,
      );
    } else if (!offered.has(name)) {
      failures.push(
        `"${name}" is in UNDECLARED_BASELINE but nothing offers it any more; remove the entry`,
      );
    }
  }
  return { failures, offered: offered.size, declared: declarations.size };
}

function main() {
  const { failures, offered, declared } = registryFailures(scanRoot);
  if (offered === 0) {
    console.error(
      'check-tool-registry: no tool name constant found; the walk is measuring nothing.',
    );
    process.exit(1);
  }
  for (const failure of failures) console.error(`FAIL ${failure}`);
  console.log(
    `[tool registry] ${offered} offerable tool name(s), ${declared} declared, ` +
      `${UNDECLARED_BASELINE.size} baselined, ${failures.length} failure(s)`,
  );
  process.exitCode = failures.length === 0 ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
