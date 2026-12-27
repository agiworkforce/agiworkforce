import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { ZodType } from 'zod';
import { FatalError, RetryableError } from 'workflow';
import { classifyError, toStreamErrorClassification } from '@agiworkforce/provider-runtime';

import { logger } from '@/lib/logger';
import { storableJson } from '@/lib/storable-text';
import { authorizeCloudAgentOperation } from '@/lib/services/cloud-agent-budget';
import {
  claimCloudAgentExecutionOperation,
  completeCloudAgentExecutionOperation,
  failCloudAgentExecutionOperation,
  fingerprintCloudAgentOperation,
  reconcileCloudAgentExecutionOperation,
  renewCloudAgentExecutionOperationLease,
  OPERATION_LEASE_RENEWAL_INTERVAL_SECONDS,
  OPERATION_REPLAY_LIMIT_CODE,
  type CloudAgentOperationKind,
  type CloudAgentRetrySafety,
} from '@/lib/services/cloud-agent-execution-service';

export const OPERATION_UNRECONCILED_MESSAGE =
  'The external operation outcome could not be verified, so AGI did not repeat it.';

/**
 * What the external system was found to hold after a write whose outcome was
 * never observed. `unknown` is a real answer: it means the probe could not tell
 * either, and repeating an unsafe write on a guess is the harm being avoided.
 */
export type CloudAgentOperationProbe<TResult> =
  | { outcome: 'completed'; result: TResult }
  | { outcome: 'failed'; message: string }
  | { outcome: 'unknown' };

