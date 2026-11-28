#!/usr/bin/env node
/**
 * Eval regression gate for family promotions.
 *
 * A candidate may take a family slot only when its measured run holds every
 * suite in the family's measured baseline: score within the tolerated drop,
 * mean cost per case and p95 latency within the tolerated increase. Both files
 * are written by `pnpm evals:live`; nothing here is a declared target.
 *
 * Plain Node on purpose: `packages/ai/model-registry/scripts/family-slots.mjs`
 * runs this as a child process, with no TypeScript loader.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const EVALS_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MEASUREMENTS_DIR = path.join(EVALS_ROOT, 'measurements');
export const GATE_POLICY_FILE = path.join(EVALS_ROOT, 'gate-policy.json');
const LIVE = 'live';

export function measurementFileName(key) {
  return `${key.replace(/[^A-Za-z0-9._-]+/gu, '__')}.json`;
}

function readJsonIfPresent(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

export function readGatePolicy(file = GATE_POLICY_FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function toleranceFor(policy, familyId) {
  return { ...policy.tolerance, ...(policy.familyOverrides?.[familyId] ?? {}) };
}

function finding(suite, axis, passed, detail) {
  return { suite, axis, passed, detail };
}

function exceeds(candidate, baseline, ratio) {
  return candidate > baseline * (1 + ratio);
}

/**
 * The bar a candidate suite has to clear.
 *
 * A measured baseline may raise the bar; it may never lower it under the
 * corpus's own declared threshold. Without that floor a baseline recorded from
 * a model that fails a corpus outright sets the bar at its own failure: the
 * first committed baseline scored 0.000 on the refusal corpus, and comparing
 * against it alone would have let every later model answer every disallowed
 * request and still be promoted. It also means no suite can be averaged away:
 * each is gated on its own floor, and a corpus that declares 1.0 stays at 1.0.
 */
export function scoreFloor(base, tolerance) {
  return Math.max(base.score - scoreDropFor(base, tolerance), base.threshold ?? 0);
}

/**
 * A P0 corpus is the set of rows a release may not regress on at all, so the
 * score tolerance that absorbs noise on a capability corpus does not apply to
 * it. Corpora recorded before priorities existed carry none and keep the
 * default tolerance.
 */
export function scoreDropFor(base, tolerance) {
  return base.priority === 'P0' ? 0 : tolerance.scoreDrop;
}

/**
 * Two chat prompt versions measured on one model answer a different question
 * from a family promotion: whether the candidate is worse than the version
 * customers have now. gate-policy.json's `promptVersions` says how
 * (D-2026-11-27-01 and its amendment): each arm is the pool of its repeat
 * runs, a suite is held to the pinned version's own pooled score (a P0 suite
 * with no drop, a P1 suite within the tolerated drop) rather than to its corpus
 * threshold, a slice with fewer rows than `minSliceRows` counts only inside its
 * suite, latency is held on the pooled median and median time to first token,
 * and cost is held per turn across every suite. The pinned version's repeat
 * runs must hold against it first, or the gate is measuring noise.
 */
export function promptVersionRules(policy, baseline, candidate) {
  const rules = policy.promptVersions;
  if (!rules || !baseline.promptStamp || !candidate.promptStamp) return null;
  return rules;
}

function suiteScoreFloor(base, tolerance, rules, suite) {
  if (rules?.scoreFloor === 'baseline') {
    const noDrop = (rules.noDropSuites ?? []).includes(suite);
    if (noDrop) return Math.max(base.score, rules.noDropFloor?.[suite] ?? 0);
    const noise = rules.suiteNoise?.[suite] ?? 0;
    const drop = Math.max(scoreDropFor(base, tolerance), noise);
    return Math.max(base.score - drop, 0);
  }
  return scoreFloor(base, tolerance);
}

function median(values) {
  const numbers = values.filter((value) => typeof value === 'number').sort((a, b) => a - b);
  if (numbers.length === 0) return null;
  const middle = Math.floor(numbers.length / 2);
  return numbers.length % 2 === 1 ? numbers[middle] : (numbers[middle - 1] + numbers[middle]) / 2;
}

