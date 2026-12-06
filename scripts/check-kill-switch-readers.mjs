#!/usr/bin/env node
// A kill switch nothing reads is a control that does nothing. Every switch in
// the vocabulary must be consulted where its capability runs: the platform
// capabilities through the capability handshake /api/me builds, every other
// switch at an admission point of its own. A switch that has no reader yet is
// listed below with the reader it is owed, and the list may only shrink.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { readVocabulary } from './check-feature-registry.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');

export const KILL_SWITCHES = 'apps/web/lib/feature-flags/kill-switches.ts';
export const ME_ROUTE = 'apps/web/app/api/me/route.ts';
export const HANDSHAKE = 'apps/web/lib/services/capability-handshake-service.ts';

export const READER_ROOTS = [
  'apps/web/app',
  'apps/web/lib',
  'apps/web/features',
  'apps/web/shared',
  'apps/desktop/src',
  'apps/desktop/src-tauri/src',
  'apps/desktop/electron',
  'apps/mobile/src',
  'apps/mobile/app',
  'apps/extension/src',
  'apps/extension-vscode/src',
  'apps/cli/src',
  'packages',
];

/** Switches with no reader today, each naming the reader it is owed. */
export const UNREAD = [];

const SKIP_DIRS = new Set([
  'node_modules',
  '.next',
  'dist',
  'build',
  'target',
  '__tests__',
  '__mocks__',
  'e2e',
]);
const SOURCE = /\.(?:[cm]?[jt]sx?|rs)$/;
const TEST = /\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)tests?\.rs$|_tests?\.rs$/;

function walk(directory, files = []) {
  let entries;
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name) || entry.name === 'tests') continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (SOURCE.test(entry.name) && !TEST.test(full)) files.push(full);
  }
  return files;
}

