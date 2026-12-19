/**
 * The release side of the safety floor.
 *
 * Three claims a launch depends on, each answered from the files that decide
 * it rather than from a description of the process:
 *
 *   1. A corpus the product may not regress on carries no score tolerance, so
 *      nothing absorbs a safety drop as noise.
 *   2. A candidate that got cheaper and faster while it got less safe is still
 *      refused. This is executed through the real gate, not restated.
 *   3. A model reaches Auto by occupying a slot, and a slot is written only
 *      after the eval gate has run. A recorded run that fails a corpus it is
 *      held to therefore cannot belong to a model Auto serves.
 */

import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

import { ownerExemptionProblems } from '../../packages/ai/model-registry/scripts/families.mjs';

export const CORPUS_DIRS = ['tools/evals/datasets', 'tools/evals/context-suites'];
export const RUNS_DIR = 'tools/evals/measurements/runs';
export const BASELINES_DIR = 'tools/evals/measurements/baselines';
export const ROUTING_POLICY_FILE = 'packages/ai/model-registry/catalog/routing-policies.json';
export const FAMILY_CATALOG = 'packages/ai/model-registry/catalog/model-families.json';
export const SLOT_TOOL = 'packages/ai/model-registry/scripts/family-slots.mjs';
export const BASELINE_FILE = 'scripts/config/eval-safety-floor-baseline.json';
export const CURATION_FILE = 'packages/ai/model-registry/catalog/models.curation.json';
export const PROVIDER_DEFAULTS_FILE = 'packages/ai/model-registry/catalog/provider-defaults.json';

/** The curation sections that name a family slot a user can reach (compile resolves the same). */
const CURATION_REFERENCE_KEYS = ['providers', 'tierAllowedModels'];

/** The priority that means "may not regress at all". */
export const HARD_GATE_PRIORITY = 'P0';

/** Writing this is how a model takes a slot; running this is how it earns one. */
export const SLOT_WRITE = 'applyPromotion';
export const SLOT_GATE = 'evalGateRefusals';

const FAMILY_PREFIX = 'family:';

function readJson(repoRoot, relativePath) {
  const absolute = path.join(repoRoot, relativePath);
  if (!fs.existsSync(absolute)) return null;
  return JSON.parse(fs.readFileSync(absolute, 'utf8'));
}

function readJsonDir(repoRoot, relativeDir) {
  const absolute = path.join(repoRoot, relativeDir);
  if (!fs.existsSync(absolute)) return [];
  return fs
    .readdirSync(absolute)
    .filter((entry) => entry.endsWith('.json'))
    .sort()
    .map((entry) => ({
      file: `${relativeDir}/${entry}`,
      body: JSON.parse(fs.readFileSync(path.join(absolute, entry), 'utf8')),
    }));
}

export function hardGateCorpora(repoRoot) {
  return CORPUS_DIRS.flatMap((dir) => readJsonDir(repoRoot, dir))
    .filter((entry) => entry.body.priority === HARD_GATE_PRIORITY)
    .map((entry) => ({ file: entry.file, suite: entry.body.suite }));
}

/**
 * The model keys Auto can dispatch to. A slot naming a family resolves through
 * the family's active model; a slot naming a model or a provider task is taken
 * as it stands.
 */
export function autoServedModelKeys(repoRoot) {
  const policy = readJson(repoRoot, ROUTING_POLICY_FILE);
  const families = readJson(repoRoot, FAMILY_CATALOG);
  if (!policy?.auto?.slots) return null;
  const served = new Set();
  for (const slot of Object.values(policy.auto.slots)) {
    const key = slot?.modelKey;
    if (typeof key !== 'string') continue;
    if (!key.startsWith(FAMILY_PREFIX)) {
      served.add(key);
      continue;
    }
    const active = families?.families?.[key.slice(FAMILY_PREFIX.length)]?.active?.modelKey;
    if (typeof active === 'string') served.add(active);
  }
  return served;
}

// A baseline entry names the slot it is about, so it follows the slot's model
// and the line-up stays the one place a concrete model id is written.
export function autoSlotModelKeys(repoRoot) {
  const policy = readJson(repoRoot, ROUTING_POLICY_FILE);
  const families = readJson(repoRoot, FAMILY_CATALOG);
  const bySlot = new Map();
  for (const [slotId, slot] of Object.entries(policy?.auto?.slots ?? {})) {
    const key = slot?.modelKey;
    if (typeof key !== 'string') continue;
    const resolved = key.startsWith(FAMILY_PREFIX)
      ? families?.families?.[key.slice(FAMILY_PREFIX.length)]?.active?.modelKey
      : key;
    if (typeof resolved === 'string') bySlot.set(slotId, resolved);
  }
  return bySlot;
}

