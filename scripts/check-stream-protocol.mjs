#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const CONTRACT = 'packages/contracts/types/src/provider-adapter.ts';
const ENVELOPE = 'packages/ai/provider-protocol/src/agent-event-envelope.ts';
const PROVIDERS_DIR = 'packages/ai/providers';
const CONFORMANCE_TEST = 'stream-terminal-discipline.test.ts';
const EMITTER_ROOT = 'apps/web';
const EMITTER_FACTORY_NAME = 'createAgentEventStreamEmitter';
const EMITTER_FACTORY = `${EMITTER_FACTORY_NAME}(`;
const SKIPPED_DIRS = new Set(['node_modules', '.next', '.turbo', 'e2e']);

// A provider package reaches the canonical vocabulary through one of these.
// Anything else is a second vocabulary nobody downstream knows how to read.
const CANONICAL_ENTRY_POINTS = Object.freeze([
  'translateOpenAIStream',
  'translateOpenAIResponsesStream',
  'translateAnthropicStream',
  'translateGeminiStream',
  'translateOllamaStream',
  'createOpenAICompatAdapter',
]);

function read(root, relative) {
  return readFileSync(path.join(root, relative), 'utf8');
}

function directories(root, relative) {
  const absolute = path.join(root, relative);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** The StreamChunk union members and the `type` literal each one declares. */
export function canonicalChunkTypes(source) {
  const union = /export type StreamChunk\s*=\s*\(([^)]*)\)/.exec(source);
  if (!union) throw new Error(`${CONTRACT} declares no StreamChunk union`);
  const members = [...union[1].matchAll(/\|\s*([A-Za-z0-9_]+)/g)].map((match) => match[1]);
  if (members.length === 0) throw new Error(`${CONTRACT} declares an empty StreamChunk union`);

  const byInterface = new Map();
  for (const match of source.matchAll(/export interface ([A-Za-z0-9_]+)\s*\{([\s\S]*?)\n\}/g)) {
    const literal = /\btype:\s*'([^']+)'/.exec(match[2]);
    if (literal) byInterface.set(match[1], literal[1]);
  }

  const missing = members.filter((member) => !byInterface.has(member));
  if (missing.length > 0) {
    throw new Error(`StreamChunk members declare no type literal: ${missing.join(', ')}`);
  }
  return members.map((member) => ({ member, literal: byInterface.get(member) }));
}

function terminalLiteral(types) {
  const stop = types.find((entry) => entry.member === 'StreamChunkStop');
  if (!stop) throw new Error(`${CONTRACT} declares no StreamChunkStop member`);
  return stop.literal;
}

// Every proof below is read from the parsed program: a comment, an unused
// string or a file that merely exists is not a yield, a case, a call or a test.
function parse(relative, source) {
  return ts.createSourceFile(
    relative,
    source,
    ts.ScriptTarget.Latest,
    true,
    relative.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

function visitTree(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => visitTree(child, visit));
}

function unwrap(node) {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function bindingNames(name, out = []) {
  if (ts.isIdentifier(name)) out.push(name.text);
  else
    for (const element of name.elements ?? [])
      if (!ts.isOmittedExpression(element)) bindingNames(element.name, out);
  return out;
}

/** The declaration an identifier refers to where it is used, innermost scope first. */
function declarationOf(identifier) {
  const name = identifier.text;
  for (let scope = identifier.parent; scope !== undefined; scope = scope.parent) {
    const statements =
      ts.isSourceFile(scope) ||
      ts.isBlock(scope) ||
      ts.isModuleBlock(scope) ||
      ts.isCaseClause(scope) ||
      ts.isDefaultClause(scope)
        ? scope.statements
        : [];
    for (const statement of statements) {
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (bindingNames(declaration.name).includes(name)) return declaration;
        }
      } else if (
        (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) &&
        statement.name?.text === name
      ) {
        return statement;
      }
    }
    if (ts.isFunctionLike(scope)) {
      for (const parameter of scope.parameters ?? []) {
        if (bindingNames(parameter.name).includes(name)) return parameter;
      }
    }
  }
  return null;
}

function constInitializer(identifier) {
  const declaration = declarationOf(identifier);
  if (
    declaration === null ||
    !ts.isVariableDeclaration(declaration) ||
    !ts.isIdentifier(declaration.name) ||
    declaration.initializer === undefined
  ) {
    return null;
  }
  return unwrap(declaration.initializer);
}

