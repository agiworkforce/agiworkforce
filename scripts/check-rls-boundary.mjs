#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import ts from 'typescript';
import { stripComments } from './lib/module-graph.mjs';
import { USER_OWNED_TABLES } from './lib/db-isolation-tables.mjs';

const root = process.cwd();
const ALLOWLIST_PATH = 'scripts/config/rls-boundary-allowlist.json';
const SCAN_ROOTS = ['apps/web/app', 'apps/web/lib', 'apps/web/features'];
const PENDING_REASON = 'pending scoped migration';
const MIN_REASON_LENGTH = 10;
const IGNORED_DIRECTORY_NAMES = new Set(['node_modules', '.next', '__tests__']);
const ALLOWED_TOP_LEVEL_KEYS = new Set(['schemaVersion', 'entries']);
const ALLOWED_ENTRY_KEYS = new Set(['path', 'reason']);

const UNSCOPED_HANDLE_IDENTIFIERS = new Set(['getNeonDb', 'getNeonChatDb', 'getStripeWebhookDb']);
const GET_NEON_DB_RE = new RegExp(`\\b(?:${[...UNSCOPED_HANDLE_IDENTIFIERS].join('|')})\\b`);
const WEB_ALIAS_ROOT = 'apps/web';
const RESOLVE_SUFFIXES = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];
const TABLE_PATTERNS = new Map(
  [...USER_OWNED_TABLES].map((table) => [table, new RegExp(`\\b${table}\\b`)]),
);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRECTORY_NAMES.has(entry.name)) continue;
      walk(full, out);
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function findOffendingTables(searchable) {
  const found = [];
  for (const [table, pattern] of TABLE_PATTERNS) {
    if (pattern.test(searchable)) found.push(table);
  }
  return found;
}