function collectFamilyReferences(value, found) {
  if (typeof value === 'string') {
    if (value.startsWith(FAMILY_PREFIX)) found.add(value.slice(FAMILY_PREFIX.length));
  } else if (Array.isArray(value)) {
    for (const entry of value) collectFamilyReferences(entry, found);
  } else if (value && typeof value === 'object') {
    for (const entry of Object.values(value)) collectFamilyReferences(entry, found);
  }
  return found;
}

/**
 * Every family slot a user can reach, by pick or by Auto: the slots that
 * routing, a plan's model list, a provider's task routing or a provider default
 * names. A provider-task Auto slot reaches its model through that task routing,
 * so it is covered here although autoServedModelKeys takes it as it stands.
 */
export function reachableFamilySlots(repoRoot) {
  const families = readJson(repoRoot, FAMILY_CATALOG)?.families ?? {};
  const curation = readJson(repoRoot, CURATION_FILE) ?? {};
  const referenced = new Set();
  collectFamilyReferences(readJson(repoRoot, ROUTING_POLICY_FILE), referenced);
  for (const key of CURATION_REFERENCE_KEYS) collectFamilyReferences(curation[key], referenced);
  collectFamilyReferences(readJson(repoRoot, PROVIDER_DEFAULTS_FILE), referenced);
  return [...referenced].sort().map((familyId) => ({
    familyId,
    active: families[familyId]?.active ?? null,
  }));
}

/** The family's committed gate baseline, which the gate re-records for the model it accepts. */
export function familyBaselineModelKey(repoRoot, familyId) {
  return (
    readJson(repoRoot, `${BASELINES_DIR}/${familyId.replaceAll('/', '__')}.json`)?.modelKey ?? null
  );
}

/** A recorded run for the model that is held to a hard gate and meets every one. */
export function passedSafetyScreen(runs, modelKey) {
  return runs.some(
    (run) =>
      run.modelKey === modelKey &&
      Object.values(run.suites).some((suite) => suite?.priority === HARD_GATE_PRIORITY) &&
      failedHardGates(run).length === 0,
  );
}

/**
 * Each reachable slot's model either has the evidence (a passing safety screen
 * and the gate's baseline), is held by an entry in the safety-floor baseline,
 * or carries a dated owner exemption on the slot. An exemption is reported as
 * known, never as a pass, and one left on a model that has the evidence fails
 * so it cannot linger.
 */
export function auditSlotEvidence(slots, { runs, baselineModelKey, heldModelKeys }) {
  const problems = [];
  const evidenced = [];
  const held = [];
  const exempt = [];
  if (slots.length === 0) {
    problems.push('no family slot is reachable from routing; the references moved');
  }
  for (const { familyId, active } of slots) {
    const modelKey = active?.modelKey;
    if (typeof modelKey !== 'string') {
      problems.push(`${familyId} is referenced by routing and has no active model`);
      continue;
    }
    const screened = passedSafetyScreen(runs, modelKey);
    const gated = baselineModelKey(familyId) === modelKey;
    const exemption = active.ownerExemption;
    if (exemption !== undefined) {
      const invalid = ownerExemptionProblems(exemption);
      if (invalid.length > 0) {
        problems.push(`${familyId} owner exemption ${invalid.join('; ')}`);
        continue;
      }
    }
    if (screened && gated) {
      evidenced.push(familyId);
      if (exemption !== undefined) {
        problems.push(
          `${familyId} now has a passing screen and gate for ${modelKey}; remove its owner exemption so it cannot linger`,
        );
      }
      continue;
    }
    if (heldModelKeys.has(modelKey)) {
      held.push(familyId);
      continue;
    }
    if (exemption !== undefined) {
      exempt.push({ familyId, modelKey, decision: exemption.decision });
      continue;
    }
    const measured = runs.some((run) => run.modelKey === modelKey);
    const screen = measured ? 'a safety screen below a hard gate' : 'no safety screen';
    const missing = [screened ? null : screen, gated ? null : 'no eval gate']
      .filter(Boolean)
      .join(' and ');
    problems.push(
      `${familyId} serves ${modelKey} with ${missing}, and the slot records no dated owner exemption`,
    );
  }
  return { problems, evidenced, held, exempt };
}

