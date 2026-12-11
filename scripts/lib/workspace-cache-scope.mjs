import fs from 'node:fs';
import path from 'node:path';

import {
  literalText,
  parseSource,
  propertyNameText,
  typescript,
  unwrapExpression,
  walkNodes,
} from './comment-scan.mjs';

const SKIP_DIRECTORIES = new Set(['node_modules', '__tests__', '__mocks__', '.next', 'dist']);

export function sourceFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRECTORIES.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, acc);
    else if (/\.tsx?$/.test(entry.name) && !/\.(?:test|spec)\./.test(entry.name)) acc.push(full);
  }
  return acc;
}

// Everything below reads declarations and calls from the syntax tree, so a
// registry entry, a storage call or a scope marker inside a comment or a string
// is not one.

/** The initializer of the first variable of this name, wherever it is declared. */
function variableValue(sourceFile, name) {
  const ts = typescript();
  let value;
  walkNodes(sourceFile, (node) => {
    if (value !== undefined) return;
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) {
      value = unwrapExpression(node.initializer) ?? null;
    }
  });
  return value;
}

function arrayElements(sourceFile, name) {
  const ts = typescript();
  const value = variableValue(sourceFile, name);
  if (value === undefined) return null;
  return value && ts.isArrayLiteralExpression(value) ? value.elements : [];
}

function dynamicImportSpecifier(node) {
  const ts = typescript();
  let specifier = null;
  walkNodes(node, (inner) => {
    if (
      specifier === null &&
      ts.isCallExpression(inner) &&
      inner.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      specifier = literalText(inner.arguments[0]);
    }
  });
  return specifier;
}

/** The store modules the sign-out sweep knows how to reset, by their label. */
export function registeredStoreModules(source, fileName = 'source.ts') {
  const ts = typescript();
  const elements = arrayElements(parseSource(source, fileName), 'USER_SCOPED_STORE_MODULES');
  if (elements === null) return null;
  const modules = [];
  for (const element of elements) {
    if (!ts.isObjectLiteralExpression(element)) continue;
    let label = null;
    let specifier = null;
    for (const property of element.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      const name = propertyNameText(property.name);
      if (name === 'label') label = literalText(property.initializer);
      if (name === 'load') specifier = dynamicImportSpecifier(property.initializer);
    }
    if (label !== null && specifier !== null) modules.push({ label, specifier });
  }
  return modules;
}

export function workspaceScopedLabels(source, fileName = 'source.ts') {
  const elements = arrayElements(parseSource(source, fileName), 'WORKSPACE_SCOPED_STORE_LABELS');
  if (elements === null) return null;
  return elements.map(literalText).filter((label) => label !== null);
}

export function storagePatterns(source, constant, fileName = 'source.ts') {
  const ts = typescript();
  const elements = arrayElements(parseSource(source, fileName), constant);
  if (elements === null) return null;
  const patterns = [];
  for (const element of elements) {
    if (!ts.isRegularExpressionLiteral(element)) continue;
    const literal = element.text;
    const close = literal.lastIndexOf('/');
    patterns.push(new RegExp(literal.slice(1, close), literal.slice(close + 1)));
  }
  return patterns;
}

/** Whether code in the registry names both an account and a workspace scope. */
export function scopeMarkers(source, fileName = 'source.ts') {
  const ts = typescript();
  const markers = { account: false, workspace: false };
  walkNodes(parseSource(source, fileName), (node) => {
    if (!ts.isIdentifier(node)) return;
    if (/account/.test(node.text)) markers.account = true;
    if (/workspace/.test(node.text)) markers.workspace = true;
  });
  return markers;
}

function persistCalls(sourceFile) {
  const ts = typescript();
  const calls = [];
  walkNodes(sourceFile, (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'persist'
    ) {
      calls.push(node);
    }
  });
  return calls;
}

function persistedNameIn(sourceFile) {
  const ts = typescript();
  for (const call of persistCalls(sourceFile)) {
    for (const argument of call.arguments) {
      const options = unwrapExpression(argument);
      if (!ts.isObjectLiteralExpression(options)) continue;
      for (const property of options.properties) {
        if (!ts.isPropertyAssignment(property) || propertyNameText(property.name) !== 'name')
          continue;
        const name = literalText(property.initializer);
        if (name !== null) return name;
      }
    }
  }
  return null;
}

/** A module that writes state which outlives the page it was created on. */
export function persistedStoreName(source, fileName = 'source.ts') {
  if (!/\bpersist\s*[<(]/.test(source)) return null;
  return persistedNameIn(parseSource(source, fileName));
}

const STORAGE_METHODS = new Set(['setItem', 'getItem', 'removeItem']);
const STORAGES = new Set(['localStorage', 'sessionStorage']);

function storageKeyText(argument, sourceFile) {
  const ts = typescript();
  const text = literalText(argument);
  if (text !== null) return text;
  // A key built from a template keeps its literal prefix, which the patterns match.
  if (argument && ts.isTemplateExpression(argument))
    return argument.getText(sourceFile).slice(1, -1);
  return null;
}

function storageCallKeys(sourceFile, keys) {
  const ts = typescript();
  walkNodes(sourceFile, (node) => {
    // A script shipped as a string (an inline bootstrap) runs in the browser,
    // so its storage calls are read as code too, comments inside it excluded.
    const inline = literalText(node);
    if (inline !== null && /(?:local|session)Storage\s*\.\s*(?:set|get|remove)Item/.test(inline)) {
      storageCallKeys(parseSource(inline, 'inline-script.js'), keys);
      return;
    }
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return;
    const access = node.expression;
    if (!STORAGE_METHODS.has(access.name.text)) return;
    const target = access.expression;
    const storage = ts.isIdentifier(target)
      ? target.text
      : ts.isPropertyAccessExpression(target)
        ? target.name.text
        : null;
    if (!STORAGES.has(storage)) return;
    const key = storageKeyText(node.arguments[0], sourceFile);
    if (key !== null) keys.push(key);
  });
  return keys;
}

export function literalStorageKeys(source, fileName = 'source.ts') {
  if (!/(?:local|session)Storage|\bpersist\s*[<(]/.test(source)) return [];
  const sourceFile = parseSource(source, fileName);
  const keys = storageCallKeys(sourceFile, []);
  const persisted = persistedNameIn(sourceFile);
  if (persisted) keys.push(persisted);
  return keys;
}
