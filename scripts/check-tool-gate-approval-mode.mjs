#!/usr/bin/env node
/**
 * Every turn hands the gate an approval mode the account's policy decided.
 *
 * `approvalMode` selects between ranks 6 and 7 of the tool-call gate and rank
 * 9. Passing the literal 'auto' skips both policy ranks, so the account's Tool
 * Approvals setting is never consulted and any tool with no saved verdict is
 * allowed. 'manual' is always safe: it can only add an ask. A caller must
 * therefore derive the mode from `classifyToolLoopInputs`, which reads the
 * policy, or pin 'manual'.
 *
 * The call sites are walked rather than listed, so a new entry point is checked
 * by existing. Calls, option properties and bindings are read from the syntax
 * tree: a comment, a string or a variable's name never stands in for the
 * policy. A mode forwarded through a function parameter is judged at that
 * function's callers in the same module; a function no caller in its module
 * reaches is an exported step, whose own entry-point caller is checked here.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { walkSources } from './check-connector-tool-gate.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

const LOOP_MODULE = 'apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts';
// The loop itself, the turn that runs it, and the two calls that build the
// durable workflow payload a later step reads the mode back out of.
const LOOP_ENTRY_POINTS = [
  'runToolLoop',
  'runCloudAgentTurn',
  'startCloudAgentWorkflowExecution',
  'buildCloudAgentWorkflowInput',
];
const OPTION = 'approvalMode';
const POLICY_READER = 'classifyToolLoopInputs';
const SAFE_LITERAL = 'manual';
const SCAN_ROOTS = ['apps/web'];

/**
 * Parsers that rebuild a turn's input on the far side of a durable boundary.
 * The mode they return is the one the entry-point caller put in, and every
 * entry-point caller is judged here, so a value read off one is forwarded.
 */
export const FORWARDING_PARSERS = new Map([
  [
    'parseCloudAgentWorkflowInput',
    'deserializes the durable workflow payload; its approvalMode is a required enum with no default, and every call that builds the payload (startCloudAgentWorkflowExecution, buildCloudAgentWorkflowInput) is an entry point this guard checks',
  ],
]);

/**
 * Call sites that pass the literal 'auto' today. Each entry states why, and the
 * guard fails on any call site not named here, so the list can only shrink.
 */
export const AUTO_MODE_BASELINE = new Map();

function parse(source, fileName = 'source.ts') {
  const kind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
}

function calleeName(call) {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

function unwrap(node) {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isSatisfiesExpression?.(current) ||
    ts.isTypeAssertionExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function propertyName(name) {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isPrivateIdentifier(name)) {
    return name.text;
  }
  return null;
}

/** The last property named `name` in an object literal: a later one overrides an earlier one. */
function objectProperty(object, name) {
  let found = null;
  for (const property of object.properties) {
    if (ts.isShorthandPropertyAssignment(property) && property.name.text === name) {
      found = { value: property.name, shorthand: true };
    } else if (ts.isPropertyAssignment(property) && propertyName(property.name) === name) {
      found = { value: property.initializer, shorthand: false };
    }
  }
  return found;
}

function entryCalls(sourceFile) {
  const calls = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && LOOP_ENTRY_POINTS.includes(calleeName(node) ?? '')) {
      calls.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return calls;
}

function bindingNames(name, out = []) {
  if (ts.isIdentifier(name)) out.push({ name: name.text, node: name });
  else {
    for (const element of name.elements) {
      if (ts.isBindingElement(element)) bindingNames(element.name, out);
    }
  }
  return out;
}

function declaredIn(statements, name) {
  for (const statement of statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const bound = bindingNames(declaration.name).find((entry) => entry.name === name);
        if (bound) {
          const constant = (statement.declarationList.flags & ts.NodeFlags.Const) !== 0;
          return { kind: 'variable', declaration, binding: bound.node, constant };
        }
      }
    }
  }
  return null;
}

/** The declaration an identifier refers to, found by walking out through its scopes. */
function resolveIdentifier(identifier) {
  const name = identifier.text;
  for (let scope = identifier.parent; scope; scope = scope.parent) {
    if (ts.isFunctionLike(scope)) {
      for (const [index, parameter] of (scope.parameters ?? []).entries()) {
        const bound = bindingNames(parameter.name).find((entry) => entry.name === name);
        if (bound) return { kind: 'parameter', fn: scope, index, parameter, binding: bound.node };
      }
    }
    if (ts.isBlock(scope) || ts.isSourceFile(scope) || ts.isModuleBlock(scope)) {
      const found = declaredIn(scope.statements, name);
      if (found) return found;
    }
    if (ts.isCaseClause(scope) || ts.isDefaultClause(scope)) {
      const found = declaredIn(scope.statements, name);
      if (found) return found;
    }
  }
  return null;
}

