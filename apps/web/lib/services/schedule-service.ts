import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  AGENT_THREAD_CARD_SUMMARY_MAX_CHARS,
  AGENT_THREAD_CARD_TITLE_MAX_CHARS,
  MANAGED_CLOUD_SCHEDULE_DEFAULT_SOURCES,
  ManagedCloudScheduleNotificationSettingsSchema,
  MANAGED_CLOUD_SCHEDULE_MAX_CONNECTORS,
  MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP,
  MANAGED_CLOUD_SCHEDULE_PAUSED_REASONS,
  ManagedCloudScheduleRunApprovalToolCallSchema,
  ManagedCloudScheduleSourcesSchema,
  type ManagedCloudScheduleSources,
  type ManagedCloudScheduleRun,
  type ManagedCloudScheduleRunApproval,
  type ManagedCloudScheduleRunApprovalToolCall,
  type ManagedCloudScheduleRunPendingApproval,
  type ManagedCloudScheduleTask,
  type AgentThreadCard,
} from '@agiworkforce/cloud-contracts';
import { createPublicTextDeltaProjector } from '@/app/api/llm/v1/chat/completions/lib/agent-event-stream';
import type { ToolLoopApprovalCheckpoint } from '@/app/api/llm/v1/chat/completions/lib/tool-loop';
import type { TurnTrustSnapshot } from '@/app/api/llm/v1/chat/completions/lib/turn-trust-context';
import {
  checkToolApprovalActions,
  toolApprovalActionHash,
} from '@/app/api/llm/v1/chat/completions/lib/tool-approval-action';
import { APPROVAL_CHECKPOINT_TTL_HOURS } from '@/lib/services/cloud-agent-run-service';
import {
  creditsFromMicrousd,
  formatCredits,
  productLinkPath,
  getBillingPlanPricing,
  getModelMetadataById,
  getPlanMaxScheduledTasks,
  isAutoModeModelId,
  microusdFromCredits,
} from '@agiworkforce/types';
import {
  endedRunMessage,
  isProjectDeleted,
  isProjectDeletedMessage,
  releaseSchedulesOfDeletedProject,
} from '@/lib/services/schedule-project-release';
import { scheduleSweepIntervalMs } from '@/lib/schedules/schedule-sweep-cadence';
import type { AutoFallbackRoute } from '@agiworkforce/routing';
import type { ManagedCloudPolicySnapshot } from '@/lib/server/managed-cloud-routing/admission';
import type { InferenceSwitchedOff } from '@/lib/feature-flags/inference-kill-switches';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  createClaimedUserScopedDb,
  type ClaimedUserScope,
} from '@/lib/server/claimed-user-scope-db';
import { logger } from '@/lib/logger';
import { OBSERVABILITY_ATTRIBUTE } from '@/lib/observability/attributes';
import { captureWorkerFailure } from '@/lib/observability/error-capture';
import { withSpan } from '@/lib/observability/span';
import {
  NoFurtherOccurrenceError,
  assertDeliverableCadence,
  buildCronExpression,
  getNextExecutionAt,
  validateTimeZone,
  type ProductRecurrence,
  type ScheduleTiming,
} from '@/lib/schedules/schedule-time';
import { normalizeDayparts, type Daypart } from '@/lib/schedules/dayparts';
import { normalizeRecurrenceRule, parseRecurrenceRule } from '@/lib/schedules/recurrence-rule';
import { normalizeEligibleScheduleModel } from '@/lib/schedules/schedule-models';
import {
  normalizeScheduleCondition,
  type ScheduleCondition,
  type ScheduleConditionState,
} from '@/lib/schedules/schedule-condition';
import {
  UNATTENDED_RUN_DENIED_STATUSES,
  ownerMayRunUnattendedSql,
} from '@/lib/auth/account-lifecycle';
import {
  MEMBERSHIP_STATUSES_THAT_MAY_ACT,
  ownerIsActiveWorkspaceMemberSql,
} from '@/lib/server/workspace-scope';
import { enqueueJob } from '@/lib/jobs/job-service';
import { buildPage, keysetSql, type KeysetCursor } from '@/lib/identity/pagination';
import { recordAuditEvent } from '@/lib/security-audit';
import { executeScheduledAgent } from './scheduled-agent-executor';
import { scheduleHoldsPlanPlaceSql } from './schedule-service-plan-allowance';
import { loadAgentTurnConfig } from '@/lib/agents/agent-turn-config';
import { postAgentThreadCard } from '@/lib/agents/agent-thread-cards';
import { runWithinScheduleRun } from '@/lib/schedules/schedule-run-scope';
import { evaluateScheduleCondition } from './schedule-condition-service';
import { writeScheduleRunIntoChat } from './schedule-run-chat';

const DEFAULT_LEASE_SECONDS = 45;
const MAX_BATCH_SIZE = 100;
const MAX_PAGE_SIZE = 100;
const MAX_ERROR_LENGTH = 2_000;
const SCHEDULE_WORKER_NAME = 'scheduled-task';
const CREDIT_CAP_REACHED_RESULT_KEY = 'creditCapReached';
const APPROVAL_EXPIRED_MESSAGE = `Nobody approved or denied the step this run was waiting on within ${APPROVAL_CHECKPOINT_TTL_HOURS} hours, so the run stopped. Resume the schedule to run it again.`;

export function missedExecutionGraceMs(): number {
  return 2 * scheduleSweepIntervalMs();
}
/** Past this a one-time task no longer means what was asked for, such as a note for a holiday. */
const LATEST_ONE_TIME_RUN_MS = 24 * 3_600_000;
const MAX_RETRY_ATTEMPTS = 5;
const MIN_RETRY_BACKOFF_SECONDS = 60;
const MAX_RETRY_BACKOFF_SECONDS = 86_400;
const DEFAULT_RETRY_BACKOFF_SECONDS = 300;
const SCHEDULE_TYPES = ['cron', 'once', 'interval', 'rrule', 'event'] as const;
const PRODUCT_RECURRENCES = [
  'once',
  'daily',
  'weekly',
  'monthly',
  'custom',
  'interval',
  'rrule',
  'event',
] as const;

export type MissedExecutionPolicy = 'run_once' | 'skip';

export type ScheduleRunStatus = ManagedCloudScheduleRun['status'];
export type ScheduleTriggerSource = ManagedCloudScheduleRun['triggerSource'];

export class ScheduleNotFoundError extends Error {
  constructor(message = 'Schedule not found') {
    super(message);
    this.name = 'ScheduleNotFoundError';
  }
}

export class ScheduleConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScheduleConflictError';
  }
}

export class ScheduleLimitError extends Error {
  constructor(
    message: string,
    readonly planTier: string,
    readonly limit: number,
  ) {
    super(message);
    this.name = 'ScheduleLimitError';
  }
}

export class ScheduleValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScheduleValidationError';
  }
}

export interface ScheduleInput {
  name: string;
  description?: string | null;
  prompt: string;
  model?: string | null;
  recurrence: ProductRecurrence;
  cronExpression?: string | null;
  scheduledAt?: string | null;
  intervalMs?: number | null;
  timeOfDay?: string;
  daysOfWeek?: readonly number[];
  dayOfMonth?: number | null;
  timezone: string;
  isActive?: boolean;
  expiresAt?: string | null;
  maxExecutions?: number | null;
  creditCap?: number | null;
  notificationSettings?: unknown;
  projectId?: string | null;
  agentId?: string | null;
  recurrenceRule?: string | null;
  dayparts?: unknown;
  retryMaxAttempts?: number;
  retryBackoffSeconds?: number;
  missedExecutionPolicy?: MissedExecutionPolicy;
  condition?: unknown;
  sources?: unknown;
  connectors?: unknown;
}

export type ScheduleUpdateInput = Partial<ScheduleInput>;

/**
 * Who wrote a task's prompt, when it was not the person through the Schedules
 * screen or the API: the assistant, in a chat that held outside content or
 * not. Set only by the server, never from a request body, and dropped when
 * the person rewrites the prompt.
 */
export interface SchedulePromptOrigin {
  author: 'assistant';
  outsideContent: boolean;
}

const SCHEDULE_PROMPT_ORIGIN_KEY = 'promptOrigin';

export function schedulePromptOrigin(
  metadata: Record<string, unknown> | null | undefined,
): SchedulePromptOrigin | null {
  const stored = metadata?.[SCHEDULE_PROMPT_ORIGIN_KEY];
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return null;
  const { author, outsideContent } = stored as Record<string, unknown>;
  return author === 'assistant' && typeof outsideContent === 'boolean'
    ? { author, outsideContent }
    : null;
}

export type ScheduleTask = ManagedCloudScheduleTask;
export type ScheduleRun = ManagedCloudScheduleRun;

export interface ClaimedScheduleRun {
  runId: string;
  scheduledFor: string;
  triggerSource?: ScheduleTriggerSource;
  startedAt?: string;
  attemptCount?: number;
  dueAt?: string;
  scope: ClaimedUserScope;
  task: ScheduleTask;
}

export interface ScheduledRunRoute {
  provider: string;
  providerModelId: string;
  modelKey: string;
  routeId: string;
  /**
   * The routes admission ranked behind this one and the account rules and
   * switches it admitted them under, for the run it was admitted for. A
   * checkpoint never stores it: a stale policy must not admit a hop days later,
   * so a run resumed from an approval continues on its stored route alone.
   */
  failover?: ScheduledRunFailover;
}

export interface ScheduledRunFailover {
  routes: readonly AutoFallbackRoute[];
  policy: ManagedCloudPolicySnapshot;
  harnessId: string;
  /** What was switched off for this account when the run was admitted. */
  switchedOff?: InferenceSwitchedOff;
}

export type ScheduledRunApprovalCheckpoint = Pick<
  ToolLoopApprovalCheckpoint,
  'sessionId' | 'turnId' | 'nextEventSequence' | 'completedSteps' | 'messages' | 'pendingToolCalls'
> & {
  route: ScheduledRunRoute;
  sensitiveContextPresent: boolean;
  /** The run's prompt carried an outside system's event; a resume keeps counting it. */
  untrustedContextPresent?: boolean;
  /** The loop's trust state at the pause; a resume without it shows no URLs. */
  turnTrust?: TurnTrustSnapshot;
  /** The project the run started in, which its task may have left since. */
  startedInProjectId?: string | null;
};

export interface ScheduledRunApproval {
  checkpoint: ScheduledRunApprovalCheckpoint;
  toolCalls: ManagedCloudScheduleRunApprovalToolCall[];
}

export interface ScheduledRunResume {
  checkpoint: ScheduledRunApprovalCheckpoint;
  decision: ManagedCloudScheduleRunApproval['decision'];
  missedExecution: MissedExecution | null;
}

export interface ScheduledExecutionResult {
  text: string;
  model: string;
  provider?: string;
  toolsUsed?: string[];
  usage?: Record<string, unknown>;
  billingStatus?: string;
  approval?: ScheduledRunApproval;
  cancellation?: ScheduledExecutionCancellation;
}

const SCHEDULED_EXECUTION_REFUSAL_REASONS = [
  'managed_compute_access_denied',
  'secret_handling_blocked',
  'plan_schedule_limit',
] as const;

export type ScheduledExecutionRefusalReason = (typeof SCHEDULED_EXECUTION_REFUSAL_REASONS)[number];

export interface ScheduledExecutionCancellation {
  reason: ScheduledExecutionRefusalReason;
  code: string;
  message: string;
}

function isScheduledExecutionRefusalReason(
  value: unknown,
): value is ScheduledExecutionRefusalReason {
  return SCHEDULED_EXECUTION_REFUSAL_REASONS.some((reason) => reason === value);
}

export function scheduleRunPolicyRefusal(
  run: Pick<ScheduleRun, 'status' | 'result'>,
): ScheduledExecutionCancellation | null {
  if (run.status !== 'cancelled') return null;
  const cancellation = run.result?.['cancellation'];
  if (!cancellation || typeof cancellation !== 'object' || Array.isArray(cancellation)) return null;
  const value = cancellation as Record<string, unknown>;
  const reason = value['reason'];
  if (
    !isScheduledExecutionRefusalReason(reason) ||
    typeof value['code'] !== 'string' ||
    typeof value['message'] !== 'string'
  ) {
    return null;
  }
  return { reason, code: value['code'], message: value['message'] };
}

export type ScheduledTaskExecutor = (
  task: ScheduleTask,
  signal: AbortSignal,
  runId: string,
  scope: ClaimedUserScope & {
    db: DatabaseAdapter;
    /** The time a late run was due, for the run to be told. */
    lateFor?: string;
  },
  resume?: ScheduledRunResume,
) => Promise<ScheduledExecutionResult>;

type DatabaseTimestamp = string | Date;

interface TaskRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  organization_id: string | null;
  project_id: string | null;
  agent_id?: string | null;
  name: string;
  description: string | null;
  schedule_type: string;
  cron_expression: string | null;
  execute_at: DatabaseTimestamp | null;
  interval_ms: number | string | null;
  timezone: string;
  is_enabled: boolean;
  expires_at: DatabaseTimestamp | null;
  max_executions: number | null;
  execution_count: number;
  action_type: string;
  action_config: Record<string, unknown> | null;
  prompt: string | null;
  model: string | null;
  status: string;
  last_executed_at: DatabaseTimestamp | null;
  next_execution_at: DatabaseTimestamp | null;
  last_error: string | null;
  metadata: Record<string, unknown> | null;
  created_at: DatabaseTimestamp;
  updated_at: DatabaseTimestamp;
  recurrence_rule?: string | null;
  dayparts?: Daypart[] | null;
  retry_max_attempts?: number | null;
  retry_backoff_seconds?: number | null;
  retry_attempt?: number | null;
  retry_scheduled_for?: DatabaseTimestamp | null;
  missed_execution_policy?: string | null;
  condition?: ScheduleCondition | null;
  condition_state?: ScheduleConditionState | null;
  credit_cap_microusd?: number | string | null;
  paused_reason?: string | null;
  credits_used_microusd?: number | string | null;
}

interface RunRow extends Record<string, unknown> {
  id: string;
  task_id: string;
  status: string;
  trigger_source: string;
  scheduled_for: DatabaseTimestamp | null;
  started_at: DatabaseTimestamp;
  completed_at: DatabaseTimestamp | null;
  duration_ms: number | null;
  result: Record<string, unknown> | null;
  error: string | null;
  idempotency_key: string;
  lease_expires_at: DatabaseTimestamp | null;
  attempt_count: number;
  credits_used_microusd?: number | string | null;
  approval_checkpoint?: Record<string, unknown> | null;
  approval_request?: Record<string, unknown> | null;
  approval_requested_at?: DatabaseTimestamp | null;
  approval_expires_at?: DatabaseTimestamp | null;
  answer_conversation_id?: string | null;
}