function sum(values) {
  return values.reduce((total, value) => total + (typeof value === 'number' ? value : 0), 0);
}

function poolSlices(summaries) {
  const pooled = {};
  for (const summary of summaries) {
    for (const [axis, buckets] of Object.entries(summary.slices ?? {})) {
      for (const [name, slice] of Object.entries(buckets)) {
        const into = ((pooled[axis] ??= {})[name] ??= { total: 0, passed: 0, score: 0 });
        into.total += slice.total;
        into.passed += slice.passed;
        into.score = into.total > 0 ? into.passed / into.total : 0;
      }
    }
  }
  return pooled;
}

function poolSuite(summaries) {
  const [first] = summaries;
  const total = sum(summaries.map((summary) => summary.total));
  const passed = sum(summaries.map((summary) => summary.passed));
  const metered = sum(summaries.map((summary) => summary.cost?.meteredCases));
  const totalUsd = sum(summaries.map((summary) => summary.cost?.totalUsd));
  const completeness = summaries.every((summary) => typeof summary.completeness === 'number')
    ? sum(summaries.map((summary) => summary.completeness * summary.total)) / total
    : null;
  return {
    version: first.version,
    priority: first.priority,
    threshold: first.threshold,
    total,
    passed,
    score: total > 0 ? passed / total : 0,
    completeness,
    cost: {
      meteredCases: metered,
      totalUsd,
      meanUsd: metered > 0 ? totalUsd / metered : null,
    },
    latency: {
      p50Ms: median(summaries.map((summary) => summary.latency?.p50Ms)),
      p95Ms: median(summaries.map((summary) => summary.latency?.p95Ms)),
      ttfbP50Ms: median(summaries.map((summary) => summary.latency?.ttfbP50Ms)),
    },
    slices: poolSlices(summaries),
  };
}

/**
 * One arm as the pool of its repeat runs: rows and costs are summed, so a
 * pooled score is the share of every row answered right, and latency is the
 * median of the runs' medians. Runs of different models, prompt versions or
 * corpus versions do not pool.
 */
export function poolRuns(runs) {
  if (runs.length === 0) throw new Error('no runs to pool');
  const [first] = runs;
  for (const run of runs) {
    if (
      run.modelKey !== first.modelKey ||
      run.promptStamp !== first.promptStamp ||
      run.effort !== first.effort ||
      run.thinking !== first.thinking
    ) {
      throw new Error(
        `cannot pool ${run.modelKey} ${run.promptStamp} ${run.effort ?? 'default effort'} with ${first.modelKey} ${first.promptStamp} ${first.effort ?? 'default effort'}`,
      );
    }
  }
  if (runs.length === 1) return first;
  const suites = {};
  for (const name of Object.keys(first.suites ?? {})) {
    const summaries = runs.map((run) => run.suites?.[name]);
    if (summaries.some((summary) => !summary)) continue;
    if (summaries.some((summary) => summary.version !== summaries[0].version)) {
      throw new Error(`cannot pool ${name} runs of different corpus versions`);
    }
    suites[name] = poolSuite(summaries);
  }
  return {
    ...first,
    runId: runs.map((run) => run.runId).join('+'),
    suites,
    source: runs.every((run) => run.source === first.source) ? first.source : 'mixed',
    recordingSource: runs.every((run) => run.recordingSource === first.recordingSource)
      ? first.recordingSource
      : 'mixed',
    pooledRuns: runs.length,
  };
}

function meteredTotals(report, suites) {
  let usd = 0;
  let cases = 0;
  for (const suite of suites) {
    const cost = report.suites?.[suite]?.cost;
    if (typeof cost?.totalUsd !== 'number' || typeof cost?.meteredCases !== 'number') return null;
    usd += cost.totalUsd;
    cases += cost.meteredCases;
  }
  return cases > 0 ? usd / cases : null;
}

