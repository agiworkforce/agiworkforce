import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

const OUTBOUND_CALLEES = ['fetchImpl', 'pinnedPublicFetch', 'fetch'];

/** Receivers whose `fetch` member is the platform's own global fetch. */
const GLOBAL_OBJECTS = new Set(['globalThis', 'window', 'self', 'global']);

export function sourceFilesUnder(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      out.push(...sourceFilesUnder(full));
      continue;
    }
    if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.tsx')) continue;
    if (entry.name.includes('.test.') || entry.name.endsWith('.d.ts')) continue;
    out.push(full);
  }
  return out.sort();
}

function scriptKind(fileName) {
  if (fileName.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (/\.(?:jsx|js|mjs|cjs)$/.test(fileName)) return ts.ScriptKind.JSX;
  return ts.ScriptKind.TS;
}

/**
 * The module as the compiler parses it. Only executable syntax is a node, so
 * nothing a comment or a string says can earn a call, a binding or a policy.
 */
export function parseModule(source, fileName = 'module.tsx') {
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, scriptKind(fileName));
}

export function unwrapExpression(node) {
  let current = node;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isTypeAssertionExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isAwaitExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

/** The name a property is written under, or null when it is computed out of something else. */
export function staticPropertyName(name) {
  if (!name) return null;
  if (ts.isIdentifier(name) || ts.isPrivateIdentifier(name)) return name.text;
  if (ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) return name.text;
  if (ts.isComputedPropertyName(name)) {
    const inner = unwrapExpression(name.expression);
    if (ts.isStringLiteralLike(inner)) return inner.text;
  }
  return null;
}

function bindsName(name, binding) {
  if (ts.isIdentifier(binding)) return binding.text === name;
  return binding.elements.some(
    (element) => !ts.isOmittedExpression(element) && bindsName(name, element.name),
  );
}

/**
 * The initializer of the `const` an identifier names, searched from the use
 * outward through each enclosing scope. The nearest declaration of the name
 * wins: a parameter, a `let` or a destructured binding of the same name shadows
 * any outer `const`, and answers null because its value is not written here.
 */
export function constInitializer(identifier) {
  const name = identifier.text;
  for (let scope = identifier.parent; scope; scope = scope.parent) {
    if (
      (ts.isFunctionLike(scope) || ts.isCatchClause(scope)) &&
      (scope.parameters ?? [scope.variableDeclaration].filter(Boolean)).some((parameter) =>
        bindsName(name, parameter.name),
      )
    ) {
      return null;
    }
    const statements =
      ts.isSourceFile(scope) || ts.isBlock(scope) || ts.isModuleBlock(scope)
        ? scope.statements
        : null;
    if (!statements) continue;
    for (const statement of statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!bindsName(name, declaration.name)) continue;
        const isConst = Boolean(statement.declarationList.flags & ts.NodeFlags.Const);
        return isConst && ts.isIdentifier(declaration.name)
          ? (declaration.initializer ?? null)
          : null;
      }
    }
  }
  return null;
}

function isGlobalFetchMember(node) {
  const expression = unwrapExpression(node);
  return (
    expression !== undefined &&
    ts.isPropertyAccessExpression(expression) &&
    expression.name.text === 'fetch' &&
    ts.isIdentifier(expression.expression) &&
    GLOBAL_OBJECTS.has(expression.expression.text)
  );
}

/** `fetch`, `globalThis.fetch`, or either one bound to a receiver. */
function isGlobalFetchValue(node) {
  const expression = unwrapExpression(node);
  if (!expression) return false;
  if (ts.isIdentifier(expression) && expression.text === 'fetch') return true;
  if (isGlobalFetchMember(expression)) return true;
  return (
    ts.isCallExpression(expression) &&
    ts.isPropertyAccessExpression(expression.expression) &&
    expression.expression.name.text === 'bind' &&
    isGlobalFetchValue(expression.expression.expression)
  );
}

/**
 * Every local name the global fetch is bound to: `const send = fetch`,
 * `const send = globalThis.fetch.bind(globalThis)`, a parameter defaulting to
 * it, and `const { fetch: send } = window` all dial the network under another
 * name.
 */