function isPolicyRead(node) {
  const value = unwrap(node);
  return ts.isCallExpression(value) && calleeName(value) === POLICY_READER;
}

/** Callers in the same module of the function that declares a forwarded parameter. */
function callersOf(fn) {
  let name = null;
  if ((ts.isFunctionDeclaration(fn) || ts.isFunctionExpression(fn)) && fn.name) name = fn.name.text;
  else if (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) {
    if (ts.isVariableDeclaration(fn.parent) && ts.isIdentifier(fn.parent.name)) {
      name = fn.parent.name.text;
    }
  }
  if (name === null) return [];
  const sourceFile = fn.getSourceFile();
  const calls = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && calleeName(node) === name) calls.push(node);
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return calls;
}

/**
 * Whether an expression is the policy's mode or a 'manual' pin. `path` is the
 * property chain still to be read off the value, so `input.approvalMode` asks
 * the parameter `input` for its `approvalMode`.
 */
function judge(node, pathRest, seen) {
  const value = unwrap(node);
  if (pathRest.length === 0) {
    if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
      return value.text === SAFE_LITERAL ? { ok: true } : { ok: false, why: value.getText() };
    }
    if (ts.isConditionalExpression(value)) {
      const whenTrue = judge(value.whenTrue, pathRest, seen);
      return whenTrue.ok ? judge(value.whenFalse, pathRest, seen) : whenTrue;
    }
  }
  if (pathRest.length === 1 && pathRest[0] === OPTION && isPolicyRead(value)) return { ok: true };
  if (
    pathRest.length > 0 &&
    ts.isCallExpression(value) &&
    FORWARDING_PARSERS.has(calleeName(value) ?? '')
  ) {
    return { ok: true, forwarded: true };
  }
  if (ts.isPropertyAccessExpression(value)) {
    return judge(value.expression, [value.name.text, ...pathRest], seen);
  }
  if (ts.isObjectLiteralExpression(value) && pathRest.length > 0) {
    const property = objectProperty(value, pathRest[0]);
    if (property === null) return { ok: false, why: `an object with no ${pathRest[0]}` };
    return judge(property.value, pathRest.slice(1), seen);
  }
  if (ts.isIdentifier(value)) return judgeIdentifier(value, pathRest, seen);
  return { ok: false, why: node.getText() };
}

function judgeIdentifier(identifier, pathRest, seen) {
  if (seen.has(identifier)) return { ok: false, why: `${identifier.text} (circular)` };
  seen.add(identifier);
  const found = resolveIdentifier(identifier);
  if (found === null) return { ok: false, why: `${identifier.text}, bound nowhere in this module` };
  if (found.kind === 'variable') {
    if (!found.constant) return { ok: false, why: `${identifier.text}, a reassignable binding` };
    const { declaration, binding } = found;
    if (!declaration.initializer)
      return { ok: false, why: `${identifier.text}, never initialized` };
    // `const { approvalMode } = classifyToolLoopInputs(...)` reads that property.
    const destructured = binding !== declaration.name;
    const through = destructured ? [bindingPropertyName(binding), ...pathRest] : pathRest;
    const fallback = bindingDefault(binding, pathRest, seen);
    if (!fallback.ok) return fallback;
    return judge(declaration.initializer, through, seen);
  }
  // A parameter: the mode comes from whoever calls this function.
  const destructured = found.binding !== found.parameter.name;
  const through = destructured ? [bindingPropertyName(found.binding), ...pathRest] : pathRest;
  // A default runs whenever the caller leaves the argument out, so it is a value
  // the policy never decided and is judged like any other.
  const fallback = bindingDefault(found.binding, pathRest, seen);
  if (!fallback.ok) return fallback;
  if (found.parameter.initializer !== undefined) {
    const parameterDefault = judge(found.parameter.initializer, through, seen);
    if (!parameterDefault.ok) return parameterDefault;
  }
  const callers = callersOf(found.fn);
  if (callers.length === 0) return { ok: true, forwarded: true };
  for (const call of callers) {
    const argument = call.arguments[found.index];
    if (argument === undefined) return { ok: false, why: `a call to ${call.expression.getText()}` };
    const verdict = judge(argument, through, seen);
    if (!verdict.ok) return verdict;
  }
  return { ok: true };
}

