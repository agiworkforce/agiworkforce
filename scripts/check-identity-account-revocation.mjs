#!/usr/bin/env node
// An account that is suspended, scheduled for deletion or erased loses every
// long-lived credential at once, whichever one the caller presents.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { credentialVerifiers, ROUTE_GATE } from './check-membership-revocation.mjs';
import {
  awaited,
  boundNames,
  calleeName,
  dominates,
  parseSource,
} from './lib/eval-safety-floor.mjs';
import { stripComments } from './lib/module-graph.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

export const STATUS_VOCABULARY = 'apps/web/lib/auth/account-status.ts';
export const LIFECYCLE = 'apps/web/lib/auth/account-lifecycle.ts';
export const CONFIG_PATH = 'scripts/config/identity-account-revocation.json';

const ACCOUNT_GATE = 'assertAccountActive';
const DECISION = 'accountAccessDecision';

function read(root, relativePath) {
  try {
    return fs.readFileSync(path.join(root, relativePath), 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

/** The body of one top level function, brace matched from its signature. */
export function functionBody(source, name) {
  const signature = new RegExp(
    `(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\s*(?:<[^>]*>)?\\s*\\(`,
  );
  const start = signature.exec(source);
  if (start === null) return null;
  let parameters = 1;
  let cursor = start.index + start[0].length;
  while (cursor < source.length && parameters > 0) {
    if (source[cursor] === '(') parameters += 1;
    else if (source[cursor] === ')') parameters -= 1;
    cursor += 1;
  }
  const open = source.indexOf('{', cursor);
  if (open < 0) return null;
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    else if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return { body: source.slice(open, index + 1), offset: open };
    }
  }
  return null;
}

/** A gate that delegates to local helpers is still the gate, so follow the whole chain. */
export function withCallees(source, body, seen = new Set()) {
  let reached = body;
  for (const match of body.matchAll(/\b([a-z][\w$]*)\s*\(/g)) {
    if (seen.has(match[1])) continue;
    seen.add(match[1]);
    const callee = functionBody(source, match[1]);
    if (callee !== null) reached += withCallees(source, callee.body, seen);
  }
  return reached;
}

const EXPORTED_FUNCTION = /^export\s+(?:async\s+)?function\s+(\w+)/gm;

function findFunction(sourceFile, name) {
  let found = null;
  const visit = (node) => {
    if (found) return;
    if (ts.isFunctionDeclaration(node) && node.name?.text === name && node.body) found = node;
    else if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name &&
      node.initializer &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
    ) {
      found = node.initializer;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

function nearestFunction(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isFunctionLike(current)) return current;
  }
  return null;
}

function own(fn, predicate) {
  const found = [];
  const visit = (node) => {
    if (predicate(node) && nearestFunction(node) === fn) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(fn.body);
  return found;
}

function unwrap(node) {
  let current = node;
  while (
    ts.isAwaitExpression(current) ||
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

/** Identifiers an expression reads values from: not property names, not callees. */
function valueNames(node) {
  const names = new Set();
  const visit = (current) => {
    if (ts.isIdentifier(current)) {
      const parent = current.parent;
      const notValue =
        (ts.isPropertyAccessExpression(parent) && parent.name === current) ||
        (ts.isPropertyAssignment(parent) && parent.name === current) ||
        (ts.isCallExpression(parent) && parent.expression === current);
      if (!notValue) names.add(current.text);
    }
    ts.forEachChild(current, visit);
  };
  visit(node);
  return names;
}

/**
 * The local values a set of names is derived from, followed back through the
 * function's own declarations. A parameter reached along the way is the shared
 * request context, not a principal, so it never makes two values the same
 * subject; a parameter checked or returned directly is the subject itself.
 */
function derivedFrom(fn, names) {
  const declarations = own(fn, ts.isVariableDeclaration).filter((node) => node.initializer);
  const out = new Set(names);
  for (let grew = true; grew;) {
    grew = false;
    for (const declaration of declarations) {
      if (![...boundNames(declaration.name)].some((name) => out.has(name))) continue;
      for (const name of valueNames(declaration.initializer)) {
        if (!out.has(name)) {
          out.add(name);
          grew = true;
        }
      }
    }
  }
  const start = new Set(names);
  for (const parameter of fn.parameters) {
    for (const name of boundNames(parameter.name)) if (!start.has(name)) out.delete(name);
  }
  return out;
}

/** Names bound to what the account gate itself returned (an organization scope, say). */
function gateResultNames(fn) {
  const names = new Set();
  for (const declaration of own(fn, ts.isVariableDeclaration)) {
    const init = declaration.initializer && unwrap(declaration.initializer);
    if (init && ts.isCallExpression(init) && calleeName(init) === ACCOUNT_GATE) {
      for (const name of boundNames(declaration.name)) names.add(name);
    }
  }
  return names;
}

/** The expressions that say whose principal a return hands back. */
function subjectsOf(expression) {
  const value = unwrap(expression);
  if (ts.isConditionalExpression(value)) {
    return [...subjectsOf(value.whenTrue), ...subjectsOf(value.whenFalse)];
  }
  if (ts.isObjectLiteralExpression(value)) {
    for (const property of value.properties) {
      if (ts.isShorthandPropertyAssignment(property) && property.name.text === 'userId') {
        return [property.name];
      }
      if (
        ts.isPropertyAssignment(property) &&
        ts.isIdentifier(property.name) &&
        property.name.text === 'userId'
      ) {
        return [property.initializer];
      }
    }
  }
  return [value];
}

/** Whether the gate call checked the account the return hands back. */
function bindsSubject(gate, statement, fn) {
  const checked = gate.arguments[0];
  if (checked === undefined) return false;
  const checkedFrom = derivedFrom(fn, valueNames(checked));
  if (checkedFrom.size === 0) return false;
  const fromGate = gateResultNames(fn);
  return subjectsOf(statement.expression).every((subject) => {
    const names = [...valueNames(subject)].filter((name) => !fromGate.has(name));
    if (names.length === 0) return false;
    return names.every((name) =>
      [...derivedFrom(fn, [name])].some((origin) => checkedFrom.has(origin)),
    );
  });
}

function isNothing(expression) {
  const value = unwrap(expression);
  return (
    value.kind === ts.SyntaxKind.NullKeyword ||
    (ts.isIdentifier(value) && value.text === 'undefined') ||
    ts.isVoidExpression(value)
  );
}

function statementText(statement) {
  return statement.getText().replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/,? \)/g, ')');
}

/**
 * Every return that hands a caller a principal, and whether the gate ran first.
 * A gate counts when it is an awaited call (not text), runs on every path to
 * the return, and checks the account whose principal the return hands back. A
 * return that is wholly a call to another function of the module is gated
 * exactly when every principal that function returns is.
 */
export function ungatedReturns(source, name, seen = new Set()) {
  if (seen.has(name)) return null;
  const sourceFile = parseSource(source, 'gate.ts');
  const fn = findFunction(sourceFile, name);
  if (fn === null || !fn.body || !ts.isBlock(fn.body)) return null;
  seen.add(name);
  const gates = own(
    fn,
    (node) => ts.isCallExpression(node) && calleeName(node) === ACCOUNT_GATE && awaited(node),
  );
  const ungated = [];
  for (const statement of own(fn, ts.isReturnStatement)) {
    if (!statement.expression || isNothing(statement.expression)) continue;
    const value = unwrap(statement.expression);
    if (ts.isCallExpression(value) && ts.isIdentifier(value.expression)) {
      const delegated = ungatedReturns(source, value.expression.text, new Set(seen));
      if (delegated !== null && delegated.length === 0) continue;
    }
    if (gates.some((gate) => dominates(gate, statement) && bindsSubject(gate, statement, fn))) {
      continue;
    }
    ungated.push(statementText(statement));
  }
  return ungated;
}

export function checkAccountRevocation(root = scanRoot) {
  const failures = [];
  const report = { credentials: 0, funnels: 0, statuses: 0, allowed: 0 };

  const gate = read(root, ROUTE_GATE);
  const vocabulary = read(root, STATUS_VOCABULARY);
  const lifecycle = read(root, LIFECYCLE);
  if (gate === null || vocabulary === null || lifecycle === null) {
    failures.push(
      `${ROUTE_GATE}, ${STATUS_VOCABULARY} and ${LIFECYCLE} must all exist; one of them is gone, ` +
        'so this sweep proves nothing.',
    );
    return { failures, report };
  }

  const gateSource = stripComments(gate);
  const verifiers = credentialVerifiers(gateSource);
  report.credentials = verifiers.length;
  if (verifiers.length === 0) {
    failures.push(`${ROUTE_GATE}: no credential verifier found, so this sweep proves nothing.`);
  }

  EXPORTED_FUNCTION.lastIndex = 0;
  const exported = [...gateSource.matchAll(EXPORTED_FUNCTION)].map((match) => match[1]);
  for (const name of exported) {
    const found = functionBody(gateSource, name);
    if (found === null) continue;
    const reachesCredential = verifiers.some((verifier) =>
      new RegExp(`\\b${verifier}\\b`).test(found.body),
    );
    const callsHelper = /\bverifyBearerToken\s*\(|\bverifyApiKey\s*\(/.test(found.body);
    if (!reachesCredential && !callsHelper) continue;
    report.funnels += 1;
    const ungated = ungatedReturns(gateSource, name);
    for (const statement of ungated ?? []) {
      failures.push(
        `${ROUTE_GATE}: ${name} hands back a principal at "${statement}" without ${ACCOUNT_GATE} ` +
          'having run first, so a suspended or erased account keeps this way in.',
      );
    }
  }
  if (report.funnels === 0) {
    failures.push(
      `${ROUTE_GATE}: no exported entry point reaches a credential verifier, which cannot be right.`,
    );
  }

  if (!new RegExp(`function\\s+${ACCOUNT_GATE}\\b`).test(gateSource)) {
    failures.push(`${ROUTE_GATE}: ${ACCOUNT_GATE} is gone, so nothing consults the account state.`);
  } else {
    const found = functionBody(gateSource, ACCOUNT_GATE);
    const reached = found === null ? '' : withCallees(gateSource, found.body);
    if (!new RegExp(`\\b${DECISION}\\b`).test(reached)) {
      failures.push(
        `${ROUTE_GATE}: ${ACCOUNT_GATE} no longer decides through ${DECISION}, so the gate and ` +
          'the sign-in path can disagree about what a status means.',
      );
    }
  }

  const statuses = /ACCOUNT_STATUSES\s*=\s*\[([\s\S]*?)\]\s*as const/.exec(vocabulary);
  if (statuses === null) {
    failures.push(`${STATUS_VOCABULARY}: ACCOUNT_STATUSES is not readable, so nothing enumerates.`);
    return { failures, report };
  }
  const names = [...statuses[1].matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
  report.statuses = names.length;

  const config = read(root, CONFIG_PATH);
  const allowed = new Map();
  if (config !== null) {
    for (const entry of JSON.parse(config).statusesDeliberatelyAllowed ?? []) {
      if (!entry.reason) {
        failures.push(`${CONFIG_PATH}: ${entry.status} is allowed here with no reason given.`);
        continue;
      }
      allowed.set(entry.status, entry.reason);
    }
  }
  report.allowed = allowed.size;

  const decision = functionBody(vocabulary, DECISION);
  if (decision === null) {
    failures.push(`${STATUS_VOCABULARY}: ${DECISION} is gone, so no status is answered.`);
    return { failures, report };
  }
  for (const status of names) {
    if (new RegExp(`case\\s*'${status}'`).test(decision.body)) {
      if (allowed.has(status)) {
        failures.push(
          `${CONFIG_PATH} says ${status} is deliberately allowed and ${DECISION} now answers it ` +
            'explicitly. Remove the entry so the list can only shrink.',
        );
      }
      continue;
    }
    if (allowed.has(status)) continue;
    failures.push(
      `${STATUS_VOCABULARY}: ${DECISION} has no case for "${status}", so it falls through to the ` +
        'default and the account keeps every credential. Answer it, or record why it is allowed ' +
        `in ${CONFIG_PATH}.`,
    );
  }
  for (const status of allowed.keys()) {
    if (names.includes(status)) continue;
    failures.push(`${CONFIG_PATH}: ${status} is no longer an account status. Drop the entry.`);
  }

  return { failures, report };
}

function main() {
  const { failures, report } = checkAccountRevocation();
  if (failures.length > 0) {
    console.error('check:identity-account-revocation failed.\n');
    for (const failure of failures) console.error(`- ${failure}`);
    console.error('');
    process.exit(1);
  }
  console.log(
    `check:identity-account-revocation: OK (${report.credentials} credential class(es) through ` +
      `${report.funnels} gate entry point(s), ${report.statuses} account statuses, ` +
      `${report.allowed} deliberately allowed)`,
  );
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) main();
