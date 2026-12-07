#!/usr/bin/env node

import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { maskSqlText, sqlConstrainsColumn } from './lib/project-context-boundary.mjs';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const SCANNED_DIRS = ['apps/web/db/neon', 'apps/web/lib', 'apps/web/app/api'];

/**
 * An allowance belongs to an account, not to the window it was opened in. A
 * predicate on any of these would give one person a second allowance the
 * moment they opened the desktop app, and would make the figure each surface
 * shows them a different number for the same spend.
 */
export const SURFACE_PREDICATES = [
  'source_surface',
  'origin_surface',
  'surface_id',
  'surface_type',
  'client_surface',
  'client_platform',
  'client_type',
  'platform_id',
  'platform_type',
  'device_type',
  'app_surface',
];

/** The tables that hold what an account has spent and what it was allocated. */
export const POOL_TABLES = ['credit_transactions', 'token_credits'];

const SQL_EXTENSIONS = new Set(['.sql']);
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.mjs']);
const SKIPPED = /(^|\/)(node_modules|__tests__|\.next|dist)(\/|$)|\.test\.[a-z]+$|\.d\.ts$/;

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry);
    if (SKIPPED.test(full)) continue;
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

export function scannedFiles(repoRoot = REPO_ROOT) {
  const files = [];
  for (const dir of SCANNED_DIRS) {
    for (const file of walk(path.join(repoRoot, dir))) {
      const extension = path.extname(file);
      if (SQL_EXTENSIONS.has(extension) || CODE_EXTENSIONS.has(extension)) {
        files.push(path.relative(repoRoot, file));
      }
    }
  }
  return files.sort();
}

function stripComments(source) {
  return source.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * The statements that decide, or report, what an account has left.
 *
 * A statement is any span that both names one of the pool tables and either
 * aggregates it or compares it, which is what an admission decision and a
 * usage figure have in common and what an unrelated `create table` does not.
 */
export function poolStatements(source) {
  const text = stripComments(source);
  const statements = [];
  for (const raw of text.split(';')) {
    const statement = raw.trim();
    if (statement.length === 0) continue;
    const lower = statement.toLowerCase();
    if (!POOL_TABLES.some((table) => lower.includes(table))) continue;
    if (/\bcreate\s+(table|index|trigger|policy)\b/.test(lower)) continue;
    if (/\bgrant\b|\balter\s+table\b|\bcomment\s+on\b|\bdrop\b/.test(lower)) continue;
    if (!/\b(sum|count|select|update)\b/.test(lower)) continue;
    statements.push(statement);
  }
  return statements;
}

/** The columns a statement groups or partitions its rows by. */
function groupingLists(statement) {
  const text = maskSqlText(statement).toLowerCase();
  return [
    ...text.matchAll(
      /\b(?:group|partition)\s+by\b([\s\S]*?)(?=\border\s+by\b|\bhaving\b|\blimit\b|\boffset\b|\bwindow\b|\bunion\b|\breturning\b|\)|;|$)/g,
    ),
  ].map((match) => match[1]);
}

/** Each aggregate FILTER (WHERE ...) condition, which splits a sum wherever it sits. */
function aggregateFilters(statement) {
  const text = maskSqlText(statement).toLowerCase();
  return [...text.matchAll(/\bfilter\s*\(\s*where\b([^()]*(?:\([^()]*\)[^()]*)*)\)/g)].map(
    (match) => `where ${match[1]}`,
  );
}

/**
 * A statement splits the pool when it constrains, filters or groups by a
 * surface: a comparison in a WHERE, FILTER, JOIN or HAVING clause, or a
 * GROUP BY or PARTITION BY list. The name in a select list, a quoted value or a
 * comment splits nothing.
 */
export function surfaceSplits(source) {
  const found = [];
  for (const statement of poolStatements(source)) {
    const grouping = groupingLists(statement);
    for (const predicate of SURFACE_PREDICATES) {
      const grouped = grouping.some((list) => new RegExp(`\\b${predicate}\\b`).test(list));
      const filtered = aggregateFilters(statement).some((filter) =>
        sqlConstrainsColumn(filter, [predicate]),
      );
      if (grouped || filtered || sqlConstrainsColumn(statement, [predicate])) {
        found.push({ predicate, statement: statement.slice(0, 200) });
      }
    }
  }
  return found;
}

/**
 * The SQL a file holds: a migration whole, and in code only the text of its
 * string and template literals, each its own statement, so code and prose
 * around a query never reach the SQL reader.
 */
export function sqlTextOf(file, source) {
  if (SQL_EXTENSIONS.has(path.extname(file))) return source;
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const literals = [];
  const visit = (node) => {
    if (ts.isStringLiteralLike(node)) literals.push(node.text);
    else if (ts.isTemplateExpression(node)) {
      literals.push(
        node.head.text + node.templateSpans.map((span) => `\${}${span.literal.text}`).join(''),
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return literals.join(';\n');
}

export function checkUsagePoolIsShared(repoRoot = REPO_ROOT) {
  const violations = [];
  let scanned = 0;
  for (const file of scannedFiles(repoRoot)) {
    const source = readFileSync(path.join(repoRoot, file), 'utf8');
    if (!POOL_TABLES.some((table) => source.includes(table))) continue;
    scanned += 1;
    for (const split of surfaceSplits(sqlTextOf(file, source))) {
      violations.push({ file, ...split });
    }
  }
  return { scanned, violations };
}

function main() {
  const { scanned, violations } = checkUsagePoolIsShared();

  if (violations.length > 0) {
    console.error(
      'An account allowance is being split by the surface that spent it.\n' +
        'One account has one pool: web, desktop, mobile, the CLI and the extension\n' +
        'all spend it and all report the same remainder.\n',
    );
    for (const violation of violations) {
      console.error(`  ${violation.file}: predicate on ${violation.predicate}`);
      console.error(`    ${violation.statement.replace(/\s+/g, ' ')}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(
    `check-usage-pool-is-shared: ${scanned} files read the shared account pool, none splits it by surface`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