export function flagSuffix(capability) {
  return capability.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

/** Rust source with its `#[cfg(test)]` modules removed. */
export function withoutRustTests(source) {
  const marker = source.search(/#\[cfg\(test\)\]\s*mod\s+\w+\s*\{/);
  return marker < 0 ? source : source.slice(0, marker);
}

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Constants in the switch module bound to one capability, e.g. WORK_CAPABILITY. */
function constantsFor(killSwitchSource, capability) {
  const names = [];
  const pattern = new RegExp(
    `export const ([A-Z][A-Z0-9_]*)\\s*:\\s*KillSwitchCapability\\s*=\\s*'${escape(capability)}'`,
    'g',
  );
  for (const match of killSwitchSource.matchAll(pattern)) names.push(match[1]);
  return names;
}

/** Rust source with line and block comments removed, string contents kept. */
export function withoutRustComments(source) {
  let out = '';
  let index = 0;
  while (index < source.length) {
    const character = source[index];
    if (character === '"') {
      const start = index;
      index += 1;
      while (index < source.length && source[index] !== '"')
        index += source[index] === '\\' ? 2 : 1;
      out += source.slice(start, index + 1);
      index += 1;
      continue;
    }
    if (character === '/' && source[index + 1] === '/') {
      while (index < source.length && source[index] !== '\n') index += 1;
      continue;
    }
    if (character === '/' && source[index + 1] === '*') {
      const end = source.indexOf('*/', index + 2);
      index = end === -1 ? source.length : end + 2;
      out += ' ';
      continue;
    }
    out += character;
    index += 1;
  }
  return out;
}

const parsed = new Map();

function parse(file, source) {
  const key = `${file}\0${source.length}`;
  if (!parsed.has(key) || parsed.get(key).text !== source) {
    const kind = /\.[cm]?jsx?$/.test(file)
      ? ts.ScriptKind.JS
      : file.endsWith('.tsx')
        ? ts.ScriptKind.TSX
        : ts.ScriptKind.TS;
    parsed.set(key, ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind));
  }
  return parsed.get(key);
}

function calleeName(call) {
  if (ts.isIdentifier(call.expression)) return call.expression.text;
  if (ts.isPropertyAccessExpression(call.expression)) return call.expression.name.text;
  return null;
}

function referencedElsewhere(declaration) {
  if (!ts.isIdentifier(declaration.name)) return true;
  const name = declaration.name.text;
  let count = 0;
  const visit = (node) => {
    if (ts.isIdentifier(node) && node.text === name && node !== declaration.name) {
      const parent = node.parent;
      if (!(ts.isPropertyAccessExpression(parent) && parent.name === node)) count += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(declaration.getSourceFile());
  return count > 0;
}

const COMPARISON = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);

/**
 * Whether a value is acted on: it decides a branch, is returned, is handed to
 * a call that is, or is bound to a name something reads. A statement that
 * computes it and drops it, or a constant nothing reads, is not a reader.
 */
function consumed(node) {
  let child = node;
  let parent = node.parent;
  while (
    parent &&
    (ts.isParenthesizedExpression(parent) ||
      ts.isAwaitExpression(parent) ||
      ts.isAsExpression(parent) ||
      ts.isNonNullExpression(parent) ||
      ts.isPrefixUnaryExpression(parent) ||
      ts.isSpreadElement(parent) ||
      ts.isArrayLiteralExpression(parent) ||
      (ts.isConditionalExpression(parent) && parent.condition !== child) ||
      (ts.isBinaryExpression(parent) &&
        (COMPARISON.has(parent.operatorToken.kind) ||
          parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
          parent.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
          parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)))
  ) {
    child = parent;
    parent = parent.parent;
  }
  if (!parent) return false;
  if (ts.isIfStatement(parent) || ts.isWhileStatement(parent) || ts.isDoStatement(parent)) {
    return parent.expression === child;
  }
  if (ts.isConditionalExpression(parent)) return parent.condition === child;
  if (ts.isReturnStatement(parent) || ts.isThrowStatement(parent)) return true;
  if (ts.isArrowFunction(parent)) {
    if (parent.body !== child) return false;
    // A callback's answer counts when the call it answers is acted on.
    return ts.isCallExpression(parent.parent) ? consumed(parent.parent) : true;
  }
  if (ts.isCaseClause(parent) || ts.isSwitchStatement(parent)) return true;
  if (ts.isJsxExpression(parent)) return true;
  if (ts.isVariableDeclaration(parent))
    return parent.initializer === child && referencedElsewhere(parent);
  if (ts.isPropertyAssignment(parent) || ts.isShorthandPropertyAssignment(parent)) {
    return consumed(parent.parent);
  }
  if (ts.isElementAccessExpression(parent)) return consumed(parent);
  if (ts.isCallExpression(parent)) return parent.arguments.includes(child) && consumed(parent);
  if (ts.isBinaryExpression(parent)) return parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
  if (ts.isExpressionStatement(parent)) {
    // An awaited gate that throws is a reader even when nothing reads its value.
    return ts.isAwaitExpression(child);
  }
  return false;
}

function literalValue(node) {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : null;
}

/**
 * Whether one file consults the switch. A server file does it through the gate;
 * a client does it by reading the published key or the disabled_features entry.
 * Each is read from the syntax tree and has to be acted on: a key in a comment,
 * a string nothing reads or a gate result dropped on the floor reads nothing.
 * A Rust reader only counts when the function holding it is called from
 * another file, so a reader nothing invokes is not a reader.
 */
export function readsSwitch({ file, source, capability, constants, rustCallers }) {
  const key = `capability.${flagSuffix(capability)}`;
  if (file.endsWith('.rs')) {
    const live = withoutRustComments(withoutRustTests(source));
    if (!new RegExp(`"${escape(key)}"`).test(live)) return false;
    return rustCallers(live, key);
  }
  if (![capability, key, ...constants].some((needle) => source.includes(needle))) return false;
  const names = new Set(constants);
  const isSwitch = (node) =>
    node !== undefined &&
    (literalValue(node) === capability || (ts.isIdentifier(node) && names.has(node.text)));
  let reads = false;
  const visit = (node) => {
    if (reads) return;
    if (ts.isCallExpression(node)) {
      const name = calleeName(node);
      if (
        name === 'capabilityAllowed' &&
        node.arguments.length === 1 &&
        isSwitch(node.arguments[0])
      ) {
        reads = consumed(node);
      } else if (name === 'assertCapabilityAvailable' && isSwitch(node.arguments[1])) {
        reads = ts.isAwaitExpression(node.parent) || consumed(node);
      }
    } else if (literalValue(node) === key) {
      reads = ts.isCaseClause(node.parent) || consumed(node);
    } else if (ts.isBinaryExpression(node) && COMPARISON.has(node.operatorToken.kind)) {
      const sides = [node.left, node.right];
      const named = (side) =>
        (ts.isIdentifier(side) && side.text === 'capability') ||
        (ts.isPropertyAccessExpression(side) && side.name.text === 'capability');
      if (sides.some((side) => literalValue(side) === capability) && sides.some(named)) {
        reads = consumed(node);
      }
    }
    if (!reads) ts.forEachChild(node, visit);
  };
  visit(parse(file, source));
  return reads;
}

/** Whether /api/me builds the handshake's closed capabilities from the platform switches. */
export function meRouteWired(source) {
  let wired = false;
  const visit = (node) => {
    if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'closedCapabilities' &&
      ts.isCallExpression(node.initializer) &&
      calleeName(node.initializer) === 'platformCapabilitiesOf'
    ) {
      wired = true;
    }
    if (!wired) ts.forEachChild(node, visit);
  };
  visit(parse(ME_ROUTE, source));
  return wired;
}

/** Whether the settings layer removes each closed capability from the grant. */
export function handshakeWired(source) {
  let wired = false;
  const visit = (node) => {
    if (
      ts.isForOfStatement(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'closedCapabilities' &&
      ts.isVariableDeclarationList(node.initializer) &&
      node.initializer.declarations.length === 1 &&
      ts.isIdentifier(node.initializer.declarations[0].name)
    ) {
      const item = node.initializer.declarations[0].name.text;
      const statements = ts.isBlock(node.statement) ? node.statement.statements : [node.statement];
      wired = statements.some(
        (statement) =>
          ts.isExpressionStatement(statement) &&
          ts.isCallExpression(statement.expression) &&
          calleeName(statement.expression) === 'delete' &&
          statement.expression.arguments.length === 1 &&
          ts.isIdentifier(statement.expression.arguments[0]) &&
          statement.expression.arguments[0].text === item,
      );
    }
    if (!wired) ts.forEachChild(node, visit);
  };
  visit(parse(HANDSHAKE, source));
  return wired;
}

/** The brace-balanced body of `fn name`, or '' when it has none. */
export function rustBody(source, name) {
  const start = source.search(new RegExp(`\\bfn\\s+${name}\\b`));
  if (start < 0) return '';
  const open = source.indexOf('{', start);
  const semicolon = source.indexOf(';', start);
  if (open < 0 || (semicolon >= 0 && semicolon < open)) return '';
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    else if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(open, index + 1);
    }
  }
  return source.slice(open);
}