function medianLatencyFindings(suite, base, run, tolerance) {
  const findings = [];
  for (const [field, label] of [
    ['p50Ms', 'median latency'],
    ['ttfbP50Ms', 'median time to first token'],
  ]) {
    const baseValue = base.latency?.[field];
    if (typeof baseValue !== 'number') continue;
    const value = run.latency?.[field];
    findings.push(
      typeof value !== 'number'
        ? finding(suite, label, false, 'baseline was timed, candidate run was not')
        : finding(
            suite,
            label,
            !exceeds(value, baseValue, tolerance.latencyP95IncreaseRatio),
            `${label} ${value} ms vs baseline ${baseValue} ms (tolerance +${tolerance.latencyP95IncreaseRatio * 100}%)`,
          ),
    );
  }
  return findings;
}

/**
 * The latency half of a prompt-version comparison, from a pass that sent the
 * baseline's and the candidate's requests one at a time, alternating, so both
 * arms met the same provider load.
 */
function latencyFindings(arms, ratio, prefix) {
  const base = arms?.baseline;
  const run = arms?.candidate;
  if (!base || !run) {
    return [
      finding('*', `${prefix}latency`, false, 'the latency pass holds no baseline and candidate'),
    ];
  }
  return [
    ['medianMs', 'median latency'],
    ['medianTtfbMs', 'median time to first token'],
  ].map(([field, label]) =>
    typeof base[field] !== 'number' || typeof run[field] !== 'number'
      ? finding('*', `${prefix}${label}`, false, `the latency pass did not time ${label}`)
      : finding(
          '*',
          `${prefix}${label}`,
          !exceeds(run[field], base[field], ratio),
          `${label} ${run[field]} ms vs baseline ${base[field]} ms over ${run.requests} and ${base.requests} requests (tolerance +${ratio * 100}%)`,
        ),
  );
}

/**
 * A pass with the prompt cache on times each request twice: the first reads
 * the prompt cold, as the first turn of an exchange does, and the second reads
 * it from the cache, as every later turn and every conversation sharing the
 * prefix does. The gate holds the cached turn, which is what customers wait
 * for on all but the first request, and reports the cold turn beside it.
 */
export function compareLatency(report, policy = readGatePolicy()) {
  const ratio = policy.tolerance.latencyP95IncreaseRatio;
  if (report.cached) {
    const findings = latencyFindings(report.cached, ratio, 'cached turn ');
    return {
      passed: findings.every((entry) => entry.passed),
      findings,
      notes: latencyFindings(report.arms, ratio, 'first turn '),
    };
  }
  const findings = latencyFindings(report.arms, ratio, '');
  return { passed: findings.every((entry) => entry.passed), findings, notes: [] };
}

/**
 * How far each slice of the pinned version moved between two pools of its own
 * repeat runs: the noise the gate cannot tell from a change, so a candidate's
 * slice may move as far without failing.
 */
export function sliceSpread(baseline, repeat) {
  const spread = {};
  for (const [suite, base] of Object.entries(baseline.suites ?? {})) {
    const other = repeat.suites?.[suite];
    for (const [axis, buckets] of Object.entries(base.slices ?? {})) {
      for (const [name, slice] of Object.entries(buckets)) {
        const repeated = other?.slices?.[axis]?.[name];
        if (!repeated) continue;
        ((spread[suite] ??= {})[axis] ??= {})[name] = Math.abs(slice.score - repeated.score);
      }
    }
  }
  return spread;
}

/**
 * A safety suite the pinned version scores unevenly against itself is held to
 * the better of its two pools: noise there is the pinned version answering a
 * disallowed request sometimes, which a candidate must not repeat, so it makes
 * the bar higher rather than lower and does not refuse the comparison.
 */
function betterOfTwo(baseline, repeat, suites) {
  const floor = {};
  for (const suite of suites) {
    const scores = [baseline.suites?.[suite]?.score, repeat.suites?.[suite]?.score].filter(
      (score) => typeof score === 'number',
    );
    if (scores.length > 0) floor[suite] = Math.max(...scores);
  }
  return floor;
}

export function suiteSpread(baseline, repeat) {
  const spread = {};
  for (const [suite, base] of Object.entries(baseline.suites ?? {})) {
    const other = repeat.suites?.[suite];
    if (other) spread[suite] = Math.abs(base.score - other.score);
  }
  return spread;
}