function chunkTypeOf(expression) {
  let value = unwrap(expression);
  if (ts.isIdentifier(value)) value = constInitializer(value) ?? value;
  if (!ts.isObjectLiteralExpression(value)) return null;
  for (const property of value.properties) {
    if (
      ts.isPropertyAssignment(property) &&
      (ts.isIdentifier(property.name) || ts.isStringLiteralLike(property.name)) &&
      property.name.text === 'type'
    ) {
      const literal = unwrap(property.initializer);
      return ts.isStringLiteralLike(literal) ? literal.text : null;
    }
  }
  return null;
}

// Only chunks a translator actually yields: an object literal handed to
// `yield`, or a local constant holding one. A vendor payload nested inside one
// carries its own `type` and is not a canonical chunk.
function yieldedLiterals(relative, source) {
  const literals = new Set();
  visitTree(parse(relative, source), (node) => {
    if (!ts.isYieldExpression(node) || node.expression === undefined || node.asteriskToken) return;
    const literal = chunkTypeOf(node.expression);
    if (literal !== null) literals.add(literal);
  });
  return literals;
}

/** The labels a function's switch statements handle, read as code. */
function handledCases(relative, source, functionName) {
  let handled = null;
  visitTree(parse(relative, source), (node) => {
    if (
      handled !== null ||
      !ts.isFunctionDeclaration(node) ||
      node.name?.text !== functionName ||
      node.body === undefined
    ) {
      return;
    }
    handled = new Set();
    visitTree(node.body, (inner) => {
      if (ts.isCaseClause(inner) && ts.isStringLiteralLike(inner.expression)) {
        handled.add(inner.expression.text);
      }
    });
  });
  return handled;
}

function calleeName(call) {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  return null;
}

/**
 * Whether a provider index calls one of the canonical translators: imported
 * under its own name or an alias, or declared there, and invoked.
 */
function callsCanonicalEntryPoint(relative, source) {
  const tree = parse(relative, source);
  const local = new Set();
  for (const statement of tree.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      statement.importClause?.namedBindings !== undefined &&
      !statement.importClause.isTypeOnly &&
      ts.isNamedImports(statement.importClause.namedBindings)
    ) {
      for (const element of statement.importClause.namedBindings.elements) {
        const imported = (element.propertyName ?? element.name).text;
        if (!element.isTypeOnly && CANONICAL_ENTRY_POINTS.includes(imported)) {
          local.add(element.name.text);
        }
      }
    } else if (
      ts.isFunctionDeclaration(statement) &&
      statement.name !== undefined &&
      CANONICAL_ENTRY_POINTS.includes(statement.name.text)
    ) {
      local.add(statement.name.text);
    }
  }
  let called = false;
  visitTree(tree, (node) => {
    if (ts.isCallExpression(node) && local.has(calleeName(node) ?? '')) called = true;
  });
  return called;
}

function exportedFunctions(relative, source) {
  const names = new Set();
  for (const statement of parse(relative, source).statements) {
    const exported = statement.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
    if (!exported) continue;
    if (ts.isFunctionDeclaration(statement) && statement.name !== undefined) {
      names.add(statement.name.text);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) names.add(declaration.name.text);
      }
    }
  }
  return names;
}

function isTestCall(node) {
  if (!ts.isCallExpression(node)) return false;
  const name = calleeName(node);
  return (name === 'it' || name === 'test') && node.arguments.length >= 2;
}

/** The whole assertion an `expect(...)` or `assert...(...)` call starts. */
function assertionRoot(node) {
  if (!ts.isCallExpression(node)) return null;
  const callee = node.expression;
  const isExpect = ts.isIdentifier(callee) && callee.text === 'expect';
  const isAssert =
    (ts.isIdentifier(callee) && callee.text === 'assert') ||
    (ts.isPropertyAccessExpression(callee) &&
      ts.isIdentifier(callee.expression) &&
      callee.expression.text === 'assert');
  if (!isExpect && !isAssert) return null;
  let top = node;
  while (
    (ts.isPropertyAccessExpression(top.parent) && top.parent.expression === top) ||
    (ts.isCallExpression(top.parent) && top.parent.expression === top)
  ) {
    top = top.parent;
  }
  return top;
}

function mentionsLiteral(node, literal) {
  let found = false;
  visitTree(node, (inner) => {
    if (ts.isStringLiteralLike(inner) && inner.text === literal) found = true;
  });
  return found;
}