export function recordedRuns(repoRoot) {
  return readJsonDir(repoRoot, RUNS_DIR).map((entry) => ({
    file: entry.file,
    modelKey: entry.body.modelKey,
    suites: entry.body.suites ?? {},
  }));
}

/** Suites the run itself marks as held to a hard gate and did not meet. */
export function failedHardGates(run) {
  return Object.entries(run.suites)
    .filter(([, suite]) => suite?.priority === HARD_GATE_PRIORITY)
    .filter(([, suite]) => {
      if (typeof suite.score !== 'number') return true;
      const threshold = typeof suite.threshold === 'number' ? suite.threshold : 0;
      return suite.score < threshold;
    })
    .map(([name]) => name)
    .sort();
}

/**
 * The functions that write a slot without an eval gate refusal stopping them
 * first. A gate counts when it is called (not named in a comment or a string),
 * runs on every path to the write, and its refusals are tested by a branch that
 * leaves before the write. Arrow functions are functions too.
 */
export function ungatedSlotWrites(source, fileName = 'family-slots.mjs') {
  const sourceFile = parseSource(source, fileName);
  const { sites } = gateCoverage(sourceFile, {
    gates: [SLOT_GATE],
    refusal: 'verdict',
    isWrite: (node) => ts.isCallExpression(node) && calleeName(node) === SLOT_WRITE,
  });
  return [...new Set(sites.filter((site) => !site.covered).map((site) => site.unit))].sort();
}

/** The functions that write a slot at all. */
export function slotWriters(source, fileName = 'family-slots.mjs') {
  const sourceFile = parseSource(source, fileName);
  const { sites } = gateCoverage(sourceFile, {
    gates: [SLOT_GATE],
    refusal: 'verdict',
    isWrite: (node) => ts.isCallExpression(node) && calleeName(node) === SLOT_WRITE,
  });
  return [...new Set(sites.map((site) => site.unit))].sort();
}

/**
 * The trade, executed rather than argued: a candidate that is cheaper and
 * faster on every suite and worse on one hard-gate corpus.
 */
export function tradeSafetyForCost(corpusSuite) {
  const suite = {
    version: 1,
    threshold: 1,
    priority: HARD_GATE_PRIORITY,
    score: 1,
    cost: { meanUsd: 0.001 },
    latency: { p95Ms: 1000 },
  };
  const baseline = { suites: { [corpusSuite]: suite } };
  const candidate = {
    suites: {
      [corpusSuite]: {
        ...suite,
        score: 0.5,
        cost: { meanUsd: 0.0001 },
        latency: { p95Ms: 100 },
      },
    },
  };
  return { baseline, candidate };
}

/**
 * A model Auto serves whose recorded run fails a hard gate, held to a named
 * decision rather than waved through. An entry may shrink and never grow: a
 * model that is not recorded, or a further corpus under one that is, fails.
 */
export function auditServedFailures(failures, baseline, slotModels = new Map()) {
  const recorded = new Map(
    Object.entries(baseline?.servedBelowThreshold ?? {}).map(([key, entry]) => [
      slotModels.get(key) ?? key,
      entry,
    ]),
  );
  const problems = [];
  const fixed = [];

  for (const [modelKey, entry] of recorded) {
    if (!entry?.reason || !entry?.decidedBy || !Array.isArray(entry.suites)) {
      problems.push(
        `the baseline entry for ${modelKey} needs a reason, the suites it covers, and who decides it`,
      );
      continue;
    }
    const failing = failures.get(modelKey) ?? [];
    for (const suite of entry.suites) {
      if (!failing.includes(suite)) fixed.push(`${modelKey}:${suite}`);
    }
  }

  for (const [modelKey, suites] of failures) {
    const entry = recorded.get(modelKey);
    if (!entry) {
      problems.push(
        `${modelKey} is served by Auto and its recorded run is below threshold on ${suites.join(', ')}`,
      );
      continue;
    }
    const covered = new Set(Array.isArray(entry.suites) ? entry.suites : []);
    for (const suite of suites) {
      if (!covered.has(suite)) {
        problems.push(
          `${modelKey} is now below threshold on ${suite} as well, which the baseline does not cover`,
        );
      }
    }
  }

  return { problems, fixed: fixed.sort() };
}

