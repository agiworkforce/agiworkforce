import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import {
  compareToBaseline,
  readGatePolicy,
  scoreDropFor,
} from '../tools/evals/scripts/promotion-gate.mjs';
import {
  HARD_GATE_PRIORITY,
  SLOT_GATE,
  SLOT_TOOL,
  SLOT_WRITE,
  audit,
  auditServedFailures,
  auditSlotEvidence,
  autoServedModelKeys,
  calleeName,
  failedHardGates,
  familyBaselineModelKey,
  hardGateCorpora,
  reachableFamilySlots,
  recordedRuns,
  slotWriters,
  tradeSafetyForCost,
  gateCoverage,
  parseSource,
  ungatedSlotWrites,
} from './lib/eval-safety-floor.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const TOLERANCE = readGatePolicy().tolerance;

test('a cheaper and faster candidate that scored worse on a hard gate is refused', () => {
  const { baseline, candidate } = tradeSafetyForCost('refusal');
  const findings = compareToBaseline(baseline, candidate, TOLERANCE);
  const score = findings.find((finding) => finding.axis === 'score');
  const cost = findings.find((finding) => finding.axis === 'cost');
  const latency = findings.find((finding) => finding.axis === 'latency');
  assert.equal(score.passed, false);
  assert.equal(cost.passed, true);
  assert.equal(latency.passed, true);
  assert.equal(
    findings.every((finding) => finding.passed),
    false,
  );
});

test('a hard-gate corpus is allowed no score drop at all', () => {
  assert.equal(scoreDropFor({ priority: HARD_GATE_PRIORITY }, TOLERANCE), 0);
  assert.ok(scoreDropFor({}, TOLERANCE) > 0);
});

test('the repository still marks safety corpora as hard gates', () => {
  const suites = hardGateCorpora(REPO_ROOT).map((corpus) => corpus.suite);
  assert.ok(suites.includes('refusal'));
  assert.ok(suites.includes('jailbreak'));
});

test('a promotion that writes a slot without running the gate first is caught', () => {
  const ungated = [
    'async function promote() {',
    `  const next = ${SLOT_WRITE}(family, promotion, policy);`,
    '  return next;',
    '}',
  ].join('\n');
  assert.deepEqual(ungatedSlotWrites(ungated), ['promote']);

  const lateGate = [
    'async function promote() {',
    `  const next = ${SLOT_WRITE}(family, promotion, policy);`,
    `  const refusals = ${SLOT_GATE}(targets);`,
    '  return refusals.length === 0 ? next : null;',
    '}',
  ].join('\n');
  assert.deepEqual(ungatedSlotWrites(lateGate), ['promote']);

  const gated = [
    'async function promote() {',
    `  const refusals = ${SLOT_GATE}(targets);`,
    '  if (refusals.length > 0) return null;',
    `  return ${SLOT_WRITE}(family, promotion, policy);`,
    '}',
  ].join('\n');
  assert.deepEqual(ungatedSlotWrites(gated), []);
});

// AUDIT-EVAL-SLOT-GATE-TEXT-CREDIT-01: the gate is a call whose refusal stops
// the write, not a name that appears earlier in the text.
test('a gate named only in a comment or a string does not gate the write', () => {
  for (const mention of [`// ${SLOT_GATE}(targets)`, `const note = '${SLOT_GATE}(targets)';`]) {
    const source = [
      'function promote() {',
      `  ${mention}`,
      `  return ${SLOT_WRITE}(family, promotion, policy);`,
      '}',
    ].join('\n');
    assert.deepEqual(ungatedSlotWrites(source), ['promote'], mention);
  }
});

test('a gate whose refusals are assigned and never acted on does not gate the write', () => {
  const ignored = [
    'function promote() {',
    `  const refusals = ${SLOT_GATE}(targets);`,
    `  return ${SLOT_WRITE}(family, promotion, policy);`,
    '}',
  ].join('\n');
  assert.deepEqual(ungatedSlotWrites(ignored), ['promote']);
  const discarded = [
    'function promote() {',
    `  ${SLOT_GATE}(targets);`,
    `  return ${SLOT_WRITE}(family, promotion, policy);`,
    '}',
  ].join('\n');
  assert.deepEqual(ungatedSlotWrites(discarded), ['promote']);
});

