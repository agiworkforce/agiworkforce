/**
 * E2B executor factory: the live @e2b/code-interpreter binding.
 *
 * Gated + fail-closed: returns null unless E2B is configured (see ./gate.ts). When
 * configured, creates a resource-bounded sandbox session and returns an E2BExecutor
 * that proxies runCode / file ops to it. A failure at any step (SDK missing, sandbox
 * create error, op error) fails CLOSED, the router surfaces an explicit error to the
 * model, never a silent no-op and never a provider-native fallback.
 *
 * Session scope: when an authenticated tenant/user/conversation scope is passed, ONE
 * sandbox + one code-context per language is reused across every execution-tool call in
 * that owned conversation (state persists, variables/imports survive across turns).
 * The scoped mapping lives in Redis (./session-store.ts) so it survives across serverless
 * invocations without allowing a conversation id alone to resume another user's sandbox.
 * `pauseE2BSession()` (called by the tool loop at turn end)
 * stops billing while preserving state; the next request's `getE2BExecutor()` resumes
 * it via `Sandbox.connect()`, which auto-resumes a paused sandbox. `killE2BSession()`
 * (called on conversation delete, or as a safety net) releases it for good.
 *
 * Without a `conversationId` (e.g. a bare API caller with no conversation), the
 * caller passes a `chat_run` scope: the sandbox is quota-checked and billed like
 * any other, and the caller kills it with `killE2BSession()` when the run ends.
 * A call with no owner scope is refused.
 */
import 'server-only';
import { randomUUID } from 'node:crypto';

import {
  SANDBOX_COMPUTE_RATE_ENV,
  SANDBOX_MINIMUM_FUNDED_RUN_MS,
  getPlanMaxSandboxes,
  getPlanSandboxTtlMs,
  isFreeBillingPlanTier,
  type CloudCodeNetworkAccess,
  type NotebookCellOutput,
} from '@agiworkforce/types';
import { CLOUD_CODE_HARNESS_COMMAND_DEADLINE_MS } from '@/lib/deadline-policy';
import { logger } from '@/lib/logger';
import {
  resolveEntitlementBundle,
  usageAllowanceSubject,
} from '@/lib/services/effective-subscription-service';
import { buildServerProviderAdapter } from '@/lib/services/provider-adapter-service';
import {
  CODE_RUN_STOPPED_MESSAGE,
  MAX_EXECUTION_OUTPUT_BYTES,
  type BoundedFileRead,
  type CommandExecutionResult,
  type E2BExecutor,
  type ExecutionResult,
  type SandboxFileEntry,
  type SandboxReadOutcome,
  type StagedStorageRecord,
} from './types';
import { e2bExecutionEnabled } from './gate';
import {
  guardGoneSandbox,
  isSandboxGone,
  SandboxEndedError,
  trackExecutorSandboxEnd,
} from './sandbox-gone-guard';
import { sandboxStepFailure, type SandboxStepContext } from './execution-tools';
import { e2bChatTemplate } from './chat-template';
import { tracedCodeAction } from '@/lib/observability/code-action-span';
import { activeSpan } from '@/lib/observability/span';
import { pythonFigureProvenanceBootstrap } from './python-figure-provenance';

