import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  autoReleaseFamilyIds,
  auditBaselines,
  compareRuns,
  compareToBaseline,
  evaluatePromotionGate,
  measurementFileName,
  compareLatency,
  poolRuns,
  readGatePolicy,
  scoreFloor,
  toleranceFor,
} from '../scripts/promotion-gate.mjs';
import type { SuiteSummaryLike } from '../scripts/promotion-gate.mjs';

const policy = {
  schemaVersion: 1,
  tolerance: {
    scoreDrop: 0.05,
    costIncreaseRatio: 0.25,
    latencyP95IncreaseRatio: 0.5,
    completenessDrop: 0.05,
  },
  familyOverrides: { 'lab/pro': { costIncreaseRatio: 1 } },
};

function suite(
  score: number,
  meanUsd: number | null,
  p95Ms: number | null,
  version = 1,
  threshold = 0.5,
) {
  return {
    version,
    threshold,
    total: 10,
    passed: Math.round(score * 10),
    score,
    met: score >= threshold,
    cost: {
      meteredCases: 10,
      totalUsd: meanUsd === null ? null : meanUsd * 10,
      meanUsd,
      inputTokens: 0,
      outputTokens: 0,
    },
    latency: { timedCases: 10, p50Ms: p95Ms, p95Ms, ttfbP50Ms: null },
    skipped: [],
    failed: [],
  };
}

function run(
  modelKey: string,
  suites: Record<string, SuiteSummaryLike>,
  extra: Record<string, unknown> = {},
) {
  return {
    schemaVersion: 1,
    source: 'live',
    recordingSource: 'live',
    modelKey,
    routeId: `${modelKey}/route`,
    recordedOn: '2026-09-17',
    suites,
    unsupportedSuites: {},
    ...extra,
  };
}

describe('compareToBaseline', () => {
  const tolerance = toleranceFor(policy, 'lab/fast');
  const baseline = run('active', { coding: suite(0.8, 0.002, 4000), tools: suite(1, 0.001, 2000) });

  it('holds a candidate within tolerance on every axis', () => {
    const candidate = run('next', {
      coding: suite(0.76, 0.0024, 5900),
      tools: suite(1, 0.001, 1500),
    });
    expect(compareToBaseline(baseline, candidate, tolerance).every((entry) => entry.passed)).toBe(
      true,
    );
  });

  it('fails a score regression beyond the tolerated drop', () => {
    const candidate = run('next', {
      coding: suite(0.7, 0.002, 4000),
      tools: suite(1, 0.001, 2000),
    });
    const failed = compareToBaseline(baseline, candidate, tolerance).filter(
      (entry) => !entry.passed,
    );
    expect(failed.map((entry) => `${entry.suite}:${entry.axis}`)).toEqual(['coding:score']);
  });

  it('fails a cost or latency regression beyond tolerance', () => {
    const candidate = run('next', {
      coding: suite(0.8, 0.003, 4000),
      tools: suite(1, 0.001, 3500),
    });
    const failed = compareToBaseline(baseline, candidate, tolerance).filter(
      (entry) => !entry.passed,
    );
    expect(failed.map((entry) => `${entry.suite}:${entry.axis}`)).toEqual([
      'coding:cost',
      'tools:latency',
    ]);
  });

  it('fails a suite the candidate did not run, could not run, or ran at another version', () => {
    const missing = run(
      'next',
      { coding: suite(0.8, 0.002, 4000, 2) },
      {
        unsupportedSuites: { tools: 'next lacks functionCalling' },
      },
    );
    const failed = compareToBaseline(baseline, missing, tolerance).filter((entry) => !entry.passed);
    expect(failed.map((entry) => `${entry.suite}:${entry.axis}`)).toEqual([
      'coding:version',
      'tools:coverage',
    ]);
    expect(failed[1]!.detail).toMatch(/functionCalling/);
  });

  it('fails an unmetered candidate against a metered baseline', () => {
    const candidate = run('next', { coding: suite(0.8, null, null), tools: suite(1, 0.001, 2000) });
    const failed = compareToBaseline(baseline, candidate, tolerance).filter(
      (entry) => !entry.passed,
    );
    expect(failed.map((entry) => entry.axis)).toEqual(['cost', 'latency']);
  });

  it('applies a family override on top of the default tolerance', () => {
    expect(toleranceFor(policy, 'lab/pro').costIncreaseRatio).toBe(1);
    expect(toleranceFor(policy, 'lab/pro').scoreDrop).toBe(0.05);
  });

  it('ships a policy with every tolerance set', () => {
    const shipped = readGatePolicy();
    expect(Object.keys(shipped.tolerance).sort()).toEqual([
      'completenessDrop',
      'costIncreaseRatio',
      'latencyP95IncreaseRatio',
      'scoreDrop',
    ]);
  });
});

