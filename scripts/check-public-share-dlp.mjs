#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { withoutComments } from './check-security-claims.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

const SCAN_DIRS = ['apps/web/lib', 'apps/web/app'];

// Rows whose content is served from an unauthenticated URL. Writing one is the
// moment private content becomes public, which is the moment to inspect it.
const PUBLIC_SHARE_TABLES = ['shared_sessions', 'published_artifacts', 'scheduled_task_shares'];

// The inspections that decide whether content may leave the account. Any one of
// them satisfies the rule; none of them is optional.
const INSPECTORS = [
  'inspectOutboundContent',
  'scanForSecrets',
  'redactSecrets',
  'redactSecretsFromValue',
];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('__')) continue;
      walk(full, out);
      continue;
    }
    if (!entry.name.endsWith('.ts') || entry.name.includes('.test.')) continue;
    out.push(path.relative(scanRoot, full).split(path.sep).join('/'));
  }
  return out;
}

const files = SCAN_DIRS.flatMap((dir) => walk(path.join(scanRoot, dir))).sort();
// Comments are blanked with every offset kept, so the SQL, the call order and the
// syntax tree below all read code, and a commented inspection admits nothing.
const sources = new Map(
  files.map((file) => [
    file,
    withoutComments(fs.readFileSync(path.join(scanRoot, file), 'utf8'), file),
  ]),
);

function publishesPublicly(source) {
  return publicWriteIndexes(source).length > 0;
}

function publicWriteIndexes(source) {
  const indexes = [];
  for (const match of source.matchAll(/insert\s+into\s+(?:public\.)?([a-z_]+)/gi)) {
    if (PUBLIC_SHARE_TABLES.includes(match[1])) indexes.push(match.index);
  }
  // Metadata-only updates do not replace the public payload. Restore does.
  for (const match of source.matchAll(
    /update\s+(?:public\.)?([a-z_]+)\s+set\s+([^`;]*?)(?=\bwhere\b|\breturning\b|`|;)/gi,
  )) {
    if (PUBLIC_SHARE_TABLES.includes(match[1]) && /\bcontent\s*=/i.test(match[2])) {
      indexes.push(match.index);
    }
  }
  return indexes.sort((a, b) => a - b);
}

const parsed = new Map();
function syntaxOf(file) {
  if (!parsed.has(file)) {
    parsed.set(
      file,
      ts.createSourceFile(file, sources.get(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS),
    );
  }
  return parsed.get(file);
}

function walkTree(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walkTree(child, visit));
}

function calleeName(call) {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

function callsIn(sourceFile) {
  const calls = [];
  walkTree(sourceFile, (node) => {
    if (ts.isCallExpression(node)) calls.push(node);
  });
  return calls;
}

function nodeAt(sourceFile, position) {
  let current = sourceFile;
  for (;;) {
    const child = current
      .getChildren(sourceFile)
      .find((candidate) => candidate.getStart(sourceFile) <= position && position < candidate.end);
    if (!child) return current;
    current = child;
  }
}

function enclosingFunction(node) {
  return ts.findAncestor(node.parent, ts.isFunctionLike) ?? node.getSourceFile();
}

function unwrapExpression(node) {
  let current = node;
  while (
    current.parent &&
    (ts.isAwaitExpression(current.parent) ||
      ts.isParenthesizedExpression(current.parent) ||
      ts.isAsExpression(current.parent) ||
      ts.isNonNullExpression(current.parent))
  ) {
    current = current.parent;
  }
  return current;
}

/**
 * Whether the caller keeps the inspection's answer: a dropped result, or one
 * bound to a name nothing reads afterwards, is a decision ignored before the
 * content is published.
 */
function verdictIsKept(call) {
  const outer = unwrapExpression(call);
  const parent = outer.parent;
  if (!parent || ts.isExpressionStatement(parent)) return false;
  if (!ts.isVariableDeclaration(parent) || parent.initializer !== outer) return true;
  if (!ts.isIdentifier(parent.name)) return true;
  const name = parent.name.text;
  const scope = ts.findAncestor(parent, (node) => ts.isBlock(node) || ts.isSourceFile(node));
  let read = false;
  walkTree(scope, (node) => {
    if (read || !ts.isIdentifier(node) || node.text !== name || node === parent.name) return;
    if (node.getStart() < parent.name.end) return;
    if (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) return;
    read = true;
  });
  return read;
}

/** Same-file functions by name, the shape a route uses for its own helpers. */
function localFunctions(sourceFile) {
  const functions = new Map();
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
      functions.set(statement.name.text, statement);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const initializer = declaration.initializer;
        if (
          ts.isIdentifier(declaration.name) &&
          initializer &&
          (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
        ) {
          functions.set(declaration.name.text, initializer);
        }
      }
    }
  }
  return functions;
}