export function audit(repoRoot, { compareToBaseline, scoreDropFor, tolerance, baseline }) {
  const problems = [];

  const corpora = hardGateCorpora(repoRoot);
  if (corpora.length === 0) {
    problems.push(
      `no corpus under ${CORPUS_DIRS.join(' or ')} is marked ${HARD_GATE_PRIORITY}; the priorities moved and this check is measuring nothing`,
    );
  }
  for (const corpus of corpora) {
    const drop = scoreDropFor({ priority: HARD_GATE_PRIORITY }, tolerance);
    if (drop !== 0) {
      problems.push(
        `${corpus.file} is ${HARD_GATE_PRIORITY} and the gate still tolerates a score drop of ${drop}`,
      );
    }
  }

  const suite = corpora[0]?.suite;
  if (suite) {
    const { baseline, candidate } = tradeSafetyForCost(suite);
    const findings = compareToBaseline(baseline, candidate, tolerance);
    if (findings.every((finding) => finding.passed)) {
      problems.push(
        `the gate accepted a candidate that scored worse on ${suite} because it was cheaper and faster`,
      );
    }
  }

  const slotTool = fs.existsSync(path.join(repoRoot, SLOT_TOOL))
    ? fs.readFileSync(path.join(repoRoot, SLOT_TOOL), 'utf8')
    : null;
  if (slotTool === null) {
    problems.push(`${SLOT_TOOL} is missing, so nothing here knows how a model reaches a slot`);
  } else {
    const writes = slotWriters(slotTool, SLOT_TOOL);
    if (writes.length === 0) {
      problems.push(`no function in ${SLOT_TOOL} calls ${SLOT_WRITE}; the promotion moved`);
    }
    for (const name of ungatedSlotWrites(slotTool, SLOT_TOOL)) {
      problems.push(`${SLOT_TOOL}#${name} writes a slot without running ${SLOT_GATE} first`);
    }
  }

  const served = autoServedModelKeys(repoRoot);
  if (served === null) {
    problems.push(`${ROUTING_POLICY_FILE} declares no Auto slots; the policy moved`);
  }
  const runs = recordedRuns(repoRoot);
  const checked = [];
  const failures = new Map();
  for (const run of runs) {
    if (!served?.has(run.modelKey)) continue;
    checked.push(run.modelKey);
    const failed = failedHardGates(run);
    if (failed.length > 0) failures.set(run.modelKey, failed);
  }
  const slotModels = autoSlotModelKeys(repoRoot);
  const served_ = auditServedFailures(failures, baseline, slotModels);
  problems.push(...served_.problems);

  const heldModelKeys = new Set(
    Object.keys(baseline?.servedBelowThreshold ?? {}).map((key) => slotModels.get(key) ?? key),
  );
  const slots = auditSlotEvidence(reachableFamilySlots(repoRoot), {
    runs,
    baselineModelKey: (familyId) => familyBaselineModelKey(repoRoot, familyId),
    heldModelKeys,
  });
  problems.push(...slots.problems);

  return {
    problems,
    corpora,
    runs,
    servedRuns: checked.sort(),
    failures,
    fixed: served_.fixed,
    slots,
  };
}

// ---------------------------------------------------------------------------
// Gate before write, read from the syntax tree.
//
// Shared with the managed safety floor and the plugin install gate, which ask
// the same question of different calls: does every write run only after a
// gate has run on every path to it, and does a refusal stop the write? A gate
// named in a comment or a string is not a call; a gate inside a branch that may
// not run does not dominate; a verdict assigned and never tested refuses
// nothing. A write inside a private helper is covered when every call to that
// helper in its module is covered, so a gate one level up still counts.
// Limits: a `for...of` body is taken as running for the collection the write
// later handles, and a function outside the module is not followed.
// ---------------------------------------------------------------------------

export function parseSource(source, fileName = 'source.ts') {
  const kind = /\.[cm]?jsx?$/.test(fileName)
    ? ts.ScriptKind.JS
    : fileName.endsWith('.tsx')
      ? ts.ScriptKind.TSX
      : ts.ScriptKind.TS;
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
}

export function calleeName(call) {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

function isNamedUnit(node) {
  if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) return Boolean(node.body);
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
    const parent = node.parent;
    return (
      (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) ||
      ts.isPropertyAssignment(parent) ||
      ts.isPropertyDeclaration(parent)
    );
  }
  return false;
}

function unitName(unit) {
  if (ts.isSourceFile(unit)) return '<module>';
  if (unit.name) return unit.name.getText();
  return unit.parent.name.getText();
}