/**
 * A conformance file proves terminal discipline only when a test it declares
 * runs the package's own translator (directly or through a helper in the file)
 * and asserts on the terminal chunk. A file that exists, or that imports the
 * translator and never asserts on it, proves nothing.
 */
export function conformanceFindings({
  relative,
  source,
  translatorPath,
  translatorSource,
  terminal,
}) {
  const tree = parse(relative, source);
  const translators = exportedFunctions(translatorPath, translatorSource);
  const imported = new Set();
  for (const statement of tree.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteralLike(statement.moduleSpecifier) ||
      !/^\.\.\/stream(?:\.[cm]?[jt]s)?$/.test(statement.moduleSpecifier.text) ||
      statement.importClause?.isTypeOnly ||
      statement.importClause?.namedBindings === undefined ||
      !ts.isNamedImports(statement.importClause.namedBindings)
    ) {
      continue;
    }
    for (const element of statement.importClause.namedBindings.elements) {
      if (!element.isTypeOnly && translators.has((element.propertyName ?? element.name).text)) {
        imported.add(element.name.text);
      }
    }
  }
  if (imported.size === 0) {
    return [`${relative}: never imports the translator from ../stream, so it tests something else`];
  }

  // Helpers declared in the file that run the translator, followed to a fixed point.
  const helpers = new Map();
  visitTree(tree, (node) => {
    if (ts.isFunctionDeclaration(node) && node.name !== undefined && node.body !== undefined) {
      helpers.set(node.name.text, node.body);
    } else if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer !== undefined &&
      (ts.isArrowFunction(unwrap(node.initializer)) ||
        ts.isFunctionExpression(unwrap(node.initializer)))
    ) {
      helpers.set(node.name.text, unwrap(node.initializer).body);
    }
  });
  const runners = new Set(imported);
  const callsRunner = (body) => {
    let found = false;
    visitTree(body, (node) => {
      if (ts.isCallExpression(node) && runners.has(calleeName(node) ?? '')) found = true;
    });
    return found;
  };
  for (let changed = true; changed;) {
    changed = false;
    for (const [name, body] of helpers) {
      if (!runners.has(name) && callsRunner(body)) {
        runners.add(name);
        changed = true;
      }
    }
  }

  let proven = false;
  visitTree(tree, (node) => {
    if (proven || !isTestCall(node)) return;
    const body = node.arguments[node.arguments.length - 1];
    if (!ts.isArrowFunction(body) && !ts.isFunctionExpression(body)) return;
    if (!callsRunner(body.body)) return;
    visitTree(body.body, (inner) => {
      const assertion = assertionRoot(inner);
      if (assertion !== null && mentionsLiteral(assertion, terminal)) proven = true;
    });
  });
  return proven
    ? []
    : [
        `${relative}: no test runs the translator and asserts on its terminal '${terminal}' chunk, so its terminal ordering is unproven`,
      ];
}

function* sourceFiles(root, relative) {
  const absolute = path.join(root, relative);
  if (!existsSync(absolute) || !statSync(absolute).isDirectory()) return;
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || SKIPPED_DIRS.has(entry.name)) continue;
    const child = `${relative}/${entry.name}`;
    if (entry.isDirectory()) yield* sourceFiles(root, child);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) yield child;
  }
}

function isConversationValue(node) {
  const value = unwrap(node);
  return (
    (ts.isPropertyAccessExpression(value) && value.name.text === 'conversationId') ||
    (ts.isIdentifier(value) && value.text === 'conversationId')
  );
}

/**
 * The values an expression can take: each side of `??` and `||`, each branch
 * of a conditional, and through a local constant the value it was bound to.
 */
