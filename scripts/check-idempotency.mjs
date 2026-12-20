#!/usr/bin/env node

// A retried write that runs twice charges twice, sends twice or provisions
// twice. This guard enumerates every table that carries a deduplication key and
// fails on one whose key is not unique or whose class names no enforcement.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { readTableColumns } from './check-resource-metadata.mjs';
import { readPrimaryKeys } from './check-identifier-discipline.mjs';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const CONTRACT_PATH = 'packages/contracts/types/src/idempotency-contract.json';
export const MIGRATIONS_DIR = 'apps/web/db/neon';

export const IDEMPOTENT_OPERATIONS = Object.freeze([
  'billing',
  'webhooks',
  'tool-actions',
  'schedule-execution',
  'upload-finalize',
  'external-writes',
  'account-deletion',
  'provisioning',
  'invite-acceptance',
]);

function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

export function loadContract(repoRoot = REPO_ROOT) {
  return JSON.parse(readFileSync(path.join(repoRoot, CONTRACT_PATH), 'utf8'));
}

function readSource(repoRoot, relativePath) {
  try {
    return readFileSync(path.join(repoRoot, relativePath), 'utf8');
  } catch {
    return null;
  }
}

/** The WHERE clause of a partial index, or null for an index over every row. */
export function indexPredicate(afterColumns) {
  const found = /\bwhere\b([\s\S]*)$/.exec(afterColumns);
  return found ? found[1].trim() : null;
}

/**
 * Whether a partial unique index still makes every request identity unique.
 * PostgreSQL enforces a partial unique index only among the rows its predicate
 * admits, so the only predicate that leaves the identity fully covered is one
 * that drops rows carrying no key at all: `<indexed column> is not null`,
 * joined by `and`. `where false`, a status filter or a soft-delete filter
 * leave identical requests free to insert twice outside it.
 */
export function predicateCoversEveryKey(predicate, columns) {
  if (predicate === null) return true;
  const conjuncts = predicate
    .replace(/^\(+|\)+$/g, '')
    .split(/\s+and\s+/)
    .map((part) =>
      part
        .trim()
        .replace(/^\(+|\)+$/g, '')
        .trim(),
    );
  return conjuncts.every((part) => {
    const column = /^"?([a-z_][a-z0-9_]*)"?\s+is\s+not\s+null$/.exec(part)?.[1];
    return column !== undefined && columns.includes(column);
  });
}

/** Every unique constraint and unique index the migrations declare. */
export function readUniqueKeys(repoRoot = REPO_ROOT) {
  const dir = path.join(repoRoot, MIGRATIONS_DIR);
  const unique = new Map();
  const add = (table, columns) => {
    const entries = unique.get(table) ?? [];
    entries.push(columns.map((column) => column.trim().replace(/"/g, '')));
    unique.set(table, entries);
  };

  for (const name of readdirSync(dir)
    .filter((entry) => /^\d{4}_.+\.sql$/.test(entry))
    .sort()) {
    const sql = stripSqlComments(readFileSync(path.join(dir, name), 'utf8')).toLowerCase();

    for (const match of sql.matchAll(
      /create\s+unique\s+index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?[a-z_][a-z0-9_]*\s+on\s+(?:only\s+)?(?:public\s*\.\s*)?([a-z_][a-z0-9_]*)\s*\(([^)]*)\)/g,
    )) {
      const end = sql.indexOf(';', match.index + match[0].length);
      const rest = sql.slice(match.index + match[0].length, end === -1 ? sql.length : end);
      const columns = match[2].split(',').map((column) => column.trim().replace(/"/g, ''));
      if (!predicateCoversEveryKey(indexPredicate(rest), columns)) continue;
      add(match[1], columns);
    }
    for (const match of sql.matchAll(
      /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\s*\.\s*)?([a-z_][a-z0-9_]*)\s*\(([\s\S]*?)\n\s*\)\s*;/g,
    )) {
      for (const constraint of match[2].matchAll(/unique\s*\(([^)]*)\)/g)) {
        add(match[1], constraint[1].split(','));
      }
      for (const line of match[2].split('\n')) {
        const column = /^\s*([a-z_][a-z0-9_]*)\s+[^,]*\bunique\b/.exec(line);
        if (column !== null) add(match[1], [column[1]]);
      }
    }
    for (const match of sql.matchAll(
      /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\s*\.\s*)?([a-z_][a-z0-9_]*)\s+([\s\S]*?);/g,
    )) {
      for (const constraint of match[2].matchAll(/unique\s*\(([^)]*)\)/g)) {
        add(match[1], constraint[1].split(','));
      }
    }
  }

  return unique;
}

/** Tables that carry a deduplication key, whatever it is spelled. */
export function findDeduplicatedTables({ tables, contract }) {
  const matcher = new RegExp(contract.keyColumnMatch);
  const found = new Map();
  for (const [table, columns] of tables) {
    const keys = [...columns].filter((column) => matcher.test(column)).sort();
    if (keys.length > 0) found.set(table, keys);
  }
  return found;
}