import { traceSandboxExecutor } from './tracing';
import {
  codeExecutionUnavailableMessage,
  fundedSandboxLifetimeNotice,
  type E2BUnavailableCause,
} from './unavailability';
import {
  harnessCredentialSpecs,
  harnessIsProxyCovered,
  harnessProxyBaseUrlEnv,
  templateComputeShape,
  type HarnessCredentialSpec,
} from './templates';
import { storableText } from '@/lib/storable-text';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { egressNeedsProxy } from './network-policy';
import { providerProxyBaseUrl, providerProxyHost } from './provider-proxy';
import { invalidateCachedProviderProxyAccess } from './provider-proxy-access-cache';
import { mintProviderProxyToken } from './provider-proxy-token';
import type { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import {
  admittedSandboxLifetimeMs,
  getSandboxComputeMicrousdPerSecond,
  markSandboxComputeStarted,
  meterSandboxComputeInterval,
  releaseSandboxComputeReservation,
  reserveSandboxComputeInterval,
  sandboxComputeIsPriceable,
  type SandboxComputeReservationRecord,
} from './compute-metering';
import {
  AGENT_HOME_METADATA_KEY,
  CHAT_SANDBOX_NETWORK_ACCESS,
  getE2BSession,
  lookupE2BSession,
  saveE2BSession,
  deleteE2BSession,
  withUserSandboxLock,
  type E2BSession,
  type StoredContext,
  type E2BSessionScope,
} from './session-store';

const E2B_SANDBOX_TIMEOUT_MS = 60_000;

const E2B_CONVERSATION_TIMEOUT_MS = 10 * 60_000;
const E2B_COMMAND_TIMEOUT_MS = 60_000;
const MILLISECONDS_PER_SECOND = 1_000;
const E2B_MAX_COMMAND_TIMEOUT_MS = CLOUD_CODE_HARNESS_COMMAND_DEADLINE_MS;
const ALL_OUTBOUND_TRAFFIC = '0.0.0.0/0';
const TRUSTED_CODE_HOSTS = [
  'github.com',
  'api.github.com',
  'raw.githubusercontent.com',
  'objects.githubusercontent.com',
  'registry.npmjs.org',
  'npmjs.com',
  'pypi.org',
  'files.pythonhosted.org',
] as const;

/**
 * GOV-4: the per-user sandbox allowance and conversation lifetime are plan
 * dimensions (`BILLING_PLAN_PRODUCT_LIMITS.maxSandboxes` / `.sandboxTtlMs`).
 * Plans grant 0–5 slots under the absolute five-per-user safety ceiling.
 *
 * Free compute is admitted through a separate platform-funded daily allowance;
 * paid tiers retain credit-backed reservations. Local and BYOK remain outside
 * managed sandbox provisioning.
 *
 * Every sandbox is provisioned under an owner scope, so every one is counted
 * and enforced.
 */
function resolveSandboxLimits(planTier: string | null | undefined): {
  maxSandboxes: number;
  ttlMs: number;
} {
  return {
    maxSandboxes: getPlanMaxSandboxes(planTier),
    ttlMs: getPlanSandboxTtlMs(planTier),
  };
}

async function resolveScopePlanTier(scope: E2BSessionScope): Promise<string | null> {
  if (scope.planTier) return scope.planTier;
  try {
    const entitlement = await resolveEntitlementBundle(
      createClaimedUserScopedDb(getNeonDb(), { userId: scope.userId, organizationId: null }),
      scope.userId,
    );
    return usageAllowanceSubject(entitlement).tier;
  } catch (err) {
    logger.error(
      { err, userId: scope.userId },
      '[e2b] plan lookup failed; refusing to create managed compute (fail-closed)',
    );
    return null;
  }
}

type E2BLanguage = 'python' | 'javascript' | 'typescript' | 'r' | 'java' | 'bash';

function mapLanguage(language: string): E2BLanguage {
  const l = language.trim().toLowerCase();
  if (l === 'node' || l === 'js' || l === 'javascript') return 'javascript';
  if (l === 'ts' || l === 'typescript') return 'typescript';
  if (l === 'r' || l === 'java' || l === 'bash' || l === 'python') return l;
  return 'python';
}

async function importSandbox(): Promise<typeof import('@e2b/code-interpreter').Sandbox | null> {
  try {
    const { Sandbox } = await import('@e2b/code-interpreter');
    return Sandbox;
  } catch (err) {
    logger.warn({ err }, '[e2b] @e2b/code-interpreter unavailable; fail-closed');
    return null;
  }
}

async function countUserSandboxes(
  Sandbox: NonNullable<Awaited<ReturnType<typeof importSandbox>>>,
  userId: string,
  stopAt: number,
): Promise<number> {
  const paginator = Sandbox.list({
    query: { metadata: { userId }, state: ['running', 'paused'] },
  });
  let count = 0;
  while (paginator.hasNext && count < stopAt) {
    const page = await paginator.nextItems();
    count += page.length;
  }
  return count;
}

/**
 * Free the slot held by this user's least recently started PAUSED sandbox.
 * Returns whether one was killed. A running sandbox is never touched: it may
 * be another turn's, and only a paused one is certainly idle.
 */
async function evictColdestPausedSandbox(
  Sandbox: NonNullable<Awaited<ReturnType<typeof importSandbox>>>,
  requestingScope: E2BSessionScope,
): Promise<boolean> {
  const { userId } = requestingScope;
  let coldest: { sandboxId: string; startedAt: Date; metadata: Record<string, string> } | null =
    null;
  try {
    const paginator = Sandbox.list({
      query: { metadata: { userId }, state: ['paused'] },
    });
    while (paginator.hasNext) {
      const page = await paginator.nextItems();
      for (const info of page) {
        // An agent home is the person's computer, and a Code session's sandbox
        // holds the only copy of work not yet pushed: neither is a cache.
        if (info.metadata?.[AGENT_HOME_METADATA_KEY] || info.metadata?.['codeSessionId']) continue;
        if (!coldest || info.startedAt.getTime() < coldest.startedAt.getTime()) {
          coldest = {
            sandboxId: info.sandboxId,
            startedAt: info.startedAt,
            metadata: info.metadata ?? {},
          };
        }
      }
    }
  } catch (err) {
    logger.warn({ err, userId }, '[e2b] could not list paused sandboxes to free a slot');
    return false;
  }

  if (!coldest) return false;

  try {
    await Sandbox.kill(coldest.sandboxId);
  } catch (err) {
    logger.warn(
      { err, userId, sandboxId: coldest.sandboxId },
      '[e2b] could not kill the coldest paused sandbox',
    );
    return false;
  }

  // The slot is already free. Clearing the stale mapping is bookkeeping, so a
  // failure here must not turn a successful eviction into a refused turn.
  try {
    const evictedScope = pausedSandboxScope(requestingScope, coldest.metadata);
    if (evictedScope) {
      const mapped = await getE2BSession(evictedScope);
      if (mapped?.sandboxId === coldest.sandboxId) await deleteE2BSession(evictedScope);
    }
  } catch (err) {
    logger.warn(
      { err, userId, sandboxId: coldest.sandboxId },
      '[e2b] evicted sandbox mapping was not cleared',
    );
  }
  logger.info(
    { userId, sandboxId: coldest.sandboxId, startedAt: coldest.startedAt.toISOString() },
    '[e2b] freed a sandbox slot by killing the coldest paused sandbox',
  );
  return true;
}

/**
 * The evicted sandbox belongs to the same tenant and user as the caller, so the
 * scope is rebuilt from theirs rather than from a tenant constant this module
 * would otherwise have to import.
 */
function pausedSandboxScope(
  requestingScope: E2BSessionScope,
  metadata: Record<string, string>,
): E2BSessionScope | null {
  const { tenantId, userId } = requestingScope;
  const conversationId = metadata['conversationId'];
  if (conversationId) return { tenantId, userId, conversationId };
  const chatRunId = metadata['chatRunId'];
  if (chatRunId) return { tenantId, userId, resource: { kind: 'chat_run', id: chatRunId } };
  return null;
}

interface NotebookResultLike {
  text?: string;
  html?: string;
  png?: string;
}

interface NotebookErrorLike {
  name: string;
  value: string;
  traceback?: string;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const buffer = Buffer.from(base64, 'base64');
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
}

/**
 * Ordered outputs for a notebook cell: stdout/stderr first, then one output
 * per result (its richest representation - image over table over text), then
 * the error last if the cell raised. Mirrors how a Jupyter client renders a
 * cell's stream and display-data messages in the order they arrived.
 */
function notebookOutputs(
  stdout: string,
  stderr: string,
  results: readonly NotebookResultLike[],
  error?: NotebookErrorLike,
): NotebookCellOutput[] {
  const outputs: NotebookCellOutput[] = [];
  if (stdout) outputs.push({ kind: 'stream', data: stdout });
  if (stderr) outputs.push({ kind: 'stream', data: stderr });
  for (const result of results) {
    if (result?.png) outputs.push({ kind: 'image', data: result.png });
    else if (result?.html) outputs.push({ kind: 'html', data: result.html });
    else if (result?.text) outputs.push({ kind: 'stream', data: result.text });
  }
  if (error) {
    const traceback = error.traceback ? `\n${error.traceback}` : '';
    outputs.push({ kind: 'error', data: `${error.name}: ${error.value}${traceback}` });
  }
  return outputs;
}

const isSandboxEnded = (err: unknown): boolean => err instanceof SandboxEndedError;

const isTemplateError = (err: unknown): boolean =>
  err instanceof Error && err.name === 'TemplateError';

// The filesystem's 404, and only that: an unreachable sandbox or a timed-out
// read says nothing about whether the path exists.
const isMissingPath = (err: unknown): boolean =>
  err instanceof Error && err.name === 'FileNotFoundError';

const toFileEntry = (entry: {
  path: string;
  name: string;
  type?: string;
  size?: number;
  modifiedTime?: Date;
}): SandboxFileEntry => ({
  path: entry.path,
  name: entry.name,
  isDir: entry.type === 'dir',
  byteSize: typeof entry.size === 'number' ? entry.size : 0,
  ...(entry.modifiedTime instanceof Date && Number.isFinite(entry.modifiedTime.getTime())
    ? { modifiedAt: entry.modifiedTime.toISOString() }
    : {}),
});

const foundOrNull = <T>(outcome: SandboxReadOutcome<T>): T | null =>
  outcome.status === 'found' ? outcome.value : null;

const fail = (err: unknown, context: SandboxStepContext): ExecutionResult => ({
  ok: false,
  output: '',
  error: sandboxStepFailure(err, context),
  ...(isSandboxEnded(err) ? { unavailable: true } : {}),
});

function scopeAttribution(scope: E2BSessionScope): {
  conversationId?: string;
  codeSessionId?: string;
} {
  return {
    ...(scope.conversationId ? { conversationId: scope.conversationId } : {}),
    ...(scope.resource?.kind === 'code_session' ? { codeSessionId: scope.resource.id } : {}),
  };
}

function scopeLog(scope: E2BSessionScope | undefined): Record<string, string | undefined> {
  return {
    conversationId: scope?.conversationId,
    resourceKind: scope?.resource?.kind,
    resourceId: scope?.resource?.id,
  };
}

function resolveManagedHarnessCredentialValue(providerId: string): string | undefined {
  try {
    return buildServerProviderAdapter(providerId).config.apiKey;
  } catch (err) {
    logger.warn({ err, providerId }, '[e2b] no managed credential for harness provider');
    return undefined;
  }
}

function resolveProxiedHarnessEnvs(
  scope: E2BSessionScope & { resource: { kind: 'code_session'; id: string } },
  template: string,
  spec: HarnessCredentialSpec,
  sandboxTimeoutMs: number,
): Record<string, string> | undefined {
  const baseUrl = providerProxyBaseUrl(scope.resource.id);
  if (!baseUrl) {
    logger.error(
      { ...scopeLog(scope), template },
      '[e2b] provider-proxy base URL is unavailable (NEXT_PUBLIC_APP_URL unset); omitting the harness credential',
    );
    return undefined;
  }
  const token = mintProviderProxyToken(
    { sessionId: scope.resource.id, userId: scope.userId, providerId: spec.providerId },
    sandboxTimeoutMs,
  );
  const baseUrlEnvVar = harnessProxyBaseUrlEnv(template);
  return { [spec.envVar]: token, ...(baseUrlEnvVar ? { [baseUrlEnvVar]: baseUrl } : {}) };
}

function resolveHarnessEnvs(
  scope: E2BSessionScope | undefined,
  template: string | null,
  sandboxTimeoutMs: number,
): Record<string, string> | undefined {
  if (!scope || !template || scope.isolated) return undefined;
  if (scope.explicitCredential) {
    return { [scope.explicitCredential.envVar]: scope.explicitCredential.value };
  }
  const specs = harnessCredentialSpecs(template);
  if (specs.length === 0) return undefined;
  if (scope.resource?.kind === 'code_session') {
    if (!harnessIsProxyCovered(template)) {
      logger.warn(
        { ...scopeLog(scope), template },
        '[e2b] harness has no verified credential proxy; withholding the managed key rather than injecting it unproxied',
      );
      return undefined;
    }
    return resolveProxiedHarnessEnvs(
      scope as E2BSessionScope & { resource: { kind: 'code_session'; id: string } },
      template,
      specs[0]!,
      sandboxTimeoutMs,
    );
  }
  const envs: Record<string, string> = {};
  for (const spec of specs) {
    const value = resolveManagedHarnessCredentialValue(spec.providerId);
    if (value) envs[spec.envVar] = value;
  }
  return Object.keys(envs).length > 0 ? envs : undefined;
}

function resolveAllowOutHosts(
  networkAccess: CloudCodeNetworkAccess,
  extraHosts: readonly string[] | undefined,
): string[] {
  const hosts = new Set<string>();
  const proxyHost = providerProxyHost();
  if (proxyHost) hosts.add(proxyHost);
  if (networkAccess === 'trusted') {
    for (const host of TRUSTED_CODE_HOSTS) hosts.add(host);
  }
  for (const host of extraHosts ?? []) {
    // A wildcard lets every subdomain through, wherever its owner points it, and
    // no lookup can show those stay off private addresses. New sessions refuse
    // one before creation; this drops any a saved session or environment still
    // carries, so a resume never opens it.
    if (isWildcardHost(host)) continue;
    hosts.add(host);
  }
  return [...hosts];
}

const S_IFMT = 0o170000;
const S_IFREG = 0o100000;
const BOUNDED_READ_IDLE_MS = 5_000;

function isWildcardHost(host: string): boolean {
  return host.includes('*');
}

function createNetworkOptions(
  scope: E2BSessionScope | undefined,
  extraHosts?: readonly string[],
): {
  allowInternetAccess?: boolean;
  network?: { allowOut?: string[]; denyOut?: string[] };
} {
  // A sandbox with no declared policy inherits the chat-sandbox default
  // ('trusted': a github/npm/pypi allowlist over deny-all egress) rather than the
  // SDK's internet-open default. This covers both a scope-less sandbox and a
  // scoped chat conversation that declares no networkAccess, so execute_code can
  // still install packages while arbitrary exfiltration stays blocked.
  if (scope?.isolated) return { allowInternetAccess: false };
  const networkAccess = scope?.networkAccess ?? CHAT_SANDBOX_NETWORK_ACCESS;
  if (networkAccess === 'full') return { allowInternetAccess: true };
  const allowOut = resolveAllowOutHosts(networkAccess, extraHosts);
  if (allowOut.length === 0) return { allowInternetAccess: false };
  return { network: { allowOut, denyOut: [ALL_OUTBOUND_TRAFFIC] } };
}

function updateNetworkOptions(
  scope: E2BSessionScope,
  extraHosts?: readonly string[],
): {
  allowInternetAccess?: boolean;
  allowOut?: string[];
  denyOut?: string[];
} {
  if (scope.isolated) return { allowInternetAccess: false };
  const networkAccess = scope.networkAccess ?? CHAT_SANDBOX_NETWORK_ACCESS;
  if (networkAccess === 'full') return { allowInternetAccess: true };
  const allowOut = resolveAllowOutHosts(networkAccess, extraHosts);
  if (allowOut.length === 0) return { allowInternetAccess: false };
  return { allowOut, denyOut: [ALL_OUTBOUND_TRAFFIC] };
}

function truncateUtf8(value: string, maxBytes: number): string {
  if (Buffer.byteLength(value, 'utf8') <= maxBytes) return value;
  const bytes = Buffer.from(value, 'utf8').subarray(0, maxBytes);
  return `${bytes.toString('utf8')}\n[output truncated]`;
}

/** What a code run printed, cut to `maxBytes` and free of what a Postgres text or jsonb column refuses. */
function printedText(value: string, maxBytes: number): string {
  return truncateUtf8(storableText(value), maxBytes);
}

/**
 * A branch name reaches git as part of a shell string here, so the executor
 * refuses anything but a plain ref rather than trusting every caller to have
 * validated it. Matches GIT_REF_RE in cloud-code-session-service.ts.
 */
const SANDBOX_GIT_BRANCH_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,254}$/;
const UNSAFE_GIT_BRANCH_MESSAGE = 'Refused a branch name that is not a plain git ref';
const GIT_STATUS_COMMAND = 'git status --porcelain=v1 --untracked-files=all';
const GIT_CURRENT_BRANCH_COMMAND = 'git rev-parse --abbrev-ref HEAD';
const GIT_DIFF_COMMAND = 'git --no-pager diff --no-color';
const GIT_RESTORE_COMMAND = 'git restore --source=HEAD --staged --worktree --';
const GIT_REMOVE_COMMAND = 'git rm -f --quiet --';
const GIT_CLEAN_COMMAND = 'git clean -f --quiet --';

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function gitPathCommand(command: string, files: string[]): string {
  return `${command} ${files.map(shellQuote).join(' ')}`;
}