type ClaimRow = TaskRow & {
  run_id: string;
  run_started_at: DatabaseTimestamp;
  scheduled_for: DatabaseTimestamp;
  trigger_source: ScheduleTriggerSource;
  run_attempt_count?: number | null;
  due_at?: DatabaseTimestamp | null;
};

function asTaskStatus(value: string): ScheduleTask['status'] {
  if (['active', 'paused', 'completed', 'failed', 'expired'].includes(value)) {
    return value as ScheduleTask['status'];
  }
  throw new Error(`Invalid scheduled task status: ${value}`);
}

function asRunStatus(value: string): ScheduleRunStatus {
  if (
    ['running', 'success', 'failed', 'timeout', 'cancelled', 'awaiting_approval'].includes(value)
  ) {
    return value as ScheduleRunStatus;
  }
  throw new Error(`Invalid schedule run status: ${value}`);
}

function asTriggerSource(value: string): ScheduleTriggerSource {
  if (['schedule', 'manual', 'webhook', 'api'].includes(value)) {
    return value as ScheduleTriggerSource;
  }
  throw new Error(`Invalid schedule trigger source: ${value}`);
}

function timestampString<T extends DatabaseTimestamp | null>(
  value: T,
): T extends null ? null : string {
  return (value instanceof Date ? value.toISOString() : value) as T extends null ? null : string;
}

export function mapScheduleTask(row: TaskRow): ScheduleTask {
  const scheduleType = row.schedule_type;
  const actionType = row.action_type;
  if (!(SCHEDULE_TYPES as readonly string[]).includes(scheduleType)) {
    throw new Error(`Invalid schedule type: ${scheduleType}`);
  }
  if (!['agent', 'workflow', 'notification', 'command'].includes(actionType)) {
    throw new Error(`Invalid scheduled action type: ${actionType}`);
  }
  return {
    id: row.id,
    userId: row.user_id,
    projectId: row.project_id,
    agentId: row.agent_id ?? null,
    name: row.name,
    description: row.description,
    scheduleType: scheduleType as ScheduleTask['scheduleType'],
    cronExpression: row.cron_expression,
    executeAt: timestampString(row.execute_at),
    intervalMs: row.interval_ms === null ? null : Number(row.interval_ms),
    timezone: row.timezone,
    isEnabled: row.is_enabled,
    expiresAt: timestampString(row.expires_at),
    maxExecutions: row.max_executions,
    executionCount: row.execution_count,
    actionType: actionType as ScheduleTask['actionType'],
    actionConfig: row.action_config,
    prompt: row.prompt,
    model: row.model,
    status: asTaskStatus(row.status),
    lastExecutedAt: timestampString(row.last_executed_at),
    nextExecutionAt: timestampString(row.next_execution_at),
    lastError: row.last_error,
    metadata: row.metadata,
    createdAt: timestampString(row.created_at),
    updatedAt: timestampString(row.updated_at),
    recurrenceRule: row.recurrence_rule ?? null,
    dayparts: row.dayparts ?? null,
    retryMaxAttempts: Number(row.retry_max_attempts ?? 0),
    retryBackoffSeconds: Number(row.retry_backoff_seconds ?? DEFAULT_RETRY_BACKOFF_SECONDS),
    retryAttempt: Number(row.retry_attempt ?? 0),
    missedExecutionPolicy: row.missed_execution_policy === 'skip' ? 'skip' : 'run_once',
    condition: row.condition ?? null,
    conditionState: row.condition_state ?? null,
    creditCap:
      row.credit_cap_microusd === null || row.credit_cap_microusd === undefined
        ? null
        : creditsFromMicrousd(Number(row.credit_cap_microusd)),
    creditsUsed: creditsFromMicrousd(Number(row.credits_used_microusd ?? 0)),
    pausedReason:
      MANAGED_CLOUD_SCHEDULE_PAUSED_REASONS.find((reason) => reason === row.paused_reason) ?? null,
    notificationSettings: ManagedCloudScheduleNotificationSettingsSchema.parse(
      row.metadata?.['notificationSettings'] ?? {},
    ),
    sources: sourcesFromMetadata(row.metadata),
    connectors: connectorsFromMetadata(row.metadata),
  };
}

function pendingApprovalOf(row: RunRow): ManagedCloudScheduleRunPendingApproval | null {
  if (row.status !== 'awaiting_approval') return null;
  const toolCalls = ManagedCloudScheduleRunApprovalToolCallSchema.array()
    .min(1)
    .safeParse(row.approval_request?.['toolCalls']);
  if (!toolCalls.success || !row.approval_requested_at || !row.approval_expires_at) return null;
  const checkpoint = approvalCheckpointOf(row.approval_checkpoint);
  return {
    requestedAt: new Date(row.approval_requested_at).toISOString(),
    expiresAt: new Date(row.approval_expires_at).toISOString(),
    // The hash names the exact action the card shows. It is computed here from the
    // paused checkpoint, so a run parked before hashes existed still has one.
    toolCalls: toolCalls.data.map((call) => {
      const paused = checkpoint?.pendingToolCalls.find((pending) => pending.id === call.id);
      return checkpoint && paused
        ? { ...call, actionHash: toolApprovalActionHash(checkpoint, paused) }
        : call;
    }),
  };
}

function answerText(text: string): string {
  const projector = createPublicTextDeltaProjector();
  return (projector.push(text) + projector.flush()).trim();
}

function answerOf(result: Record<string, unknown> | null): Record<string, unknown> | null {
  const text = result?.['text'];
  return typeof text === 'string' ? { ...result, text: answerText(text) } : result;
}

export function mapScheduleRun(row: RunRow): ScheduleRun {
  const result = answerOf(row.result);
  return {
    id: row.id,
    taskId: row.task_id,
    status: asRunStatus(row.status),
    triggerSource: asTriggerSource(row.trigger_source),
    scheduledFor: timestampString(row.scheduled_for),
    startedAt: timestampString(row.started_at),
    completedAt: timestampString(row.completed_at),
    durationMs: row.duration_ms,
    result,
    output: typeof result?.['text'] === 'string' ? result['text'] : null,
    error: row.error,
    idempotencyKey: row.idempotency_key,
    leaseExpiresAt: timestampString(row.lease_expires_at),
    attemptCount: row.attempt_count,
    pendingApproval: pendingApprovalOf(row),
    conversationId: row.answer_conversation_id ?? null,
    ...(row.credits_used_microusd === undefined
      ? {}
      : {
          creditsUsed:
            row.credits_used_microusd === null
              ? null
              : creditsFromMicrousd(Number(row.credits_used_microusd)),
        }),
  };
}

function mapClaim(row: ClaimRow): ClaimedScheduleRun {
  return {
    runId: row.run_id,
    scheduledFor: timestampString(row.scheduled_for),
    triggerSource: row.trigger_source,
    startedAt: timestampString(row.run_started_at),
    attemptCount: Number(row.run_attempt_count ?? 1),
    ...(row.due_at ? { dueAt: new Date(row.due_at).toISOString() } : {}),
    scope: { userId: row.user_id, organizationId: row.organization_id ?? null },
    task: mapScheduleTask(row),
  };
}

function clampInteger(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function validation<T>(callback: () => T): T {
  try {
    return callback();
  } catch (error) {
    if (error instanceof ScheduleValidationError) throw error;
    throw new ScheduleValidationError(error instanceof Error ? error.message : String(error));
  }
}

function validDate(value: unknown, label: string): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') {
    throw new ScheduleValidationError(`${label} must be a string timestamp`);
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new ScheduleValidationError(`${label} is invalid`);
  return date;
}

const CREDITS_USED_SQL = `(
  select coalesce(sum(charge.actual_cost_microusd), 0)
    from public.managed_usage_requests charge
   where charge.user_id = task.user_id
     and charge.scheduled_task_id = task.id
     and charge.status = 'completed'
) as credits_used_microusd`;

async function readCreditsUsedMicrousd(
  db: DatabaseAdapter,
  userId: string,
  taskId: string,
): Promise<number> {
  const [row] = await db.query<{ used: number | string | null }>(
    `select coalesce(sum(actual_cost_microusd), 0) as used
       from public.managed_usage_requests
      where user_id = $1
        and scheduled_task_id = $2
        and status = 'completed'`,
    [userId, taskId],
  );
  const used = Number(row?.used ?? 0);
  return Number.isFinite(used) ? used : 0;
}

function creditCapMicrousdOf(task: ScheduleTask): number | null {
  return task.creditCap === null || task.creditCap === undefined
    ? null
    : microusdFromCredits(task.creditCap);
}

function isCreditCapReached(capMicrousd: number | null, usedMicrousd: number): boolean {
  return capMicrousd !== null && usedMicrousd >= capMicrousd;
}

function creditCapMessage(capMicrousd: number, usedMicrousd: number): string {
  return `This routine reached its ${formatCredits(creditsFromMicrousd(capMicrousd))} cap after using ${formatCredits(creditsFromMicrousd(usedMicrousd))}. Raise the cap to run it again.`;
}

function normalizeModel(
  model: string | null | undefined,
  planTier: string,
  existingModel?: string | null,
): string {
  const selection = model?.trim() || 'auto';
  if (isAutoModeModelId(selection)) return selection;
  const metadata = getModelMetadataById(selection);
  if (!metadata) throw new ScheduleValidationError('Model is not present in the canonical catalog');
  const existing = existingModel ? getModelMetadataById(existingModel)?.id : null;
  if (metadata.id === existing) return metadata.id;
  const eligible = normalizeEligibleScheduleModel(metadata.id, planTier);
  if (!eligible) {
    throw new ScheduleValidationError(
      'Model is not available for Managed Cloud schedules on the current plan',
    );
  }
  return eligible;
}

interface ValidatedScheduleDefinition {
  recurrenceRule: string | null;
  dayparts: Daypart[] | null;
  retryMaxAttempts: number;
  retryBackoffSeconds: number;
  missedExecutionPolicy: MissedExecutionPolicy;
  condition: ScheduleCondition | null;
  name: string;
  description: string | null;
  prompt: string;
  model: string;
  projectId: string | null;
  agentId: string | null;
  scheduleType: ScheduleTask['scheduleType'];
  cronExpression: string | null;
  executeAt: string | null;
  intervalMs: number | null;
  timezone: string;
  isEnabled: boolean;
  expiresAt: string | null;
  maxExecutions: number | null;
  creditCapMicrousd: number | null;
  nextExecutionAt: string | null;
  status: ScheduleTask['status'];
  metadata: Record<string, unknown>;
}

const SCHEDULE_INPUT_KEYS = new Set([
  'name',
  'description',
  'prompt',
  'model',
  'recurrence',
  'cronExpression',
  'scheduledAt',
  'intervalMs',
  'timeOfDay',
  'daysOfWeek',
  'dayOfMonth',
  'timezone',
  'isActive',
  'expiresAt',
  'maxExecutions',
  'creditCap',
  'notificationSettings',
  'projectId',
  'agentId',
  'recurrenceRule',
  'dayparts',
  'retryMaxAttempts',
  'retryBackoffSeconds',
  'missedExecutionPolicy',
  'condition',
  'sources',
  'connectors',
]);

const CONNECTOR_ID_PATTERN = /^[A-Za-z0-9_.-]{1,128}$/;

function normalizeScheduleSources(value: unknown): ManagedCloudScheduleSources {
  if (value === undefined || value === null) return { ...MANAGED_CLOUD_SCHEDULE_DEFAULT_SOURCES };
  const parsed = ManagedCloudScheduleSourcesSchema.safeParse(value);
  if (!parsed.success) {
    throw new ScheduleValidationError(
      'sources must say true or false for project, memory and web, and for recentChats when it is sent',
    );
  }
  return parsed.data;
}