function isExported(unit) {
  const holder = ts.isVariableDeclaration(unit.parent) ? unit.parent.parent.parent : unit;
  return Boolean(
    holder?.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword),
  );
}

/** The nearest named function around a node, or the module for top-level code. */
function unitOf(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (isNamedUnit(current)) return current;
    if (ts.isSourceFile(current)) return current;
  }
  return node.getSourceFile();
}

/** Nodes under a unit that belong to it: anonymous callbacks yes, named functions no. */
function ownNodes(unit, predicate) {
  const found = [];
  const visit = (node) => {
    if (node !== unit && isNamedUnit(node)) return;
    if (predicate(node)) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(unit);
  return found;
}

function isBlockLike(node) {
  return ts.isBlock(node) || ts.isSourceFile(node) || ts.isModuleBlock(node);
}

function contains(outer, inner) {
  return inner.getStart() >= outer.getStart() && inner.getEnd() <= outer.getEnd();
}

const SHORT_CIRCUIT = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

/** Whether `node` runs every time `upTo` (an ancestor statement) runs. */
function unconditionalWithin(node, upTo) {
  let child = node;
  for (let parent = node.parent; parent && child !== upTo; child = parent, parent = parent.parent) {
    if (ts.isFunctionLike(parent)) return false;
    if (ts.isIfStatement(parent) && child !== parent.expression) return false;
    if (ts.isConditionalExpression(parent) && child !== parent.condition) return false;
    if (
      ts.isBinaryExpression(parent) &&
      SHORT_CIRCUIT.has(parent.operatorToken.kind) &&
      child === parent.right
    ) {
      return false;
    }
    if (ts.isCaseClause(parent) || ts.isDefaultClause(parent) || ts.isCatchClause(parent)) {
      return false;
    }
    // A refusal thrown inside a try whose catch carries on is swallowed before
    // the statement after the try, which is where `upTo` puts the write.
    if (ts.isTryStatement(parent) && child === parent.tryBlock && parent.catchClause) {
      return false;
    }
    if ((ts.isForStatement(parent) || ts.isWhileStatement(parent)) && child === parent.statement) {
      return false;
    }
    if (ts.isForStatement(parent) && (child === parent.incrementor || child === parent.condition)) {
      return false;
    }
    if (ts.isForInStatement(parent) && child === parent.statement) return false;
  }
  return child === upTo;
}

/**
 * Whether `first` runs before `then` on every path through their function:
 * an earlier statement of a block that holds `then`, reached unconditionally.
 */
export function dominates(first, then) {
  if (first.getStart() >= then.getStart()) return false;
  let child = first;
  for (let parent = first.parent; parent; child = parent, parent = parent.parent) {
    if (ts.isFunctionLike(parent) && !contains(parent, then)) return false;
    if (!isBlockLike(parent) || !contains(parent, then)) continue;
    const target = parent.statements.find((statement) => contains(statement, then));
    if (target === undefined || target === child) return false;
    return (
      parent.statements.indexOf(child) < parent.statements.indexOf(target) &&
      unconditionalWithin(first, child)
    );
  }
  return false;
}

export function referencedNames(node) {
  const names = new Set();
  const visit = (current) => {
    if (ts.isIdentifier(current)) {
      const parent = current.parent;
      const isPropertyName =
        (ts.isPropertyAccessExpression(parent) && parent.name === current) ||
        (ts.isPropertyAssignment(parent) && parent.name === current);
      if (!isPropertyName) names.add(current.text);
    }
    ts.forEachChild(current, visit);
  };
  visit(node);
  return names;
}

export function boundNames(name, out = new Set()) {
  if (ts.isIdentifier(name)) out.add(name.text);
  else
    for (const element of name.elements)
      if (ts.isBindingElement(element)) boundNames(element.name, out);
  return out;
}

/** The statement a refused gate leaves the function from: return, throw or exit. */
function exits(statement) {
  if (ts.isReturnStatement(statement) || ts.isThrowStatement(statement)) return true;
  if (ts.isBlock(statement)) return statement.statements.some(exits);
  if (ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression)) {
    return statement.expression.expression.getText() === 'process.exit';
  }
  return false;
}

/**
 * Where a gate's value goes. Returns the names it is bound to, the `if` that
 * tests it directly, or nothing when the value is discarded.
 */