const GIT_NON_INTERACTIVE_ENV = { GIT_TERMINAL_PROMPT: '0' };

function gitOnlyCommitCommand(
  path: string,
  message: string,
  only: readonly string[],
  authorName: string | undefined,
  authorEmail: string | undefined,
): string {
  const identity = [
    ...(authorName ? ['-c', `user.name=${authorName}`] : []),
    ...(authorEmail ? ['-c', `user.email=${authorEmail}`] : []),
  ];
  return [
    'git',
    '-C',
    path,
    '--literal-pathspecs',
    ...identity,
    'commit',
    '-m',
    message,
    '--only',
    '--',
    ...only,
  ]
    .map(shellQuote)
    .join(' ');
}

/**
 * `stdout` and `stderr` keep every byte the command printed: a caller may parse
 * a NUL-separated listing, so whoever stores them cleans them. `output` is the
 * text for a reader.
 */
function commandResult(
  stdoutValue: unknown,
  stderrValue: unknown,
  exitCodeValue: unknown,
  errorValue?: unknown,
): CommandExecutionResult {
  const perStreamLimit = Math.floor(MAX_EXECUTION_OUTPUT_BYTES / 2);
  const stdout = truncateUtf8(typeof stdoutValue === 'string' ? stdoutValue : '', perStreamLimit);
  const stderr = truncateUtf8(typeof stderrValue === 'string' ? stderrValue : '', perStreamLimit);
  const exitCode = Number.isInteger(exitCodeValue) ? Number(exitCodeValue) : 1;
  const error =
    typeof errorValue === 'string' && errorValue.trim()
      ? errorValue
      : exitCode === 0
        ? undefined
        : `Command exited with status ${exitCode}`;
  return {
    ok: exitCode === 0,
    output: storableText([stdout, stderr].filter(Boolean).join('\n')) || '(no output)',
    stdout,
    stderr,
    exitCode,
    ...(error ? { error } : {}),
  };
}

const COMMAND_STOPPED_MESSAGE = 'The command was stopped before it finished.';

interface ThrownCommandExit {
  stdout?: unknown;
  stderr?: unknown;
  exitCode: number;
  error?: unknown;
  message?: unknown;
}

// Only a throw that carries the command's own exit code is the command's
// result; its output and exit code reach the caller unchanged. The SDK exposes
// these fields as getters, so they are read by property access.
function thrownCommandExit(err: unknown): ThrownCommandExit | null {
  if (typeof err !== 'object' || err === null) return null;
  return Number.isInteger((err as { exitCode?: unknown }).exitCode)
    ? (err as ThrownCommandExit)
    : null;
}

function commandCatchResult(
  err: unknown,
  context: SandboxStepContext,
  signal?: AbortSignal,
): CommandExecutionResult {
  const exited = thrownCommandExit(err);
  if (exited) {
    return commandResult(
      exited.stdout,
      exited.stderr,
      exited.exitCode,
      exited.error ?? exited.message,
    );
  }
  if (signal?.aborted) return commandResult('', '', 1, COMMAND_STOPPED_MESSAGE);
  return {
    ...commandResult('', '', 1, sandboxStepFailure(err, context)),
    ...(isSandboxEnded(err) ? { unavailable: true } : {}),
  };
}

export async function pauseE2BSession(scope: E2BSessionScope): Promise<void> {
  const session = await getE2BSession(scope);
  if (!session) return;
  const Sandbox = await importSandbox();
  if (!Sandbox) return;
  let paused = false;
  try {
    await Sandbox.pause(session.sandboxId);
    paused = true;
  } catch (pauseError) {
    logger.warn({ err: pauseError, ...scopeLog(scope) }, '[e2b] pause failed; reconciling state');
  }
  if (paused) {
    await closeBillableInterval(scope, session, 'pause');
    return;
  }

  try {
    const info = await Sandbox.getInfo(session.sandboxId);
    paused = info.state === 'paused';
  } catch (infoError) {
    logger.warn({ err: infoError, ...scopeLog(scope) }, '[e2b] pause state lookup failed');
  }
  if (paused) {
    await closeBillableInterval(scope, session, 'pause');
    return;
  }

  try {
    await Sandbox.pause(session.sandboxId);
    paused = true;
  } catch (retryError) {
    logger.warn({ err: retryError, ...scopeLog(scope) }, '[e2b] pause retry failed');
  }
  if (paused) {
    await closeBillableInterval(scope, session, 'pause');
    return;
  }

  // The sandbox holds the session's clone, so it is never the price of a pause
  // the provider refused. It pauses itself at its timeout; what it ran up to now
  // is settled here, so the person is not billed for the time it idles until then.
  if (scope.resource?.kind === 'code_session') {
    logger.error(
      { sandboxId: session.sandboxId, ...scopeLog(scope) },
      '[e2b] could not pause a Code session sandbox; keeping it for its own timeout to pause',
    );
    await closeBillableInterval(scope, session, 'pause');
    return;
  }

  try {
    await Sandbox.kill(session.sandboxId);
  } catch (killError) {
    logger.error(
      { err: killError, sandboxId: session.sandboxId, ...scopeLog(scope) },
      '[e2b] could not confirm pause or release; keeping the compute interval open',
    );
    return;
  }
  try {
    await closeBillableInterval(scope, session, 'kill');
  } finally {
    await deleteE2BSession(scope);
  }
  logger.warn(
    { sandboxId: session.sandboxId, ...scopeLog(scope) },
    '[e2b] released sandbox after repeated pause failure; session state cannot be resumed',
  );
}

