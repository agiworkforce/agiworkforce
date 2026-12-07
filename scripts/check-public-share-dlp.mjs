#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { withoutComments } from './check-security-claims.mjs';
import { verdictDecides } from './lib/outbound-inspection.mjs';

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

// These answer whether content may leave, so the caller has to refuse on the
// answer. The others hand back a cleaned copy, which is the enforcement once
// that copy is what gets written.
const REFUSING_INSPECTORS = ['inspectOutboundContent', 'scanForSecrets'];

// Properties of an inspection request that describe the request rather than
// carry the content.
const REQUEST_METADATA = new Set([
  'channel',
  'userId',
  'organizationId',
  'resourceId',
  'auditUnblocked',
  'resolveMode',
]);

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
  return INSPECTORS.includes(calleeName(call)) && verdictDecides(call);
}

const STATEMENT_PARENTS = (node) =>
  ts.isBlock(node) ||
  ts.isSourceFile(node) ||
  ts.isModuleBlock(node) ||
  ts.isCaseClause(node) ||
  ts.isDefaultClause(node);

/** The statement a node belongs to: the nearest one a block lists. */
function statementOf(node) {
  let current = node;
  while (current.parent && !STATEMENT_PARENTS(current.parent)) current = current.parent;
  return current.parent ? current : null;
}

/**
 * Whether the call runs on every path to `position`: its statement ends before
 * the write, the block that lists it also holds the write, and nothing between
 * the call and its statement can skip it (a branch of `?:`, the right side of
 * `&&`, `||` or `??`, a callback).
 */
function runsBefore(call, position) {
  const statement = statementOf(call);
  if (statement === null || statement.end > position) return false;
  const container = statement.parent;
  if (!(container.getStart() <= position && position < container.end)) return false;
  for (let node = call; node !== statement; node = node.parent) {
    const parent = node.parent;
    if (ts.isConditionalExpression(parent) && parent.condition !== node) return false;
    if (
      ts.isBinaryExpression(parent) &&
      parent.right === node &&
      [
        ts.SyntaxKind.AmpersandAmpersandToken,
        ts.SyntaxKind.BarBarToken,
        ts.SyntaxKind.QuestionQuestionToken,
      ].includes(parent.operatorToken.kind)
    ) {
      return false;
    }
    if (ts.isFunctionLike(parent)) return false;
  }
  return true;
}

function exits(statement, throwsOnly) {
  const leaves = (node) =>
    ts.isThrowStatement(node) ||
    (!throwsOnly &&
      (ts.isReturnStatement(node) || ts.isContinueStatement(node) || ts.isBreakStatement(node)));
  if (leaves(statement)) return true;
  return ts.isBlock(statement) && statement.statements.some(leaves);
}

function boundNamesOf(call) {
  const outer = unwrapExpression(call);
  const parent = outer.parent;
  const names = [];
  const collect = (name) => {
    if (ts.isIdentifier(name)) names.push(name.text);
    else
      for (const element of name.elements) if (ts.isBindingElement(element)) collect(element.name);
  };
  if (ts.isVariableDeclaration(parent) && parent.initializer === outer) collect(parent.name);
  else if (
    ts.isBinaryExpression(parent) &&
    parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    parent.right === outer &&
    ts.isIdentifier(parent.left)
  ) {
    names.push(parent.left.text);
  }
  return names;
}

function mentionsName(node, names) {
  let found = false;
  walkTree(node, (child) => {
    if (found || !ts.isIdentifier(child) || !names.includes(child.text)) return;
    if (ts.isPropertyAccessExpression(child.parent) && child.parent.name === child) return;
    found = true;
  });
  return found;
}

/**
 * Whether an `if` on the verdict leaves before `position` on every path to it.
 * A verdict read after the write, or in a branch the write can skip, refuses
 * nothing. `throwsOnly` is for a helper, whose `return` does not stop its
 * caller.
 */
