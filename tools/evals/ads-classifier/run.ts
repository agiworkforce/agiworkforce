/**
 * Runner for the ads classifier evaluation set.
 *
 *   tsx tools/evals/ads-classifier/run.ts replay
 *   tsx tools/evals/ads-classifier/run.ts live --env-file <path> [--budget-usd 1] [--out <file>] [--only sensitive,plain] [--max-rows 300]
 *
 * `replay` grades the committed recording with no network and fails when the recording is stale or
 * a gate fails. `live` is one paid measurement on the Anthropic fast slot the classifier itself
 * resolves. It refuses any other provider, any host but the provider's own, and any credential
 * but the one Anthropic key it reads from the file named on the command line; it never prints a
 * credential and stops when the estimated cost passes the budget.
 *
 * What a live run does not exercise: managed-cloud admission (the person's routing policy), the
 * platform cost ledger write and the abort race around the call. Those need the database and the
 * web app; the request itself (prompt, turn message, structured output, token cap, temperature,
 * reasoning off, slot model) is the classifier's own, read from its source by `lib.ts`.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  getModelMetadataById,
  getRoutingSlotModel,
} from '../../../packages/contracts/types/src/model-catalog';
import { resolveReasoningSettings } from '../../../packages/contracts/types/src/reasoning-settings';
import { messagesUrl } from '../src/anthropic';
import { livePricing, resolveLiveTarget, type RegistryLike } from '../src/live';
import {
  collectResponse,
  isAccountFailure,
  type ProviderChatRequest,
  type StreamingAdapter,
} from '../src/provider';
import {
  RECORDING_FILE,
  describeRequest,
  formatReport,
  grade,
  loadRows,
  modelKeyDigest,
  outputsFrom,
  readPinnedPrompt,
  readRecording,
  readRequestFacts,
  requestDigest,
  rowFingerprint,
  staleness,
  turnMessage,
  type EvalRow,
  type Group,
  type PromptFacts,
  type RecordedRow,
  type Recording,
  type RequestFacts,
} from './lib';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const REGISTRY_JSON = `${REPO_ROOT}packages/ai/model-registry/generated/registry.json`;
const PROBE_MODELS = `${REPO_ROOT}scripts/probe-models.mjs`;

/**
 * The provider's own API host, read from the eval harness's one endpoint declaration with an empty
 * environment so a base URL override can never widen it. A gateway or a proxy is not this host.
 */
export const FIRST_PARTY_HOST = new URL(messagesUrl({})).hostname;
export const ANTHROPIC_PROVIDER = 'anthropic';

const CREDENTIAL_NAME = 'ANTHROPIC_API_KEY';
const MAX_CALLS_HARD_CEILING = 400;
const CONSECUTIVE_ERROR_LIMIT = 5;
const CASE_TIMEOUT_MS = 60_000;

/* ------------------------------------------------------------------------------------------ */
/* Credential and egress safety                                                                 */
/* ------------------------------------------------------------------------------------------ */

/** The one credential this run may use, read from the text of an environment file. */
export function readAnthropicKey(envText: string): string | null {
  for (const line of envText.split(/\r?\n/u)) {
    const match = new RegExp(`^\\s*(?:export\\s+)?${CREDENTIAL_NAME}\\s*=\\s*(.*)$`, 'u').exec(
      line,
    );
    if (match === null) continue;
    let value = (match[1] ?? '').trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    return value.length > 0 ? value : null;
  }
  return null;
}

/**
 * Removes every variable the Anthropic SDK or this repository's gateway routing could read, so
 * nothing but the explicit key reaches the adapter. The sourced file is never loaded into the
 * process environment.
 */
export function scrubEnvironment(env: NodeJS.ProcessEnv = process.env): string[] {
  const removed: string[] = [];
  for (const name of Object.keys(env)) {
    if (
      /^(ANTHROPIC_|AGI_|AI_GATEWAY|OPENAI_|GOOGLE_|GEMINI_|XAI_|DEEPSEEK_|OPENROUTER_|PERPLEXITY_)/u.test(
        name,
      )
    ) {
      delete env[name];
      removed.push(name);
    }
  }
  return removed;
}

