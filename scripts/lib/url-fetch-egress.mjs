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

/** `globalThis.fetch` or `globalThis['fetch']`, on any of the platform's global objects. */
function isGlobalFetchMember(node) {
  const expression = unwrapExpression(node);
  if (!expression) return false;
  const receiver = unwrapExpression(
    ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression)
      ? expression.expression
      : undefined,
  );
  if (!receiver || !ts.isIdentifier(receiver) || !GLOBAL_OBJECTS.has(receiver.text)) return false;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text === 'fetch';
  const key = unwrapExpression(expression.argumentExpression);
  return Boolean(key) && ts.isStringLiteralLike(key) && key.text === 'fetch';
}

const MAX_ALIAS_DEPTH = 6;

/** The statements a scope holds directly: a block, a module, a module body or a `case` clause. */
function scopeStatements(scope) {
  if (
    ts.isSourceFile(scope) ||
    ts.isBlock(scope) ||
    ts.isModuleBlock(scope) ||
    ts.isCaseClause(scope) ||
    ts.isDefaultClause(scope)
  ) {
    return scope.statements;
  }
  return null;
}

/** `for (const send = fetch;;)`, `for (const send of [fetch])`: a loop header scopes its own declarations. */
function loopHeaderDeclarations(scope) {
  if (
    (ts.isForStatement(scope) || ts.isForInStatement(scope) || ts.isForOfStatement(scope)) &&
    scope.initializer &&
    ts.isVariableDeclarationList(scope.initializer)
  ) {
    return scope.initializer.declarations;
  }
  return [];
}

/**
 * Every `var` declared anywhere inside a function or module body, outside any
 * nested function: a `var` is visible in its whole function, not only in the
 * block that writes it.
 */
