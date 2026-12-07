#!/usr/bin/env node

// Every window the desktop shell opens is the same account on the same
// machine. A window that named a session of its own would be a second browser:
// signed in separately, signed out separately, and holding its own cookie jar
// for the same site. Each window is enumerated from the source rather than
// listed here, so a new one cannot be added without answering for its session.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
export const SHELL_DIR = 'apps/desktop/electron';
export const SHARED_PARTITION_SYMBOL = 'REMOTE_SESSION_PARTITION';

const REQUIRED_WEB_PREFERENCES = [
  ['contextIsolation', ts.SyntaxKind.TrueKeyword, 'true'],
  ['sandbox', ts.SyntaxKind.TrueKeyword, 'true'],
  ['nodeIntegration', ts.SyntaxKind.FalseKeyword, 'false'],
];

function sourceFiles(root, relativeDir) {
  const absolute = path.join(root, relativeDir);
  const found = [];
  for (const entry of readdirSync(absolute)) {
    const full = path.join(absolute, entry);
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__' || entry === 'dist' || entry === 'node_modules') continue;
      found.push(...sourceFiles(root, path.join(relativeDir, entry)));
      continue;
    }
    if (entry.endsWith('.ts') && !entry.endsWith('.d.ts')) {
      found.push(path.join(relativeDir, entry));
    }
  }
  return found.sort();
}

function unwrap(node) {
  let current = node;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isNonNullExpression(current))
  ) {
    current = current.expression;
  }
  return current;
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

function enclosingFunction(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isFunctionLike(current)) return current;
  }
  return null;
}

/** The initializer of the `const` an identifier names, read outward from where it is used. */
function constInitializer(identifier) {
  for (let scope = identifier.parent; scope; scope = scope.parent) {
    const statements =
      ts.isSourceFile(scope) || ts.isBlock(scope) || ts.isModuleBlock(scope)
        ? scope.statements
        : null;
    if (!statements) continue;
    for (const statement of statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || declaration.name.text !== identifier.text) {
          continue;
        }
        const isConst = Boolean(statement.declarationList.flags & ts.NodeFlags.Const);
        return isConst ? unwrap(declaration.initializer) : null;
      }
    }
  }
  return null;
}

/** The names `BrowserWindow` is constructed under: its own, an import alias, or a namespace member. */
function constructorMatcher(sourceFile) {
  const names = new Set(['BrowserWindow']);
  const namespaces = new Set();
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || statement.moduleSpecifier.text !== 'electron')
      continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings) continue;
    if (ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
    else {
      for (const element of bindings.elements) {
        if ((element.propertyName ?? element.name).text === 'BrowserWindow') {
          names.add(element.name.text);
        }
      }
    }
  }
  return (expression) => {
    const callee = unwrap(expression);
    if (ts.isIdentifier(callee)) return names.has(callee.text);
    return (
      ts.isPropertyAccessExpression(callee) &&
      callee.name.text === 'BrowserWindow' &&
      ts.isIdentifier(callee.expression) &&
      namespaces.has(callee.expression.text)
    );
  };
}

/**
 * Every `new BrowserWindow(...)` in a file, with the options object it was
 * handed, as the compiler parses it: a comment that spells a preference, or a
 * string that names the partition, is not a property of the window.
 */