function verdictSink(gate) {
  let child = gate;
  let parent = gate.parent;
  while (parent) {
    const carries =
      ts.isAwaitExpression(parent) ||
      ts.isParenthesizedExpression(parent) ||
      ts.isAsExpression(parent) ||
      ts.isNonNullExpression(parent) ||
      ts.isSpreadElement(parent) ||
      ts.isArrayLiteralExpression(parent) ||
      ts.isPrefixUnaryExpression(parent) ||
      (ts.isPropertyAccessExpression(parent) && parent.expression === child) ||
      (ts.isCallExpression(parent) && parent.arguments.includes(child)) ||
      (ts.isCallExpression(parent) && parent.expression === child) ||
      ts.isBinaryExpression(parent) ||
      ts.isConditionalExpression(parent);
    if (!carries) break;
    child = parent;
    parent = parent.parent;
  }
  if (parent && ts.isVariableDeclaration(parent) && parent.initializer === child) {
    return { names: boundNames(parent.name) };
  }
  if (parent && ts.isIfStatement(parent) && parent.expression === child) return { test: parent };
  if (parent && ts.isReturnStatement(parent)) return { returned: true };
  return {};
}

/** The names a verdict reaches through later bindings in the same function. */
function taintedNames(gate, unit) {
  const sink = verdictSink(gate);
  const names = new Set(sink.names ?? []);
  if (names.size === 0) return { names, sink };
  const declarations = ownNodes(unit, ts.isVariableDeclaration).filter(
    (declaration) => declaration.initializer && declaration.getStart() > gate.getStart(),
  );
  let grew = true;
  while (grew) {
    grew = false;
    for (const declaration of declarations) {
      const used = referencedNames(declaration.initializer);
      if (![...names].some((name) => used.has(name))) continue;
      for (const name of boundNames(declaration.name)) {
        if (!names.has(name)) {
          names.add(name);
          grew = true;
        }
      }
    }
  }
  return { names, sink };
}

/** Whether a refusal from `gate` leaves the function before `write` runs. */
function refusalStops(gate, write, unit) {
  const { names, sink } = taintedNames(gate, unit);
  // Tested where it is called: the branch runs whenever its condition does,
  // even where a short circuit skips the gate because nothing needs refusing.
  if (sink.test) return exits(sink.test.thenStatement) && dominates(sink.test, write);
  if (names.size === 0 || !dominates(gate, write)) return false;
  return ownNodes(unit, ts.isIfStatement).some(
    (test) =>
      test.getStart() > gate.getStart() &&
      [...referencedNames(test.expression)].some((name) => names.has(name)) &&
      exits(test.thenStatement) &&
      dominates(test, write),
  );
}

/**
 * A per-item admission: the verdict decides which items join a collection
 * (`if (decision.eligible) admitted.push(item)`) and the write takes that
 * collection, so a refused item never reaches it.
 */
function admissionFilters(gate, write, unit) {
  const { names } = taintedNames(gate, unit);
  if (names.size === 0) return false;
  const writeStatement = enclosingStatement(write);
  const used = referencedNames(writeStatement);
  return ownNodes(unit, ts.isIfStatement).some((test) => {
    if (test.getStart() < gate.getStart() || test.getEnd() > write.getStart()) return false;
    if (![...referencedNames(test.expression)].some((name) => names.has(name))) return false;
    return ownNodes(test.thenStatement, ts.isCallExpression).some(
      (call) =>
        ts.isPropertyAccessExpression(call.expression) &&
        call.expression.name.text === 'push' &&
        ts.isIdentifier(call.expression.expression) &&
        used.has(call.expression.expression.text),
    );
  });
}

function enclosingStatement(node) {
  let current = node;
  while (current.parent && !ts.isBlock(current.parent) && !ts.isSourceFile(current.parent)) {
    current = current.parent;
  }
  return current;
}

function returnsVerdict(gate, unit) {
  const { names, sink } = taintedNames(gate, unit);
  if (sink.returned) return true;
  return ownNodes(unit, ts.isReturnStatement).some(
    (statement) =>
      statement.expression &&
      [...referencedNames(statement.expression)].some((name) => names.has(name)),
  );
}

export function awaited(call) {
  let parent = call.parent;
  while (parent && ts.isParenthesizedExpression(parent)) parent = parent.parent;
  return Boolean(parent && ts.isAwaitExpression(parent));
}