function refusalBefore(call, position, throwsOnly = false) {
  const unit = enclosingFunction(call);
  const names = boundNamesOf(call);
  const tests = [];
  walkTree(unit, (node) => {
    if (!ts.isIfStatement(node) || node.getStart() < call.end) return;
    if (!exits(node.thenStatement, throwsOnly)) return;
    const reads =
      names.length > 0
        ? mentionsName(node.expression, names)
        : node.expression.getStart() <= call.getStart() && call.end <= node.expression.end;
    if (reads) tests.push(node);
  });
  return tests.some((test) => runsBefore(test, position));
}

function enforcesBefore(call, position, throwsOnly = false) {
  if (!runsBefore(call, position)) return false;
  const name = calleeName(call);
  if (REFUSING_INSPECTORS.includes(name)) return refusalBefore(call, position, throwsOnly);
  return true;
}

/** Same-file helpers that inspect, directly or through another such helper, and keep the answer. */
const inspectingHelpers = new Map();

/** Inspecting helper name to whether it refuses by throwing, so a bare call to it still enforces. */
function inspectingLocals(file) {
  if (inspectingHelpers.has(file)) return inspectingHelpers.get(file);
  const functions = localFunctions(syntaxOf(file));
  const inspecting = new Map();
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, fn] of functions) {
      if (inspecting.has(name)) continue;
      const own = callsIn(fn).filter((call) => enclosingFunction(call) === fn);
      const end = (fn.body?.end ?? fn.end) - 1;
      const admits = own.some(
        (call) =>
          isDirectInspection(call) ||
          (ts.isIdentifier(call.expression) &&
            inspecting.has(call.expression.text) &&
            (inspecting.get(call.expression.text) || verdictDecides(call))),
      );
      if (!admits) continue;
      const throws = own.some(
        (call) =>
          (isDirectInspection(call) &&
            REFUSING_INSPECTORS.includes(calleeName(call)) &&
            enforcesBefore(call, end, true)) ||
          (ts.isIdentifier(call.expression) &&
            inspecting.get(call.expression.text) === true &&
            runsBefore(call, end)),
      );
      inspecting.set(name, throws);
      grew = true;
    }
  }
  inspectingHelpers.set(file, inspecting);
  return inspecting;
}

/** The property chains an expression reads, as text: `input.content`, `body`. */
function pathsRead(node) {
  const paths = new Set();
  const visit = (current) => {
    if (ts.isPropertyAccessExpression(current)) {
      let root = current;
      let chain = true;
      while (ts.isPropertyAccessExpression(root)) root = root.expression;
      if (!ts.isIdentifier(root)) chain = false;
      if (chain) {
        paths.add(current.getText());
        return;
      }
    }
    if (ts.isIdentifier(current)) {
      const parent = current.parent;
      if (ts.isPropertyAccessExpression(parent) && parent.name === current) return;
      if (ts.isCallExpression(parent) && parent.expression === current) return;
      if (ts.isPropertyAssignment(parent) && parent.name === current) return;
      paths.add(current.text);
      return;
    }
    ts.forEachChild(current, visit);
  };
  visit(node);
  return paths;
}

/**
 * Whether inspecting `seed` covers a read of `read`: the same value or a part of
 * it. Inspecting `body.title` says nothing about `body`, which holds more.
 */
function samePath(seed, read) {
  return read === seed || read.startsWith(`${seed}.`);
}

/** The expressions an inspector call inspects: the content, never the request's metadata. */
function inspectedExpressions(call) {
  const [first] = call.arguments;
  if (!first) return [];
  if (!ts.isObjectLiteralExpression(first)) return [first];
  const values = [];
  for (const property of first.properties) {
    if (ts.isSpreadAssignment(property)) values.push(property.expression);
    else if (ts.isShorthandPropertyAssignment(property)) {
      if (!REQUEST_METADATA.has(property.name.text)) values.push(property.name);
    } else if (ts.isPropertyAssignment(property)) {
      const key =
        ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)
          ? property.name.text
          : '';
      if (!REQUEST_METADATA.has(key) && !ts.isFunctionLike(property.initializer)) {
        values.push(property.initializer);
      }
    }
  }
  return values;
}