export function globalFetchAliases(sourceFile) {
  const aliases = new Set();
  const visit = (node) => {
    if ((ts.isVariableDeclaration(node) || ts.isParameter(node)) && node.initializer) {
      if (ts.isIdentifier(node.name) && isGlobalFetchValue(node.initializer)) {
        aliases.add(node.name.text);
      } else if (ts.isObjectBindingPattern(node.name)) {
        const from = unwrapExpression(node.initializer);
        if (ts.isIdentifier(from) && GLOBAL_OBJECTS.has(from.text)) {
          for (const element of node.name.elements) {
            const property = element.propertyName ?? element.name;
            if (staticPropertyName(property) === 'fetch' && ts.isIdentifier(element.name)) {
              aliases.add(element.name.text);
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  aliases.delete('fetch');
  return aliases;
}

/** The redirect mode a request asks for, when the options say it in a literal. */
function redirectMode(options) {
  if (!options) return null;
  let found = null;
  const visit = (node) => {
    if (found !== null) return;
    if (ts.isPropertyAssignment(node) && staticPropertyName(node.name) === 'redirect') {
      const value = unwrapExpression(node.initializer);
      if (ts.isStringLiteralLike(value)) {
        found = value.text;
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(options);
  return found;
}

/**
 * Classifies one call: which outbound callee it reaches, and where its target
 * and options sit. `fetch.call(thisArg, url, init)` moves both by one.
 */
function classifyCall(node, aliases) {
  const callee = unwrapExpression(node.expression);
  let args = node.arguments;
  let name = null;
  let aliased = false;

  if (ts.isIdentifier(callee)) {
    if (OUTBOUND_CALLEES.includes(callee.text)) name = callee.text;
    else if (aliases.has(callee.text)) {
      name = 'fetch';
      aliased = true;
    }
  } else if (isGlobalFetchMember(callee)) {
    name = 'fetch';
    aliased = true;
  } else if (
    ts.isPropertyAccessExpression(callee) &&
    callee.name.text === 'call' &&
    (isGlobalFetchValue(callee.expression) ||
      (ts.isIdentifier(callee.expression) &&
        (OUTBOUND_CALLEES.includes(callee.expression.text) || aliases.has(callee.expression.text))))
  ) {
    const inner = unwrapExpression(callee.expression);
    name = ts.isIdentifier(inner) && OUTBOUND_CALLEES.includes(inner.text) ? inner.text : 'fetch';
    aliased = name === 'fetch' && !(ts.isIdentifier(inner) && inner.text === 'fetch');
    args = node.arguments.slice(1);
  }
  if (name === null) return null;
  return { name, aliased, args };
}

/**
 * Outbound fetch calls with the redirect mode each one asks for, `null` when it
 * names none and the client's own default decides. The target is the whole
 * first argument as written, a template or a constructor included, so the
 * caller decides what it is built from rather than this census dropping it.
 */
export function outboundFetchCalls(
  source,
  fileName = 'module.tsx',
  sourceFile = parseModule(source, fileName),
) {
  const aliases = globalFetchAliases(sourceFile);
  const calls = [];
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const call = classifyCall(node, aliases);
      if (call && call.args.length > 0) {
        const [target, options] = call.args;
        const index = node.getStart(sourceFile);
        calls.push({
          callee: call.name,
          aliased: call.aliased,
          index,
          line: sourceFile.getLineAndCharacterOfPosition(index).line + 1,
          target: target.getText(sourceFile),
          targetNode: target,
          redirect: redirectMode(options),
          node,
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return calls.sort((left, right) => left.index - right.index);
}

/**
 * The parts of a reference that can still name a machine. A template or a
 * concatenation is read up to the end of its authority: once the path begins,
 * a later hole writes a path, a query or a fragment and reaches nowhere the
 * earlier text did not already point. `new URL(path, base)` is addressed by its
 * base when the path is relative.
 */
export function hostBearingExpressions(node, depth = 0) {
  const expression = unwrapExpression(node);
  if (!expression || depth > 6) return [];

  if (ts.isStringLiteralLike(expression)) return [expression];
  if (ts.isTemplateExpression(expression) || isConcatenation(expression)) {
    return authorityParts(flattenReference(expression), depth);
  }
  if (
    (ts.isNewExpression(expression) || ts.isCallExpression(expression)) &&
    ts.isIdentifier(expression.expression) &&
    expression.expression.text === 'URL'
  ) {
    const [first, base] = expression.arguments ?? [];
    if (!first) return [];
    const literal = unwrapExpression(first);
    if (base && ts.isStringLiteralLike(literal) && !/^[a-z][a-z0-9+.-]*:/i.test(literal.text)) {
      return hostBearingExpressions(base, depth + 1);
    }
    return [
      ...hostBearingExpressions(first, depth + 1),
      ...(base ? hostBearingExpressions(base, depth + 1) : []),
    ];
  }
  if (ts.isCallExpression(expression) && ts.isIdentifier(expression.expression)) {
    if (expression.expression.text === 'String' && expression.arguments.length === 1) {
      return hostBearingExpressions(expression.arguments[0], depth + 1);
    }
  }
  if (
    ts.isCallExpression(expression) &&
    ts.isPropertyAccessExpression(expression.expression) &&
    expression.expression.name.text === 'toString'
  ) {
    return hostBearingExpressions(expression.expression.expression, depth + 1);
  }
  if (ts.isPropertyAccessExpression(expression) && expression.name.text === 'href') {
    return hostBearingExpressions(expression.expression, depth + 1);
  }
  if (
    ts.isBinaryExpression(expression) &&
    (expression.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
      expression.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  ) {
    return [
      ...hostBearingExpressions(expression.left, depth + 1),
      ...hostBearingExpressions(expression.right, depth + 1),
    ];
  }
  if (ts.isConditionalExpression(expression)) {
    return [
      ...hostBearingExpressions(expression.whenTrue, depth + 1),
      ...hostBearingExpressions(expression.whenFalse, depth + 1),
    ];
  }
  if (ts.isIdentifier(expression)) {
    const initializer = constInitializer(expression);
    if (initializer) return hostBearingExpressions(initializer, depth + 1);
  }
  return [expression];
}

function isConcatenation(node) {
  return ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken;
}

/** A template or a `+` chain as literal text and the expressions between it. */
function flattenReference(node) {
  const expression = unwrapExpression(node);
  if (ts.isTemplateExpression(expression)) {
    const parts = [{ text: expression.head.text }];
    for (const span of expression.templateSpans) {
      parts.push({ expression: span.expression }, { text: span.literal.text });
    }
    return parts;
  }
  if (isConcatenation(expression)) {
    return [...flattenReference(expression.left), ...flattenReference(expression.right)];
  }
  if (ts.isStringLiteralLike(expression)) return [{ text: expression.text }];
  return [{ expression }];
}

const PATH_START = /[/?#]/;

function authorityParts(parts, depth) {
  let reference = '';
  const holes = [];
  for (const part of parts) {
    if (part.expression) {
      holes.push({ at: reference.length, expression: part.expression });
      reference += '\u0000';
    } else {
      reference += part.text;
    }
  }
  const scheme = reference.indexOf('://');
  let start;
  if (scheme !== -1 && !PATH_START.test(reference.slice(0, scheme))) start = scheme + 3;
  else if (reference.startsWith('//')) start = 2;
  else if (reference.startsWith('/')) return [];
  else start = 0;
  const pathAt = reference.slice(start).search(PATH_START);
  const limit = pathAt === -1 ? reference.length : start + pathAt;
  const literalAuthority = reference.slice(0, limit).replace(/\u0000/g, '');
  const found = holes
    .filter((hole) => hole.at < limit)
    .flatMap((hole) => hostBearingExpressions(hole.expression, depth + 1));
  return literalAuthority.length > 0
    ? [ts.factory.createStringLiteral(literalAuthority), ...found]
    : found;
}

/** Text a host-bearing part stands for, literal text for a literal and source text otherwise. */
export function hostBearingText(node, sourceFile) {
  if (ts.isStringLiteralLike(node)) return node.text;
  return node.getText(sourceFile);
}

/** Names called anywhere inside `node`, by identifier or as the last member of a call. */
export function calledNames(node) {
  const names = new Set();
  const visit = (child) => {
    if (ts.isCallExpression(child) || ts.isNewExpression(child)) {
      const callee = unwrapExpression(child.expression);
      if (callee && ts.isIdentifier(callee)) names.add(callee.text);
      else if (callee && ts.isPropertyAccessExpression(callee)) names.add(callee.name.text);
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  return names;
}

/**
 * Every module-scope function with the span of its body, so a fetch call can be
 * attributed to the function that has to vet the host before making it.
 */
export function moduleScopeFunctions(
  source,
  fileName = 'module.tsx',
  sourceFile = parseModule(source, fileName),
) {
  const functions = [];
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
      functions.push({
        name: statement.name.text,
        start: statement.getStart(sourceFile),
        end: statement.end,
        node: statement,
      });
      continue;
    }
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const initializer = unwrapExpression(declaration.initializer);
      if (!ts.isIdentifier(declaration.name) || !initializer) continue;
      if (!ts.isArrowFunction(initializer) && !ts.isFunctionExpression(initializer)) continue;
      functions.push({
        name: declaration.name.text,
        start: statement.getStart(sourceFile),
        end: statement.end,
        node: initializer,
      });
    }
  }
  return functions;
}

/** True when the module opens with a `'use client'` directive, which only its prologue can be. */
export function isClientModule(
  source,
  fileName = 'module.tsx',
  sourceFile = parseModule(source, fileName),
) {
  for (const statement of sourceFile.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break;
    if (statement.expression.text === 'use client') return true;
  }
  return false;
}