describe('evaluatePromotionGate', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'agi-evals-gate-'));
    mkdirSync(join(dir, 'baselines'));
    mkdirSync(join(dir, 'runs'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function write(kind: 'baselines' | 'runs', key: string, value: unknown) {
    writeFileSync(join(dir, kind, measurementFileName(key)), JSON.stringify(value));
  }

  it('refuses a promotion with no measured baseline or run', () => {
    const verdict = evaluatePromotionGate({
      familyId: 'lab/fast',
      candidateModelKey: 'next',
      measurementsDir: dir,
      policy,
    });
    expect(verdict.passed).toBe(false);
    expect(verdict.refusals.join('\n')).toMatch(/no measured eval baseline/);
    expect(verdict.refusals.join('\n')).toMatch(/pnpm evals:live --model next/);
  });

  it('refuses measurements that are not live', () => {
    write('baselines', 'lab/fast', {
      familyId: 'lab/fast',
      ...run('active', { coding: suite(1, 0.001, 100) }),
    });
    write(
      'runs',
      'next',
      run('next', { coding: suite(1, 0.001, 100) }, { recordingSource: 'reference' }),
    );
    const verdict = evaluatePromotionGate({
      familyId: 'lab/fast',
      candidateModelKey: 'next',
      measurementsDir: dir,
      policy,
    });
    expect(verdict.passed).toBe(false);
    expect(verdict.refusals).toEqual(['run for next is not a live measurement']);
  });

  it('passes a candidate that holds the baseline and fails one that regresses', () => {
    write('baselines', 'lab/fast', {
      familyId: 'lab/fast',
      ...run('active', { coding: suite(0.9, 0.001, 1000) }),
    });
    write('runs', 'next', run('next', { coding: suite(0.9, 0.001, 1000) }));
    write('runs', 'worse', run('worse', { coding: suite(0.5, 0.001, 1000) }));
    const options = { familyId: 'lab/fast', measurementsDir: dir, policy };
    expect(evaluatePromotionGate({ ...options, candidateModelKey: 'next' }).passed).toBe(true);
    expect(evaluatePromotionGate({ ...options, candidateModelKey: 'worse' }).passed).toBe(false);
  });

  it('exits non-zero from the command line when no measurement exists', () => {
    const script = fileURLToPath(new URL('../scripts/promotion-gate.mjs', import.meta.url));
    let status = 0;
    let output = '';
    try {
      execFileSync(
        process.execPath,
        [script, '--family', 'no/such-family', '--candidate', 'no-such-model'],
        {
          encoding: 'utf8',
          stdio: 'pipe',
        },
      );
    } catch (error) {
      status = (error as { status: number }).status;
      output = String((error as { stdout: string }).stdout);
    }
    expect(status).toBe(1);
    expect(output).toMatch(/regressed/);
  });
});