function hoistedVarDeclarations(scope) {
  const found = [];
  const visit = (node) => {
    if (node !== scope && (ts.isFunctionLike(node) || ts.isClassLike(node))) return;
    if (
      ts.isVariableDeclarationList(node) &&
      !(node.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const))
    ) {
      found.push(...node.declarations);
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(scope, visit);
  return found;
}

/**
 * Whether the name an identifier refers to holds the global fetch. The nearest
 * declaration of the name answers, so a parameter that an alias elsewhere in the
 * module shares its spelling with is judged as the parameter: `fetchImpl = fetch`
 * binds the global, a bare `fetchImpl` is whatever the caller injects. A name is
 * looked up in each block, `case` clause and loop header around the use, then
 * among the `var`s its function hoists.
 */
function bindsGlobalFetch(identifier, depth) {
  if (depth > MAX_ALIAS_DEPTH) return false;
  const name = identifier.text;
  for (let scope = identifier.parent; scope; scope = scope.parent) {
    for (const declaration of loopHeaderDeclarations(scope)) {
      const found = bindingFor(declaration.name, name);
      if (found) return bindingHoldsGlobalFetch(found, declaration.initializer, depth);
    }
    if (ts.isFunctionLike(scope)) {
      // A `var` that restates a parameter assigns to it when it runs.
      for (const declaration of hoistedVarDeclarations(scope)) {
        const found = declaration.initializer && bindingFor(declaration.name, name);
        if (found && bindingHoldsGlobalFetch(found, declaration.initializer, depth)) return true;
      }
    }
    if (ts.isFunctionLike(scope) || ts.isCatchClause(scope)) {
      const parameters = scope.parameters ?? [scope.variableDeclaration].filter(Boolean);
      for (const parameter of parameters) {
        const found = bindingFor(parameter.name, name);
        if (found) return bindingHoldsGlobalFetch(found, parameter.initializer, depth);
      }
    }
    const statements = scopeStatements(scope);
    if (statements) {
      for (const statement of statements) {
        if (ts.isVariableStatement(statement)) {
          for (const declaration of statement.declarationList.declarations) {
            const found = bindingFor(declaration.name, name);
            if (found) return bindingHoldsGlobalFetch(found, declaration.initializer, depth);
          }
        } else if (
          (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) &&
          statement.name?.text === name
        ) {
          return false;
        }
      }
    }
    if (ts.isFunctionLike(scope) || ts.isSourceFile(scope)) {
      for (const declaration of hoistedVarDeclarations(scope)) {
        const found = bindingFor(declaration.name, name);
        if (found) return bindingHoldsGlobalFetch(found, declaration.initializer, depth);
      }
    }
  }
  return false;
}

/** The identifier or binding element a declaration's name introduces under `name`, if it does. */
function bindingFor(name, wanted) {
  if (ts.isIdentifier(name)) return name.text === wanted ? name : null;
  for (const element of name.elements) {
    if (ts.isOmittedExpression(element)) continue;
    const inner = bindingFor(element.name, wanted);
    if (inner) return ts.isIdentifier(element.name) ? element : inner;
  }
  return null;
}

/**
 * `const send = <fetch>` and `(send = <fetch>)` hold it by their initializer;
 * `const { fetch: send } = window` and `({ send = fetch })` hold it through the
 * member they read.
 */
function bindingHoldsGlobalFetch(binding, initializer, depth) {
  if (ts.isIdentifier(binding)) {
    return Boolean(initializer) && isGlobalFetchValue(initializer, depth + 1);
  }
  if (binding.initializer && isGlobalFetchValue(binding.initializer, depth + 1)) return true;
  const pattern = binding.parent;
  const member = binding.propertyName ?? binding.name;
  if (
    !ts.isObjectBindingPattern(pattern) ||
    !(ts.isVariableDeclaration(pattern.parent) || ts.isParameter(pattern.parent)) ||
    staticPropertyName(member) !== 'fetch'
  ) {
    return false;
  }
  const source = unwrapExpression(initializer);
  return Boolean(source) && ts.isIdentifier(source) && GLOBAL_OBJECTS.has(source.text);
}

/**
 * `fetch`, `globalThis.fetch`, a name bound to either, or a receiver-bound copy
 * (`.bind`). A choice between one and an injected value (`injected ?? fetch`)
 * is not followed: two server modules write it today, `kms-providers.ts` and
 * `chat-request-settlement.ts`, and reading it would fail the egress inventory
 * on callers this guard does not own.
 */
function isGlobalFetchValue(node, depth = 0) {
  const expression = unwrapExpression(node);
  if (!expression || depth > MAX_ALIAS_DEPTH) return false;
  if (ts.isIdentifier(expression)) {
    return expression.text === 'fetch' || bindsGlobalFetch(expression, depth);
  }
  if (isGlobalFetchMember(expression)) return true;
  return (
    ts.isCallExpression(expression) &&
    ts.isPropertyAccessExpression(expression.expression) &&
    expression.expression.name.text === 'bind' &&
    isGlobalFetchValue(expression.expression.expression, depth + 1)
  );
}

/**
 * The outbound callee a value stands for, or null. The global fetch under any
 * name it is bound to is `fetch`; a name this module only receives, such as an
 * injected `fetchImpl`, keeps its own.
 */
function outboundValue(node) {
  const expression = unwrapExpression(node);
  if (!expression) return null;
  if (isGlobalFetchValue(expression)) {
    return {
      name: 'fetch',
      aliased: !(ts.isIdentifier(expression) && expression.text === 'fetch'),
    };
  }
  if (ts.isIdentifier(expression) && OUTBOUND_CALLEES.includes(expression.text)) {
    return { name: expression.text, aliased: false };
  }
  if (
    ts.isCallExpression(expression) &&
    ts.isPropertyAccessExpression(expression.expression) &&
    expression.expression.name.text === 'bind'
  ) {
    const inner = outboundValue(expression.expression.expression);
    return inner && { name: inner.name, aliased: true };
  }
  return null;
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
 * and options sit. `fetch.call(thisArg, url, init)` moves both by one, and
 * `fetch.apply(thisArg, [url, init])` takes them out of its array.
 */
function classifyCall(node) {
  const callee = unwrapExpression(node.expression);
  if (!callee) return null;
  const direct = outboundValue(callee);
  if (direct) return { ...direct, args: node.arguments };
  if (!ts.isPropertyAccessExpression(callee)) return null;
  const method = callee.name.text;
  if (method !== 'call' && method !== 'apply') return null;
  const receiver = outboundValue(callee.expression);
  if (!receiver) return null;
  if (method === 'call') return { ...receiver, args: node.arguments.slice(1) };
  const list = unwrapExpression(node.arguments[1]);
  if (list && ts.isArrayLiteralExpression(list)) return { ...receiver, args: list.elements };
  return { ...receiver, args: node.arguments.slice(1, 2) };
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
  const calls = [];
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const call = classifyCall(node);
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
export function hostBearingExpressions(node, options = {}) {
  return collectHostBearing(node, 0, options.retainAccessors === true);
}

/** The properties of a URL that read back the machine it names, as `.href` reads back the whole. */
const URL_AUTHORITY_ACCESSORS = new Set(['href', 'origin', 'host', 'hostname']);

function collectHostBearing(node, depth, retain) {
  const expression = unwrapExpression(node);
  if (!expression || depth > 6) return [];

  if (ts.isStringLiteralLike(expression)) return [expression];
  if (ts.isTemplateExpression(expression) || isConcatenation(expression)) {
    return authorityParts(flattenReference(expression), depth, retain);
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
      return collectHostBearing(base, depth + 1, retain);
    }
    return [
      ...collectHostBearing(first, depth + 1, retain),
      ...(base ? collectHostBearing(base, depth + 1, retain) : []),
    ];
  }
  if (ts.isCallExpression(expression) && ts.isIdentifier(expression.expression)) {
    if (expression.expression.text === 'String' && expression.arguments.length === 1) {
      return collectHostBearing(expression.arguments[0], depth + 1, retain);
    }
  }
  if (
    ts.isCallExpression(expression) &&
    ts.isPropertyAccessExpression(expression.expression) &&
    expression.expression.name.text === 'toString'
  ) {
    return collectHostBearing(expression.expression.expression, depth + 1, retain);
  }
  if (
    ts.isPropertyAccessExpression(expression) &&
    URL_AUTHORITY_ACCESSORS.has(expression.name.text) &&
    (expression.name.text === 'href' || !retain)
  ) {
    return collectHostBearing(expression.expression, depth + 1, retain);
  }
  if (
    ts.isBinaryExpression(expression) &&
    (expression.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
      expression.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  ) {
    return [
      ...collectHostBearing(expression.left, depth + 1, retain),
      ...collectHostBearing(expression.right, depth + 1, retain),
    ];
  }
  if (ts.isConditionalExpression(expression)) {
    return [
      ...collectHostBearing(expression.whenTrue, depth + 1, retain),
      ...collectHostBearing(expression.whenFalse, depth + 1, retain),
    ];
  }
  if (ts.isIdentifier(expression)) {
    const initializer = constInitializer(expression);
    if (initializer) return collectHostBearing(initializer, depth + 1, retain);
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

function authorityParts(parts, depth, retain) {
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
  else if (reference.startsWith('/')) {
    // A hole straight after the lone slash can write the second one, and
    // `//host` is a protocol-relative reference; any other text there makes
    // the reference a path.
    if (reference[1] !== '\u0000') return [];
    start = 1;
  } else start = 0;
  const pathAt = reference.slice(start).search(PATH_START);
  const limit = pathAt === -1 ? reference.length : start + pathAt;
  const literalAuthority = reference.slice(0, limit).replace(/\u0000/g, '');
  const found = holes
    .filter((hole) => hole.at < limit)
    .flatMap((hole) => collectHostBearing(hole.expression, depth + 1, retain));
  return literalAuthority.length > 0 && literalAuthority !== '/'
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
