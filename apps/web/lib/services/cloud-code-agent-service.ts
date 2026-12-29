import 'server-only';

import { after } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  CancellationSemantics,
  CloudCodeAgentStep,
  CloudCodeSession,
  CloudCodeTurnMode,
  ProviderMessage,
} from '@agiworkforce/types';
import {
  CLOUD_CODE_DEFAULT_TURN_MODE,
  isCloudCodeTurnMode,
  isFlagshipModel,
} from '@agiworkforce/types';
import { revokeE2BSessionCredentials } from '@/lib/e2b/runtime';
import {
  MANAGED_CLOUD_E2B_TENANT_ID,
  managedCloudCodeSessionScope,
  type E2BSessionScope,
} from '@/lib/e2b/session-store';
import { logger } from '@/lib/logger';
import { isAppError } from '@/lib/errors';
import { assertCapabilityAvailable } from '@/lib/feature-flags/capability-gate';
import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import { managedCloudDataRegion } from '@/lib/server/data-region';
import type { RoutingTaskType } from '@agiworkforce/routing';
import { getModelMetadataById } from '@agiworkforce/types';
import { buildServerProviderAdapter } from './provider-adapter-service';
import {
  admitManagedCloudRoute,
  type ManagedCloudPolicySource,
  type ManagedCloudRefused,
} from '@/lib/server/managed-cloud-routing/admission';
import { productionPolicySource } from '@/lib/server/managed-cloud-routing/policy-source';
import { providerKeepsInputsOutOfTraining } from '@agiworkforce/model-registry';
import {
  MODEL_MAY_TRAIN_MESSAGE,
  modelKeepsInputsOutOfTraining,
} from '@/lib/server/provider-training-opt-out';
import { sideCallTrainingOptOut } from '@/lib/server/side-call-training-policy';
import {
  ManagedUsageRequestError,
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest,
  markManagedUsageProviderStarted,
  reserveManagedUsageProviderStep,
  reserveManagedUsageRequest,
  type ManagedUsageRequestReservation,
} from './managed-usage-request-service';
import { resolveEntitlementBundle } from './entitlement-resolution';
import {
  evaluateManagedComputeAccess,
  type ManagedComputeAccessDecision,
} from './managed-compute-access';
import { managedComputeAccessRefusalStatus } from './managed-compute-refusal-status';
import { selectHarnessRunner } from '@/lib/e2b/harnesses';
import { resolveHarnessModel } from '@/lib/e2b/harnesses/model';
import { createCloudCodeToolRunner } from './cloud-code-agent-runner';
import {
  CLOUD_CODE_AGENT_TURN_BUDGET_MS,
  CLOUD_CODE_AGENT_TURN_SANDBOX_HOLD_MS,
} from './cloud-code-turn-budget';
import { cloudCodeGoalPrompt } from './cloud-code-commands';
import { mirrorCloudCodeStopOntoDurableRun } from './cloud-code-durable-run';
import { createHarnessStepProjector, runCloudCodeHarnessTurn } from './cloud-code-harness-turn';
import { readCloudCodeProjectInstructions } from './cloud-code-project-instructions';
import {
  cloudCodeTurnNotificationEvent,
  notifyCloudCodeTurnEvent,
} from './agent-notification-service';
import {
  createObservedProviderUsage,
  observedProviderUsageLedgerCents,
  observedProviderUsageLedgerMicrousd,
} from './managed-usage-accounting-service';
import {
  CLOUD_CODE_AGENT_MAX_STEPS,
  runCloudCodeAgentTurn,
  type CloudCodeAgentEvent,
  type CloudCodeAgentResult,
  type CloudCodePreApproved,
  type CloudCodeToolOutcome,
  type CloudCodeToolRunner,
  type CloudCodeTurnUsage,
  type RunCloudCodeAgentTurnInput,
} from './cloud-code-agent-loop';
import {
  CloudCodeConflictError,
  CloudCodeLimitError,
  CloudCodeNotFoundError,
  type CloudCodeOwner,
  CloudCodeUnavailableError,
  CLOUD_CODE_SESSION_FAILURES,
  CloudCodeValidationError,
  agentStepLabel,
  attachCloudCodeSessionSandbox,
  claimCloudCodeSessionForRun,
  cloudCodeSessionBaseBranch,
  endCloudCodeSessionWithEndedEnvironment,
  getCloudCodeSession,
  parseGitPorcelainStatus,
  releaseCloudCodeSessionAfterRun,
  validateCloudCodeSessionId,
} from './cloud-code-session-service';
import { agentStepChange } from './cloud-code-step-change';
import {
  captureStepCheckpoint,
  checkpointPathFor,
  isRestorableCheckpoint,
  type CloudCodeStepCheckpoint,
} from './cloud-code-step-checkpoint';
import type { E2BExecutor } from '@/lib/e2b/types';
import { withSameRouteRetry } from '@/app/api/llm/v1/chat/completions/lib/same-route-retry';
import { splitIntoSegments } from '@/lib/server/chat-file-preparation/text-stream';
import { storableJson, storableText } from '@/lib/storable-text';
import { loadToolApprovalPolicy } from '@/app/api/llm/v1/chat/completions/lib/tool-approval-policy';

const ESTIMATED_TURN_COST_CENTS = 25;

const MINIMUM_BILLED_TURN_CENTS = 1;

const UNKNOWN_TOOL_NAME = 'unknown';

const GENERIC_TURN_FAILURE_MESSAGE =
  'This turn could not be completed. Try running it again, or start a new session.';

const READER_FACING_FAILURES = [
  CloudCodeValidationError,
  CloudCodeConflictError,
  CloudCodeNotFoundError,
  CloudCodeLimitError,
  CloudCodeUnavailableError,
  ManagedUsageRequestError,
] as const;

/** The byte limit on `cloud_code_agent_steps.output` and `cloud_code_agent_turns.final_message`. */
const MAX_STORED_TEXT_BYTES = 100_000;

function storedText(text: string): string {
  return splitIntoSegments(storableText(text), MAX_STORED_TEXT_BYTES)[0] ?? '';
}

/**
 * How often a running turn asks whether it has been stopped.
 *
 * The stop arrives as a row written by a different request, so there is nothing
 * to wait on: the only way a turn in flight learns about it is by asking. Two
 * and a half seconds bounds how long a reader waits after pressing stop, and
 * bounds the cost at one indexed single-row read per interval per running turn.
 */
const CANCELLATION_POLL_INTERVAL_MS = 2_500;

interface TurnDeadline {
  /** The signal handed to the loop: aborts on the caller's signal, the budget or a stop. */
  signal: AbortSignal;
  /** True once the budget, rather than the caller's signal or a stop, caused the abort. */
  expired: () => boolean;
  /** True once the reader asked for this turn to stop. */
  cancelled: () => boolean;
  dispose: () => void;
}

/**
 * The loop only consults its own budget between steps, so a provider stream or a
 * sandbox command that hangs sails straight past it and into the platform kill.
 * Compose the caller's signal with a budget timer so the in-flight call is
 * aborted too, and remember which of them fired so a budget abort is not
 * mislabelled as a stop.
 */