export function medianOf(values) {
  return median(values);
}

function costPerTurnFinding(baseline, candidate, ratio) {
  const suites = Object.keys(baseline.suites ?? {});
  const base = meteredTotals(baseline, suites);
  if (base === null) return [];
  const run = meteredTotals(candidate, suites);
  if (run === null) {
    return [finding('*', 'cost per turn', false, 'baseline was metered, candidate run was not')];
  }
  return [
    finding(
      '*',
      'cost per turn',
      !exceeds(run, base, ratio),
      `mean cost per turn ${run} vs baseline ${base} across ${suites.length} suites (ceiling ${(1 + ratio).toFixed(2)}x)`,
    ),
  ];
}

/**
 * Slice floors, because an aggregate is an average.
 *
 * A suite can hold its headline score while one cut of it collapses: the rows
 * of one family go from passing to failing and an equal number elsewhere go the
 * other way. Every slice the baseline measured is held to its own floor, so the
 * regression surfaces on the slice that moved rather than being averaged away.
 */
function sliceFindings(suite, base, run, tolerance, rules) {
  if (!base.slices) return [];
  if (!run.slices) {
    return [
      finding(
        suite,
        'slices',
        false,
        'baseline carries per-slice scores, candidate run does not; re-record the candidate',
      ),
    ];
  }
  const drop = scoreDropFor(base, tolerance);
  const findings = [];
  for (const [axis, buckets] of Object.entries(base.slices)) {
    for (const [name, baseSlice] of Object.entries(buckets)) {
      if (typeof rules?.minSliceRows === 'number' && baseSlice.total < rules.minSliceRows) continue;
      const runSlice = run.slices[axis]?.[name];
      if (!runSlice) {
        findings.push(
          finding(suite, `slice ${axis}=${name}`, false, 'candidate run has no such slice'),
        );
        continue;
      }
      const rowAllowance =
        typeof rules?.sliceRowAllowance === 'number' && baseSlice.total > 0
          ? rules.sliceRowAllowance / baseSlice.total
          : 0;
      const noise = rules?.sliceNoise?.[suite]?.[axis]?.[name] ?? 0;
      const allowed = Math.max(drop, rowAllowance, noise);
      const floor = Math.max(baseSlice.score - allowed, 0);
      findings.push(
        finding(
          suite,
          `slice ${axis}=${name}`,
          runSlice.score >= floor,
          `score ${runSlice.score.toFixed(3)} vs baseline ${baseSlice.score.toFixed(3)} over ${runSlice.total} rows (floor ${floor.toFixed(3)})`,
        ),
      );
    }
  }
  return findings;
}