function normalizeScheduleConnectors(value: unknown): string[] | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.length > MANAGED_CLOUD_SCHEDULE_MAX_CONNECTORS) {
    throw new ScheduleValidationError(
      `connectors must be a list of at most ${MANAGED_CLOUD_SCHEDULE_MAX_CONNECTORS} connector ids`,
    );
  }
  const ids: string[] = [];
  for (const entry of value) {
    const id = typeof entry === 'string' ? entry.trim() : '';
    if (!CONNECTOR_ID_PATTERN.test(id)) {
      throw new ScheduleValidationError('Each connector must be a connector id');
    }
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

function sourcesFromMetadata(
  metadata: Record<string, unknown> | null | undefined,
): ManagedCloudScheduleSources {
  const parsed = ManagedCloudScheduleSourcesSchema.safeParse(metadata?.['sources']);
  return parsed.success ? parsed.data : { ...MANAGED_CLOUD_SCHEDULE_DEFAULT_SOURCES };
}

function connectorsFromMetadata(
  metadata: Record<string, unknown> | null | undefined,
): string[] | null {
  const stored = metadata?.['connectors'];
  return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : null;
}

function validateScheduleInput(
  input: ScheduleInput,
  now: Date,
  options: {
    planTier: string;
    enforceCadence?: boolean;
    existingModel?: string | null;
    promptOrigin?: SchedulePromptOrigin | null;
  },
): ValidatedScheduleDefinition {
  const enforceCadence = options.enforceCadence ?? true;
  return validation(() => {
    const unknownKeys = Object.keys(input).filter((key) => !SCHEDULE_INPUT_KEYS.has(key));
    if (unknownKeys.length > 0) {
      throw new ScheduleValidationError(`Unknown schedule field: ${unknownKeys.join(', ')}`);
    }
    const name = input.name?.trim();
    const prompt = input.prompt?.trim();
    if (!name) throw new ScheduleValidationError('Name is required');
    if (name.length > 500) throw new ScheduleValidationError('Name must be 500 characters or less');
    if (!prompt) throw new ScheduleValidationError('Prompt is required');
    if (prompt.length > 10_000) {
      throw new ScheduleValidationError('Prompt must be 10,000 characters or less');
    }
    const description = input.description?.trim() || null;
    if (description && description.length > 2_000) {
      throw new ScheduleValidationError('Description must be 2,000 characters or less');
    }
    const projectId = input.projectId?.trim() || null;
    const agentId = input.agentId?.trim() || null;
    const notificationSettings = ManagedCloudScheduleNotificationSettingsSchema.parse(
      input.notificationSettings === undefined ? {} : input.notificationSettings,
    );
    if (input.isActive !== undefined && typeof input.isActive !== 'boolean') {
      throw new ScheduleValidationError('isActive must be a boolean');
    }
    if (!(PRODUCT_RECURRENCES as readonly string[]).includes(String(input.recurrence))) {
      throw new ScheduleValidationError('recurrence is invalid');
    }

    const timezone = validateTimeZone(input.timezone);
    const expiresAt = validDate(input.expiresAt, 'expiresAt');
    if (expiresAt && expiresAt <= now) {
      throw new ScheduleValidationError('expiresAt must be in the future');
    }
    let maxExecutions = input.maxExecutions ?? null;
    if (
      maxExecutions !== null &&
      (!Number.isInteger(maxExecutions) || maxExecutions < 1 || maxExecutions > 1_000_000)
    ) {
      throw new ScheduleValidationError('maxExecutions must be an integer from 1 to 1,000,000');
    }
    const creditCap = input.creditCap ?? null;
    if (
      creditCap !== null &&
      (!Number.isInteger(creditCap) ||
        creditCap < 1 ||
        creditCap > MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP)
    ) {
      throw new ScheduleValidationError(
        `creditCap must be a whole number of credits from 1 to ${MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP.toLocaleString('en-US')}`,
      );
    }

    const retryMaxAttempts = input.retryMaxAttempts ?? 0;
    if (
      !Number.isInteger(retryMaxAttempts) ||
      retryMaxAttempts < 0 ||
      retryMaxAttempts > MAX_RETRY_ATTEMPTS
    ) {
      throw new ScheduleValidationError(
        `retryMaxAttempts must be an integer from 0 to ${MAX_RETRY_ATTEMPTS}`,
      );
    }
    const retryBackoffSeconds = input.retryBackoffSeconds ?? DEFAULT_RETRY_BACKOFF_SECONDS;
    if (
      !Number.isInteger(retryBackoffSeconds) ||
      retryBackoffSeconds < MIN_RETRY_BACKOFF_SECONDS ||
      retryBackoffSeconds > MAX_RETRY_BACKOFF_SECONDS
    ) {
      throw new ScheduleValidationError(
        'retryBackoffSeconds must be between one minute and one day',
      );
    }
    const missedExecutionPolicy = input.missedExecutionPolicy ?? 'run_once';
    if (missedExecutionPolicy !== 'run_once' && missedExecutionPolicy !== 'skip') {
      throw new ScheduleValidationError('missedExecutionPolicy must be run_once or skip');
    }
    const dayparts = normalizeDayparts(input.dayparts);
    const condition = normalizeScheduleCondition(input.condition);
    const sources = normalizeScheduleSources(input.sources);
    const connectors = normalizeScheduleConnectors(input.connectors);

    let scheduleType: ScheduleTask['scheduleType'];
    let cronExpression: string | null = null;
    let executeAt: string | null = null;
    let intervalMs: number | null = null;
    let recurrenceRule: string | null = null;
    let timing: ScheduleTiming;
    if (input.recurrence === 'event') {
      scheduleType = 'event';
      if (dayparts) throw new ScheduleValidationError('Dayparts apply only to clock schedules');
      if (condition) {
        throw new ScheduleValidationError(
          'Event-triggered tasks filter with trigger conditions, not a condition watch',
        );
      }
      timing = { scheduleType, timezone };
    } else if (input.recurrence === 'rrule') {
      scheduleType = 'rrule';
      recurrenceRule = normalizeRecurrenceRule(input.recurrenceRule ?? '', timezone, now);
      const count = parseRecurrenceRule(recurrenceRule, timezone).count;
      if (count !== null) {
        if (maxExecutions !== null && maxExecutions !== count) {
          throw new ScheduleValidationError('COUNT in the rule and maxExecutions disagree');
        }
        maxExecutions = count;
      }
      timing = { scheduleType, recurrenceRule, timezone, dayparts };
    } else if (input.recurrence === 'once') {
      scheduleType = 'once';
      const date = validDate(input.scheduledAt, 'scheduledAt');
      if (!date) throw new ScheduleValidationError('scheduledAt is required for a one-time task');
      executeAt = date.toISOString();
      timing = { scheduleType, executeAt, timezone };
    } else if (input.recurrence === 'interval') {
      scheduleType = 'interval';
      intervalMs = input.intervalMs ?? null;
      timing = { scheduleType, intervalMs, timezone, dayparts };
    } else {
      scheduleType = 'cron';
      cronExpression = buildCronExpression({
        recurrence: input.recurrence,
        timeOfDay: input.timeOfDay,
        daysOfWeek: input.daysOfWeek,
        dayOfMonth: input.dayOfMonth,
        cronExpression: input.cronExpression,
      });
      timing = { scheduleType, cronExpression, timezone, dayparts };
    }
    if (scheduleType === 'once' && dayparts) {
      throw new ScheduleValidationError('Dayparts apply only to recurring schedules');
    }
    if (scheduleType !== 'rrule' && input.recurrenceRule) {
      throw new ScheduleValidationError('recurrenceRule is only used with the rrule recurrence');
    }

    if (enforceCadence) assertDeliverableCadence(timing, now, scheduleSweepIntervalMs());

    const isEnabled = input.isActive !== false;
    const firstExecutionAt = scheduleType === 'event' ? null : getNextExecutionAt(timing, now, now);
    if (expiresAt && firstExecutionAt && firstExecutionAt >= expiresAt) {
      throw new ScheduleValidationError('Schedule expiration must be after its first occurrence');
    }
    const nextExecutionAt = isEnabled && firstExecutionAt ? firstExecutionAt.toISOString() : null;
    return {
      recurrenceRule,
      dayparts,
      retryMaxAttempts,
      retryBackoffSeconds,
      missedExecutionPolicy,
      condition,
      name,
      description,
      prompt,
      model: normalizeModel(input.model, options.planTier, options.existingModel),
      projectId,
      agentId,
      scheduleType,
      cronExpression,
      executeAt,
      intervalMs,
      timezone,
      isEnabled,
      expiresAt: expiresAt?.toISOString() ?? null,
      maxExecutions,
      creditCapMicrousd: creditCap === null ? null : microusdFromCredits(creditCap),
      nextExecutionAt,
      status: isEnabled ? 'active' : 'paused',
      metadata: {
        notificationSettings,
        productRecurrence: input.recurrence,
        ...(input.timeOfDay ? { timeOfDay: input.timeOfDay } : {}),
        ...(input.daysOfWeek ? { daysOfWeek: [...input.daysOfWeek] } : {}),
        ...(input.dayOfMonth ? { dayOfMonth: input.dayOfMonth } : {}),
        sources,
        ...(connectors ? { connectors } : {}),
        ...(options.promptOrigin
          ? {
              [SCHEDULE_PROMPT_ORIGIN_KEY]: {
                author: options.promptOrigin.author,
                outsideContent: options.promptOrigin.outsideContent,
              },
            }
          : {}),
      },
    };
  });
}

/**
 * The most schedules one account may keep that are not finished, whatever its
 * plan. Paused schedules hold no place in the plan, so without this an account
 * could store paused rows without end (AGENTS.md section 8). Upgrading does not
 * raise it, so the refusal is a conflict, not a plan limit.
 */
export const MAX_STORED_SCHEDULES_PER_USER = 200;

/**
 * Serialises every change to how many schedules an account holds: adding one,
 * and turning a paused one back on. Take it before `lockSchedule`, so every path
 * locks in the same order (this, then the row). Read committed lets the count
 * taken after it see what the previous holder committed.
 */
export async function lockScheduleAllowance(db: DatabaseAdapter, userId: string): Promise<void> {
  await db.execute('select pg_advisory_xact_lock(hashtext($1))', [`scheduled_tasks:${userId}`]);
}

/**
 * `active` counts the schedules that hold a place in the plan, by
 * `scheduleHoldsPlanPlaceSql`, the predicate the run-time check shares
 * (WEB-INACTIVE-SCHEDULES-COUNT-TOWARD-CAP-01). `stored` counts every schedule
 * that is not finished, for MAX_STORED_SCHEDULES_PER_USER.
 */
async function scheduleCounts(
  db: DatabaseAdapter,
  userId: string,
  exceptTaskId: string | null,
): Promise<{ active: number; stored: number }> {
  const [row] = await db.query<{ count: string; stored: string }>(
    `select count(*) filter (where ${scheduleHoldsPlanPlaceSql()})::text as count,
            count(*) filter (where status not in ('completed', 'expired'))::text as stored
       from scheduled_tasks
      where user_id = $1
        and ($2::uuid is null or id <> $2::uuid)`,
    [userId, exceptTaskId],
  );
  const parse = (value: string | undefined) => {
    const parsed = Number.parseInt(value ?? '0', 10);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  return { active: parse(row?.count), stored: parse(row?.stored) };
}

export async function countSchedules(
  db: DatabaseAdapter,
  userId: string,
  exceptTaskId: string | null = null,
): Promise<number> {
  return (await scheduleCounts(db, userId, exceptTaskId)).active;
}

/** Callers hold `lockScheduleAllowance` for the rest of their transaction. */
export async function assertScheduleQuota(
  db: DatabaseAdapter,
  userId: string,
  planTier: string | null | undefined,
): Promise<void> {
  await assertSchedulesWithinPlan(db, userId, planTier, { intent: 'add' });
}

/**
 * The plan's schedule allowance, asked before a schedule is added and before a
 * paused one is turned back on. Both take a place the others do not already
 * hold, so the schedule being resumed is left out of the count, and an account
 * that moved to a smaller plan resumes nothing until it is back inside it
 * (WEB-SCHEDULE-RESUME-PLAN-QUOTA-01). Adding one also asks the stored ceiling.
 * The caller holds `lockScheduleAllowance`, or two requests could both read
 * room for one more.
 */
async function assertSchedulesWithinPlan(
  db: DatabaseAdapter,
  userId: string,
  planTier: string | null | undefined,
  request: { intent: 'add' } | { intent: 'resume'; taskId: string },
): Promise<void> {
  const { intent } = request;
  const limit = getPlanMaxScheduledTasks(planTier);
  if (limit === null && intent === 'resume') return;

  const label = getBillingPlanPricing(planTier).label;

  if (limit !== null && limit <= 0) {
    throw new ScheduleLimitError(
      `${label} plans do not include scheduled tasks. Upgrade to schedule unattended runs.`,
      planTier ?? 'unknown',
      0,
    );
  }

  const counts = await scheduleCounts(
    db,
    userId,
    request.intent === 'resume' ? request.taskId : null,
  );
  if (intent === 'add' && counts.stored >= MAX_STORED_SCHEDULES_PER_USER) {
    throw new ScheduleConflictError(
      `You have ${counts.stored} saved schedules, the most one account can keep. Delete one you no longer need to add another.`,
    );
  }
  if (limit !== null && counts.active >= limit) {
    const existing = counts.active;
    const allowance = `${label} plans can have up to ${limit} active scheduled ${limit === 1 ? 'task' : 'tasks'}.`;
    const action = intent === 'add' ? 'add another' : 'turn this one back on';
    const excess = existing - limit + 1;
    throw new ScheduleLimitError(
      `${allowance} You have ${existing}. Pause or delete ${excess === 1 ? 'one' : excess}, or upgrade to ${action}.`,
      planTier ?? 'unknown',
      limit,
    );
  }
}

export async function assertProjectOwnership(
  db: DatabaseAdapter,
  userId: string,
  projectId: string,
): Promise<void> {
  const [row] = await db.query<{ id: string }>(
    `select id from user_projects where id = $1 and user_id = $2 and deleted_at is null limit 1`,
    [projectId, userId],
  );
  if (!row) {
    throw new ScheduleValidationError('Project not found or not owned by this account');
  }
}

export async function assertScheduleAgent(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
): Promise<void> {
  const loaded = await loadAgentTurnConfig(db, userId, agentId, { countTurns: false });
  if (!loaded.ok) throw new ScheduleValidationError(loaded.message);
}

export async function listSchedules(
  db: DatabaseAdapter,
  userId: string,
  page: { limit: number; offset: number; projectId?: string | null; agentId?: string | null },
): Promise<ScheduleTask[]> {
  const params: unknown[] = [userId];
  const filters: string[] = [];
  if (page.projectId) filters.push(` and project_id = $${params.push(page.projectId)}`);
  if (page.agentId) filters.push(` and agent_id = $${params.push(page.agentId)}`);
  const limit = `$${params.push(clampInteger(page.limit, 1, MAX_PAGE_SIZE))}`;
  const offset = `$${params.push(clampInteger(page.offset, 0, 10_000))}`;
  const rows = await db.query<TaskRow>(
    `select task.*, ${CREDITS_USED_SQL} from scheduled_tasks task
     where user_id = $1${filters.join('')}
     order by task.created_at desc, task.id desc
     limit ${limit} offset ${offset}`,
    params,
  );
  return rows.map(mapScheduleTask);
}

export async function getSchedule(
  db: DatabaseAdapter,
  userId: string,
  taskId: string,
): Promise<ScheduleTask> {
  const [row] = await db.query<TaskRow>(
    `select task.*, ${CREDITS_USED_SQL} from scheduled_tasks task
      where task.id = $1 and task.user_id = $2 limit 1`,
    [taskId, userId],
  );
  if (!row) throw new ScheduleNotFoundError();
  return mapScheduleTask(row);
}

async function lockSchedule(
  db: DatabaseAdapter,
  userId: string,
  taskId: string,
): Promise<{ task: ScheduleTask; creditsUsedMicrousd: number }> {
  const [row] = await db.query<TaskRow>(
    `select task.*, ${CREDITS_USED_SQL} from scheduled_tasks task
     where id = $1 and user_id = $2
     for update of task`,
    [taskId, userId],
  );
  if (!row) throw new ScheduleNotFoundError();
  const used = Number(row.credits_used_microusd ?? 0);
  return { task: mapScheduleTask(row), creditsUsedMicrousd: Number.isFinite(used) ? used : 0 };
}

async function getScheduleForUpdate(
  db: DatabaseAdapter,
  userId: string,
  taskId: string,
): Promise<ScheduleTask> {
  return (await lockSchedule(db, userId, taskId)).task;
}

export async function createSchedule(
  db: DatabaseAdapter,
  userId: string,
  input: ScheduleInput,
  options: {
    planTier: string;
    now?: Date;
    signal?: AbortSignal;
    promptOrigin?: SchedulePromptOrigin;
  },
): Promise<ScheduleTask> {
  options.signal?.throwIfAborted();
  const definition = validateScheduleInput(input, options.now ?? new Date(), {
    planTier: options.planTier,
    ...(options.promptOrigin ? { promptOrigin: options.promptOrigin } : {}),
  });
  if (definition.projectId) await assertProjectOwnership(db, userId, definition.projectId);
  options.signal?.throwIfAborted();
  if (definition.agentId) await assertScheduleAgent(db, userId, definition.agentId);
  options.signal?.throwIfAborted();
  const [row] = await db.query<TaskRow>(
    `insert into scheduled_tasks (
       user_id, name, description, schedule_type, cron_expression, execute_at,
       interval_ms, timezone, is_enabled, expires_at, max_executions,
       action_type, action_config, prompt, model, status, next_execution_at, metadata,
       project_id, recurrence_rule, dayparts, retry_max_attempts, retry_backoff_seconds,
       missed_execution_policy, condition, credit_cap_microusd, agent_id
     ) values (
       $1, $2, $3, $4, $5, $6,
       $7, $8, $9, $10, $11,
       'agent', null, $12, $13, $14, $15, $16::jsonb,
       $17, $18, $19::jsonb, $20, $21,
       $22, $23::jsonb, $24, $25
     ) returning *`,
    [
      userId,
      definition.name,
      definition.description,
      definition.scheduleType,
      definition.cronExpression,
      definition.executeAt,
      definition.intervalMs,
      definition.timezone,
      definition.isEnabled,
      definition.expiresAt,
      definition.maxExecutions,
      definition.prompt,
      definition.model,
      definition.status,
      definition.nextExecutionAt,
      JSON.stringify(definition.metadata),
      definition.projectId,
      definition.recurrenceRule,
      definition.dayparts ? JSON.stringify(definition.dayparts) : null,
      definition.retryMaxAttempts,
      definition.retryBackoffSeconds,
      definition.missedExecutionPolicy,
      definition.condition ? JSON.stringify(definition.condition) : null,
      definition.creditCapMicrousd,
      definition.agentId,
    ],
  );
  if (!row) throw new Error('Schedule insert returned no row');
  return mapScheduleTask(row);
}

function recurrenceFromTask(task: ScheduleTask): ProductRecurrence {
  const stored = task.metadata?.['productRecurrence'];
  if ((PRODUCT_RECURRENCES as readonly string[]).includes(String(stored))) {
    return stored as ProductRecurrence;
  }
  return task.scheduleType === 'cron' ? 'custom' : task.scheduleType;
}

function inputFromTask(task: ScheduleTask): ScheduleInput {
  return {
    name: task.name,
    description: task.description,
    prompt: task.prompt ?? '',
    model: task.model,
    recurrence: recurrenceFromTask(task),
    cronExpression: task.cronExpression,
    scheduledAt: task.executeAt,
    intervalMs: task.intervalMs,
    timeOfDay:
      typeof task.metadata?.['timeOfDay'] === 'string'
        ? (task.metadata['timeOfDay'] as string)
        : undefined,
    daysOfWeek: Array.isArray(task.metadata?.['daysOfWeek'])
      ? (task.metadata['daysOfWeek'] as number[])
      : undefined,
    dayOfMonth:
      typeof task.metadata?.['dayOfMonth'] === 'number'
        ? (task.metadata['dayOfMonth'] as number)
        : undefined,
    timezone: task.timezone,
    isActive: task.isEnabled,
    expiresAt: task.expiresAt,
    maxExecutions: task.maxExecutions,
    creditCap: task.creditCap ?? null,
    projectId: task.projectId ?? null,
    agentId: task.agentId ?? null,
    recurrenceRule: task.recurrenceRule ?? null,
    dayparts: task.dayparts ?? null,
    retryMaxAttempts: task.retryMaxAttempts ?? 0,
    retryBackoffSeconds: task.retryBackoffSeconds ?? DEFAULT_RETRY_BACKOFF_SECONDS,
    missedExecutionPolicy: task.missedExecutionPolicy ?? 'run_once',
    condition: task.condition ?? null,
    notificationSettings: task.notificationSettings ?? task.metadata?.['notificationSettings'],
    sources: task.sources ?? sourcesFromMetadata(task.metadata),
    connectors: task.connectors ?? connectorsFromMetadata(task.metadata),
  };
}

export async function updateSchedule(
  db: DatabaseAdapter,
  userId: string,
  taskId: string,
  patch: ScheduleUpdateInput,
  options: { planTier: string; now?: Date },
): Promise<ScheduleTask> {
  return db.transaction(async (tx) => {
    // Any isActive in the patch but false can turn a paused schedule back on
    // (an undefined one merges as on), so it waits for the account lock.
    if (Object.hasOwn(patch, 'isActive') && patch.isActive !== false) {
      await lockScheduleAllowance(tx, userId);
    }
    const { task: current, creditsUsedMicrousd } = await lockSchedule(tx, userId, taskId);
    if (current.status === 'completed' || current.status === 'expired') {
      throw new ScheduleConflictError('A terminal schedule cannot be edited');
    }
    const validationNow = options.now ?? new Date();
    const merged = { ...inputFromTask(current), ...patch } as ScheduleInput;
    const promptKept = merged.prompt?.trim() === (current.prompt ?? '').trim();
    const definition = validateScheduleInput(merged, validationNow, {
      enforceCadence: false,
      planTier: options.planTier,
      existingModel: current.model,
      promptOrigin: promptKept ? schedulePromptOrigin(current.metadata) : null,
    });
    const timingChanged =
      definition.scheduleType !== current.scheduleType ||
      definition.cronExpression !== current.cronExpression ||
      definition.executeAt !== current.executeAt ||
      definition.intervalMs !== current.intervalMs ||
      definition.recurrenceRule !== (current.recurrenceRule ?? null) ||
      JSON.stringify(definition.dayparts) !== JSON.stringify(current.dayparts ?? null) ||
      definition.timezone !== current.timezone;
    if (timingChanged) {
      validation(() =>
        assertDeliverableCadence(
          {
            scheduleType: definition.scheduleType,
            cronExpression: definition.cronExpression,
            executeAt: definition.executeAt,
            intervalMs: definition.intervalMs,
            recurrenceRule: definition.recurrenceRule,
            dayparts: definition.dayparts,
            timezone: definition.timezone,
          },
          validationNow,
          scheduleSweepIntervalMs(),
        ),
      );
    }
    const retryPolicyChanged =
      definition.retryMaxAttempts !== (current.retryMaxAttempts ?? 0) ||
      definition.retryBackoffSeconds !==
        (current.retryBackoffSeconds ?? DEFAULT_RETRY_BACKOFF_SECONDS);
    const conditionChanged =
      JSON.stringify(definition.condition) !== JSON.stringify(current.condition ?? null);
    const activationChanged =
      Object.hasOwn(patch, 'isActive') && patch.isActive !== current.isEnabled;
    if (!timingChanged && !activationChanged) {
      definition.nextExecutionAt = current.nextExecutionAt;
      if (
        definition.expiresAt &&
        definition.nextExecutionAt &&
        new Date(definition.nextExecutionAt) >= new Date(definition.expiresAt)
      ) {
        throw new ScheduleValidationError('Schedule expiration must be after its next occurrence');
      }
    }
    if (definition.projectId && definition.projectId !== (current.projectId ?? null)) {
      await assertProjectOwnership(tx, userId, definition.projectId);
    }
    if (definition.agentId && definition.agentId !== (current.agentId ?? null)) {
      await assertScheduleAgent(tx, userId, definition.agentId);
    }
    const capReached = isCreditCapReached(definition.creditCapMicrousd, creditsUsedMicrousd);
    if (definition.isEnabled && capReached && definition.creditCapMicrousd !== null) {
      throw new ScheduleConflictError(
        creditCapMessage(definition.creditCapMicrousd, creditsUsedMicrousd),
      );
    }
    if (definition.isEnabled && !current.isEnabled) {
      if (definition.maxExecutions !== null && current.executionCount >= definition.maxExecutions) {
        throw new ScheduleConflictError('Schedule has reached its execution limit');
      }
      await assertSchedulesWithinPlan(tx, userId, options.planTier, { intent: 'resume', taskId });
    }
    const pausedReason =
      !definition.isEnabled && current.pausedReason === 'approval_required'
        ? 'approval_required'
        : !definition.isEnabled && capReached && current.pausedReason === 'credit_cap_reached'
          ? 'credit_cap_reached'
          : null;

    const [row] = await tx.query<TaskRow>(
      `update scheduled_tasks
       set name = $3, description = $4, schedule_type = $5, cron_expression = $6,
           execute_at = $7, interval_ms = $8, timezone = $9, is_enabled = $10,
           expires_at = $11, max_executions = $12, prompt = $13, model = $14,
           status = $15, next_execution_at = $16, metadata = $17::jsonb,
           project_id = $18, recurrence_rule = $19, dayparts = $20::jsonb,
           retry_max_attempts = $21, retry_backoff_seconds = $22,
           missed_execution_policy = $23, condition = $24::jsonb,
           retry_attempt = case when $25::boolean then 0 else least(retry_attempt, $21) end,
           retry_scheduled_for = case when $25::boolean then null else retry_scheduled_for end,
           condition_state = case when $26::boolean then null else condition_state end,
           credit_cap_microusd = $27, paused_reason = $28, agent_id = $29,
           last_error = null, updated_at = now()
       where id = $1 and user_id = $2
       returning *`,
      [
        taskId,
        userId,
        definition.name,
        definition.description,
        definition.scheduleType,
        definition.cronExpression,
        definition.executeAt,
        definition.intervalMs,
        definition.timezone,
        definition.isEnabled,
        definition.expiresAt,
        definition.maxExecutions,
        definition.prompt,
        definition.model,
        definition.status,
        definition.nextExecutionAt,
        JSON.stringify(definition.metadata),
        definition.projectId,
        definition.recurrenceRule,
        definition.dayparts ? JSON.stringify(definition.dayparts) : null,
        definition.retryMaxAttempts,
        definition.retryBackoffSeconds,
        definition.missedExecutionPolicy,
        definition.condition ? JSON.stringify(definition.condition) : null,
        timingChanged || retryPolicyChanged || activationChanged,
        conditionChanged,
        definition.creditCapMicrousd,
        pausedReason,
        definition.agentId,
      ],
    );
    if (!row) throw new ScheduleNotFoundError();
    return mapScheduleTask({ ...row, credits_used_microusd: creditsUsedMicrousd });
  });
}

export async function setScheduleEnabled(
  db: DatabaseAdapter,
  userId: string,
  taskId: string,
  enabled: boolean,
  options: { planTier: string | null | undefined; now?: Date },
): Promise<ScheduleTask> {
  return db.transaction(async (tx) => {
    if (enabled) await lockScheduleAllowance(tx, userId);
    const { task: current, creditsUsedMicrousd } = await lockSchedule(tx, userId, taskId);
    if (current.status === 'completed' || current.status === 'expired') {
      throw new ScheduleConflictError('A terminal schedule cannot be enabled');
    }
    const now = options.now ?? new Date();
    let nextExecutionAt: string | null = null;
    if (enabled) {
      if (current.maxExecutions !== null && current.executionCount >= current.maxExecutions) {
        throw new ScheduleConflictError('Schedule has reached its execution limit');
      }
      if (!current.isEnabled) {
        await assertSchedulesWithinPlan(tx, userId, options.planTier, { intent: 'resume', taskId });
      }
      const capMicrousd = creditCapMicrousdOf(current);
      if (capMicrousd !== null && isCreditCapReached(capMicrousd, creditsUsedMicrousd)) {
        throw new ScheduleConflictError(creditCapMessage(capMicrousd, creditsUsedMicrousd));
      }
      const expiresAt = current.expiresAt ? new Date(current.expiresAt) : null;
      if (expiresAt && expiresAt <= now) {
        throw new ScheduleConflictError('Schedule has expired');
      }
      if (current.scheduleType !== 'event') {
        let computed: string;
        try {
          computed = getNextExecutionAt(scheduleTiming(current), now, now).toISOString();
        } catch (error) {
          if (error instanceof NoFurtherOccurrenceError) {
            throw new ScheduleConflictError('Schedule has no further occurrence');
          }
          throw new ScheduleValidationError(error instanceof Error ? error.message : String(error));
        }
        nextExecutionAt = computed;
        if (expiresAt && new Date(computed) >= expiresAt) {
          throw new ScheduleConflictError('Schedule expiration is before its next occurrence');
        }
      }
    }
    const [row] = await tx.query<TaskRow>(
      `update scheduled_tasks
       set is_enabled = $3, status = $4, next_execution_at = $5,
           retry_attempt = 0, retry_scheduled_for = null,
           paused_reason = null,
           last_error = null, updated_at = now()
       where id = $1 and user_id = $2
       returning *`,
      [taskId, userId, enabled, enabled ? 'active' : 'paused', nextExecutionAt],
    );
    if (!row) throw new ScheduleNotFoundError();
    return mapScheduleTask({ ...row, credits_used_microusd: creditsUsedMicrousd });
  });
}

export async function deleteSchedule(
  db: DatabaseAdapter,
  userId: string,
  taskId: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    await getScheduleForUpdate(tx, userId, taskId);
    const [running] = await tx.query<{ id: string }>(
      `select id from scheduled_task_runs
       where task_id = $1 and status = 'running'
       limit 1`,
      [taskId],
    );
    if (running) {
      throw new ScheduleConflictError('Schedule cannot be deleted while a run is in progress');
    }
    await tx.execute(
      `update scheduled_task_shares
          set revoked_at = now()
        where task_id = $1 and user_id = $2 and revoked_at is null`,
      [taskId, userId],
    );
    const affected = await tx.execute(
      `delete from scheduled_tasks where id = $1 and user_id = $2`,
      [taskId, userId],
    );
    if (affected !== 1) throw new ScheduleNotFoundError();
  });
}