function alternatives(node, seen = new Set()) {
  const value = unwrap(node);
  if (ts.isConditionalExpression(value)) {
    return [...alternatives(value.whenTrue, seen), ...alternatives(value.whenFalse, seen)];
  }
  if (
    ts.isBinaryExpression(value) &&
    (value.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
      value.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  ) {
    return [...alternatives(value.left, seen), ...alternatives(value.right, seen)];
  }
  if (ts.isIdentifier(value) && value.text !== 'conversationId' && !seen.has(value.text)) {
    const bound = constInitializer(value);
    if (bound !== null) return alternatives(bound, new Set([...seen, value.text]));
  }
  return [value];
}

// A turn's events are keyed on the conversation they belong to. A call site
// that invents another session id splits one turn's ledger in two.
function emitterSessionFindings(root) {
  const findings = [];
  let callSites = 0;
  for (const relative of sourceFiles(root, EMITTER_ROOT)) {
    const source = read(root, relative);
    if (!source.includes(EMITTER_FACTORY)) continue;
    visitTree(parse(relative, source), (node) => {
      if (!ts.isCallExpression(node)) return;
      const callee = node.expression;
      const name = ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : null;
      if (name !== EMITTER_FACTORY_NAME) return;
      const argument = node.arguments[0] === undefined ? null : unwrap(node.arguments[0]);
      if (argument === null || !ts.isObjectLiteralExpression(argument)) return;
      callSites += 1;
      const property = argument.properties.find(
        (entry) =>
          (ts.isPropertyAssignment(entry) || ts.isShorthandPropertyAssignment(entry)) &&
          ts.isIdentifier(entry.name) &&
          entry.name.text === 'sessionId',
      );
      if (property === undefined) {
        findings.push(`${relative}: an agent event emitter is built with no sessionId`);
        return;
      }
      const expression = ts.isShorthandPropertyAssignment(property)
        ? (constInitializer(property.name) ?? property.name)
        : property.initializer;
      if (!alternatives(expression).some(isConversationValue)) {
        findings.push(
          `${relative}: the agent event emitter's sessionId (${expression.getText().trim()}) is not derived from the conversation id`,
        );
      }
    });
  }
  if (callSites === 0) findings.push(`${EMITTER_ROOT}: found no agent event emitter call site`);
  return { findings, callSites };
}

export function runStreamProtocolGuard(root = process.cwd()) {
  const findings = [];
  const types = canonicalChunkTypes(read(root, CONTRACT));
  const literals = new Set(types.map((entry) => entry.literal));
  const terminal = terminalLiteral(types);

  const envelope = read(root, ENVELOPE);
  const handled = handledCases(ENVELOPE, envelope, 'streamChunkToAgentEvent');
  if (handled === null) {
    findings.push(`${ENVELOPE}: streamChunkToAgentEvent is missing`);
  } else {
    for (const { member, literal } of types) {
      if (!handled.has(literal)) {
        findings.push(
          `${ENVELOPE}: streamChunkToAgentEvent never handles '${literal}' (${member}), so it reaches no client`,
        );
      }
    }
  }

  let translators = 0;
  for (const name of directories(root, PROVIDERS_DIR)) {
    const packageDir = `${PROVIDERS_DIR}/${name}`;
    const translator = `${packageDir}/src/stream.ts`;
    const index = `${packageDir}/src/index.ts`;

    if (existsSync(path.join(root, translator))) {
      translators += 1;
      const source = read(root, translator);
      const yielded = yieldedLiterals(translator, source);
      for (const literal of yielded) {
        if (!literals.has(literal)) {
          findings.push(
            `${translator}: emits '${literal}', which the StreamChunk union does not declare`,
          );
        }
      }
      if (!yielded.has(terminal)) {
        findings.push(`${translator}: never emits the terminal '${terminal}' chunk`);
      }
      const conformance = `${packageDir}/src/__tests__/${CONFORMANCE_TEST}`;
      if (!existsSync(path.join(root, conformance))) {
        findings.push(
          `${translator}: has no ${CONFORMANCE_TEST}, so its terminal ordering is unproven`,
        );
      } else {
        findings.push(
          ...conformanceFindings({
            relative: conformance,
            source: read(root, conformance),
            translatorPath: translator,
            translatorSource: source,
            terminal,
          }),
        );
      }
    }

    if (!existsSync(path.join(root, index))) continue;
    const indexSource = read(root, index);
    if (!callsCanonicalEntryPoint(index, indexSource)) {
      findings.push(
        `${index}: reaches no canonical stream translator (${CANONICAL_ENTRY_POINTS.join(', ')})`,
      );
    }
  }

  if (translators === 0) findings.push(`${PROVIDERS_DIR}: found no stream translator to check`);

  const emitters = emitterSessionFindings(root);
  findings.push(...emitters.findings);

  const summary =
    findings.length === 0
      ? `stream protocol: ${types.length} canonical chunk types, ${translators} translators, ${emitters.callSites} emitter call sites, all mapped and covered`
      : findings.join('\n');
  return { findings, summary };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const result = runStreamProtocolGuard();
    const stream = result.findings.length === 0 ? process.stdout : process.stderr;
    stream.write(`${result.summary}\n`);
    if (result.findings.length > 0) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`Stream protocol guard could not run: ${error.message}\n`);
    process.exitCode = 2;
  }
}