function parse(file, source) {
  return ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

function unwrap(node) {
  let current = node;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAwaitExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isSatisfiesExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

/**
 * The value a static string expression evaluates to: escapes cooked and `+`
 * concatenations of literals folded, so `web\u005fconversations` and
 * `'web_' + 'conversations'` are the table the query receives.
 */
function staticString(node) {
  const inner = unwrap(node);
  if (!inner) return null;
  if (ts.isStringLiteral(inner) || ts.isNoSubstitutionTemplateLiteral(inner)) return inner.text;
  if (ts.isBinaryExpression(inner) && inner.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = staticString(inner.left);
    const right = left === null ? null : staticString(inner.right);
    return left === null || right === null ? null : left + right;
  }
  return null;
}

function staticStrings(tree) {
  const out = [];
  const visit = (node) => {
    const folded =
      ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken
        ? staticString(node)
        : null;
    if (folded !== null) {
      out.push(folded);
      return;
    }
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      out.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return out;
}

function resolveModule(specifier, fromRel, known) {
  const base = specifier.startsWith('@/')
    ? path.posix.join(WEB_ALIAS_ROOT, specifier.slice(2))
    : specifier.startsWith('.')
      ? path.posix.join(path.posix.dirname(fromRel), specifier)
      : null;
  if (base === null) return null;
  for (const suffix of RESOLVE_SUFFIXES) {
    if (known.has(`${base}${suffix}`)) return `${base}${suffix}`;
  }
  return null;
}

function hasExportModifier(node) {
  return (ts.getModifiers?.(node) ?? node.modifiers ?? []).some(
    (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
  );
}

/**
 * The imports, exports and local function values of one module, enough to
 * follow a raw connection handed out by a wrapper to the module that queries it.
 */
function describeModule(rel, tree, known) {
  const imports = new Map();
  const namespaces = new Map();
  const reExports = new Map();
  const exportedLocals = new Map();
  const locals = new Map();
  for (const statement of tree.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const target = resolveModule(statement.moduleSpecifier.text, rel, known);
      const bindings = statement.importClause?.namedBindings;
      if (!target || !bindings) continue;
      if (ts.isNamespaceImport(bindings)) namespaces.set(bindings.name.text, target);
      else {
        for (const element of bindings.elements) {
          imports.set(element.name.text, {
            target,
            imported: (element.propertyName ?? element.name).text,
          });
        }
      }
    } else if (ts.isExportDeclaration(statement) && statement.exportClause) {
      if (!ts.isNamedExports(statement.exportClause)) continue;
      const target =
        statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)
          ? resolveModule(statement.moduleSpecifier.text, rel, known)
          : null;
      for (const element of statement.exportClause.elements) {
        const local = (element.propertyName ?? element.name).text;
        if (target) reExports.set(element.name.text, { target, imported: local });
        else exportedLocals.set(element.name.text, local);
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
      locals.set(statement.name.text, statement);
      if (hasExportModifier(statement))
        exportedLocals.set(statement.name.text, statement.name.text);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
        locals.set(declaration.name.text, declaration.initializer);
        if (hasExportModifier(statement)) {
          exportedLocals.set(declaration.name.text, declaration.name.text);
        }
      }
    }
  }
  return { rel, tree, imports, namespaces, reExports, exportedLocals, locals };
}

function returnedExpressions(fn) {
  if (!fn.body) return [];
  if (!ts.isBlock(fn.body)) return [fn.body];
  const out = [];
  const visit = (node) => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isReturnStatement(node) && node.expression) out.push(node.expression);
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(fn.body, visit);
  return out;
}

/**
 * True when `name`, read inside `module`, is the raw handle factory itself or a
 * function that hands back what one returns.
 */
function isHandleBinding(module, name, wrappers, seen = new Set()) {
  if (UNSCOPED_HANDLE_IDENTIFIERS.has(name)) return true;
  const imported = module.imports.get(name);
  if (imported) return wrappers.get(imported.target)?.has(imported.imported) ?? false;
  const local = module.locals.get(name);
  if (!local || seen.has(name)) return false;
  seen.add(name);
  return valueIsHandle(module, local, wrappers, seen);
}

function isHandleReference(module, node, wrappers, seen) {
  const inner = unwrap(node);
  if (!inner) return false;
  if (ts.isIdentifier(inner)) return isHandleBinding(module, inner.text, wrappers, seen);
  if (ts.isPropertyAccessExpression(inner) || ts.isElementAccessExpression(inner)) {
    const owner = unwrap(inner.expression);
    const key = ts.isPropertyAccessExpression(inner)
      ? inner.name.text
      : staticString(inner.argumentExpression);
    if (key === null || !owner || !ts.isIdentifier(owner)) return false;
    const target = module.namespaces.get(owner.text);
    return Boolean(
      target && (UNSCOPED_HANDLE_IDENTIFIERS.has(key) || wrappers.get(target)?.has(key)),
    );
  }
  return false;
}

function isHandleCall(module, node, wrappers, seen) {
  const inner = unwrap(node);
  return Boolean(
    inner &&
    ts.isCallExpression(inner) &&
    isHandleReference(module, inner.expression, wrappers, seen),
  );
}

function valueIsHandle(module, value, wrappers, seen) {
  if (
    ts.isFunctionDeclaration(value) ||
    ts.isArrowFunction(value) ||
    ts.isFunctionExpression(value)
  ) {
    return returnedExpressions(value).some((expression) =>
      isHandleCall(module, expression, wrappers, seen),
    );
  }
  return isHandleReference(module, value, wrappers, seen);
}

/** Each module's exports that hand out the raw connection, to a fixed point. */
function rawConnectionWrappers(modules) {
  const wrappers = new Map([...modules.keys()].map((rel) => [rel, new Set()]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const module of modules.values()) {
      const found = wrappers.get(module.rel);
      const add = (name) => {
        if (found.has(name)) return;
        found.add(name);
        changed = true;
      };
      for (const [exported, local] of module.exportedLocals) {
        if (!UNSCOPED_HANDLE_IDENTIFIERS.has(local) && isHandleBinding(module, local, wrappers)) {
          add(exported);
        }
      }
      for (const [exported, { target, imported }] of module.reExports) {
        if (wrappers.get(target)?.has(imported)) add(exported);
      }
    }
  }
  return wrappers;
}

/** The wrapper bindings a module takes the raw connection through, by name. */
function wrappersReached(module, wrappers) {
  const reached = [];
  for (const [local, { target, imported }] of module.imports) {
    if (wrappers.get(target)?.has(imported)) reached.push(`${local} from ${target}`);
  }
  for (const [namespace, target] of module.namespaces) {
    const exposed = wrappers.get(target);
    if (!exposed || exposed.size === 0) continue;
    const visit = (node) => {
      if (
        (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
        ts.isIdentifier(unwrap(node.expression) ?? node) &&
        unwrap(node.expression).text === namespace
      ) {
        const key = ts.isPropertyAccessExpression(node)
          ? node.name.text
          : staticString(node.argumentExpression);
        if (key !== null && exposed.has(key)) reached.push(`${namespace}.${key} from ${target}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(module.tree);
  }
  return reached;
}

function loadAllowlist() {
  const abs = path.join(root, ALLOWLIST_PATH);
  if (!fs.existsSync(abs)) return { schemaVersion: 1, entries: [] };
  return JSON.parse(fs.readFileSync(abs, 'utf8'));
}

function validateAllowlist(allowlist, errors) {
  for (const key of Object.keys(allowlist)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) {
      errors.push(`${ALLOWLIST_PATH}: unknown top-level key "${key}".`);
    }
  }
  const seen = new Set();
  for (const entry of allowlist.entries ?? []) {
    for (const key of Object.keys(entry)) {
      if (!ALLOWED_ENTRY_KEYS.has(key)) {
        errors.push(
          `${ALLOWLIST_PATH}: entry ${entry.path ?? '(unknown)'} has unknown key "${key}".`,
        );
      }
    }
    if (!entry.path || typeof entry.path !== 'string') {
      errors.push(`${ALLOWLIST_PATH}: an entry is missing a "path" string.`);
      continue;
    }
    if (seen.has(entry.path)) errors.push(`${ALLOWLIST_PATH}: duplicate entry for ${entry.path}.`);
    seen.add(entry.path);
    if (
      !entry.reason ||
      typeof entry.reason !== 'string' ||
      entry.reason.trim().length < MIN_REASON_LENGTH ||
      /[\r\n]/.test(entry.reason)
    ) {
      errors.push(
        `${ALLOWLIST_PATH}: entry ${entry.path} needs a one-line reason of at least ` +
          `${MIN_REASON_LENGTH} characters.`,
      );
    }
  }
}

function findOffenders() {
  const offenders = new Map();
  const files = SCAN_ROOTS.flatMap((dir) => walk(path.join(root, dir)));
  const known = new Set(files.map((file) => path.relative(root, file).split(path.sep).join('/')));
  const modules = new Map();
  const searchable = new Map();
  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    const source = fs.readFileSync(file, 'utf8');
    const tree = parse(rel, source);
    modules.set(rel, describeModule(rel, tree, known));
    searchable.set(rel, `${stripComments(source)}\n${staticStrings(tree).join('\n')}`);
  }
  const wrappers = rawConnectionWrappers(modules);
  for (const [rel, text] of searchable) {
    const via = wrappersReached(modules.get(rel), wrappers);
    if (!GET_NEON_DB_RE.test(text) && via.length === 0) continue;
    const tables = findOffendingTables(text);
    if (tables.length === 0) continue;
    offenders.set(rel, { tables, via });
  }
  return offenders;
}

const allowlist = loadAllowlist();
const errors = [];
validateAllowlist(allowlist, errors);

const allowlistByPath = new Map((allowlist.entries ?? []).map((entry) => [entry.path, entry]));
const offenders = findOffenders();

for (const [rel, { tables, via }] of offenders) {
  if (allowlistByPath.has(rel)) continue;
  const through = via.length > 0 ? ` (through ${via.join(', ')})` : '';
  errors.push(
    `${rel}: reaches the BYPASSRLS getNeonDb() connection${through} and references user-owned ` +
      `table(s) [${tables.join(', ')}], with no entry in ${ALLOWLIST_PATH}.`,
  );
}

const stale = (allowlist.entries ?? [])
  .map((entry) => entry.path)
  .filter((relPath) => !offenders.has(relPath));

if (stale.length > 0) {
  errors.push(
    `${ALLOWLIST_PATH}: ${stale.length} entr(ies) no longer offend and must be removed, this ` +
      `list only ratchets down:\n  ${stale.join('\n  ')}`,
  );
}

if (errors.length > 0) {
  console.error('RLS import-boundary check FAILED:\n');
  for (const error of errors) console.error(`- ${error}\n`);
  console.error(
    'Each file above reaches getNeonDb(), which runs BYPASSRLS, while touching a user-owned ' +
      'table. Move the call site to getUserScopedDb()/getCurrentUserRlsDb() from ' +
      'apps/web/lib/server/rls-db.ts, or add an entry to ' +
      `${ALLOWLIST_PATH} with an honest one-line reason (cron, webhook, admin, operator, SCIM, ` +
      'waitlist, or a documented reason the row id already carries the owner constraint).',
  );
  process.exit(1);
}

const pending = (allowlist.entries ?? []).filter((entry) => entry.reason === PENDING_REASON).length;

console.log(
  `RLS import-boundary check passed (${offenders.size} file(s) reach getNeonDb() over a ` +
    `user-owned table, all allowlisted in ${ALLOWLIST_PATH}; ${pending} marked ${PENDING_REASON}).`,
);