// The predicate leaves these tasks due for ever, so the sweep says why rather
// than letting a workspace admin watch a schedule silently stop.
async function reportWorkLeftByDepartedMembers(db: DatabaseAdapter, limit: number): Promise<void> {
  const skipped = await db.query<{ id: string }>(
    `select id from scheduled_tasks
      where is_enabled = true
        and status = 'active'
        and next_execution_at <= now()
        and (expires_at is null or expires_at > now())
        and ${ownerMayRunUnattendedSql('scheduled_tasks.user_id', 3)}
        and not ${ownerIsActiveWorkspaceMemberSql('scheduled_tasks.user_id', 'scheduled_tasks.organization_id', 2)}
      order by next_execution_at asc, id asc
      limit $1`,
    [limit, MEMBERSHIP_STATUSES_THAT_MAY_ACT, UNATTENDED_RUN_DENIED_STATUSES],
  );
  if (skipped.length === 0) return;
  logger.warn(
    {
      skipped: 'owner_not_a_member',
      count: skipped.length,
      taskIds: skipped.map((row) => row.id),
    },
    'Scheduled tasks were not claimed: their owner is no longer an active member of the workspace',
  );
}

export async function claimDueScheduleRuns(
  db: DatabaseAdapter,
  options: { limit: number; leaseSeconds?: number },
): Promise<ClaimedScheduleRun[]> {
  const limit = clampInteger(options.limit, 1, MAX_BATCH_SIZE);
  const leaseSeconds = clampInteger(options.leaseSeconds ?? DEFAULT_LEASE_SECONDS, 5, 300);
  const rows = await db.query<ClaimRow>(
    `with expired_candidates as (
       select id from scheduled_tasks
       where status = 'active' and is_enabled = true
         and expires_at is not null and expires_at <= now()
       order by expires_at asc, id asc
       for update skip locked
       limit $1
     ), expired as (
       update scheduled_tasks as task
       set status = 'expired', is_enabled = false,
           next_execution_at = null, updated_at = now()
       from expired_candidates
       where task.id = expired_candidates.id
       returning task.id
     ), ranked as (
       select id, next_execution_at as due_at,
              row_number() over (
                partition by user_id order by next_execution_at asc, id asc
              ) as owner_turn
       from scheduled_tasks
       where is_enabled = true
         and status = 'active'
         and next_execution_at <= now()
         and (expires_at is null or expires_at > now())
         and (max_executions is null or execution_count < max_executions or retry_attempt > 0)
         and ${ownerMayRunUnattendedSql('scheduled_tasks.user_id', 3)}
         and ${ownerIsActiveWorkspaceMemberSql('scheduled_tasks.user_id', 'scheduled_tasks.organization_id', 4)}
     ), due as (
       select schedule.id, schedule.next_execution_at as due_at,
              coalesce(schedule.retry_scheduled_for, schedule.next_execution_at) as scheduled_for,
              schedule.retry_attempt as due_retry_attempt
       from ranked
       join scheduled_tasks as schedule on schedule.id = ranked.id
       where schedule.is_enabled = true
         and schedule.status = 'active'
         and schedule.next_execution_at <= now()
       order by ranked.owner_turn asc, ranked.due_at asc, ranked.id asc
       for update of schedule skip locked
       limit $1
     ), claimed as (
       update scheduled_tasks as task
       set next_execution_at = null,
           last_executed_at = now(),
           execution_count = task.execution_count
             + case when due.due_retry_attempt = 0 then 1 else 0 end,
           updated_at = now()
       from due
       where task.id = due.id
       returning task.*, due.scheduled_for, due.due_at, due.due_retry_attempt
     ), inserted as (
       insert into scheduled_task_runs (
         task_id, status, trigger_source, scheduled_for, idempotency_key,
         lease_expires_at, attempt_count
       )
       select id, 'running', 'schedule', scheduled_for,
              'schedule:' || scheduled_for::text
                || case when due_retry_attempt > 0 then ':retry:' || due_retry_attempt::text else '' end,
              now() + make_interval(secs => $2), due_retry_attempt + 1
       from claimed
       on conflict (task_id, idempotency_key) do nothing
       returning id, task_id, trigger_source, started_at, attempt_count
     )
     select claimed.*, inserted.id as run_id,
            inserted.started_at as run_started_at,
            inserted.trigger_source,
            inserted.attempt_count as run_attempt_count
     from claimed
     join inserted on inserted.task_id = claimed.id
     order by claimed.scheduled_for asc, claimed.id asc`,
    [limit, leaseSeconds, UNATTENDED_RUN_DENIED_STATUSES, MEMBERSHIP_STATUSES_THAT_MAY_ACT],
  );
  await reportWorkLeftByDepartedMembers(db, limit);
  return rows.map(mapClaim);
}