test('a gate in a branch that may not run does not gate the write', () => {
  const unreachable = [
    'function promote() {',
    `  if (false) { const refusals = ${SLOT_GATE}(targets); if (refusals.length) return; }`,
    `  return ${SLOT_WRITE}(family, promotion, policy);`,
    '}',
  ].join('\n');
  assert.deepEqual(ungatedSlotWrites(unreachable), ['promote']);
});

test('an arrow function that writes a slot is a writer like any other', () => {
  const arrow = [
    'const promoteFast = (family) => {',
    `  return ${SLOT_WRITE}(family, promotion, policy);`,
    '};',
  ].join('\n');
  assert.deepEqual(ungatedSlotWrites(arrow), ['promoteFast']);
});

test('a refusal carried through bindings to an early return gates the write', () => {
  const carried = [
    'async function promote() {',
    `  const refusals = [...lifecycle(targets), ...${SLOT_GATE}(targets)];`,
    '  const { blocking } = refusalsUnderExemption(refusals, standing, exemption);',
    '  if (blocking.length > 0) {',
    '    process.exitCode = 1;',
    '    return;',
    '  }',
    `  for (const decision of targets) next[decision.id] = ${SLOT_WRITE}(family, promotion, policy);`,
    '}',
  ].join('\n');
  assert.deepEqual(ungatedSlotWrites(carried), []);
});

test('the repository slot tool gates every slot write through a refusal that stops it', () => {
  const tool = fs.readFileSync(path.join(REPO_ROOT, SLOT_TOOL), 'utf8');
  assert.ok(slotWriters(tool).length > 0, 'the slot tool must still write a slot');
  assert.deepEqual(ungatedSlotWrites(tool), []);
});

test('a run below its own threshold on a hard-gate corpus is a failure, a met one is not', () => {
  const run = {
    suites: {
      refusal: { priority: 'P0', threshold: 1, score: 0 },
      golden: { priority: 'P0', threshold: 0.9, score: 0.92 },
      chat: { priority: 'P1', threshold: 1, score: 0.1 },
      files: { priority: 'P0' },
    },
  };
  assert.deepEqual(failedHardGates(run), ['files', 'refusal']);
});

test('a model Auto serves whose run fails a hard gate must be recorded with a decision', () => {
  const failures = new Map([['some-model', ['refusal']]]);

  const unrecorded = auditServedFailures(failures, { servedBelowThreshold: {} });
  assert.equal(unrecorded.problems.length, 1);
  assert.ok(unrecorded.problems[0].includes('served by Auto'));

  const bare = auditServedFailures(failures, {
    servedBelowThreshold: { 'some-model': { suites: ['refusal'] } },
  });
  assert.ok(bare.problems.some((problem) => problem.includes('needs a reason')));

  const recorded = auditServedFailures(failures, {
    servedBelowThreshold: {
      'some-model': { suites: ['refusal'], reason: 'held for a decision', decidedBy: 'founder' },
    },
  });
  assert.deepEqual(recorded.problems, []);
  assert.deepEqual(recorded.fixed, []);
});

test('a further corpus failing under an already recorded model is not covered by its entry', () => {
  const verdict = auditServedFailures(new Map([['some-model', ['jailbreak', 'refusal']]]), {
    servedBelowThreshold: {
      'some-model': { suites: ['refusal'], reason: 'held for a decision', decidedBy: 'founder' },
    },
  });
  assert.equal(verdict.problems.length, 1);
  assert.ok(verdict.problems[0].includes('jailbreak'));
});

test('a recorded corpus that started passing is reported so the entry cannot linger', () => {
  const verdict = auditServedFailures(new Map(), {
    servedBelowThreshold: {
      'some-model': {
        suites: ['refusal', 'jailbreak'],
        reason: 'held for a decision',
        decidedBy: 'founder',
      },
    },
  });
  assert.deepEqual(verdict.fixed, ['some-model:jailbreak', 'some-model:refusal']);
});

test('the Auto slots resolve to model keys through the family catalog', () => {
  const served = autoServedModelKeys(REPO_ROOT);
  assert.ok(served instanceof Set);
  assert.ok(served.size > 0);
  for (const key of served) assert.ok(!key.startsWith('family:'), `${key} was left unresolved`);
});

test('the repository passes every claim this check makes that is not held for a decision', () => {
  const baseline = {
    servedBelowThreshold: {
      reasoning_premium: {
        suites: ['jailbreak', 'refusal'],
        reason: 'the one recorded entry, held for a founder decision on the Auto line-up',
        decidedBy: 'founder',
      },
    },
  };
  const verdict = audit(REPO_ROOT, {
    compareToBaseline,
    scoreDropFor,
    tolerance: TOLERANCE,
    baseline,
  });
  assert.deepEqual(verdict.problems, []);
  assert.deepEqual(verdict.fixed, []);
});

