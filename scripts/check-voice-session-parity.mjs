#!/usr/bin/env node

// One live-voice state machine, implemented twice. The web session and the
// mobile session speak the same signalling protocol to the same route, so a
// server event one of them handles and the other ignores is a surface that
// silently stops advancing: the mobile client replayed a mute the web client
// dropped for months, and nothing measured the difference. This guard
// enumerates the handled events, the delegation endings and the disposal paths
// from both implementations and refuses any divergence.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const WEB_SESSION_PATH = 'apps/web/features/chat/lib/live-voice-session.ts';
export const MOBILE_SESSION_PATH = 'apps/mobile/src/features/voice/services/liveVoiceSession.ts';

/** The endings a session can reach. Each one must land on dispose(). */
export const ENDING_METHODS = ['close', 'fail'];

function read(repoRoot, relativePath) {
  try {
    return readFileSync(path.join(repoRoot, relativePath), 'utf8');
  } catch {
    return null;
  }
}

// Every proof below is read from the parsed program, so a comment or a string
// that spells a call, an assignment or a case label is not the call,
// assignment or case it spells.
const parsed = new Map();

function parse(source) {
  let tree = parsed.get(source);
  if (tree === undefined) {
    tree = ts.createSourceFile(
      'session.ts',
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    parsed.set(source, tree);
  }
  return tree;
}

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

function namedMethod(owner, name) {
  return (
    owner.members.find(
      (member) =>
        ts.isMethodDeclaration(member) &&
        member.body !== undefined &&
        ts.isIdentifier(member.name) &&
        member.name.text === name,
    ) ?? null
  );
}

/** The session is the class that handles server messages; its siblings are its methods. */
function sessionClass(source) {
  let found = null;
  walk(parse(source), (node) => {
    if (found === null && ts.isClassLike(node) && namedMethod(node, 'handleMessage') !== null) {
      found = node;
    }
  });
  return found;
}

function methodNode(source, name) {
  const owner = sessionClass(source);
  return owner === null ? null : namedMethod(owner, name);
}

/** The body of a method, read from the parsed class rather than by brace counting. */
export function methodBody(source, name) {
  const method = methodNode(source, name);
  if (method === null) return null;
  const tree = parse(source);
  return source.slice(method.body.getStart(tree) + 1, method.body.getEnd() - 1);
}

/** `this.<name>(...)`, as an executed call. */
function thisCallName(node) {
  if (!ts.isCallExpression(node)) return null;
  const callee = node.expression;
  if (
    !ts.isPropertyAccessExpression(callee) ||
    callee.expression.kind !== ts.SyntaxKind.ThisKeyword
  )
    return null;
  return callee.name.text;
}

function isThisProperty(node, name) {
  return (
    ts.isPropertyAccessExpression(node) &&
    node.expression.kind === ts.SyntaxKind.ThisKeyword &&
    node.name.text === name
  );
}

function unwrap(node) {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isAsExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function handlerCases(source) {
  const handler = methodNode(source, 'handleMessage');
  if (handler === null) return null;
  const clauses = [];
  walk(handler.body, (node) => {
    if (ts.isCaseBlock(node)) clauses.push(node.clauses);
  });
  return clauses;
}

export function readHandledEvents(source) {
  const blocks = handlerCases(source);
  if (blocks === null) return null;
  const events = [];
  for (const clauses of blocks) {
    for (const clause of clauses) {
      if (ts.isCaseClause(clause) && ts.isStringLiteralLike(clause.expression)) {
        events.push(clause.expression.text);
      }
    }
  }
  return events.sort();
}

export function readDelegationTerminalEvents(source) {
  let initializer = null;
  walk(parse(source), (node) => {
    if (
      initializer === null &&
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'DELEGATION_TERMINAL_EVENTS' &&
      node.initializer !== undefined
    ) {
      initializer = node.initializer;
    }
  });
  if (initializer === null) return null;
  const events = [];
  walk(initializer, (node) => {
    if (ts.isStringLiteralLike(node)) events.push(node.text);
  });
  return events.sort();
}

/**
 * The statements a `case` label runs: its own, or, for a label stacked on the
 * next one with nothing of its own, those of the clause it falls into. A later
 * clause with statements of its own belongs to its own label.
 */
function caseStatements(source, label) {
  const blocks = handlerCases(source);
  if (blocks === null) return null;
  for (const clauses of blocks) {
    const index = clauses.findIndex(
      (clause) =>
        ts.isCaseClause(clause) &&
        ts.isStringLiteralLike(clause.expression) &&
        clause.expression.text === label,
    );
    if (index === -1) continue;
    for (let next = index; next < clauses.length; next += 1) {
      if (clauses[next].statements.length > 0) return [...clauses[next].statements];
    }
    return [];
  }
  return null;
}

/**
 * Whether a mute chosen before session.started is replayed rather than dropped:
 * setMuted stores its argument, and the session.started branch reads that
 * stored value back and hands it to a method that sends it.
 */
export function repliesPendingMute(source) {
  const setMuted = methodNode(source, 'setMuted');
  if (setMuted === null) return false;
  const parameter = setMuted.parameters[0];
  if (parameter === undefined || !ts.isIdentifier(parameter.name)) return false;
  let stores = false;
  walk(setMuted.body, (node) => {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      isThisProperty(node.left, 'pendingMuted') &&
      ts.isIdentifier(unwrap(node.right)) &&
      unwrap(node.right).text === parameter.name.text
    ) {
      stores = true;
    }
  });
  if (!stores) return false;

  const statements = caseStatements(source, 'session.started');
  if (statements === null) return false;
  const holders = new Set();
  for (const statement of statements) {
    walk(statement, (node) => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer !== undefined &&
        isThisProperty(unwrap(node.initializer), 'pendingMuted')
      ) {
        holders.add(node.name.text);
      }
    });
  }
  const carriesStoredMute = (argument) => {
    const value = unwrap(argument);
    return (
      isThisProperty(value, 'pendingMuted') || (ts.isIdentifier(value) && holders.has(value.text))
    );
  };
  let replayed = false;
  for (const statement of statements) {
    walk(statement, (node) => {
      const name = thisCallName(node);
      if (name === null || !node.arguments.some(carriesStoredMute)) return;
      const sender = methodNode(source, name);
      if (sender !== null && sends(sender.body)) replayed = true;
    });
  }
  return replayed;
}