/**
 * Paths whose value passed the inspection: what was inspected, what came back,
 * and everything computed from either inside `scope`.
 */
function inspectedPaths(call, scope, isHelper, refusesOnThrow = false) {
  const tainted = new Set(boundNamesOf(call));
  if (!isHelper) {
    for (const expression of inspectedExpressions(call)) {
      for (const read of pathsRead(expression)) tainted.add(read);
    }
  } else if (refusesOnThrow) {
    // A helper that throws on a refusal has judged every argument it was given,
    // whether or not it hands anything back.
    for (const argument of call.arguments) {
      for (const read of pathsRead(argument)) tainted.add(read);
    }
  }
  const reaches = (node) =>
    [...pathsRead(node)].some((read) => [...tainted].some((seed) => samePath(seed, read)));
  for (let grew = true; grew;) {
    grew = false;
    walkTree(scope, (node) => {
      let target = null;
      let source = null;
      if (ts.isVariableDeclaration(node) && node.initializer) {
        target = node.name;
        source = node.initializer;
      } else if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken
      ) {
        target = node.left;
        source = node.right;
      }
      if (target === null || !reaches(source)) return;
      const names =
        ts.isIdentifier(target) || ts.isPropertyAccessExpression(target)
          ? [target.getText()]
          : [...pathsRead(target)];
      const bound = [];
      const collect = (name) => {
        if (ts.isIdentifier(name)) bound.push(name.text);
        else if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
          for (const element of name.elements)
            if (ts.isBindingElement(element)) collect(element.name);
        }
      };
      if (ts.isVariableDeclaration(node)) collect(node.name);
      for (const name of ts.isVariableDeclaration(node) ? bound : names) {
        if (!tainted.has(name)) {
          tainted.add(name);
          grew = true;
        }
      }
    });
  }
  return tainted;
}

/**
 * Whether the written statement reads something computed from the scan's
 * answer, such as the copy `detections.length > 0 ? redact(body) : body` picks,
 * rather than the answer itself, which a write can carry along unacted on.
 */
function readsDerivedFromVerdict(call, scope, reads) {
  const answer = new Set(boundNamesOf(call));
  const candidates = new Set(
    [...inspectedPaths(call, scope, true)].filter((path) => !answer.has(path)),
  );
  // Only a copy that went through a redactor keeps a credential out of the row:
  // a flag or a count computed from the verdict carries nothing of the content.
  const redacted = [];
  walkTree(scope, (node) => {
    let target = null;
    let source = null;
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name)) {
      target = node.name.text;
      source = node.initializer;
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left)
    ) {
      target = node.left.text;
      source = node.right;
    }
    if (target === null || !candidates.has(target)) return;
    let redacts = false;
    walkTree(source, (inner) => {
      if (
        ts.isCallExpression(inner) &&
        INSPECTORS.includes(calleeName(inner)) &&
        !REFUSING_INSPECTORS.includes(calleeName(inner))
      ) {
        redacts = true;
      }
    });
    if (redacts) redacted.push(target);
  });
  return redacted.length > 0 && reads(redacted);
}

/**
 * The statements that write: the one holding the position and, for a statement
 * that only builds the query text, the statements that run that text.
 */
function writeRegion(sourceFile, position, call) {
  const statement = statementOf(call ?? nodeAt(sourceFile, position));
  if (statement === null) return [];
  const region = [statement];
  if (
    call === null &&
    ts.isVariableStatement(statement) &&
    statement.declarationList.declarations.length === 1
  ) {
    const [declaration] = statement.declarationList.declarations;
    if (ts.isIdentifier(declaration.name)) {
      for (const sibling of statement.parent.statements ?? []) {
        if (
          sibling !== statement &&
          sibling.getStart() > statement.end &&
          mentionsName(sibling, [declaration.name.text])
        ) {
          region.push(sibling);
        }
      }
    }
  }
  return region;
}