async function closeBillableInterval(
  scope: E2BSessionScope,
  session: E2BSession,
  reason: 'pause' | 'kill' | 'reclaim',
): Promise<void> {
  const startedAtMs = session.activeSinceMs;
  if (typeof startedAtMs !== 'number') {
    if (reason === 'pause' && session.computeReservation) {
      const { computeReservation: _settled, ...rest } = session;
      await saveE2BSession(scope, rest);
    }
    return;
  }

  const shape = await templateComputeShape(session.templateId ?? scope.templateId);
  await meterSandboxComputeInterval({
    userId: scope.userId,
    sandboxId: session.sandboxId,
    ...scopeAttribution(scope),
    ...(shape.vcpuCount === null ? {} : { vcpuCount: shape.vcpuCount }),
    ...(shape.memoryGib === null ? {} : { memoryGib: shape.memoryGib }),
    ...(session.computeMicrousdPerSecond === undefined
      ? {}
      : { snapshotMicrousdPerSecond: session.computeMicrousdPerSecond }),
    ...(session.computeReservation === undefined
      ? {}
      : { reservation: session.computeReservation }),
    startedAtMs,
    endedAtMs: Date.now(),
    reason,
  });

  if (reason === 'pause') {
    const { activeSinceMs: _closed, computeReservation: _settled, ...rest } = session;
    await saveE2BSession(scope, rest);
  }
}

export { closeBillableInterval };

/**
 * Whether a connect failed because the sandbox is gone: the control plane's 404
 * on connect, or the proxy's own sentence for a sandbox that is not there.
 */
function sandboxNoLongerExists(err: unknown): boolean {
  return (err instanceof Error && err.name === 'SandboxNotFoundError') || isSandboxGone(err);
}

async function releaseUnreachableSandbox(
  scope: E2BSessionScope,
  session: E2BSession,
): Promise<void> {
  await closeBillableInterval(scope, session, 'kill');
  try {
    const Sandbox = await importSandbox();
    if (Sandbox) await Sandbox.kill(session.sandboxId);
  } catch (err) {
    logger.warn(
      { err, sandboxId: session.sandboxId, ...scopeLog(scope) },
      '[e2b] unreachable sandbox could not be released; the reclaim sweeper is the backstop',
    );
  }
  await deleteE2BSession(scope);
}

/**
 * Permanently release the conversation's sandbox (conversation deleted, or an idle
 * safety net). Best-effort; also clears the Redis mapping so nothing tries to resume a
 * killed sandbox.
 */
export async function killE2BSession(scope: E2BSessionScope): Promise<void> {
  const session = await getE2BSession(scope);
  if (!session) {
    await deleteE2BSession(scope);
    return;
  }
  await closeBillableInterval(scope, session, 'kill');
  try {
    const Sandbox = await importSandbox();
    if (Sandbox) await Sandbox.kill(session.sandboxId);
  } catch (err) {
    logger.warn({ err, ...scopeLog(scope) }, '[e2b] kill failed');
  } finally {
    await deleteE2BSession(scope);
  }
}

export interface E2BSessionProcessTermination {
  sandboxId: string | null;
  /** Processes this pass killed, browsers and coding-agent CLIs included. */
  killed: number;
  /** Still listed after the pass; the sandbox pause or kill is the backstop. */
  survived: number;
}

const NO_PROCESSES: E2BSessionProcessTermination = { sandboxId: null, killed: 0, survived: 0 };

/**
 * Kill what the session is running right now, without taking the sandbox away.
 *
 * A stop is recorded by a different request than the one driving the turn, so
 * the shell command, browser or agent CLI already in flight has no signal to
 * observe and would otherwise run to completion. The workspace is deliberately
 * left intact: the work done up to the stop is the reader's to review.
 *
 * Processes the template itself started carry a tag and are left alone; killing
 * them would break a sandbox that is meant to survive the stop.
 */
export async function terminateE2BSessionProcesses(
  scope: E2BSessionScope,
): Promise<E2BSessionProcessTermination> {
  const session = await getE2BSession(scope);
  if (!session) return NO_PROCESSES;
  const Sandbox = await importSandbox();
  if (!Sandbox) return { ...NO_PROCESSES, sandboxId: session.sandboxId };

  try {
    const sandbox = await Sandbox.connect(session.sandboxId);
    const listWorkloads = async (): Promise<{ pid: number }[]> => {
      const processes = await sandbox.commands.list();
      return processes.filter((process) => !process.tag);
    };
    const running = await listWorkloads();
    let killed = 0;
    for (const process of running) {
      const stopped = await sandbox.commands.kill(process.pid).catch((err: unknown) => {
        logger.warn(
          { err, pid: process.pid, ...scopeLog(scope) },
          '[e2b] could not kill a sandbox process on stop',
        );
        return false;
      });
      if (stopped) killed += 1;
    }
    const survived = running.length === 0 ? 0 : (await listWorkloads().catch(() => [])).length;
    return { sandboxId: session.sandboxId, killed, survived };
  } catch (err) {
    logger.warn({ err, ...scopeLog(scope) }, '[e2b] sandbox processes could not be terminated');
    return { ...NO_PROCESSES, sandboxId: session.sandboxId };
  }
}

export interface E2BCredentialRevocation extends E2BSessionProcessTermination {
  /** The cached ALLOWED gate decision for this session was dropped. */
  gateCacheCleared: boolean;
}

/**
 * Take the session's managed credential out of use, explicitly rather than as a
 * side effect of teardown.
 *
 * The credential is a proxy token minted into the sandbox environment, so the
 * processes carrying it are killed first; then the cached ALLOWED gate decision
 * is dropped, so a call that slips out re-reads the gate from the database
 * instead of riding a decision taken before the stop.
 */
export async function revokeE2BSessionCredentials(
  scope: E2BSessionScope,
): Promise<E2BCredentialRevocation> {
  const terminated = await terminateE2BSessionProcesses(scope);
  const sessionId = scope.resource?.kind === 'code_session' ? scope.resource.id : null;
  if (!sessionId) return { ...terminated, gateCacheCleared: false };
  await invalidateCachedProviderProxyAccess(sessionId);
  return { ...terminated, gateCacheCleared: true };
}

