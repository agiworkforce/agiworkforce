#!/usr/bin/env node

// Every cookie this product sets, found by sweeping the tree rather than by a
// list, and measured one write at a time. A cookie that carries a session or
// the proof bound to one is readable by script without HttpOnly, sent in the
// clear without Secure, attached to somebody else's form post without SameSite,
// and reachable from a sibling host the moment a Domain widens it.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { cookieWrites, isClearing } from './check-auth-surface.mjs';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const COOKIE_ROOTS = [
  'apps/web/app',
  'apps/web/lib',
  'apps/web/features',
  'apps/web/proxy.ts',
  'packages/platform/identity/src',
];

/** A tree with no cookie write means the sweep stopped finding them, not that none exist. */
export const MINIMUM_COOKIE_WRITES = 5;

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx']);
const SKIP_DIRECTORIES = new Set(['node_modules', '.next', 'dist', '__tests__', '__mocks__']);

const COOKIE_ATTRIBUTE = /;\s*(Path|HttpOnly|Secure|SameSite|Max-Age|Domain|Expires)\b/i;

/** `<name>=<value>` before the first attribute is what makes a string a Set-Cookie value. */
const COOKIE_HEADER_SHAPE = /^[^;]*=[^;]*;/;

const REQUIRED = [
  { name: 'HttpOnly', key: 'httpOnly', match: /;\s*HttpOnly\b/i },
  { name: 'Secure', key: 'secure', match: /;\s*Secure\b/i },
  { name: 'SameSite', key: 'sameSite', match: /;\s*SameSite\s*=/i },
  { name: 'Path', key: 'path', match: /;\s*Path\s*=/i },
];

const WEAKENED_HEADER = [{ name: 'SameSite=None', match: /;\s*SameSite\s*=\s*None\b/i }];

const WIDENED_HEADER = /;\s*Domain\s*=/i;

const DELETION_HEADER = /;\s*Max-Age\s*=\s*0\b/;

function isTestPath(relativePath) {
  return (
    /\.(test|spec)\.[cm]?tsx?$/.test(relativePath) ||
    /(^|\/)(__tests__|__mocks__|e2e)\//.test(relativePath)
  );
}

export function sourceFiles(repoRoot, roots) {
  const found = [];
  const walk = (relativePath) => {
    const absolute = path.join(repoRoot, relativePath);
    let stats;
    try {
      stats = statSync(absolute);
    } catch (error) {
      if (error?.code === 'ENOENT') return;
      throw error;
    }
    if (!stats.isDirectory()) {
      if (SOURCE_EXTENSIONS.has(path.extname(relativePath)) && !isTestPath(relativePath)) {
        found.push(relativePath);
      }
      return;
    }
    for (const entry of readdirSync(absolute).sort()) {
      if (SKIP_DIRECTORIES.has(entry)) continue;
      walk(path.posix.join(relativePath, entry));
    }
  };
  for (const root of roots) walk(root);
  return found;
}

/** The text of a string or template as it is read: its holes are one placeholder each. */
function literalText(node) {
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.reduce(
      (text, span) => `${text}\u0000${span.literal.text}`,
      node.head.text,
    );
  }
  return node.text;
}

/** A value that is not there: unset, `undefined`, `null`, `0` or an empty string. */
function isAbsent(value) {
  if (value === undefined) return true;
  return (
    value.kind === ts.SyntaxKind.NullKeyword ||
    (ts.isIdentifier(value) && value.text === 'undefined') ||
    (ts.isNumericLiteral(value) && Number(value.text) === 0) ||
    (ts.isStringLiteralLike(value) && value.text === '')
  );
}

/**
 * Every cookie this module sets, read from the parse: the options of each
 * `cookies().set` call with the values they take effect with, and each string
 * that is a Set-Cookie header value. A comment, or a string that merely says
 * what a flag is, is not a flag, a write or a header.
 */
export function cookieWritesIn(source, fileName = 'module.ts') {
  const writes = cookieWrites(source, fileName).map((write) => ({ kind: 'object', ...write }));

  const sourceFile = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const visit = (node) => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
      const literal = literalText(node);
      if (COOKIE_ATTRIBUTE.test(literal) && COOKIE_HEADER_SHAPE.test(literal)) {
        writes.push({ kind: 'header', text: literal });
      }
      if (!ts.isTemplateExpression(node)) return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  return writes;
}