export type RecentScheduleRun = ScheduleRun & { taskName: string };

function openRunConversationSql(runAlias: string, userParam: string): string {
  return `(select conversation.id
             from public.web_conversations conversation
            where conversation.id = ${runAlias}.answer_conversation_id
              and conversation.user_id = ${userParam}
              and conversation.deleted_at is null) as open_conversation_id`;
}

function withOpenConversation<T extends RunRow & { open_conversation_id: string | null }>(
  row: T,
): T {
  return { ...row, answer_conversation_id: row.open_conversation_id ?? null };
}

const RECENT_RUN_SORT_COLUMN = 'page_sort_key';
const RECENT_RUN_SORT_KEY_FORMAT = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;

export async function listRecentScheduleRuns(
  db: DatabaseAdapter,
  userId: string,
  page: { limit: number; cursor: KeysetCursor | null },
): Promise<{ runs: RecentScheduleRun[]; nextCursor: string | null }> {
  const limit = clampInteger(page.limit, 1, MAX_PAGE_SIZE);
  const keyset = keysetSql({
    sortColumn: RECENT_RUN_SORT_COLUMN,
    cursor: page.cursor,
    firstParamIndex: 3,
  });
  const rows = await db.query<
    RunRow & { task_name: string; page_sort_key: string; open_conversation_id: string | null }
  >(
    `select * from (
       select run.*, task.name as task_name,
              to_char(run.started_at at time zone 'utc', ${RECENT_RUN_SORT_KEY_FORMAT})
                as ${RECENT_RUN_SORT_COLUMN},
              (select sum(charge.actual_cost_microusd) filter (where charge.is_overage)
                 from public.managed_usage_requests charge
                where charge.user_id = $1
                  and charge.scheduled_task_id = run.task_id
                  and charge.scheduled_task_run_id = run.id
                  and charge.status = 'completed') as credits_used_microusd,
              ${openRunConversationSql('run', '$1')}
         from scheduled_task_runs as run
         join scheduled_tasks as task on task.id = run.task_id
        where task.user_id = $1
     ) runs
     ${keyset.where ? `where ${keyset.where}` : ''}
     ${keyset.orderBy}
     limit $2`,
    [userId, limit + 1, ...keyset.params],
  );
  const built = buildPage(rows, limit, (row) => ({ sortValue: row.page_sort_key, id: row.id }));
  return {
    runs: built.items.map((row) => ({
      ...mapScheduleRun(withOpenConversation(row)),
      taskName: row.task_name,
    })),
    nextCursor: built.nextCursor,
  };
}

export async function listScheduleRuns(
  db: DatabaseAdapter,
  userId: string,
  taskId: string,
  page: { limit: number; offset: number },
): Promise<ScheduleRun[]> {
  const limit = clampInteger(page.limit, 1, MAX_PAGE_SIZE);
  const offset = clampInteger(page.offset, 0, 10_000);
  const rows = await db.query<
    RunRow & { owner_task_id: string; open_conversation_id: string | null }
  >(
    `with owner as (
       select id from scheduled_tasks where id = $1 and user_id = $2
     ), paged_runs as (
       select run.*
       from scheduled_task_runs as run
       join owner on owner.id = run.task_id
       order by run.started_at desc, run.id desc
       limit $3 offset $4
     )
     select owner.id as owner_task_id, paged_runs.*,
            (select sum(charge.actual_cost_microusd) filter (where charge.is_overage)
               from public.managed_usage_requests charge
              where charge.user_id = $2
                and charge.scheduled_task_id = $1
                and charge.scheduled_task_run_id = paged_runs.id
                and charge.status = 'completed') as credits_used_microusd,
            ${openRunConversationSql('paged_runs', '$2')}
     from owner
     left join paged_runs on true`,
    [taskId, userId, limit, offset],
  );
  if (rows.length === 0) throw new ScheduleNotFoundError();
  return rows
    .filter((row) => Boolean(row.id))
    .map((row) => mapScheduleRun(withOpenConversation(row)));
}

function validateIdempotencyKey(key: string): void {
  if (key.length < 8 || key.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(key)) {
    throw new ScheduleValidationError('Idempotency-Key must be 8-128 URL-safe characters');
  }
}

export async function createManualScheduleRun(
  db: DatabaseAdapter,
  input: { userId: string; taskId: string; idempotencyKey: string; leaseSeconds?: number },
): Promise<{ claim: ClaimedScheduleRun; replay: boolean; run: ScheduleRun }> {
  validateIdempotencyKey(input.idempotencyKey);
  return createOnDemandScheduleRun(db, { ...input, triggerSource: 'manual' });
}

export function createEventTriggeredScheduleRun(
  db: DatabaseAdapter,
  input: {
    userId: string;
    taskId: string;
    eventId: string;
    leaseSeconds?: number;
  },
): Promise<{ claim: ClaimedScheduleRun; replay: boolean; run: ScheduleRun }> {
  return createOnDemandScheduleRun(db, {
    userId: input.userId,
    taskId: input.taskId,
    idempotencyKey: input.eventId,
    leaseSeconds: input.leaseSeconds,
    triggerSource: 'webhook',
  });
}

const ON_DEMAND_KEY_PREFIX: Record<'manual' | 'webhook', string> = {
  manual: 'manual:',
  webhook: 'event:',
};

/**
 * A run waiting for approval pauses its schedule so the clock starts no more of
 * it. An event is not a repeat of the one before, so it still gets its own run
 * while that approval can be given. Any other pause stops events too.
 */
async function pausedOnlyForRunApproval(tx: DatabaseAdapter, task: ScheduleTask): Promise<boolean> {
  if (task.status !== 'paused' || task.pausedReason !== 'approval_required') return false;
  const [waiting] = await tx.query<{ id: string }>(
    `select id from scheduled_task_runs
      where task_id = $1 and status = 'awaiting_approval' and approval_expires_at > now()
      limit 1`,
    [task.id],
  );
  return Boolean(waiting);
}

async function createOnDemandScheduleRun(
  db: DatabaseAdapter,
  input: {
    userId: string;
    taskId: string;
    idempotencyKey: string;
    leaseSeconds?: number;
    triggerSource: 'manual' | 'webhook';
  },
): Promise<{ claim: ClaimedScheduleRun; replay: boolean; run: ScheduleRun }> {
  const leaseSeconds = clampInteger(input.leaseSeconds ?? DEFAULT_LEASE_SECONDS, 5, 300);

  return db.transaction(async (tx) => {
    const [taskRow] = await tx.query<TaskRow>(
      `select * from scheduled_tasks
       where id = $1 and user_id = $2
       for update`,
      [input.taskId, input.userId],
    );
    if (!taskRow) throw new ScheduleNotFoundError();
    const task = mapScheduleTask(taskRow);
    const idempotencyKey = `${ON_DEMAND_KEY_PREFIX[input.triggerSource]}${input.idempotencyKey}`;
    const [existingRun] = await tx.query<RunRow>(
      `select * from scheduled_task_runs
       where task_id = $1 and idempotency_key = $2
       limit 1`,
      [input.taskId, idempotencyKey],
    );
    if (existingRun) {
      const run = mapScheduleRun(existingRun);
      return {
        claim: {
          runId: run.id,
          scheduledFor: run.scheduledFor ?? run.startedAt,
          triggerSource: input.triggerSource,
          startedAt: run.startedAt,
          scope: {
            userId: taskRow.user_id,
            organizationId: taskRow.organization_id ?? null,
          },
          task,
        },
        replay: true,
        run,
      };
    }
    const mayStart =
      (task.isEnabled && task.status === 'active') ||
      (input.triggerSource === 'webhook' && (await pausedOnlyForRunApproval(tx, task)));
    if (!mayStart) throw new ScheduleConflictError('Schedule is disabled or paused');
    if (task.expiresAt && new Date(task.expiresAt) <= new Date()) {
      throw new ScheduleConflictError('Schedule has expired');
    }
    if (task.maxExecutions !== null && task.executionCount >= task.maxExecutions) {
      throw new ScheduleConflictError('Schedule has reached its execution limit');
    }
    const capMicrousd = creditCapMicrousdOf(task);
    if (capMicrousd !== null) {
      const creditsUsedMicrousd = await readCreditsUsedMicrousd(tx, input.userId, input.taskId);
      if (isCreditCapReached(capMicrousd, creditsUsedMicrousd)) {
        throw new ScheduleConflictError(creditCapMessage(capMicrousd, creditsUsedMicrousd));
      }
    }
    if (input.triggerSource === 'manual') {
      const [running] = await tx.query<{ id: string }>(
        `select id from scheduled_task_runs
          where task_id = $1 and status = 'running' and lease_expires_at > now()
          limit 1`,
        [input.taskId],
      );
      if (running) {
        throw new ScheduleConflictError(
          'This schedule is already running. Its result will be in the run history.',
        );
      }
    }

    const [runRow] = await tx.query<RunRow>(
      `insert into scheduled_task_runs (
         task_id, status, trigger_source, scheduled_for, idempotency_key,
         lease_expires_at, attempt_count
       ) values (
         $1, 'running', $4, now(), $2,
         now() + make_interval(secs => $3), 1
       ) returning *`,
      [input.taskId, idempotencyKey, leaseSeconds, input.triggerSource],
    );
    if (!runRow) throw new Error('On-demand schedule run insert returned no row');
    await tx.execute(
      `update scheduled_tasks
       set execution_count = execution_count + 1,
           last_executed_at = $2,
           updated_at = now()
       where id = $1 and user_id = $3`,
      [input.taskId, runRow.started_at, input.userId],
    );
    task.executionCount += 1;
    task.lastExecutedAt = timestampString(runRow.started_at);

    const run = mapScheduleRun(runRow);
    return {
      claim: {
        runId: run.id,
        scheduledFor: run.scheduledFor ?? run.startedAt,
        triggerSource: input.triggerSource,
        startedAt: run.startedAt,
        scope: {
          userId: taskRow.user_id,
          organizationId: taskRow.organization_id ?? null,
        },
        task,
      },
      replay: false,
      run,
    };
  });
}

function scheduleTiming(task: ScheduleTask): ScheduleTiming {
  return {
    scheduleType: task.scheduleType,
    cronExpression: task.cronExpression,
    executeAt: task.executeAt,
    intervalMs: task.intervalMs,
    recurrenceRule: task.recurrenceRule ?? null,
    dayparts: task.dayparts ?? null,
    timezone: task.timezone,
  };
}