function isDirectInspection(call) {
  return INSPECTORS.includes(calleeName(call)) && verdictIsKept(call);
}

/**
 * Same-file helpers that inspect, directly or through another such helper, and
 * keep the answer. A helper enforces its own verdict, so calling it is enough.
 */
const inspectingHelpers = new Map();
function throwsItself(fn) {
  let throws = false;
  const visit = (node) => {
    if (throws || (node !== fn && ts.isFunctionLike(node))) return;
    if (ts.isThrowStatement(node)) throws = true;
    else ts.forEachChild(node, visit);
  };
  visit(fn);
  return throws;
}

/** Inspecting helper name to whether it throws, so a bare call to it still enforces. */
function inspectingLocals(file) {
  if (inspectingHelpers.has(file)) return inspectingHelpers.get(file);
  const functions = localFunctions(syntaxOf(file));
  const inspecting = new Map();
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, fn] of functions) {
      if (inspecting.has(name)) continue;
      const admits = callsIn(fn).some(
        (call) =>
          isDirectInspection(call) ||
          (ts.isIdentifier(call.expression) &&
            inspecting.has(call.expression.text) &&
            (inspecting.get(call.expression.text) || verdictIsKept(call))),
      );
      if (admits) {
        inspecting.set(name, throwsItself(fn));
        grew = true;
      }
    }
  }
  inspectingHelpers.set(file, inspecting);
  return inspecting;
}

/**
 * Whether the content written at \`position\` was inspected first on the write's
 * own path: a call that finishes before the write, in the function that writes
 * or one enclosing it, that is an inspector whose verdict is kept, a same-file
 * helper that inspects, or the resolved publication preparation.
 */
function inspectedBefore(file, position, preparationAdmits) {
  const sourceFile = syntaxOf(file);
  const chain = new Set();
  for (
    let node = enclosingFunction(nodeAt(sourceFile, position));
    node;
    node = ts.isSourceFile(node) ? null : enclosingFunction(node)
  ) {
    chain.add(node);
  }
  const helpers = inspectingLocals(file);
  return callsIn(sourceFile).some((call) => {
    if (call.end > position || !chain.has(enclosingFunction(call))) return false;
    if (ts.isSourceFile(enclosingFunction(call)) && chain.size > 1) return false;
    if (isDirectInspection(call)) return true;
    // A helper that refuses by throwing enforces its own verdict, so a bare call
    // is enough; one that only returns its answer must have that answer kept.
    if (ts.isIdentifier(call.expression) && helpers.has(call.expression.text)) {
      return helpers.get(call.expression.text) || verdictIsKept(call);
    }
    return (
      preparationAdmits &&
      calleeName(call) === 'preparePublishedArtifactPublication' &&
      verdictIsKept(call)
    );
  });
}

function inOrder(source, markers) {
  let previous = -1;
  for (const marker of markers) {
    const index = source.indexOf(marker);
    if (index <= previous) return false;
    previous = index;
  }
  return true;
}