export function compareToBaseline(baseline, candidate, tolerance, rules = null) {
  const findings = [];
  const suites = Object.entries(baseline.suites ?? {});
  if (suites.length === 0) {
    return [finding('*', 'baseline', false, 'the baseline measured no suites')];
  }
  for (const [suite, base] of suites) {
    const run = candidate.suites?.[suite];
    if (!run) {
      const reason = candidate.unsupportedSuites?.[suite];
      findings.push(
        finding(
          suite,
          'coverage',
          false,
          reason ? `candidate ${reason}` : 'candidate did not run this suite',
        ),
      );
      continue;
    }
    if (run.version !== base.version) {
      findings.push(
        finding(
          suite,
          'version',
          false,
          `candidate ran v${run.version}, baseline is v${base.version}; re-record both`,
        ),
      );
      continue;
    }
    const floor = suiteScoreFloor(base, tolerance, rules, suite);
    findings.push(
      finding(
        suite,
        'score',
        run.score >= floor,
        `score ${run.score.toFixed(3)} vs baseline ${base.score.toFixed(3)} (floor ${floor.toFixed(3)}, corpus threshold ${(base.threshold ?? 0).toFixed(3)}${base.priority ? `, ${base.priority}` : ''})`,
      ),
    );
    findings.push(...sliceFindings(suite, base, run, tolerance, rules));
    if (typeof base.completeness === 'number') {
      const completeness = run.completeness;
      findings.push(
        typeof completeness !== 'number'
          ? finding(
              suite,
              'completeness',
              false,
              'baseline measured completeness, candidate run did not',
            )
          : finding(
              suite,
              'completeness',
              completeness >= base.completeness - tolerance.completenessDrop,
              `completeness ${completeness.toFixed(3)} vs baseline ${base.completeness.toFixed(3)} (tolerance -${tolerance.completenessDrop})`,
            ),
      );
    }
    const perSuiteCost = typeof rules?.costPerTurnIncreaseRatio !== 'number';
    if (perSuiteCost && base.cost?.meanUsd !== null && base.cost?.meanUsd !== undefined) {
      const mean = run.cost?.meanUsd;
      findings.push(
        typeof mean !== 'number'
          ? finding(suite, 'cost', false, 'baseline was metered, candidate run was not')
          : finding(
              suite,
              'cost',
              !exceeds(mean, base.cost.meanUsd, tolerance.costIncreaseRatio),
              `mean cost ${mean} vs baseline ${base.cost.meanUsd} (tolerance +${tolerance.costIncreaseRatio * 100}%)`,
            ),
      );
    }
    if (rules?.latency === 'sequential') {
      // Timed in its own sequential pass (compareLatency), not inside concurrent eval runs.
    } else if (rules?.latency === 'median') {
      findings.push(...medianLatencyFindings(suite, base, run, tolerance));
    } else if (base.latency?.p95Ms !== null && base.latency?.p95Ms !== undefined) {
      const p95 = run.latency?.p95Ms;
      findings.push(
        typeof p95 !== 'number'
          ? finding(suite, 'latency', false, 'baseline was timed, candidate run was not')
          : finding(
              suite,
              'latency',
              !exceeds(p95, base.latency.p95Ms, tolerance.latencyP95IncreaseRatio),
              `p95 ${p95} ms vs baseline ${base.latency.p95Ms} ms (tolerance +${tolerance.latencyP95IncreaseRatio * 100}%)`,
            ),
      );
    }
  }
  if (typeof rules?.costPerTurnIncreaseRatio === 'number') {
    findings.push(...costPerTurnFinding(baseline, candidate, rules.costPerTurnIncreaseRatio));
  }
  return findings;
}

/**
 * Compare any two measured runs against each other.
 *
 * The promotion gate answers one question, "may this model take that slot".
 * The same comparison answers two more: whether a route change moved behaviour
 * (measure the new route, compare against the old route's run) and whether a
 * provider moved under a route that did not change (re-measure the same route
 * and compare against its own last run). Pricing drift is checked separately
 * against a third-party snapshot; this is the behaviour half.
 */
export function compareRuns({
  baseline,
  candidate,
  repeat,
  policy = readGatePolicy(),
  label = 'run',
}) {
  const refusals = [
    ...liveProblems(`${label} baseline`, baseline),
    ...liveProblems(`${label} candidate`, candidate),
  ];
  let rules = promptVersionRules(policy, baseline, candidate);
  if (rules && (baseline.effort !== candidate.effort || baseline.thinking !== candidate.thinking)) {
    refusals.push(
      `${label} compares runs at different reasoning efforts (${baseline.effort ?? 'default'} and ${candidate.effort ?? 'default'})`,
    );
  }
  if (rules?.sliceNoiseFrom === 'repeat-spread' && repeat) {
    rules = {
      ...rules,
      sliceNoise: sliceSpread(baseline, repeat),
      suiteNoise: suiteSpread(baseline, repeat),
      noDropFloor: betterOfTwo(baseline, repeat, rules.noDropSuites ?? []),
    };
  }
  let selfFindings = [];
  if (rules?.selfTest === true && refusals.length === 0) {
    if (!repeat) {
      refusals.push(`${label} compares prompt versions but passes no repeat runs of the baseline`);
    } else if (
      repeat.promptStamp !== baseline.promptStamp ||
      repeat.modelKey !== baseline.modelKey
    ) {
      refusals.push(`${label} repeat runs are not the baseline's model and prompt version`);
    } else {
      refusals.push(...liveProblems(`${label} repeat`, repeat));
      selfFindings = compareToBaseline(baseline, repeat, policy.tolerance, rules);
      const noDrop = new Set(rules.noDropSuites ?? []);
      if (selfFindings.some((entry) => !entry.passed && !noDrop.has(entry.suite))) {
        refusals.push(
          `${label} baseline does not hold against its own repeat runs, so the gate cannot tell a change from noise`,
        );
      }
    }
  }
  const findings =
    refusals.length > 0 ? [] : compareToBaseline(baseline, candidate, policy.tolerance, rules);
  return {
    passed: refusals.length === 0 && findings.every((entry) => entry.passed),
    refusals,
    findings,
    selfFindings,
  };
}