function withTurnDeadline(
  requestSignal: AbortSignal,
  budgetMs: number,
  cancellation?: { isRequested: () => Promise<boolean> },
): TurnDeadline {
  const controller = new AbortController();
  let expired = false;
  let cancelled = false;

  const onRequestAbort = () => controller.abort(requestSignal.reason);
  if (requestSignal.aborted) onRequestAbort();
  else requestSignal.addEventListener('abort', onRequestAbort, { once: true });

  const timer = setTimeout(() => {
    expired = true;
    controller.abort(new Error('Managed Code agent turn exceeded its time budget'));
  }, budgetMs);
  // A pending timer must not be what keeps the invocation alive. `unref` is a
  // Node-only method the DOM `setTimeout` typing does not carry.
  (timer as unknown as { unref?: () => void }).unref?.();

  // The loop reads `cancelled` synchronously between steps and before each tool
  // call, which is what stops new side effects. This poll is what also cuts
  // short work already in flight: a provider stream, or a coding agent CLI that
  // the loop cannot interrupt from between its own iterations.
  const poll = cancellation
    ? setInterval(() => {
        void cancellation
          .isRequested()
          .then((requested) => {
            if (!requested || cancelled) return;
            cancelled = true;
            controller.abort(new Error('Managed Code agent turn was stopped'));
          })
          .catch((error: unknown) => {
            logger.warn({ error }, 'Could not read the Managed Code turn cancellation request');
          });
      }, CANCELLATION_POLL_INTERVAL_MS)
    : null;
  (poll as unknown as { unref?: () => void } | null)?.unref?.();

  return {
    signal: controller.signal,
    expired: () => expired,
    cancelled: () => cancelled,
    dispose: () => {
      clearTimeout(timer);
      if (poll) clearInterval(poll);
      requestSignal.removeEventListener('abort', onRequestAbort);
    },
  };
}

/**
 * Give the sandbox back, whatever happened to the turn.
 *
 * `pause()` used to run un-guarded ahead of `dispose()`, so a pause that threw
 * skipped disposal entirely and leaked the sandbox. Neither failure is worth
 * turning a finished turn into a 500 either, so both are logged and swallowed.
 */
async function releaseSandbox(
  executor: { pause?: () => Promise<unknown> | unknown; dispose: () => Promise<unknown> | unknown },
  context: { turnId: string; sessionId: string },
): Promise<void> {
  try {
    await executor.pause?.();
  } catch (error) {
    logger.error({ error, ...context }, 'Could not pause the Managed Code sandbox; disposing it');
  }
  try {
    await executor.dispose();
  } catch (error) {
    logger.error({ error, ...context }, 'Could not dispose the Managed Code sandbox');
  }
}

/**
 * Commit what a turn had changed before the sandbox is handed back, so a turn
 * that stopped short leaves a diff somebody can read instead of a workspace
 * nobody opens again. Local only: a push is an external side effect, and a stop
 * is not the moment to make one.
 */
async function preserveUnfinishedTurnWork(
  executor: E2BExecutor,
  workspacePath: string,
  context: { turnId: string; sessionId: string },
): Promise<number> {
  const git = executor.git;
  if (!git || !workspacePath) return 0;
  try {
    const status = await git.status({ path: workspacePath });
    if (!status.ok || !status.stdout.trim()) return 0;
    const changed = parseGitPorcelainStatus(status.stdout).length;
    if (changed === 0) return 0;
    const staged = await git.add({ path: workspacePath, all: true });
    if (!staged.ok) return 0;
    const commit = await git.commit({
      path: workspacePath,
      message: `Work in progress from a stopped Code turn (${context.turnId})`,
    });
    if (!commit.ok) {
      logger.warn({ ...context, error: commit.error }, 'Could not preserve stopped Code turn work');
      return 0;
    }
    return changed;
  } catch (error) {
    logger.error({ error, ...context }, 'Could not preserve stopped Code turn work');
    return 0;
  }
}

function persistedFailureMessage(error: unknown, turnId: string, sessionId: string): string {
  if (READER_FACING_FAILURES.some((failure) => error instanceof failure)) {
    return (error as Error).message;
  }
  logger.error(
    { error, turnId, sessionId },
    '[code] turn failed with an error whose words are not for the reader',
  );
  return GENERIC_TURN_FAILURE_MESSAGE;
}

/**
 * Move a turn row off `running`. Never throws: every caller is already unwinding
 * something else, and a failure here must not mask the original error or skip
 * the settlement that follows it.
 */
const CLOUD_EXECUTION_LABEL = 'Running code';

/**
 * Who the operator switches are read for on a Code turn. The turn may run long
 * after the request that started it, or with none at all, so its surface,
 * country and client build are read as unknown.
 */
function codeTurnKillSwitchSubject(owner: CloudCodeOwner, planTier: string): FlagSubject {
  return {
    userId: owner.userId,
    workspaceId: owner.organizationId,
    role: null,
    plan: planTier,
    region: managedCloudDataRegion(),
    country: null,
    surface: null,
    clientVersion: null,
    internalStaff: false,
    unknownFacts: ['surface', 'country', 'clientVersion'],
  };
}

/** Why cloud execution may not run now, or null while it may. A switch that cannot be read refuses. */
async function cloudExecutionRefusal(subject: FlagSubject): Promise<string | null> {
  try {
    await assertCapabilityAvailable(subject, 'canUseCloudExecution', CLOUD_EXECUTION_LABEL);
    return null;
  } catch (error) {
    return isAppError(error) ? error.message : `${CLOUD_EXECUTION_LABEL} is unavailable right now.`;
  }
}

/** How long a running turn trusts its last allowed answer, as the provider proxy does. */
const ACCESS_RECHECK_INTERVAL_MS = 30_000;
const ACCESS_REREAD_WAIT_MS = 500;
const ACCESS_UNREADABLE_STATUS = 503;

/** Managed work was withdrawn from the workspace or the account while a turn ran. */
class CloudCodeAccessWithdrawnError extends CloudCodeUnavailableError {}

async function readManagedAccess(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
): Promise<ManagedComputeAccessDecision> {
  const { subscription } = await resolveEntitlementBundle(db, owner.userId);
  return evaluateManagedComputeAccess(
    db,
    owner.userId,
    subscription,
    'automation',
    { organizationId: owner.organizationId, originRules: 'skip' },
    'code',
  );
}

/**
 * Asks again, before a model call and before each call that reaches the
 * workspace, whether this owner may still use managed compute for Code, so a
 * workspace that turns it off, a billing hold or a spend limit ends the turn
 * instead of waiting for the next one. One read that fails is no answer, so it
 * is read once more after a moment; a second failure ends the turn. The place
 * the request came from was judged when the turn started, so it is not asked
 * again.
 */