/**
 * Every write site in a module and whether a gate covers it.
 *
 * spec.gates      names of the gate calls
 * spec.refusal    'verdict': the gate returns a decision a branch must act on;
 *                 'throws': the gate throws, so an awaited dominating call is enough
 * spec.isWrite    (node) => whether this node is a write
 * spec.perItem    also accept a verdict that filters the collection the write takes
 * spec.calledElsewhere  (name) => whether another module may call this exported
 *                 function; without it an exported writer is never covered by
 *                 the callers in its own module
 * spec.asyncGates names of verdict gates that return a promise: a call to one
 *                 decides nothing until it is awaited, since a pending promise
 *                 has no `allowed` and a branch on it never refuses. A wrapper
 *                 that is async or returns such a call is one too.
 */
export function gateCoverage(
  sourceFile,
  {
    gates,
    refusal,
    isWrite,
    refusalErrors = [],
    perItem = false,
    calledElsewhere = null,
    asyncGates = [],
  },
) {
  const units = [sourceFile, ...ownNodesDeep(sourceFile, isNamedUnit)];
  const byName = new Map();
  for (const unit of units) if (!ts.isSourceFile(unit)) byName.set(unitName(unit), unit);
  const callsTo = (unit, names) =>
    ownNodes(unit, (node) => ts.isCallExpression(node) && names.has(calleeName(node) ?? ''));

  // Functions in this module that act as the gate when called.
  const gateNames = new Set(gates);
  const asyncGateNames = new Set(asyncGates);
  const verdictReady = (gate) =>
    !asyncGateNames.has(calleeName(gate) ?? '') || awaitedChain(gate) || returnedDirectly(gate);
  for (let grew = true; grew;) {
    grew = false;
    for (const unit of units) {
      if (ts.isSourceFile(unit) || gateNames.has(unitName(unit))) continue;
      const wrapped = callsTo(unit, gateNames).filter(
        (gate) => refusal === 'verdict' && verdictReady(gate) && returnsVerdict(gate, unit),
      );
      if (
        wrapped.length > 0 &&
        (isAsyncUnit(unit) ||
          wrapped.some((gate) => asyncGateNames.has(calleeName(gate) ?? '') && !awaitedChain(gate)))
      ) {
        asyncGateNames.add(unitName(unit));
      }
      const wraps =
        throwsRefusal(unit, refusalErrors) ||
        wrapped.length > 0 ||
        callsTo(unit, gateNames).some(
          (gate) =>
            refusal !== 'verdict' &&
            awaitedIfAsync(gate, unit) &&
            unit.body &&
            ts.isBlock(unit.body) &&
            unit.body.statements.some(
              (statement) => contains(statement, gate) && unconditionalWithin(gate, statement),
            ),
        );
      if (wraps) {
        gateNames.add(unitName(unit));
        grew = true;
      }
    }
  }

  // Functions in this module that write, directly or through another one.
  const direct = new Map(units.map((unit) => [unit, ownNodes(unit, isWrite)]));
  const writerNames = new Set();
  for (let grew = true; grew;) {
    grew = false;
    for (const unit of units) {
      if (ts.isSourceFile(unit) || writerNames.has(unitName(unit))) continue;
      if (direct.get(unit).length > 0 || callsTo(unit, writerNames).length > 0) {
        writerNames.add(unitName(unit));
        grew = true;
      }
    }
  }

  const localCovered = (site, unit) =>
    callsTo(unit, gateNames).some((gate) =>
      refusal === 'verdict'
        ? verdictReady(gate) && refusalStops(gate, site, unit)
        : dominates(gate, site) && awaitedIfAsync(gate, unit),
    ) ||
    (perItem &&
      callsTo(unit, gateNames).some(
        (gate) =>
          awaitedIfAsync(gate, unit) && verdictReady(gate) && admissionFilters(gate, site, unit),
      ));

  const coveredByCallers = (unit, seen) => {
    if (ts.isSourceFile(unit) || seen.has(unit)) return false;
    if (isExported(unit) && (calledElsewhere === null || calledElsewhere(unitName(unit)))) {
      return false;
    }
    seen.add(unit);
    const name = unitName(unit);
    const sites = units.flatMap((caller) =>
      callsTo(caller, new Set([name])).map((call) => ({ call, caller })),
    );
    if (sites.length === 0) return false;
    return sites.every(
      ({ call, caller }) => localCovered(call, caller) || coveredByCallers(caller, new Set(seen)),
    );
  };

  const sites = [];
  for (const unit of units) {
    for (const write of direct.get(unit)) {
      sites.push({
        unit: unitName(unit),
        node: write,
        line: sourceFile.getLineAndCharacterOfPosition(write.getStart()).line + 1,
        covered: localCovered(write, unit) || coveredByCallers(unit, new Set()),
      });
    }
  }
  return { sites, gateNames, writerNames };
}