export function retryDelaySeconds(backoffSeconds: number, retriesSpent: number): number {
  const exponent = Math.max(0, Math.min(10, retriesSpent));
  return Math.min(MAX_RETRY_BACKOFF_SECONDS, backoffSeconds * 2 ** exponent);
}

function boundedError(error: string | null | undefined): string | null {
  if (!error) return null;
  return error.slice(0, MAX_ERROR_LENGTH);
}

interface ScheduleRunOutcome {
  status: Exclude<ScheduleRunStatus, 'running' | 'awaiting_approval'>;
  result?: Record<string, unknown> | ScheduledExecutionResult | null;
  error?: string | null;
  completedAt: Date;
  requireExpiredLease?: boolean;
}

/**
 * What finishing a run changed, for the notices that follow it. `report` is set
 * only for the call that moved the run out of `running`, so a replay reports
 * nothing.
 */
interface ScheduleRunSettlement {
  run: ScheduleRun;
  report: ScheduleRunReport | null;
}

export async function finalizeScheduleRun(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  outcome: ScheduleRunOutcome,
): Promise<ScheduleRun> {
  return (await settleScheduleRun(db, claim, outcome)).run;
}

async function settleScheduleRun(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  outcome: ScheduleRunOutcome,
): Promise<ScheduleRunSettlement> {
  const completedAt = outcome.completedAt.toISOString();
  const startedAt = new Date(claim.startedAt ?? claim.scheduledFor);
  const durationMs = Math.max(0, outcome.completedAt.getTime() - startedAt.getTime());
  const reported: { value: ScheduleRunReport | null } = { value: null };

  const finalized = await db.transaction(async (tx) => {
    const { task: currentTask, creditsUsedMicrousd } = await lockSchedule(
      tx,
      claim.task.userId,
      claim.task.id,
    );
    const result = outcome.result ?? null;
    const [runRow] = await tx.query<RunRow>(
      `update scheduled_task_runs
       set status = $1,
           completed_at = $2,
           duration_ms = $3,
           result = $4::jsonb,
           error = $5,
           lease_expires_at = null
       where id = $6 and task_id = $7 and status = 'running'
         and (not $8::boolean or now() > lease_expires_at)
       returning *`,
      [
        outcome.status,
        completedAt,
        durationMs,
        JSON.stringify(result),
        boundedError(outcome.error),
        claim.runId,
        claim.task.id,
        outcome.requireExpiredLease === true,
      ],
    );

    if (!runRow) {
      const [existing] = await tx.query<RunRow>(
        `select * from scheduled_task_runs where id = $1 and task_id = $2`,
        [claim.runId, claim.task.id],
      );
      if (!existing) throw new ScheduleNotFoundError('Schedule run not found');
      return mapScheduleRun(existing);
    }

    let nextExecutionAt: string | null = currentTask.nextExecutionAt;
    let nextStatus: ScheduleTask['status'] = currentTask.status;
    let nextEnabled = currentTask.isEnabled;
    let retryAttempt = 0;
    let retryScheduledFor: string | null = null;
    const scheduled = (claim.triggerSource ?? 'schedule') === 'schedule';
    const retriesSpent = Math.max(0, (claim.attemptCount ?? 1) - 1);
    const capReached = isCreditCapReached(creditCapMicrousdOf(currentTask), creditsUsedMicrousd);
    const retryable =
      !capReached &&
      scheduled &&
      (outcome.status === 'failed' || outcome.status === 'timeout') &&
      retriesSpent < (currentTask.retryMaxAttempts ?? 0) &&
      !(currentTask.expiresAt && outcome.completedAt >= new Date(currentTask.expiresAt));
    if (retryable) {
      retryAttempt = retriesSpent + 1;
      retryScheduledFor = claim.scheduledFor;
      nextExecutionAt = new Date(
        outcome.completedAt.getTime() +
          retryDelaySeconds(
            currentTask.retryBackoffSeconds ?? DEFAULT_RETRY_BACKOFF_SECONDS,
            retriesSpent,
          ) *
            1_000,
      ).toISOString();
    } else if (
      currentTask.maxExecutions !== null &&
      currentTask.executionCount >= currentTask.maxExecutions
    ) {
      nextExecutionAt = null;
      nextStatus = 'completed';
      nextEnabled = false;
    } else if (currentTask.expiresAt && outcome.completedAt >= new Date(currentTask.expiresAt)) {
      nextExecutionAt = null;
      nextStatus = 'expired';
      nextEnabled = false;
    } else if ((claim.triggerSource ?? 'schedule') === 'schedule') {
      if (currentTask.scheduleType === 'once') {
        nextExecutionAt = null;
        nextStatus = 'completed';
        nextEnabled = false;
      } else {
        let next: Date | null;
        try {
          next = getNextExecutionAt(
            scheduleTiming(currentTask),
            new Date(claim.scheduledFor),
            outcome.completedAt,
          );
        } catch (error) {
          if (!(error instanceof NoFurtherOccurrenceError)) throw error;
          next = null;
        }
        if (next === null) {
          nextExecutionAt = null;
          nextStatus = 'completed';
          nextEnabled = false;
        } else if (currentTask.expiresAt && next >= new Date(currentTask.expiresAt)) {
          nextExecutionAt = null;
          nextStatus = 'expired';
          nextEnabled = false;
        } else {
          nextExecutionAt = next.toISOString();
        }
      }
    }

    const pausedForCreditCap = capReached && nextStatus === 'active';
    if (pausedForCreditCap) {
      nextExecutionAt = null;
      nextStatus = 'paused';
      nextEnabled = false;
    }

    await tx.query(
      `update scheduled_tasks
       set last_executed_at = $2,
           last_error = $3,
           next_execution_at = case
             when status = 'active' and is_enabled = true then $4::timestamptz
             else null
           end,
           status = case when status = 'active' then $5 else status end,
           is_enabled = case when status = 'active' then $6 else is_enabled end,
           retry_attempt = case when $9::boolean then $7 else retry_attempt end,
           retry_scheduled_for = case when $9::boolean then $8::timestamptz else retry_scheduled_for end,
           paused_reason = case
             when status = 'active' and $11::boolean then 'credit_cap_reached'
             else paused_reason
           end,
           updated_at = now()
       where id = $1 and user_id = $10
       returning id`,
      [
        claim.task.id,
        completedAt,
        outcome.status === 'success' ? null : boundedError(outcome.error ?? outcome.status),
        nextExecutionAt,
        nextStatus,
        nextEnabled,
        retryAttempt,
        retryScheduledFor,
        scheduled,
        claim.task.userId,
        pausedForCreditCap,
      ],
    );
    const run = mapScheduleRun(runRow);
    reported.value = {
      task: currentTask,
      run,
      retryQueued: retryable,
      pausedForCreditCap,
    };
    return run;
  });
  // After the commit: the writer takes a handle, not a transaction, and a card
  // that cannot be posted must not undo a run that finished. Only the call that
  // moved the run out of `running` reports it, so a replay posts nothing.
  if (reported.value) await postScheduleRunCard(db, reported.value);
  return { run: finalized, report: reported.value };
}

interface ScheduleRunReport {
  task: ScheduleTask;
  run: ScheduleRun;
  /** A failed attempt that the schedule will try again reports once its last attempt ends. */
  retryQueued: boolean;
  /** This run spent the last of the schedule's credit cap, so the schedule paused. */
  pausedForCreditCap: boolean;
}

function scheduleRunCardOf(report: ScheduleRunReport): AgentThreadCard | null {
  const { task, run, retryQueued } = report;
  if (run.status !== 'success' && run.status !== 'failed' && run.status !== 'timeout') return null;
  if (run.status !== 'success' && retryQueued) return null;
  const answer = run.status === 'success' ? answerText(String(run.result?.['text'] ?? '')) : '';
  return {
    kind: 'update',
    source: { type: 'schedule_run', scheduleRunId: run.id },
    title: task.name.trim().slice(0, AGENT_THREAD_CARD_TITLE_MAX_CHARS) || 'Scheduled run',
    summary: (run.status === 'success' ? answer : (run.error ?? '')).slice(
      0,
      AGENT_THREAD_CARD_SUMMARY_MAX_CHARS,
    ),
    status: run.status === 'success' ? 'done' : 'failed',
    link: productLinkPath('schedule', task.id),
  };
}

async function postScheduleRunCard(db: DatabaseAdapter, report: ScheduleRunReport): Promise<void> {
  const { task } = report;
  if (!task.agentId) return;
  try {
    const card = scheduleRunCardOf(report);
    if (card) await postAgentThreadCard(db, { agentId: task.agentId, userId: task.userId, card });
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error), taskId: task.id },
      'The scheduled run finished but its card was not posted to the agent thread',
    );
  }
}

function errorMessage(error: unknown): string {
  return boundedError(error instanceof Error ? error.message : String(error)) ?? 'Unknown error';
}

async function withRunChat(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  run: ScheduleRun,
): Promise<ScheduleRun> {
  if (run.status !== 'success') return run;
  const conversationId = await writeScheduleRunIntoChat(db, {
    userId: claim.task.userId,
    organizationId: claim.scope.organizationId,
    taskId: claim.task.id,
    runId: run.id,
  });
  return conversationId ? { ...run, conversationId } : run;
}

/**
 * What a finished run tells its owner. A run that ended, a schedule its credit
 * cap paused, and an occurrence a policy refused all reach the person the way a
 * failure does (WEB-SCHEDULE-CANCELLATION-NOTIFICATION-01), and so does a
 * one-time task missed by over a day. An occurrence the person's own policy
 * skipped, a condition that did not hold, or a run the person stopped, tells
 * nobody.
 */
type ScheduleRunNotice =
  | { status: 'success' | 'failed' | 'timeout' }
  | { status: 'paused'; reason: 'credit_cap_reached' }
  | { status: 'skipped'; reason: ScheduledExecutionRefusalReason | 'missed_by_over_a_day' };

function settledRunNotice(run: ScheduleRun): ScheduleRunNotice | null {
  if (run.status === 'success' || run.status === 'failed' || run.status === 'timeout') {
    return { status: run.status };
  }
  if (run.status === 'cancelled' && run.result?.[CREDIT_CAP_REACHED_RESULT_KEY] === true) {
    return { status: 'paused', reason: 'credit_cap_reached' };
  }
  const refusal = scheduleRunPolicyRefusal(run);
  return refusal ? { status: 'skipped', reason: refusal.reason } : null;
}

/**
 * The notices a settled run sends. Only the call that settled the run sends
 * any, and a failed attempt that will be tried again waits for its last attempt
 * (WEB-SCHEDULE-RETRY-PREMATURE-NOTIFICATION-01).
 */
function settlementNotices(report: ScheduleRunReport | null): ScheduleRunNotice[] {
  if (!report) return [];
  const notices: ScheduleRunNotice[] = [];
  const ended = report.retryQueued ? null : settledRunNotice(report.run);
  if (ended) notices.push(ended);
  if (report.pausedForCreditCap) notices.push({ status: 'paused', reason: 'credit_cap_reached' });
  return notices;
}

/** Refusals that leave the schedule on, so the same answer comes back at every occurrence. */
const REPEATING_REFUSALS: ReadonlySet<string> = new Set<ScheduledExecutionRefusalReason>([
  'managed_compute_access_denied',
  'secret_handling_blocked',
]);

/** One notice per run, except a repeating refusal, which is one per schedule, reason and day. */
function scheduleRunNoticeKey(claim: ClaimedScheduleRun, notice: ScheduleRunNotice): string {
  if (notice.status === 'paused') return `schedule-run:${claim.runId}:paused`;
  if (notice.status === 'skipped' && REPEATING_REFUSALS.has(notice.reason)) {
    const day = new Date(claim.scheduledFor).toISOString().slice(0, 10);
    return `schedule-skip:${claim.task.id}:${notice.reason}:${day}`;
  }
  return `schedule-run:${claim.runId}`;
}

async function announceScheduleRun(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  notice: ScheduleRunNotice,
): Promise<void> {
  try {
    await enqueueJob(db, {
      kind: 'notifications.schedule-completed',
      userId: claim.task.userId,
      organizationId: claim.scope.organizationId,
      idempotencyKey: scheduleRunNoticeKey(claim, notice),
      payload: {
        taskId: claim.task.id,
        taskName: claim.task.name,
        runId: claim.runId,
        ...notice,
      },
    });
  } catch (error) {
    logger.warn(
      { error, taskId: claim.task.id },
      'Schedule completion notification was not queued',
    );
  }
}

async function announceScheduleRunNotices(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  notices: readonly ScheduleRunNotice[],
): Promise<void> {
  for (const notice of notices) await announceScheduleRun(db, claim, notice);
}

async function announceScheduleApproval(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  approval: ScheduledRunApproval,
): Promise<void> {
  try {
    await enqueueJob(db, {
      kind: 'notifications.schedule-completed',
      userId: claim.task.userId,
      organizationId: claim.scope.organizationId,
      idempotencyKey: `schedule-run:${claim.runId}:approval:${approval.checkpoint.completedSteps}`,
      payload: {
        taskId: claim.task.id,
        taskName: claim.task.name,
        status: 'awaiting_approval',
        runId: claim.runId,
        approvalStep: approval.checkpoint.completedSteps,
        approvalSummary: approval.toolCalls.map((call) => call.summary).join('; '),
      },
    });
  } catch (error) {
    logger.warn({ error, taskId: claim.task.id }, 'Schedule approval notification was not queued');
  }
}

function projectOfRun(claim: ClaimedScheduleRun, resume: ScheduledRunResume | undefined) {
  const startedIn = resume?.checkpoint.startedInProjectId;
  return startedIn === undefined ? (claim.task.projectId ?? null) : startedIn;
}