function managedAccessGuard(db: DatabaseAdapter, owner: CloudCodeOwner): () => Promise<void> {
  let allowedAt: number | null = null;
  return async () => {
    if (allowedAt !== null && Date.now() - allowedAt < ACCESS_RECHECK_INTERVAL_MS) return;
    let decision = await readManagedAccess(db, owner).catch((error: unknown) => {
      logger.warn({ error, userId: owner.userId }, 'Code access could not be read; reading again');
      return null;
    });
    if (
      !decision ||
      (!decision.allowed &&
        managedComputeAccessRefusalStatus(decision) === ACCESS_UNREADABLE_STATUS)
    ) {
      await new Promise((resolve) => setTimeout(resolve, ACCESS_REREAD_WAIT_MS));
      decision = await readManagedAccess(db, owner);
    }
    if (!decision.allowed) throw new CloudCodeAccessWithdrawnError(decision.reason);
    allowedAt = Date.now();
  };
}

/**
 * Whether the operator switches would refuse a Code turn for this owner now,
 * read for the same subject the turn reads, so a caller with no client (a
 * GitHub mention) can decline before it provisions a sandbox or pushes. A
 * switch that cannot be read counts as closed.
 */
export async function cloudCodeTurnSwitchedOff(
  owner: CloudCodeOwner,
  planTier: string,
): Promise<boolean> {
  return (await cloudExecutionRefusal(codeTurnKillSwitchSubject(owner, planTier))) !== null;
}

/** Reads the switch again before every call that reaches the workspace. */
function switchGatedRunner(runner: CloudCodeToolRunner, subject: FlagSubject): CloudCodeToolRunner {
  const gated =
    <A extends unknown[]>(run: (...args: A) => Promise<CloudCodeToolOutcome>) =>
    async (...args: A): Promise<CloudCodeToolOutcome> => {
      const refusal = await cloudExecutionRefusal(subject);
      return refusal ? { output: refusal, isError: true } : run(...args);
    };
  return {
    readFile: gated((path: string) => runner.readFile(path)),
    listFiles: gated((path: string | undefined) => runner.listFiles(path)),
    runCommand: gated((command: string, timeoutMs: number) =>
      runner.runCommand(command, timeoutMs),
    ),
    runSharedExecutionTool: gated((name: string, args: Record<string, unknown>) =>
      runner.runSharedExecutionTool(name, args),
    ),
  };
}

async function markTurnFailed(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  turnId: string,
  errorMessage: string,
  stopReason: 'error' | 'timeout',
): Promise<void> {
  try {
    await db.query(
      `update cloud_code_agent_turns
          set state = 'failed', stop_reason = $4, error_message = $2, updated_at = now()
        where id = $1 and user_id = $3 and state in ('running', 'awaiting_approval')`,
      [turnId, errorMessage.slice(0, 2000), owner.userId, stopReason],
    );
  } catch (error) {
    logger.error({ error, turnId, userId: owner.userId }, 'Could not record a failed Code turn');
  }
}

/**
 * Settle the reservation on a failure path. Never throws, for the same reason
 * {@link markTurnFailed} does not: an unsettled reservation is a bug worth
 * logging, not a reason to abandon the rest of the unwind.
 */
async function settleReservationQuietly(
  reservation: ManagedUsageRequestReservation,
  settlement: {
    outcome: 'completed' | 'failed';
    actualCostCents: number;
    absorbedProviderCostMicrousd?: number;
    usage?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await finalizeManagedUsageRequest({ ...reservation, ...settlement });
  } catch (error) {
    logger.error(
      { error, userId: reservation.userId },
      'Could not settle the Managed Code turn reservation',
    );
  }
}

function reportsSpend(usage: CloudCodeTurnUsage): boolean {
  const reportedTokens =
    usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
  return reportedTokens > 0 || (usage.providerCostDollars ?? 0) > 0;
}

/** The plan or the credits do not cover another step; the steps before it were delivered. */
function isUsageLimitRefusal(error: unknown): boolean {
  return (
    error instanceof ManagedUsageRequestError && (error.status === 402 || error.status === 429)
  );
}

/**
 * How a turn that failed settles: nothing for the customer, and what the
 * provider billed for it booked as the company's own cost.
 */
function failedTurnSettlement(provider: string, model: string, usage: CloudCodeTurnUsage) {
  return {
    outcome: 'failed' as const,
    actualCostCents: 0,
    ...(reportsSpend(usage)
      ? {
          absorbedProviderCostMicrousd: observedProviderUsageLedgerMicrousd(usage, {
            provider,
            model,
          }),
        }
      : {}),
  };
}

function settledTurnCostCents(provider: string, model: string, usage: CloudCodeTurnUsage): number {
  if (!reportsSpend(usage)) return ESTIMATED_TURN_COST_CENTS;

  const costCents = observedProviderUsageLedgerCents(usage, { provider, model });
  return costCents > 0 ? Math.max(MINIMUM_BILLED_TURN_CENTS, costCents) : ESTIMATED_TURN_COST_CENTS;
}

const CANCELLABLE_TURN_STATES = ['running', 'awaiting_approval'];

/**
 * What pressing stop on a Code turn does, as a value a surface can render
 * rather than as a promise the product does not keep. Claiming more than this
 * would tell a reader their push was recalled when GitHub already has it.
 */
export const CLOUD_CODE_TURN_CANCELLATION: CancellationSemantics = {
  immediatelyStopped: [
    'the shell command, browser or coding agent running in the sandbox, killed by process',
    'the provider stream the turn was reading, through its AbortSignal',
    'every further step and tool call of the turn',
  ],
  cannotBeStopped: [
    'a branch the turn already pushed, or a pull request it already opened',
    'tokens the provider has already generated and billed',
    'a write a command already made to a third party',
  ],
  partialOutputRetained: true,
  resumable: false,
  propagatesTo: ['provider-stream', 'background-worker', 'external-side-effect'],
};

export interface CloudCodeTurnCancellation {
  turnId: string;
  requestedAt: string;
  /** True when the stop was also recorded against a durable run carrying it. */
  durable: boolean;
  /** Sandbox processes the stop killed, so a surface can say what it ended. */
  processesStopped: number;
  /** The managed credential minted into the sandbox was taken out of use. */
  credentialsRevoked: boolean;
}

function cloudCodeSessionStoreScope(userId: string, sessionId: string): E2BSessionScope {
  return {
    tenantId: MANAGED_CLOUD_E2B_TENANT_ID,
    userId,
    resource: { kind: 'code_session', id: sessionId },
  };
}

/**
 * Whether a stop has been asked for. Read by the running turn itself, so it is
 * scoped by the turn id and the owner and touches one indexed row.
 */
export async function isCloudCodeTurnCancellationRequested(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  turnId: string,
): Promise<boolean> {
  const rows = await db.query<{ cancel_requested_at: string | Date | null }>(
    `select cancel_requested_at
       from cloud_code_agent_turns
      where id = $1 and user_id = $2 and organization_id is not distinct from $3
      limit 1`,
    [turnId, owner.userId, owner.organizationId],
  );
  return Boolean(rows[0]?.cancel_requested_at);
}

/**
 * Records the stop. It does not release the run lease: the invocation running
 * the turn still holds the sandbox, and taking the session from underneath it
 * would let a second run drive the same sandbox. That invocation releases the
 * lease when it notices, and a killed one lets the lease expire on its own.
 *
 * `coalesce` keeps the first request's timestamp, so pressing stop twice does
 * not move the moment the turn was asked to end.
 */