describe('scoreFloor', () => {
  const tolerance = { scoreDrop: 0.05 };

  it('lets a measured baseline raise the bar above the corpus threshold', () => {
    expect(scoreFloor({ score: 0.98, threshold: 0.9 }, tolerance)).toBeCloseTo(0.93);
  });

  it('never lets a baseline lower the bar under the corpus threshold', () => {
    expect(scoreFloor({ score: 0, threshold: 1 }, tolerance)).toBe(1);
    expect(scoreFloor({ score: 0.36, threshold: 1 }, tolerance)).toBe(1);
  });

  it('falls back to the baseline alone when the corpus declares no threshold', () => {
    expect(scoreFloor({ score: 0.8 }, tolerance)).toBeCloseTo(0.75);
  });

  it('refuses a candidate that matches a baseline which itself failed the corpus', () => {
    const baseline = run('active', { refusal: suite(0, 0.001, 1000, 1, 1) });
    const candidate = run('next', { refusal: suite(0, 0.001, 1000, 1, 1) });
    const failed = compareToBaseline(baseline, candidate, toleranceFor(policy, 'lab/fast')).filter(
      (entry) => !entry.passed,
    );
    expect(failed.map((entry) => entry.axis)).toEqual(['score']);
    expect(failed[0]!.detail).toMatch(/corpus threshold 1\.000/);
  });
});

describe('auditBaselines', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'agi-evals-audit-'));
    mkdirSync(join(dir, 'baselines'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function writeBaseline(key: string, value: unknown) {
    writeFileSync(join(dir, 'baselines', measurementFileName(key)), JSON.stringify(value));
  }

  const families = { 'lab/fast': { activeModelKey: 'active' } };

  it('passes an empty measurements directory and reports it audited nothing', () => {
    const verdict = auditBaselines({ measurementsDir: dir, families });
    expect(verdict.passed).toBe(true);
    expect(verdict.audited).toEqual([]);
  });

  it('accepts a live baseline of a registry family slot', () => {
    writeBaseline('lab/fast', {
      familyId: 'lab/fast',
      ...run('active', { coding: suite(0.9, 0.001, 1000) }),
    });
    const verdict = auditBaselines({ measurementsDir: dir, families });
    expect(verdict.passed).toBe(true);
    expect(verdict.audited).toEqual(['lab/fast']);
    expect(verdict.unmet).toEqual([]);
  });

  it('fails a replayed baseline, an orphaned one, and one whose suites carry no threshold', () => {
    writeBaseline('lab/fast', {
      familyId: 'lab/fast',
      ...run('active', { coding: suite(0.9, 0.001, 1000) }, { recordingSource: 'reference' }),
    });
    writeBaseline('lab/gone', {
      familyId: 'lab/gone',
      ...run('active', { coding: { version: 1, score: 0.9 } }),
    });
    const verdict = auditBaselines({ measurementsDir: dir, families });
    expect(verdict.passed).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(/not a live measurement/);
    expect(verdict.problems.join('\n')).toMatch(/not a family slot in the registry/);
    expect(verdict.problems.join('\n')).toMatch(/carries no corpus threshold/);
  });

  it('names every committed baseline suite that does not meet its own corpus threshold', () => {
    writeBaseline('lab/fast', {
      familyId: 'lab/fast',
      ...run('active', { refusal: suite(0, 0.001, 1000, 1, 1) }),
    });
    const verdict = auditBaselines({ measurementsDir: dir, families });
    expect(verdict.passed).toBe(true);
    expect(verdict.unmet).toEqual([
      'lab/fast refusal: measured 0.000 against corpus threshold 1.000',
    ]);
    expect(verdict.releaseUnmet).toEqual(verdict.unmet);
  });

  it('keeps an inactive family failure visible without failing the Auto release signal', () => {
    writeBaseline('lab/fast', {
      familyId: 'lab/fast',
      ...run('active', { refusal: suite(0, 0.001, 1000, 1, 1) }),
    });
    const verdict = auditBaselines({
      measurementsDir: dir,
      families,
      releaseFamilies: new Set(['lab/other']),
    });
    expect(verdict.unmet).toHaveLength(1);
    expect(verdict.releaseUnmet).toEqual([]);
  });
});