async function awaitScheduleRunApproval(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  executed: ScheduledExecutionResult & { approval: ScheduledRunApproval },
  requestedAt: Date,
  projectId: string | null,
): Promise<ScheduleRun> {
  const { approval, ...result } = executed;
  const { userId, organizationId } = claim.scope;
  const expiresAt = new Date(requestedAt.getTime() + APPROVAL_CHECKPOINT_TTL_HOURS * 3_600_000);
  const run = await db.transaction(async (tx) => {
    if (projectId) {
      if (await isProjectDeleted(tx, { projectId, userId, organizationId })) return null;
      await lockSchedule(tx, userId, claim.task.id);
    }
    const [runRow] = await tx.query<RunRow>(
      `update scheduled_task_runs
          set status = 'awaiting_approval',
              result = $3::jsonb,
              approval_checkpoint = $4::jsonb,
              approval_request = $5::jsonb,
              approval_requested_at = $6,
              approval_expires_at = $7,
              lease_expires_at = null
        where id = $1 and task_id = $2 and status = 'running'
        returning *`,
      [
        claim.runId,
        claim.task.id,
        JSON.stringify(result),
        JSON.stringify({ ...approval.checkpoint, startedInProjectId: projectId }),
        JSON.stringify({ toolCalls: approval.toolCalls }),
        requestedAt.toISOString(),
        expiresAt.toISOString(),
      ],
    );
    if (!runRow) {
      const [existing] = await tx.query<RunRow>(
        `select * from scheduled_task_runs where id = $1 and task_id = $2`,
        [claim.runId, claim.task.id],
      );
      if (!existing) throw new ScheduleNotFoundError('Schedule run not found');
      return { run: mapScheduleRun(existing), parked: false };
    }
    await tx.execute(
      `update scheduled_tasks
          set status = 'paused', is_enabled = false, next_execution_at = null,
              paused_reason = 'approval_required', updated_at = now()
        where id = $1 and user_id = $2 and status = 'active'`,
      [claim.task.id, claim.task.userId],
    );
    return { run: mapScheduleRun(runRow), parked: true };
  });
  if (run === null) return endRunOfDeletedProject(db, claim, requestedAt, result);
  if (run.parked) await announceScheduleApproval(db, claim, approval);
  return run.run;
}

function resumedNextExecutionAt(task: ScheduleTask, now: Date): string | null {
  if (task.scheduleType === 'event') return null;
  if (task.maxExecutions !== null && task.executionCount >= task.maxExecutions) return null;
  try {
    const next = getNextExecutionAt(scheduleTiming(task), now, now);
    if (task.expiresAt && next >= new Date(task.expiresAt)) return null;
    return next.toISOString();
  } catch (error) {
    if (error instanceof NoFurtherOccurrenceError) return null;
    throw error;
  }
}

function approvalCheckpointOf(value: unknown): ScheduledRunApprovalCheckpoint | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const checkpoint = value as Partial<ScheduledRunApprovalCheckpoint>;
  if (
    typeof checkpoint.sessionId !== 'string' ||
    typeof checkpoint.turnId !== 'string' ||
    typeof checkpoint.nextEventSequence !== 'number' ||
    typeof checkpoint.completedSteps !== 'number' ||
    !Array.isArray(checkpoint.messages) ||
    !Array.isArray(checkpoint.pendingToolCalls) ||
    checkpoint.pendingToolCalls.length === 0 ||
    !checkpoint.route ||
    typeof checkpoint.route.modelKey !== 'string'
  ) {
    return null;
  }
  return checkpoint as ScheduledRunApprovalCheckpoint;
}

export async function claimScheduleRunApproval(
  db: DatabaseAdapter,
  input: {
    userId: string;
    taskId: string;
    runId: string;
    approval: ManagedCloudScheduleRunApproval;
    leaseSeconds?: number;
    now?: Date;
  },
): Promise<{ claim: ClaimedScheduleRun; resume: ScheduledRunResume }> {
  const leaseSeconds = clampInteger(input.leaseSeconds ?? DEFAULT_LEASE_SECONDS, 5, 300);
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const [taskRow] = await tx.query<TaskRow>(
      `select * from scheduled_tasks where id = $1 and user_id = $2 for update`,
      [input.taskId, input.userId],
    );
    if (!taskRow) throw new ScheduleNotFoundError();
    const [runRow] = await tx.query<RunRow>(
      `select * from scheduled_task_runs where id = $1 and task_id = $2 for update`,
      [input.runId, input.taskId],
    );
    if (!runRow) throw new ScheduleNotFoundError('Schedule run not found');
    if (runRow.status !== 'awaiting_approval') {
      throw new ScheduleConflictError(
        isProjectDeletedMessage(runRow.error)
          ? runRow.error
          : 'This run is not waiting for approval',
      );
    }
    if (!runRow.approval_expires_at || new Date(runRow.approval_expires_at) <= now) {
      throw new ScheduleConflictError(APPROVAL_EXPIRED_MESSAGE);
    }
    const checkpoint = approvalCheckpointOf(runRow.approval_checkpoint);
    if (!checkpoint) throw new ScheduleConflictError('This run can no longer be resumed');
    const pending = checkpoint.pendingToolCalls.map((call) => call.id).sort();
    const decided = [...new Set(input.approval.toolCallIds)].sort();
    if (pending.length !== decided.length || pending.some((id, index) => id !== decided[index])) {
      throw new ScheduleConflictError(
        'The step waiting for approval has changed. Reload it and decide again.',
      );
    }
    // Consent is for the action that was shown. A run that belongs to an agent
    // refuses an approval that names no action; a denial authorises nothing.
    const actionCheck = checkToolApprovalActions(
      checkpoint,
      checkpoint.pendingToolCalls,
      decided.map((id) => ({
        tool_call_id: id,
        decision: input.approval.decision === 'approved' ? 'approved' : 'rejected',
        ...(input.approval.actionHashes?.[id] === undefined
          ? {}
          : { action_hash: input.approval.actionHashes[id] }),
      })),
      { requireHash: Boolean(taskRow.agent_id) },
    );
    if (!actionCheck.ok) {
      throw actionCheck.code === 'tool_approval_action_required'
        ? new ScheduleValidationError('Approve this action again from its card.')
        : new ScheduleConflictError(
            'This approval is for a different action than the one waiting. Reload it and decide again.',
          );
    }
    const [resumed] = await tx.query<RunRow>(
      `update scheduled_task_runs
          set status = 'running',
              lease_expires_at = now() + make_interval(secs => $3),
              approval_checkpoint = null,
              approval_request = null,
              approval_requested_at = null,
              approval_expires_at = null
        where id = $1 and task_id = $2 and status = 'awaiting_approval'
        returning *`,
      [input.runId, input.taskId, leaseSeconds],
    );
    if (!resumed) throw new ScheduleConflictError('This run is not waiting for approval');
    let task = mapScheduleTask(taskRow);
    if (task.pausedReason === 'approval_required') {
      const [reactivated] = await tx.query<TaskRow>(
        `update scheduled_tasks
            set status = 'active', is_enabled = true, paused_reason = null,
                next_execution_at = $4::timestamptz, updated_at = now()
          where id = $1 and user_id = $2 and paused_reason = 'approval_required'
            and not exists (
              select 1 from scheduled_task_runs as other
               where other.task_id = $1 and other.id <> $3
                 and other.status = 'awaiting_approval'
            )
          returning *`,
        [input.taskId, input.userId, input.runId, resumedNextExecutionAt(task, now)],
      );
      if (reactivated) task = mapScheduleTask(reactivated);
    }
    return {
      claim: {
        runId: resumed.id,
        scheduledFor: timestampString(resumed.scheduled_for ?? resumed.started_at),
        triggerSource: asTriggerSource(resumed.trigger_source),
        startedAt: timestampString(resumed.started_at),
        attemptCount: Number(resumed.attempt_count ?? 1),
        scope: { userId: taskRow.user_id, organizationId: taskRow.organization_id ?? null },
        task,
      },
      resume: {
        checkpoint,
        decision: input.approval.decision,
        missedExecution: missedExecutionOf(runRow.result?.['missedExecution']),
      },
    };
  });
}

export function processClaimedScheduleRun(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  execute: ScheduledTaskExecutor,
  options: {
    timeoutMs: number;
    signal?: AbortSignal;
    now?: () => Date;
    resume?: ScheduledRunResume;
  },
): Promise<ScheduleRun> {
  return withSpan(
    'schedule.run',
    {
      domain: 'task',
      kind: 'consumer',
      attributes: {
        'task.run_id': claim.runId,
        'task.trigger_source': claim.triggerSource,
        [OBSERVABILITY_ATTRIBUTE.queueName]: SCHEDULE_WORKER_NAME,
        [OBSERVABILITY_ATTRIBUTE.queueJobId]: claim.runId,
      },
    },
    async (span) => {
      const run = await runClaimedSchedule(db, claim, execute, options);
      span.setAttributes({ 'task.status': run.status });
      return run;
    },
  );
}

export interface MissedExecution {
  policy: MissedExecutionPolicy;
  scheduledFor: string;
  detectedAt: string;
  lateByMs: number;
}

function missedExecutionOf(value: unknown): MissedExecution | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    (record['policy'] !== 'run_once' && record['policy'] !== 'skip') ||
    typeof record['scheduledFor'] !== 'string' ||
    typeof record['detectedAt'] !== 'string' ||
    typeof record['lateByMs'] !== 'number'
  ) {
    return null;
  }
  return {
    policy: record['policy'],
    scheduledFor: record['scheduledFor'],
    detectedAt: record['detectedAt'],
    lateByMs: record['lateByMs'],
  };
}

export function detectMissedExecution(
  claim: ClaimedScheduleRun,
  now: Date,
): MissedExecution | null {
  if ((claim.triggerSource ?? 'schedule') !== 'schedule') return null;
  const dueAt = new Date(claim.dueAt ?? claim.scheduledFor);
  if (!Number.isFinite(dueAt.getTime())) return null;
  // A retry is judged by its own due time, and the missed-run setting does not apply to it.
  const isRetry = (claim.attemptCount ?? 1) > 1;
  const lateByMs = now.getTime() - dueAt.getTime();
  if (lateByMs <= missedExecutionGraceMs()) return null;
  const tooLate = claim.task.scheduleType === 'once' && lateByMs > LATEST_ONE_TIME_RUN_MS;
  return {
    policy: tooLate
      ? 'skip'
      : isRetry
        ? 'run_once'
        : (claim.task.missedExecutionPolicy ?? 'run_once'),
    scheduledFor: isRetry ? new Date(claim.scheduledFor).toISOString() : dueAt.toISOString(),
    detectedAt: now.toISOString(),
    lateByMs,
  };
}

async function auditMissedExecution(
  claim: ClaimedScheduleRun,
  missed: MissedExecution,
): Promise<void> {
  await recordAuditEvent({
    userId: claim.task.userId,
    organizationId: claim.scope.organizationId,
    eventType: 'schedule_missed_execution',
    outcome: missed.policy === 'skip' ? 'failure' : 'success',
    severity: 'warning',
    surface: 'web',
    detail: {
      resourceType: 'scheduled_task',
      resourceId: claim.task.id,
      resourceName: claim.task.name,
      source: missed.policy,
    },
  });
}

/**
 * A schedule past the plan's allowance, or a one-time task missed by over a
 * day, stops coming due. No pause reason is stored, because the run it refused
 * carries the answer and turning the schedule back on asks again. A schedule
 * that waits for approval loses that reason too, or each new event would start
 * and refuse another run.
 */
async function pauseUntilTurnedOn(db: DatabaseAdapter, claim: ClaimedScheduleRun): Promise<void> {
  await db.execute(
    `update scheduled_tasks
        set status = 'paused', is_enabled = false, next_execution_at = null,
            paused_reason = null, updated_at = now()
      where id = $1 and user_id = $2
        and (status = 'active' or (status = 'paused' and paused_reason = 'approval_required'))`,
    [claim.task.id, claim.task.userId],
  );
}

async function pauseForCreditCap(db: DatabaseAdapter, claim: ClaimedScheduleRun): Promise<void> {
  await db.execute(
    `update scheduled_tasks
        set status = 'paused', is_enabled = false, next_execution_at = null,
            paused_reason = 'credit_cap_reached', updated_at = now()
      where id = $1 and user_id = $2 and status = 'active'`,
    [claim.task.id, claim.task.userId],
  );
}

/**
 * A claim spends one of the task's allowed executions. An occurrence that never
 * ran, because it was skipped as missed or its condition did not hold, gives
 * that allowance back: a watch that checks every 15 minutes would otherwise
 * exhaust maxExecutions without the task ever having run.
 */
async function releaseExecutionSlot(db: DatabaseAdapter, claim: ClaimedScheduleRun): Promise<void> {
  if ((claim.triggerSource ?? 'schedule') !== 'schedule') return;
  if ((claim.attemptCount ?? 1) > 1) return;
  await db.execute(
    `update scheduled_tasks
        set execution_count = greatest(execution_count - 1, 0), updated_at = now()
      where id = $1 and user_id = $2`,
    [claim.task.id, claim.task.userId],
  );
}

function isRetryOfAdmittedOccurrence(
  claim: ClaimedScheduleRun,
  previous: ScheduleConditionState,
): boolean {
  if ((claim.attemptCount ?? 1) <= 1 || !previous.met || !previous.admittedFor) return false;
  return new Date(previous.admittedFor).getTime() === new Date(claim.scheduledFor).getTime();
}

async function checkScheduleCondition(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  signal: AbortSignal,
  now: Date,
): Promise<ScheduleConditionState | null> {
  const condition = claim.task.condition;
  if (!condition || (claim.triggerSource ?? 'schedule') !== 'schedule') return null;
  const previous = claim.task.conditionState ?? null;
  if (previous && isRetryOfAdmittedOccurrence(claim, previous)) return previous;
  const evaluated = await evaluateScheduleCondition(condition, previous, {
    now,
    signal,
  });
  const state = evaluated.met ? { ...evaluated, admittedFor: claim.scheduledFor } : evaluated;
  await db.execute(
    `update scheduled_tasks set condition_state = $2::jsonb, updated_at = now()
     where id = $1 and user_id = $3`,
    [claim.task.id, JSON.stringify(state), claim.task.userId],
  );
  return state;
}

const SCHEDULE_DELETED_MESSAGE = 'The schedule was deleted while this run was in progress';

/**
 * Deleting a schedule, or the agent it is bound to, removes the task and, with
 * it, this run's row (on delete cascade), so there is nothing left to finalize.
 * The run ends as cancelled: no error, no notice and no card, because the
 * person removed the work on purpose. Other lookups that fail still raise.
 */