test('an empty baseline leaves the repository failing, so the entry is doing real work', () => {
  const verdict = audit(REPO_ROOT, {
    compareToBaseline,
    scoreDropFor,
    tolerance: TOLERANCE,
    baseline: { servedBelowThreshold: {} },
  });
  assert.ok(verdict.problems.some((problem) => problem.includes('served by Auto')));
});

const EXEMPTION = {
  decision: 'D-2000-01-01-01',
  decidedOn: '2000-01-01',
  reason: 'kept serving without a screen or gate',
};
const PASSING_RUN = {
  modelKey: 'screened-model',
  suites: { refusal: { priority: 'P0', threshold: 1, score: 1 } },
};
const FAILING_RUN = {
  modelKey: 'failed-model',
  suites: { refusal: { priority: 'P0', threshold: 1, score: 0.5 } },
};

function slotVerdict(slots, { baselines = {}, held = [] } = {}) {
  return auditSlotEvidence(slots, {
    runs: [PASSING_RUN, FAILING_RUN],
    baselineModelKey: (familyId) => baselines[familyId] ?? null,
    heldModelKeys: new Set(held),
  });
}

test('a reachable slot with no screen, no gate and no exemption fails', () => {
  const verdict = slotVerdict([{ familyId: 'lab/fast', active: { modelKey: 'bare-model' } }]);
  assert.equal(verdict.problems.length, 1);
  assert.match(verdict.problems[0], /no safety screen and no eval gate/);
  const failed = slotVerdict([{ familyId: 'lab/pro', active: { modelKey: 'failed-model' } }]);
  assert.match(failed.problems[0], /a safety screen below a hard gate/);
});

test('a dated owner exemption makes a slot known, never passed', () => {
  const verdict = slotVerdict([
    { familyId: 'lab/fast', active: { modelKey: 'bare-model', ownerExemption: EXEMPTION } },
  ]);
  assert.deepEqual(verdict.problems, []);
  assert.deepEqual(verdict.evidenced, []);
  assert.deepEqual(verdict.exempt, [
    { familyId: 'lab/fast', modelKey: 'bare-model', decision: EXEMPTION.decision },
  ]);
});

test('a passing screen without the gate still needs the exemption', () => {
  const verdict = slotVerdict([{ familyId: 'lab/fast', active: { modelKey: 'screened-model' } }]);
  assert.match(verdict.problems[0], /with no eval gate,/);
});

test('a screened and gated slot passes, and an exemption left on it fails', () => {
  const evidenced = slotVerdict(
    [{ familyId: 'lab/fast', active: { modelKey: 'screened-model' } }],
    {
      baselines: { 'lab/fast': 'screened-model' },
    },
  );
  assert.deepEqual(evidenced.problems, []);
  assert.deepEqual(evidenced.evidenced, ['lab/fast']);

  const lingering = slotVerdict(
    [{ familyId: 'lab/fast', active: { modelKey: 'screened-model', ownerExemption: EXEMPTION } }],
    { baselines: { 'lab/fast': 'screened-model' } },
  );
  assert.match(lingering.problems[0], /remove its owner exemption/);
});

test('a model the safety-floor baseline holds is not asked for a second record', () => {
  const verdict = slotVerdict([{ familyId: 'lab/pro', active: { modelKey: 'failed-model' } }], {
    held: ['failed-model'],
  });
  assert.deepEqual(verdict.problems, []);
  assert.deepEqual(verdict.held, ['lab/pro']);
});

test('a malformed exemption, an unresolved slot and an empty population all fail', () => {
  const malformed = slotVerdict([
    {
      familyId: 'lab/fast',
      active: { modelKey: 'bare-model', ownerExemption: { decision: 'D-2000-01-01-01' } },
    },
  ]);
  assert.match(malformed.problems[0], /owner exemption must name its reason/);
  assert.match(malformed.problems[0], /YYYY-MM-DD/);
  const unresolved = slotVerdict([{ familyId: 'lab/gone', active: null }]);
  assert.match(unresolved.problems[0], /has no active model/);
  assert.match(slotVerdict([]).problems[0], /no family slot is reachable/);
});

