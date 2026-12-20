#!/usr/bin/env node

// One enterprise commercial domain, enumerated from its own sources. The
// lifecycle table, the commercial models, the columns the store reads and the
// routes that change a contract are each checked against what the code and the
// migrations actually say, because every one of them was a place where the
// domain and the schema drifted apart without anything failing.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const MIGRATIONS_DIR = 'apps/web/db/neon';
export const LIFECYCLE_PATH = 'packages/contracts/types/src/enterprise/contract-lifecycle.ts';
export const COMMITMENTS_PATH = 'packages/contracts/types/src/enterprise/commitments.ts';
export const CONTRACT_TEST_PATH =
  'packages/contracts/types/src/__tests__/enterprise-commercial-contract.test.ts';
export const SERVICE_DIR = 'apps/web/lib/services/enterprise-contracts';
export const ROUTE_DIR = 'apps/web/app/api/settings/organization/billing-contract';
export const AGREEMENT_TABLE = 'organization_commercial_agreements';

const MUTATING_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];
const HANDLER_METHODS = ['GET', 'HEAD', ...MUTATING_METHODS];
const SELF_SERVE_SOURCES = ['billing-catalog', 'product-plan', 'BILLING_PLAN_PRICING'];
const FLOAT_PATTERNS = [
  ['parseFloat', /\bparseFloat\s*\(/],
  ['toFixed', /\.toFixed\s*\(/],
  ['decimal literal', /(?<![\w.])\d+\.\d+(?![\w.])/],
  ['division by 100', /\/\s*100\b/],
];

function read(repoRoot, relativePath) {
  try {
    return readFileSync(path.join(repoRoot, relativePath), 'utf8');
  } catch {
    return null;
  }
}

function listFiles(repoRoot, relativeDir) {
  const absolute = path.join(repoRoot, relativeDir);
  let entries = [];
  try {
    entries = readdirSync(absolute);
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    const full = path.join(absolute, entry);
    if (statSync(full).isDirectory()) {
      files.push(...listFiles(repoRoot, path.join(relativeDir, entry)));
    } else if (/\.[cm]?tsx?$/.test(entry)) {
      files.push(path.join(relativeDir, entry));
    }
  }
  return files;
}

function stringArray(source, name) {
  const start = source.indexOf(`const ${name}`);
  if (start === -1) return null;
  const open = source.indexOf('[', start);
  const close = source.indexOf(']', open);
  if (open === -1 || close === -1) return null;
  return [...source.slice(open, close).matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
}

/** The states and events the lifecycle declares, and the table it claims to cover. */
export function readLifecycleVocabulary(repoRoot = REPO_ROOT) {
  const source = read(repoRoot, LIFECYCLE_PATH);
  if (source === null) return null;
  const states = stringArray(source, 'CONTRACT_LIFECYCLE_STATES') ?? [];
  const events = stringArray(source, 'CONTRACT_LIFECYCLE_EVENTS') ?? [];
  const table = {};
  const tableStart = source.indexOf('CONTRACT_TRANSITIONS');
  const body = tableStart === -1 ? '' : source.slice(tableStart);
  for (const state of states) {
    const entry = new RegExp(`\\n  ${state}: Object\\.freeze\\(\\{([\\s\\S]*?)\\n  \\}\\)`).exec(
      body,
    );
    if (!entry || entry[1] === undefined) continue;
    table[state] = events.filter((event) => new RegExp(`\\n    ${event}:`).test(entry[1]));
  }
  return { states, events, table };
}

export function readCommercialModels(repoRoot = REPO_ROOT) {
  const source = read(repoRoot, COMMITMENTS_PATH);
  if (source === null) return null;
  return stringArray(source, 'COMMERCIAL_MODELS') ?? [];
}

/** Every column the agreement store reads back out of the table. */
export function readAgreementColumns(repoRoot = REPO_ROOT) {
  const source = read(repoRoot, path.join(SERVICE_DIR, 'agreement-store.ts'));
  if (source === null) return null;
  const block = /const AGREEMENT_COLUMNS = `([\s\S]*?)`/.exec(source);
  if (!block || block[1] === undefined) return null;
  return block[1]
    .split(',')
    .map((column) => column.trim())
    .filter((column) => /^[a-z_]+$/.test(column));
}

function migrationFiles(repoRoot) {
  const dir = path.join(repoRoot, MIGRATIONS_DIR);
  try {
    return readdirSync(dir)
      .filter((entry) => /^\d{4}_.+\.sql$/.test(entry))
      .sort();
  } catch {
    return [];
  }
}

/** Columns the migrations create on the agreement table, and the newest status list. */
export function readAgreementSchema(repoRoot = REPO_ROOT) {
  const columns = new Set();
  let statuses = null;
  let statusSource = null;

  for (const name of migrationFiles(repoRoot)) {
    const sql = readFileSync(path.join(repoRoot, MIGRATIONS_DIR, name), 'utf8').replace(
      /--[^\n]*/g,
      ' ',
    );
    if (!sql.includes(AGREEMENT_TABLE)) continue;

    const created = new RegExp(
      `create table if not exists public\\.${AGREEMENT_TABLE} \\(([\\s\\S]*?)\\n\\);`,
    ).exec(sql);
    if (created?.[1]) {
      for (const line of created[1].split('\n')) {
        const column = /^\s{2}([a-z_]+)\s+(uuid|text|integer|bigint|boolean|date|timestamptz)/.exec(
          line,
        );
        if (column?.[1]) columns.add(column[1]);
      }
    }
    for (const match of sql.matchAll(/add column if not exists ([a-z_]+)/g)) {
      if (match[1] && sql.indexOf(AGREEMENT_TABLE) !== -1) columns.add(match[1]);
    }
    for (const match of sql.matchAll(/(?<![a-z_])status = any \(array\[([\s\S]*?)\]\)/g)) {
      statuses = [...(match[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((value) => value[1]);
      statusSource = name;
    }
  }

  return { columns: [...columns].sort(), statuses, statusSource };
}

function parse(source) {
  return ts.createSourceFile('module.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function exportModifier(node) {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
  );
}

function unwrap(node) {
  let current = node;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAwaitExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isNonNullExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

// Callees that print, convert or measure a function without ever calling it.
const NON_INVOKING_CALLEES = new Set(['String', 'Number', 'Boolean', 'BigInt', 'Symbol']);
const NON_INVOKING_OWNERS = new Set(['console', 'JSON', 'Number', 'Math', 'logger', 'log']);

function isNonInvoking(callee) {
  if (!callee) return false;
  if (ts.isIdentifier(callee)) return NON_INVOKING_CALLEES.has(callee.text);
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    NON_INVOKING_OWNERS.has(callee.expression.text)
  );
}

/**
 * The names a node calls, and the names it hands to a call. A handed-on name is
 * a callback only when this module defines it, so it is followed and never
 * credited: `String(requireMemberPermission)` runs nothing.
 */
function calledNames(node) {
  const callees = new Set();
  const handedOn = new Set();
  const visit = (child) => {
    if (ts.isCallExpression(child) || ts.isNewExpression(child)) {
      const callee = unwrap(child.expression);
      if (callee && ts.isIdentifier(callee)) callees.add(callee.text);
      if (!isNonInvoking(callee)) {
        for (const value of child.arguments ?? []) {
          const inner = unwrap(value);
          if (inner && ts.isIdentifier(inner)) handedOn.add(inner.text);
        }
      }
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  return { callees, handedOn };
}

/**
 * A module's top-level functions and values by name, and its exports by the
 * name they leave under: declarations, `export const`, and export lists.
 */
function moduleBindings(source) {
  const locals = new Map();
  const exported = new Map();
  for (const statement of parse(source).statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      locals.set(statement.name.text, statement);
      if (exportModifier(statement)) exported.set(statement.name.text, statement.name.text);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!declaration.initializer) continue;
        if (!ts.isIdentifier(declaration.name)) {
          // `export const { POST } = handlers`: each bound name is what the
          // initializer hands back, so it runs what the initializer runs.
          const bind = (pattern) => {
            for (const element of pattern.elements) {
              if (!ts.isBindingElement(element)) continue;
              if (ts.isIdentifier(element.name)) {
                locals.set(element.name.text, declaration.initializer);
                if (exportModifier(statement)) exported.set(element.name.text, element.name.text);
              } else bind(element.name);
            }
          };
          bind(declaration.name);
          continue;
        }
        locals.set(declaration.name.text, declaration.initializer);
        if (exportModifier(statement)) {
          exported.set(declaration.name.text, declaration.name.text);
        }
      }
    } else if (
      ts.isExportDeclaration(statement) &&
      !statement.isTypeOnly &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        exported.set(element.name.text, (element.propertyName ?? element.name).text);
      }
    } else if (
      ts.isExportDeclaration(statement) &&
      !statement.isTypeOnly &&
      statement.moduleSpecifier &&
      !statement.exportClause
    ) {
      // `export * from './impl'`: whatever handlers that module exports are the
      // route's, and none of them is visible here, so each method is unmeasured.
      for (const method of HANDLER_METHODS) {
        if (!exported.has(method)) exported.set(method, method);
      }
    }
  }
  return { locals, exported };
}

/** Every name the handler runs, following the module's own functions. */
function reachedCalls(locals, start) {
  const calls = new Set();
  const seen = new Set();
  const queue = [start];
  while (queue.length > 0) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    const node = locals.get(name);
    if (!node) continue;
    const { callees, handedOn } = calledNames(node);
    for (const called of callees) {
      calls.add(called);
      if (locals.has(called)) queue.push(called);
    }
    for (const callback of handedOn) if (locals.has(callback)) queue.push(callback);
    // `export const { POST } = handlers`: the initializer is the name itself.
    const bare = unwrap(node);
    if (bare && ts.isIdentifier(bare) && locals.has(bare.text)) queue.push(bare.text);
  }
  return calls;
}

/** Each HTTP handler the route exports, with every name its execution calls. */
export function routeHandlers(source) {
  const { locals, exported } = moduleBindings(source);
  const handlers = new Map();
  for (const method of HANDLER_METHODS) {
    const local = exported.get(method);
    if (local) handlers.set(method, reachedCalls(locals, local));
  }
  return handlers;
}

/** Service functions that write an audit event of their own. */
function auditedServiceFunctions(repoRoot) {
  const audited = new Set();
  for (const file of listFiles(repoRoot, SERVICE_DIR)) {
    if (file.includes('__tests__')) continue;
    const { locals, exported } = moduleBindings(read(repoRoot, file) ?? '');
    for (const [name, local] of exported) {
      if (reachedCalls(locals, local).has('recordAuditEvent')) audited.add(name);
    }
  }
  return audited;
}

export function checkEnterpriseContracts(repoRoot = REPO_ROOT) {
  const problems = [];

  const lifecycle = readLifecycleVocabulary(repoRoot);
  if (lifecycle === null) {
    problems.push(`${LIFECYCLE_PATH}: the contract lifecycle is not declared anywhere.`);
  } else {
    if (lifecycle.states.length === 0 || lifecycle.events.length === 0) {
      problems.push(`${LIFECYCLE_PATH}: the lifecycle declares no states or no events.`);
    }
    for (const state of lifecycle.states) {
      const covered = lifecycle.table[state];
      if (!covered) {
        problems.push(`${LIFECYCLE_PATH}: state "${state}" has no row in the transition table.`);
        continue;
      }
      for (const event of lifecycle.events) {
        if (!covered.includes(event)) {
          problems.push(
            `${LIFECYCLE_PATH}: state "${state}" states no outcome for event "${event}".`,
          );
        }
      }
    }
  }

  const models = readCommercialModels(repoRoot);
  const commitments = read(repoRoot, COMMITMENTS_PATH) ?? '';
  const contractTest = read(repoRoot, CONTRACT_TEST_PATH) ?? '';
  if (models === null) {
    problems.push(`${COMMITMENTS_PATH}: the commercial models are not declared anywhere.`);
  } else {
    for (const model of models) {
      if (!new RegExp(`return '${model}'`).test(commitments)) {
        problems.push(
          `${COMMITMENTS_PATH}: model "${model}" is declared but no terms resolve to it.`,
        );
      }
      if (!contractTest.includes(model)) {
        problems.push(`${CONTRACT_TEST_PATH}: model "${model}" has no test.`);
      }
    }
  }

  const columns = readAgreementColumns(repoRoot);
  const schema = readAgreementSchema(repoRoot);
  if (columns === null) {
    problems.push(`${SERVICE_DIR}/agreement-store.ts: the agreement columns are not declared.`);
  } else {
    for (const column of columns) {
      if (!schema.columns.includes(column)) {
        problems.push(
          `${SERVICE_DIR}/agreement-store.ts: column "${column}" is read but no migration creates it on ${AGREEMENT_TABLE}.`,
        );
      }
    }
  }

  const typesSource = read(repoRoot, path.join(SERVICE_DIR, 'types.ts')) ?? '';
  const declaredStatuses = stringArray(typesSource, 'COMMERCIAL_AGREEMENT_STATUSES') ?? [];
  if (schema.statuses !== null) {
    for (const status of schema.statuses) {
      if (!declaredStatuses.includes(status)) {
        problems.push(
          `${SERVICE_DIR}/types.ts: ${schema.statusSource} stores status "${status}", which the domain does not name.`,
        );
      }
    }
    for (const status of declaredStatuses) {
      if (!schema.statuses.includes(status)) {
        problems.push(
          `${MIGRATIONS_DIR}/${schema.statusSource}: the domain names status "${status}", which the table refuses.`,
        );
      }
    }
  }

  const audited = auditedServiceFunctions(repoRoot);
  for (const file of listFiles(repoRoot, ROUTE_DIR)) {
    if (!file.endsWith('route.ts')) continue;
    const handlers = routeHandlers(read(repoRoot, file) ?? '');
    for (const [method, calls] of handlers) {
      if (!calls.has('requireMemberPermission')) {
        problems.push(
          `${file}: ${method} reads or changes a contract without checking a workspace permission.`,
        );
      }
      if (!MUTATING_METHODS.includes(method)) continue;
      if (!calls.has('requireCsrfToken')) {
        problems.push(`${file}: ${method} changes a contract with no CSRF check.`);
      }
      if (![...audited].some((name) => calls.has(name))) {
        problems.push(
          `${file}: ${method} changes a contract through nothing that writes an audit event.`,
        );
      }
    }
  }

  for (const file of [...listFiles(repoRoot, SERVICE_DIR), ...listFiles(repoRoot, ROUTE_DIR)]) {
    const source = read(repoRoot, file) ?? '';
    const lines = source.split('\n');
    lines.forEach((line, index) => {
      if (/^\s*(\*|\/\/)/.test(line)) return;
      for (const [label, pattern] of FLOAT_PATTERNS) {
        if (pattern.test(line)) {
          problems.push(`${file}:${index + 1}: money arithmetic uses a ${label}.`);
        }
      }
    });
    for (const source_ of SELF_SERVE_SOURCES) {
      if (source.includes(source_)) {
        problems.push(
          `${file}: the enterprise commercial domain reaches into the self-serve catalog (${source_}).`,
        );
      }
    }
  }

  return problems;
}

function main() {
  const problems = checkEnterpriseContracts(process.cwd());
  if (problems.length > 0) {
    console.error('Enterprise commercial domain check failed:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log('Enterprise commercial domain check passed.');
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith('check-enterprise-contracts.mjs')) {
  main();
}