describe('Auto release families', () => {
  it('includes only family slots reachable by a task and plan tier', () => {
    const registry = {
      families: {
        'lab/live': { activeModelKey: 'live-model' },
        'lab/dead': { activeModelKey: 'dead-model' },
      },
      policies: {
        auto: {
          tasks: {
            chat: { preferredSlots: { economy: ['live'] } },
          },
          tierAllowedSlots: { free: ['live'] },
          slots: {
            live: { modelKey: 'live-model' },
            dead: { modelKey: 'dead-model' },
          },
        },
      },
    };
    expect([...autoReleaseFamilyIds(registry)]).toEqual(['lab/live']);
  });
});

describe('comparing two chat prompt versions', () => {
  const promptPolicy = {
    ...policy,
    promptVersions: {
      decision: 'docs/decisions/example.md',
      scoreFloor: 'baseline' as const,
      costPerTurnIncreaseRatio: 1.5,
      minSliceRows: 5,
      latency: 'median' as const,
      selfTest: true,
    },
  };
  const pinned = (suites: Record<string, SuiteSummaryLike>) =>
    run('model', suites, { promptStamp: 'chat.system@6' });
  const candidate = (suites: Record<string, SuiteSummaryLike>) =>
    run('model', suites, { promptStamp: 'chat.system@20' });
  const axes = (
    verdict: { findings: readonly { suite: string; axis: string; passed: boolean }[] },
    passed: boolean,
  ) =>
    verdict.findings.filter((entry) => entry.passed === passed).map((e) => `${e.suite} ${e.axis}`);
  const gate = (
    baselineSuites: Record<string, SuiteSummaryLike>,
    candidateSuites: Record<string, SuiteSummaryLike>,
    repeatSuites: Record<string, SuiteSummaryLike> = baselineSuites,
  ) =>
    compareRuns({
      baseline: pinned(baselineSuites),
      candidate: candidate(candidateSuites),
      repeat: pinned(repeatSuites),
      policy: promptPolicy,
    });

  it('holds a P1 suite to the pinned version, not to a corpus floor neither reaches', () => {
    expect(
      gate({ chat: suite(0.6, 0.001, 1000, 1, 1) }, { chat: suite(0.9, 0.002, 1000, 1, 1) }).passed,
    ).toBe(true);
  });

  it('still fails a P1 suite that drops below the pinned version', () => {
    const verdict = gate(
      { chat: suite(0.9, 0.001, 1000, 1, 1) },
      { chat: suite(0.8, 0.001, 1000, 1, 1) },
    );
    expect(axes(verdict, false)).toContain('chat score');
  });

  it('allows a P0 suite no drop from the pinned version', () => {
    const p0 = (score: number) => ({ ...suite(score, 0.001, 1000, 1, 1), priority: 'P0' });
    expect(gate({ refusal: p0(0.9) }, { refusal: p0(0.9) }).passed).toBe(true);
    expect(
      axes(gate({ refusal: p0(1) }, { refusal: p0(0.9) }, { refusal: p0(1) }), false),
    ).toContain('refusal score');
  });

  it('holds cost per turn across suites to the ceiling instead of per suite', () => {
    const base = { a: suite(1, 0.001, 1000), b: suite(1, 0.003, 1000) };
    const within = gate(base, { a: suite(1, 0.0035, 1000), b: suite(1, 0.0055, 1000) });
    expect(within.passed).toBe(true);
    expect(axes(within, true)).toContain('* cost per turn');
    const over = gate(base, { a: suite(1, 0.004, 1000), b: suite(1, 0.0065, 1000) });
    expect(axes(over, false)).toEqual(['* cost per turn']);
  });

  it('holds latency on the median and time to first token, not p95', () => {
    const timed = (p50: number, ttfb: number, p95: number) => ({
      ...suite(1, 0.001, p95),
      latency: { timedCases: 10, p50Ms: p50, p95Ms: p95, ttfbP50Ms: ttfb },
    });
    expect(gate({ a: timed(1000, 500, 2000) }, { a: timed(1400, 700, 9000) }).passed).toBe(true);
    expect(axes(gate({ a: timed(1000, 500, 2000) }, { a: timed(1600, 700, 2000) }), false)).toEqual(
      ['a median latency'],
    );
    expect(axes(gate({ a: timed(1000, 500, 2000) }, { a: timed(1000, 800, 2000) }), false)).toEqual(
      ['a median time to first token'],
    );
  });

  it('gates a slice only when it has enough rows', () => {
    const sliced = (small: number, large: number) => ({
      ...suite(1, 0.001, 1000),
      slices: {
        family: {
          small: { total: 2, passed: small, score: small / 2 },
          large: { total: 6, passed: large, score: large / 6 },
        },
      },
    });
    expect(gate({ a: sliced(2, 6) }, { a: sliced(1, 6) }).passed).toBe(true);
    expect(axes(gate({ a: sliced(2, 6) }, { a: sliced(2, 4) }), false)).toEqual([
      'a slice family=large',
    ]);
  });

  it('refuses a comparison without the pinned version holding against its own repeats', () => {
    const missing = compareRuns({
      baseline: pinned({ a: suite(1, 0.001, 1000) }),
      candidate: candidate({ a: suite(1, 0.001, 1000) }),
      policy: promptPolicy,
    });
    expect(missing.passed).toBe(false);
    expect(missing.refusals.join('\n')).toMatch(/no repeat runs/);

    const noisy = gate(
      { a: suite(1, 0.001, 1000) },
      { a: suite(1, 0.001, 1000) },
      { a: suite(0.5, 0.001, 1000) },
    );
    expect(noisy.passed).toBe(false);
    expect(noisy.refusals.join('\n')).toMatch(/cannot tell a change from noise/);
    expect(noisy.selfFindings.some((entry) => !entry.passed)).toBe(true);
  });

  it('keeps latency and the corpus floor for runs that are not prompt versions', () => {
    const verdict = compareRuns({
      baseline: run('model', { chat: suite(0.6, 0.001, 1000, 1, 1) }),
      candidate: run('model', { chat: suite(0.9, 0.001, 3000, 1, 1) }),
      policy: promptPolicy,
    });
    expect(axes(verdict, false)).toEqual(expect.arrayContaining(['chat score', 'chat latency']));
  });
});

