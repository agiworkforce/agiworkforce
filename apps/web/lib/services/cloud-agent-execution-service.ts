import 'server-only';

import { createHash, randomUUID } from 'node:crypto';
import {
  PLACES_RESULT_NOT_SAVED_TEXT,
  cardForStorage,
  isPlacesContentTool,
  parseInteractiveCardDelta,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { lifecycleStatusFromParts, type LifecycleStatus } from '@agiworkforce/types';
import { z } from 'zod';
import { toIsoTimestamp } from '@/lib/server/iso-timestamps';
import type { SameKeys } from '@/lib/schema-key-guard';
import { parseProviderAttemptOperationKey } from '@/app/api/llm/v1/chat/completions/lib/provider-attempt-key';
import {
  addAbsorbedSpend,
  addToolSpend,
  createObservedProviderUsage,
  mergeObservedProviderUsage,
  type ObservedProviderUsage,
  type ProviderUsageObservation,
} from '@/lib/services/managed-usage-accounting-service';

const OperationKindSchema = z.enum(['provider', 'tool']);
const RetrySafetySchema = z.enum(['safe', 'unsafe']);
const OperationStatusSchema = z.enum(['running', 'completed', 'failed', 'outcome_unknown']);
const JsonObjectSchema = z.record(z.string(), z.unknown());

const MIN_OPERATION_LEASE_SECONDS = 60;
export const MAX_OPERATION_LEASE_SECONDS = 300;
const DEFAULT_OPERATION_LEASE_SECONDS = 240;
const MAX_OPERATION_REPLAY_ATTEMPTS = 5;
export const OPERATION_REPLAY_LIMIT_CODE = 'operation_replay_limit_exceeded';
const OPERATION_REPLAY_LIMIT_ERROR = {
  code: OPERATION_REPLAY_LIMIT_CODE,
  message: 'The durable operation exceeded its maximum replay attempts.',
} as const;
const MILLISECONDS_PER_SECOND = 1000;
const OPERATION_LEASE_RENEWAL_SAFETY_DIVISOR = 2;
export const OPERATION_LEASE_RENEWAL_INTERVAL_SECONDS = Math.floor(
  MIN_OPERATION_LEASE_SECONDS / OPERATION_LEASE_RENEWAL_SAFETY_DIVISOR,
);

const LEASE_HEARTBEAT_GRACE_INTERVALS = 3;

export const DEAD_HOLDER_SILENCE_MS =
  OPERATION_LEASE_RENEWAL_INTERVAL_SECONDS *
  LEASE_HEARTBEAT_GRACE_INTERVALS *
  MILLISECONDS_PER_SECOND;

function holderIsStillAlive(updatedAt: string, nowMs: number): boolean {
  const lastHeartbeatMs = Date.parse(updatedAt);
  if (!Number.isFinite(lastHeartbeatMs)) return true;
  return nowMs - lastHeartbeatMs <= DEAD_HOLDER_SILENCE_MS;
}

function clampLeaseSeconds(leaseSeconds: number | undefined): number {
  return Math.min(
    MAX_OPERATION_LEASE_SECONDS,
    Math.max(
      MIN_OPERATION_LEASE_SECONDS,
      Math.trunc(leaseSeconds ?? DEFAULT_OPERATION_LEASE_SECONDS),
    ),
  );
}

export type CloudAgentOperationKind = z.infer<typeof OperationKindSchema>;
export type CloudAgentRetrySafety = z.infer<typeof RetrySafetySchema>;
export type CloudAgentExecutionStatus = z.infer<typeof OperationStatusSchema>;

export type CloudAgentExecutionUsage = ObservedProviderUsage;

interface CloudAgentExecutionOperationRow extends Record<string, unknown> {
  id: string;
  run_id: string;
  user_id: string;
  operation_key: string;
  operation_kind: string;
  input_hash: string;
  retry_safety: string;
  status: string;
  attempt: number | string;
  lease_token: string | null;
  lease_expires_at: string | Date | null;
  result: unknown;
  usage: unknown;
  error: unknown;
  completed_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

export interface CloudAgentExecutionOperation {
  id: string;
  runId: string;
  userId: string;
  operationKey: string;
  operationKind: CloudAgentOperationKind;
  inputHash: string;
  retrySafety: CloudAgentRetrySafety;
  status: CloudAgentExecutionStatus;
  attempt: number;
  leaseToken: string | null;
  leaseExpiresAt: string | null;
  result: Record<string, unknown> | null;
  usage: Record<string, unknown> | null;
  error: Record<string, unknown> | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CloudAgentExecutionClaim =
  | {
      disposition: 'acquired';
      operationId: string;
      leaseToken: string;
      attempt: number;
    }
  | {
      disposition: 'completed';
      result: Record<string, unknown>;
      usage: Record<string, unknown> | null;
    }
  | { disposition: 'failed'; error: Record<string, unknown> | null }
  | { disposition: 'in_progress' }
  | { disposition: 'outcome_unknown' };

export class CloudAgentExecutionConflictError extends Error {
  constructor(message = 'Cloud agent execution operation conflicts with its durable receipt') {
    super(message);
    this.name = 'CloudAgentExecutionConflictError';
  }
}

function mapOperation(row: CloudAgentExecutionOperationRow): CloudAgentExecutionOperation {
  return {
    id: z.string().uuid().parse(row.id),
    runId: z.string().uuid().parse(row.run_id),
    userId: z.string().min(1).parse(row.user_id),
    operationKey: z.string().min(1).max(255).parse(row.operation_key),
    operationKind: OperationKindSchema.parse(row.operation_kind),
    inputHash: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .parse(row.input_hash),
    retrySafety: RetrySafetySchema.parse(row.retry_safety),
    status: OperationStatusSchema.parse(row.status),
    attempt: z.coerce.number().int().positive().parse(row.attempt),
    leaseToken: z.string().uuid().nullable().parse(row.lease_token),
    leaseExpiresAt: z.string().datetime().nullable().parse(toIsoTimestamp(row.lease_expires_at)),
    result: row.result === null ? null : JsonObjectSchema.parse(row.result),
    usage: row.usage === null ? null : JsonObjectSchema.parse(row.usage),
    error: row.error === null ? null : JsonObjectSchema.parse(row.error),
    completedAt: z.string().datetime().nullable().parse(toIsoTimestamp(row.completed_at)),
    createdAt: z.string().datetime().parse(toIsoTimestamp(row.created_at)),
    updatedAt: z.string().datetime().parse(toIsoTimestamp(row.updated_at)),
  };
}

function requireOperation(rows: CloudAgentExecutionOperationRow[]): CloudAgentExecutionOperation {
  const row = rows[0];
  if (!row)
    throw new CloudAgentExecutionConflictError('Execution operation lease is no longer active');
  return mapOperation(row);
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(',')}}`;
}

export function fingerprintCloudAgentOperation(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}

export async function attachCloudAgentWorkflow(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; workflowRunId: string },
): Promise<void> {
  const workflowRunId = z.string().min(1).max(255).parse(input.workflowRunId);
  const rows = await db.query<{ id: string }>(
    `update public.cloud_agent_runs
        set workflow_run_id = $3, updated_at = now()
      where id = $1 and user_id = $2
      returning id`,
    [input.runId, input.userId, workflowRunId],
  );
  if (!rows[0]) throw new CloudAgentExecutionConflictError('Cloud agent run is not owned');
}

/**
 * The turn is no longer this workflow's: the request-scoped transport is about
 * to serve it. A workflow cancel does not stop a step that is already running,
 * so the step reads this mark with its own run id and stops itself. Written
 * before the request-scoped turn starts, so the two never both run on.
 */
export async function supersedeCloudAgentWorkflow(
  db: DatabaseAdapter,
  input: { userId: string; organizationId: string | null; runId: string; workflowRunId: string },
): Promise<void> {
  const workflowRunId = z.string().min(1).max(255).parse(input.workflowRunId);
  const rows = await db.query<{ id: string }>(
    `update public.cloud_agent_runs
        set superseded_workflow_run_id = $3,
            workflow_run_id = case when workflow_run_id = $3 then null else workflow_run_id end,
            updated_at = now()
      where id = $1 and user_id = $2 and organization_id is not distinct from $4::uuid
      returning id`,
    [input.runId, input.userId, workflowRunId, input.organizationId],
  );
  if (!rows[0]) throw new CloudAgentExecutionConflictError('Cloud agent run is not owned');
}

function claimFromOperation(operation: CloudAgentExecutionOperation): CloudAgentExecutionClaim {
  if (operation.status === 'completed' && operation.result) {
    return { disposition: 'completed', result: operation.result, usage: operation.usage };
  }
  if (operation.status === 'failed') return { disposition: 'failed', error: operation.error };
  if (operation.status === 'outcome_unknown') return { disposition: 'outcome_unknown' };
  if (!operation.leaseToken)
    throw new CloudAgentExecutionConflictError('Running operation has no lease');
  return {
    disposition: 'acquired',
    operationId: operation.id,
    leaseToken: operation.leaseToken,
    attempt: operation.attempt,
  };
}

export async function claimCloudAgentExecutionOperation(
  db: DatabaseAdapter,
  input: {
    userId: string;
    runId: string;
    operationKey: string;
    operationKind: CloudAgentOperationKind;
    inputHash: string;
    retrySafety: CloudAgentRetrySafety;
    leaseSeconds?: number;
    now?: Date;
  },
): Promise<CloudAgentExecutionClaim> {
  const operationKey = z.string().min(1).max(255).parse(input.operationKey);
  const operationKind = OperationKindSchema.parse(input.operationKind);
  const inputHash = z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .parse(input.inputHash);
  const retrySafety = RetrySafetySchema.parse(input.retrySafety);
  const leaseSeconds = clampLeaseSeconds(input.leaseSeconds);
  const now = input.now ?? new Date();

  return db.transaction(async (tx) => {
    let rows = await tx.query<CloudAgentExecutionOperationRow>(
      `select * from public.cloud_agent_execution_operations
        where run_id = $1 and user_id = $2 and operation_key = $3
        for update`,
      [input.runId, input.userId, operationKey],
    );

    if (!rows[0]) {
      const leaseToken = randomUUID();
      rows = await tx.query<CloudAgentExecutionOperationRow>(
        `insert into public.cloud_agent_execution_operations (
           run_id, user_id, operation_key, operation_kind, input_hash,
           retry_safety, status, lease_token, lease_expires_at
         ) values ($1, $2, $3, $4, $5, $6, 'running', $7,
           now() + make_interval(secs => $8))
         on conflict (run_id, operation_key) do nothing
         returning *`,
        [
          input.runId,
          input.userId,
          operationKey,
          operationKind,
          inputHash,
          retrySafety,
          leaseToken,
          leaseSeconds,
        ],
      );
      if (rows[0]) return claimFromOperation(mapOperation(rows[0]));

      rows = await tx.query<CloudAgentExecutionOperationRow>(
        `select * from public.cloud_agent_execution_operations
          where run_id = $1 and user_id = $2 and operation_key = $3
          for update`,
        [input.runId, input.userId, operationKey],
      );
    }

    const operation = requireOperation(rows);
    if (
      operation.inputHash !== inputHash ||
      operation.operationKind !== operationKind ||
      operation.retrySafety !== retrySafety
    ) {
      throw new CloudAgentExecutionConflictError();
    }
    if (operation.status !== 'running') return claimFromOperation(operation);

    const leaseExpiresAt = operation.leaseExpiresAt
      ? Date.parse(operation.leaseExpiresAt)
      : Number.NEGATIVE_INFINITY;
    if (leaseExpiresAt > now.getTime() && holderIsStillAlive(operation.updatedAt, now.getTime())) {
      return { disposition: 'in_progress' };
    }

    if (operation.attempt >= MAX_OPERATION_REPLAY_ATTEMPTS) {
      const lastAttemptAgeSeconds = Math.max(
        0,
        Math.round((now.getTime() - Date.parse(operation.updatedAt)) / MILLISECONDS_PER_SECOND),
      );
      const exhaustedRows = await tx.query<CloudAgentExecutionOperationRow>(
        `update public.cloud_agent_execution_operations
            set status = 'failed',
                lease_token = null,
                lease_expires_at = null,
                error = jsonb_build_object(
                  'code', $3::text,
                  'message', $4::text,
                  'lastAttemptAgeSeconds', $5::int
                ),
                completed_at = now(),
                updated_at = now()
          where id = $1 and user_id = $2 and status = 'running'
          returning *`,
        [
          operation.id,
          input.userId,
          OPERATION_REPLAY_LIMIT_ERROR.code,
          OPERATION_REPLAY_LIMIT_ERROR.message,
          lastAttemptAgeSeconds,
        ],
      );
      return claimFromOperation(requireOperation(exhaustedRows));
    }

    if (operation.retrySafety === 'unsafe') {
      const unknownRows = await tx.query<CloudAgentExecutionOperationRow>(
        `update public.cloud_agent_execution_operations
            set status = 'outcome_unknown',
                lease_token = null,
                lease_expires_at = null,
                error = jsonb_build_object(
                  'code', 'expired_unsafe_operation',
                  'message', 'The process stopped before the external outcome was recorded.'
                ),
                updated_at = now()
          where id = $1 and user_id = $2 and status = 'running'
          returning *`,
        [operation.id, input.userId],
      );
      requireOperation(unknownRows);
      return { disposition: 'outcome_unknown' };
    }

    const leaseToken = randomUUID();
    const reacquired = requireOperation(
      await tx.query<CloudAgentExecutionOperationRow>(
        `update public.cloud_agent_execution_operations
            set attempt = attempt + 1,
                lease_token = $3,
                lease_expires_at = now() + make_interval(secs => $4),
                updated_at = now()
          where id = $1 and user_id = $2 and status = 'running'
          returning *`,
        [operation.id, input.userId, leaseToken, leaseSeconds],
      ),
    );
    return claimFromOperation(reacquired);
  });
}

export async function renewCloudAgentExecutionOperationLease(
  db: DatabaseAdapter,
  input: {
    userId: string;
    operationId: string;
    leaseToken: string;
    leaseSeconds?: number;
  },
): Promise<boolean> {
  const leaseSeconds = clampLeaseSeconds(input.leaseSeconds);
  const rows = await db.query<CloudAgentExecutionOperationRow>(
    `update public.cloud_agent_execution_operations
        set lease_expires_at = now() + make_interval(secs => $4),
            updated_at = now()
      where id = $1 and user_id = $2 and lease_token = $3 and status = 'running'
      returning *`,
    [input.operationId, input.userId, input.leaseToken, leaseSeconds],
  );
  return rows.length > 0;
}

const PLACES_CARD_KINDS = new Set(['places.v1', 'itinerary.v1']);

/**
 * What of an operation's result this store may keep. A tool result that carries
 * a Places or itinerary card holds Google Places content twice, in the card
 * and in the text the model read, and Maps Platform terms let an app keep the
 * place ID and nothing else Places returns (WEB-PLACES-CONTENT-IN-AGENT-RUN-STORES-01;
 * the rule and its sources are in `places-storage.ts`). The stored result keeps
 * the reduced card and the card's reduced text in place of the model text, so a
 * replay hands the model what a chat read back from storage would show. A card
 * that holds no Google place, and every other result, is stored as it came.
 *
 * A Places tool can also return its text with no card (`buildPlacesCard` returns null for a payload
 * it cannot shape), so the reduction cannot hang on the card alone. When the caller names the tool
 * and it is a Places tool, a successful result with no card keeps the note in place of the text; an
 * error result holds no Places content and is kept.
 */
export function cloudAgentOperationResultForStorage(
  result: Record<string, unknown>,
  toolName?: string,
): Record<string, unknown> {
  const raw = result['interactiveCard'];
  if (!raw || typeof raw !== 'object') {
    return toolName !== undefined &&
      isPlacesContentTool(toolName) &&
      result['isError'] !== true &&
      typeof result['content'] === 'string'
      ? { ...result, content: PLACES_RESULT_NOT_SAVED_TEXT }
      : result;
  }
  const kind = (raw as { kind?: unknown }).kind;
  if (typeof kind !== 'string' || !PLACES_CARD_KINDS.has(kind)) return result;
  const card = parseInteractiveCardDelta({ card: raw });
  // A card this version cannot read, or reads as an unrecognised kind, is not the one
  // `cardForStorage` can reduce: it comes back as the same card, so keeping `result` would keep the
  // raw body whole.
  if (!card || !card.recognized) {
    const { interactiveCard: _unreadable, ...rest } = result;
    return typeof rest['content'] === 'string'
      ? { ...rest, content: PLACES_RESULT_NOT_SAVED_TEXT }
      : rest;
  }
  const stored = cardForStorage(card);
  if (stored === card) return result;
  return {
    ...result,
    interactiveCard: stored,
    ...(typeof result['content'] === 'string' ? { content: stored.fallback.text } : {}),
  };
}

export async function completeCloudAgentExecutionOperation(
  db: DatabaseAdapter,
  input: {
    userId: string;
    operationId: string;
    leaseToken: string;
    result: Record<string, unknown>;
    usage?: Record<string, unknown> | null;
    /** The tool this operation ran, so a Places tool's text is reduced even when it has no card. */
    toolName?: string;
  },
): Promise<CloudAgentExecutionOperation> {
  const result = cloudAgentOperationResultForStorage(
    JsonObjectSchema.parse(input.result),
    input.toolName,
  );
  const usage = input.usage == null ? null : JsonObjectSchema.parse(input.usage);
  return requireOperation(
    await db.query<CloudAgentExecutionOperationRow>(
      `update public.cloud_agent_execution_operations
          set status = 'completed',
              result = $4::jsonb,
              usage = $5::jsonb,
              error = null,
              lease_token = null,
              lease_expires_at = null,
              completed_at = now(),
              updated_at = now()
        where id = $1 and user_id = $2 and lease_token = $3 and status = 'running'
        returning *`,
      [input.operationId, input.userId, input.leaseToken, result, usage],
    ),
  );
}

export async function failCloudAgentExecutionOperation(
  db: DatabaseAdapter,
  input: {
    userId: string;
    operationId: string;
    leaseToken: string;
    error: Record<string, unknown>;
    usage?: Record<string, unknown>;
  },
): Promise<CloudAgentExecutionOperation> {
  const error = JsonObjectSchema.parse(input.error);
  const usage = input.usage === undefined ? null : JsonObjectSchema.parse(input.usage);
  return requireOperation(
    await db.query<CloudAgentExecutionOperationRow>(
      `update public.cloud_agent_execution_operations
          set status = 'failed',
              error = $4::jsonb,
              usage = coalesce($5::jsonb, usage),
              lease_token = null,
              lease_expires_at = null,
              completed_at = now(),
              updated_at = now()
        where id = $1 and user_id = $2 and lease_token = $3 and status = 'running'
        returning *`,
      [input.operationId, input.userId, input.leaseToken, error, usage],
    ),
  );
}

/**
 * Settles an operation whose outcome was never observed, against what the
 * external system was afterwards found to hold. This is the only way out of
 * `outcome_unknown`: the run may not simply repeat an unsafe write to find out.
 */
export async function reconcileCloudAgentExecutionOperation(
  db: DatabaseAdapter,
  input: {
    userId: string;
    runId: string;
    operationKey: string;
    observed:
      | { outcome: 'completed'; result: Record<string, unknown>; usage?: Record<string, unknown> }
      | { outcome: 'failed'; error: Record<string, unknown> };
    /** The tool this operation ran, so a Places tool's text is reduced even when it has no card. */
    toolName?: string;
  },
): Promise<CloudAgentExecutionOperation | null> {
  const operationKey = z.string().min(1).max(255).parse(input.operationKey);
  const observed = input.observed;
  const completed = observed.outcome === 'completed';
  const result =
    observed.outcome === 'completed'
      ? cloudAgentOperationResultForStorage(JsonObjectSchema.parse(observed.result), input.toolName)
      : null;
  const usage = observed.outcome === 'completed' ? (observed.usage ?? null) : null;
  const error = observed.outcome === 'completed' ? null : JsonObjectSchema.parse(observed.error);
  const rows = await db.query<CloudAgentExecutionOperationRow>(
    `update public.cloud_agent_execution_operations
        set status = $4,
            result = $5::jsonb,
            usage = $6::jsonb,
            error = $7::jsonb,
            lease_token = null,
            lease_expires_at = null,
            completed_at = now(),
            updated_at = now()
      where run_id = $1 and user_id = $2 and operation_key = $3
        and status = 'outcome_unknown'
      returning *`,
    [
      input.runId,
      input.userId,
      operationKey,
      completed ? 'completed' : 'failed',
      result,
      usage,
      error,
    ],
  );
  return rows[0] ? mapOperation(rows[0]) : null;
}

/**
 * Provider attempts the loop moved past: a later attempt of the same step was
 * made, by a same-route retry or a rotation to another route. The step's
 * outcome is its last attempt's, so an earlier attempt's failure is not a
 * failed step. Its receipt keeps the raw reason for staff.
 */
function supersededProviderAttemptKeys(
  outcomes: readonly { operationKey: string; operationKind: CloudAgentOperationKind }[],
): ReadonlySet<string> {
  const lastAttemptByStep = new Map<number, number>();
  for (const outcome of outcomes) {
    if (outcome.operationKind !== 'provider') continue;
    const attempt = parseProviderAttemptOperationKey(outcome.operationKey);
    if (!attempt) continue;
    const last = lastAttemptByStep.get(attempt.step);
    if (last === undefined || attempt.attempt > last) {
      lastAttemptByStep.set(attempt.step, attempt.attempt);
    }
  }
  const superseded = new Set<string>();
  for (const outcome of outcomes) {
    if (outcome.operationKind !== 'provider') continue;
    const attempt = parseProviderAttemptOperationKey(outcome.operationKey);
    if (attempt && attempt.attempt < (lastAttemptByStep.get(attempt.step) ?? attempt.attempt)) {
      superseded.add(outcome.operationKey);
    }
  }
  return superseded;
}

export interface CloudAgentOperationOutcome {
  operationKey: string;
  operationKind: CloudAgentOperationKind;
  status: CloudAgentExecutionStatus;
  retrySafety: CloudAgentRetrySafety;
  /** What the user is owed for this step: the sanitised failure, never a payload. */
  reason: string | null;
}

export interface CloudAgentRunOutcomeSummary {
  status: LifecycleStatus;
  outcomes: CloudAgentOperationOutcome[];
  failures: CloudAgentOperationOutcome[];
  /** Steps still owing a reconciliation; a run holding one has not ended. */
  unresolved: CloudAgentOperationOutcome[];
  /** Provider attempts a later attempt of the same step replaced; none of the verdict above. */
  superseded: CloudAgentOperationOutcome[];
}

const EXECUTION_LIFECYCLE_STATUS = {
  running: 'running',
  completed: 'completed',
  failed: 'failed',
  outcome_unknown: 'outcome_unknown',
} as const satisfies Readonly<Record<CloudAgentExecutionStatus, LifecycleStatus>>;

function outcomeReason(status: CloudAgentExecutionStatus, error: unknown): string | null {
  if (status === 'completed' || status === 'running') return null;
  const message = (error as { message?: unknown } | null)?.message;
  if (typeof message === 'string' && message.trim().length > 0) return message;
  return status === 'outcome_unknown'
    ? 'This step reached an external system, but its outcome was never confirmed.'
    : 'This step failed without a recorded reason.';
}

/**
 * How a run ended, derived from the durable receipts its steps already wrote.
 * Nothing here is stored: a second copy of the verdict is a second thing to be
 * wrong, and the receipts are what the replay logic reads anyway.
 */
export async function summarizeCloudAgentRunOutcome(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<CloudAgentRunOutcomeSummary> {
  const rows = await db.query<{
    operation_key: string;
    operation_kind: string;
    status: string;
    retry_safety: string;
    error: unknown;
  }>(
    `select operation_key, operation_kind, status, retry_safety, error
       from public.cloud_agent_execution_operations
      where run_id = $1 and user_id = $2
      order by created_at asc, operation_key asc`,
    [input.runId, input.userId],
  );
  const outcomes = rows.map((row) => {
    const status = OperationStatusSchema.parse(row.status);
    return {
      operationKey: z.string().min(1).max(255).parse(row.operation_key),
      operationKind: OperationKindSchema.parse(row.operation_kind),
      status,
      retrySafety: RetrySafetySchema.parse(row.retry_safety),
      reason: outcomeReason(status, row.error),
    };
  });
  const supersededKeys = supersededProviderAttemptKeys(outcomes);
  const steps = outcomes.filter((outcome) => !supersededKeys.has(outcome.operationKey));
  return {
    status: lifecycleStatusFromParts(
      steps.map((outcome) => EXECUTION_LIFECYCLE_STATUS[outcome.status]),
    ),
    outcomes: steps,
    failures: steps.filter((outcome) => outcome.status === 'failed'),
    unresolved: steps.filter((outcome) => outcome.status === 'outcome_unknown'),
    superseded: outcomes.filter((outcome) => supersededKeys.has(outcome.operationKey)),
  };
}

interface CloudAgentExecutionUsageRow extends Record<string, unknown> {
  provider_calls: number | string;
  input_tokens: number | string;
  output_tokens: number | string;
  cache_read_tokens: number | string;
  cache_write_tokens: number | string;
  cache_write_1h_tokens: number | string;
  cache_write_12h_tokens: number | string;
  reasoning_tokens: number | string;
  provider_usage_receipts: unknown;
  tool_spend_microusd: number | string;
  absorbed_microusd: number | string;
}

const ProviderUsageObservationSchema = z
  .object({
    inputTokens: z.number().nonnegative(),
    outputTokens: z.number().nonnegative(),
    cacheReadTokens: z.number().nonnegative(),
    cacheWriteTokens: z.number().nonnegative(),
    cacheWrite1hTokens: z.number().nonnegative(),
    cacheWrite12hTokens: z.number().nonnegative().optional(),
    reasoningTokens: z.number().nonnegative(),
    provider: z.string().min(1).optional(),
    model: z.string().min(1).optional(),
    costDollars: z.number().finite().nonnegative().optional(),
    costSource: z.enum(['provider_reported', 'estimated']).optional(),
    tokenSource: z.enum(['provider_reported', 'estimated']).optional(),
    routeId: z.string().min(1).nullable().optional(),
    upstreamProvider: z.string().min(1).optional(),
    providerReportedCostUsd: z.number().finite().nonnegative().optional(),
    speed: z.enum(['standard', 'fast']).optional(),
  })
  .strict();
const providerUsageObservationSchemaCoversObservation: SameKeys<
  z.infer<typeof ProviderUsageObservationSchema>,
  ProviderUsageObservation
> = true;
void providerUsageObservationSchemaCoversObservation;

const ProviderUsageReceiptSchema = z
  .object({
    inputTokens: z.number().nonnegative().default(0),
    outputTokens: z.number().nonnegative().default(0),
    cacheReadTokens: z.number().nonnegative().default(0),
    cacheWriteTokens: z.number().nonnegative().default(0),
    cacheWrite1hTokens: z.number().nonnegative().default(0),
    cacheWrite12hTokens: z.number().nonnegative().optional(),
    reasoningTokens: z.number().nonnegative().default(0),
    provider: z.string().min(1).optional(),
    model: z.string().min(1).optional(),
    providerCostDollars: z.number().finite().nonnegative().optional(),
    providerCallObservations: z.array(ProviderUsageObservationSchema).optional(),
    webSearchRequests: z.number().int().nonnegative().optional(),
    webFetchRequests: z.number().int().nonnegative().optional(),
    hostedCodeExecution: z
      .object({
        provider: z.string().min(1),
        requests: z.number().nonnegative(),
        containerIds: z.array(z.string().min(1)),
        elapsedMs: z.number().nonnegative(),
      })
      .strict()
      .optional(),
    toolSpendMicrousd: z.number().nonnegative().optional(),
  })
  .passthrough();

async function readCloudAgentUsage(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; billingIdempotencyKey: string | null },
): Promise<CloudAgentExecutionUsage> {
  const rows = await db.query<CloudAgentExecutionUsageRow>(
    `select count(*)::bigint as provider_calls,
            coalesce(sum(case when jsonb_typeof(usage->'inputTokens') = 'number'
              then (usage->>'inputTokens')::bigint else 0 end), 0)::bigint as input_tokens,
            coalesce(sum(case when jsonb_typeof(usage->'outputTokens') = 'number'
              then (usage->>'outputTokens')::bigint else 0 end), 0)::bigint as output_tokens,
            coalesce(sum(case when jsonb_typeof(usage->'cacheReadTokens') = 'number'
              then (usage->>'cacheReadTokens')::bigint else 0 end), 0)::bigint as cache_read_tokens,
            coalesce(sum(case when jsonb_typeof(usage->'cacheWriteTokens') = 'number'
              then (usage->>'cacheWriteTokens')::bigint else 0 end), 0)::bigint as cache_write_tokens,
            coalesce(sum(case when jsonb_typeof(usage->'cacheWrite1hTokens') = 'number'
              then (usage->>'cacheWrite1hTokens')::bigint else 0 end), 0)::bigint
              as cache_write_1h_tokens,
            coalesce(sum(case when jsonb_typeof(usage->'cacheWrite12hTokens') = 'number'
              then (usage->>'cacheWrite12hTokens')::bigint else 0 end), 0)::bigint
              as cache_write_12h_tokens,
            coalesce(sum(case when jsonb_typeof(usage->'reasoningTokens') = 'number'
              then (usage->>'reasoningTokens')::bigint else 0 end), 0)::bigint as reasoning_tokens,
            coalesce(jsonb_agg(usage order by created_at, operation_key), '[]'::jsonb)
              as provider_usage_receipts,
            (select coalesce(sum((tool.usage->>'toolSpendMicrousd')::numeric), 0)
               from public.cloud_agent_execution_operations tool
              where tool.run_id = $1 and tool.user_id = $2
                and tool.operation_kind = 'tool' and tool.status = 'completed'
                and jsonb_typeof(tool.usage->'toolSpendMicrousd') = 'number'
                and ($3::text is null or tool.usage->>'billingIdempotencyKey' = $3))
              as tool_spend_microusd,
            (select coalesce(sum((own.usage->>'absorbedMicrousd')::numeric), 0)
               from public.cloud_agent_execution_operations own
              where own.run_id = $1 and own.user_id = $2
                and own.operation_kind = 'provider'
                and coalesce((own.usage->>'absorbed')::boolean, false)
                and jsonb_typeof(own.usage->'absorbedMicrousd') = 'number'
                and ($3::text is null or own.usage->>'billingIdempotencyKey' = $3))
              as absorbed_microusd
       from public.cloud_agent_execution_operations
      where run_id = $1 and user_id = $2
        and operation_kind = 'provider'
        and (status = 'completed' or (status = 'failed' and usage is not null))
        and not coalesce((usage->>'absorbed')::boolean, false)
        and ($3::text is null or usage->>'billingIdempotencyKey' = $3)`,
    [input.runId, input.userId, input.billingIdempotencyKey],
  );
  const row = rows[0];
  if (!row) throw new CloudAgentExecutionConflictError('Cloud agent execution usage unavailable');
  const counter = z.coerce.number().int().nonnegative().safe();
  const receipts = z.array(ProviderUsageReceiptSchema).parse(row.provider_usage_receipts);
  const providerCallObservations: ProviderUsageObservation[] = receipts.flatMap((receipt) => {
    if (receipt.providerCallObservations?.length) return receipt.providerCallObservations;
    return [
      {
        inputTokens: receipt.inputTokens,
        outputTokens: receipt.outputTokens,
        cacheReadTokens: receipt.cacheReadTokens,
        cacheWriteTokens: receipt.cacheWriteTokens,
        cacheWrite1hTokens: receipt.cacheWrite1hTokens,
        ...(receipt.cacheWrite12hTokens
          ? { cacheWrite12hTokens: receipt.cacheWrite12hTokens }
          : {}),
        reasoningTokens: receipt.reasoningTokens,
        ...(receipt.provider ? { provider: receipt.provider } : {}),
        ...(receipt.model ? { model: receipt.model } : {}),
        ...(receipt.providerCostDollars !== undefined
          ? { costDollars: receipt.providerCostDollars }
          : {}),
      },
    ];
  });
  const recordedCosts = receipts
    .map((receipt) => receipt.providerCostDollars)
    .filter((cost): cost is number => cost !== undefined);
  const toolUsage = createObservedProviderUsage();
  for (const receipt of receipts) {
    mergeObservedProviderUsage(toolUsage, {
      ...createObservedProviderUsage(),
      ...(receipt.webSearchRequests ? { webSearchRequests: receipt.webSearchRequests } : {}),
      ...(receipt.webFetchRequests ? { webFetchRequests: receipt.webFetchRequests } : {}),
      ...(receipt.hostedCodeExecution ? { hostedCodeExecution: receipt.hostedCodeExecution } : {}),
      ...(receipt.toolSpendMicrousd ? { toolSpendMicrousd: receipt.toolSpendMicrousd } : {}),
    });
  }
  addToolSpend(toolUsage, z.coerce.number().nonnegative().parse(row.tool_spend_microusd));
  addAbsorbedSpend(toolUsage, z.coerce.number().nonnegative().parse(row.absorbed_microusd));
  return {
    ...toolUsage,
    providerCalls: counter.parse(row.provider_calls),
    inputTokens: counter.parse(row.input_tokens),
    outputTokens: counter.parse(row.output_tokens),
    cacheReadTokens: counter.parse(row.cache_read_tokens),
    cacheWriteTokens: counter.parse(row.cache_write_tokens),
    cacheWrite1hTokens: counter.parse(row.cache_write_1h_tokens),
    ...(counter.parse(row.cache_write_12h_tokens ?? 0) > 0
      ? { cacheWrite12hTokens: counter.parse(row.cache_write_12h_tokens) }
      : {}),
    reasoningTokens: counter.parse(row.reasoning_tokens),
    ...(providerCallObservations.length > 0 ? { providerCallObservations } : {}),
    ...(recordedCosts.length > 0
      ? { providerCostDollars: recordedCosts.reduce((total, cost) => total + cost, 0) }
      : {}),
  };
}

/**
 * A provider attempt the run retried or rotated away from, or one that repaired
 * a page: its spend is booked as absorbed cost, so the run's billed usage no
 * longer counts it. A Free run books it when it settles, so it is kept here.
 */
export async function markCloudAgentProviderOperationAbsorbed(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; operationKey: string; absorbedMicrousd?: number },
): Promise<void> {
  await db.transaction(async (tx) => {
    await markCloudAgentProviderOperationAbsorbedLocked(tx, input);
  });
}

/**
 * The write itself, for a caller that already holds a transaction (the data
 * layer refuses to nest one). It takes the row with for update first so it
 * cannot interleave with the attempt's own completion write to the usage
 * document.
 */
export async function markCloudAgentProviderOperationAbsorbedLocked(
  tx: DatabaseAdapter,
  input: { userId: string; runId: string; operationKey: string; absorbedMicrousd?: number },
): Promise<void> {
  const operationKey = z.string().min(1).max(255).parse(input.operationKey);
  await tx.query(
    `select 1 from public.cloud_agent_execution_operations
      where run_id = $1 and user_id = $2 and operation_key = $3
      for update`,
    [input.runId, input.userId, operationKey],
  );
  await tx.query(
    `update public.cloud_agent_execution_operations
        set usage = usage || $4::jsonb, updated_at = now()
      where run_id = $1 and user_id = $2 and operation_key = $3
        and operation_kind = 'provider' and usage is not null`,
    [
      input.runId,
      input.userId,
      operationKey,
      JSON.stringify({
        absorbed: true,
        ...(input.absorbedMicrousd ? { absorbedMicrousd: input.absorbedMicrousd } : {}),
      }),
    ],
  );
}

export async function getCloudAgentExecutionUsage(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; billingIdempotencyKey: string },
): Promise<CloudAgentExecutionUsage> {
  return readCloudAgentUsage(db, {
    userId: input.userId,
    runId: input.runId,
    billingIdempotencyKey: z.string().min(8).max(128).parse(input.billingIdempotencyKey),
  });
}

/**
 * What the whole run has consumed, across every settlement. A budget is spent
 * by the run, not by one of its billing keys, so this is the number a live cap
 * is measured against.
 */
export async function getCloudAgentRunUsage(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<CloudAgentExecutionUsage> {
  return readCloudAgentUsage(db, { ...input, billingIdempotencyKey: null });
}