async function finalizeClaimedRun(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  outcome: ScheduleRunOutcome,
): Promise<{ run: ScheduleRun; taskGone: boolean; notices: ScheduleRunNotice[] }> {
  try {
    const settled = await settleScheduleRun(db, claim, outcome);
    return { run: settled.run, taskGone: false, notices: settlementNotices(settled.report) };
  } catch (error) {
    if (!(error instanceof ScheduleNotFoundError)) throw error;
    logger.info(
      { taskId: claim.task.id, runId: claim.runId },
      'A scheduled run ended after its schedule was deleted',
    );
    const completedAt = outcome.completedAt.toISOString();
    return {
      taskGone: true,
      notices: [],
      run: {
        id: claim.runId,
        taskId: claim.task.id,
        status: 'cancelled',
        triggerSource: claim.triggerSource ?? 'schedule',
        scheduledFor: claim.scheduledFor,
        startedAt: claim.startedAt ?? claim.scheduledFor,
        completedAt,
        durationMs: Math.max(
          0,
          outcome.completedAt.getTime() - new Date(claim.startedAt ?? claim.scheduledFor).getTime(),
        ),
        result: null,
        error: SCHEDULE_DELETED_MESSAGE,
        idempotencyKey: '',
        leaseExpiresAt: null,
        attemptCount: claim.attemptCount ?? 1,
      },
    };
  }
}

async function endRunOfDeletedProject(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  completedAt: Date,
  result?: ScheduleRunOutcome['result'],
): Promise<ScheduleRun> {
  const ended = await finalizeClaimedRun(db, claim, {
    status: 'cancelled',
    ...(result ? { result } : {}),
    error: await endedRunMessage(db, { taskId: claim.task.id, ...claim.scope }),
    completedAt,
  });
  await announceScheduleRunNotices(db, claim, ended.notices);
  return ended.run;
}

async function runClaimedSchedule(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  execute: ScheduledTaskExecutor,
  options: {
    timeoutMs: number;
    signal?: AbortSignal;
    now?: () => Date;
    resume?: ScheduledRunResume;
  },
): Promise<ScheduleRun> {
  const now = options.now ?? (() => new Date());
  const timeoutController = new AbortController();
  const timeout = setTimeout(
    () => timeoutController.abort(new DOMException('Schedule execution timed out', 'TimeoutError')),
    options.timeoutMs,
  );
  const signals = options.signal
    ? [options.signal, timeoutController.signal]
    : [timeoutController.signal];
  const signal = signals.length === 1 ? signals[0]! : AbortSignal.any(signals);
  let removeAbortListener = () => {};
  let missedExecution: MissedExecution | null = options.resume?.missedExecution ?? null;

  try {
    signal.throwIfAborted();
    const aborted = new Promise<never>((_resolve, reject) => {
      const onAbort = () => {
        reject(
          signal.reason instanceof Error
            ? signal.reason
            : new DOMException('Schedule execution aborted', 'AbortError'),
        );
      };
      signal.addEventListener('abort', onAbort, { once: true });
      removeAbortListener = () => signal.removeEventListener('abort', onAbort);
    });
    if (claim.scope.userId !== claim.task.userId) {
      throw new Error('Scheduled claim owner does not match its task owner');
    }
    const projectId = projectOfRun(claim, options.resume);
    const project = projectId ? { projectId, ...claim.scope } : null;
    if (project && (await isProjectDeleted(db, project))) {
      await db.transaction((tx) => releaseSchedulesOfDeletedProject(tx, project));
      await releaseExecutionSlot(db, claim);
      return await endRunOfDeletedProject(db, claim, now());
    }
    const capMicrousd = creditCapMicrousdOf(claim.task);
    if (capMicrousd !== null) {
      const creditsUsedMicrousd = await readCreditsUsedMicrousd(
        db,
        claim.task.userId,
        claim.task.id,
      );
      if (isCreditCapReached(capMicrousd, creditsUsedMicrousd)) {
        await pauseForCreditCap(db, claim);
        await releaseExecutionSlot(db, claim);
        const paused = await finalizeClaimedRun(db, claim, {
          status: 'cancelled',
          result: { [CREDIT_CAP_REACHED_RESULT_KEY]: true },
          error: creditCapMessage(capMicrousd, creditsUsedMicrousd),
          completedAt: now(),
        });
        await announceScheduleRunNotices(db, claim, paused.notices);
        return paused.run;
      }
    }
    if (!options.resume) missedExecution = detectMissedExecution(claim, now());
    if (missedExecution && !options.resume) {
      await auditMissedExecution(claim, missedExecution);
      if (missedExecution.policy === 'skip') {
        // The failure before a retry told nobody, so a dropped retry has to.
        const skipWasAskedFor =
          claim.task.missedExecutionPolicy === 'skip' && (claim.attemptCount ?? 1) <= 1;
        if (!skipWasAskedFor) await pauseUntilTurnedOn(db, claim);
        await releaseExecutionSlot(db, claim);
        const skipped = await finalizeClaimedRun(db, claim, {
          status: 'cancelled',
          result: { missedExecution, skipped: true },
          error: `Skipped the occurrence scheduled for ${missedExecution.scheduledFor}: it was missed by more than the grace period`,
          completedAt: now(),
        });
        if (!skipWasAskedFor && !skipped.taskGone) {
          await announceScheduleRunNotices(db, claim, [
            { status: 'skipped', reason: 'missed_by_over_a_day' },
          ]);
        }
        return skipped.run;
      }
    }
    const conditionCheck = options.resume
      ? null
      : await checkScheduleCondition(db, claim, signal, now());
    if (conditionCheck && !conditionCheck.met) {
      await releaseExecutionSlot(db, claim);
      return (
        await finalizeClaimedRun(db, claim, {
          status: 'cancelled',
          result: { conditionWatch: conditionCheck, skipped: true },
          error: `Condition not met: ${conditionCheck.detail}`,
          completedAt: now(),
        })
      ).run;
    }
    const executed = await Promise.race([
      runWithinScheduleRun(
        { userId: claim.task.userId, taskId: claim.task.id, runId: claim.runId },
        () =>
          options.resume
            ? execute(claim.task, signal, claim.runId, { ...claim.scope, db }, options.resume)
            : execute(claim.task, signal, claim.runId, {
                ...claim.scope,
                db,
                ...(missedExecution ? { lateFor: missedExecution.scheduledFor } : {}),
              }),
      ),
      aborted,
    ]);
    if (executed.approval) {
      return await awaitScheduleRunApproval(
        db,
        claim,
        {
          ...executed,
          ...(missedExecution ? { missedExecution } : {}),
          approval: executed.approval,
        },
        now(),
        projectId,
      );
    }
    if (executed.cancellation?.reason === 'plan_schedule_limit') {
      await pauseUntilTurnedOn(db, claim);
      await releaseExecutionSlot(db, claim);
    }
    const result =
      missedExecution || conditionCheck
        ? {
            ...executed,
            ...(missedExecution ? { missedExecution } : {}),
            ...(conditionCheck ? { conditionWatch: conditionCheck } : {}),
          }
        : executed;
    const finalized = await finalizeClaimedRun(db, claim, {
      status: executed.cancellation ? 'cancelled' : 'success',
      result,
      error: executed.cancellation?.message,
      completedAt: now(),
    });
    if (finalized.taskGone) return finalized.run;
    const run = await withRunChat(db, claim, finalized.run);
    await announceScheduleRunNotices(db, claim, finalized.notices);
    return run;
  } catch (error) {
    const externallyCancelled = options.signal?.aborted === true;
    const timedOut = timeoutController.signal.aborted && !externallyCancelled;
    const status: Exclude<ScheduleRunStatus, 'running' | 'success' | 'awaiting_approval'> =
      externallyCancelled ? 'cancelled' : timedOut ? 'timeout' : 'failed';
    const capture = () => {
      if (!externallyCancelled) {
        captureWorkerFailure(error, { worker: SCHEDULE_WORKER_NAME, jobId: claim.runId });
      }
    };
    let settled: Awaited<ReturnType<typeof finalizeClaimedRun>>;
    try {
      settled = await finalizeClaimedRun(db, claim, {
        status,
        ...(missedExecution ? { result: { missedExecution } } : {}),
        error: errorMessage(error),
        completedAt: now(),
      });
    } catch (finalizeError) {
      capture();
      throw finalizeError;
    }
    if (settled.taskGone) return settled.run;
    capture();
    await announceScheduleRunNotices(db, claim, settled.notices);
    return settled.run;
  } finally {
    removeAbortListener();
    clearTimeout(timeout);
  }
}

async function findExpiredClaims(
  db: DatabaseAdapter,
  limit: number,
): Promise<ClaimedScheduleRun[]> {
  const rows = await db.query<ClaimRow>(
    `select task.*, run.id as run_id, run.started_at as run_started_at,
            coalesce(run.scheduled_for, run.started_at) as scheduled_for,
            run.trigger_source, run.attempt_count as run_attempt_count
     from scheduled_task_runs as run
     join scheduled_tasks as task on task.id = run.task_id
     where run.status = 'running'
       and run.lease_expires_at < now()
     order by run.lease_expires_at asc, run.id asc
     limit $1`,
    [limit],
  );
  return rows.map(mapClaim);
}

const EXPIRED_LEASE_ERROR = 'Worker lease expired before a terminal result was recorded';

async function terminalizeUnreachableScheduleRun(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
): Promise<number> {
  return db.execute(
    `update scheduled_task_runs
        set status = 'timeout',
            completed_at = now(),
            duration_ms = greatest(0, floor(extract(epoch from now() - started_at) * 1000))::integer,
            error = $3,
            lease_expires_at = null
      where id = $1 and task_id = $2 and status = 'running'
        and now() > lease_expires_at`,
    [claim.runId, claim.task.id, EXPIRED_LEASE_ERROR],
  );
}

async function recoverExpiredScheduleRun(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
): Promise<void> {
  try {
    const scopedDb = createClaimedUserScopedDb(db, claim.scope);
    const settled = await settleScheduleRun(scopedDb, claim, {
      status: 'timeout',
      error: EXPIRED_LEASE_ERROR,
      completedAt: new Date(),
      requireExpiredLease: true,
    });
    // The worker whose lease lapsed finds the run settled and says nothing, so
    // the sweep that settled it tells the person, after any retry is spent.
    await announceScheduleRunNotices(scopedDb, claim, settlementNotices(settled.report));
    return;
  } catch (error) {
    if (!(error instanceof ScheduleNotFoundError)) {
      logger.error(
        {
          error: error instanceof Error ? error.message : String(error),
          taskId: claim.task.id,
          runId: claim.runId,
        },
        'Expired scheduled run could not be recovered; it stays for the next sweep',
      );
      return;
    }
  }
  try {
    const ended = await terminalizeUnreachableScheduleRun(db, claim);
    if (ended > 0) {
      logger.warn(
        { taskId: claim.task.id, runId: claim.runId },
        'Expired scheduled run ended without task bookkeeping: its owner can no longer reach the schedule',
      );
    }
  } catch (error) {
    logger.error(
      {
        error: error instanceof Error ? error.message : String(error),
        taskId: claim.task.id,
        runId: claim.runId,
      },
      'Expired scheduled run could not be ended; it stays for the next sweep',
    );
  }
}

async function expireScheduleRunApprovals(db: DatabaseAdapter, limit: number): Promise<number> {
  const expired = await db.query<{
    run_id: string;
    task_id: string;
    user_id: string;
    organization_id: string | null;
  }>(
    `select run.id as run_id, run.task_id, task.user_id, task.organization_id
       from scheduled_task_runs as run
       join scheduled_tasks as task on task.id = run.task_id
      where run.status = 'awaiting_approval'
        and run.approval_expires_at < now()
      order by run.approval_expires_at asc, run.id asc
      limit $1`,
    [limit],
  );
  const ended = await Promise.all(
    expired.map((row) =>
      createClaimedUserScopedDb(db, {
        userId: row.user_id,
        organizationId: row.organization_id,
      }).execute(
        `update scheduled_task_runs
            set status = 'cancelled',
                completed_at = now(),
                duration_ms = greatest(0, floor(extract(epoch from now() - started_at) * 1000))::integer,
                error = $3,
                approval_checkpoint = null,
                approval_request = null,
                approval_requested_at = null,
                approval_expires_at = null
          where id = $1 and task_id = $2 and status = 'awaiting_approval'`,
        [row.run_id, row.task_id, APPROVAL_EXPIRED_MESSAGE],
      ),
    ),
  );
  return ended.reduce((total, affected) => total + affected, 0);
}

export interface ScheduleBatchSummary {
  claimed: number;
  succeeded: number;
  failed: number;
  timedOut: number;
  cancelled: number;
}

export async function processDueScheduleRuns(options: {
  limit: number;
  concurrency: number;
  timeoutMs: number;
  db?: DatabaseAdapter;
  executor?: ScheduledTaskExecutor;
}): Promise<ScheduleBatchSummary> {
  const db = options.db ?? getNeonDb();
  const executor = options.executor ?? executeScheduledAgent;
  const limit = clampInteger(options.limit, 1, MAX_BATCH_SIZE);
  const concurrency = clampInteger(options.concurrency, 1, 10);

  const expiredApprovals = await expireScheduleRunApprovals(db, limit);
  if (expiredApprovals > 0) {
    logger.info({ expiredApprovals }, 'Scheduled runs whose approval request lapsed were stopped');
  }
  const expired = await findExpiredClaims(db, limit);
  await Promise.all(expired.map((claim) => recoverExpiredScheduleRun(db, claim)));

  const claims = await claimDueScheduleRuns(db, {
    limit,
    leaseSeconds: Math.ceil(options.timeoutMs / 1000) + 5,
  });
  const results: ScheduleRun[] = [];
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, claims.length) }, async () => {
    while (cursor < claims.length) {
      const index = cursor++;
      const claim = claims[index];
      if (!claim) continue;
      try {
        const scopedDb = createClaimedUserScopedDb(db, claim.scope);
        results.push(
          await processClaimedScheduleRun(scopedDb, claim, executor, {
            timeoutMs: options.timeoutMs,
          }),
        );
      } catch (error) {
        logger.error(
          {
            error: error instanceof Error ? error.message : String(error),
            taskId: claim.task.id,
            runId: claim.runId,
          },
          'Scheduled task could not be finalized; leaving the claim for lease expiry',
        );
      }
    }
  });
  await Promise.all(workers);

  const summary: ScheduleBatchSummary = {
    claimed: claims.length,
    succeeded: results.filter((run) => run.status === 'success').length,
    failed: results.filter((run) => run.status === 'failed').length,
    timedOut: results.filter((run) => run.status === 'timeout').length,
    cancelled: results.filter((run) => run.status === 'cancelled').length,
  };
  logger.info(summary, 'Scheduled task batch completed');
  return summary;
}
