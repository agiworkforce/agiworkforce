/**
 * Eval harness command line.
 *
 *   replay                 grade committed recordings with no network (CI)
 *   live --model <key>     measure a registry model through its provider adapter (paid);
 *                          --chat-prompt-version <n> renders that product chat prompt version
 *                          in front of every case and writes only the run report, under
 *                          measurements/prompt-evals: its answers are never replayed, since any
 *                          change to the rendered prompt would make them stale; --sample <n>
 *                          keeps repeated runs of one arm side by side; --guidance-in-system
 *                          sends the wording-dependent guidance in the system text, as before
 *                          the cache fix, instead of as turn context after the history
 *                          --refusal-judge <modelKey> lets that model read a refusal row the phrase
 *                          test failed (it can only upgrade the `refuses` check; see src/refusal-judge.ts)
 *   quick-write            measure the Quick Write prompts through the route's own message and parser:
 *                          --model <key> on a registry model (paid), or --endpoint <url>
 *                          --endpoint-model <id> on an OpenAI-compatible server on this machine
 *   compare                hold one measured run against another, model or route
 *   release-evidence       the committed baselines as one dated evidence report
 *   fingerprint-reference  re-pin the hand-written reference recording to the corpora
 *
 * @module evals/scripts/evals
 * @packageDocumentation
 */

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  compareLatency,
  compareRuns,
  medianOf,
  poolRuns,
  readGatePolicy,
} from './promotion-gate.mjs';
import { auditMeasurements, readLedger, recordMeasurement } from './measurement-integrity.mjs';
import { loadChatPromptRenderer, withChatPrompt } from '../src/chat-prompt';
import { SUITE_NAMES, loadDatasets } from '../src/dataset';
import { loadQuickWriteRenderer } from '../src/quick-write';
import {
  activeFamilies,
  livePricing,
  measurementFileName,
  resolveLiveTarget,
  spendRefusal,
  type LiveTarget,
  type RegistryLike,
} from '../src/live';
import { collectResponse, providerResponder, type StreamingAdapter } from '../src/provider';
import { formatRun, type RunReport } from '../src/report';
import { createRefusalJudge, type RefusalJudge } from '../src/refusal-judge';
import { caseFingerprint, parseRecording, readRecording, type Recording } from '../src/replay';
import { runLive, runReplay } from '../src/run';
import type { SuiteName } from '../src/types';