export const getE2BExecutor = tracedCodeAction(
  'sandbox_provision',
  async function getE2BExecutor(
    scope: E2BSessionScope,
    onUnavailable?: (cause: E2BUnavailableCause, refusal?: ManagedUsageRequestError) => void,
  ): Promise<E2BExecutor | null> {
    // The span is held rather than looked up: a refusal decided inside a nested
    // span would otherwise settle that one and leave this one ok.
    const provisionSpan = activeSpan();
    let budgetRefusal: ManagedUsageRequestError | undefined;
    const refuse = (cause: E2BUnavailableCause): void => {
      provisionSpan?.refuse(cause, codeExecutionUnavailableMessage(cause));
      onUnavailable?.(cause, budgetRefusal);
    };
    const unavailable = (cause: E2BUnavailableCause): null => {
      refuse(cause);
      return null;
    };
    if (!e2bExecutionEnabled()) return unavailable('not-configured');
    if (!scope?.userId) {
      logger.error(
        { scoped: Boolean(scope) },
        '[e2b] refusing to provision: a sandbox without an owner scope is never quota-checked or billed (fail-closed)',
      );
      return unavailable('policy');
    }

    if (!sandboxComputeIsPriceable()) {
      logger.error(
        { env: SANDBOX_COMPUTE_RATE_ENV, ...(scope ? scopeLog(scope) : {}) },
        '[e2b] sandbox compute has no configured price; refusing to provision (fail-closed)',
      );
      return unavailable('not-configured');
    }

    const conversationId = scope?.conversationId;
    const codeSessionId = scope?.resource?.kind === 'code_session' ? scope.resource.id : undefined;

    const Sandbox = await importSandbox();
    if (!Sandbox) return unavailable('not-configured');
    const SandboxCtor = Sandbox;

    type SandboxInstance = InstanceType<typeof Sandbox>;

    // A Code session's sandbox holds its clone and commits, so only the call
    // that provisions the session may create one. Every later call attaches to
    // that sandbox or is refused: an empty one in its place answers every git
    // step with "not a git repository", which reads as git refusing the step.
    const attachOnly = scope.resource?.kind === 'code_session' && !scope.provisionsCodeSession;
    let existingSession: E2BSession | null;
    if (attachOnly) {
      const found = await lookupE2BSession(scope);
      if (found.status === 'unreadable') return unavailable('provider-error');
      if (found.status === 'missing') {
        logger.warn(scopeLog(scope), '[e2b] the Code session has no sandbox; refusing to attach');
        return unavailable('sandbox-ended');
      }
      existingSession = found.session;
    } else {
      existingSession = await getE2BSession(scope);
    }

    let planTier: string | null = null;
    let maxSandboxes: number | null = null;
    let planTtlMs = 0;
    if (scope) {
      planTier = await resolveScopePlanTier(scope);
      if (planTier === null) return unavailable('provider-error');
      const limits = resolveSandboxLimits(planTier);
      maxSandboxes = limits.maxSandboxes;
      planTtlMs = limits.ttlMs;
      if (maxSandboxes !== null && maxSandboxes <= 0) {
        logger.warn(
          { userId: scope.userId, planTier, ...scopeLog(scope) },
          '[e2b] plan does not include managed sandboxes; refusing (fail-closed)',
        );
        return unavailable('no-capacity');
      }
      if (planTtlMs <= 0) {
        logger.warn(
          { userId: scope.userId, planTier, ...scopeLog(scope) },
          '[e2b] plan grants no managed sandbox lifetime; refusing (fail-closed)',
        );
        return unavailable('no-capacity');
      }
      if (
        isFreeBillingPlanTier(planTier) &&
        scope.templateId &&
        harnessCredentialSpecs(scope.templateId).length > 0 &&
        !scope.explicitCredential
      ) {
        logger.warn(
          { userId: scope.userId, template: scope.templateId, ...scopeLog(scope) },
          '[e2b] refusing managed harness credential for a Free sandbox',
        );
        return unavailable('policy');
      }
    }

    const planLifetimeMs = planTtlMs || E2B_CONVERSATION_TIMEOUT_MS;
    const admittedTimeoutMs = scope
      ? admittedSandboxLifetimeMs(planLifetimeMs, scope.releaseByMs)
      : E2B_SANDBOX_TIMEOUT_MS;
    // An isolated sandbox is admitted, billed and timed out for its own short life.
    const plannedTimeoutMs =
      scope?.isolated && scope.isolatedLifetimeMs
        ? Math.min(admittedTimeoutMs, scope.isolatedLifetimeMs)
        : admittedTimeoutMs;
    let sandboxTimeoutMs = plannedTimeoutMs;
    let lifetimeNotice: string | null = null;
    const metadata: Record<string, string> = {};
    if (conversationId) metadata['conversationId'] = conversationId;
    if (codeSessionId) metadata['codeSessionId'] = codeSessionId;
    if (scope?.resource?.kind === 'chat_run') metadata['chatRunId'] = scope.resource.id;
    if (scope?.userId) metadata['userId'] = scope.userId;
    const template = scope?.templateId?.trim() || e2bChatTemplate();
    if (
      scope &&
      egressNeedsProxy(
        scope.networkAccess ?? CHAT_SANDBOX_NETWORK_ACCESS,
        template,
        Boolean(scope.explicitCredential),
        scope.extraHosts?.length ?? 0,
      )
    ) {
      logger.warn(
        { ...scopeLog(scope), template },
        '[e2b] refusing widened egress: a managed credential would enter the sandbox unproxied (fail-closed)',
      );
      return unavailable('policy');
    }
    const provisioningRate = getSandboxComputeMicrousdPerSecond(
      await templateComputeShape(template),
    );
    if (scope && provisioningRate <= 0) {
      logger.error(
        { ...scopeLog(scope), template },
        '[e2b] refusing to provision: sandbox compute has no resolvable rate, so its seconds could not be billed (fail-closed)',
      );
      return unavailable('policy');
    }
    const computeMicrousdPerSecond = provisioningRate > 0 ? provisioningRate : undefined;

    // A reconnect restarts the provider's timeout, so a resumed interval may only
    // run for what its hold still funds. One that funds less than a minimum run,
    // or ends before this caller releases the sandbox, is replaced: an interval a
    // short caller left open must not time the sandbox out under a longer one.
    // The replacement is admitted before the open interval is settled, so a
    // refusal leaves the sandbox running only on the hold that already funds it.
    let supersededInterval: E2BSession | null = null;
    const resumed = existingSession;
    if (scope && resumed?.activeSinceMs !== undefined && resumed.computeReservation) {
      const rate = resumed.computeMicrousdPerSecond ?? provisioningRate;
      const fundedMs =
        rate > 0
          ? Math.floor(
              (resumed.computeReservation.estimatedCostMicrousd / rate) * MILLISECONDS_PER_SECOND,
            )
          : 0;
      const leftMs = fundedMs - (Date.now() - resumed.activeSinceMs);
      const neededMs =
        scope.releaseByMs === undefined ? SANDBOX_MINIMUM_FUNDED_RUN_MS : plannedTimeoutMs;
      if (leftMs < neededMs) {
        supersededInterval = resumed;
      } else {
        sandboxTimeoutMs = Math.min(planLifetimeMs, leftMs);
      }
    }

    // Each active interval is admitted before create or reconnect. Pause settles
    // that interval, so a later resume needs a new hold even for the same sandbox.
    let computeReservation: SandboxComputeReservationRecord | undefined =
      supersededInterval || existingSession?.activeSinceMs === undefined
        ? undefined
        : existingSession.computeReservation;
    let reservationAdmittedForThisAttempt = false;
    const holdSandboxLifetime = async (): Promise<E2BUnavailableCause | null> => {
      const tier = planTier;
      if (!scope || tier === null || computeReservation) return null;
      const reserved = await reserveSandboxComputeInterval({
        userId: scope.userId,
        planTier: tier,
        templateId: template,
        ...(conversationId ? { conversationId } : {}),
        ...(codeSessionId ? { codeSessionId } : {}),
        microusdPerSecond: provisioningRate,
        ttlMs: plannedTimeoutMs,
        freeTurnHold: scope.freeTurnHold,
        parentIdempotencyKey: scope.parentManagedUsageKey,
      });
      if (reserved.outcome === 'refused') {
        logger.warn(
          { ...scopeLog(scope), code: reserved.error.code, status: reserved.error.status },
          '[e2b] refusing to provision: sandbox compute could not be reserved (fail-closed)',
        );
        if (reserved.error.status === 402 || reserved.error.status === 429) {
          budgetRefusal = reserved.error;
          // The Free program's own refusal, a busy day above all, is no limit of this account.
          return reserved.error.freeReason ? 'provider-error' : 'over-quota';
        }
        return 'provider-error';
      }
      computeReservation = reserved.reservation;
      reservationAdmittedForThisAttempt = true;
      sandboxTimeoutMs = reserved.ttlMs;
      lifetimeNotice =
        reserved.ttlMs < plannedTimeoutMs ? fundedSandboxLifetimeNotice(reserved.ttlMs) : null;
      return null;
    };
    const provisioningRefusal = await holdSandboxLifetime();
    if (provisioningRefusal) return unavailable(provisioningRefusal);
    const abandonReservation = async (reason: string): Promise<null> => {
      if (scope && computeReservation && reservationAdmittedForThisAttempt) {
        await releaseSandboxComputeReservation({
          userId: scope.userId,
          reservation: computeReservation,
          reason,
        });
        computeReservation = undefined;
        reservationAdmittedForThisAttempt = false;
      }
      return null;
    };
    if (scope && supersededInterval) {
      await closeBillableInterval(scope, supersededInterval, 'pause');
      if (attachOnly) {
        // A store that fails on this second read must not read as a gone
        // sandbox: the mapping and the sandbox are still there.
        const reread = await lookupE2BSession(scope);
        if (reread.status === 'unreadable') {
          refuse('provider-error');
          return abandonReservation('code_session_mapping_unreadable');
        }
        existingSession = reread.status === 'found' ? reread.session : null;
      } else {
        existingSession = await getE2BSession(scope);
      }
    }

    const harnessEnvs = resolveHarnessEnvs(scope, template, sandboxTimeoutMs);
    const extraHosts = scope?.extraHosts ?? existingSession?.extraHosts;
    const createOpts = scope
      ? {
          timeoutMs: sandboxTimeoutMs,
          // An isolated sandbox holds nothing worth keeping: it ends, unpaused.
          lifecycle: { onTimeout: scope.isolated ? ('kill' as const) : ('pause' as const) },
          metadata,
          ...(harnessEnvs ? { envs: harnessEnvs } : {}),
          ...createNetworkOptions(scope, extraHosts),
        }
      : { timeoutMs: sandboxTimeoutMs, metadata, ...createNetworkOptions(scope) };

    async function createFresh(): Promise<SandboxInstance | null> {
      const create = async (): Promise<SandboxInstance | null> => {
        try {
          // Sandbox.create is overloaded: (opts) uses the SDK's default image,
          // (template, opts) picks one. The id reaching here has already been
          // matched against the account's catalogue, so it is never client text.
          const sandbox = template
            ? await SandboxCtor.create(template, createOpts)
            : await SandboxCtor.create(createOpts);
          return sandbox as SandboxInstance;
        } catch (err) {
          logger.warn({ err, template }, '[e2b] sandbox create failed; fail-closed');
          refuse('provider-error');
          return null;
        }
      };

      if (!scope?.userId || maxSandboxes === null) return create();

      const limit = maxSandboxes;
      const guarded = await withUserSandboxLock(scope, async () => {
        try {
          let live = await countUserSandboxes(SandboxCtor, scope.userId, limit);
          // A paused sandbox costs nothing to run but still holds a slot, so a
          // user who ran code in `limit` conversations loses code execution
          // entirely until the day-old reaper catches up. Its state is a cache,
          // not the conversation, so the coldest one gives up its slot rather
          // than the turn giving up.
          // An isolated sandbox never takes a slot from the person's own ones.
          if (live >= limit && !scope.isolated) {
            const evicted = await evictColdestPausedSandbox(SandboxCtor, scope);
            if (evicted) live = await countUserSandboxes(SandboxCtor, scope.userId, limit);
          }
          if (live >= limit) {
            logger.warn(
              { userId: scope.userId, live, limit, planTier, ...scopeLog(scope) },
              '[e2b] per-user sandbox quota reached; refusing new sandbox (fail-closed)',
            );
            refuse('no-capacity');
            return null;
          }
        } catch (err) {
          logger.error(
            { err, userId: scope.userId, planTier },
            '[e2b] sandbox quota check failed; refusing new sandbox (fail-closed)',
          );
          refuse('provider-error');
          return null;
        }
        return create();
      });

      if (!guarded.locked) {
        logger.warn(
          { userId: scope.userId, ...scopeLog(scope) },
          '[e2b] could not serialise sandbox creation; refusing (fail-closed)',
        );
        refuse('provider-error');
        return null;
      }
      return guarded.result ?? null;
    }

    let sandbox: SandboxInstance;
    let sandboxId: string;
    const contexts: Record<string, StoredContext> = { ...(existingSession?.contexts ?? {}) };
    let stagedStorage: StagedStorageRecord = { ...(existingSession?.stagedStorage ?? {}) };

    if (scope && existingSession) {
      try {
        sandbox = (await Sandbox.connect(existingSession.sandboxId, {
          timeoutMs: sandboxTimeoutMs,
        })) as SandboxInstance;
        sandboxId = existingSession.sandboxId;
      } catch (err) {
        // A Code session's sandbox holds its clone, so only the provider's
        // answer that it no longer exists ends it; a connection that failed
        // leaves it, and its mapping, for the next attach.
        if (attachOnly && !sandboxNoLongerExists(err)) {
          logger.warn(
            { err, sandboxId: existingSession.sandboxId, ...scopeLog(scope) },
            '[e2b] resume failed; keeping the Code session sandbox for the next attach',
          );
          refuse('provider-error');
          return abandonReservation('sandbox_resume_failed');
        }
        logger.warn(
          { err, sandboxId: existingSession.sandboxId, ...scopeLog(scope) },
          '[e2b] resume failed; releasing the unreachable sandbox',
        );
        // The unreachable sandbox's seconds were just settled against the hold
        // it was admitted under, so the replacement needs an admission of its
        // own rather than inheriting a reservation that is already closed.
        await releaseUnreachableSandbox(scope, existingSession);
        await abandonReservation('sandbox_resume_failed');
        computeReservation = undefined;
        if (attachOnly) return unavailable('sandbox-ended');
        const replacementRefusal = await holdSandboxLifetime();
        if (replacementRefusal) return unavailable(replacementRefusal);
        for (const key of Object.keys(contexts)) delete contexts[key];
        stagedStorage = {};
        const fresh = await createFresh();
        if (!fresh) return abandonReservation('sandbox_create_failed');
        sandbox = fresh;
        sandboxId = fresh.sandboxId;
      }
    } else {
      if (attachOnly) {
        // The mapping went while its open interval was being settled above.
        logger.warn(scopeLog(scope), '[e2b] the Code session has no sandbox; refusing to attach');
        refuse('sandbox-ended');
        return abandonReservation('code_session_sandbox_gone');
      }
      const fresh = await createFresh();
      if (!fresh) return abandonReservation('sandbox_create_failed');
      sandbox = fresh;
      sandboxId = fresh.sandboxId;
    }

    // A refused sandbox is paused for its session to resume, but an isolated
    // one has no session and no executor will dispose it, and a paused sandbox
    // is never killed at its timeout: it is killed now instead.
    const endRefusedSandbox = (id: string): Promise<unknown> =>
      scope?.isolated ? Sandbox.kill(id) : Sandbox.pause(id);

    if (scope?.resource?.kind === 'code_session') {
      try {
        await sandbox.updateNetwork(updateNetworkOptions(scope, extraHosts));
      } catch (err) {
        logger.error(
          { err, userId: scope.userId, codeSessionId, networkAccess: scope.networkAccess },
          '[e2b] code-session network policy could not be enforced; refusing executor',
        );
        refuse('policy');
        try {
          await endRefusedSandbox(sandboxId);
        } catch {
          // The plan timeout remains the billing and lifecycle backstop.
        }
        return abandonReservation('network_policy_unenforceable');
      }
    }

    if (scope && computeReservation && reservationAdmittedForThisAttempt) {
      try {
        await markSandboxComputeStarted({ userId: scope.userId, reservation: computeReservation });
      } catch (err) {
        logger.error(
          { err, userId: scope.userId, sandboxId, ...scopeLog(scope) },
          '[e2b] sandbox start could not be recorded against its reservation, so its seconds could not be billed; refusing executor',
        );
        refuse('provider-error');
        await endRefusedSandbox(sandboxId).catch(() => undefined);
        return abandonReservation('sandbox_start_unrecorded');
      }
    }

    // A caller that reuses an open interval continues it: its seconds are billed
    // from when it was admitted, at the rate its hold was priced at, and what the
    // hold still funds is measured from that same start.
    const continuedInterval =
      computeReservation && !reservationAdmittedForThisAttempt ? existingSession : null;
    const activeSinceMs = continuedInterval?.activeSinceMs ?? Date.now();
    const intervalMicrousdPerSecond =
      continuedInterval?.computeMicrousdPerSecond ?? computeMicrousdPerSecond;
    let intervalHandedToPause = false;
    async function mergeStagedStorage(forget: ReadonlySet<string>): Promise<void> {
      if (!scope) return;
      const stored = await getE2BSession(scope);
      if (stored?.sandboxId !== sandboxId || !stored.stagedStorage) return;
      const others = Object.fromEntries(
        Object.entries(stored.stagedStorage).filter(([assetId]) => !forget.has(assetId)),
      );
      stagedStorage = { ...others, ...stagedStorage };
    }
    function sessionInHand(): E2BSession {
      return {
        sandboxId,
        contexts,
        activeSinceMs,
        ...(scope.networkAccess ? { networkAccess: scope.networkAccess } : {}),
        ...(extraHosts && extraHosts.length > 0 ? { extraHosts } : {}),
        ...(template ? { templateId: template } : {}),
        ...(intervalMicrousdPerSecond === undefined
          ? {}
          : { computeMicrousdPerSecond: intervalMicrousdPerSecond }),
        ...(computeReservation === undefined ? {} : { computeReservation }),
        ...(Object.keys(stagedStorage).length === 0 ? {} : { stagedStorage }),
      };
    }
    async function persistSession(forget: ReadonlySet<string> = new Set()): Promise<void> {
      if (!scope || intervalHandedToPause) return;
      await mergeStagedStorage(forget);
      await saveE2BSession(scope, sessionInHand());
    }

    await persistSession();

    let sandboxEnded = false;
    if (scope) {
      sandbox = guardGoneSandbox(sandbox, async () => {
        sandboxEnded = true;
        intervalHandedToPause = true;
        logger.warn(
          { sandboxId, ...scopeLog(scope) },
          '[e2b] the sandbox ended mid-turn; releasing it so the next turn provisions a fresh one',
        );
        await releaseUnreachableSandbox(scope, sessionInHand());
      });
    }

    async function getContext(language: E2BLanguage): Promise<StoredContext> {
      const cached = contexts[language];
      if (cached) return cached;
      const ctx = await sandbox.createCodeContext({ language });
      const stored: StoredContext = { id: ctx.id, language: ctx.language, cwd: ctx.cwd };
      contexts[language] = stored;
      await persistSession();
      return stored;
    }

    const failStep = (operation: string, err: unknown): ExecutionResult =>
      fail(err, { operation, sandboxId, ...scopeLog(scope) });
    const readOutcome = async <T>(
      operation: string,
      path: string,
      read: () => Promise<T>,
    ): Promise<SandboxReadOutcome<T>> => {
      try {
        return { status: 'found', value: await read() };
      } catch (err) {
        if (isMissingPath(err)) return { status: 'missing' };
        return {
          status: 'failed',
          failure: fail(err, { operation, path, sandboxId, ...scopeLog(scope) }),
        };
      }
    };
    const listFilesOutcome = (path: string): Promise<SandboxReadOutcome<SandboxFileEntry[]>> =>
      readOutcome('listFiles', path, async () => (await sandbox.files.list(path)).map(toFileEntry));
    const readFileOutcome = (path: string): Promise<SandboxReadOutcome<Uint8Array>> =>
      readOutcome('readFile', path, () => sandbox.files.read(path, { format: 'bytes' }));
    const failCommand = (
      operation: string,
      err: unknown,
      signal?: AbortSignal,
    ): CommandExecutionResult =>
      commandCatchResult(err, { operation, sandboxId, ...scopeLog(scope) }, signal);
    const figureExecutionId = randomUUID();
    const figureProvenanceContexts = new Map<string, Promise<void>>();
    const executor: E2BExecutor = {
      async runCode({ language, code, signal }): Promise<ExecutionResult> {
        const interruptions: Array<() => void> = [];
        try {
          const lang = mapLanguage(language);
          // A notebook cell needs the variables a prior cell defined, so a code
          // session's own id persists a context exactly as a chat conversation's
          // id already did; only a scope-less bare-API call stays stateless.
          const context = conversationId || codeSessionId ? await getContext(lang) : undefined;
          if (signal?.aborted) return { ok: false, output: '', error: CODE_RUN_STOPPED_MESSAGE };
          if (signal && context) {
            const interrupt = () => {
              void sandbox.restartCodeContext(context.id).catch((err: unknown) => {
                logger.warn({ err }, '[e2b] a stopped code run could not be interrupted');
              });
            };
            signal.addEventListener('abort', interrupt, { once: true });
            interruptions.push(() => signal.removeEventListener('abort', interrupt));
          }
          const codeOptions = context
            ? { context: { id: context.id, language: context.language, cwd: context.cwd } }
            : { language: lang };
          if (lang === 'python') {
            const contextKey = context?.id ?? 'default-python';
            let initialize = figureProvenanceContexts.get(contextKey);
            if (!initialize) {
              initialize = sandbox
                .runCode(pythonFigureProvenanceBootstrap(figureExecutionId), codeOptions)
                .then((result) => {
                  if (result.error)
                    logger.warn(
                      { sandboxId: sandbox.sandboxId, error: result.error.name },
                      '[e2b] figure output identity unavailable',
                    );
                })
                .catch((err: unknown) => {
                  logger.warn(
                    { err, sandboxId: sandbox.sandboxId },
                    '[e2b] figure output identity unavailable',
                  );
                });
              figureProvenanceContexts.set(contextKey, initialize);
            }
            await initialize;
            if (signal?.aborted) {
              figureProvenanceContexts.delete(contextKey);
              return { ok: false, output: '', error: CODE_RUN_STOPPED_MESSAGE };
            }
          }
          const execution = await sandbox.runCode(code, codeOptions);
          if (signal?.aborted) {
            figureProvenanceContexts.delete(context?.id ?? 'default-python');
            return { ok: false, output: '', error: CODE_RUN_STOPPED_MESSAGE };
          }
          // Bounded here rather than at the caller: what a cell prints is chosen
          // by the executed code, and runCommand already truncates its own
          // streams the same way.
          const perStreamLimit = Math.floor(MAX_EXECUTION_OUTPUT_BYTES / 2);
          const stdout = printedText((execution.logs?.stdout ?? []).join(''), perStreamLimit);
          const stderr = printedText((execution.logs?.stderr ?? []).join(''), perStreamLimit);
          if (execution.error) {
            const traceback = execution.error.traceback ? `\n${execution.error.traceback}` : '';
            return {
              ok: false,
              output: stdout,
              error: `${execution.error.name}: ${execution.error.value}${traceback}`,
              outputs: notebookOutputs(stdout, stderr, [], execution.error),
            };
          }
          const output = printedText(
            [stdout, stderr, printedText(execution.text ?? '', perStreamLimit)]
              .filter(Boolean)
              .join('\n'),
            MAX_EXECUTION_OUTPUT_BYTES,
          );
          const results = (execution.results ?? []) as NotebookResultLike[];
          const pngResults = results
            .map((r) => r?.png)
            .filter((png): png is string => typeof png === 'string' && png.length > 0);
          return {
            ok: true,
            output: output || '(no output)',
            ...(pngResults.length > 0 ? { pngResults } : {}),
            outputs: notebookOutputs(stdout, stderr, results),
          };
        } catch (err) {
          if (signal?.aborted) return { ok: false, output: '', error: CODE_RUN_STOPPED_MESSAGE };
          return failStep('runCode', err);
        } finally {
          for (const release of interruptions) release();
        }
      },
      async writeFile({ path, content, encoding }): Promise<ExecutionResult> {
        try {
          await sandbox.files.write(
            path,
            encoding === 'base64' ? base64ToArrayBuffer(content) : content,
          );
          return { ok: true, output: `Wrote ${path}` };
        } catch (err) {
          return failStep('writeFile', err);
        }
      },
      async writeFileStream({ path, content, signal }): Promise<ExecutionResult> {
        try {
          await sandbox.files.write(path, content, { signal });
          return { ok: true, output: `Wrote ${path}` };
        } catch (err) {
          const failure = failStep('writeFileStream', err);
          return isTemplateError(err) ? { ...failure, unavailable: true } : failure;
        }
      },
      async removeFile(path, options): Promise<ExecutionResult> {
        try {
          if (options?.requestTimeoutMs === undefined) await sandbox.files.remove(path);
          else await sandbox.files.remove(path, { requestTimeoutMs: options.requestTimeoutMs });
          return { ok: true, output: `Removed ${path}` };
        } catch (err) {
          return failStep('removeFile', err);
        }
      },
      storageStaging: {
        async load() {
          await mergeStagedStorage(new Set());
          return { ...stagedStorage };
        },
        async save(record, forget = []) {
          stagedStorage = { ...record };
          await persistSession(new Set(forget));
        },
      },
      async createFolder({ path }): Promise<ExecutionResult> {
        try {
          await sandbox.files.makeDir(path);
          return { ok: true, output: `Created ${path}` };
        } catch (err) {
          return failStep('createFolder', err);
        }
      },
      async runCommand({ command, cwd, timeoutMs, signal }): Promise<CommandExecutionResult> {
        try {
          const result = await sandbox.commands.run(command, {
            ...(cwd ? { cwd } : {}),
            ...(harnessEnvs ? { envs: harnessEnvs } : {}),
            ...(signal ? { signal } : {}),
            timeoutMs: Math.min(
              E2B_MAX_COMMAND_TIMEOUT_MS,
              Math.max(1_000, timeoutMs ?? E2B_COMMAND_TIMEOUT_MS),
            ),
          });
          return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
        } catch (err) {
          return failCommand('runCommand', err, signal);
        }
      },
      git: {
        async clone({
          url,
          path,
          branch,
          depth,
          username,
          password,
          timeoutMs,
        }): Promise<CommandExecutionResult> {
          try {
            const result = await sandbox.git.clone(url, {
              path,
              ...(branch ? { branch } : {}),
              ...(depth !== undefined ? { depth } : {}),
              ...(username ? { username } : {}),
              ...(password ? { password } : {}),
              timeoutMs: Math.min(
                E2B_MAX_COMMAND_TIMEOUT_MS,
                Math.max(1_000, timeoutMs ?? E2B_COMMAND_TIMEOUT_MS),
              ),
            });
            return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
          } catch (err) {
            return failCommand('git.clone', err);
          }
        },
        async createBranch({ path, branch }): Promise<CommandExecutionResult> {
          if (!SANDBOX_GIT_BRANCH_RE.test(branch)) {
            return commandResult('', UNSAFE_GIT_BRANCH_MESSAGE, 1, UNSAFE_GIT_BRANCH_MESSAGE);
          }
          try {
            const result = await sandbox.commands.run(`git checkout -b ${branch}`, {
              cwd: path,
              timeoutMs: E2B_COMMAND_TIMEOUT_MS,
            });
            return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
          } catch (err) {
            return failCommand('git.createBranch', err);
          }
        },
        async add({ path, all, files }): Promise<CommandExecutionResult> {
          try {
            const result = await sandbox.git.add(
              path,
              files && files.length > 0 ? { files } : { ...(all ? { all } : {}) },
            );
            return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
          } catch (err) {
            return failCommand('git.add', err);
          }
        },
        async restore({ path, files }): Promise<CommandExecutionResult> {
          try {
            const result = await sandbox.commands.run(gitPathCommand(GIT_RESTORE_COMMAND, files), {
              cwd: path,
              timeoutMs: E2B_COMMAND_TIMEOUT_MS,
            });
            return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
          } catch (err) {
            return failCommand('git.restore', err);
          }
        },
        async remove({ path, files }): Promise<CommandExecutionResult> {
          try {
            const result = await sandbox.commands.run(gitPathCommand(GIT_REMOVE_COMMAND, files), {
              cwd: path,
              timeoutMs: E2B_COMMAND_TIMEOUT_MS,
            });
            return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
          } catch (err) {
            return failCommand('git.remove', err);
          }
        },
        async clean({ path, files }): Promise<CommandExecutionResult> {
          try {
            const result = await sandbox.commands.run(gitPathCommand(GIT_CLEAN_COMMAND, files), {
              cwd: path,
              timeoutMs: E2B_COMMAND_TIMEOUT_MS,
            });
            return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
          } catch (err) {
            return failCommand('git.clean', err);
          }
        },
        async currentBranch({ path }): Promise<CommandExecutionResult> {
          try {
            const result = await sandbox.commands.run(GIT_CURRENT_BRANCH_COMMAND, {
              cwd: path,
              timeoutMs: E2B_COMMAND_TIMEOUT_MS,
            });
            return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
          } catch (err) {
            return failCommand('git.currentBranch', err);
          }
        },
        async status({ path }): Promise<CommandExecutionResult> {
          try {
            const result = await sandbox.commands.run(GIT_STATUS_COMMAND, {
              cwd: path,
              timeoutMs: E2B_COMMAND_TIMEOUT_MS,
            });
            return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
          } catch (err) {
            return failCommand('git.status', err);
          }
        },
        async diff({ path, baseRef }): Promise<CommandExecutionResult> {
          if (baseRef !== undefined && !SANDBOX_GIT_BRANCH_RE.test(baseRef)) {
            return commandResult('', UNSAFE_GIT_BRANCH_MESSAGE, 1, UNSAFE_GIT_BRANCH_MESSAGE);
          }
          try {
            const result = await sandbox.commands.run(
              baseRef ? `${GIT_DIFF_COMMAND} ${baseRef}` : GIT_DIFF_COMMAND,
              { cwd: path, timeoutMs: E2B_COMMAND_TIMEOUT_MS },
            );
            return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
          } catch (err) {
            return failCommand('git.diff', err);
          }
        },
        async commit({
          path,
          message,
          authorName,
          authorEmail,
          only,
        }): Promise<CommandExecutionResult> {
          try {
            const result =
              only && only.length > 0
                ? await sandbox.commands.run(
                    gitOnlyCommitCommand(path, message, only, authorName, authorEmail),
                    { timeoutMs: E2B_COMMAND_TIMEOUT_MS, envs: GIT_NON_INTERACTIVE_ENV },
                  )
                : await sandbox.git.commit(path, message, {
                    ...(authorName ? { authorName } : {}),
                    ...(authorEmail ? { authorEmail } : {}),
                  });
            return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
          } catch (err) {
            return failCommand('git.commit', err);
          }
        },
        async push({
          path,
          remote,
          branch,
          username,
          password,
          timeoutMs,
        }): Promise<CommandExecutionResult> {
          try {
            const result = await sandbox.git.push(path, {
              ...(remote ? { remote } : {}),
              ...(branch ? { branch } : {}),
              ...(username ? { username } : {}),
              ...(password ? { password } : {}),
              timeoutMs: Math.min(
                E2B_MAX_COMMAND_TIMEOUT_MS,
                Math.max(1_000, timeoutMs ?? E2B_COMMAND_TIMEOUT_MS),
              ),
            });
            return commandResult(result.stdout, result.stderr, result.exitCode, result.error);
          } catch (err) {
            return failCommand('git.push', err);
          }
        },
      },
      listFilesOutcome,
      readFileOutcome,
      async listFiles(path): Promise<SandboxFileEntry[] | null> {
        return foundOrNull(await listFilesOutcome(path));
      },
      async readFileBounded(path, { maxBytes, signal }): Promise<BoundedFileRead> {
        try {
          const info = await sandbox.files.getInfo(path, { signal });
          const typeBits = info.mode & S_IFMT;
          if (
            String(info.type) !== 'file' ||
            info.symlinkTarget !== undefined ||
            (typeBits !== 0 && typeBits !== S_IFREG)
          ) {
            return { ok: false, reason: 'not_regular' };
          }
          if (info.size > maxBytes) return { ok: false, reason: 'too_large' };
          // Streamed and cut at the cap: the file can change after the size was read.
          const stream = await sandbox.files.read(path, {
            format: 'stream',
            signal,
            streamIdleTimeoutMs: BOUNDED_READ_IDLE_MS,
          });
          const reader = stream.getReader();
          const chunks: Uint8Array[] = [];
          let total = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > maxBytes) {
              await reader.cancel().catch(() => undefined);
              return { ok: false, reason: 'too_large' };
            }
            chunks.push(value);
          }
          const bytes = new Uint8Array(total);
          let offset = 0;
          for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.byteLength;
          }
          return { ok: true, bytes };
        } catch (err) {
          if (signal.aborted) return { ok: false, reason: 'stopped' };
          logger.warn({ err, path }, '[e2b] bounded read failed');
          return { ok: false, reason: 'missing' };
        }
      },
      async readFileBytes(path): Promise<Uint8Array | null> {
        return foundOrNull(await readFileOutcome(path));
      },
      async pause(): Promise<void> {
        if (!scope) return;
        await persistSession();
        intervalHandedToPause = true;
        await pauseE2BSession(scope);
      },
      async dispose(): Promise<void> {
        if (scope.resource?.kind !== 'chat_run') {
          await persistSession();
          return;
        }
        if (intervalHandedToPause) return;
        intervalHandedToPause = true;
        try {
          await closeBillableInterval(scope, sessionInHand(), 'kill');
        } finally {
          try {
            await sandbox.kill();
          } catch (err) {
            logger.warn({ err, ...scopeLog(scope) }, '[e2b] run sandbox kill failed');
          }
          await deleteE2BSession(scope);
        }
      },
    };

    const notice = lifetimeNotice;
    if (notice) {
      const runCode = executor.runCode.bind(executor);
      let noticeShown = false;
      executor.runCode = async (input) => {
        const result = await runCode(input);
        if (noticeShown) return result;
        noticeShown = true;
        return { ...result, output: result.output ? `${notice}\n${result.output}` : notice };
      };
    }

    const traced = traceSandboxExecutor(executor, {
      sandboxId,
      ...(template ? { template } : {}),
      ...(conversationId ? { conversationId } : {}),
    });
    trackExecutorSandboxEnd(traced, () => sandboxEnded);
    return traced;
  },
);