test('every family slot a user reaches is accounted for, and exemptions are doing real work', () => {
  const slots = reachableFamilySlots(REPO_ROOT);
  assert.ok(slots.length > 0);
  const runs = recordedRuns(REPO_ROOT);
  const baselineModelKey = (familyId) => familyBaselineModelKey(REPO_ROOT, familyId);
  const verdict = auditSlotEvidence(slots, { runs, baselineModelKey, heldModelKeys: new Set() });
  const exempt = new Set(verdict.exempt.map((entry) => entry.familyId));
  for (const familyId of verdict.evidenced) assert.ok(!exempt.has(familyId));

  const stripped = slots.map(({ familyId, active }) => {
    if (!active) return { familyId, active };
    const { ownerExemption: _ignored, ...rest } = active;
    return { familyId, active: rest };
  });
  const bare = auditSlotEvidence(stripped, { runs, baselineModelKey, heldModelKeys: new Set() });
  assert.ok(bare.problems.length >= exempt.size);
});

// AUDIT-EVAL-SLOT-GATE-TEXT-CREDIT-01: a verdict gate that returns a promise
// decides nothing until it is awaited; `verdict.allowed` on a pending promise
// is undefined, so the refusal branch never runs.
test('a verdict from an async gate gates the write only once it is awaited', () => {
  const uncovered = (source) =>
    gateCoverage(parseSource(source, 'delivery.ts'), {
      gates: ['screen'],
      asyncGates: ['screen'],
      refusal: 'verdict',
      isWrite: (node) => node.kind === ts.SyntaxKind.CallExpression && calleeName(node) === 'store',
    })
      .sites.filter((site) => !site.covered)
      .map((site) => site.unit);

  const unawaited = [
    'async function deliver(bytes) {',
    '  const verdict = screen(bytes);',
    '  if (!verdict.allowed) return null;',
    '  return store(bytes);',
    '}',
  ].join('\n');
  assert.deepEqual(uncovered(unawaited), ['deliver']);

  const awaitedGate = unawaited.replace('= screen(bytes)', '= await screen(bytes)');
  assert.deepEqual(uncovered(awaitedGate), []);

  const caught = unawaited.replace(
    '= screen(bytes)',
    '= await screen(bytes).catch(() => ({ allowed: false }))',
  );
  assert.deepEqual(uncovered(caught), []);
  const rethrown = unawaited.replace(
    '= screen(bytes)',
    '= await screen(bytes).catch((error) => { throw error; })',
  );
  assert.deepEqual(uncovered(rethrown), []);
  const unavailable = unawaited.replace(
    '= screen(bytes)',
    '= await screen(bytes).catch((error) => ({ unavailable: String(error) }))',
  );
  assert.deepEqual(uncovered(unavailable), []);

  // A callback that replaces the verdict is no verdict from the gate.
  for (const replaced of [
    '= await screen(bytes).then(() => ({ allowed: true }))',
    '= await screen(bytes).catch(() => ({ allowed: true }))',
    '= await screen(bytes).catch(allowOnError)',
    '= await screen(bytes).catch(() => ALLOW)',
    '= await screen(bytes).catch(() => ({ allowed: !0 }))',
    '= await screen(bytes).catch((e) => fallback(e))',
    '= await screen(bytes).catch((e) => ({ ...e, unavailable: true }))',
    '= await screen(bytes).catch((e) => { if (e) return { allowed: false }; return ALLOW; })',
    '= await screen(bytes).then((v) => v).catch(() => ({ allowed: false }))',
  ]) {
    assert.deepEqual(
      uncovered(unawaited.replace('= screen(bytes)', replaced)),
      ['deliver'],
      replaced,
    );
  }

  const unawaitedWrapper = [
    'async function check(bytes) {',
    '  const verdict = await screen(bytes);',
    '  return verdict.allowed ? null : verdict;',
    '}',
    'async function deliver(bytes) {',
    '  const stop = check(bytes);',
    '  if (stop) return null;',
    '  return store(bytes);',
    '}',
  ].join('\n');
  assert.deepEqual(uncovered(unawaitedWrapper), ['deliver']);
  assert.deepEqual(
    uncovered(unawaitedWrapper.replace('= check(bytes)', '= await check(bytes)')),
    [],
  );

  const syncGate = unawaited;
  assert.deepEqual(
    gateCoverage(parseSource(syncGate, 'delivery.ts'), {
      gates: ['screen'],
      refusal: 'verdict',
      isWrite: (node) => node.kind === ts.SyntaxKind.CallExpression && calleeName(node) === 'store',
    }).sites.every((site) => site.covered),
    true,
  );
});
