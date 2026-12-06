import ts from 'typescript';

import { stripComments } from './module-graph.mjs';

/**
 * Caller-supplied bytes enter the product through the request object and
 * nowhere else, so that is what the coverage guard enumerates. Bytes a route
 * fetches from upstream are the product's own traffic and are not in scope.
 */
const CALLER_BYTE_READ = /\b(?:request|req)\s*\.\s*(formData|arrayBuffer|blob|bytes)\s*\(\s*\)/g;

const INSPECTION_CALLS = ['refuseUnsafeUpload', 'scanUploadBytes', 'inspectUploadBytes'];

function parse(source) {
  return ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

/**
 * The names this source calls, read from its syntax tree: a comment, a string,
 * an import or a declaration of the same name is not a call and earns nothing.
 */
export function calledNames(source) {
  const names = new Set();
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isIdentifier(callee)) names.add(callee.text);
      else if (ts.isPropertyAccessExpression(callee)) names.add(callee.name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(source));
  return names;
}

function isExported(node) {
  return (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Export) !== 0;
}

/** Functions the module exports with a body, so a predicate named only in prose does not count. */
export function exportedFunctionNames(source) {
  const sourceFile = parse(source);
  const local = new Set();
  const exported = new Set();
  const listed = [];
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
      local.add(statement.name.text);
      if (isExported(statement)) exported.add(statement.name.text);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const initializer = declaration.initializer;
        if (
          ts.isIdentifier(declaration.name) &&
          initializer &&
          (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
        ) {
          local.add(declaration.name.text);
          if (isExported(statement)) exported.add(declaration.name.text);
        }
      }
    } else if (
      ts.isExportDeclaration(statement) &&
      !statement.moduleSpecifier &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        listed.push([(element.propertyName ?? element.name).text, element.name.text]);
      }
    }
  }
  for (const [localName, exposed] of listed) if (local.has(localName)) exported.add(exposed);
  return exported;
}

export function callerByteReads(source) {
  const found = new Set();
  for (const match of stripComments(source).matchAll(CALLER_BYTE_READ)) found.add(match[1]);
  return [...found].sort();
}

export function readsCallerBytes(source) {
  return callerByteReads(source).length > 0;
}

export function inspectsUploadedBytes(source) {
  const called = calledNames(source);
  return INSPECTION_CALLS.some((call) => called.has(call));
}

const BYTE_READ_METHODS = new Set(['formData', 'arrayBuffer', 'blob', 'bytes']);

function isCallerByteRead(node) {
  if (!ts.isCallExpression(node) || node.arguments.length > 0) return false;
  const callee = node.expression;
  return (
    ts.isPropertyAccessExpression(callee) &&
    BYTE_READ_METHODS.has(callee.name.text) &&
    ts.isIdentifier(callee.expression) &&
    (callee.expression.text === 'request' || callee.expression.text === 'req')
  );
}

function enclosingFunctions(node) {
  const chain = [];
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isFunctionLike(current)) chain.push(current);
  }
  return chain;
}

/**
 * Whether every read of caller bytes is inspected on its own path: the function
 * that reads the bytes, or one enclosing it, calls an inspection, directly or
 * through a same-file helper that does. An inspection in another handler of
 * the same file does not cover a read it never sees.
 */
export function everyByteReadInspected(source) {
  const sourceFile = parse(source);
  const helpers = new Map();
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
      helpers.set(statement.name.text, statement);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const initializer = declaration.initializer;
        if (
          ts.isIdentifier(declaration.name) &&
          initializer &&
          (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
        ) {
          helpers.set(declaration.name.text, initializer);
        }
      }
    }
  }
  const callsInside = (node) => {
    const names = new Set();
    const visit = (child) => {
      if (ts.isCallExpression(child)) {
        const callee = child.expression;
        if (ts.isIdentifier(callee)) names.add(callee.text);
        else if (ts.isPropertyAccessExpression(callee)) names.add(callee.name.text);
      }
      ts.forEachChild(child, visit);
    };
    visit(node);
    return names;
  };
  const inspecting = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, fn] of helpers) {
      if (inspecting.has(name)) continue;
      const called = callsInside(fn);
      if (
        INSPECTION_CALLS.some((call) => called.has(call)) ||
        [...called].some((callee) => inspecting.has(callee))
      ) {
        inspecting.add(name);
        grew = true;
      }
    }
  }
  const reads = [];
  const collect = (node) => {
    if (isCallerByteRead(node)) reads.push(node);
    ts.forEachChild(node, collect);
  };
  collect(sourceFile);
  if (reads.length === 0) return false;
  return reads.every((read) =>
    enclosingFunctions(read).some((fn) => {
      const called = callsInside(fn);
      return (
        INSPECTION_CALLS.some((call) => called.has(call)) ||
        [...called].some((callee) => inspecting.has(callee))
      );
    }),
  );
}

/**
 * A route that stages bytes for a second request to finish is inspected where
 * the asset becomes usable, not where the first part lands. The completing
 * file is named so the guard can read it rather than take the claim on trust.
 */
export function deferralIsHonoured(completingSource) {
  return typeof completingSource === 'string' && inspectsUploadedBytes(completingSource);
}

export function routeFiles(dir, fs, path) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
      out.push(...routeFiles(full, fs, path));
    } else if (entry.name === 'route.ts' || entry.name === 'route.tsx') {
      out.push(full);
    }
  }
  return out.sort();
}