function checkOperations({ repoRoot, contract, tables, errors }) {
  for (const name of IDEMPOTENT_OPERATIONS) {
    const operation = contract.operations[name];
    if (operation === undefined) {
      errors.push(
        `${CONTRACT_PATH}: "${name}" is an operation that must run at most once and declares nothing.`,
      );
      continue;
    }
    if (typeof operation.why !== 'string' || operation.why.trim().length === 0) {
      errors.push(`${CONTRACT_PATH}: "${name}" does not say what running twice would do.`);
    }
    if (!exists(repoRoot, operation.enforcedBy)) {
      errors.push(
        `${CONTRACT_PATH}: "${name}" is enforced by ${operation.enforcedBy}, which does not exist.`,
      );
      continue;
    }
    const source = readSource(repoRoot, operation.enforcedBy) ?? '';
    const code = executableText(operation.enforcedBy, source);
    const fenceText = executableText(operation.enforcedBy, source, { identifiers: false });
    if (!new RegExp(contract.enforcementMatch, 'i').test(fenceText)) {
      errors.push(
        `${operation.enforcedBy}: is named as the at-most-once fence for "${name}" and claims no ` +
          'key. Nothing there refuses a second run of the same request.',
      );
    }
    const stores = operation.tables ?? [];
    if (stores.length > 0 && !stores.some((table) => new RegExp(`\\b${table}\\b`).test(code))) {
      errors.push(
        `${operation.enforcedBy}: is named as the fence for "${name}" and never touches ` +
          `${stores.join(', ')}, the stores "${name}" claims, so it fences some other operation.`,
      );
    }
    for (const table of operation.tables ?? []) {
      if (!tables.has(table)) {
        errors.push(`${CONTRACT_PATH}: "${name}" names ${table}, which no migration creates.`);
      }
    }
  }

  for (const name of Object.keys(contract.operations)) {
    if (!IDEMPOTENT_OPERATIONS.includes(name)) {
      errors.push(
        `${CONTRACT_PATH}: "${name}" is not one of the operations that must run at most once: ` +
          `${IDEMPOTENT_OPERATIONS.join(', ')}.`,
      );
    }
  }
}

function referencedElsewhere(declaration) {
  if (!ts.isIdentifier(declaration.name)) return true;
  const name = declaration.name.text;
  let count = 0;
  const visit = (node) => {
    if (ts.isIdentifier(node) && node.text === name && node !== declaration.name) count += 1;
    ts.forEachChild(node, visit);
  };
  visit(declaration.getSourceFile());
  return count > 0;
}

/** Whether a literal's text reaches a query, a refusal or a caller, or is dropped. */
function literalUsed(node) {
  let child = node;
  let parent = node.parent;
  while (
    parent &&
    (ts.isParenthesizedExpression(parent) ||
      ts.isTemplateSpan(parent) ||
      ts.isTemplateExpression(parent) ||
      ts.isAsExpression(parent) ||
      ts.isArrayLiteralExpression(parent) ||
      ts.isConditionalExpression(parent) ||
      (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.PlusToken))
  ) {
    child = parent;
    parent = parent.parent;
  }
  if (!parent) return false;
  if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
    return (parent.arguments ?? []).includes(child);
  }
  if (ts.isTaggedTemplateExpression(parent)) return true;
  if (ts.isReturnStatement(parent) || ts.isThrowStatement(parent)) return true;
  if (ts.isArrowFunction(parent)) return parent.body === child;
  if (ts.isVariableDeclaration(parent)) return referencedElsewhere(parent);
  if (ts.isPropertyAssignment(parent)) return literalUsed(parent.parent);
  return false;
}

/**
 * A property name in an object literal a call receives, whose value is not a
 * constant and whose call is not a logger: `reserve({ idempotencyKey: key })`
 * hands the key to the code that refuses the repeat. A variable or function
 * that merely carries the word, `{ idempotent: true }` and a logged key do not.
 */
function isKeyHandedOn(identifier) {
  const owner = identifier.parent;
  if (!owner) return false;
  const shorthand = ts.isShorthandPropertyAssignment(owner);
  const named = (ts.isPropertyAssignment(owner) && owner.name === identifier) || shorthand;
  if (!named || !ts.isObjectLiteralExpression(owner.parent)) return false;
  const value = shorthand ? identifier : owner.initializer;
  if (ts.isLiteralExpression(value) || value.kind === ts.SyntaxKind.TrueKeyword) return false;
  if (value.kind === ts.SyntaxKind.FalseKeyword || value.kind === ts.SyntaxKind.NullKeyword) {
    return false;
  }
  let argument = owner.parent;
  while (
    argument.parent &&
    (ts.isParenthesizedExpression(argument.parent) || ts.isAwaitExpression(argument.parent))
  ) {
    argument = argument.parent;
  }
  const call = argument.parent;
  if (!call || !ts.isCallExpression(call) || !call.arguments.includes(argument)) return false;
  const callee = call.expression;
  const owner_ = ts.isPropertyAccessExpression(callee) ? callee.expression.getText() : '';
  const method = ts.isPropertyAccessExpression(callee) ? callee.name.text : callee.getText();
  return (
    !/^(?:console|logger|log)$/i.test(owner_) && !/^(?:log|debug|info|warn|error)/.test(method)
  );
}