/**
 * Whether the content written at \`position\` was inspected first, on the write's
 * own path, and is the content that was inspected: an inspector call (or a
 * same-file helper that inspects, or the resolved publication preparation) that
 * runs before the write on every path to it, whose refusal leaves before the
 * write, and whose input or output the written statement reads. \`call\` is the
 * call to a publishing function when that is what writes.
 */
function inspectedBefore(file, position, preparationAdmits, writeCall = null) {
  const sourceFile = syntaxOf(file);
  const chain = new Set();
  for (
    let node = enclosingFunction(writeCall ?? nodeAt(sourceFile, position));
    node;
    node = ts.isSourceFile(node) ? null : enclosingFunction(node)
  ) {
    chain.add(node);
  }
  const helpers = inspectingLocals(file);
  const outermost = [...chain].reverse().find((node) => !ts.isSourceFile(node)) ?? sourceFile;
  const region = writeRegion(sourceFile, position, writeCall);
  return callsIn(sourceFile).some((call) => {
    if (call.end > position || !chain.has(enclosingFunction(call))) return false;
    if (ts.isSourceFile(enclosingFunction(call)) && chain.size > 1) return false;
    let isHelper = false;
    let refusesOnThrow = false;
    const reads = (tainted) =>
      region.some((statement) =>
        [...pathsRead(statement)].some((read) => [...tainted].some((seed) => samePath(seed, read))),
      );
    if (isDirectInspection(call)) {
      if (!runsBefore(call, position)) return false;
      const name = calleeName(call);
      // A scan that only reports detections may instead decide what is written:
      // `detections.length > 0 ? redact(body) : body` refuses nothing and still
      // keeps a credential out of the row.
      const refused =
        !REFUSING_INSPECTORS.includes(name) ||
        refusalBefore(call, position) ||
        (name === 'scanForSecrets' && readsDerivedFromVerdict(call, outermost, reads));
      if (!refused) return false;
      // A redactor judges nothing about its input: only the copy it hands back is clean.
      isHelper = !REFUSING_INSPECTORS.includes(name);
    } else if (ts.isIdentifier(call.expression) && helpers.has(call.expression.text)) {
      // A helper that refuses by throwing enforces its own verdict; one that only
      // returns its answer must have that answer kept and acted on.
      if (!runsBefore(call, position)) return false;
      if (
        !helpers.get(call.expression.text) &&
        !(verdictDecides(call) && refusalBefore(call, position))
      ) {
        return false;
      }
      isHelper = true;
      refusesOnThrow = helpers.get(call.expression.text) === true;
    } else if (
      preparationAdmits &&
      calleeName(call) === 'preparePublishedArtifactPublication' &&
      verdictDecides(call) &&
      runsBefore(call, position)
    ) {
      isHelper = true;
    } else {
      return false;
    }
    return reads(inspectedPaths(call, outermost, isHelper, refusesOnThrow));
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

/** Local name to the name a module exported it under: `import { a as b }` maps b to a. */
function importAliases(sourceFile) {
  const aliases = new Map();
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      if (element.propertyName) aliases.set(element.name.text, element.propertyName.text);
    }
  }
  return aliases;
}

/** The exported name a call runs: through an import alias, `.call`, `.apply` or `.bind`. */
function publisherNameOf(call, aliases) {
  const callee = call.expression;
  let name = calleeName(call);
  if (
    ts.isPropertyAccessExpression(callee) &&
    ['call', 'apply', 'bind'].includes(callee.name.text) &&
    ts.isIdentifier(callee.expression)
  ) {
    name = callee.expression.text;
  }
  return aliases.get(name) ?? name;
}

const findings = [];
const publishingFunctions = new Map();
let publishers = 0;

function admitted(file, source, position, call = null) {
  return inspectedBefore(file, position, publicationPreparationIndex(source, position) >= 0, call);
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
  const sourceFile = syntaxOf(file);
  const calls = callsIn(sourceFile);
  const aliases = importAliases(sourceFile);
  for (const [name, owner] of publishingFunctions) {
    const unadmitted = calls.some(
      (call) =>
        publisherNameOf(call, aliases) === name && !admitted(file, source, call.getStart(), call),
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