/** The default of a destructured binding, as in `{ approvalMode = 'auto' }`. */
function bindingDefault(binding, pathRest, seen) {
  const element = binding.parent;
  if (ts.isBindingElement(element) && element.initializer !== undefined) {
    return judge(element.initializer, pathRest, seen);
  }
  return { ok: true };
}

function bindingPropertyName(binding) {
  const element = binding.parent;
  if (ts.isBindingElement(element)) {
    if (element.propertyName) return propertyName(element.propertyName) ?? binding.text;
    return binding.text;
  }
  return binding.text;
}

/** The options object of an entry call: the object literal argument that carries the mode. */
function optionsArgument(call) {
  const objects = call.arguments.map(unwrap).filter(ts.isObjectLiteralExpression);
  return objects.find((object) => objectProperty(object, OPTION) !== null) ?? objects[0] ?? null;
}

/** An options object handed on whole, as in `buildCloudAgentWorkflowInput(input)`. */
function forwardedOptions(call) {
  const [only] = call.arguments;
  return call.arguments.length === 1 && only && ts.isIdentifier(unwrap(only)) ? unwrap(only) : null;
}

/** The option's expression text, read from the syntax tree (comments excluded). */
export function approvalModeArgument(callText) {
  const sourceFile = parse(`f(${callText});`);
  const call = sourceFile.statements[0]?.expression;
  if (!call || !ts.isCallExpression(call)) return null;
  const options = optionsArgument(call);
  const property = options === null ? null : objectProperty(options, OPTION);
  return property === null ? null : property.value.getText(sourceFile);
}

export function callCount(source, fileName) {
  return entryCalls(parse(source, fileName)).length;
}

export function unsafeCalls(relativePath, source) {
  const sourceFile = parse(source, relativePath);
  const problems = [];
  for (const call of entryCalls(sourceFile)) {
    const entry = calleeName(call);
    const line = sourceFile.getLineAndCharacterOfPosition(call.getStart(sourceFile)).line + 1;
    const where = `${relativePath}:${line}`;
    const options = optionsArgument(call);
    const property = options === null ? null : objectProperty(options, OPTION);
    const whole = options === null ? forwardedOptions(call) : null;
    if (whole !== null) {
      const verdict = judge(whole, [OPTION], new Set());
      if (!verdict.ok) {
        problems.push({
          where,
          message: `${entry}() pins ${OPTION}: ${verdict.why}, which never consults the account policy`,
        });
      }
      continue;
    }
    if (property === null) {
      problems.push({
        where,
        message: `${entry}() passes no ${OPTION}, so the loop falls back to its own default`,
      });
      continue;
    }
    const verdict = judge(property.value, [], new Set());
    if (verdict.ok) continue;
    problems.push({
      where,
      message: `${entry}() pins ${OPTION}: ${verdict.why}, which never consults the account policy`,
    });
  }
  return problems;
}

export function approvalModeFailures(root, baseline = AUTO_MODE_BASELINE) {
  const failures = [];
  let calls = 0;
  const seen = new Set();
  for (const scanned of SCAN_ROOTS) {
    for (const file of walkSources(path.join(root, scanned))) {
      const relative = path.relative(root, file).split(path.sep).join('/');
      if (relative === LOOP_MODULE) continue;
      const source = fs.readFileSync(file, 'utf8');
      // Text prefilter only; the syntax tree decides what is a call.
      if (!LOOP_ENTRY_POINTS.some((entry) => source.includes(entry))) continue;
      calls += callCount(source, relative);
      const problems = unsafeCalls(relative, source);
      for (const problem of problems) {
        seen.add(relative);
        if (baseline.has(relative)) continue;
        failures.push(`${problem.where} ${problem.message}`);
      }
    }
  }
  for (const relative of baseline.keys()) {
    if (!seen.has(relative)) {
      failures.push(`${relative} no longer pins an unsafe ${OPTION}; remove it from the baseline`);
    }
  }
  return { failures, callCount: calls, baselined: seen.size };
}

function main() {
  const { failures, callCount: calls, baselined } = approvalModeFailures(scanRoot);
  if (calls === 0) {
    console.error(
      'check-tool-gate-approval-mode: no tool-loop entry point found; the walk is measuring nothing.',
    );
    process.exit(1);
  }
  for (const failure of failures) console.error(`FAIL ${failure}`);
  console.log(
    `[tool gate approval mode] ${calls} loop entry call(s), ${baselined} baselined caller(s), ` +
      `${failures.length} failure(s)`,
  );
  process.exitCode = failures.length === 0 ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