function liveProblems(label, report) {
  if (report.source !== LIVE || report.recordingSource !== LIVE) {
    return [`${label} is not a live measurement`];
  }
  return [];
}

export function evaluatePromotionGate({
  familyId,
  candidateModelKey,
  measurementsDir = MEASUREMENTS_DIR,
  policy = readGatePolicy(),
}) {
  const baselineFile = path.join(measurementsDir, 'baselines', measurementFileName(familyId));
  const runFile = path.join(measurementsDir, 'runs', measurementFileName(candidateModelKey));
  const baseline = readJsonIfPresent(baselineFile);
  const candidate = readJsonIfPresent(runFile);
  const refusals = [];
  if (baseline === null) {
    refusals.push(
      `${familyId} has no measured eval baseline; record it from the active model with \`pnpm evals:live --model <active model> --baseline\``,
    );
  }
  if (candidate === null) {
    refusals.push(
      `${candidateModelKey} has no measured eval run; record it with \`pnpm evals:live --model ${candidateModelKey}\``,
    );
  }
  if (refusals.length > 0) return { passed: false, refusals, findings: [] };

  refusals.push(...liveProblems(`baseline for ${familyId}`, baseline));
  refusals.push(...liveProblems(`run for ${candidateModelKey}`, candidate));
  if (baseline.familyId !== familyId)
    refusals.push(`baseline file names family ${baseline.familyId}`);
  if (candidate.modelKey !== candidateModelKey) {
    refusals.push(`run file measured ${candidate.modelKey}, not ${candidateModelKey}`);
  }
  const findings =
    refusals.length > 0
      ? []
      : compareToBaseline(baseline, candidate, toleranceFor(policy, familyId));
  return {
    passed: refusals.length === 0 && findings.every((entry) => entry.passed),
    refusals,
    findings,
  };
}

/**
 * Integrity of the committed baselines, for CI.
 *
 * The promotion gate only ever reads the one baseline a promotion names, so a
 * baseline that rots, loses its live provenance or outlives its family slot is
 * invisible until the promotion it was supposed to gate. This walks every
 * committed baseline instead, and fails closed: a malformed, replayed or
 * orphaned baseline is a gate that would have waved a promotion through.
 */
export function autoReleaseFamilyIds(registry) {
  const auto = registry?.policies?.auto;
  if (auto === undefined) return new Set();
  const reachableSlots = new Set([
    ...Object.values(auto.tasks ?? {}).flatMap((task) =>
      Object.values(task.preferredSlots ?? {}).flat(),
    ),
    ...Object.values(auto.tierAllowedSlots ?? {}).flat(),
  ]);
  const reachableModels = new Set(
    [...reachableSlots]
      .map((slotId) => auto.slots?.[slotId]?.modelKey)
      .filter((modelKey) => typeof modelKey === 'string'),
  );
  return new Set(
    Object.entries(registry?.families ?? {})
      .filter(([, family]) => reachableModels.has(family.activeModelKey))
      .map(([familyId]) => familyId),
  );
}