export async function requestCloudCodeTurnCancellation(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  turnId?: string | null,
): Promise<CloudCodeTurnCancellation> {
  validateCloudCodeSessionId(sessionId);
  const rows = await db.query<{
    id: string;
    idempotency_key: string;
    cancel_requested_at: string | Date;
  }>(
    `update cloud_code_agent_turns
        set cancel_requested_at = coalesce(cancel_requested_at, now()), updated_at = now()
      where session_id = $1
        and user_id = $2
        and organization_id is not distinct from $3
        and state = any($4::text[])
        and ($5::uuid is null or id = $5::uuid)
      returning id, idempotency_key, cancel_requested_at`,
    [sessionId, owner.userId, owner.organizationId, CANCELLABLE_TURN_STATES, turnId ?? null],
  );
  const row = rows[0];
  if (!row) {
    throw new CloudCodeConflictError('No agent turn is running in this Code session');
  }
  // A durable turn runs in an invocation that never saw this request and reads
  // the run row instead, so the stop is written to both or it only works on one
  // transport.
  const durable = await mirrorCloudCodeStopOntoDurableRun(db, owner, row.idempotency_key).catch(
    (error: unknown) => {
      logger.warn({ error, turnId: row.id }, 'Could not mirror a Code stop onto its durable run');
      return false;
    },
  );
  // The invocation driving the turn polls for this row, which bounds how long a
  // reader waits but not what the sandbox does in the meantime. Killing its
  // processes here is what actually ends the work already in flight, and it
  // leaves the workspace so the turn's own unwind can preserve what it made.
  const revocation = await revokeE2BSessionCredentials(
    cloudCodeSessionStoreScope(owner.userId, sessionId),
  ).catch((error: unknown) => {
    logger.warn({ error, turnId: row.id, sessionId }, 'Could not stop the Code sandbox on request');
    return null;
  });
  return {
    turnId: row.id,
    durable,
    processesStopped: revocation?.killed ?? 0,
    credentialsRevoked: revocation?.gateCacheCleared ?? false,
    requestedAt:
      row.cancel_requested_at instanceof Date
        ? row.cancel_requested_at.toISOString()
        : new Date(row.cancel_requested_at).toISOString(),
  };
}

/**
 * Re-sums the session from its turns rather than adding this turn's tokens to
 * a running total. A turn can be written more than once, by a retry or by an
 * approval resuming it, and an addition would count those twice. The aggregate
 * is over one session's turns on an indexed column and cannot drift.
 */
