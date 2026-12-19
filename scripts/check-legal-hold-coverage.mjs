#!/usr/bin/env node

// A hold is a claim about paths nobody has written yet, so it is checked by
// enumeration: stores from the contract, reach from the foreign keys.

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { readForeignKeys } from './check-resource-metadata.mjs';
import { calleeName, gateCoverage, parseSource } from './lib/eval-safety-floor.mjs';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const CONTRACT_PATH = 'packages/contracts/types/src/resource-lifecycle.ts';
export const GATE_PATH = 'apps/web/lib/services/legal-hold-gate.ts';
export const MIGRATIONS_DIR = 'apps/web/db/neon';
export const BASELINE_PATH = 'scripts/check-legal-hold-coverage.baseline.json';
export const SOURCE_ROOTS = Object.freeze(['apps/web/app/', 'apps/web/lib/', 'packages/']);

// The predicate has to be INSIDE the statement that destroys. Importing the
// gate and deriving a list of held people first is the read-then-delete a hold
// placed mid-run beats, so it is not accepted here. An interpolation counts
// only when its value is built by one of the gate's predicate renderers, so a
// variable named like an exclusion is not one.
export const HOLD_PREDICATE_BUILDERS = Object.freeze([
  'legalHoldExclusion',
  'legalHoldPredicate',
  'projectContentHoldPredicate',
  'projectContentHoldFunctionSql',
]);

// The two paths that legitimately refuse before they start. Both ask an
// uncapped COUNT, so no workspace can outgrow the answer, and both abandon the
// whole erasure rather than narrowing it. Each counts only as an awaited call
// whose refusal leaves before the delete runs.
export const REFUSAL_SYMBOLS = Object.freeze([
  'isSubjectUnderLegalHold',
  'isOrganizationUnderActiveLegalHold',
]);

// A module that asks the contract whether its table is holdable and refuses to
// render a statement without the predicate, before it renders it, has
// answered as firmly.
export const RENDER_REFUSAL_SYMBOL = 'holdableResourceForTable';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx']);

function isNonProductionPath(relativePath) {
  return (
    /\.(test|spec|bench|stories)\.[cm]?tsx?$/.test(relativePath) ||
    /\.d\.ts$/.test(relativePath) ||
    /(^|\/)(__tests__|__mocks__|__fixtures__|tests|fixtures|e2e|node_modules|dist|build|\.next|\.turbo|coverage)\//.test(
      relativePath,
    )
  );
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');
}

function readSource(repoRoot, relativePath) {
  try {
    return readFileSync(path.join(repoRoot, relativePath), 'utf8');
  } catch {
    return null;
  }
}

export function repositoryFiles(repoRoot = REPO_ROOT) {
  const output = execFileSync(
    'git',
    ['-C', repoRoot, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );
  return [...new Set(output.split('\0').filter(Boolean))].sort();
}

/** The holdable stores, read from the contract rather than restated here. */
export function readHoldableResources(repoRoot = REPO_ROOT) {
  const source = readSource(repoRoot, CONTRACT_PATH);
  if (source === null) return [];
  const block = /HOLDABLE_RESOURCES:\s*readonly HoldableResource\[\]\s*=\s*\[([\s\S]*?)\n\];/.exec(
    source,
  );
  if (block === null) return [];
  const resources = [];
  for (const entry of block[1].split(/\}\s*,/)) {
    const type = /resourceType:\s*'([a-z_]+)'/.exec(entry);
    const table = /table:\s*'([a-z_]+)'/.exec(entry);
    if (type && table) resources.push({ resourceType: type[1], table: table[1] });
  }
  return resources;
}