// Bounded source-shape evidence, not a control-flow or data-flow proof. Only
// this resolved helper implementation may stand in for a direct inspection.
function publicationPreparationIndex(source, writeAt) {
  if (
    !source.includes(
      "import { preparePublishedArtifactPublication } from '@/lib/services/published-artifact-publication-policy';",
    )
  )
    return -1;
  const helper = sources.get('apps/web/lib/services/published-artifact-publication-policy.ts');
  if (
    !helper ||
    !helper.includes(
      "import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';",
    ) ||
    !helper.includes(
      "import { buildExternalSharingGateResponse } from '@/lib/managed-compute-gate';",
    ) ||
    !helper.includes("import { moderateManagedPrompt } from '@/lib/moderation';")
  )
    return -1;
  const declaration = helper.indexOf('export async function preparePublishedArtifactPublication(');
  if (declaration < 0) return -1;
  const moderation = helper.slice(0, declaration);
  if (
    !inOrder(moderation, [
      'function refuseModeratedPublication(',
      'moderateManagedPrompt({',
      "surface: 'published-artifact'",
      'if (!moderation.allowed) {',
      'throw createError.validation(',
    ])
  )
    return -1;
  if (
    !inOrder(helper.slice(declaration), [
      'await buildExternalSharingGateResponse(',
      'if (sharingGateResponse) return sharingGateResponse;',
      'refuseModeratedPublication(input.userId, input.title, input.content);',
      'await inspectOutboundContent({',
      'value: input.content,',
      "if (outbound.action === 'blocked') {",
      'throw createError.validation(outbound.message);',
      'return { content: outbound.value };',
    ])
  )
    return -1;
  const beforeWrite = source.slice(0, writeAt);
  if (
    !inOrder(beforeWrite, [
      'const preparation = await preparePublishedArtifactPublication(',
      'if (preparation instanceof Response) return preparation;',
    ])
  )
    return -1;
  return beforeWrite.indexOf('await preparePublishedArtifactPublication(');
}

/**
 * The exported functions of a publishing module that actually write the public
 * row, so a route is judged on whether it calls one of those rather than on
 * having imported the module at all: most importers only read a share back.
 */
function publishingExports(source) {
  const names = [];
  const spans = [...source.matchAll(/export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)/g)];
  for (let i = 0; i < spans.length; i += 1) {
    const start = spans[i].index ?? 0;
    const end = i + 1 < spans.length ? (spans[i + 1].index ?? source.length) : source.length;
    if (publishesPublicly(source.slice(start, end))) names.push(spans[i][1]);
  }
  return names;
}

const findings = [];
const publishingFunctions = new Map();
let publishers = 0;

function admitted(file, source, position) {
  return inspectedBefore(file, position, publicationPreparationIndex(source, position) >= 0);
}

for (const [file, source] of sources) {
  if (!publishesPublicly(source)) continue;
  publishers += 1;
  if (file.endsWith('/route.ts')) {
    if (publicWriteIndexes(source).some((writeAt) => !admitted(file, source, writeAt))) {
      findings.push(`${file}: publishes to a public URL without inspecting the content first`);
    }
    continue;
  }
  for (const name of publishingExports(source)) publishingFunctions.set(name, file);
}

for (const [file, source] of sources) {
  if (!file.endsWith('/route.ts')) continue;
  const calls = callsIn(syntaxOf(file));
  for (const [name, owner] of publishingFunctions) {
    const unadmitted = calls.some(
      (call) =>
        ts.isIdentifier(call.expression) &&
        call.expression.text === name &&
        !admitted(file, source, call.getStart()),
    );
    if (unadmitted) {
      findings.push(`${file}: calls ${name} (${owner}) without inspecting the content first`);
    }
  }
}

if (publishers === 0) {
  console.error('check-public-share-dlp: found no public share writes; the table list is stale');
  process.exit(1);
}

if (findings.length > 0) {
  console.error('Public shares that bypass outbound content inspection:');
  for (const finding of findings) console.error(`  ${finding}`);
  console.error(`Call one of: ${INSPECTORS.join(', ')} before the row is written.`);
  process.exit(1);
}

console.log(
  `check-public-share-dlp: ${publishers} public share writers have source inspection evidence`,
);