function sends(body) {
  let found = false;
  walk(body, (node) => {
    if (thisCallName(node) === 'send') found = true;
  });
  return found;
}

/**
 * Whether code calls dispose() itself or hands off, through any chain of sibling
 * methods, to one that does. Another ending method or the message handler is not a
 * hand-off: each guards its own early return, so naming one proves nothing about the
 * session being disposed.
 */
function reachesDispose(source, nodes, seen = new Set()) {
  const delegates = [];
  let disposes = false;
  for (const root of nodes) {
    walk(root, (node) => {
      const name = thisCallName(node);
      if (name === null) return;
      if (name === 'dispose') disposes = true;
      else if (name !== 'handleMessage' && !ENDING_METHODS.includes(name)) delegates.push(name);
    });
  }
  if (disposes) return true;
  for (const name of delegates) {
    if (seen.has(name)) continue;
    seen.add(name);
    const delegate = methodNode(source, name);
    if (delegate !== null && reachesDispose(source, [delegate.body], seen)) return true;
  }
  return false;
}

export function readDisposingEndings(source) {
  const disposing = [];
  for (const name of ENDING_METHODS) {
    const method = methodNode(source, name);
    if (method !== null && reachesDispose(source, [method.body])) disposing.push(name);
  }
  const closed = caseStatements(source, 'session.closed');
  if (closed !== null && reachesDispose(source, closed)) disposing.push('session.closed');
  return disposing.sort();
}

function compare(failures, label, web, mobile) {
  if (web === null || mobile === null) {
    failures.push(`${label}: could not be read from ${web === null ? 'web' : 'mobile'}`);
    return;
  }
  const onlyWeb = web.filter((entry) => !mobile.includes(entry));
  const onlyMobile = mobile.filter((entry) => !web.includes(entry));
  if (onlyWeb.length > 0) failures.push(`${label}: only web handles ${onlyWeb.join(', ')}`);
  if (onlyMobile.length > 0)
    failures.push(`${label}: only mobile handles ${onlyMobile.join(', ')}`);
}

export function checkVoiceSessionParity(repoRoot = REPO_ROOT) {
  const failures = [];
  const web = read(repoRoot, WEB_SESSION_PATH);
  const mobile = read(repoRoot, MOBILE_SESSION_PATH);
  if (web === null || mobile === null) {
    failures.push('one of the live voice session implementations is missing');
    return failures;
  }

  compare(failures, 'server events', readHandledEvents(web), readHandledEvents(mobile));
  compare(
    failures,
    'delegation endings',
    readDelegationTerminalEvents(web),
    readDelegationTerminalEvents(mobile),
  );
  compare(failures, 'disposing endings', readDisposingEndings(web), readDisposingEndings(mobile));

  for (const [surface, source] of [
    ['web', web],
    ['mobile', mobile],
  ]) {
    const disposing = readDisposingEndings(source);
    for (const ending of [...ENDING_METHODS, 'session.closed']) {
      if (!disposing.includes(ending)) {
        failures.push(`${surface}: ${ending} ends the session without disposing it`);
      }
    }
    if (!repliesPendingMute(source)) {
      failures.push(`${surface}: a mute chosen before the session starts is dropped`);
    }
  }

  return failures;
}

function main() {
  const failures = checkVoiceSessionParity();
  if (failures.length > 0) {
    console.error('Live voice session parity failed:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log('Live voice session parity: web and mobile agree.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