// A store the migration lets a hold name and the contract does not declare is a
// hold over content no deletion path will ever check.
export function readHoldVocabulary(repoRoot = REPO_ROOT) {
  const vocabulary = new Set();
  let names = [];
  try {
    names = readdirSync(path.join(repoRoot, MIGRATIONS_DIR));
  } catch {
    return vocabulary;
  }
  for (const name of names.sort()) {
    if (!name.endsWith('.sql')) continue;
    const relativePath = `${MIGRATIONS_DIR}/${name}`;
    const source = readSource(repoRoot, relativePath);
    if (source === null) continue;
    const constraint = /resource_types\s*<@\s*array\[([^\]]*)\]/i.exec(source);
    if (constraint === null) continue;
    for (const match of constraint[1].matchAll(/'([a-z_]+)'/g)) vocabulary.add(match[1]);
  }
  return vocabulary;
}

// Holdable tables plus everything a cascading key reaches them from: a delete
// on a parent is a delete on the child, and the schema says which.
export function destructiveReach({ holdableTables, foreignKeys }) {
  const parents = new Map();
  for (const key of foreignKeys) {
    if (key.action !== 'cascade') continue;
    const entries = parents.get(key.child) ?? new Set();
    entries.add(key.parent);
    parents.set(key.child, entries);
  }

  const reach = new Map();
  for (const table of holdableTables) {
    const queue = [table];
    const seen = new Set([table]);
    while (queue.length > 0) {
      const current = queue.pop();
      const held = reach.get(current) ?? new Set();
      held.add(table);
      reach.set(current, held);
      for (const parent of parents.get(current) ?? []) {
        if (seen.has(parent)) continue;
        seen.add(parent);
        queue.push(parent);
      }
    }
  }
  return reach;
}

const DELETE_RE = /delete\s+from\s+(?:only\s+)?(?:public\s*\.\s*)?([a-z_][a-z0-9_]*)/gi;