const MILLISECONDS_PER_SECOND = 1000;
const RAW_PAYLOAD_MESSAGE_PATTERN = /^\s*(?:\d{3}\s+)?[[{]/;
const RAW_PAYLOAD_EXECUTION_ERROR_MESSAGE =
  'The external operation returned a response AGI could not summarize.';

function messageOf(error: unknown): string | null {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : null;
}

// The fields classifyError reads, kept through sanitisation and the durable receipt so a replay rotates the same way.
function classificationFields(error: unknown): Record<string, unknown> {
  if (!error || typeof error !== 'object') return {};
  const source = error as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    type?: unknown;
    retryAfterSeconds?: unknown;
    classification?: unknown;
  };
  const status =
    typeof source.status === 'number'
      ? source.status
      : typeof source.statusCode === 'number'
        ? source.statusCode
        : undefined;
  return {
    ...(status !== undefined ? { status } : {}),
    ...(typeof source.code === 'string' ? { code: source.code } : {}),
    ...(typeof source.type === 'string' ? { type: source.type } : {}),
    ...(typeof source.retryAfterSeconds === 'number'
      ? { retryAfterSeconds: source.retryAfterSeconds }
      : {}),
    ...(source.classification && typeof source.classification === 'object'
      ? { classification: toStreamErrorClassification(classifyError(error)) }
      : {}),
  };
}

/**
 * A result our own contract rejected is not a provider payload, and calling it
 * one sent the reader looking at the wrong system. A ZodError's message is a
 * JSON array, so it matched the raw-payload pattern and was replaced by the
 * sentence about an external response, which is how seven failed web searches
 * reported themselves on 2026-09-13 with the cause recorded nowhere.
 */
function contractViolationError(error: unknown, operationKind: CloudAgentOperationKind): Error {
  const issues = (error as { issues?: unknown }).issues;
  logger.error(
    { operationKind, issues: JSON.stringify(issues).slice(0, 2000) },
    '[cloud-agent] operation result did not match its contract',
  );
  return new Error(
    `The ${operationKind} step finished, but its result did not match what AGI expects, so it was discarded.`,
    { cause: error },
  );
}

function isZodError(error: unknown): boolean {
  return (
    Boolean(error) &&
    typeof error === 'object' &&
    Array.isArray((error as { issues?: unknown }).issues) &&
    (error as { name?: unknown }).name === 'ZodError'
  );
}

function sanitizeExecutionError(error: unknown, operationKind: CloudAgentOperationKind): unknown {
  if (isZodError(error)) return contractViolationError(error, operationKind);
  const message = messageOf(error);
  if (message === null || !RAW_PAYLOAD_MESSAGE_PATTERN.test(message)) return error;
  // The replacement is all that reaches the model, the durable receipt and the
  // transcript, so without this line the only copy of the diagnosis is gone.
  // Measured on 2026-09-13: seven web searches across three QA questions failed
  // with nothing but the replacement sentence to go on, on either side.
  logger.error(
    { rawMessage: message.slice(0, 2000), ...classificationFields(error) },
    '[cloud-agent] external operation failed with a raw payload message',
  );
  return Object.assign(
    new Error(RAW_PAYLOAD_EXECUTION_ERROR_MESSAGE, { cause: error }),
    classificationFields(error),
  );
}

function executionError(error: unknown): Record<string, unknown> {
  const named =
    error instanceof Error
      ? { name: error.name, message: error.message }
      : {
          name: 'UnknownExecutionError',
          message: typeof error === 'string' ? error : 'The external operation failed.',
        };
  return { ...named, ...classificationFields(error) };
}

function recordedFailureMessage(error: Record<string, unknown> | null): string {
  const message = error?.['message'];
  return typeof message === 'string' && message.trim().length > 0
    ? message
    : 'The durable external operation previously failed.';
}

// A recorded provider failure replays as the same classified failure; the replay cap stays fatal because it is the platform's verdict, not a provider's.
function recordedFailure(
  operationKind: CloudAgentOperationKind,
  record: Record<string, unknown> | null,
): Error {
  const message = recordedFailureMessage(record);
  if (operationKind !== 'provider' || !record || record['code'] === OPERATION_REPLAY_LIMIT_CODE) {
    return new FatalError(message);
  }
  const replayed = new Error(message);
  if (typeof record['name'] === 'string' && record['name'].length > 0) {
    replayed.name = record['name'];
  }
  return Object.assign(replayed, classificationFields(record));
}

async function withLeaseHeartbeat<TResult>(
  renew: () => Promise<boolean>,
  run: () => Promise<TResult>,
): Promise<TResult> {
  const timer = setInterval(() => {
    void renew()
      .then((renewed) => {
        if (!renewed) {
          logger.warn('Cloud agent operation lease renewal found the lease no longer held');
        }
      })
      .catch((error: unknown) => {
        logger.error({ error }, 'Cloud agent operation lease renewal failed');
      });
  }, OPERATION_LEASE_RENEWAL_INTERVAL_SECONDS * MILLISECONDS_PER_SECOND);
  try {
    return await run();
  } finally {
    clearInterval(timer);
  }
}

/**
 * An operation whose outcome was never observed is settled by looking, not by
 * repeating it. Without a probe, or when the probe cannot tell either, the step
 * stays unresolved so the run reports partial rather than claiming a failure it
 * has no evidence of.
 */
async function settleUnknownOutcome<TResult extends object>(
  db: DatabaseAdapter,
  input: {
    userId: string;
    runId: string;
    operationKey: string;
    operationKind: CloudAgentOperationKind;
    resultSchema: ZodType<TResult>;
    reconcile?: () => Promise<CloudAgentOperationProbe<TResult>>;
    toolName?: string;
  },
): Promise<TResult> {
  if (!input.reconcile) throw new FatalError(OPERATION_UNRECONCILED_MESSAGE);

  let probe: CloudAgentOperationProbe<TResult>;
  try {
    probe = await input.reconcile();
  } catch (error) {
    logger.warn(
      { error, runId: input.runId, operationKey: input.operationKey },
      '[cloud-agent] reconciliation probe failed; the operation stays unresolved',
    );
    throw new FatalError(OPERATION_UNRECONCILED_MESSAGE);
  }

  if (probe.outcome === 'unknown') throw new FatalError(OPERATION_UNRECONCILED_MESSAGE);
  if (probe.outcome === 'failed') {
    const error = { name: 'ReconciledExecutionError', message: probe.message };
    await reconcileCloudAgentExecutionOperation(db, {
      userId: input.userId,
      runId: input.runId,
      operationKey: input.operationKey,
      observed: { outcome: 'failed', error },
    });
    throw recordedFailure(input.operationKind, error);
  }

  const result = input.resultSchema.parse(probe.result);
  await reconcileCloudAgentExecutionOperation(db, {
    userId: input.userId,
    runId: input.runId,
    operationKey: input.operationKey,
    observed: { outcome: 'completed', result: result as Record<string, unknown> },
    ...(input.toolName !== undefined ? { toolName: input.toolName } : {}),
  });
  return result;
}

export async function executeCloudAgentOperation<TResult extends object>(
  db: DatabaseAdapter,
  input: {
    userId: string;
    runId: string;
    billingIdempotencyKey: string;
    operationKey: string;
    operationKind: CloudAgentOperationKind;
    retrySafety: CloudAgentRetrySafety;
    payload: unknown;
    resultSchema: ZodType<TResult>;
    execute: () => Promise<TResult>;
    usage?: (result: TResult) => Record<string, unknown>;
    failureUsage?: (error: unknown) => Record<string, unknown> | null;
    /** Reads the external system to settle an outcome that was never observed. */
    reconcile?: () => Promise<CloudAgentOperationProbe<TResult>>;
    /**
     * The tool a `tool` operation runs. The receipt store reduces what it keeps of a Places tool's
     * result by tool name, because a Places result can arrive with no card to recognise it by
     * (WEB-PLACES-CONTENT-IN-AGENT-RUN-STORES-01).
     */
    toolName?: string;
  },
): Promise<TResult> {
  const inputHash = fingerprintCloudAgentOperation({
    operationKind: input.operationKind,
    operationKey: input.operationKey,
    payload: input.payload,
  });
  const claim = await claimCloudAgentExecutionOperation(db, {
    userId: input.userId,
    runId: input.runId,
    operationKey: input.operationKey,
    operationKind: input.operationKind,
    inputHash,
    retrySafety: input.retrySafety,
  });

  // A replay of a step that already happened must return its receipt; only a
  // side effect that has not happened yet is worth refusing.
  if (claim.disposition === 'acquired') {
    const decision = await authorizeCloudAgentOperation(db, {
      userId: input.userId,
      runId: input.runId,
      operationKey: input.operationKey,
      operationKind: input.operationKind,
      inputHash,
    });
    if (!decision.allowed) {
      const error = { name: 'CloudAgentBudgetRefusal', ...decision.refusal };
      await failCloudAgentExecutionOperation(db, {
        userId: input.userId,
        operationId: claim.operationId,
        leaseToken: claim.leaseToken,
        error,
      });
      logger.warn(
        { runId: input.runId, operationKey: input.operationKey, code: decision.refusal.code },
        '[cloud-agent] run budget refused an operation',
      );
      throw new FatalError(decision.refusal.message);
    }
  }

  switch (claim.disposition) {
    case 'completed':
      return input.resultSchema.parse(claim.result);
    case 'failed':
      throw recordedFailure(input.operationKind, claim.error);
    case 'in_progress':
      throw new RetryableError('Another workflow step is still executing this operation.', {
        retryAfter: '65s',
      });
    case 'outcome_unknown':
      return settleUnknownOutcome(db, input);
    case 'acquired':
      break;
  }

  let result: TResult;
  try {
    const executed = input.resultSchema.parse(
      await withLeaseHeartbeat(
        () =>
          renewCloudAgentExecutionOperationLease(db, {
            userId: input.userId,
            operationId: claim.operationId,
            leaseToken: claim.leaseToken,
          }),
        input.execute,
      ),
    );
    // Cleaned before the receipt, so what the step returns now, what a replay
    // reads back and what the events repeat are the same text.
    result = JSON.parse(storableJson(executed)) as TResult;
  } catch (rawError) {
    const error = sanitizeExecutionError(rawError, input.operationKind);
    const spent = input.failureUsage?.(rawError) ?? null;
    await failCloudAgentExecutionOperation(db, {
      userId: input.userId,
      operationId: claim.operationId,
      leaseToken: claim.leaseToken,
      error: executionError(error),
      ...(spent ? { usage: { billingIdempotencyKey: input.billingIdempotencyKey, ...spent } } : {}),
    });
    throw error;
  }

  await completeCloudAgentExecutionOperation(db, {
    userId: input.userId,
    operationId: claim.operationId,
    leaseToken: claim.leaseToken,
    result: result as Record<string, unknown>,
    usage: {
      billingIdempotencyKey: input.billingIdempotencyKey,
      ...(input.usage?.(result) ?? {}),
    },
    ...(input.toolName !== undefined ? { toolName: input.toolName } : {}),
  });
  return result;
}