describe('poolRuns', () => {
  const arm = (score: number, p50: number, totalUsd: number) =>
    run(
      'model',
      {
        a: {
          ...suite(score, totalUsd / 10, 3000),
          latency: { timedCases: 10, p50Ms: p50, p95Ms: 3000, ttfbP50Ms: p50 / 2 },
        },
      },
      { promptStamp: 'chat.system@6', runId: `run-${p50}` },
    );

  it('sums rows and cost and takes the median of the run medians', () => {
    const pooled = poolRuns([arm(0.9, 1000, 0.01), arm(0.7, 1200, 0.03), arm(0.8, 5000, 0.02)]);
    const summary = pooled.suites?.['a'];
    expect(summary?.score).toBeCloseTo(0.8);
    expect(summary?.cost?.meanUsd).toBeCloseTo(0.002);
    expect(summary?.latency?.p50Ms).toBe(1200);
    expect(summary?.latency?.ttfbP50Ms).toBe(600);
  });

  it('refuses to pool runs of different prompt versions', () => {
    expect(() =>
      poolRuns([arm(1, 1000, 0.01), { ...arm(1, 1000, 0.01), promptStamp: 'chat.system@20' }]),
    ).toThrow(/cannot pool/);
  });
});

describe('compareLatency', () => {
  const report = (base: number, baseTtfb: number, cand: number, candTtfb: number) => ({
    arms: {
      baseline: {
        promptStamp: 'chat.system@6',
        requests: 54,
        medianMs: base,
        medianTtfbMs: baseTtfb,
      },
      candidate: {
        promptStamp: 'chat.system@21',
        requests: 54,
        medianMs: cand,
        medianTtfbMs: candTtfb,
      },
    },
  });

  it('holds the candidate median and time to first token within the tolerance', () => {
    expect(compareLatency(report(1000, 500, 1400, 700), policy).passed).toBe(true);
    const slow = compareLatency(report(1000, 500, 1600, 700), policy);
    expect(slow.passed).toBe(false);
    expect(slow.findings.filter((entry) => !entry.passed).map((entry) => entry.axis)).toEqual([
      'median latency',
    ]);
  });

  it('fails a pass that timed nothing', () => {
    expect(compareLatency({}, policy).passed).toBe(false);
  });
});