// A DELETE aimed by a registry at run time, which the literal sweep above
// cannot see at all.
const INDIRECT_DELETE_RE = /delete\s+from\s+(?:only\s+)?(?:public\s*\.\s*)?(\$\{|["'`]\s*\+)/gi;

export const INDIRECT_TABLE = '<computed>';

function literalText(node) {
  if (ts.isNoSubstitutionTemplateLiteral(node) || ts.isStringLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.getText();
  return null;
}

function isDeleteLiteral(node) {
  const text = literalText(node);
  return text !== null && /delete\s+from/i.test(text);
}

function declarationFor(identifier) {
  const name = identifier.text;
  for (let scope = identifier.parent; scope; scope = scope.parent) {
    const statements =
      ts.isBlock(scope) || ts.isSourceFile(scope) || ts.isModuleBlock(scope)
        ? scope.statements
        : [];
    for (const statement of statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return statement;
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return declaration;
      }
    }
  }
  return null;
}

/** Whether an expression's value is rendered by the hold gate's predicate builders. */
export function derivesFromHoldBuilder(expression, seen = new Set()) {
  let derived = false;
  const visit = (node) => {
    if (derived) return;
    if (ts.isCallExpression(node)) {
      const name = calleeName(node);
      if (HOLD_PREDICATE_BUILDERS.includes(name ?? '')) {
        derived = true;
        return;
      }
      if (ts.isIdentifier(node.expression)) {
        const declared = declarationFor(node.expression);
        const fn =
          declared && ts.isFunctionDeclaration(declared)
            ? declared
            : declared?.initializer &&
                (ts.isArrowFunction(declared.initializer) ||
                  ts.isFunctionExpression(declared.initializer))
              ? declared.initializer
              : null;
        if (fn && !seen.has(fn)) {
          seen.add(fn);
          if (fn.body && !ts.isBlock(fn.body)) derived = derivesFromHoldBuilder(fn.body, seen);
          else if (fn.body) {
            const returns = [];
            const collect = (current) => {
              if (current !== fn.body && ts.isFunctionLike(current)) return;
              if (ts.isReturnStatement(current) && current.expression)
                returns.push(current.expression);
              ts.forEachChild(current, collect);
            };
            collect(fn.body);
            derived = returns.some((value) => derivesFromHoldBuilder(value, seen));
          }
          if (derived) return;
        }
      }
    }
    if (
      ts.isIdentifier(node) &&
      !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)
    ) {
      // A builder handed on as a value, as in `const render = negated ? a : b`.
      if (HOLD_PREDICATE_BUILDERS.includes(node.text)) {
        derived = true;
        return;
      }
      const declared = declarationFor(node);
      if (
        declared &&
        ts.isVariableDeclaration(declared) &&
        declared.initializer &&
        !seen.has(declared)
      ) {
        seen.add(declared);
        if (derivesFromHoldBuilder(declared.initializer, seen)) {
          derived = true;
          return;
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(expression);
  return derived;
}

// The excluding form of the predicate, by the names the gate gives it: the
// positive predicate (`isHeld`, `legalHoldPredicate`) keeps only held rows.
export const EXCLUDING_NAME = /(?:[Ee]xclusion|notHeld|notHeldById)/;

function unwrapped(expression) {
  let current = expression;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isAsExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

/**
 * Whether an operand is the predicate's own text: a name, a property read of one
 * (`exclusion.sql`), or a call to a builder or to a local function. A condition,
 * a string method (`.slice(0, 0)`), `.length` or any other expression that merely
 * mentions the name can drop or alter the predicate, so it is not the predicate.
 */
function isPredicateText(expression) {
  const current = unwrapped(expression);
  if (ts.isIdentifier(current)) return true;
  if (ts.isPropertyAccessExpression(current)) {
    return current.name.text !== 'length' && isPredicateText(current.expression);
  }
  if (ts.isCallExpression(current)) {
    const name = calleeName(current);
    return (
      HOLD_PREDICATE_BUILDERS.includes(name ?? '') ||
      (ts.isIdentifier(current.expression) && declarationFor(current.expression) !== null)
    );
  }
  return false;
}

// The rest of the SQL line before an operand: a `--` in it turns the predicate into a comment.
function sqlLineBefore(text) {
  return text.slice(text.lastIndexOf('\n') + 1);
}

/**
 * Whether a destructive literal carries the excluding hold predicate inside
 * it: an interpolation named as the exclusion whose value the gate rendered,
 * that is the predicate itself and does not sit after a `--` comment opener.
 */
function carriesPredicate(node) {
  const live = (expression, before) =>
    EXCLUDING_NAME.test(expression.getText()) &&
    isPredicateText(expression) &&
    derivesFromHoldBuilder(expression) &&
    !sqlLineBefore(before).includes('--');
  const whole = concatenationOf(node);
  if (whole !== node) {
    const operands = operandsOf(whole);
    let before = '';
    for (const operand of operands) {
      if (!ts.isStringLiteralLike(operand) && live(operand, before)) return true;
      before += ts.isStringLiteralLike(operand) ? operand.text : '?';
    }
    return false;
  }
  if (!ts.isTemplateExpression(node)) return false;
  let before = node.head.text;
  for (const span of node.templateSpans) {
    if (live(span.expression, before)) return true;
    before += '?' + span.literal.text;
  }
  return false;
}

function isPlus(node) {
  return ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken;
}

/** The whole `a + b + c` a literal is one operand of, or the literal itself. */
function concatenationOf(node) {
  let top = node;
  while (top.parent && (isPlus(top.parent) || ts.isParenthesizedExpression(top.parent))) {
    top = top.parent;
  }
  return top;
}

function operandsOf(node) {
  if (ts.isParenthesizedExpression(node)) return operandsOf(node.expression);
  if (isPlus(node)) return [...operandsOf(node.left), ...operandsOf(node.right)];
  return [node];
}

/**
 * A call to a refusal that nothing waits for: the verdict is a promise, so a
 * branch on `.held` reads undefined and never leaves. A call the function
 * returns or an arrow function yields hands the promise to a caller that can.
 */
function unawaitedRefusals(sourceFile) {
  // A local function that hands back the promise of a refusal is that refusal
  // for its callers: `const held = check(userId)` is as unawaited as the call.
  const names = new Set(REFUSAL_SYMBOLS);
  const returnedCalls = (fn) => {
    const found = [];
    const collect = (node) => {
      if (node !== fn && ts.isFunctionLike(node)) return;
      if (ts.isReturnStatement(node) && node.expression) found.push(node.expression);
      ts.forEachChild(node, collect);
    };
    collect(fn);
    if (fn.body && !ts.isBlock(fn.body)) found.push(fn.body);
    return found;
  };
  const locals = [];
  const gather = (node) => {
    if (ts.isFunctionDeclaration(node) && node.name) locals.push([node.name.text, node]);
    else if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
    ) {
      locals.push([node.name.text, node.initializer]);
    }
    ts.forEachChild(node, gather);
  };
  gather(sourceFile);
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, fn] of locals) {
      if (names.has(name)) continue;
      const wraps = returnedCalls(fn).some((expression) => {
        let current = expression;
        while (ts.isParenthesizedExpression(current) || ts.isAwaitExpression(current)) {
          current = current.expression;
        }
        // `const held = await check(id); return held;` hands back the same verdict.
        if (ts.isIdentifier(current)) {
          const declared = declarationFor(current);
          current = declared && ts.isVariableDeclaration(declared) ? declared.initializer : null;
          while (
            current &&
            (ts.isParenthesizedExpression(current) || ts.isAwaitExpression(current))
          ) {
            current = current.expression;
          }
        }
        return !!current && ts.isCallExpression(current) && names.has(calleeName(current) ?? '');
      });
      if (wraps) {
        names.add(name);
        grew = true;
      }
    }
  }

  const calls = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && names.has(calleeName(node) ?? '')) {
      let current = node;
      while (
        current.parent &&
        (ts.isParenthesizedExpression(current.parent) ||
          ts.isAsExpression(current.parent) ||
          ts.isNonNullExpression(current.parent) ||
          (ts.isPropertyAccessExpression(current.parent) &&
            current.parent.expression === current) ||
          (ts.isCallExpression(current.parent) && current.parent.expression === current))
      ) {
        current = current.parent;
      }
      const owner = current.parent;
      const handedOn =
        owner &&
        (ts.isAwaitExpression(owner) ||
          ts.isReturnStatement(owner) ||
          (ts.isArrowFunction(owner) && owner.body === current));
      if (!handedOn) calls.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return calls;
}

/**
 * A delete whose table is a module constant names that table, not every table
 * the module quotes: `delete from public.${PROFILE_TABLE}` deletes profiles.
 */
function resolvedTableText(node) {
  const text = literalText(node);
  if (!ts.isTemplateExpression(node)) return text;
  let rendered = node.head.text;
  for (const span of node.templateSpans) {
    let value = null;
    if (ts.isIdentifier(span.expression)) {
      const declared = declarationFor(span.expression);
      const constant =
        declared &&
        ts.isVariableDeclaration(declared) &&
        (declared.parent.flags & ts.NodeFlags.Const) !== 0 &&
        declared.initializer &&
        (ts.isStringLiteral(declared.initializer) ||
          ts.isNoSubstitutionTemplateLiteral(declared.initializer));
      if (constant) value = declared.initializer.text;
    }
    rendered += (value ?? '${' + span.expression.getText() + '}') + span.literal.text;
  }
  return rendered;
}

/**
 * `'delete from ' + table + ' where ...'`: the statement joined as text, with a
 * constant operand read as its value and any other operand left as `${...}`,
 * so the table is named, or computed, the way a template would have shown it.
 */
function resolvedConcatenation(node) {
  const whole = concatenationOf(node);
  if (whole === node) return null;
  return operandsOf(whole)
    .map((operand) => {
      if (ts.isStringLiteralLike(operand)) return operand.text;
      if (ts.isTemplateExpression(operand)) return resolvedTableText(operand);
      if (ts.isIdentifier(operand)) {
        const declared = declarationFor(operand);
        const initializer =
          declared && ts.isVariableDeclaration(declared) ? declared.initializer : null;
        if (
          initializer &&
          (declared.parent.flags & ts.NodeFlags.Const) !== 0 &&
          ts.isStringLiteralLike(initializer)
        ) {
          return initializer.text;
        }
      }
      return '${' + operand.getText() + '}';
    })
    .join('');
}

const sourceTexts = new Map();

/**
 * Whether a production module other than `relativePath` imports, re-exports or
 * reaches through a namespace an exported function called `name`. A module
 * that does may call it without the gate this module runs first.
 */
function namedElsewhere(repoRoot, files, relativePath, name) {
  return files.some((file) => {
    if (file === relativePath) return false;
    if (!SOURCE_ROOTS.some((root) => file.startsWith(root))) return false;
    if (!SOURCE_EXTENSIONS.has(path.extname(file)) || isNonProductionPath(file)) return false;
    const key = `${repoRoot}\0${file}`;
    if (!sourceTexts.has(key)) sourceTexts.set(key, readSource(repoRoot, file) ?? '');
    const text = sourceTexts.get(key);
    if (!text.includes(name)) return false;
    let reached = false;
    const visit = (node) => {
      if (reached) return;
      if (
        (ts.isImportSpecifier(node) || ts.isExportSpecifier(node)) &&
        (node.propertyName ?? node.name).text === name
      ) {
        reached = true;
        return;
      }
      if (ts.isPropertyAccessExpression(node) && node.name.text === name) {
        reached = true;
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(parseSource(text, file));
    return reached;
  });
}

/** Every destructive statement in production code, with the file that holds it. */
export function findDestructiveSites({ repoRoot = REPO_ROOT, files, reach }) {
  const sites = [];
  for (const relativePath of files) {
    if (!SOURCE_ROOTS.some((root) => relativePath.startsWith(root))) continue;
    if (!SOURCE_EXTENSIONS.has(path.extname(relativePath))) continue;
    if (isNonProductionPath(relativePath)) continue;
    if (relativePath === GATE_PATH) continue;
    const raw = readSource(repoRoot, relativePath);
    if (raw === null || !/delete\s+from/i.test(raw)) continue;
    const code = stripComments(raw);
    const sourceFile = parseSource(raw, relativePath);

    // A refusal that leaves before the delete runs, on every path to it.
    const { sites: refused } = gateCoverage(sourceFile, {
      gates: [...REFUSAL_SYMBOLS, RENDER_REFUSAL_SYMBOL],
      refusal: 'verdict',
      isWrite: isDeleteLiteral,
      calledElsewhere: (name) => namedElsewhere(repoRoot, files, relativePath, name),
    });
    // A refusal nobody awaits refuses nothing, and which delete it was meant
    // for cannot be told, so none of the module's deletes is credited to it.
    const refusalAwaited = unawaitedRefusals(sourceFile).length === 0;
    const refusedAt = new Map(refused.map((site) => [site.node, site.covered && refusalAwaited]));

    const destroyed = new Map();
    const record = (table, held, gated) => {
      const entry = destroyed.get(table) ?? { held: new Set(), gated: true };
      for (const name of held) entry.held.add(name);
      entry.gated = entry.gated && gated;
      destroyed.set(table, entry);
    };
    for (const node of refusedAt.keys()) {
      const text = resolvedConcatenation(node) ?? resolvedTableText(node);
      const gated = refusedAt.get(node) || carriesPredicate(node);
      for (const match of text.matchAll(DELETE_RE)) {
        const table = match[1].toLowerCase();
        const held = reach.get(table);
        if (held !== undefined) record(table, held, gated);
      }
      INDIRECT_DELETE_RE.lastIndex = 0;
      if (INDIRECT_DELETE_RE.test(text)) {
        INDIRECT_DELETE_RE.lastIndex = 0;
        // The registry aiming the statement is in the same module, as a list of
        // quoted table names, so the reach is what those names reach.
        const named = new Set();
        for (const match of code.matchAll(/['"`]([a-z_][a-z0-9_]*)['"`]/g)) {
          for (const held of reach.get(match[1]) ?? []) named.add(held);
        }
        if (named.size > 0) record(INDIRECT_TABLE, named, refusedAt.get(node));
      }
    }
    if (destroyed.size === 0) continue;

    for (const table of [...destroyed.keys()].sort()) {
      const entry = destroyed.get(table);
      sites.push({ file: relativePath, table, held: [...entry.held].sort(), gated: entry.gated });
    }
  }
  return sites;
}

export function loadBaseline(repoRoot = REPO_ROOT) {
  const raw = readSource(repoRoot, BASELINE_PATH);
  return raw === null ? { unguarded: [] } : JSON.parse(raw);
}

function checkVocabulary({ resources, vocabulary, errors }) {
  const declared = new Set(resources.map((entry) => entry.resourceType));
  if (vocabulary.size === 0) {
    errors.push(
      `${MIGRATIONS_DIR}: no migration constrains legal_holds.resource_types, so the guard is ` +
        'reading no vocabulary and a hold can name any store at all.',
    );
    return;
  }
  for (const type of vocabulary) {
    if (declared.has(type)) continue;
    errors.push(
      `${CONTRACT_PATH}: a hold may name "${type}" and HOLDABLE_RESOURCES does not declare it, so ` +
        'no deletion path knows which table that hold preserves.',
    );
  }
  for (const type of declared) {
    if (vocabulary.has(type)) continue;
    errors.push(
      `${CONTRACT_PATH}: declares holdable resource "${type}", which the legal_holds CHECK ` +
        'constraint refuses, so no hold can ever name it.',
    );
  }
}

function checkTablesExist({ resources, foreignKeys, errors }) {
  const known = new Set();
  for (const key of foreignKeys) {
    known.add(key.child);
    known.add(key.parent);
  }
  if (known.size === 0) return;
  for (const resource of resources) {
    if (known.has(resource.table)) continue;
    errors.push(
      `${CONTRACT_PATH}: "${resource.resourceType}" names table ${resource.table}, which no ` +
        'migration references. A hold over a table that does not exist preserves nothing.',
    );
  }
}

function checkSites({ sites, baseline, errors, known }) {
  const recorded = new Map(
    (baseline.unguarded ?? []).map((entry) => [`${entry.file}#${entry.table}`, entry]),
  );
  const seen = new Set();
  const unguarded = [];

  for (const site of sites) {
    if (site.gated) continue;
    const key = `${site.file}#${site.table}`;
    const entry = recorded.get(key);
    if (entry !== undefined) {
      seen.add(key);
      known.push(entry);
      continue;
    }
    unguarded.push(site);
  }

  for (const [key, entry] of recorded) {
    if (typeof entry.why !== 'string' || entry.why.trim().length === 0) {
      errors.push(`${BASELINE_PATH}: recorded gap ${key} carries no reason.`);
    }
    if (typeof entry.fix !== 'string' || entry.fix.trim().length === 0) {
      errors.push(`${BASELINE_PATH}: recorded gap ${key} does not say what would close it.`);
    }
    if (!seen.has(key)) {
      errors.push(
        `${BASELINE_PATH}: recorded gap ${key} no longer destroys a held store without checking. ` +
          'Delete it; this list only shrinks.',
      );
    }
  }

  return unguarded;
}

export const PREDICATE_SYMBOL = 'legalHoldPredicate';

/**
 * The body of the predicate alone. Read against the whole module, a scope
 * survives in a type alias long after the SQL has stopped matching on it.
 */
export function readPredicateSource(repoRoot = REPO_ROOT) {
  const source = readSource(repoRoot, GATE_PATH);
  if (source === null) return null;
  const start = source.indexOf(`export function ${PREDICATE_SYMBOL}(`);
  if (start === -1) return null;
  const end = source.indexOf('\nexport ', start + 1);
  return stripComments(source.slice(start, end === -1 ? source.length : end));
}

function checkGate({ repoRoot, resources, errors }) {
  const code = readPredicateSource(repoRoot);
  if (code === null) {
    errors.push(
      `${GATE_PATH}: no ${PREDICATE_SYMBOL} renders the hold predicate, so every caller is ` +
        'writing its own and the guard is reading nothing.',
    );
    return;
  }
  // The predicate is only a gate if it reads every shape a hold can take. A
  // scope it never names is a hold that preserves nobody while reading active.
  for (const scope of ['organization', 'member', 'custodian']) {
    if (code.includes(`'${scope}'`)) continue;
    errors.push(
      `${GATE_PATH}: the hold predicate never names the "${scope}" scope, so a hold placed that ` +
        'way excludes no row from any sweep.',
    );
  }
  if (!code.includes('legal_hold_custodians')) {
    errors.push(
      `${GATE_PATH}: the hold predicate never reads legal_hold_custodians, so a custodian-scoped ` +
        'hold preserves nobody.',
    );
  }
  if (!code.includes('released_at is null')) {
    errors.push(
      `${GATE_PATH}: the hold predicate does not restrict itself to active holds, so a released ` +
        'hold would keep preserving rows for ever.',
    );
  }
  if (resources.length > 0 && !code.includes('holdableResource')) {
    errors.push(
      `${GATE_PATH}: the gate does not read HOLDABLE_RESOURCES, so it can disagree with the ` +
        'contract about which table a hold names.',
    );
  }
}

export function checkLegalHoldCoverage(repoRoot = REPO_ROOT, options = {}) {
  const errors = [];
  const known = [];
  const files = options.files ?? repositoryFiles(repoRoot);
  const resources = readHoldableResources(repoRoot);
  const vocabulary = readHoldVocabulary(repoRoot);
  const foreignKeys = readForeignKeys(repoRoot);

  if (resources.length === 0) {
    errors.push(
      `${CONTRACT_PATH}: HOLDABLE_RESOURCES is empty or unreadable, so this guard enumerates ` +
        'nothing and every deletion path passes by default.',
    );
    return { errors, unguarded: [], known, report: { resources: 0, sites: 0, gated: 0, reach: 0 } };
  }

  checkVocabulary({ resources, vocabulary, errors });
  checkTablesExist({ resources, foreignKeys, errors });
  checkGate({ repoRoot, resources, errors });

  const reach = destructiveReach({
    holdableTables: resources.map((entry) => entry.table),
    foreignKeys,
  });
  const sites = findDestructiveSites({ repoRoot, files, reach });
  const unguarded = checkSites({ sites, baseline: loadBaseline(repoRoot), errors, known });

  return {
    errors,
    unguarded,
    known,
    report: {
      resources: resources.length,
      sites: sites.length,
      gated: sites.filter((site) => site.gated).length,
      reach: reach.size,
    },
  };
}

function main() {
  const { errors, unguarded, known, report } = checkLegalHoldCoverage(REPO_ROOT);

  // Recorded gaps are printed on every run, passing or failing. A defect a
  // guard knows about and never mentions is a defect nobody fixes.
  for (const entry of known) {
    console.warn(
      `check-legal-hold-coverage: ${entry.file} deletes ${entry.table} without checking holds. ` +
        `${entry.why} Fix: ${entry.fix}`,
    );
  }

  if (errors.length > 0 || unguarded.length > 0) {
    console.error('Legal hold coverage check failed:');
    for (const error of errors) console.error(`- ${error}`);
    for (const site of unguarded) {
      console.error(
        `- ${site.file}: deletes ${site.table}, which destroys held ${site.held.join(', ')} rows, ` +
          'and never asks whether a legal hold preserves them. Exclude them with ' +
          'legalHoldExclusion, or refuse the whole path the way account erasure does.',
      );
    }
    process.exit(1);
  }

  console.log(
    `check-legal-hold-coverage: OK (${report.resources} holdable stores, ${report.reach} tables ` +
      `whose deletion reaches one, ${report.gated} of ${report.sites} destructive sites gated, ` +
      `${known.length} recorded gap(s) awaiting a fix)`,
  );
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