export function browserWindowConstructions(source, fileName = 'window.ts') {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const isBrowserWindow = constructorMatcher(sourceFile);
  const found = [];
  const visit = (node) => {
    if (ts.isNewExpression(node) && isBrowserWindow(node.expression)) {
      const options = unwrap(node.arguments?.[0]);
      found.push({
        line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
        options: options && ts.isObjectLiteralExpression(options) ? options : null,
        body: options ? options.getText(sourceFile) : '',
        scope: enclosingFunction(node) ?? sourceFile,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

/** The value a literal assigns to `key`, the last assignment winning as it does at runtime. */
function effectiveProperty(object, key) {
  let value;
  for (const property of object.properties) {
    if (ts.isPropertyAssignment(property) && propertyName(property.name) === key) {
      value = unwrap(property.initializer);
    } else if (ts.isShorthandPropertyAssignment(property) && property.name.text === key) {
      value = property.name;
    }
  }
  return value;
}

function webPreferencesOf(options) {
  const value = effectiveProperty(options, 'webPreferences');
  if (value === undefined) return { missing: true };
  if (ts.isObjectLiteralExpression(value)) return { object: value };
  if (ts.isIdentifier(value)) {
    const bound = objectBinding(value);
    if (bound) return { object: bound };
  }
  return { unreadable: true };
}

/**
 * The handlers a session answers permission questions with. Every call to the
 * callback hands it `false`, and at least one does; a check handler returns
 * `false` on every path. Anything that can say yes, or never says, is not a
 * denial.
 */
function deniesRequests(handler) {
  const fn = unwrap(handler);
  if (!fn || !ts.isFunctionLike(fn) || fn.parameters.length < 3) return false;
  const callback = fn.parameters[2].name;
  if (!ts.isIdentifier(callback)) return false;
  let denied = 0;
  let other = 0;
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (node.expression.text === callback.text) {
        const argument = unwrap(node.arguments[0]);
        if (argument && argument.kind === ts.SyntaxKind.FalseKeyword) denied += 1;
        else other += 1;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(fn.body ?? fn);
  return denied > 0 && other === 0;
}

function deniesChecks(handler) {
  const fn = unwrap(handler);
  if (!fn || !ts.isFunctionLike(fn)) return false;
  const body = fn.body && unwrap(fn.body);
  if (body && body.kind === ts.SyntaxKind.FalseKeyword) return true;
  if (!body || !ts.isBlock(body)) return false;
  let returns = 0;
  let allows = 0;
  const visit = (node) => {
    if (ts.isFunctionLike(node) && node !== fn) return;
    if (ts.isReturnStatement(node)) {
      returns += 1;
      const value = unwrap(node.expression);
      if (!value || value.kind !== ts.SyntaxKind.FalseKeyword) allows += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(body);
  return returns > 0 && allows === 0;
}

/** Calls `<receiver>.<method>(handler)` anywhere under `scope`, and the handler each hands over. */
function handlersOn(scope, receiver, method) {
  const found = [];
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === method &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === receiver &&
      node.arguments.length > 0
    ) {
      found.push(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(scope);
  return found;
}

/**
 * Why a window's own `session` is not an isolated one, or null when it is: a
 * throwaway in-memory partition that every permission question is refused on,
 * reached through no preload bridge. Such a window shows what this machine is
 * serving and is signed in to nothing, which is the opposite of a second browser
 * holding the account; any other session of its own is that second browser.
 */
function notIsolated(session, preferences, scope) {
  if (!ts.isIdentifier(session)) return 'the session is not a named const';
  const created = constInitializer(session);
  if (
    !created ||
    !ts.isCallExpression(created) ||
    !ts.isPropertyAccessExpression(created.expression) ||
    created.expression.name.text !== 'fromPartition' ||
    !ts.isIdentifier(created.expression.expression) ||
    created.expression.expression.text !== 'session'
  ) {
    return 'the session is not session.fromPartition(...)';
  }
  const named = unwrap(created.arguments[0]);
  const partition = named && ts.isIdentifier(named) ? constInitializer(named) : named;
  if (!partition || !ts.isStringLiteralLike(partition)) {
    return 'its partition is not a string literal';
  }
  // Electron answers an empty partition with the default session, the one the app's own
  // windows and the user's sign-in share, so a name that is blank is no isolation at all.
  if (partition.text.trim() === '') {
    return 'its partition is empty, which Electron answers with the default session';
  }
  if (partition.text.startsWith('persist:')) return 'its partition persists to disk';
  const requests = handlersOn(scope, session.text, 'setPermissionRequestHandler');
  if (requests.length === 0 || !requests.every(deniesRequests)) {
    return 'it does not refuse every permission request';
  }
  const checks = handlersOn(scope, session.text, 'setPermissionCheckHandler');
  if (checks.length === 0 || !checks.every(deniesChecks)) {
    return 'it does not refuse every permission check';
  }
  for (const property of preferences.properties) {
    if (ts.isSpreadAssignment(property)) return 'its webPreferences spread in a bridge';
    if (propertyName(property.name) === 'preload') return 'it loads a preload bridge';
  }
  return null;
}

export function checkWindowConstruction(where, construction) {
  const failures = [];
  const at = `${where}:${construction.line}`;

  if (construction.options === null) {
    failures.push(`${at}: opens a window with options this check cannot read`);
    return failures;
  }

  const preferences = webPreferencesOf(construction.options);
  if (preferences.missing) {
    failures.push(`${at}: opens a window with no webPreferences of its own`);
    return failures;
  }
  if (preferences.unreadable) {
    failures.push(`${at}: opens a window with webPreferences this check cannot read`);
    return failures;
  }

  // Electron reads the partition from webPreferences. A spread beside these
  // keys (the preload bridge) is read as the bridge it names; the keys below
  // are judged by what the literal itself assigns them. A window that states
  // neither a partition nor a session is on Electron's default session, which
  // is a jar of its own as well.
  const partition = effectiveProperty(preferences.object, 'partition');
  const ownSession = effectiveProperty(preferences.object, 'session');
  if (ownSession !== undefined) {
    const reason = notIsolated(ownSession, preferences.object, construction.scope);
    if (partition !== undefined || reason !== null) {
      failures.push(
        `${at}: opens a window on a session of its own (${ownSession.getText()}), which is not ` +
          `${SHARED_PARTITION_SYMBOL} and is not isolated by design: ` +
          `${partition !== undefined ? 'it also names a partition' : reason}`,
      );
    }
  } else if (partition === undefined) {
    failures.push(
      `${at}: opens a window with no partition, which leaves it on Electron's default session ` +
        `instead of ${SHARED_PARTITION_SYMBOL}`,
    );
  } else {
    const shared = ts.isIdentifier(partition) && partition.text === SHARED_PARTITION_SYMBOL;
    if (!shared) {
      failures.push(
        `${at}: opens a window on ${partition.getText()} instead of ${SHARED_PARTITION_SYMBOL}, which gives it a session of its own`,
      );
    }
  }

  for (const [key, kind, spelled] of REQUIRED_WEB_PREFERENCES) {
    const value = effectiveProperty(preferences.object, key);
    if (value === undefined || value.kind !== kind) {
      failures.push(`${at}: does not set ${key}: ${spelled}`);
    }
  }

  return failures;
}

export function checkDesktopWindowSession(repoRoot = REPO_ROOT) {
  const failures = [];
  const files = sourceFiles(repoRoot, SHELL_DIR);
  if (files.length === 0) {
    return [`${SHELL_DIR}: no shell sources to check`];
  }

  let windows = 0;
  for (const file of files) {
    const source = readFileSync(path.join(repoRoot, file), 'utf8');
    for (const construction of browserWindowConstructions(source, file)) {
      windows += 1;
      failures.push(...checkWindowConstruction(file, construction));
    }
  }

  if (windows === 0) failures.push(`${SHELL_DIR}: no window is opened anywhere`);
  return failures;
}

function main() {
  const failures = checkDesktopWindowSession();
  if (failures.length > 0) {
    console.error('Desktop window session check failed:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log(
    'check-desktop-window-session: every shell window shares one session and one sandbox.',
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