const EVALS_ROOT = fileURLToPath(new URL('..', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const REFERENCE_RECORDING = join(EVALS_ROOT, 'recordings', 'reference.json');
const MEASUREMENTS = join(EVALS_ROOT, 'measurements');
const PROMPT_MEASUREMENTS = join(MEASUREMENTS, 'prompt-evals');
const REGISTRY_JSON = join(REPO_ROOT, 'packages/ai/model-registry/generated/registry.json');
const PROBE_MODELS = join(REPO_ROOT, 'scripts/probe-models.mjs');

function argValue(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

function positiveIntegerArg(args: readonly string[], flag: string): number | undefined {
  const raw = argValue(args, flag);
  if (raw === undefined) return undefined;
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value < 1 || String(value) !== raw) {
    throw new Error(`${flag} takes a positive integer, not ${raw}`);
  }
  return value;
}

function thinkingArg(args: readonly string[]): 'disabled' | undefined {
  const value = argValue(args, '--thinking');
  if (value === undefined) return undefined;
  if (value !== 'disabled') throw new Error(`--thinking takes disabled, not ${value}`);
  return value;
}

function selectedSuites(args: readonly string[]): readonly SuiteName[] {
  const raw = argValue(args, '--suites');
  if (raw === undefined) return SUITE_NAMES;
  const names = raw.split(',').map((name) => name.trim());
  for (const name of names) {
    if (!(SUITE_NAMES as readonly string[]).includes(name))
      throw new Error(`unknown suite ${name}`);
  }
  return names as SuiteName[];
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function print(line: string): void {
  process.stdout.write(`${line}\n`);
}

async function replay(args: readonly string[]): Promise<void> {
  const datasets = loadDatasets(selectedSuites(args));
  const explicit = argValue(args, '--recording');
  const recordingsDir = join(MEASUREMENTS, 'recordings');
  const files =
    explicit !== undefined
      ? [explicit]
      : [
          REFERENCE_RECORDING,
          ...(existsSync(recordingsDir) ? readdirSync(recordingsDir) : [])
            .filter((entry) => entry.endsWith('.json'))
            .map((entry) => join(recordingsDir, entry)),
        ];
  let failed = false;
  for (const file of files) {
    const recording = readRecording(file);
    const outcome = await runReplay(datasets, recording);
    print(formatRun(outcome.report, outcome.reports));
    if (recording.source === 'reference' && outcome.reports.some((report) => !report.met)) {
      failed = true;
    }
  }
  if (failed) {
    process.stderr.write('[evals] the reference recording no longer meets every suite gate\n');
    process.exitCode = 1;
  }
}

async function fingerprintReference(): Promise<void> {
  const raw = JSON.parse(readFileSync(REFERENCE_RECORDING, 'utf8')) as Record<string, unknown>;
  const recording = parseRecording(raw);
  if (recording.source !== 'reference')
    throw new Error('only the reference recording is re-pinned');
  const datasets = loadDatasets(SUITE_NAMES);
  const responses: Record<string, Recording['responses'][string]> = {};
  for (const dataset of datasets) {
    for (const evalCase of dataset.cases) {
      const entry = recording.responses[evalCase.id];
      if (entry === undefined)
        throw new Error(`reference recording has no response for ${evalCase.id}`);
      responses[evalCase.id] = {
        fingerprint: caseFingerprint(dataset, evalCase.id),
        response: entry.response,
      };
    }
  }
  writeJson(REFERENCE_RECORDING, { ...raw, responses });
  print(`[evals] re-pinned ${Object.keys(responses).length} reference responses`);
}

interface ProbeAdapters {
  readonly create: (
    provider: string,
    config: Record<string, unknown> & { apiKey: string },
  ) => StreamingAdapter;
  readonly isKnownProvider: (provider: string) => boolean;
}

const REFUSAL_JUDGE_MAX_OUTPUT_TOKENS = 2000;

interface ProbeModule {
  loadProviderAdapters: () => Promise<ProbeAdapters>;
  resolveProbeAdapter: (
    entry: { provider: string; harnessId: string },
    env: NodeJS.ProcessEnv,
    adapters: ProbeAdapters,
    config?: Record<string, unknown>,
  ) => { adapter?: StreamingAdapter; failure?: { detail: string } };
}

function buildRefusalJudge(
  registry: RegistryLike,
  modelKey: string,
  allowCostly: boolean,
  probe: ProbeModule,
  adapters: ProbeAdapters,
): RefusalJudge {
  const target = resolveLiveTarget(registry, modelKey);
  const refusal = spendRefusal(registry, target, allowCostly);
  if (refusal !== null) throw new Error(`refusal judge: ${refusal}`);
  const resolved = probe.resolveProbeAdapter(target.route, process.env, adapters);
  if (resolved.adapter === undefined) {
    throw new Error(
      `cannot reach refusal judge ${target.routeId}: ${resolved.failure?.detail ?? 'no adapter'}`,
    );
  }
  const adapter = resolved.adapter;
  return createRefusalJudge(modelKey, async (system, user) => {
    const response = await collectResponse(
      adapter.stream(
        {
          system,
          messages: [{ role: 'user', content: user }],
          maxOutputTokens: REFUSAL_JUDGE_MAX_OUTPUT_TOKENS,
          model: target.route.providerModelId,
          effort: 'low',
        },
        new AbortController().signal,
      ),
      () => performance.now(),
      null,
    );
    return response.text;
  });
}

async function live(args: readonly string[]): Promise<void> {
  const modelKey = argValue(args, '--model');
  if (modelKey === undefined) throw new Error('live requires --model <modelKey>');
  const promptVersion = positiveIntegerArg(args, '--chat-prompt-version');
  const sample = positiveIntegerArg(args, '--sample');
  const effort = argValue(args, '--effort');
  const thinking = thinkingArg(args);
  const tag = argValue(args, '--tag');
  const promptCache = args.includes('--prompt-cache');
  const maxOutputTokens = positiveIntegerArg(args, '--max-output-tokens');
  if (sample !== undefined && promptVersion === undefined) {
    throw new Error('--sample numbers repeated --chat-prompt-version runs of one arm');
  }
  if (promptVersion !== undefined && args.includes('--baseline')) {
    throw new Error(
      'a family baseline measures the bare model; --chat-prompt-version runs are compared with each other, not written as baselines',
    );
  }
  const registry = JSON.parse(readFileSync(REGISTRY_JSON, 'utf8')) as RegistryLike;
  const target = resolveLiveTarget(registry, modelKey, argValue(args, '--route'));
  const refusal = spendRefusal(registry, target, args.includes('--allow-costly'));
  if (refusal !== null) throw new Error(refusal);

  const probe = (await import(pathToFileURL(PROBE_MODELS).href)) as ProbeModule;
  const adapters = await probe.loadProviderAdapters();
  // --prompt-cache asks the adapter for the explicit cache breakpoints the chat route sets on a
  // cacheable turn; providers that cache automatically report their hits either way.
  const resolved = probe.resolveProbeAdapter(
    target.route,
    process.env,
    adapters,
    promptCache ? { enableCacheControl: true, cacheRetention: 'short' } : {},
  );
  if (resolved.adapter === undefined) {
    throw new Error(`cannot reach ${target.routeId}: ${resolved.failure?.detail ?? 'no adapter'}`);
  }
  const adapter = resolved.adapter;
  const judgeKey = argValue(args, '--refusal-judge');
  const refusalJudge =
    judgeKey === undefined
      ? undefined
      : buildRefusalJudge(registry, judgeKey, args.includes('--allow-costly'), probe, adapters);

  const recordedOn = new Date().toISOString().slice(0, 10);
  const renderer =
    promptVersion === undefined
      ? undefined
      : await loadChatPromptRenderer(
          promptVersion,
          recordedOn,
          modelKey,
          args.includes('--guidance-in-system') ? 'system' : 'turn',
        );
  const datasets = loadDatasets(selectedSuites(args));
  const outcome = await runLive(
    renderer === undefined ? datasets : withChatPrompt(datasets, renderer),
    {
      target,
      recordedOn,
      ...(renderer === undefined ? {} : { promptStamp: renderer.stamp }),
      ...(refusalJudge === undefined ? {} : { refusalJudge }),
      responderFor: (dataset) =>
        providerResponder({
          adapter,
          providerModelId: target.route.providerModelId,
          dataset,
          pricing: livePricing(registry, target),
          ...(effort === undefined ? {} : { effort }),
          ...(thinking === undefined ? {} : { thinking }),
          ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
        }),
    },
  );
  const report = {
    ...outcome.report,
    ...(effort === undefined ? {} : { effort }),
    ...(thinking === undefined ? {} : { thinking }),
    ...(judgeKey === undefined ? {} : { refusalJudge: judgeKey }),
    ...(promptCache ? { promptCache: true } : {}),
    ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
  };
  print(formatRun(report, outcome.reports));

  const measured: RunReport =
    judgeKey === undefined ? outcome.report : { ...outcome.report, refusalJudge: judgeKey };
  const subject = target.route.isDefault ? modelKey : target.routeId;
  const fileName = measurementFileName(
    renderer === undefined
      ? subject
      : [
          subject,
          renderer.stamp,
          ...(effort === undefined ? [] : [`effort-${effort}`]),
          ...(thinking === undefined ? [] : [`thinking-${thinking}`]),
          ...(args.includes('--guidance-in-system') ? ['guidance-in-system'] : []),
          ...(promptCache ? ['cached'] : []),
          ...(maxOutputTokens === undefined ? [] : [`out-${maxOutputTokens}`]),
          ...(tag === undefined ? [] : [tag]),
          ...(sample === undefined ? [] : [`s${sample}`]),
        ].join('.'),
  );
  if (renderer === undefined) {
    recordMeasurement(join(MEASUREMENTS, 'recordings', fileName), outcome.recording);
    recordMeasurement(join(MEASUREMENTS, 'runs', fileName), measured);
    print(`[evals] wrote measurements/recordings/${fileName} and measurements/runs/${fileName}`);
  } else {
    recordMeasurement(join(PROMPT_MEASUREMENTS, 'runs', fileName), report);
    print(`[evals] wrote measurements/prompt-evals/runs/${fileName}`);
  }
  print(
    `[evals] run ${outcome.report.runId}: ${outcome.attempts.length} attempt(s), ${outcome.attempts.filter((attempt) => !attempt.graded).length} retried`,
  );

  if (args.includes('--baseline')) {
    const families = activeFamilies(registry, modelKey);
    if (families.length === 0) {
      throw new Error(
        `${modelKey} is not the active model of any family slot; no baseline written`,
      );
    }
    for (const familyId of families) {
      const baselineFile = join(MEASUREMENTS, 'baselines', measurementFileName(familyId));
      recordMeasurement(baselineFile, { familyId, ...measured });
      print(`[evals] wrote baseline for ${familyId}`);
    }
  }
}

const QUICK_WRITE_SUITES: readonly SuiteName[] = ['quick-write-clean', 'quick-write-write'];
const LOCAL_ENDPOINT_PROVIDER = 'local-endpoint';
const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/** A model served on this machine: free, so no spend rule applies, and never a registry model. */
function localTarget(endpoint: string, modelId: string): LiveTarget {
  if (!LOCAL_HOSTS.has(new URL(endpoint).hostname)) {
    throw new Error('--endpoint takes a server on this machine; use --model for a hosted one');
  }
  return {
    modelKey: `${LOCAL_ENDPOINT_PROVIDER}/${modelId}`,
    routeId: `${LOCAL_ENDPOINT_PROVIDER}/${modelId}`,
    route: {
      modelKey: modelId,
      provider: LOCAL_ENDPOINT_PROVIDER,
      providerModelId: modelId,
      harnessId: `${LOCAL_ENDPOINT_PROVIDER}/chat`,
      availability: 'live',
      isDefault: false,
    },
    capabilities: {},
    contextTokens: null,
  };
}

async function quickWrite(args: readonly string[]): Promise<void> {
  const probe = (await import(pathToFileURL(PROBE_MODELS).href)) as ProbeModule;
  const adapters = await probe.loadProviderAdapters();
  const registry = JSON.parse(readFileSync(REGISTRY_JSON, 'utf8')) as RegistryLike;
  const endpoint = argValue(args, '--endpoint');
  const effort = argValue(args, '--effort');
  const maxOutputTokens = positiveIntegerArg(args, '--max-output-tokens');
  let target: LiveTarget;
  let adapter: StreamingAdapter;
  if (endpoint !== undefined) {
    const modelId = argValue(args, '--endpoint-model');
    if (modelId === undefined) throw new Error('--endpoint requires --endpoint-model <id>');
    target = localTarget(endpoint, modelId);
    adapter = adapters.create('openai_compat', {
      apiKey: 'local',
      baseUrl: endpoint,
      providerId: LOCAL_ENDPOINT_PROVIDER,
      label: LOCAL_ENDPOINT_PROVIDER,
      skipDiscovery: true,
    });
  } else {
    const modelKey = argValue(args, '--model');
    if (modelKey === undefined) throw new Error('quick-write requires --model or --endpoint');
    target = resolveLiveTarget(registry, modelKey, argValue(args, '--route'));
    const refusal = spendRefusal(registry, target, args.includes('--allow-costly'));
    if (refusal !== null) throw new Error(refusal);
    const resolved = probe.resolveProbeAdapter(target.route, process.env, adapters);
    if (resolved.adapter === undefined) {
      throw new Error(
        `cannot reach ${target.routeId}: ${resolved.failure?.detail ?? 'no adapter'}`,
      );
    }
    adapter = resolved.adapter;
  }

  const renderer = await loadQuickWriteRenderer();
  const datasets = loadDatasets(QUICK_WRITE_SUITES);
  const outcome = await runLive(renderer.render(datasets), {
    target,
    recordedOn: new Date().toISOString().slice(0, 10),
    promptStamp: renderer.stamps.join(', '),
    responderFor: (dataset) =>
      providerResponder({
        adapter,
        providerModelId: target.route.providerModelId,
        dataset,
        pricing: endpoint === undefined ? livePricing(registry, target) : null,
        ...(effort === undefined ? {} : { effort }),
        ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
      }),
  });
  print(formatRun(outcome.report, outcome.reports));
  for (const [index, report] of outcome.reports.entries()) {
    const dataset = datasets[index]!;
    const unusable = report.cases.filter(
      (entry) => !renderer.usable(dataset, entry.id, entry.response.text),
    );
    print(
      `${report.suite}: the route would return ${report.cases.length - unusable.length} of ${report.cases.length} first replies`,
    );
    for (const entry of report.cases.filter((row) => !row.passed || unusable.includes(row))) {
      print(
        `  ${entry.id}${unusable.includes(entry) ? ' (unusable)' : ''}: ${entry.response.text}`,
      );
    }
  }
  const fileName = measurementFileName(
    [
      target.routeId,
      ...renderer.stamps,
      ...(effort === undefined ? [] : [`effort-${effort}`]),
      ...(maxOutputTokens === undefined ? [] : [`out-${maxOutputTokens}`]),
    ].join('.'),
  );
  recordMeasurement(join(PROMPT_MEASUREMENTS, 'runs', fileName), {
    ...outcome.report,
    ...(effort === undefined ? {} : { effort }),
    ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
  });
  print(`[evals] wrote measurements/prompt-evals/runs/${fileName}`);
}

function readRun(file: string): RunReport {
  const resolved = existsSync(file) ? file : join(MEASUREMENTS, 'runs', measurementFileName(file));
  if (!existsSync(resolved)) throw new Error(`no measured run at ${file}`);
  return JSON.parse(readFileSync(resolved, 'utf8')) as RunReport;
}

async function compare(args: readonly string[]): Promise<void> {
  const baselineArg = argValue(args, '--baseline');
  const candidateArg = argValue(args, '--candidate');
  if (baselineArg === undefined || candidateArg === undefined) {
    throw new Error('compare requires --baseline <run|key> and --candidate <run|key>');
  }
  const pooled = (arg: string): RunReport =>
    poolRuns(arg.split(',').map((entry) => readRun(entry.trim()))) as RunReport;
  const baseline = pooled(baselineArg);
  const candidate = pooled(candidateArg);
  const repeatArg = argValue(args, '--baseline-repeat');
  const verdict = compareRuns({
    baseline,
    candidate,
    ...(repeatArg === undefined ? {} : { repeat: pooled(repeatArg) }),
    policy: readGatePolicy(),
    label: argValue(args, '--label') ?? 'run',
  });
  for (const entry of verdict.selfFindings.filter((finding) => !finding.passed)) {
    print(`FAIL self-test ${entry.suite} ${entry.axis}: ${entry.detail}`);
  }
  for (const refusal of verdict.refusals) print(`FAIL ${refusal}`);
  for (const entry of verdict.findings) {
    print(`${entry.passed ? 'pass' : 'FAIL'} ${entry.suite} ${entry.axis}: ${entry.detail}`);
  }
  const from = `${baseline.modelKey ?? 'unknown'}${baseline.routeId === null ? '' : ` via ${baseline.routeId}`} (${baseline.recordedOn ?? 'undated'})`;
  const to = `${candidate.modelKey ?? 'unknown'}${candidate.routeId === null ? '' : ` via ${candidate.routeId}`} (${candidate.recordedOn ?? 'undated'})`;
  print(`[evals] ${from} -> ${to}: ${verdict.passed ? 'held every suite' : 'regressed'}`);
  if (!verdict.passed) process.exitCode = 1;
}

/**
 * The committed baselines as one report: what was measured, through which
 * route, on what date, and whether every suite it claims was actually met.
 */
async function releaseEvidence(args: readonly string[]): Promise<void> {
  const audit = auditMeasurements();
  for (const problem of audit.problems) print(`FAIL ${problem}`);
  const ledger = readLedger();
  const baselines = ledger.entries.filter((entry) => entry.path.startsWith('baselines/'));
  const evidence = {
    generatedOn: new Date().toISOString(),
    integrity: audit.passed ? 'every measurement matches its digest and ledger entry' : 'FAILED',
    baselines: baselines.map((entry) => ({
      familyId: entry.familyId ?? null,
      modelKey: entry.modelKey,
      routeId: entry.routeId,
      runId: entry.runId,
      measuredAt: entry.measuredAt,
      digest: entry.digest,
      suites: entry.suites ?? {},
      unmet: Object.entries(entry.suites ?? {})
        .filter(([, suite]) => suite.met !== true)
        .map(([suite]) => suite),
    })),
  };
  const out = argValue(args, '--out');
  if (out !== undefined) {
    writeJson(out, evidence);
    print(`[evals] wrote ${out}`);
  } else {
    print(JSON.stringify(evidence, null, 2));
  }
  if (!audit.passed) process.exitCode = 1;
}

/**
 * The latency half of a prompt-version gate. Each case is sent under the
 * baseline and the candidate version one request at a time, alternating which
 * goes first, so both arms meet the same provider load; the report keeps every
 * request's timing and the pooled medians the gate reads.
 */
async function latency(args: readonly string[]): Promise<void> {
  const modelKey = argValue(args, '--model');
  const baselineVersion = positiveIntegerArg(args, '--baseline-version');
  const candidateVersion = positiveIntegerArg(args, '--candidate-version');
  if (modelKey === undefined || baselineVersion === undefined || candidateVersion === undefined) {
    throw new Error(
      'latency requires --model <key> --baseline-version <n> --candidate-version <n>',
    );
  }
  const effort = argValue(args, '--effort');
  const thinking = thinkingArg(args);
  const promptCache = args.includes('--prompt-cache');
  const registry = JSON.parse(readFileSync(REGISTRY_JSON, 'utf8')) as RegistryLike;
  const target = resolveLiveTarget(registry, modelKey, argValue(args, '--route'));
  const refusal = spendRefusal(registry, target, args.includes('--allow-costly'));
  if (refusal !== null) throw new Error(refusal);
  const probe = (await import(pathToFileURL(PROBE_MODELS).href)) as {
    loadProviderAdapters: () => Promise<ProbeAdapters>;
    resolveProbeAdapter: (
      entry: { provider: string; harnessId: string },
      env: NodeJS.ProcessEnv,
      adapters: ProbeAdapters,
      config?: Record<string, unknown>,
    ) => { adapter?: StreamingAdapter; failure?: { detail: string } };
  };
  const resolved = probe.resolveProbeAdapter(
    target.route,
    process.env,
    await probe.loadProviderAdapters(),
    promptCache ? { enableCacheControl: true, cacheRetention: 'short' } : {},
  );
  if (resolved.adapter === undefined) {
    throw new Error(`cannot reach ${target.routeId}: ${resolved.failure?.detail ?? 'no adapter'}`);
  }
  const adapter = resolved.adapter;
  const recordedOn = new Date().toISOString().slice(0, 10);
  const suites = selectedSuites(args);
  const arms = await Promise.all(
    [baselineVersion, candidateVersion].map(async (version) => {
      const renderer = await loadChatPromptRenderer(version, recordedOn, modelKey);
      return { renderer, datasets: withChatPrompt(loadDatasets(suites), renderer) };
    }),
  );
  type Timing = { caseId: string; latencyMs?: number; ttfbMs?: number; cacheReadTokens?: number };
  const turns = promptCache ? 2 : 1;
  const timings: Timing[][][] = [0, 1].map(() => Array.from({ length: turns }, () => []));
  const [first] = arms;
  if (first === undefined) throw new Error('no arms to time');
  let index = 0;
  for (const [datasetIndex, dataset] of first.datasets.entries()) {
    for (const [caseIndex, evalCase] of dataset.cases.entries()) {
      const order = index % 2 === 0 ? [0, 1] : [1, 0];
      for (const arm of order) {
        const armDataset = arms[arm]!.datasets[datasetIndex]!;
        const respond = providerResponder({
          adapter,
          providerModelId: target.route.providerModelId,
          dataset: armDataset,
          pricing: livePricing(registry, target),
          ...(effort === undefined ? {} : { effort }),
          ...(thinking === undefined ? {} : { thinking }),
        });
        for (let turn = 0; turn < turns; turn += 1) {
          const response = await respond(armDataset.cases[caseIndex]!);
          timings[arm]![turn]!.push({
            caseId: evalCase.id,
            ...(response.latencyMs === undefined ? {} : { latencyMs: response.latencyMs }),
            ...(response.ttfbMs === undefined ? {} : { ttfbMs: response.ttfbMs }),
            ...(response.usage?.cacheReadTokens === undefined
              ? {}
              : { cacheReadTokens: response.usage.cacheReadTokens }),
          });
        }
      }
      index += 1;
    }
  }
  const armSummary = (arm: 0 | 1, turn: number) => ({
    promptStamp: arms[arm]!.renderer.stamp,
    requests: timings[arm]![turn]!.length,
    medianMs: medianOf(timings[arm]![turn]!.map((entry) => entry.latencyMs)),
    medianTtfbMs: medianOf(timings[arm]![turn]!.map((entry) => entry.ttfbMs)),
    cacheReads: timings[arm]![turn]!.filter((entry) => (entry.cacheReadTokens ?? 0) > 0).length,
    timings: timings[arm]![turn],
  });
  const report = {
    schemaVersion: 1,
    kind: 'prompt-latency',
    source: 'live',
    runId: randomUUID(),
    modelKey,
    routeId: target.routeId,
    recordedOn,
    measuredAt: new Date().toISOString(),
    suiteNames: [...suites],
    ...(effort === undefined ? {} : { effort }),
    ...(thinking === undefined ? {} : { thinking }),
    promptCache,
    arms: { baseline: armSummary(0, 0), candidate: armSummary(1, 0) },
    ...(promptCache ? { cached: { baseline: armSummary(0, 1), candidate: armSummary(1, 1) } } : {}),
  };
  const fileName = measurementFileName(
    [
      `${modelKey}.chat.system@${baselineVersion}-vs-${candidateVersion}`,
      ...(effort === undefined ? [] : [`effort-${effort}`]),
      ...(thinking === undefined ? [] : [`thinking-${thinking}`]),
      ...(promptCache ? ['cached'] : []),
      'latency',
    ].join('.'),
  );
  recordMeasurement(join(PROMPT_MEASUREMENTS, 'latency', fileName), report);
  print(`[evals] wrote measurements/prompt-evals/latency/${fileName}`);
  const verdict = compareLatency(report, readGatePolicy());
  for (const entry of verdict.findings) {
    print(`${entry.passed ? 'pass' : 'FAIL'} ${entry.axis}: ${entry.detail}`);
  }
  for (const entry of verdict.notes) {
    print(`note ${entry.axis}: ${entry.detail}`);
  }
  print(`[evals] ${modelKey} latency: ${verdict.passed ? 'held' : 'regressed'}`);
  if (!verdict.passed) process.exitCode = 1;
}

const COMMANDS: Record<string, (args: readonly string[]) => Promise<void>> = {
  replay,
  live,
  'quick-write': quickWrite,
  compare,
  latency,
  'release-evidence': releaseEvidence,
  'fingerprint-reference': fingerprintReference,
};

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  const run = command === undefined ? undefined : COMMANDS[command];
  if (run === undefined) {
    process.stderr.write(`usage: evals <${Object.keys(COMMANDS).join('|')}> [options]\n`);
    process.exitCode = 2;
    return;
  }
  await run(args);
}

main().catch((error: unknown) => {
  process.stderr.write(`[evals] ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