function objectErrors(write, where, report) {
  const errors = [];
  if (write.unreadable) {
    return [
      `${where}: sets a cookie with options this check cannot read, so its HttpOnly, Secure, ` +
        'SameSite and Path cannot be confirmed.',
    ];
  }
  const option = (key) => write.options.get(key);

  if (option('domain') !== undefined && !isAbsent(option('domain'))) {
    errors.push(
      `${where}: widens the cookie to a Domain, so every sibling host of this deployment receives it.`,
    );
  }

  if (isClearing(write)) {
    report.deletions += 1;
    if (isAbsent(option('path'))) {
      errors.push(`${where}: clears a cookie without naming its Path, so the cookie survives.`);
    }
    return errors;
  }

  const missing = REQUIRED.filter((flag) => isAbsent(option(flag.key))).map((flag) => flag.name);
  if (missing.length > 0) errors.push(`${where}: sets a cookie without ${missing.join(', ')}.`);

  const weakened = [];
  for (const key of ['httpOnly', 'secure']) {
    const value = option(key);
    if (value && value.kind === ts.SyntaxKind.FalseKeyword) weakened.push(`${key}: false`);
  }
  const sameSite = option('sameSite');
  if (sameSite && ts.isStringLiteralLike(sameSite) && sameSite.text.toLowerCase() === 'none') {
    weakened.push("sameSite: 'none'");
  }
  for (const name of weakened) {
    errors.push(`${where}: sets ${name}, which is the attribute turned off, not set.`);
  }
  return errors;
}

function headerErrors(write, where, report) {
  const errors = [];
  if (WIDENED_HEADER.test(write.text)) {
    errors.push(
      `${where}: widens the cookie to a Domain, so every sibling host of this deployment receives it.`,
    );
  }
  if (DELETION_HEADER.test(write.text)) {
    report.deletions += 1;
    if (!/;\s*Path\s*=/i.test(write.text)) {
      errors.push(`${where}: clears a cookie without naming its Path, so the cookie survives.`);
    }
    return errors;
  }
  const missing = REQUIRED.filter((flag) => !flag.match.test(write.text)).map((flag) => flag.name);
  if (missing.length > 0) errors.push(`${where}: sets a cookie without ${missing.join(', ')}.`);
  for (const weak of WEAKENED_HEADER) {
    if (weak.match.test(write.text)) {
      errors.push(`${where}: sets ${weak.name}, which is the attribute turned off, not set.`);
    }
  }
  return errors;
}

export function checkSessionCookieAttributes(repoRoot = REPO_ROOT, options = {}) {
  const roots = options.roots ?? COOKIE_ROOTS;
  const minimum = options.minimumWrites ?? MINIMUM_COOKIE_WRITES;
  const errors = [];
  const report = { files: 0, writes: 0, deletions: 0 };

  for (const relativePath of sourceFiles(repoRoot, roots)) {
    const source = readFileSync(path.join(repoRoot, relativePath), 'utf8');
    const writes = cookieWritesIn(source, relativePath);
    if (writes.length === 0) continue;
    report.files += 1;

    for (const write of writes) {
      report.writes += 1;
      const where = `${relativePath}: ${write.text.replace(/\s+/g, ' ').slice(0, 90)}`;
      errors.push(
        ...(write.kind === 'object'
          ? objectErrors(write, where, report)
          : headerErrors(write, where, report)),
      );
    }
  }

  if (report.writes < minimum) {
    errors.push(
      `the sweep found ${report.writes} cookie write(s) under ${roots.join(', ')} and expected at least ` +
        `${minimum}: the patterns no longer match how this product writes cookies.`,
    );
  }

  return { errors, report };
}

function main() {
  const { errors, report } = checkSessionCookieAttributes();

  if (errors.length > 0) {
    console.error('Session cookie attribute check failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }

  console.log(
    `check-session-cookie-attributes: OK (${report.writes} cookie write(s) in ${report.files} file(s), ` +
      `${report.deletions} of them clearing a cookie)`,
  );
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