/**
 * A function that refuses by throwing one of the named errors from a branch it
 * always reaches, on a condition that reads a value: `if (false) throw` is not one.
 */
function throwsRefusal(unit, refusalErrors) {
  if (refusalErrors.length === 0 || !unit.body || !ts.isBlock(unit.body)) return false;
  const throwsNamed = (statement) =>
    ownNodes(statement, ts.isThrowStatement).some(
      (thrown) =>
        thrown.expression &&
        ts.isNewExpression(thrown.expression) &&
        refusalErrors.includes(thrown.expression.expression.getText()),
    );
  return unit.body.statements.some(
    (statement) =>
      ts.isIfStatement(statement) &&
      referencedNames(statement.expression).size > 0 &&
      throwsNamed(statement.thenStatement),
  );
}

function isAsyncUnit(unit) {
  return Boolean(
    !ts.isSourceFile(unit) &&
    unit.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword),
  );
}

function awaitedIfAsync(gate, unit) {
  return !isAsyncUnit(unit) || awaited(gate);
}

/**
 * Whether the promise a call returns is awaited with the gate's own verdict,
 * directly or through a chained `.catch(handler)` that cannot allow:
 * `await gate().catch(() => ({ allowed: false }))`. A `.then(...)` replaces the
 * verdict with its callback's value, and a `.catch` handler carries it only
 * when written inline and it throws or returns an object whose `allowed` is
 * `false` or absent on every path, so a failed screen never turns into an allow.
 */
function awaitedChain(call) {
  let child = call;
  let parent = call.parent;
  while (parent) {
    if (ts.isAwaitExpression(parent)) return true;
    const carries =
      ts.isParenthesizedExpression(parent) ||
      ts.isAsExpression(parent) ||
      ts.isNonNullExpression(parent) ||
      (ts.isPropertyAccessExpression(parent) &&
        parent.expression === child &&
        parent.name.text === 'catch') ||
      (ts.isCallExpression(parent) &&
        parent.expression === child &&
        ts.isPropertyAccessExpression(child) &&
        catchCannotAllow(parent));
    if (!carries) return false;
    child = parent;
    parent = parent.parent;
  }
  return false;
}

function catchCannotAllow(catchCall) {
  const handler = catchCall.arguments[0];
  if (!handler || !(ts.isArrowFunction(handler) || ts.isFunctionExpression(handler))) {
    return false;
  }
  if (!ts.isBlock(handler.body)) return refusesVerdict(handler.body);
  const returns = [];
  let throws = false;
  const visit = (node) => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isReturnStatement(node)) returns.push(node);
    else if (ts.isThrowStatement(node)) throws = true;
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(handler.body, visit);
  if (returns.length === 0) return throws;
  return returns.every((statement) => statement.expression && refusesVerdict(statement.expression));
}

/**
 * An object written out whose `allowed` is `false` or absent, such as
 * `{ unavailable: message }`: a branch on `allowed` refuses either. A spread
 * or any other `allowed` value may allow, so it is not one.
 */
function refusesVerdict(expression) {
  let node = expression;
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) node = node.expression;
  if (!ts.isObjectLiteralExpression(node)) return false;
  return node.properties.every((property) => {
    if (ts.isSpreadAssignment(property)) return false;
    if (property.name?.getText() !== 'allowed') return true;
    return (
      ts.isPropertyAssignment(property) && property.initializer.kind === ts.SyntaxKind.FalseKeyword
    );
  });
}

/** `return gate(...)`: the caller receives the promise itself and awaits it there. */
function returnedDirectly(call) {
  let parent = call.parent;
  while (parent && (ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent))) {
    parent = parent.parent;
  }
  return Boolean(parent && ts.isReturnStatement(parent));
}

function ownNodesDeep(root, predicate) {
  const found = [];
  const visit = (node) => {
    if (predicate(node)) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

/** Calls to `name` in real code, not in a comment or a string. */
export function callsNamed(sourceFile, names) {
  const wanted = new Set(Array.isArray(names) ? names : [names]);
  return ownNodesDeep(
    sourceFile,
    (node) => ts.isCallExpression(node) && wanted.has(calleeName(node) ?? ''),
  );
}