async function recordSessionContextUsage(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<void> {
  await db.query(
    `update cloud_code_sessions
        set context_input_tokens = totals.input_tokens,
            context_output_tokens = totals.output_tokens,
            updated_at = now()
       from (
         select coalesce(sum(input_tokens), 0) as input_tokens,
                coalesce(sum(output_tokens), 0) as output_tokens
           from cloud_code_agent_turns
          where session_id = $1
            and user_id = $2
            and organization_id is not distinct from $3
       ) as totals
      where cloud_code_sessions.id = $1
        and cloud_code_sessions.user_id = $2
        and cloud_code_sessions.organization_id is not distinct from $3`,
    [sessionId, owner.userId, owner.organizationId],
  );
}

export interface StartCloudCodeAgentTurnInput {
  db: DatabaseAdapter;
  owner: CloudCodeOwner;
  sessionId: string;
  goal: string;
  model: string;
  planTier: string;
  idempotencyKey: string;
  signal: AbortSignal;
  maxSteps?: number | null;
  mode?: CloudCodeTurnMode;
}

export interface CloudCodeAgentTurnOutcome {
  turnId: string;
  stopReason: CloudCodeAgentResult['stopReason'];
  stepsUsed: number;
  /** Tokens this turn reported, summed from what each step's provider call returned. */
  inputTokens: number;
  outputTokens: number;
  finalMessage: string;
  /** Every tool this turn ran, in order, so the transcript can show the work. */
  steps: CloudCodeAgentStep[];
  pendingApproval?: CloudCodeAgentResult['pendingApproval'];
  errorMessage?: string;
}

/**
 * Map a loop stop reason onto one of the five `cloud_code_agent_turns.state`
 * values.
 *
 * `timeout`, `max_steps` and `denied` used to fall through a `default` arm that
 * returned `completed`, so a turn the clock cut off was persisted as
 * `state = 'completed', stop_reason = 'timeout'`, a contradiction, and one that
 * made an abandoned turn indistinguishable from a finished one to every query
 * that filters on `state`. None of the three reached a conclusion, and the
 * schema has no "incomplete" state, so `failed` is the honest answer.
 */
function turnStateFor(stopReason: CloudCodeAgentResult['stopReason']): string {
  switch (stopReason) {
    case 'done':
      return 'completed';
    case 'awaiting_approval':
      return 'awaiting_approval';
    case 'cancelled':
      return 'cancelled';
    case 'error':
    case 'timeout':
    case 'max_steps':
    case 'denied':
      return 'failed';
    default: {
      // Compile-time exhaustiveness: a stop reason added later must be mapped
      // above, and the runtime fallback is `failed`, never `completed`.
      const unmapped: never = stopReason;
      void unmapped;
      return 'failed';
    }
  }
}

function stoppedOnRequest(result: CloudCodeAgentResult): CloudCodeAgentResult {
  return {
    stopReason: 'cancelled',
    stepsUsed: result.stepsUsed,
    usage: result.usage,
    finalMessage: result.finalMessage,
    messages: result.messages,
  };
}

function preservedWorkSentence(preservedFiles: number): string {
  if (preservedFiles <= 0) return '';
  const files = preservedFiles === 1 ? '1 file' : `${preservedFiles} files`;
  return ` The ${files} it had changed were committed in the workspace, so the partial work is still there to review.`;
}

/**
 * A turn that stopped short must say so in the row. The loop leaves
 * `errorMessage` unset for the non-`error` stop reasons, which would persist a
 * failed turn with a null explanation.
 */
function terminalErrorMessage(
  result: CloudCodeAgentResult,
  stoppedByUser: boolean,
  preservedFiles = 0,
  stepLimit: number = CLOUD_CODE_AGENT_MAX_STEPS,
): string | null {
  const preserved = preservedWorkSentence(preservedFiles);
  if (result.errorMessage) return `${result.errorMessage}${preserved}`.slice(0, 2000);
  switch (result.stopReason) {
    case 'timeout':
      return `Agent turn exceeded its time budget and was stopped.${preserved}`;
    case 'max_steps':
      return `Agent turn reached its ${stepLimit}-step limit before finishing.${preserved}`;
    case 'denied':
      return `Agent turn stopped: a required command was denied.${preserved}`;
    case 'cancelled':
      return stoppedByUser
        ? `You stopped this turn. Nothing further was run.${preserved}`
        : `This turn stopped before it finished.${preserved}`;
    default:
      return null;
  }
}

/**
 * The four things about a session that decide how a turn runs: where it works,
 * what it may reach, what image it runs in, and what it was cloned from.
 *
 * Narrower than `CloudCodeSession` on purpose. A durable turn rebuilds its
 * sandbox in a later invocation from what it was started with, not from a fresh
 * read, so a session edited mid-turn cannot widen the egress of a turn already
 * running under a narrower tier.
 */
export type CloudCodeTurnEnvironment = Pick<
  CloudCodeSession,
  'networkAccess' | 'runtimeId' | 'workspacePath' | 'repositoryUrl'
>;

export interface PersistedAgentTurnExecution {
  db: DatabaseAdapter;
  owner: CloudCodeOwner;
  session: CloudCodeTurnEnvironment;
  sessionId: string;
  turnId: string;
  goal: string;
  model: string;
  provider: string;
  planTier: string;
  idempotencyKey: string;
  signal: AbortSignal;
  priorMessages?: ProviderMessage[];
  preApproved?: CloudCodePreApproved;
  initialStepIndex?: number;
  /**
   * How each provider and tool call is performed. Absent inline, where they are
   * performed directly; supplied by the durable transport, which records each
   * one so a retried invocation resumes instead of replaying the turn.
   */
  providerExecutor?: RunCloudCodeAgentTurnInput['providerExecutor'];
  toolExecutor?: RunCloudCodeAgentTurnInput['toolExecutor'];
  /**
   * Whether a stop has been asked for, when the caller knows somewhere else to
   * look than this turn's own row. The durable transport reads the run row too.
   */
  isCancellationRequested?: () => Promise<boolean>;
}

const MIN_REMAINING_STEPS = 1;

async function readTurnControls(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  turnId: string,
): Promise<{ stepBound: number | null; mode: CloudCodeTurnMode }> {
  const rows = await db.query<{ max_steps: number | null; mode: string | null }>(
    'select max_steps, mode from cloud_code_agent_turns where id = $1 and user_id = $2 limit 1',
    [turnId, owner.userId],
  );
  const mode = rows[0]?.mode;
  return {
    stepBound: rows[0]?.max_steps ?? null,
    mode: isCloudCodeTurnMode(mode) ? mode : CLOUD_CODE_DEFAULT_TURN_MODE,
  };
}

/** The session's run lease was held by another turn, so this one never started. */
export class CloudCodeSessionBusyError extends CloudCodeConflictError {
  constructor() {
    super('Code session is busy; wait and try again');
  }
}

/** Ends a turn row that was opened but never ran, so it does not read as running. */
export async function failUnstartedCloudCodeTurn(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  turnId: string,
): Promise<void> {
  await markTurnFailed(
    db,
    owner,
    turnId,
    'This turn did not start because the session was busy. Send it again when the session is free.',
    'error',
  );
}

export async function executePersistedAgentTurn(
  input: PersistedAgentTurnExecution,
): Promise<CloudCodeAgentTurnOutcome> {
  const claimed = await claimCloudCodeSessionForRun(input.db, input.owner, input.sessionId);
  if (!claimed) {
    throw new CloudCodeSessionBusyError();
  }
  try {
    return await runClaimedAgentTurn(input, claimed.leaseToken);
  } finally {
    await releaseCloudCodeSessionAfterRun(
      input.db,
      input.owner,
      input.sessionId,
      claimed.leaseToken,
    );
  }
}

function holdInvocationUntilSettled(task: Promise<unknown>): void {
  const settled = task.then(
    () => undefined,
    () => undefined,
  );
  try {
    after(settled);
  } catch {
    // Outside a request scope there is no invocation to hold open.
  }
}

/**
 * Runs a turn that belongs to the server rather than to the request that
 * started it. A reload, a closed tab or a page that navigates must not end the
 * turn: only a stop, the time budget or the step bound do. `after` holds the
 * invocation open until the turn settles even once its client has gone.
 */
export function executeDetachedAgentTurn(
  input: Omit<PersistedAgentTurnExecution, 'signal'>,
): Promise<CloudCodeAgentTurnOutcome> {
  const running = executePersistedAgentTurn({ ...input, signal: new AbortController().signal });
  holdInvocationUntilSettled(running);
  return running;
}

async function runClaimedAgentTurn(
  input: PersistedAgentTurnExecution,
  sessionLeaseToken: string,
): Promise<CloudCodeAgentTurnOutcome> {
  const { db, owner, session, sessionId, turnId, goal, model, provider, planTier, idempotencyKey } =
    input;
  const isFlagship = isFlagshipModel(model);
  const initialStepIndex = input.initialStepIndex ?? 0;
  const task =
    (input.preApproved ?? input.priorMessages)
      ? goal
      : cloudCodeGoalPrompt(
          goal,
          cloudCodeSessionBaseBranch(await getCloudCodeSession(db, owner, sessionId)),
        );
  const approvalPolicy = await loadToolApprovalPolicy(db, owner.userId);
  const { stepBound, mode } = await readTurnControls(db, owner, turnId);
  const killSwitchSubject = codeTurnKillSwitchSubject(owner, planTier);
  const switchedOff = await cloudExecutionRefusal(killSwitchSubject);
  if (switchedOff) {
    await markTurnFailed(db, owner, turnId, switchedOff, 'error');
    throw new CloudCodeUnavailableError(switchedOff);
  }

  let reservation: ManagedUsageRequestReservation;
  try {
    reservation = await reserveManagedUsageRequest({
      db,
      userId: owner.userId,
      idempotencyKey,
      requestHash: fingerprintManagedUsageRequest({ sessionId, goal, model, turnId }),
      provider,
      model,
      estimatedCostCents: ESTIMATED_TURN_COST_CENTS,
      planTier,
      isFlagship,
      attribution: { workload: 'code', sessionId },
    });
  } catch (error) {
    await markTurnFailed(
      db,
      owner,
      turnId,
      persistedFailureMessage(error, turnId, sessionId),
      'error',
    );
    throw error;
  }

  // The ledger only extends a reservation that has entered `provider_started`,
  // and only settles a *completed* one from that state. Without this the first
  // step of every turn was rejected as an idempotency conflict and no turn could
  // ever be billed as delivered.
  try {
    await markManagedUsageProviderStarted(reservation);
  } catch (error) {
    await settleReservationQuietly(reservation, { outcome: 'failed', actualCostCents: 0 });
    await markTurnFailed(
      db,
      owner,
      turnId,
      persistedFailureMessage(error, turnId, sessionId),
      'error',
    );
    throw error;
  }

  const scope = {
    ...managedCloudCodeSessionScope(
      owner.userId,
      sessionId,
      session.networkAccess,
      planTier,
      session.runtimeId,
    ),
    releaseByMs: Date.now() + CLOUD_CODE_AGENT_TURN_SANDBOX_HOLD_MS,
  };
  const { executor, ended } = await attachCloudCodeSessionSandbox(scope);
  if (!executor) {
    await settleReservationQuietly(reservation, { outcome: 'failed', actualCostCents: 0 });
    if (ended) {
      // Its clone went with the sandbox, so every later turn would be refused
      // the same way: the session ends, as every other operation's does.
      await markTurnFailed(
        db,
        owner,
        turnId,
        CLOUD_CODE_SESSION_FAILURES.environmentEnded,
        'error',
      );
      return endCloudCodeSessionWithEndedEnvironment(db, owner, sessionId, sessionLeaseToken);
    }
    await markTurnFailed(
      db,
      owner,
      turnId,
      'Managed Code environment could not be attached',
      'error',
    );
    throw new CloudCodeUnavailableError('Managed Code environment could not be attached');
  }

  let result: CloudCodeAgentResult;
  let stepIndex = initialStepIndex;
  // Null while the turn is still running, and still null if it threw, which is
  // the case the unwind must also preserve work for.
  let outcomeStopReason: CloudCodeAgentResult['stopReason'] | null = null;
  let preservedFiles = 0;
  const isStopRequested = () =>
    input.isCancellationRequested
      ? input.isCancellationRequested()
      : isCloudCodeTurnCancellationRequested(db, owner, turnId);
  const deadline = withTurnDeadline(input.signal, CLOUD_CODE_AGENT_TURN_BUDGET_MS, {
    isRequested: isStopRequested,
  });
  let stopConfirmed = false;
  // A stop kills the sandbox processes at once, before the poll above notices,
  // so a turn that ended short asks once more whether a stop caused it.
  const endedByStop = async (stopReason: CloudCodeAgentResult['stopReason']) => {
    if (deadline.cancelled()) return true;
    if (stopReason !== 'cancelled' && stopReason !== 'error') return false;
    stopConfirmed = await isStopRequested().catch((error: unknown) => {
      logger.warn({ error, turnId }, 'Could not read the Managed Code turn cancellation request');
      return false;
    });
    return stopConfirmed;
  };
  const resumingOwnLoop = Boolean(input.preApproved ?? input.priorMessages);
  const harness = resumingOwnLoop ? null : selectHarnessRunner(session.runtimeId);

  const steps: CloudCodeAgentStep[] = [];
  const requireManagedAccess = managedAccessGuard(db, owner);

  // The loop adds each provider call to this one object, so a throw that loses
  // the loop's result does not lose what the turn had spent.
  let observedUsage: CloudCodeTurnUsage = createObservedProviderUsage();

  // How each file stood before this turn first wrote it, so the turn can be undone. Only the
  // first write to a path is kept: a later one would store the turn's own earlier output.
  const firstTouch = new Map<string, CloudCodeStepCheckpoint>();
  const checkpointsByStep = new Map<number, CloudCodeStepCheckpoint>();
  const keepCheckpoint = async (event: CloudCodeAgentEvent): Promise<void> => {
    // A coding-agent runtime edits files itself, so there is no moment before its write to read.
    if (harness) return;
    const path = checkpointPathFor(event.toolName ?? '', event.toolArgs);
    if (path === null || firstTouch.has(path)) return;
    const checkpoint = await captureStepCheckpoint(
      executor,
      session.workspacePath,
      event.toolName ?? '',
      event.toolArgs,
    );
    if (!checkpoint) return;
    firstTouch.set(path, checkpoint);
    checkpointsByStep.set(event.stepIndex, checkpoint);
  };

  const recordStep = async (event: CloudCodeAgentEvent): Promise<void> => {
    if (event.type === 'tool-start') return keepCheckpoint(event);
    if (event.type !== 'tool-end') return;
    stepIndex += 1;
    const toolName = event.toolName ?? UNKNOWN_TOOL_NAME;
    const output = storedText(event.output ?? '');
    const isError = event.isError ?? false;
    const found = agentStepChange(toolName, event.toolArgs, { output, isError });
    const kept = firstTouch.get(checkpointPathFor(toolName, event.toolArgs) ?? '');
    const change =
      found && kept && isRestorableCheckpoint(kept) ? { ...found, undoable: true } : found;
    steps.push({
      index: stepIndex,
      toolName,
      label: agentStepLabel(toolName, event.toolArgs),
      output,
      isError,
      ...(change ? { change } : {}),
    });
    const checkpoint = checkpointsByStep.get(event.stepIndex);
    checkpointsByStep.delete(event.stepIndex);
    // Later views, undo and a resumed turn read this row, but the workspace
    // holds the work itself, so a row that cannot be written must not end it.
    await db
      .query(
        `insert into cloud_code_agent_steps
         (turn_id, step_index, tool_name, tool_args, output, is_error, checkpoint, completed_at)
       values ($1, $2, $3, $4::jsonb, $5, $6, $7::jsonb, now())
       on conflict (turn_id, step_index) do nothing`,
        [
          turnId,
          stepIndex,
          toolName,
          storableJson(event.toolArgs ?? {}),
          output,
          isError,
          checkpoint ? storableJson(checkpoint) : null,
        ],
      )
      .catch((error: unknown) => {
        logger.error({ error, turnId, stepIndex, toolName }, 'Could not record a Code turn step');
      });
  };

  try {
    if (harness) {
      const projectStep = createHarnessStepProjector(session.workspacePath);
      // The harness runs its own tools inside the sandbox, with no hook before
      // each one, so the switch and the owner's access are read again as each
      // tool starts, and a refusal ends the run there.
      const switchStop = new AbortController();
      const midTurn: { refusal: string | null } = { refusal: null };
      const harnessResult = await runCloudCodeHarnessTurn({
        runner: harness,
        executor,
        goal: task,
        workspacePath: session.workspacePath,
        provider,
        model,
        harnessModel: resolveHarnessModel(harness.runtimeId, model, planTier),
        signal: AbortSignal.any([deadline.signal, switchStop.signal]),
        maxDurationMs: CLOUD_CODE_AGENT_TURN_BUDGET_MS,
        ...(stepBound !== null ? { maxTurns: stepBound } : {}),
        onEvent: async (event) => {
          if (event.type === 'tool-execution-start' && midTurn.refusal === null) {
            midTurn.refusal =
              (await cloudExecutionRefusal(killSwitchSubject)) ??
              (await requireManagedAccess().then(
                () => null,
                (error: unknown) =>
                  error instanceof CloudCodeAccessWithdrawnError
                    ? error.message
                    : `${CLOUD_EXECUTION_LABEL} is unavailable right now.`,
              ));
            if (midTurn.refusal !== null) switchStop.abort();
          }
          for (const step of projectStep(event)) await recordStep(step);
        },
      });
      result =
        midTurn.refusal === null
          ? harnessResult
          : { ...harnessResult, stopReason: 'error', errorMessage: midTurn.refusal };
    } else {
      const projectInstructions = await readCloudCodeProjectInstructions(
        executor,
        session.workspacePath,
      );
      result = await runCloudCodeAgentTurn({
        adapter: withSameRouteRetry(buildServerProviderAdapter(provider)),
        model,
        goal: task,
        runner: switchGatedRunner(
          createCloudCodeToolRunner(executor, session.workspacePath),
          killSwitchSubject,
        ),
        // The composed signal, not the raw request signal: the turn must abort on
        // its own budget as well as on a client disconnect, so the unwind below
        // runs inside the platform's window instead of being killed mid-turn.
        signal: deadline.signal,
        maxDurationMs: CLOUD_CODE_AGENT_TURN_BUDGET_MS,
        repositoryUrl: session.repositoryUrl,
        workspacePath: session.workspacePath,
        projectInstructions,
        ...(input.priorMessages ? { priorMessages: input.priorMessages } : {}),
        ...(input.preApproved ? { preApproved: input.preApproved } : {}),
        approvalPolicy,
        mode,
        maxSteps: Math.max(
          MIN_REMAINING_STEPS,
          (stepBound ?? CLOUD_CODE_AGENT_MAX_STEPS) - initialStepIndex,
        ),
        onStepCommitted: async (step: number, usage: CloudCodeTurnUsage) => {
          observedUsage = usage;
          await requireManagedAccess();
          await reserveManagedUsageProviderStep({
            reservation,
            operationKey: `provider:${step + 1}`,
            estimatedCostCents: ESTIMATED_TURN_COST_CENTS,
            planTier,
            isFlagship,
            observedCostMicrousd: observedProviderUsageLedgerMicrousd(usage, { provider, model }),
          });
        },
        onBeforeWorkspaceCall: requireManagedAccess,
        isCancelled: deadline.cancelled,
        ...(input.providerExecutor ? { providerExecutor: input.providerExecutor } : {}),
        ...(input.toolExecutor ? { toolExecutor: input.toolExecutor } : {}),
        onEvent: recordStep,
      });
    }

    if (await endedByStop(result.stopReason)) {
      // The reader pressed stop. That outranks the budget and whatever the
      // aborted provider stream or killed command reported on the way out.
      result = stoppedOnRequest(result);
    } else if (deadline.expired() && result.stopReason === 'cancelled') {
      // The loop saw our budget abort. Persisting that as `cancelled` would
      // blame the user for the clock.
      result = { ...result, stopReason: 'timeout' };
    }
    outcomeStopReason = result.stopReason;
  } catch (error) {
    const abandoned = {
      stepsUsed: Math.max(0, stepIndex - initialStepIndex),
      usage: observedUsage,
      finalMessage: '',
      messages: [],
    };
    if (await endedByStop('error')) {
      // Our own abort, raised because the reader stopped the turn. The work
      // already done still settles; only the rest of it is abandoned.
      logger.info({ turnId, sessionId }, 'Managed Code agent turn stopped on request');
      result = { stopReason: 'cancelled', ...abandoned };
      outcomeStopReason = 'cancelled';
    } else if (deadline.expired() && !input.signal.aborted) {
      // A provider stream or sandbox command that hung past the budget: our own
      // abort surfaced as a throw. That is a timeout, not a 500, and it falls
      // through to the same terminal write and settlement as any other stop
      // reason. A turn whose provider reported no usage settles at the
      // reservation estimate rather than forfeiting the spend.
      logger.warn(
        { turnId, sessionId, budgetMs: CLOUD_CODE_AGENT_TURN_BUDGET_MS },
        'Managed Code agent turn aborted on its own time budget',
      );
      result = { stopReason: 'timeout', ...abandoned };
      outcomeStopReason = 'timeout';
    } else {
      preservedFiles = await preserveUnfinishedTurnWork(executor, session.workspacePath, {
        turnId,
        sessionId,
      });
      // A limit reached or access withdrawn between two steps leaves the
      // finished ones in the workspace, so they are paid. Refunding them would put the limit back
      // where it was and let the same turn run again for nothing.
      await settleReservationQuietly(
        reservation,
        (isUsageLimitRefusal(error) || error instanceof CloudCodeAccessWithdrawnError) &&
          reportsSpend(observedUsage)
          ? {
              outcome: 'completed',
              actualCostCents: settledTurnCostCents(provider, model, observedUsage),
              usage: { steps: stepIndex, stopReason: 'error' },
            }
          : failedTurnSettlement(provider, model, observedUsage),
      );
      await markTurnFailed(
        db,
        owner,
        turnId,
        `${persistedFailureMessage(error, turnId, sessionId)}${preservedWorkSentence(preservedFiles)}`,
        'error',
      );
      throw error;
    }
  } finally {
    deadline.dispose();
    // A turn that did not reach a conclusion has changes nobody has looked at.
    // They are committed while the sandbox is still ours, before it is paused.
    if (
      preservedFiles === 0 &&
      outcomeStopReason !== 'done' &&
      outcomeStopReason !== 'awaiting_approval'
    ) {
      preservedFiles = await preserveUnfinishedTurnWork(executor, session.workspacePath, {
        turnId,
        sessionId,
      });
    }
    await releaseSandbox(executor, { turnId, sessionId });
  }

  const state = turnStateFor(result.stopReason);
  const cumulativeSteps = initialStepIndex + result.stepsUsed;
  const stoppedByUser = deadline.cancelled() || stopConfirmed;

  // The terminal row and the settlement are two writes that must both happen.
  // The row used to be written first and un-guarded, so a failure there returned
  // before the reservation was ever finalised, the turn ended holding a live
  // reservation and nobody knew. Record the failure, settle regardless, and only
  // then answer for the row.
  let terminalRowWritten = true;
  try {
    await db.query(
      `update cloud_code_agent_turns
          set state = $2, steps_used = greatest(steps_used, $3), stop_reason = $4,
              final_message = $5, error_message = $6,
              input_tokens = $8, output_tokens = $9, updated_at = now()
        where id = $1 and user_id = $7`,
      [
        turnId,
        state,
        cumulativeSteps,
        result.stopReason === 'awaiting_approval' ? null : result.stopReason,
        storedText(result.finalMessage) || null,
        terminalErrorMessage(
          result,
          stoppedByUser,
          preservedFiles,
          stepBound ?? CLOUD_CODE_AGENT_MAX_STEPS,
        ),
        owner.userId,
        result.usage.inputTokens,
        result.usage.outputTokens,
      ],
    );
    await recordSessionContextUsage(db, owner, sessionId);
  } catch (error) {
    terminalRowWritten = false;
    logger.error(
      { error, turnId, userId: owner.userId },
      'Could not record the finished Code turn',
    );
  }

  let pendingApproval = result.pendingApproval;
  let approvalRecordingFailed = false;
  if (terminalRowWritten && pendingApproval) {
    const approvalRows = await db
      .query<{ step_index: number }>(
        `insert into cloud_code_agent_approvals
         (turn_id, step_index, command, reason, tool_name, tool_args, expires_at)
       select $1, coalesce(max(step_index), -1) + 1, $2, $3, $4, $5::jsonb,
              now() + interval '30 minutes'
         from cloud_code_agent_approvals
        where turn_id = $1
       returning step_index`,
        [
          turnId,
          storableText(pendingApproval.command),
          storableText(pendingApproval.reason),
          pendingApproval.toolName,
          storableJson(pendingApproval.args),
        ],
      )
      .catch((error) => {
        logger.error({ error, turnId }, 'Could not record the Code approval request');
        return [] as { step_index: number }[];
      });
    const allocated = approvalRows[0]?.step_index;
    if (allocated === undefined) {
      approvalRecordingFailed = true;
      await markTurnFailed(db, owner, turnId, 'Approval request could not be recorded', 'error');
    } else {
      pendingApproval = { ...pendingApproval, stepIndex: allocated };
    }
  }

  const settledAsFailure =
    result.stopReason === 'error' || approvalRecordingFailed || !terminalRowWritten;
  await settleReservationQuietly(reservation, {
    // The provider proxy settles every model call of a harness turn itself.
    ...(settledAsFailure
      ? failedTurnSettlement(provider, model, harness ? observedUsage : result.usage)
      : {
          outcome: 'completed' as const,
          actualCostCents: harness ? 0 : settledTurnCostCents(provider, model, result.usage),
        }),
    usage: { steps: cumulativeSteps, stopReason: result.stopReason },
  });

  if (!terminalRowWritten) {
    throw new CloudCodeUnavailableError('Agent turn finished but could not be recorded');
  }
  if (approvalRecordingFailed) {
    throw new CloudCodeUnavailableError('Approval request could not be recorded');
  }

  const noticeEvent = cloudCodeTurnNotificationEvent(result.stopReason);
  if (noticeEvent) {
    const sessionTitle = await getCloudCodeSession(db, owner, sessionId)
      .then((current) => current.title)
      .catch(() => null);
    await notifyCloudCodeTurnEvent(db, {
      userId: owner.userId,
      sessionId,
      sessionTitle,
      turnId,
      event: noticeEvent,
      ...(pendingApproval ? { approvalStepIndex: pendingApproval.stepIndex } : {}),
    });
  }

  logger.info(
    { turnId, sessionId, stopReason: result.stopReason, steps: cumulativeSteps },
    'Cloud Code agent turn finished',
  );

  // The same explanation that went into the row, so a client that only reads the
  // response is not left with a bare `timeout` and no words.
  const errorMessage = terminalErrorMessage(
    result,
    stoppedByUser,
    preservedFiles,
    stepBound ?? CLOUD_CODE_AGENT_MAX_STEPS,
  );

  return {
    turnId,
    stopReason: result.stopReason,
    stepsUsed: cumulativeSteps,
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
    finalMessage: result.finalMessage,
    steps,
    ...(pendingApproval ? { pendingApproval } : {}),
    ...(errorMessage ? { errorMessage } : {}),
  };
}

export interface PreparedCloudCodeAgentTurn {
  session: CloudCodeSession;
  turnId: string;
  provider: string;
  /** The key already named a turn: it is followed, never run a second time. */
  replayed: boolean;
}

export class CloudCodeModelMayTrainError extends Error {
  constructor() {
    super(MODEL_MAY_TRAIN_MESSAGE);
    this.name = 'CloudCodeModelMayTrainError';
  }
}

/**
 * Everything that must happen before a turn runs, whichever transport runs it:
 * the session is readable and accepts work, and the turn row exists so anything
 * the turn does has somewhere to be recorded. Separated from execution so the
 * transport choice can be made between the two without this file having to know
 * a transport exists.
 */
/** A Code turn edits and runs code, so its route must carry the coding task's harness features. */
const CODE_AGENT_TASK_TYPE: RoutingTaskType = 'coding';

/**
 * Why a Code turn's model was refused, as the error the turn route already
 * knows how to answer.
 */
function codeModelRefusal(model: string, refusal: ManagedCloudRefused): Error {
  if (refusal.reason === 'no_training_route') return new CloudCodeModelMayTrainError();
  if (refusal.reason === 'policy_unreadable') {
    return new CloudCodeUnavailableError(
      'Model availability could not be confirmed. Try again in a moment.',
    );
  }
  return new CloudCodeValidationError(
    `${model} is not available for this Code session under your plan and workspace rules. Choose another model.`,
    refusal.code ?? 'no_route',
  );
}

export async function prepareCloudCodeAgentTurn(
  input: StartCloudCodeAgentTurnInput,
  policySource: ManagedCloudPolicySource = productionPolicySource,
): Promise<PreparedCloudCodeAgentTurn> {
  const { db, owner, sessionId, goal, model, idempotencyKey } = input;

  const session = await getCloudCodeSession(db, owner, sessionId);
  if (session.state === 'closed') {
    throw new CloudCodeConflictError('Closed Code sessions cannot run agent turns');
  }
  if (session.archivedAt) {
    throw new CloudCodeConflictError(
      'This Code session is archived. Unarchive it to run agent turns in this session.',
    );
  }
  // `running` falls through on purpose: claimCloudCodeSessionForRun is what
  // adjudicates it, rejecting a live lease and reclaiming an expired one. A
  // pre-check that rejected every `running` session would leave a turn killed
  // mid-flight wedged forever, which is exactly what the lease exists to end.
  if (session.state !== 'ready' && session.state !== 'running') {
    throw new CloudCodeConflictError('Code session is busy; wait and try again');
  }
  if (input.mode === 'plan' && selectHarnessRunner(session.runtimeId)) {
    throw new CloudCodeConflictError(
      'Plan mode is not available for this runtime. Choose an editing mode instead.',
    );
  }

  // The model runs on the route managed admission chooses for it: workspace
  // model and provider policy, zero data retention, the legal exclusion, a
  // region pin, qualification, the cost guard and the kill switches all bind a
  // Code turn as they bind chat (policy verification W7).
  // The agent loop sends the canonical model id to the adapter it is given, so
  // the admitted route must be the one the model's own provider serves: a
  // gateway route would need its upstream id. When that route is not admitted
  // the turn is refused, never moved onto another operator.
  const admission = await admitManagedCloudRoute(
    {
      kind: 'background',
      account: { db, userId: owner.userId, organizationId: owner.organizationId },
      planTier: input.planTier,
      need: {
        selection: model,
        taskType: CODE_AGENT_TASK_TYPE,
        exactSelection: true,
        provider: getModelMetadataById(model)?.provider ?? model,
      },
    },
    policySource,
  );
  if (admission.status === 'refused') throw codeModelRefusal(model, admission);
  const provider = admission.dispatchProvider;
  if (
    !(modelKeepsInputsOutOfTraining(model) && providerKeepsInputsOutOfTraining(provider)) &&
    (await sideCallTrainingOptOut(db, owner.userId))
  ) {
    throw new CloudCodeModelMayTrainError();
  }

  const turnRows = await db.query<{ id: string }>(
    `insert into cloud_code_agent_turns
       (session_id, user_id, organization_id, goal, idempotency_key, model, provider, state,
        max_steps, mode)
     values ($1, $2, $3, $4, $5, $6, $7, 'running', $8, $9)
     on conflict (user_id, idempotency_key) do nothing
     returning id`,
    [
      sessionId,
      owner.userId,
      owner.organizationId,
      goal,
      idempotencyKey,
      model,
      provider,
      input.maxSteps ?? null,
      input.mode ?? CLOUD_CODE_DEFAULT_TURN_MODE,
    ],
  );
  const insertedId = turnRows[0]?.id;
  if (insertedId) return { session, turnId: insertedId, provider, replayed: false };

  const existing = await db.query<{ id: string; session_id: string }>(
    `select id, session_id from cloud_code_agent_turns
      where user_id = $1 and idempotency_key = $2
      limit 1`,
    [owner.userId, idempotencyKey],
  );
  const replay = existing[0];
  if (!replay) throw new CloudCodeUnavailableError('Could not open an agent turn');
  if (replay.session_id !== sessionId) {
    throw new CloudCodeConflictError('This request key already started a turn in another session');
  }
  return { session, turnId: replay.id, provider, replayed: true };
}