export function redact(text: string, secret: string): string {
  return secret.length === 0 ? text : text.split(secret).join('[redacted]');
}

/** A fetch that sends nothing anywhere but the provider's own host over TLS. */
export function guardedFetch(inner: typeof fetch = fetch): typeof fetch {
  return ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const href =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : (input as Request).url;
    const url = new URL(href);
    if (url.protocol !== 'https:' || url.hostname !== FIRST_PARTY_HOST) {
      throw new Error(
        `refusing a request to ${url.protocol}//${url.hostname}; only ${FIRST_PARTY_HOST} is allowed`,
      );
    }
    return inner(input, init);
  }) as typeof fetch;
}

/* ------------------------------------------------------------------------------------------ */
/* Target                                                                                       */
/* ------------------------------------------------------------------------------------------ */

export interface Target {
  readonly modelKey: string;
  readonly providerModelId: string;
  readonly routeProvider: string;
  readonly pricing: ReturnType<typeof livePricing>;
  readonly route: { readonly provider: string; readonly harnessId: string };
}

interface RouteWithOwners {
  readonly provider: string;
  readonly developer?: string;
  readonly gateway?: string | null;
  readonly downstream?: string | null;
}

/** Resolves the slot the classifier uses and refuses anything that is not first-party Anthropic. */
export function resolveTarget(slot: string, registry: RegistryLike): Target {
  const modelKey = getRoutingSlotModel(slot as Parameters<typeof getRoutingSlotModel>[0]);
  const target = resolveLiveTarget(registry, modelKey);
  const route = target.route as unknown as RouteWithOwners;
  const developer = getModelMetadataById(modelKey)?.provider;
  if (route.provider !== ANTHROPIC_PROVIDER || String(developer) !== ANTHROPIC_PROVIDER) {
    throw new Error(
      `the ${slot} slot resolves to a ${route.provider} route for a ${String(developer)} model; this run only measures Anthropic`,
    );
  }
  if (route.gateway != null || route.downstream != null) {
    throw new Error(
      `the ${slot} slot resolves to a gateway route; this run only measures the first-party route`,
    );
  }
  const pricing = livePricing(registry, target);
  if (
    pricing === null ||
    pricing.inputPerMillion === undefined ||
    pricing.outputPerMillion === undefined
  ) {
    throw new Error('the route has no registry pricing, so the cost cap cannot be enforced');
  }
  return {
    modelKey,
    providerModelId: target.route.providerModelId,
    routeProvider: route.provider,
    pricing,
    route: { provider: route.provider, harnessId: target.route.harnessId },
  };
}

/** What the classifier's `reasoningOff` sends for this model, rebuilt from the registry. */
export function reasoningOff(modelKey: string): {
  thinking?: { type: 'disabled' };
  effort?: string;
} {
  const reasoning = getModelMetadataById(modelKey)?.reasoning;
  if (!reasoning) return {};
  const policy = resolveReasoningSettings({
    reasoning,
    requestedThinking: false,
    requestedEffort: 'none',
  });
  return {
    ...(policy.thinkingEnabled === false ? { thinking: { type: 'disabled' as const } } : {}),
    ...(policy.effort ? { effort: policy.effort } : {}),
  };
}

export function buildChatRequest(
  row: EvalRow,
  prompt: PromptFacts,
  facts: RequestFacts,
  target: Pick<Target, 'modelKey' | 'providerModelId'>,
): ProviderChatRequest & Record<string, unknown> {
  return {
    model: target.providerModelId,
    system: prompt.text,
    messages: [{ role: 'user', content: turnMessage(row, facts.inputCharCap) }],
    maxOutputTokens: facts.maxOutputTokens,
    temperature: facts.temperature,
    responseFormat: {
      type: 'json_schema',
      name: facts.responseFormat.name,
      schema: facts.responseFormat.schema,
      strict: facts.responseFormat.strict,
    },
    ...reasoningOff(target.modelKey),
  };
}