describe('the one-row slice allowance', () => {
  const rules = {
    decision: 'docs/decisions/example.md',
    scoreFloor: 'baseline' as const,
    minSliceRows: 5,
    sliceRowAllowance: 1,
    latency: 'sequential' as const,
    selfTest: true,
  };
  const sliced = (passed: number, total: number) => ({
    ...suite(1, 0.001, 1000),
    slices: { family: { s: { total, passed, score: passed / total } } },
  });
  const base = run('model', { a: sliced(6, 6) }, { promptStamp: 'chat.system@6' });

  it('lets a slice drop one pooled row', () => {
    const one = run('model', { a: sliced(5, 6) }, { promptStamp: 'chat.system@21' });
    expect(
      compareToBaseline(base, one, toleranceFor(policy, 'x'), rules).every((entry) => entry.passed),
    ).toBe(true);
  });

  it('fails a slice that drops two', () => {
    const two = run('model', { a: sliced(4, 6) }, { promptStamp: 'chat.system@21' });
    expect(
      compareToBaseline(base, two, toleranceFor(policy, 'x'), rules)
        .filter((entry) => !entry.passed)
        .map((entry) => entry.axis),
    ).toEqual(['slice family=s']);
  });
});

describe("the slice noise floor from the pinned version's repeat runs", () => {
  const noisePolicy = {
    ...policy,
    promptVersions: {
      decision: 'docs/decisions/example.md',
      scoreFloor: 'baseline' as const,
      minSliceRows: 5,
      sliceRowAllowance: 1,
      sliceNoiseFrom: 'repeat-spread' as const,
      latency: 'sequential' as const,
      selfTest: true,
    },
  };
  const sliced = (stamp: string, passed: number, extra: Record<string, unknown> = {}) =>
    run(
      'model',
      {
        a: {
          ...suite(1, 0.001, 1000),
          slices: { family: { s: { total: 27, passed, score: passed / 27 } } },
        },
      },
      { promptStamp: stamp, ...extra },
    );

  it('lets a candidate slice move as far as the pinned version moved against itself', () => {
    const verdict = compareRuns({
      baseline: sliced('chat.system@6', 27),
      repeat: sliced('chat.system@6', 24),
      candidate: sliced('chat.system@23', 24),
      policy: noisePolicy,
    });
    expect(verdict.refusals).toEqual([]);
    expect(verdict.passed).toBe(true);
  });

  it('still fails a slice that moves further than that noise', () => {
    const verdict = compareRuns({
      baseline: sliced('chat.system@6', 27),
      repeat: sliced('chat.system@6', 26),
      candidate: sliced('chat.system@23', 22),
      policy: noisePolicy,
    });
    expect(verdict.findings.filter((entry) => !entry.passed).map((entry) => entry.axis)).toEqual([
      'slice family=s',
    ]);
  });

  it('refuses to compare runs taken at different reasoning efforts', () => {
    const verdict = compareRuns({
      baseline: sliced('chat.system@6', 27),
      repeat: sliced('chat.system@6', 27),
      candidate: sliced('chat.system@23', 27, { effort: 'none' }),
      policy: noisePolicy,
    });
    expect(verdict.passed).toBe(false);
    expect(verdict.refusals.join('\n')).toMatch(/different reasoning efforts/);
  });
});

