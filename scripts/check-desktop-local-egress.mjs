#!/usr/bin/env node

/**
 * A workspace that keeps a user's work on this device must not reach our cloud,
 * and the only thing that can decide that is the chokepoint that reads the
 * workspace's trust boundary before the socket opens. So every outbound call
 * the desktop renderer makes has to be `guardedFetch`.
 *
 * The files are enumerated from the tree rather than listed here. A guard that
 * looks for modules already importing the helper can only ever see the ones
 * that adopted it; the module that never heard of it is the one that leaks, and
 * it would be invisible. The eslint rule beside this one catches a raw `fetch`
 * built out of `WEB_APP_URL` or `API_BASE_URL`; it cannot see a host that
 * arrived in a variable, which is exactly how a settings field reaches one.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import {
  moduleScopeFunctions,
  outboundFetchCalls,
  parseModule,
  sourceFilesUnder,
} from './lib/url-fetch-egress.mjs';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
export const RENDERER_DIR = 'apps/desktop/src';
export const GUARD_MODULE = 'apps/desktop/src/lib/egressGuard.ts';

/**
 * The chokepoint itself makes the one unguarded call in the renderer, after it
 * has decided the destination is allowed. Nothing else may.
 */
export const TRANSPORT = [GUARD_MODULE];

/**
 * Every call that reaches the global fetch, under its own name, as a member of
 * `globalThis` or `window`, or through a local alias. A `fetch` member an
 * interface declares or an object implements is a declaration, not a call, and
 * the parser never presents it as one.
 */
export function unguardedCalls(source, relativePath) {
  if (TRANSPORT.includes(relativePath)) return [];
  return outboundFetchCalls(source, relativePath)
    .filter((call) => call.callee === 'fetch')
    .map((call) => ({ line: call.line, target: call.target }));
}

/** The decisions the chokepoint has to make before its socket opens. */
const CLASSIFIES = { name: 'isOurCloudHost', from: '@agiworkforce/trust-boundaries' };
const READS_BOUNDARY = { name: 'isPrivateTrustBoundary' };

function importedNames(sourceFile) {
  const imported = new Map();
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      imported.set(element.name.text, {
        original: (element.propertyName ?? element.name).text,
        from: statement.moduleSpecifier.text,
      });
    }
  }
  return imported;
}

/** Names called in `scope` before `index`, by plain identifier. */
function callsBefore(scope, index) {
  const names = new Set();
  const visit = (node) => {
    if (node.pos >= index) return;
    if (ts.isCallExpression(node) && node.end <= index && ts.isIdentifier(node.expression)) {
      names.add(node.expression.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(scope);
  return names;
}

/**
 * Asks of each dial in the chokepoint whether the function making it first
 * classified the destination and read the workspace's trust boundary, through
 * the imported helpers or a local function that calls them. A comment that
 * names a helper, or a helper called after the dial, decides nothing.
 */
export function transportFailures(source, relativePath) {
  const sourceFile = parseModule(source, relativePath);
  const imported = importedNames(sourceFile);
  const functions = moduleScopeFunctions(source, relativePath);
  const importedAs = (name, from) =>
    [...imported]
      .filter(([, binding]) => binding.original === name && (!from || binding.from === from))
      .map(([local]) => local);
  const classifiers = new Set(importedAs(CLASSIFIES.name, CLASSIFIES.from));
  const boundaryReaders = new Set(importedAs(READS_BOUNDARY.name));
  for (const fn of functions) {
    const called = callsBefore(fn.node, fn.end);
    if ([...boundaryReaders].some((name) => called.has(name))) boundaryReaders.add(fn.name);
  }

  const dials = outboundFetchCalls(source, relativePath).filter((call) => call.callee === 'fetch');
  if (dials.length === 0)
    return [`${relativePath}: no longer dials anything, so nothing passes it`];
  const failures = [];
  for (const dial of dials) {
    const holder = functions.find((fn) => dial.index >= fn.start && dial.index < fn.end);
    const called = holder ? callsBefore(holder.node, dial.index) : new Set();
    if (![...classifiers].some((name) => called.has(name))) {
      failures.push(`${relativePath}: no longer classifies the destination before dialling it`);
    }
    if (![...boundaryReaders].some((name) => called.has(name))) {
      failures.push(`${relativePath}: no longer reads the workspace's trust boundary`);
    }
  }
  return failures;
}

export function checkDesktopLocalEgress(repoRoot = REPO_ROOT) {
  const failures = [];
  const rendererRoot = path.join(repoRoot, RENDERER_DIR);
  const files = sourceFilesUnder(rendererRoot);
  if (files.length === 0) return [`${RENDERER_DIR}: no renderer sources to check`];

  for (const absolute of files) {
    const relative = path.relative(repoRoot, absolute).split(path.sep).join('/');
    const source = readFileSync(absolute, 'utf8');
    for (const call of unguardedCalls(source, relative)) {
      failures.push(
        `${relative}:${call.line}: calls fetch() directly, which never reads the workspace's trust boundary. Use guardedFetch from ${GUARD_MODULE}.`,
      );
    }
  }

  for (const transport of TRANSPORT) {
    const source = readFileSync(path.join(repoRoot, transport), 'utf8');
    failures.push(...transportFailures(source, transport));
  }

  return failures;
}

function main() {
  const failures = checkDesktopLocalEgress();
  if (failures.length > 0) {
    console.error('Desktop local-mode egress check failed:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log(
    'check-desktop-local-egress: every renderer request passes the trust-boundary chokepoint.',
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