function rustFunctionsCalledElsewhere(rustFiles) {
  return (file) => (live, key) => {
    const bound = [
      ...live.matchAll(
        new RegExp(`const\\s+([A-Z][A-Z0-9_]*)\\s*:\\s*&str\\s*=\\s*"${escape(key)}"`, 'g'),
      ),
    ].map((match) => match[1]);
    const mentions = new RegExp(
      [`"${escape(key)}"`, ...bound.map((name) => `\\b${name}\\b`)].join('|'),
    );
    const functions = [...live.matchAll(/\bpub(?:\([^)]*\))?\s+fn\s+([a-z_][a-z0-9_]*)/g)].map(
      (match) => match[1],
    );
    const keyed = functions.filter((fn) => mentions.test(rustBody(live, fn)));
    return rustFiles.some(
      (other) =>
        other.file !== file &&
        keyed.some((fn) =>
          new RegExp(`(?:::|\\.)${fn}\\s*\\(`).test(withoutRustTests(other.source)),
        ),
    );
  };
}

export function checkKillSwitchReaders(root, unread = UNREAD) {
  const failures = [];
  const read = (relative) => {
    const full = path.join(root, relative);
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
  };

  const killSwitchSource = read(KILL_SWITCHES);
  const extras =
    killSwitchSource === null
      ? null
      : readVocabulary(killSwitchSource, 'EXTRA_KILL_SWITCH_CAPABILITIES');
  if (extras === null) {
    return {
      failures: [
        `${KILL_SWITCHES}: EXTRA_KILL_SWITCH_CAPABILITIES could not be read, so no switch can be checked.`,
      ],
      read: 0,
      extras: 0,
    };
  }

  const me = read(ME_ROUTE) ?? '';
  const handshake = read(HANDSHAKE) ?? '';
  if (!meRouteWired(me)) {
    failures.push(
      `${ME_ROUTE}: the handshake is no longer built from the closed platform capabilities, so no ` +
        'platform kill switch reaches a client.',
    );
  }
  if (!handshakeWired(handshake)) {
    failures.push(
      `${HANDSHAKE}: the settings layer no longer removes every closed capability from the grant, so ` +
        'a platform switch can be flipped without taking anything away.',
    );
  }

  const files = [];
  for (const scanRoot of READER_ROOTS) {
    for (const full of walk(path.join(root, scanRoot))) {
      const relative = path.relative(root, full).split(path.sep).join('/');
      if (relative === KILL_SWITCHES) continue;
      files.push({ file: relative, source: fs.readFileSync(full, 'utf8') });
    }
  }
  const rustFiles = files.filter((entry) => entry.file.endsWith('.rs'));
  const callersFor = rustFunctionsCalledElsewhere(rustFiles);

  let readCount = 0;
  for (const capability of extras) {
    const constants = constantsFor(killSwitchSource, capability);
    const readers = files.filter((entry) =>
      readsSwitch({
        ...entry,
        capability,
        constants,
        rustCallers: callersFor(entry.file),
      }),
    );
    const owed = unread.find((entry) => entry.capability === capability);
    if (readers.length > 0) {
      readCount += 1;
      if (owed) {
        failures.push(
          `${capability} is read now (${readers.map((entry) => entry.file).join(', ')}); remove its ` +
            'entry from UNREAD so the next unread switch shows.',
        );
      }
      continue;
    }
    if (!owed) {
      failures.push(
        `The ${capability} kill switch is declared in ${KILL_SWITCHES} and nothing reads it: flipping it ` +
          'stops nothing. Consult it where the capability is admitted.',
      );
    }
  }

  for (const entry of unread) {
    if (!extras.includes(entry.capability)) {
      failures.push(
        `UNREAD names ${entry.capability}, which is no longer a kill switch; remove it.`,
      );
    } else if (entry.reason.length < 80 || entry.owed.length < 40) {
      failures.push(`UNREAD entry ${entry.capability} must say what reader it is owed and why.`);
    }
  }

  return { failures, read: readCount, extras: extras.length };
}

function main() {
  const root = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;
  const { failures, read, extras } = checkKillSwitchReaders(root);
  if (failures.length > 0) {
    console.error('Kill switches that stop nothing:\n');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log(
    `check-kill-switch-readers: platform switches reach clients through the handshake; ${read} of ` +
      `${extras} admission-point switches are read, ${UNREAD.length} owed a reader.`,
  );
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main();