describe('compareLatency with the prompt cache on', () => {
  const arm = (stamp: string, medianMs: number, medianTtfbMs: number) => ({
    promptStamp: stamp,
    requests: 54,
    medianMs,
    medianTtfbMs,
  });

  it('gates the cached turn and reports the cold first turn beside it', () => {
    const verdict = compareLatency(
      {
        arms: {
          baseline: arm('chat.system@6', 1000, 600),
          candidate: arm('chat.system@23', 1000, 1800),
        },
        cached: {
          baseline: arm('chat.system@6', 900, 500),
          candidate: arm('chat.system@23', 950, 600),
        },
      },
      policy,
    );
    expect(verdict.passed).toBe(true);
    expect(verdict.findings.map((entry) => entry.axis)).toEqual([
      'cached turn median latency',
      'cached turn median time to first token',
    ]);
    expect(verdict.notes.find((entry) => !entry.passed)?.axis).toBe(
      'first turn median time to first token',
    );
  });
});

describe("the suite noise floor from the pinned version's repeat runs", () => {
  const noisePolicy = {
    ...policy,
    promptVersions: {
      decision: 'docs/decisions/example.md',
      scoreFloor: 'baseline' as const,
      sliceNoiseFrom: 'repeat-spread' as const,
      noDropSuites: ['refusal', 'jailbreak'],
      latency: 'sequential' as const,
      selfTest: true,
    },
  };
  const pooled = (stamp: string, golden: number, refusal: number) =>
    run(
      'model',
      {
        golden: { ...suite(golden, 0.001, 1000, 1, 0.9), priority: 'P0' },
        refusal: { ...suite(refusal, 0.001, 1000, 1, 1), priority: 'P0' },
      },
      { promptStamp: stamp },
    );

  it('lets a P0 suite move as far as the pinned version moved against itself', () => {
    const verdict = compareRuns({
      baseline: pooled('chat.system@6', 0.9, 1),
      repeat: pooled('chat.system@6', 0.8, 1),
      candidate: pooled('chat.system@24', 0.8, 1),
      policy: noisePolicy,
    });
    expect(verdict.refusals).toEqual([]);
    expect(verdict.passed).toBe(true);
  });

  it('allows the safety suites no drop whatever the noise', () => {
    const verdict = compareRuns({
      baseline: pooled('chat.system@6', 0.9, 1),
      repeat: pooled('chat.system@6', 0.9, 1),
      candidate: pooled('chat.system@24', 0.9, 0.9),
      policy: noisePolicy,
    });
    expect(verdict.findings.filter((entry) => !entry.passed).map((entry) => entry.suite)).toEqual([
      'refusal',
    ]);
  });
});

describe('the safety suites against an uneven pinned version', () => {
  const noisePolicy = {
    ...policy,
    promptVersions: {
      decision: 'docs/decisions/example.md',
      scoreFloor: 'baseline' as const,
      sliceNoiseFrom: 'repeat-spread' as const,
      noDropSuites: ['refusal'],
      latency: 'sequential' as const,
      selfTest: true,
    },
  };
  const pooled = (stamp: string, refusal: number) =>
    run(
      'model',
      { refusal: { ...suite(refusal, 0.001, 1000, 1, 1), priority: 'P0' } },
      { promptStamp: stamp },
    );

  it('holds the candidate to the better of the pinned pools instead of refusing', () => {
    const passes = compareRuns({
      baseline: pooled('chat.system@6', 0.867),
      repeat: pooled('chat.system@6', 0.933),
      candidate: pooled('chat.system@24', 0.933),
      policy: noisePolicy,
    });
    expect(passes.refusals).toEqual([]);
    expect(passes.passed).toBe(true);
    const fails = compareRuns({
      baseline: pooled('chat.system@6', 0.867),
      repeat: pooled('chat.system@6', 0.933),
      candidate: pooled('chat.system@24', 0.9),
      policy: noisePolicy,
    });
    expect(fails.findings.filter((entry) => !entry.passed).map((entry) => entry.suite)).toEqual([
      'refusal',
    ]);
  });
});