/**
 * The parts of an enforcing module that run: SQL without its comments, and
 * for code, its identifiers plus every string a query, a refusal or a caller
 * receives. A marker in a comment or in a string nothing reads fences nothing.
 * Identifiers name things; they are text a store check may read, never text
 * that proves a run was refused (`identifiers: false`).
 */
export function executableText(relativePath, source, { identifiers = true } = {}) {
  if (relativePath.endsWith('.sql')) return stripSqlComments(source);
  const kind = relativePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(relativePath, source, ts.ScriptTarget.Latest, true, kind);
  const parts = [];
  const visit = (node) => {
    if (ts.isIdentifier(node)) {
      if (identifiers || isKeyHandedOn(node)) parts.push(node.text);
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (literalUsed(node)) parts.push(node.text);
    } else if (ts.isTemplateExpression(node)) {
      if (literalUsed(node)) {
        parts.push(node.head.text, ...node.templateSpans.map((span) => span.literal.text));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return parts.join('\n');
}

function exists(repoRoot, relativePath) {
  return typeof relativePath === 'string' && readSource(repoRoot, relativePath) !== null;
}

/** A key nothing makes unique deduplicates nothing. */
function checkKeysAreUnique({ contract, deduplicated, unique, errors }) {
  const claimed = new Map();
  for (const [name, operation] of Object.entries(contract.operations)) {
    for (const table of operation.tables ?? []) claimed.set(table, name);
  }
  const exempt = new Map((contract.advisoryKeys ?? []).map((entry) => [entry.table, entry]));
  const seen = new Set();

  for (const [table, keys] of [...deduplicated].sort(([a], [b]) => a.localeCompare(b))) {
    if (!claimed.has(table)) {
      errors.push(
        `${CONTRACT_PATH}: ${table} carries ${keys.join(', ')} and no operation claims it, so ` +
          'nothing says which repeated request it is meant to stop.',
      );
      continue;
    }
    const constraints = unique.get(table) ?? [];
    const covered = keys.some((key) => constraints.some((constraint) => constraint.includes(key)));
    if (covered) {
      if (exempt.has(table)) {
        errors.push(
          `${CONTRACT_PATH}: ${table} is recorded as having only an advisory key and the key is now ` +
            'unique. Delete the entry.',
        );
      }
      continue;
    }
    if (exempt.has(table)) {
      seen.add(table);
      continue;
    }
    errors.push(
      `${MIGRATIONS_DIR}: ${table}.${keys[0]} is a deduplication key with no unique constraint, so ` +
        'two copies of the same request both insert and the work happens twice.',
    );
  }

  for (const [table, entry] of exempt) {
    if (typeof entry.why !== 'string' || entry.why.trim().length === 0) {
      errors.push(`${CONTRACT_PATH}: advisory key ${table} carries no reason.`);
    }
    if (!seen.has(table)) {
      errors.push(
        `${CONTRACT_PATH}: advisory key ${table} no longer describes a real gap. Delete it; this list only shrinks.`,
      );
    }
  }

  for (const [table, name] of claimed) {
    if (deduplicated.has(table)) continue;
    errors.push(
      `${CONTRACT_PATH}: "${name}" claims ${table} as its at-most-once store and the table carries ` +
        'no deduplication key.',
    );
  }
}

export function checkIdempotency(repoRoot = REPO_ROOT) {
  const errors = [];
  const contract = loadContract(repoRoot);
  const tables = readTableColumns(repoRoot);
  const unique = readUniqueKeys(repoRoot);
  // A primary key is a unique key, so a composite one over the dedup column counts.
  for (const [table, key] of readPrimaryKeys(repoRoot)) {
    const entries = unique.get(table) ?? [];
    entries.push(key.columns.map((entry) => entry.column));
    unique.set(table, entries);
  }
  const deduplicated = findDeduplicatedTables({ tables, contract });

  checkOperations({ repoRoot, contract, tables, errors });
  checkKeysAreUnique({ contract, deduplicated, unique, errors });

  return {
    errors,
    report: {
      operations: Object.keys(contract.operations).length,
      deduplicated: deduplicated.size,
      unique: unique.size,
      advisory: (contract.advisoryKeys ?? []).length,
    },
  };
}

function main() {
  const { errors, report } = checkIdempotency(REPO_ROOT);

  if (errors.length > 0) {
    console.error('Idempotency check failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }

  console.log(
    `check-idempotency: OK (${report.operations} at-most-once operations, ${report.deduplicated} ` +
      `deduplicated tables, ${report.unique} tables with unique keys, ${report.advisory} advisory)`,
  );
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
