#!/usr/bin/env node

// The routes that decide who somebody is. This guard enumerates them from the
// route tree rather than from a list, and fails on one that throttles nothing,
// records nothing, resolves an identity its own way, sets a session cookie a
// script can read, or stores a bearer token a backup can be read for.

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { readTableColumns } from './check-resource-metadata.mjs';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const CONTRACT_PATH = 'packages/contracts/types/src/auth-surface-contract.json';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx']);

export function loadContract(repoRoot = REPO_ROOT) {
  return JSON.parse(readFileSync(path.join(repoRoot, CONTRACT_PATH), 'utf8'));
}

function readSource(repoRoot, relativePath) {
  try {
    return readFileSync(path.join(repoRoot, relativePath), 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function isTestPath(relativePath) {
  return (
    /\.(test|spec)\.[cm]?tsx?$/.test(relativePath) ||
    /(^|\/)(__tests__|__mocks__|e2e)\//.test(relativePath)
  );
}

/** Every route handler under the auth roots, found by walking the tree. */
export function findAuthRoutes(repoRoot, roots) {
  const found = [];
  const walk = (relativeDir) => {
    let entries;
    try {
      entries = readdirSync(path.join(repoRoot, relativeDir));
    } catch (error) {
      if (error?.code === 'ENOENT') return;
      throw error;
    }
    for (const entry of entries.sort()) {
      const relativePath = `${relativeDir}/${entry}`;
      if (statSync(path.join(repoRoot, relativePath)).isDirectory()) {
        walk(relativePath);
        continue;
      }
      if (entry === 'route.ts') found.push(relativePath);
    }
  };
  for (const root of roots) walk(root);
  return found;
}

function repositoryFiles(repoRoot) {
  const output = execFileSync(
    'git',
    ['-C', repoRoot, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );
  return [...new Set(output.split('\0').filter(Boolean))].sort();
}

function parse(source, relativePath = 'route.ts') {
  const kind = relativePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(relativePath, source, ts.ScriptTarget.Latest, true, kind);
}

function unwrap(node) {
  let current = node;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isAwaitExpression(current) ||
      ts.isNonNullExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

/** Where an import specifier points inside the repository, without its extension. */
function importTarget(specifier, fromPath) {
  if (specifier.startsWith('@/')) return `apps/web/${specifier.slice(2)}`;
  if (specifier.startsWith('.')) {
    return path.posix.normalize(path.posix.join(path.posix.dirname(fromPath), specifier));
  }
  return specifier;
}

/** Each locally bound import name, with the name it was exported under and the module it came from. */
function importBindings(sourceFile, fromPath) {
  const bindings = new Map();
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const named = statement.importClause?.namedBindings;
    if (!named || !ts.isNamedImports(named)) continue;
    const from = importTarget(statement.moduleSpecifier.text, fromPath);
    for (const element of named.elements) {
      bindings.set(element.name.text, {
        original: (element.propertyName ?? element.name).text,
        from,
      });
    }
  }
  return bindings;
}

/**
 * Whether the route calls one of `names`, as imported (from `module` when it
 * is given). A helper named in a comment, a string, or a local function of the
 * same name throttles and records nothing.
 */
export function callsImported(source, relativePath, names, module = null) {
  const sourceFile = parse(source, relativePath);
  const bindings = importBindings(sourceFile, relativePath);
  const wanted = module === null ? null : module.replace(/\.tsx?$/, '');
  let found = false;
  const visit = (node) => {
    if (found) return;
    if (ts.isCallExpression(node)) {
      const callee = unwrap(node.expression);
      const binding = callee && ts.isIdentifier(callee) ? bindings.get(callee.text) : undefined;
      if (
        binding &&
        names.includes(binding.original) &&
        (wanted === null || binding.from === wanted)
      ) {
        found = true;
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

function propertyName(name) {
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) return name.text;
  return null;
}

/** The object literal a `const` names, searched outward from where it is used. */
function objectBinding(identifier) {
  for (let scope = identifier.parent; scope; scope = scope.parent) {
    const statements = ts.isSourceFile(scope) || ts.isBlock(scope) ? scope.statements : null;
    if (!statements) continue;
    for (const statement of statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || declaration.name.text !== identifier.text)
          continue;
        const value = unwrap(declaration.initializer);
        return value && ts.isObjectLiteralExpression(value) ? value : null;
      }
    }
  }
  return null;
}

/**
 * What a flag's value stands for. A name that is a `const` of the module or of
 * an enclosing scope is the value it was given, so `const httpOnly = false;
 * set({ httpOnly })` turns the flag off as `httpOnly: false` does. Any other
 * name, a parameter or a `let`, is written somewhere this does not follow and
 * is left as the name.
 */
function flagValue(node, depth = 0) {
  const value = unwrap(node);
  if (!value || !ts.isIdentifier(value) || depth > 3 || value.text === 'undefined') return value;
  for (let scope = value.parent; scope; scope = scope.parent) {
    if (
      ts.isFunctionLike(scope) &&
      scope.parameters.some((p) => bindsParameter(p.name, value.text))
    ) {
      return value;
    }
    const statements = ts.isSourceFile(scope) || ts.isBlock(scope) ? scope.statements : null;
    if (!statements) continue;
    for (const statement of statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!bindsParameter(declaration.name, value.text)) continue;
        const isConst = Boolean(statement.declarationList.flags & ts.NodeFlags.Const);
        return isConst && ts.isIdentifier(declaration.name) && declaration.initializer
          ? flagValue(declaration.initializer, depth + 1)
          : value;
      }
    }
  }
  return value;
}

/** The attributes a cookie write is judged by. */
const FLAG_KEYS = new Set(['httpOnly', 'secure', 'sameSite']);

/**
 * A flag set to a name this cannot resolve, a parameter or a `let`, could be
 * `false` at run time, so the write is unreadable rather than credited.
 */
function isUnresolvedName(value) {
  return Boolean(value) && ts.isIdentifier(value) && value.text !== 'undefined';
}

/** Whether a parameter or declaration name, or a pattern it destructures, binds `name`. */
function bindsParameter(binding, name) {
  if (ts.isIdentifier(binding)) return binding.text === name;
  return binding.elements.some(
    (element) => !ts.isOmittedExpression(element) && bindsParameter(element.name, name),
  );
}

/**
 * The options a cookie write takes effect with: every property the literal and
 * the literals it spreads assign, the last one winning as it does at runtime.
 * A spread this check cannot follow makes the result `unreadable`.
 */
function effectiveOptions(object, depth = 0) {
  const options = new Map();
  let unreadable = false;
  for (const property of object.properties) {
    if (ts.isSpreadAssignment(property)) {
      const spread = unwrap(property.expression);
      const bound =
        spread && ts.isObjectLiteralExpression(spread)
          ? spread
          : spread && ts.isIdentifier(spread) && depth < 3
            ? objectBinding(spread)
            : null;
      if (!bound) {
        unreadable = true;
        continue;
      }
      const inner = effectiveOptions(bound, depth + 1);
      if (inner.unreadable) unreadable = true;
      for (const [key, value] of inner.options) options.set(key, value);
      continue;
    }
    if (ts.isPropertyAssignment(property)) {
      const name = propertyName(property.name);
      if (name === null) unreadable = true;
      else {
        const value = flagValue(property.initializer);
        if (FLAG_KEYS.has(name) && isUnresolvedName(value)) unreadable = true;
        options.set(name, value);
      }
    } else if (ts.isShorthandPropertyAssignment(property)) {
      const value = flagValue(property.name);
      if (FLAG_KEYS.has(property.name.text) && isUnresolvedName(value)) unreadable = true;
      options.set(property.name.text, value);
    }
  }
  return { options, unreadable };
}

/**
 * Every cookie write in a module, with the options it takes effect with. The
 * object form `set({ name, value, ...options })` and the positional form
 * `set(name, value, options)` are both read; a commented-out write is not one.
 */
export function cookieWrites(source, relativePath = 'route.ts') {
  const sourceFile = parse(source, relativePath);
  const writes = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const callee = node.expression;
      const receiver = unwrap(callee.expression);
      const isCookies =
        callee.name.text === 'set' &&
        receiver &&
        ((ts.isIdentifier(receiver) && receiver.text === 'cookieStore') ||
          (ts.isCallExpression(receiver) &&
            ts.isIdentifier(receiver.expression) &&
            receiver.expression.text === 'cookies') ||
          (ts.isPropertyAccessExpression(receiver) && receiver.name.text === 'cookies'));
      if (isCookies) {
        const first = unwrap(node.arguments[0]);
        const optionsNode =
          first && ts.isObjectLiteralExpression(first) ? first : unwrap(node.arguments[2]);
        let effective = { options: new Map(), unreadable: false };
        if (optionsNode && ts.isObjectLiteralExpression(optionsNode)) {
          effective = effectiveOptions(optionsNode);
        } else if (optionsNode && ts.isIdentifier(optionsNode)) {
          const bound = objectBinding(optionsNode);
          effective = bound ? effectiveOptions(bound) : { options: new Map(), unreadable: true };
        } else if (optionsNode) {
          effective = { options: new Map(), unreadable: true };
        }
        writes.push({ text: node.getText(sourceFile), ...effective });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return writes;
}

function isKeyword(node, kind) {
  return Boolean(node) && node.kind === kind;
}

/** A value that turns the flag off, or leaves it unset, whatever it is spelled as. */
function disables(flag, value) {
  if (value === undefined) return true;
  if (
    isKeyword(value, ts.SyntaxKind.FalseKeyword) ||
    isKeyword(value, ts.SyntaxKind.NullKeyword) ||
    (ts.isIdentifier(value) && value.text === 'undefined') ||
    (ts.isNumericLiteral(value) && Number(value.text) === 0) ||
    (ts.isStringLiteralLike(value) && value.text === '')
  ) {
    return true;
  }
  return (
    flag === 'sameSite' && ts.isStringLiteralLike(value) && value.text.toLowerCase() === 'none'
  );
}

export function isClearing(write) {
  const maxAge = write.options.get('maxAge');
  return Boolean(maxAge) && ts.isNumericLiteral(maxAge) && Number(maxAge.text) === 0;
}

function checkRoutes({ contract, repoRoot, errors, report }) {
  const routes = findAuthRoutes(repoRoot, contract.routeRoots);
  report.routes = routes.length;

  if (routes.length === 0) {
    errors.push(`${CONTRACT_PATH}: no route handler under ${contract.routeRoots.join(', ')}.`);
    return;
  }

  const rateLimitSource = readSource(repoRoot, contract.rateLimit.declaredIn);
  for (const helper of contract.rateLimit.helpers) {
    if (
      rateLimitSource === null ||
      !new RegExp(`export (?:async )?function ${helper}\\b`).test(rateLimitSource)
    ) {
      errors.push(
        `${contract.rateLimit.declaredIn}: no longer exports ${helper}, so the contract names a limiter ` +
          'nothing provides.',
      );
    }
  }

  const decisions = readSource(repoRoot, contract.audit.decisionRegistry);
  if (decisions === null) {
    errors.push(
      `${CONTRACT_PATH}: the audit decision registry ${contract.audit.decisionRegistry} does not exist.`,
    );
  }

  const auditDefects = new Map((contract.audit.defects ?? []).map((entry) => [entry.route, entry]));
  const auditDefectsSeen = new Set();

  for (const route of routes) {
    const source = readSource(repoRoot, route);
    if (source === null) continue;

    if (!callsImported(source, route, contract.rateLimit.helpers, contract.rateLimit.declaredIn)) {
      errors.push(
        `${route}: decides an identity and throttles nothing. ${contract.rateLimit.why}.`,
      );
    }

    const emits = callsImported(source, route, contract.audit.emitters);
    const suffix = route.replace(/^apps\/web\/app\/api\//, '');
    const decided = decisions !== null && decisions.includes(`'${suffix}'`);
    const defect = auditDefects.get(route);
    if (!emits && !decided) {
      if (defect === undefined) {
        errors.push(
          `${route}: records nothing and ${contract.audit.decisionRegistry} carries no decision for it. ` +
            `${contract.audit.why}.`,
        );
      } else {
        auditDefectsSeen.add(route);
        report.auditDefects += 1;
        for (const field of ['why', 'fix']) {
          if (typeof defect[field] !== 'string' || defect[field].trim().length === 0) {
            errors.push(`${CONTRACT_PATH}: the audit defect for ${route} carries no ${field}.`);
          }
        }
      }
    } else if (defect !== undefined) {
      errors.push(
        `${CONTRACT_PATH}: the audit defect for ${route} is stale, the route now records or is decided. ` +
          'Delete it; this list only shrinks.',
      );
      auditDefectsSeen.add(route);
    }

    for (const forbidden of contract.session.forbiddenImports) {
      if (source.includes(`from '${forbidden}'`)) {
        errors.push(
          `${route}: resolves an identity through ${forbidden} rather than ${contract.session.module}. ` +
            `${contract.session.why}.`,
        );
      }
    }
  }

  for (const route of auditDefects.keys()) {
    if (auditDefectsSeen.has(route)) continue;
    errors.push(
      `${CONTRACT_PATH}: the audit defect for ${route} names a route the auth tree no longer has.`,
    );
  }
}

function checkCookies({ contract, repoRoot, files, errors, report }) {
  for (const relativePath of files) {
    if (!contract.cookies.roots.some((root) => relativePath.startsWith(`${root}/`))) continue;
    if (!SOURCE_EXTENSIONS.has(path.extname(relativePath))) continue;
    if (isTestPath(relativePath)) continue;
    const source = readSource(repoRoot, relativePath);
    // Every write form below names a cookie store and calls `.set`; a module
    // with neither is not parsed.
    if (source === null || !/cookie/i.test(source) || !source.includes('.set')) continue;

    for (const write of cookieWrites(source, relativePath)) {
      if (isClearing(write)) continue;
      report.cookies += 1;
      if (write.unreadable) {
        errors.push(
          `${relativePath}: writes a cookie with options this check cannot read, so its ` +
            `${contract.cookies.required.join(', ')} cannot be confirmed. ${contract.cookies.why}.`,
        );
        continue;
      }
      const missing = contract.cookies.required.filter((flag) =>
        disables(flag, write.options.get(flag)),
      );
      if (missing.length === 0) continue;
      errors.push(
        `${relativePath}: writes a cookie without ${missing.join(', ')}. ${contract.cookies.why}.`,
      );
    }
  }
}

function checkTokenColumns({ contract, repoRoot, errors, report }) {
  const tables = readTableColumns(repoRoot);
  const matcher = new RegExp(contract.tokenColumns.match);
  const safe = new RegExp(contract.tokenColumns.safe);
  const recorded = new Map(
    (contract.tokenColumns.defects ?? []).map((entry) => [entry.column, entry]),
  );
  const seen = new Set();

  for (const table of contract.tokenColumns.tables) {
    const columns = tables.get(table);
    if (columns === undefined) {
      errors.push(`${CONTRACT_PATH}: names table ${table}, which no migration creates.`);
      continue;
    }
    for (const column of [...columns].sort()) {
      if (!matcher.test(column) || safe.test(column)) continue;
      report.tokenColumns += 1;
      const key = `${table}.${column}`;
      const defect = recorded.get(key);
      if (defect === undefined) {
        errors.push(
          `apps/web/db/neon: ${key} holds a bearer value in clear text. Hash it, encrypt it, or ` +
            `record it in ${CONTRACT_PATH} with the change that removes it.`,
        );
        continue;
      }
      seen.add(key);
      for (const field of ['why', 'fix']) {
        if (typeof defect[field] !== 'string' || defect[field].trim().length === 0) {
          errors.push(`${CONTRACT_PATH}: the ${key} defect carries no ${field}.`);
        }
      }
    }
  }

  for (const key of recorded.keys()) {
    if (seen.has(key)) continue;
    errors.push(
      `${CONTRACT_PATH}: the ${key} defect no longer matches a column. Delete it; this list only shrinks.`,
    );
  }
}

function checkAnalytics({ contract, repoRoot, errors, report }) {
  const source = readSource(repoRoot, contract.analytics.vocabulary);
  if (source === null) {
    errors.push(
      `${CONTRACT_PATH}: the analytics vocabulary ${contract.analytics.vocabulary} does not exist.`,
    );
    return;
  }
  const block = new RegExp(`export const ${contract.analytics.symbol} = \\[([\\s\\S]*?)\\]`).exec(
    source,
  );
  if (block === null) {
    errors.push(
      `${contract.analytics.vocabulary}: no longer declares ${contract.analytics.symbol}.`,
    );
    return;
  }
  const forbidden = new RegExp(contract.analytics.forbidden, 'i');
  for (const match of block[1].matchAll(/'([^']+)'/g)) {
    report.analyticsKeys += 1;
    if (forbidden.test(match[1])) {
      errors.push(
        `${contract.analytics.vocabulary}: ${contract.analytics.symbol} carries "${match[1]}". ` +
          `${contract.analytics.why}.`,
      );
    }
  }
}

export function checkAuthSurface(repoRoot = REPO_ROOT) {
  const errors = [];
  const contract = loadContract(repoRoot);
  const files = repositoryFiles(repoRoot);
  const report = { routes: 0, cookies: 0, tokenColumns: 0, analyticsKeys: 0, auditDefects: 0 };

  checkRoutes({ contract, repoRoot, errors, report });
  checkCookies({ contract, repoRoot, files, errors, report });
  checkTokenColumns({ contract, repoRoot, errors, report });
  checkAnalytics({ contract, repoRoot, errors, report });

  return { errors, report };
}

function main() {
  const { errors, report } = checkAuthSurface(REPO_ROOT);

  if (errors.length > 0) {
    console.error('Auth surface check failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }

  console.log(
    `check-auth-surface: OK (${report.routes} auth routes, ${report.cookies} cookie writes, ` +
      `${report.tokenColumns} bearer columns, ${report.analyticsKeys} analytics properties, ` +
      `${report.auditDefects} recorded audit gap(s))`,
  );
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