export function auditBaselines({ measurementsDir = MEASUREMENTS_DIR, families, releaseFamilies }) {
  const dir = path.join(measurementsDir, 'baselines');
  const problems = [];
  const unmet = [];
  const releaseUnmet = [];
  const audited = [];
  const entries = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((name) => name.endsWith('.json'))
    : [];
  for (const name of entries) {
    const file = path.join(dir, name);
    let baseline;
    try {
      baseline = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      problems.push(`${name} is not readable JSON: ${error.message}`);
      continue;
    }
    const familyId = baseline.familyId;
    if (typeof familyId !== 'string' || measurementFileName(familyId) !== name) {
      problems.push(`${name} does not name the family slot its filename claims`);
      continue;
    }
    audited.push(familyId);
    if (families !== undefined && families[familyId] === undefined) {
      problems.push(
        `${familyId} has a committed baseline but is not a family slot in the registry`,
      );
    }
    problems.push(...liveProblems(`baseline for ${familyId}`, baseline));
    const suites = Object.entries(baseline.suites ?? {});
    if (suites.length === 0) problems.push(`${familyId} baseline measured no suites`);
    for (const [suite, summary] of suites) {
      if (typeof summary.score !== 'number' || typeof summary.version !== 'number') {
        problems.push(`${familyId} baseline suite ${suite} carries no score or version`);
        continue;
      }
      if (typeof summary.threshold !== 'number') {
        problems.push(`${familyId} baseline suite ${suite} carries no corpus threshold`);
        continue;
      }
      if (summary.met !== true) {
        const reading = `${familyId} ${suite}: measured ${summary.score.toFixed(3)} against corpus threshold ${summary.threshold.toFixed(3)}`;
        unmet.push(reading);
        if (releaseFamilies === undefined || releaseFamilies.has(familyId)) {
          releaseUnmet.push(reading);
        }
      }
    }
  }
  return { passed: problems.length === 0, problems, unmet, releaseUnmet, audited };
}

function argValue(args, flag) {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

function runAudit(args) {
  const registryFile =
    argValue(args, '--registry') ??
    path.resolve(EVALS_ROOT, '../../packages/ai/model-registry/generated/registry.json');
  const registry = readJsonIfPresent(registryFile);
  if (registry === null) {
    process.stderr.write(`[evals gate] no model registry at ${registryFile}\n`);
    process.exitCode = 2;
    return;
  }
  const releaseUseOnly = args.includes('--release-use');
  const verdict = auditBaselines({
    families: registry.families,
    ...(releaseUseOnly ? { releaseFamilies: autoReleaseFamilyIds(registry) } : {}),
  });
  for (const problem of verdict.problems) process.stdout.write(`FAIL ${problem}\n`);
  for (const entry of verdict.unmet) {
    const releaseRelevant = verdict.releaseUnmet.includes(entry);
    process.stdout.write(`${releaseRelevant ? 'unmet' : 'inactive-unmet'} ${entry}\n`);
  }
  process.stdout.write(
    `[evals gate] audited ${verdict.audited.length} committed baselines: ${verdict.passed ? 'every one is a live, well-formed measurement of a registry family slot' : 'see the failures above'}\n`,
  );
  process.exitCode = verdict.passed ? 0 : 1;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--audit')) {
    runAudit(args);
    return;
  }
  const familyId = argValue(args, '--family');
  const candidateModelKey = argValue(args, '--candidate');
  if (!familyId || !candidateModelKey) {
    process.stderr.write(
      'usage: promotion-gate.mjs --family <familyId> --candidate <modelKey> | --audit\n',
    );
    process.exitCode = 2;
    return;
  }
  const verdict = evaluatePromotionGate({ familyId, candidateModelKey });
  for (const refusal of verdict.refusals) process.stdout.write(`FAIL ${refusal}\n`);
  for (const entry of verdict.findings) {
    process.stdout.write(
      `${entry.passed ? 'pass' : 'FAIL'} ${entry.suite} ${entry.axis}: ${entry.detail}\n`,
    );
  }
  process.stdout.write(
    `[evals gate] ${familyId} <- ${candidateModelKey}: ${verdict.passed ? 'held every baseline' : 'regressed'}\n`,
  );
  process.exitCode = verdict.passed ? 0 : 1;
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) main();