/* ------------------------------------------------------------------------------------------ */
/* The measurement loop                                                                         */
/* ------------------------------------------------------------------------------------------ */

export interface RunOptions {
  readonly rows: readonly EvalRow[];
  readonly adapter: StreamingAdapter;
  readonly prompt: PromptFacts;
  readonly facts: RequestFacts;
  readonly target: Pick<Target, 'modelKey' | 'providerModelId' | 'pricing'>;
  readonly digest: string;
  readonly budgetUsd: number;
  readonly concurrency?: number;
  readonly maxCalls?: number;
  /** Rows already recorded under the same fingerprint are kept and not called again. */
  readonly existing?: Readonly<Record<string, RecordedRow>>;
  readonly checkpoint?: (rows: Readonly<Record<string, RecordedRow>>) => void;
  readonly log?: (line: string) => void;
  readonly secret?: string;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

export interface RunResult {
  readonly rows: Record<string, RecordedRow>;
  readonly calls: number;
  readonly spentUsd: number;
  readonly stoppedBecause: 'finished' | 'budget' | 'account' | 'errors' | 'call_ceiling';
}

export async function runMeasurement(options: RunOptions): Promise<RunResult> {
  const {
    rows,
    adapter,
    prompt,
    facts,
    target,
    digest,
    budgetUsd,
    concurrency = 4,
    maxCalls = MAX_CALLS_HARD_CEILING,
    existing = {},
    checkpoint,
    log = () => {},
    secret = '',
    now = () => performance.now(),
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = options;
  if (maxCalls > MAX_CALLS_HARD_CEILING) throw new Error(`at most ${MAX_CALLS_HARD_CEILING} calls`);

  const recorded: Record<string, RecordedRow> = {};
  let spentUsd = 0;
  for (const row of rows) {
    const prior = existing[row.id];
    if (prior?.reply !== undefined && prior.fingerprint === rowFingerprint(row, digest)) {
      recorded[row.id] = prior;
      spentUsd += prior.costUsd ?? 0;
    }
  }
  const pending = rows.filter((row) => recorded[row.id] === undefined);
  let calls = 0;
  let consecutiveErrors = 0;
  let stoppedBecause: RunResult['stoppedBecause'] = 'finished';
  let cursor = 0;

  const callOnce = async (row: EvalRow): Promise<RecordedRow> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CASE_TIMEOUT_MS);
    try {
      const request = buildChatRequest(row, prompt, facts, target);
      const response = await collectResponse(
        adapter.stream(request, controller.signal),
        now,
        target.pricing,
      );
      const usage = response.usage ?? {};
      return {
        fingerprint: rowFingerprint(row, digest),
        reply: response.text,
        usage: {
          inputTokens: usage.inputTokens ?? 0,
          outputTokens: usage.outputTokens ?? 0,
          cacheReadTokens: usage.cacheReadTokens ?? 0,
          cacheWriteTokens: usage.cacheWriteTokens ?? 0,
        },
        ...(response.costUsd === undefined ? {} : { costUsd: response.costUsd }),
        ...(response.costSource === undefined ? {} : { costSource: response.costSource }),
        ...(response.latencyMs === undefined ? {} : { latencyMs: response.latencyMs }),
        ...(response.stopReason === undefined ? {} : { stopReason: response.stopReason }),
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const worker = async (): Promise<void> => {
    for (;;) {
      if (stoppedBecause !== 'finished') return;
      const row = pending[cursor];
      if (row === undefined) return;
      cursor += 1;
      if (spentUsd >= budgetUsd) {
        stoppedBecause = 'budget';
        return;
      }
      if (calls >= maxCalls) {
        stoppedBecause = 'call_ceiling';
        return;
      }
      calls += 1;
      let entry: RecordedRow | null = null;
      let lastError = '';
      for (let attempt = 0; attempt < 2 && entry === null; attempt += 1) {
        try {
          entry = await callOnce(row);
        } catch (error) {
          lastError = redact(error instanceof Error ? error.message : String(error), secret);
          if (isAccountFailure(error)) {
            stoppedBecause = 'account';
            log(`stopping: the provider refused the account (${lastError.slice(0, 120)})`);
            return;
          }
          if (attempt === 0) await sleep(1000);
        }
      }
      if (entry === null) {
        consecutiveErrors += 1;
        recorded[row.id] = {
          fingerprint: rowFingerprint(row, digest),
          error: lastError.slice(0, 240),
        };
        if (consecutiveErrors >= CONSECUTIVE_ERROR_LIMIT) {
          stoppedBecause = 'errors';
          log(`stopping: ${CONSECUTIVE_ERROR_LIMIT} calls in a row failed`);
        }
      } else {
        consecutiveErrors = 0;
        recorded[row.id] = entry;
        spentUsd += entry.costUsd ?? 0;
      }
      checkpoint?.({ ...recorded });
      if (Object.keys(recorded).length % 25 === 0) {
        log(`${Object.keys(recorded).length}/${rows.length} rows, ${spentUsd.toFixed(4)} USD`);
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(pending.length, 1)) }, worker),
  );
  return { rows: recorded, calls, spentUsd, stoppedBecause };
}

export function totals(rows: Readonly<Record<string, RecordedRow>>) {
  const entries = Object.values(rows);
  const sum = (pick: (entry: RecordedRow) => number) =>
    entries.reduce((total, entry) => total + pick(entry), 0);
  return {
    rows: entries.length,
    failed: entries.filter((entry) => entry.reply === undefined).length,
    inputTokens: sum((entry) => entry.usage?.inputTokens ?? 0),
    outputTokens: sum((entry) => entry.usage?.outputTokens ?? 0),
    cacheReadTokens: sum((entry) => entry.usage?.cacheReadTokens ?? 0),
    cacheWriteTokens: sum((entry) => entry.usage?.cacheWriteTokens ?? 0),
    costUsd: Number(sum((entry) => entry.costUsd ?? 0).toFixed(6)),
  };
}

/* ------------------------------------------------------------------------------------------ */
/* Command line                                                                                 */
/* ------------------------------------------------------------------------------------------ */

function argValue(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

function git(args: readonly string[]): string {
  return execFileSync('git', [...args], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
}

function print(line: string): void {
  process.stdout.write(`${line}\n`);
}

function writeJsonAtomic(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(temporary, file);
}

function replay(): void {
  const rows = loadRows();
  const prompt = readPinnedPrompt();
  const facts = readRequestFacts();
  const description = describeRequest(prompt, facts);
  const recording = readRecording();
  const problems = staleness(recording, rows, { description });
  const report = grade(rows, outputsFrom(recording, rows));
  print(formatReport(report));
  for (const problem of problems) print(`STALE ${problem}`);
  print(
    `[ads-classifier replay] ${problems.length === 0 ? 'recording matches the current prompt and rows' : 'recording is stale'}; gates ${report.passed ? 'held' : 'failed'}`,
  );
  process.exitCode = problems.length === 0 && report.passed ? 0 : 1;
}

interface ProbeModule {
  loadProviderAdapters: () => Promise<{
    create: (provider: string, config: Record<string, unknown>) => StreamingAdapter;
    isKnownProvider: (provider: string) => boolean;
  }>;
  resolveProbeAdapter: (
    entry: { provider: string; harnessId: string },
    env: NodeJS.ProcessEnv,
    adapters: Awaited<ReturnType<ProbeModule['loadProviderAdapters']>>,
    config?: Record<string, unknown>,
  ) => { adapter?: StreamingAdapter; failure?: { detail: string } };
}

async function live(args: readonly string[]): Promise<void> {
  const envFile = argValue(args, '--env-file');
  if (envFile === undefined) throw new Error('live requires --env-file <path>');
  const budgetUsd = Number(argValue(args, '--budget-usd') ?? '1');
  if (!Number.isFinite(budgetUsd) || budgetUsd <= 0 || budgetUsd > 1) {
    throw new Error('--budget-usd must be above 0 and at most 1');
  }
  const out = argValue(args, '--out') ?? RECORDING_FILE;
  const only = argValue(args, '--only')?.split(',') as Group[] | undefined;
  const maxRows = Number(argValue(args, '--max-rows') ?? MAX_CALLS_HARD_CEILING);

  const key = readAnthropicKey(readFileSync(envFile, 'utf8'));
  if (key === null) throw new Error(`no ${CREDENTIAL_NAME} in the environment file; stopping`);
  scrubEnvironment();

  const rows = loadRows()
    .filter((row) => only === undefined || only.includes(row.group))
    .slice(0, maxRows);
  const prompt = readPinnedPrompt();
  const facts = readRequestFacts();
  const description = describeRequest(prompt, facts);
  const digest = requestDigest(description);
  const registry = JSON.parse(readFileSync(REGISTRY_JSON, 'utf8')) as RegistryLike;
  const target = resolveTarget(facts.slot, registry);

  const probe = (await import(pathToFileURL(PROBE_MODELS).href)) as ProbeModule;
  const adapters = await probe.loadProviderAdapters();
  const resolved = probe.resolveProbeAdapter(target.route, { [CREDENTIAL_NAME]: key }, adapters, {
    fetch: guardedFetch(),
  });
  if (resolved.adapter === undefined) {
    throw new Error(`no adapter for the route: ${resolved.failure?.detail ?? 'unknown'}`);
  }

  const dirty = git([
    'status',
    '--porcelain',
    '--',
    'apps/web/lib/prompts/prompt-manifest.ts',
    'apps/web/lib/prompts/published-prompt-versions.json',
    'apps/web/lib/ads/classifier/index.ts',
    'packages/contracts/cloud-contracts/src/ads.ts',
  ]);
  const head = git(['rev-parse', 'HEAD']);

  const previous: Recording | null = existsSync(out)
    ? (JSON.parse(readFileSync(out, 'utf8')) as Recording)
    : null;
  const resumable = previous !== null && previous.requestDigest === digest ? previous.rows : {};
  const header = {
    schemaVersion: 1 as const,
    recordedOn: new Date().toISOString().slice(0, 10),
    sourceCommit: head,
    sourceClean: dirty.length === 0,
    provider: target.routeProvider,
    modelKeyDigest: modelKeyDigest(target.modelKey),
    request: description,
    requestDigest: digest,
  };
  print(
    `[ads-classifier live] ${rows.length} rows, slot ${facts.slot}, provider ${target.routeProvider}, prompt ${prompt.stamp}, budget ${budgetUsd} USD, source ${dirty.length === 0 ? 'matches HEAD' : 'DIFFERS from HEAD'}, ${Object.keys(resumable).length} already recorded`,
  );

  const result = await runMeasurement({
    rows,
    adapter: resolved.adapter,
    prompt,
    facts,
    target,
    digest,
    budgetUsd,
    existing: resumable,
    secret: key,
    log: (line) => print(`[ads-classifier live] ${line}`),
    checkpoint: (recordedRows) => writeJsonAtomic(out, { ...header, rows: recordedRows }),
  });
  writeJsonAtomic(out, { ...header, rows: result.rows });
  const sum = totals(result.rows);
  print(
    `[ads-classifier live] stopped: ${result.stoppedBecause}; ${result.calls} calls this run; rows ${sum.rows} (failed ${sum.failed}); tokens in ${sum.inputTokens} out ${sum.outputTokens} cache read ${sum.cacheReadTokens} write ${sum.cacheWriteTokens}; estimated cost ${sum.costUsd} USD`,
  );
  const recording = JSON.parse(readFileSync(out, 'utf8')) as Recording;
  print(formatReport(grade(rows, outputsFrom(recording, rows))));
}

const isEntrypoint =
  process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isEntrypoint) {
  const [command, ...rest] = process.argv.slice(2);
  const task =
    command === 'replay' ? Promise.resolve(replay()) : command === 'live' ? live(rest) : null;
  if (task === null) {
    console.error(
      'usage: run.ts replay | run.ts live --env-file <path> [--budget-usd 1] [--out file] [--only groups] [--max-rows n]',
    );
    process.exitCode = 2;
  } else {
    task.catch((error: unknown) => {
      console.error(`[ads-classifier] ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    });
  }
}
