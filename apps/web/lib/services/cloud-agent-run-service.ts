import 'server-only';

import { randomUUID } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  AGENT_EVENT_SCHEMA_VERSION,
  CALLER_TOOL_BOUNDARY_EVENT_COUNT,
  CallerToolResultsSchema,
  CallerToolResumeRequestSchema,
  MAX_HOSTED_TOOL_CALLS_PER_STEP,
  readCompleteCallerToolCalls,
  ToolApprovalReviewWireSchema,
  AgentEventEnvelopeSchema,
  AgentTaskStateSchema,
  CloudAgentRunSchema,
  CloudAgentRunSteerSchema,
  ManagedCloudAgentRunRequestIdSchema,
  ManagedCloudAgentRunSearchTextSchema,
  MAX_CLOUD_AGENT_CONVERSATION_PREVIEW_LENGTH,
  MAX_CLOUD_AGENT_PENDING_APPROVAL_ARGS_PREVIEW_LENGTH,
  MAX_CLOUD_AGENT_PENDING_STEERS,
  agentPresenceFor,
  ATTENDED_REPLY_WORK_MODE,
  agentRunLabelFor,
  readPersistedInteractiveCards,
  type AgentPresence,
  type AgentStatus,
  type CloudAgentOriginSurface,
  type CloudAgentRun,
  type CloudAgentRunSteer,
  type CloudAgentRunUsage,
  type CloudAgentWorkMode,
  type CallerToolResumeRequest,
  type ManagedCloudScheduleRun,
} from '@agiworkforce/cloud-contracts';
import {
  INTERACTIVE_CARDS_METADATA_KEY,
  TERMINAL_AGENT_TASK_STATES,
  agentTaskStatesReadAs,
  legacyAgentTaskState,
  type CancellationSemantics,
  type CloudWorkMode,
  type InteractiveCard,
} from '@agiworkforce/types';
import { MAX_DEVICE_STEP_RESULT_LENGTH } from '@agiworkforce/local-runtime-contract';
import {
  CLOUD_COMPUTER_ACTION_CLASSES,
  MAX_DEVICE_STEP_IMAGE_BASE64_LENGTH,
  MAX_DEVICE_STEPS_PER_PAUSE,
  PLACES_RESULT_NOT_SAVED_TEXT,
  isPlacesContentTool,
} from '@agiworkforce/cloud-contracts';
import type { AgentEventEnvelope, AgentTaskState } from '@agiworkforce/types/protocol';
import { z } from 'zod';
import {
  toolApprovalActionHash,
  type ToolApprovalPausePoint,
} from '@/app/api/llm/v1/chat/completions/lib/tool-approval-action';
import { CLOUD_COMPUTER_SITE_MAX_LENGTH } from '@/lib/device-steps/cloud-computer-approval';
import { logger } from '@/lib/logger';
import { releaseManagedTurnSlotsOf } from '@/lib/managed-turn-slots';
import { OBSERVABILITY_ATTRIBUTE } from '@/lib/observability/attributes';
import { recordFailure } from '@/lib/observability/metrics';
import { withSpan } from '@/lib/observability/span';
import { COUNCIL_REQUEST_PREFIX } from '@/lib/council/run-id';
import { toIsoTimestamp } from '@/lib/server/iso-timestamps';
import { fingerprintRequestBody } from '@/lib/server/idempotency';
import { containsLikePattern, LIKE_ESCAPE_CLAUSE } from '@/lib/server/sql-like-pattern';
import { APPROVAL_CHECKPOINT_TTL_HOURS, DEVICE_CHECKPOINT_TTL_MINUTES } from './checkpoint-ttl';
import {
  notifyAgentRunEvent,
  trackAgentRunOutcome,
  type AgentRunNotice,
} from './agent-notification-service';
import {
  isChatReply,
  isPhoneChatReply,
  notifyChatReplyReady,
} from './chat-reply-notification-service';

export { APPROVAL_CHECKPOINT_TTL_HOURS, DEVICE_CHECKPOINT_TTL_MINUTES };

const TERMINAL_STATE_VALUES: string[] = [...TERMINAL_AGENT_TASK_STATES];

/**
 * Who is holding a run that has not ended. An executor-held run is one a worker
 * is expected to be driving, so a stall means the worker is gone and the run
 * must be swept. A human-held run is parked on a person and no worker polls it,
 * so a stop it is asked for has to be completed by whoever asked.
 *
 * Every non-terminal state belongs to exactly one of these two sets; adding a
 * state to the vocabulary without placing it here leaves runs that nothing ends.
 */
export const EXECUTOR_HELD_TASK_STATES: readonly AgentTaskState[] = Object.freeze([
  'queued',
  'planning',
  'running',
  'resuming',
]);

export const HUMAN_HELD_TASK_STATES: readonly AgentTaskState[] = Object.freeze([
  'awaiting_input',
  'awaiting_approval',
  'paused',
]);

const EXECUTOR_HELD_STATE_VALUES: string[] = [...EXECUTOR_HELD_TASK_STATES];
const OPEN_STATE_VALUES: string[] = [...EXECUTOR_HELD_TASK_STATES, ...HUMAN_HELD_TASK_STATES];

/**
 * A run the reader was told had ended stays ended. Every statement that parks a
 * run back into live work carries this, so a checkpoint written by an executor
 * that lost a race to the stall sweep cannot resurrect the run behind it. The
 * statement carries the terminal list as its third parameter, after the run and
 * the owner.
 */
const RUN_HAS_NOT_ENDED = 'state <> all($3::text[])';

interface CloudAgentRunRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  request_id: string;
  conversation_id: string | null;
  /** Absent on a read that does not select the column; null for a run no agent owns. */
  agent_id?: string | null;
  /** Joined by {@link listCloudAgentRuns} only; absent on every other read. */
  conversation_title?: string | null;
  /** Joined by {@link listCloudAgentRuns} only; absent on every other read. */
  conversation_preview?: string | null;
  origin_surface: string;
  work_mode: string;
  state: string;
  provider: string;
  model: string;
  last_event_sequence: number | string;
  cancellation_requested_at: string | Date | null;
  pause_requested_at?: string | Date | null;
  completed_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
  pending_approval_requested_at?: string | Date | null;
  pending_approval_tool_calls?: unknown;
  pending_approval_session_id?: string | null;
  pending_approval_turn_id?: string | null;
  pending_approval_completed_steps?: number | string | null;
  pending_input_requested_at?: string | Date | null;
  pending_input_tool_calls?: unknown;
  pending_input_requests?: unknown;
  pending_input_request_state?: unknown;
  pending_device_requested_at?: string | Date | null;
  pending_device_tool_calls?: unknown;
  pending_device_step?: unknown;
  settled_usage?: unknown;
  pending_steer?: unknown;
  /** Pre-update state, returned only by the two statements that move `state`. */
  previous_state?: string | null;
}

// A research run whose report was saved as completed was already announced by
// `notifyResearchReportSettled`. A run that stopped for plan approval, or whose
// report could not be saved, has no such report and keeps the run notice.
async function isResearchReportReady(
  db: DatabaseAdapter,
  run: CloudAgentRun,
  event: AgentRunNotice['event'],
): Promise<boolean> {
  if (event !== 'completed' || run.workMode !== 'research') return false;
  // Loaded on use: a static import closes a cycle through the research loop,
  // the tool loop and schedule-service back to this module, and the production
  // build then fails while schedule-service is still initializing.
  const { getResearchReportByRequestId } = await import('./research-report-service');
  const report = await getResearchReportByRequestId(db, {
    userId: run.userId,
    requestId: run.requestId,
  });
  return report?.status === 'completed';
}

/**
 * Delivering a notification must never break a run. Mirrors the isolation
 * `announceScheduleRun` in schedule-service.ts puts around the one other
 * push producer in the app.
 */
async function announceAgentRunEvent(
  db: DatabaseAdapter,
  notice: AgentRunNotice,
  run?: CloudAgentRun,
): Promise<void> {
  try {
    if (run && isPhoneChatReply(run, notice.event)) {
      trackAgentRunOutcome(notice);
      await notifyChatReplyReady(run);
      return;
    }
    if (run && isChatReply(run)) {
      trackAgentRunOutcome(notice);
      return;
    }
    if (run && (await isResearchReportReady(db, run, notice.event))) {
      trackAgentRunOutcome(notice);
      return;
    }
    await notifyAgentRunEvent(db, run ? { ...notice, workMode: run.workMode } : notice);
  } catch (error) {
    logger.warn({ error, runId: notice.runId }, 'Cloud agent run notification failed');
  }
}

/**
 * Terminal states worth telling the user about. `cancelled` is the user's own
 * doing, schedule notifications skip it for the same reason, and `archived`
 * is bookkeeping.
 */
const NOTIFIED_TERMINAL_EVENTS: Partial<Record<AgentTaskState, 'completed' | 'failed'>> = {
  ready_for_review: 'completed',
  completed: 'completed',
  failed: 'failed',
  partial: 'failed',
  timed_out: 'failed',
};

/**
 * Decides, from one statement's own before/after view of `cloud_agent_runs`,
 * whether this write is the one that carried a run into a terminal state.
 *
 * Two writers move a run's state: the event journal
 * ({@link appendCloudAgentEventsWithinTransaction}, which derives the state from
 * a `task-state-changed` envelope) and {@link transitionCloudAgentRun}. The
 * journal always writes first on the workflow path, the tool loop emits
 * `ready_for_review`/`failed` before the workflow settles, so a decision made
 * anywhere downstream of it can only ever see an already-terminal run. Both
 * writers therefore read the pre-update row in the same locked statement and
 * ask here; whichever one actually performs the transition owes the notice, and
 * the other sees a terminal `previousState` and stays silent.
 */
function terminalNoticeFor(input: {
  nextState: AgentTaskState | null | undefined;
  previousState: string | null;
  currentState: string;
}): 'completed' | 'failed' | null {
  if (!input.nextState) return null;
  const event = NOTIFIED_TERMINAL_EVENTS[input.nextState];
  if (!event) return null;
  // No pre-update state means we cannot prove this call is the transition, so
  // stay silent rather than notify twice.
  if (!input.previousState) return null;
  if (TERMINAL_AGENT_TASK_STATES.has(input.previousState as AgentTaskState)) return null;
  // An out-of-order envelope leaves the state where it was; only the write that
  // actually landed the terminal state owes the notice.
  if (input.currentState !== input.nextState) return null;
  return event;
}

function previousStateOf(row: CloudAgentRunRow | undefined): string | null {
  return typeof row?.previous_state === 'string' ? row.previous_state : null;
}

interface CloudAgentEventRow extends Record<string, unknown> {
  sequence: number | string;
  envelope: unknown;
  emitted_at: string | Date;
}

const CheckpointThinkingBlockSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('thinking'),
    thinking: z.string(),
    signature: z.string().optional(),
  }),
  z.object({
    type: z.literal('redacted_thinking'),
    data: z.string(),
  }),
]);

const CheckpointBlockOrderEntrySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('thinking'), index: z.number().int().nonnegative() }),
  z.object({
    type: z.literal('text'),
    start: z.number().int().nonnegative(),
    end: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal('tool_use'), id: z.string().min(1).max(256) }),
]);

const CheckpointMessageSchema = z
  .object({
    role: z.enum(['system', 'user', 'assistant', 'tool']),
    content: z.string(),
    tool_calls: z.array(z.unknown()).optional(),
    tool_call_id: z.string().optional(),
    __canonicalThinking: z.array(CheckpointThinkingBlockSchema).optional(),
    __canonicalBlockOrder: z.array(CheckpointBlockOrderEntrySchema).optional(),
    __retainedToolResultReference: z.string().uuid().optional(),
  })
  .passthrough();

/**
 * What of a run's messages a checkpoint may keep. A checkpoint is replayed to the model on resume
 * and held until the run settles, and a Places tool's result in it is the words the model read,
 * which hold names, addresses and ratings; Maps Platform terms let a store keep the place ID and
 * nothing else Places returns (WEB-PLACES-CONTENT-IN-AGENT-RUN-STORES-01). A `tool` message that
 * answers a Places tool call keeps the note in place of its text, and the model that resumes can
 * search again. The tool is found from the assistant message that made the call, the only place the
 * checkpoint records the name.
 */
export function checkpointMessagesForStorage(raw: unknown[]): CloudAgentCheckpointMessage[] {
  const messages = z.array(CheckpointMessageSchema).parse(raw);
  const placesCallIds = new Set<string>();
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    for (const call of message.tool_calls ?? []) {
      if (!call || typeof call !== 'object') continue;
      const { id, function: fn } = call as { id?: unknown; function?: { name?: unknown } };
      if (typeof id === 'string' && typeof fn?.name === 'string' && isPlacesContentTool(fn.name)) {
        placesCallIds.add(id);
      }
    }
  }
  if (placesCallIds.size === 0) return messages;
  return messages.map((message) =>
    message.role === 'tool' && message.tool_call_id && placesCallIds.has(message.tool_call_id)
      ? { ...message, content: PLACES_RESULT_NOT_SAVED_TEXT }
      : message,
  );
}

const PendingToolCallSchema = z.object({
  id: z.string().min(1).max(256),
  qualifiedName: z.string().min(1).max(512),
  args: z.record(z.string(), z.unknown()),
  approvalScopes: ToolApprovalReviewWireSchema.shape.approval_scopes
    .refine((scopes) => scopes.includes('once') && new Set(scopes).size === scopes.length)
    .optional(),
  permissionGeneration: z
    .string()
    .regex(/^\d{1,19}$/)
    .optional(),
  /** What the cloud computer's page read as when this step asked (`cloud-host-safety.ts`). */
  cloudComputerAction: z.enum(CLOUD_COMPUTER_ACTION_CLASSES).optional(),
  cloudComputerSite: z.string().min(1).max(CLOUD_COMPUTER_SITE_MAX_LENGTH).optional(),
});

const CheckpointStateSchema = z.enum(['pending', 'resuming', 'resolved', 'failed']);
const CheckpointKindSchema = z.enum(['approval', 'input', 'device', 'caller']);

const DeviceStepBindingSchema = z.object({
  deviceId: z.string().min(1).max(200),
  deviceName: z.string().min(1).max(200),
  steps: z
    .array(
      z.object({
        toolCallId: z.string().min(1).max(256),
        summary: z.string().min(1).max(400),
      }),
    )
    .min(1)
    .max(MAX_DEVICE_STEPS_PER_PAUSE),
});

const InputRequestsMapSchema = z.record(z.string(), z.record(z.string(), z.unknown()));
const RequestStateEntrySchema = z.object({
  requestState: z.string().optional(),
  round: z.number().int().nonnegative(),
});
const RequestStateMapSchema = z.record(z.string(), RequestStateEntrySchema);

function connectorIdFromQualifiedName(qualifiedName: string): string {
  const parts = qualifiedName.split('__');
  return parts[0] === 'mcp' && parts.length >= 3 && parts[1] ? parts[1] : qualifiedName;
}

interface CloudAgentApprovalCheckpointRow extends Record<string, unknown> {
  id: string;
  run_id: string;
  user_id: string;
  version: number | string;
  session_id: string;
  turn_id: string;
  next_event_sequence: number | string;
  completed_steps: number | string;
  request: unknown;
  messages: unknown;
  pending_tool_calls: unknown;
  state: string;
  checkpoint_kind?: string;
  input_requests?: unknown;
  request_state?: unknown;
  lease_token: string | null;
  lease_expires_at: string | Date | null;
  resolved_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

export type CloudAgentApprovalCheckpointState = z.infer<typeof CheckpointStateSchema>;
export type CloudAgentCheckpointMessage = z.infer<typeof CheckpointMessageSchema>;
export type CloudAgentPendingToolCall = z.infer<typeof PendingToolCallSchema>;

export interface CloudAgentApprovalCheckpoint {
  id: string;
  runId: string;
  userId: string;
  version: number;
  sessionId: string;
  turnId: string;
  nextEventSequence: number;
  completedSteps: number;
  request: Record<string, unknown>;
  messages: CloudAgentCheckpointMessage[];
  pendingToolCalls: CloudAgentPendingToolCall[];
  state: CloudAgentApprovalCheckpointState;
  leaseToken: string | null;
  leaseExpiresAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CloudAgentApprovalDecision {
  toolCallId: string;
  decision: 'approved' | 'rejected';
}

export interface ClaimedCloudAgentApprovalCheckpoint {
  checkpoint: CloudAgentApprovalCheckpoint;
  approvals: CloudAgentApprovalDecision[];
  leaseToken: string;
}

export type CloudAgentCheckpointKind = z.infer<typeof CheckpointKindSchema>;

export interface CloudAgentInputCheckpoint extends CloudAgentApprovalCheckpoint {
  /** UNTRUSTED remote input-request field definitions, keyed by tool call id. */
  inputRequests: Record<string, Record<string, unknown>>;
  /** Host-owned per-call continuation metadata, keyed by tool call id. */
  requestState: Record<string, { requestState?: string; round: number }>;
}

export interface CloudAgentInputResponse {
  toolCallId: string;
  inputResponses: Record<string, unknown>;
}

export interface CloudAgentInputResumption {
  toolCallId: string;
  inputResponses: Record<string, unknown>;
  requestState?: string;
  /** The attempt round to run next: the paused round plus one. */
  round: number;
}

export interface ClaimedCloudAgentInputCheckpoint {
  checkpoint: CloudAgentInputCheckpoint;
  resumptions: CloudAgentInputResumption[];
  leaseToken: string;
}

export interface SavedCloudAgentCallerCheckpoint {
  checkpoint: CloudAgentApprovalCheckpoint;
  events: AgentEventEnvelope[];
}

export interface ClaimedCloudAgentCallerCheckpoint {
  checkpoint: CloudAgentApprovalCheckpoint;
  resume: CallerToolResumeRequest;
  leaseToken: string;
}

export class CloudAgentCallerResultError extends Error {
  constructor(message = 'Tool results do not match the pending caller tools') {
    super(message);
    this.name = 'CloudAgentCallerResultError';
  }
}

export class CloudAgentInputResponseError extends Error {
  constructor(message = 'Input responses do not match the paused tool calls') {
    super(message);
    this.name = 'CloudAgentInputResponseError';
  }
}

export interface CloudAgentRunSnapshot {
  run: CloudAgentRun;
  events: AgentEventEnvelope[];
}

export interface CloudAgentRunCursor {
  updatedAt: string;
  id: string;
}

export interface CloudAgentRunList {
  runs: CloudAgentRun[];
  next: CloudAgentRunCursor | null;
}

export class CloudAgentRunNotFoundError extends Error {
  constructor() {
    super('Cloud agent run not found');
    this.name = 'CloudAgentRunNotFoundError';
  }
}

export class CloudAgentApprovalCheckpointNotFoundError extends Error {
  constructor() {
    super('Pending cloud agent approval checkpoint not found');
    this.name = 'CloudAgentApprovalCheckpointNotFoundError';
  }
}

export class CloudAgentApprovalCheckpointExpiredError extends Error {
  constructor(message = 'Cloud agent approval checkpoint has expired') {
    super(message);
    this.name = 'CloudAgentApprovalCheckpointExpiredError';
  }
}

export class CloudAgentApprovalDecisionError extends Error {
  constructor(message = 'Approval decisions do not match the pending tool calls') {
    super(message);
    this.name = 'CloudAgentApprovalDecisionError';
  }
}

export class CloudAgentApprovalCheckpointConflictError extends Error {
  constructor(message = 'Cloud agent approval checkpoint is already being resumed') {
    super(message);
    this.name = 'CloudAgentApprovalCheckpointConflictError';
  }
}

function checkpointLeaseSeconds(value: number | undefined): number {
  return Math.min(86_400, Math.max(60, Math.trunc(value ?? 900)));
}

const CONVERSATION_PREVIEW_LATERAL = `
  left join lateral (
    select left(
             btrim(regexp_replace(message.content, '\\s+', ' ', 'g')),
             ${MAX_CLOUD_AGENT_CONVERSATION_PREVIEW_LENGTH}
           ) as preview,
           message.content
      from public.web_messages message
     where message.conversation_id = conversations.id
       and message.deleted_at is null
       and message.role = 'user'
     order by message.created_at asc, message.id asc
     limit 1
  ) first_prompt on true`;

// The runs of one agent share its conversation, so the first prompt names none of them. Its own prompt is the person's
// latest message at or before the moment the run was admitted; the message is
// saved before the turn is sent.
const RUN_PROMPT_LATERAL = `
  left join lateral (
    select left(
             btrim(regexp_replace(message.content, '\\s+', ' ', 'g')),
             ${MAX_CLOUD_AGENT_CONVERSATION_PREVIEW_LENGTH}
           ) as preview
      from public.web_messages message
     where message.conversation_id = runs.conversation_id
       and message.deleted_at is null
       and message.role = 'user'
       and message.created_at <= runs.created_at + interval '1 second'
     order by message.created_at desc, message.id desc
     limit 1
  ) run_prompt on true`;

const PENDING_APPROVAL_LATERAL = `
  left join lateral (
    select checkpoint.created_at, checkpoint.pending_tool_calls,
           checkpoint.session_id, checkpoint.turn_id, checkpoint.completed_steps
      from public.cloud_agent_approval_checkpoints checkpoint
     where checkpoint.run_id = runs.id
       and checkpoint.user_id = runs.user_id
       and checkpoint.checkpoint_kind = 'approval'
       and checkpoint.state = 'pending'
       and checkpoint.created_at > now() - make_interval(hours => ${APPROVAL_CHECKPOINT_TTL_HOURS})
     order by checkpoint.version desc
     limit 1
  ) pending on true`;

const PENDING_APPROVAL_COLUMNS = `
  pending.created_at as pending_approval_requested_at,
  pending.pending_tool_calls as pending_approval_tool_calls,
  pending.session_id as pending_approval_session_id,
  pending.turn_id as pending_approval_turn_id,
  pending.completed_steps as pending_approval_completed_steps`;

const PENDING_INPUT_LATERAL = `
  left join lateral (
    select checkpoint.created_at, checkpoint.pending_tool_calls,
           checkpoint.input_requests, checkpoint.request_state
      from public.cloud_agent_approval_checkpoints checkpoint
     where checkpoint.run_id = runs.id
       and checkpoint.user_id = runs.user_id
       and checkpoint.checkpoint_kind = 'input'
       and checkpoint.state = 'pending'
       and checkpoint.created_at > now() - make_interval(hours => ${APPROVAL_CHECKPOINT_TTL_HOURS})
     order by checkpoint.version desc
     limit 1
  ) pending_input on true`;

const PENDING_INPUT_COLUMNS = `
  pending_input.created_at as pending_input_requested_at,
  pending_input.pending_tool_calls as pending_input_tool_calls,
  pending_input.input_requests as pending_input_requests,
  pending_input.request_state as pending_input_request_state`;

const PENDING_DEVICE_LATERAL = `
  left join lateral (
    select checkpoint.created_at, checkpoint.pending_tool_calls, checkpoint.device_step
      from public.cloud_agent_approval_checkpoints checkpoint
     where checkpoint.run_id = runs.id
       and checkpoint.user_id = runs.user_id
       and checkpoint.checkpoint_kind = 'device'
       and checkpoint.state = 'pending'
       and checkpoint.created_at > now() - make_interval(mins => ${DEVICE_CHECKPOINT_TTL_MINUTES})
     order by checkpoint.version desc
     limit 1
  ) pending_device on true`;

const PENDING_DEVICE_COLUMNS = `
  pending_device.created_at as pending_device_requested_at,
  pending_device.pending_tool_calls as pending_device_tool_calls,
  pending_device.device_step as pending_device_step`;

function mapPendingApproval(row: CloudAgentRunRow): CloudAgentRun['pendingApproval'] {
  const requestedAt = toIsoTimestamp(row.pending_approval_requested_at ?? null);
  if (!requestedAt) return undefined;
  const parsed = z
    .array(PendingToolCallSchema)
    .min(1)
    .max(32)
    .safeParse(row.pending_approval_tool_calls);
  if (!parsed.success) return undefined;
  const pause = pausePointOf(row);
  return {
    requestedAt,
    toolCalls: parsed.data.map((call) => ({
      toolCallId: call.id,
      name: call.qualifiedName,
      argsPreview: JSON.stringify(call.args).slice(
        0,
        MAX_CLOUD_AGENT_PENDING_APPROVAL_ARGS_PREVIEW_LENGTH,
      ),
      // The hash names this exact call; an approval of an agent-bound run sends it back.
      ...(pause ? { actionHash: toolApprovalActionHash(pause, call) } : {}),
    })),
  };
}

function pausePointOf(row: CloudAgentRunRow): ToolApprovalPausePoint | undefined {
  const parsed = z
    .object({
      sessionId: z.string().min(1),
      turnId: z.string().min(1),
      completedSteps: z.coerce.number().int().nonnegative(),
    })
    .safeParse({
      sessionId: row.pending_approval_session_id,
      turnId: row.pending_approval_turn_id,
      completedSteps: row.pending_approval_completed_steps,
    });
  return parsed.success ? parsed.data : undefined;
}

function mapPendingInput(row: CloudAgentRunRow): CloudAgentRun['pendingInput'] {
  const requestedAt = toIsoTimestamp(row.pending_input_requested_at ?? null);
  if (!requestedAt) return undefined;
  const calls = z
    .array(PendingToolCallSchema)
    .min(1)
    .max(32)
    .safeParse(row.pending_input_tool_calls);
  if (!calls.success) return undefined;
  const requests = InputRequestsMapSchema.safeParse(row.pending_input_requests ?? {});
  const stateMap = RequestStateMapSchema.safeParse(row.pending_input_request_state ?? {});
  if (!requests.success || !stateMap.success) return undefined;
  return {
    requestedAt,
    toolCalls: calls.data.map((call) => ({
      toolCallId: call.id,
      name: call.qualifiedName,
      connectorId: connectorIdFromQualifiedName(call.qualifiedName),
      round: stateMap.data[call.id]?.round ?? 0,
      inputRequests: requests.data[call.id] ?? {},
    })),
  };
}

function mapPendingDeviceStep(row: CloudAgentRunRow): CloudAgentRun['pendingDeviceStep'] {
  const requestedAt = toIsoTimestamp(row.pending_device_requested_at ?? null);
  if (!requestedAt) return undefined;
  const calls = z
    .array(PendingToolCallSchema)
    .min(1)
    .max(MAX_DEVICE_STEPS_PER_PAUSE)
    .safeParse(row.pending_device_tool_calls);
  const binding = DeviceStepBindingSchema.safeParse(row.pending_device_step);
  if (!calls.success || !binding.success) return undefined;
  const summaries = new Map(binding.data.steps.map((step) => [step.toolCallId, step.summary]));
  const steps = calls.data.flatMap((call) => {
    const summary = summaries.get(call.id);
    return summary ? [{ toolCallId: call.id, name: call.qualifiedName, summary }] : [];
  });
  if (steps.length === 0) return undefined;
  return {
    requestedAt,
    deviceId: binding.data.deviceId,
    deviceName: binding.data.deviceName,
    steps,
  };
}

const SettledUsageEntrySchema = z.object({
  providerCalls: z.number().int().min(0),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  reasoningTokens: z.number().int().min(0),
  costCents: z.number().int().min(0).nullable(),
  funding: z.enum(['plan', 'credits']).optional(),
  settledAt: z.string().datetime(),
});

export type CloudAgentRunSettledUsage = z.infer<typeof SettledUsageEntrySchema>;

function mapSettledUsage(row: CloudAgentRunRow): CloudAgentRun['usage'] {
  const parsed = z.record(z.string(), SettledUsageEntrySchema).safeParse(row.settled_usage ?? {});
  if (!parsed.success) return undefined;
  const entries = Object.values(parsed.data);
  if (entries.length === 0) return undefined;
  // A cost is stated in credits only where bought or given credits paid; an
  // entry the plan paid for, or that predates the funding mark, states none.
  const charged = entries.filter(
    (entry) => entry.costCents !== null && entry.funding === 'credits',
  );
  // An entry with a cost and no mark was settled by a managed allowance before
  // the mark existed, and was the plan's unless it said otherwise.
  const planPaid =
    charged.length === 0 &&
    entries.some(
      (entry) =>
        entry.funding === 'plan' || (entry.funding === undefined && entry.costCents !== null),
    );
  return {
    providerCalls: entries.reduce((total, entry) => total + entry.providerCalls, 0),
    inputTokens: entries.reduce((total, entry) => total + entry.inputTokens, 0),
    outputTokens: entries.reduce((total, entry) => total + entry.outputTokens, 0),
    reasoningTokens: entries.reduce((total, entry) => total + entry.reasoningTokens, 0),
    costCents:
      charged.length === 0
        ? null
        : charged.reduce((total, entry) => total + (entry.costCents ?? 0), 0),
    ...(charged.length > 0
      ? { funding: 'credits' as const }
      : planPaid
        ? { funding: 'plan' as const }
        : {}),
    settledAt: entries.reduce(
      (latest, entry) => (entry.settledAt > latest ? entry.settledAt : latest),
      entries[0]!.settledAt,
    ),
  };
}

const StoredSteerSchema = z.object({
  id: z.string(),
  text: z.string(),
  queued_at: z.string(),
});

function mapPendingSteers(value: unknown): CloudAgentRunSteer[] {
  const stored = z.array(z.unknown()).safeParse(value);
  if (!stored.success) return [];
  return stored.data.flatMap((entry) => {
    const parsedEntry = StoredSteerSchema.safeParse(entry);
    if (!parsedEntry.success) return [];
    const queuedAt = new Date(parsedEntry.data.queued_at);
    if (Number.isNaN(queuedAt.getTime())) return [];
    const steer = CloudAgentRunSteerSchema.safeParse({
      id: parsedEntry.data.id,
      text: parsedEntry.data.text,
      queuedAt: queuedAt.toISOString(),
    });
    return steer.success ? [steer.data] : [];
  });
}

function workStateOf(
  row: CloudAgentRunRow,
  pendingApproval: CloudAgentRun['pendingApproval'],
): AgentTaskState {
  const stored = AgentTaskStateSchema.parse(row.state);
  return stored === 'awaiting_input' && pendingApproval ? 'awaiting_approval' : stored;
}

function mapRun(row: CloudAgentRunRow): CloudAgentRun {
  const pendingApproval = mapPendingApproval(row);
  const pendingInput = mapPendingInput(row);
  const pendingDeviceStep = mapPendingDeviceStep(row);
  const usage = mapSettledUsage(row);
  const pendingSteers = mapPendingSteers(row.pending_steer).slice(
    0,
    MAX_CLOUD_AGENT_PENDING_STEERS,
  );
  const workState = workStateOf(row, pendingApproval);
  return CloudAgentRunSchema.parse({
    ...(pendingApproval ? { pendingApproval } : {}),
    ...(pendingInput ? { pendingInput } : {}),
    ...(pendingDeviceStep ? { pendingDeviceStep } : {}),
    ...(pendingSteers.length > 0 ? { pendingSteers } : {}),
    ...(usage ? { usage } : {}),
    id: row.id,
    userId: row.user_id,
    requestId: row.request_id,
    conversationId: row.conversation_id,
    ...(row.agent_id !== undefined ? { agentId: row.agent_id } : {}),
    ...(row.conversation_title ? { conversationTitle: row.conversation_title } : {}),
    ...(row.conversation_preview ? { conversationPreview: row.conversation_preview } : {}),
    originSurface: row.origin_surface,
    workMode: row.work_mode,
    state: legacyAgentTaskState(workState),
    workState,
    provider: row.provider,
    model: row.model,
    lastEventSequence: Number(row.last_event_sequence),
    cancellationRequestedAt: toIsoTimestamp(row.cancellation_requested_at),
    pauseRequestedAt: toIsoTimestamp(row.pause_requested_at ?? null),
    completedAt: toIsoTimestamp(row.completed_at),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
    staleForMs: staleForMs(row.updated_at),
  });
}

function staleForMs(updatedAt: string | Date): number {
  const touchedAtMs =
    updatedAt instanceof Date ? updatedAt.getTime() : new Date(updatedAt).getTime();
  if (!Number.isFinite(touchedAtMs)) return 0;
  return Math.max(0, Date.now() - touchedAtMs);
}

function requireRun(rows: CloudAgentRunRow[]): CloudAgentRun {
  const row = rows[0];
  if (!row) throw new CloudAgentRunNotFoundError();
  return mapRun(row);
}

function mapApprovalCheckpoint(row: CloudAgentApprovalCheckpointRow): CloudAgentApprovalCheckpoint {
  const request = z.record(z.string(), z.unknown()).parse(row.request);
  return {
    id: z.string().uuid().parse(row.id),
    runId: z.string().uuid().parse(row.run_id),
    userId: z.string().min(1).parse(row.user_id),
    version: z.coerce.number().int().positive().parse(row.version),
    sessionId: z.string().min(1).parse(row.session_id),
    turnId: z.string().min(1).parse(row.turn_id),
    nextEventSequence: z.coerce.number().int().nonnegative().parse(row.next_event_sequence),
    completedSteps: z.coerce.number().int().nonnegative().parse(row.completed_steps),
    request,
    messages: z.array(CheckpointMessageSchema).parse(row.messages),
    pendingToolCalls: z
      .array(PendingToolCallSchema)
      .min(row.checkpoint_kind === 'pause' ? 0 : 1)
      .max(32)
      .parse(row.pending_tool_calls),
    state: CheckpointStateSchema.parse(row.state),
    leaseToken: z.string().uuid().nullable().parse(row.lease_token),
    leaseExpiresAt: z.string().datetime().nullable().parse(toIsoTimestamp(row.lease_expires_at)),
    resolvedAt: z.string().datetime().nullable().parse(toIsoTimestamp(row.resolved_at)),
    createdAt: z.string().datetime().parse(toIsoTimestamp(row.created_at)),
    updatedAt: z.string().datetime().parse(toIsoTimestamp(row.updated_at)),
  };
}

function requireApprovalCheckpoint(
  rows: CloudAgentApprovalCheckpointRow[],
  error: Error = new CloudAgentApprovalCheckpointNotFoundError(),
): CloudAgentApprovalCheckpoint {
  const row = rows[0];
  if (!row) throw error;
  return mapApprovalCheckpoint(row);
}

export async function createCloudAgentRun(
  db: DatabaseAdapter,
  input: {
    userId: string;
    requestId: string;
    conversationId?: string;
    originSurface: CloudAgentOriginSurface;
    workMode: CloudAgentWorkMode;
    provider: string;
    model: string;
    /**
     * The agent whose thread the run starts in. Set here and never again: no
     * statement rewrites it, and a replay of the same request keeps the first
     * binding. Stored only when the person can see that agent.
     */
    agentId?: string | null;
  },
): Promise<CloudAgentRun> {
  const agentId = z.string().uuid().nullish().parse(input.agentId) ?? null;
  const rows = await db.query<CloudAgentRunRow>(
    `with inserted as (
       insert into public.cloud_agent_runs (
         user_id, request_id, conversation_id, origin_surface, work_mode, state, provider, model,
         agent_id
       ) values (
         $1, $2, $3, $4, $5, 'running', $6, $7,
         (select id from public.user_agents where id = $8::uuid)
       )
       on conflict (user_id, request_id) do nothing
       returning *
     )
     select * from inserted
     union all
     select * from public.cloud_agent_runs
      where user_id = $1 and request_id = $2 and not exists (select 1 from inserted)
     limit 1`,
    [
      input.userId,
      input.requestId,
      input.conversationId ?? null,
      input.originSurface,
      input.workMode,
      input.provider,
      input.model,
      agentId,
    ],
  );
  return requireRun(rows);
}

/**
 * The turn that is answering in a chat now, if one is. A council is not one: it
 * writes into a message of its own, so the chat goes on beside it. Another
 * council would not, and asks with `councilsToo`.
 */
export async function findActiveCloudAgentRunForConversation(
  db: DatabaseAdapter,
  input: {
    userId: string;
    conversationId: string;
    excludeRequestId?: string;
    councilsToo?: boolean;
  },
): Promise<CloudAgentRun | null> {
  const rows = await db.query<CloudAgentRunRow>(
    `select * from public.cloud_agent_runs
        where user_id = $1
          and conversation_id = $2
          and state = any($4::text[])
          and cancellation_requested_at is null
          and ($3::text is null or request_id <> $3)
          ${input.councilsToo ? '' : `and not starts_with(request_id, '${COUNCIL_REQUEST_PREFIX}')`}
        order by created_at asc
        limit 1`,
    [
      input.userId,
      input.conversationId,
      input.excludeRequestId ?? null,
      EXECUTOR_HELD_STATE_VALUES,
    ],
  );
  const row = rows[0];
  return row ? mapRun(row) : null;
}

export async function appendCloudAgentEvent(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; envelope: AgentEventEnvelope },
): Promise<CloudAgentRun> {
  return appendCloudAgentEvents(db, {
    userId: input.userId,
    runId: input.runId,
    envelopes: [input.envelope],
  });
}

/**
 * Journal a whole batch of envelopes in ONE transaction.
 *
 * The streaming paths emit a `text-delta` envelope per provider SSE line, and
 * journalling each one on its own cost a full RLS transaction, connect,
 * `BEGIN; SET LOCAL ROLE app_rls`, `set_config`, INSERT, locked UPDATE, COMMIT,
 * release, roughly six round trips per token, on the critical path of the
 * stream, holding one of the pool's clients throughout. Callers coalesce the
 * deltas (see `createCloudAgentEventJournal`) and land them here as a single
 * multi-row INSERT plus one run-row update, which is what keeps a long answer
 * from issuing thousands of serialized transactions against a pool of tens.
 */
export async function appendCloudAgentEvents(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; envelopes: readonly AgentEventEnvelope[] },
): Promise<CloudAgentRun> {
  const envelopes = input.envelopes.map((envelope) => AgentEventEnvelopeSchema.parse(envelope));
  if (envelopes.length === 0) {
    return requireRun(
      await db.query<CloudAgentRunRow>(
        `select * from public.cloud_agent_runs where id = $1 and user_id = $2 limit 1`,
        [input.runId, input.userId],
      ),
    );
  }

  const { run, notice } = await db.transaction((tx) =>
    appendCloudAgentEventsWithinTransaction(tx, {
      userId: input.userId,
      runId: input.runId,
      envelopes,
    }),
  );

  // Announced after the commit, never inside it: a rolled-back journal write
  // must not leave a push behind, and a push must not hold a transaction open.
  if (notice) {
    await announceAgentRunEvent(
      db,
      { userId: input.userId, runId: input.runId, event: notice },
      run,
    );
  }
  return run;
}

interface AppendedCloudAgentEvent {
  run: CloudAgentRun;
  /** Set only when this append is the write that made the run terminal. */
  notice: 'completed' | 'failed' | null;
}

const EVENT_INSERT_COLUMNS_PER_ROW = 4;

/** `run_id` and `user_id` are shared by every tuple in the multi-row insert. */
const FIXED_EVENT_INSERT_PARAMS = 2;

function buildEventInsertValues(envelopes: readonly AgentEventEnvelope[]): {
  tuples: string;
  params: unknown[];
} {
  const tuples: string[] = [];
  const params: unknown[] = [];
  for (const [index, envelope] of envelopes.entries()) {
    const base = FIXED_EVENT_INSERT_PARAMS + index * EVENT_INSERT_COLUMNS_PER_ROW;
    tuples.push(
      `($1, $2, $${base + 1}, to_timestamp($${base + 2}::double precision / 1000.0), $${base + 3}, $${base + 4}::jsonb)`,
    );
    params.push(envelope.sequence, envelope.emittedAtMs, envelope.event.type, envelope);
  }
  return { tuples: tuples.join(', '), params };
}

async function appendCloudAgentEventsWithinTransaction(
  tx: DatabaseAdapter,
  input: { userId: string; runId: string; envelopes: readonly AgentEventEnvelope[] },
): Promise<AppendedCloudAgentEvent> {
  const { tuples, params } = buildEventInsertValues(input.envelopes);

  const inserted = await tx.query<{ sequence: number | string }>(
    `insert into public.cloud_agent_events (
         run_id, user_id, sequence, emitted_at, event_type, envelope
       ) values ${tuples}
       on conflict (run_id, sequence) do nothing
       returning sequence`,
    [input.runId, input.userId, ...params],
  );

  // A replayed envelope loses the `(run_id, sequence)` race and never reaches
  // the state update, so a retried workflow step cannot re-announce a terminal
  // it already announced. The event row is the persisted de-duplication marker.
  if (inserted.length === 0) {
    return {
      run: requireRun(
        await tx.query<CloudAgentRunRow>(
          `select * from public.cloud_agent_runs where id = $1 and user_id = $2 limit 1`,
          [input.runId, input.userId],
        ),
      ),
      notice: null,
    };
  }

  const persisted = new Set(inserted.map((row) => Number(row.sequence)));
  const highestSequence = input.envelopes.reduce(
    (highest, envelope) => Math.max(highest, envelope.sequence),
    0,
  );
  // Only a `task-state-changed` envelope that actually landed may move the run,
  // and when several are batched the last one wins, the batch is ordered.
  const stateEnvelope = [...input.envelopes]
    .reverse()
    .find(
      (envelope) =>
        envelope.event.type === 'task-state-changed' && persisted.has(envelope.sequence),
    );
  const nextState =
    stateEnvelope?.event.type === 'task-state-changed' ? stateEnvelope.event.state : undefined;

  // `previous` locks the row and reads its committed pre-update snapshot, so
  // concurrent appends serialise and only the first sees a non-terminal state.
  // A run that has ended stays ended: a straggling envelope from an executor
  // that lost the race cannot restart work the reader was told was over.
  const rows = await tx.query<CloudAgentRunRow>(
    `with previous as (
          select id, state from public.cloud_agent_runs
           where id = $1 and user_id = $2
           for update
        )
        update public.cloud_agent_runs as runs
          set last_event_sequence = greatest(runs.last_event_sequence, $3::bigint),
              state = case
                when $4::text is null then runs.state
                when $5::bigint < runs.last_event_sequence then runs.state
                when runs.state = any($6::text[]) and $4::text <> all($6::text[]) then runs.state
                else $4::text
              end,
              completed_at = case
                when runs.state = any($6::text[]) then coalesce(runs.completed_at, now())
                when $4::text is null then runs.completed_at
                when $5::bigint < runs.last_event_sequence then runs.completed_at
                when $4::text = any($6::text[]) then coalesce(runs.completed_at, now())
                else null
              end,
              updated_at = now()
        from previous
        where runs.id = previous.id and runs.user_id = $2
        returning runs.*, previous.state as previous_state`,
    [
      input.runId,
      input.userId,
      highestSequence,
      nextState ?? null,
      stateEnvelope?.sequence ?? highestSequence,
      TERMINAL_STATE_VALUES,
    ],
  );
  const run = requireRun(rows);
  return {
    run,
    notice: terminalNoticeFor({
      nextState,
      previousState: previousStateOf(rows[0]),
      currentState: run.state,
    }),
  };
}

export async function transitionCloudAgentRun(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; state: AgentTaskState },
): Promise<CloudAgentRun> {
  // The `previous` CTE locks the row and reads its pre-update snapshot, so a
  // repeated transition into the same terminal state, and, on the workflow
  // path, a settle that follows a journal write that already moved the run,
  // notifies at most once. A settle only knows the coarse outcome, so a run the
  // journal already moved to a finer terminal state reading as that outcome
  // keeps the finer one.
  const finerTerminalStates = agentTaskStatesReadAs(input.state).filter(
    (state) => state !== input.state && TERMINAL_AGENT_TASK_STATES.has(state),
  );
  const rows = await db.query<CloudAgentRunRow>(
    `with previous as (
        select id, state from public.cloud_agent_runs
         where id = $1 and user_id = $2
         for update
      )
      update public.cloud_agent_runs as runs
        set state = case
              when runs.state = any($5::text[]) then runs.state
              when runs.state = any($4::text[]) and $3 <> all($4::text[]) then runs.state
              else $3
            end,
            completed_at = case
              when runs.state = any($4::text[]) then coalesce(runs.completed_at, now())
              when $3 = any($4::text[]) then coalesce(runs.completed_at, now())
              else null
            end,
            pause_requested_at = case
              when $3 = any($4::text[]) then null
              else runs.pause_requested_at
            end,
            updated_at = now()
      from previous
      where runs.id = previous.id and runs.user_id = $2
      returning runs.*, previous.state as previous_state`,
    [input.runId, input.userId, input.state, TERMINAL_STATE_VALUES, finerTerminalStates],
  );
  const run = requireRun(rows);

  const notice = terminalNoticeFor({
    nextState: input.state,
    previousState: previousStateOf(rows[0]),
    currentState: rows[0]?.state ?? input.state,
  });
  if (notice) {
    await announceAgentRunEvent(
      db,
      { userId: input.userId, runId: input.runId, event: notice },
      run,
    );
  }
  return run;
}

export const ARCHIVABLE_TASK_STATES: ReadonlySet<AgentTaskState> = new Set<AgentTaskState>([
  'ready_for_review',
  'completed',
  'partial',
  'failed',
  'timed_out',
  'cancelled',
]);

export class CloudAgentRunNotArchivableError extends Error {
  constructor(readonly state: string) {
    super(`A ${state} task cannot be archived`);
    this.name = 'CloudAgentRunNotArchivableError';
  }
}

export class CloudAgentRunRestoreStateUnknownError extends Error {
  constructor() {
    super('This task has no recorded state to restore');
    this.name = 'CloudAgentRunRestoreStateUnknownError';
  }
}

async function readRunState(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<CloudAgentRunRow> {
  const rows = await db.query<CloudAgentRunRow>(
    `select * from public.cloud_agent_runs where id = $1 and user_id = $2 limit 1`,
    [input.runId, input.userId],
  );
  const row = rows[0];
  if (!row) throw new CloudAgentRunNotFoundError();
  return row;
}

/**
 * Archiving is a shelf, not a delete: only a run that has stopped can go on it,
 * and the run keeps every event it produced.
 */
export async function archiveCloudAgentRun(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<CloudAgentRun> {
  const row = await readRunState(db, input);
  if (row.state === 'archived') return mapRun(row);
  if (!ARCHIVABLE_TASK_STATES.has(row.state as AgentTaskState)) {
    throw new CloudAgentRunNotArchivableError(row.state);
  }
  return transitionCloudAgentRun(db, { ...input, state: 'archived' });
}

/**
 * The journal is the only record of what a run was before it was shelved, so
 * restoring reads the last state it announced rather than guessing a terminal
 * one. A run whose journal cannot say is left archived and says so.
 */
export async function unarchiveCloudAgentRun(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<CloudAgentRun> {
  const row = await readRunState(db, input);
  if (row.state !== 'archived') return mapRun(row);

  const restored = await db.query<{ state: string | null }>(
    `select envelope -> 'event' ->> 'state' as state
       from public.cloud_agent_events
      where run_id = $1
        and user_id = $2
        and event_type = 'task-state-changed'
        and envelope -> 'event' ->> 'state' is not null
        and envelope -> 'event' ->> 'state' <> 'archived'
      order by sequence desc
      limit 1`,
    [input.runId, input.userId],
  );
  const previous = restored[0]?.state;
  if (!previous || !ARCHIVABLE_TASK_STATES.has(previous as AgentTaskState)) {
    throw new CloudAgentRunRestoreStateUnknownError();
  }
  return transitionCloudAgentRun(db, { ...input, state: previous as AgentTaskState });
}

export async function recordCloudAgentRunSettledUsage(
  db: DatabaseAdapter,
  input: {
    userId: string;
    runId: string;
    billingIdempotencyKey: string;
    usage: {
      providerCalls: number;
      inputTokens: number;
      outputTokens: number;
      reasoningTokens: number;
      costCents: number | null;
      /** Whether bought or given credits paid; absent for the free allowance. */
      fundedByCredits?: boolean;
    };
  },
): Promise<CloudAgentRun | null> {
  const billingIdempotencyKey = z.string().min(8).max(128).parse(input.billingIdempotencyKey);
  const counter = z.coerce.number().int().nonnegative().safe();
  const entry: CloudAgentRunUsage = SettledUsageEntrySchema.parse({
    providerCalls: counter.parse(input.usage.providerCalls),
    inputTokens: counter.parse(input.usage.inputTokens),
    outputTokens: counter.parse(input.usage.outputTokens),
    reasoningTokens: counter.parse(input.usage.reasoningTokens),
    costCents: input.usage.costCents === null ? null : counter.parse(input.usage.costCents),
    ...(input.usage.fundedByCredits === undefined
      ? {}
      : { funding: input.usage.fundedByCredits ? ('credits' as const) : ('plan' as const) }),
    settledAt: new Date().toISOString(),
  });
  const rows = await db.query<CloudAgentRunRow>(
    `update public.cloud_agent_runs
        set settled_usage = settled_usage || jsonb_build_object($3::text, $4::jsonb),
            updated_at = now()
      where id = $1 and user_id = $2
      returning *`,
    [input.runId, input.userId, billingIdempotencyKey, entry],
  );
  const row = rows[0];
  return row ? mapRun(row) : null;
}

export async function requestCloudAgentRunCancellation(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<CloudAgentRun> {
  const rows = await db.query<CloudAgentRunRow>(
    `update public.cloud_agent_runs
        set cancellation_requested_at = coalesce(cancellation_requested_at, now()),
            updated_at = now()
      where id = $1 and user_id = $2
      returning *`,
    [input.runId, input.userId],
  );
  const run = requireRun(rows);
  await releaseManagedTurnSlotsOf(input.userId, [run.requestId, run.id]);
  // Connector calls this run handed to a server as background tasks stop with
  // it. Loaded on demand: the task runtime reaches the connector client, which
  // this service must not import at module load.
  const organizationId = rows[0]?.['organization_id'];
  const { cancelMcpBackgroundTasksQuietly } =
    await import('@/lib/connectors/mcp-background-task-jobs');
  await cancelMcpBackgroundTasksQuietly(
    {
      userId: input.userId,
      organizationId: typeof organizationId === 'string' ? organizationId : null,
    },
    { runId: input.runId },
    { immediate: true },
  );
  return run;
}

export async function isCloudAgentRunCancellationRequested(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<boolean> {
  const rows = await db.query<{ cancellation_requested: boolean }>(
    `select cancellation_requested_at is not null as cancellation_requested
       from public.cloud_agent_runs
      where id = $1 and user_id = $2
      limit 1`,
    [input.runId, input.userId],
  );
  const row = rows[0];
  if (!row) throw new CloudAgentRunNotFoundError();
  return row.cancellation_requested;
}

export type CloudAgentWorkflowStop = 'cancelled' | 'superseded';

/**
 * Why a durable step must stop, or null: the user asked to stop the run, or
 * the run was handed to the request-scoped transport and this workflow no
 * longer owns it.
 */
export async function cloudAgentWorkflowStopRequested(
  db: DatabaseAdapter,
  input: {
    userId: string;
    organizationId: string | null;
    runId: string;
    workflowRunId: string | null;
  },
): Promise<CloudAgentWorkflowStop | null> {
  const rows = await db.query<{ cancellation_requested: boolean; superseded: boolean }>(
    `select cancellation_requested_at is not null as cancellation_requested,
            ($3::text is not null and superseded_workflow_run_id = $3) as superseded
       from public.cloud_agent_runs
      where id = $1 and user_id = $2 and organization_id is not distinct from $4::uuid
      limit 1`,
    [input.runId, input.userId, input.workflowRunId, input.organizationId],
  );
  const row = rows[0];
  if (!row) throw new CloudAgentRunNotFoundError();
  if (row.superseded) return 'superseded';
  return row.cancellation_requested ? 'cancelled' : null;
}

function withLegacyTaskStates(envelope: AgentEventEnvelope): AgentEventEnvelope {
  if (envelope.event.type !== 'task-state-changed') return envelope;
  const { previousState, ...event } = envelope.event;
  return {
    ...envelope,
    event: {
      ...event,
      state: legacyAgentTaskState(event.state),
      ...(previousState ? { previousState: legacyAgentTaskState(previousState) } : {}),
    },
  };
}

export async function getCloudAgentRun(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; afterSequence?: number; limit?: number },
): Promise<CloudAgentRunSnapshot | null> {
  const runRows = await db.query<CloudAgentRunRow>(
    `select runs.*, ${PENDING_APPROVAL_COLUMNS}, ${PENDING_INPUT_COLUMNS}, ${PENDING_DEVICE_COLUMNS}
       from public.cloud_agent_runs runs
       ${PENDING_APPROVAL_LATERAL}
       ${PENDING_INPUT_LATERAL}
       ${PENDING_DEVICE_LATERAL}
      where runs.id = $1 and runs.user_id = $2
      limit 1`,
    [input.runId, input.userId],
  );
  const runRow = runRows[0];
  if (!runRow) return null;

  const afterSequence = Math.max(-1, Math.trunc(input.afterSequence ?? -1));
  const limit = Math.min(500, Math.max(1, Math.trunc(input.limit ?? 100)));
  const eventRows = await db.query<CloudAgentEventRow>(
    `select sequence, envelope, emitted_at
       from public.cloud_agent_events
      where run_id = $1 and user_id = $2 and sequence > $3
      order by sequence asc
      limit $4`,
    [input.runId, input.userId, afterSequence, limit],
  );
  const events = eventRows.map((row) =>
    withLegacyTaskStates(AgentEventEnvelopeSchema.parse(row.envelope)),
  );
  return { run: mapRun(runRow), events };
}

const RUN_TEXT_MATCH_PREDICATE = `and (conversations.title ilike $10 ${LIKE_ESCAPE_CLAUSE}
          or first_prompt.content ilike $10 ${LIKE_ESCAPE_CLAUSE})`;

/** Numbered after the text parameter when there is one, so the two stay independent. */
function runAgentPredicate(parameter: number): string {
  return `and runs.agent_id = $${parameter}::uuid`;
}

export async function listCloudAgentRuns(
  db: DatabaseAdapter,
  input: {
    userId: string;
    states: AgentTaskState[];
    requestId?: string;
    before?: CloudAgentRunCursor;
    limit?: number;
    /** Restrict to runs started in these work modes. Omit for every mode. */
    workModes?: readonly CloudWorkMode[];
    /**
     * Restrict to runs whose conversation belongs to this project (WEBA-24).
     * A run stores no project of its own; the association is the conversation's,
     * so a chat moved between projects moves its runs with it.
     */
    projectId?: string;
    /** Keep runs whose conversation title or first prompt contains this text, ignoring case. */
    text?: string;
    /** Restrict to runs bound to this agent. The caller's own runs only, like every other read. */
    agentId?: string;
  },
): Promise<CloudAgentRunList> {
  const requestedStates = z
    .array(AgentTaskStateSchema)
    .min(1)
    .max(AgentTaskStateSchema.options.length)
    .parse(input.states);
  const states = [...new Set(requestedStates.flatMap(agentTaskStatesReadAs))];
  const requestId = ManagedCloudAgentRunRequestIdSchema.optional().parse(input.requestId);
  const before = input.before
    ? z.object({ updatedAt: z.string().datetime(), id: z.string().uuid() }).parse(input.before)
    : null;
  const limit = Math.min(100, Math.max(1, Math.trunc(input.limit ?? 25)));
  const workModes = input.workModes?.length ? [...input.workModes] : null;
  const projectId = input.projectId ? z.string().uuid().parse(input.projectId) : null;
  const text =
    input.text === undefined ? null : ManagedCloudAgentRunSearchTextSchema.parse(input.text);
  const agentId = input.agentId === undefined ? null : z.string().uuid().parse(input.agentId);
  const agentParameter = text === null ? 10 : 11;
  // A task listing shows one row per conversation. Work writes a run for the
  // planning turn and another when the plan is started, and each follow-up
  // turn adds one more, so a finished run is left out once a later run in
  // the same mode exists for its conversation. A run that is still active is
  // kept so it can still be stopped or answered. A request id lookup names
  // one run and is never collapsed.
  // The conversation title is the only human name a run has: the runs table
  // stores none, so a list of them is otherwise headed by its work mode and
  // every agiwork row reads identically. Left-joined because a run may have no
  // conversation, and the row is dropped when the conversation is.
  const rows = await db.query<CloudAgentRunRow>(
    `select runs.*, conversations.title as conversation_title,
            ${agentId === null ? 'first_prompt.preview' : 'coalesce(run_prompt.preview, first_prompt.preview)'} as conversation_preview,
            ${PENDING_APPROVAL_COLUMNS}, ${PENDING_INPUT_COLUMNS}, ${PENDING_DEVICE_COLUMNS}
       from public.cloud_agent_runs runs
       left join public.web_conversations conversations
         on conversations.id = runs.conversation_id
        and conversations.deleted_at is null
       ${CONVERSATION_PREVIEW_LATERAL}
       ${agentId === null ? '' : RUN_PROMPT_LATERAL}
       ${PENDING_APPROVAL_LATERAL}
       ${PENDING_INPUT_LATERAL}
       ${PENDING_DEVICE_LATERAL}
      where runs.user_id = $1
        and runs.state = any($2::text[])
        and ($3::text is null or runs.request_id = $3)
        and ($4::timestamptz is null or (runs.updated_at, runs.id) < ($4::timestamptz, $5::uuid))
        and ($7::text[] is null or runs.work_mode = any($7::text[]))
        and ($8::text is null or conversations.project_id = $8::text)
        and (
          $3::text is not null
          or $7::text[] is null
          or runs.conversation_id is null
          or runs.state <> all($9::text[])
          or not exists (
            select 1 from public.cloud_agent_runs later_run
             where later_run.user_id = runs.user_id
               and later_run.conversation_id = runs.conversation_id
               and later_run.work_mode = any($7::text[])
               and (later_run.created_at, later_run.id) > (runs.created_at, runs.id)
          )
        )
        ${text === null ? '' : RUN_TEXT_MATCH_PREDICATE}
        ${agentId === null ? '' : runAgentPredicate(agentParameter)}
        and coalesce(conversations.is_temporary, false) = false
        and not exists (
          select 1 from public.web_conversations withdrawn_conversation
           where withdrawn_conversation.id = runs.conversation_id
             and withdrawn_conversation.deleted_at is not null
             and withdrawn_conversation.is_temporary
        )
      order by runs.updated_at desc, runs.id desc
      limit $6`,
    [
      input.userId,
      states,
      requestId ?? null,
      before?.updatedAt ?? null,
      before?.id ?? null,
      limit + 1,
      workModes,
      projectId,
      TERMINAL_STATE_VALUES,
      ...(text === null ? [] : [containsLikePattern(text)]),
      ...(agentId === null ? [] : [agentId]),
    ],
  );
  const pageRows = rows.slice(0, limit);
  const lastRow = pageRows.at(-1);
  return {
    runs: pageRows.map(mapRun),
    next:
      rows.length > limit && lastRow
        ? {
            updatedAt: z.string().datetime().parse(toIsoTimestamp(lastRow.updated_at)),
            id: lastRow.id,
          }
        : null,
  };
}

/**
 * One agent's runs, newest first. Every work mode counts: an agent's thread runs
 * as chat, and the task list's one-row-per-conversation collapse is for Work.
 */
export function listCloudAgentRunsForAgent(
  db: DatabaseAdapter,
  input: {
    userId: string;
    agentId: string;
    states?: AgentTaskState[];
    before?: CloudAgentRunCursor;
    limit?: number;
  },
): Promise<CloudAgentRunList> {
  const { states, ...rest } = input;
  return listCloudAgentRuns(db, { ...rest, states: states ?? [...AgentTaskStateSchema.options] });
}

export interface AgentPresenceSubject {
  id: string;
  status: AgentStatus;
}

// What a schedule run's status means as a run state. Total, so a status added
// to the schedule contract fails to compile here until it is given one.
const SCHEDULE_RUN_STATE: Readonly<Record<ManagedCloudScheduleRun['status'], AgentTaskState>> = {
  running: 'running',
  awaiting_approval: 'awaiting_approval',
  success: 'completed',
  failed: 'failed',
  timeout: 'timed_out',
  cancelled: 'cancelled',
};

const PRESENCE_RUN_LABELS: ReadonlySet<string> = new Set([
  'working',
  'needs_input',
  'ready_for_review',
]);

// Only a run that is still doing, waiting or waiting to be reviewed can change
// an agent's presence; the stored states that read as one of those are the
// whole of the first query's filter.
const PRESENCE_RUN_STATES: string[] = AgentTaskStateSchema.options.filter((state) =>
  PRESENCE_RUN_LABELS.has(agentRunLabelFor(state)),
);

/**
 * What each agent is doing, derived from the person's own runs of it and its
 * schedule runs in the workspace they are in, never stored. A reply the person
 * is watching in the agent's thread is work in progress while it streams but
 * never a deliverable to review, so its finished run holds nothing. A schedule run holds the agent only while its
 * worker lease or approval request is live, so one a crashed worker left behind
 * does not keep the agent Working. Two reads for any number of agents.
 */
export async function readAgentPresences(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
  agents: readonly AgentPresenceSubject[],
): Promise<Map<string, AgentPresence>> {
  const presences = new Map<string, AgentPresence>();
  if (agents.length === 0) return presences;
  const agentIds = agents.map((agent) => agent.id);
  const [cloudRuns, scheduleRuns] = await Promise.all([
    db.query<{ agent_id: string; state: string }>(
      `select agent_id::text as agent_id, state
         from public.cloud_agent_runs
        where user_id = $1
          and agent_id = any($2::uuid[])
          and state = any($3::text[])
          and organization_id is not distinct from $4::uuid
          and (state <> 'ready_for_review' or work_mode <> $5)`,
      [userId, agentIds, PRESENCE_RUN_STATES, organizationId, ATTENDED_REPLY_WORK_MODE],
    ),
    db.query<{ agent_id: string; status: ManagedCloudScheduleRun['status'] }>(
      `select tasks.agent_id::text as agent_id, runs.status
         from public.scheduled_task_runs runs
         join public.scheduled_tasks tasks on tasks.id = runs.task_id
        where tasks.user_id = $1
          and tasks.agent_id = any($2::uuid[])
          and tasks.organization_id is not distinct from $3::uuid
          and (
            (runs.status = 'running' and runs.lease_expires_at > now())
            or (runs.status = 'awaiting_approval' and runs.approval_expires_at > now())
          )`,
      [userId, agentIds, organizationId],
    ),
  ]);
  const statesByAgent = new Map<string, AgentTaskState[]>();
  const hold = (agentId: string, state: AgentTaskState) =>
    statesByAgent.set(agentId, [...(statesByAgent.get(agentId) ?? []), state]);
  for (const run of cloudRuns) hold(run.agent_id, AgentTaskStateSchema.parse(run.state));
  for (const run of scheduleRuns) hold(run.agent_id, SCHEDULE_RUN_STATE[run.status]);
  for (const agent of agents) {
    presences.set(agent.id, agentPresenceFor(statesByAgent.get(agent.id) ?? [], agent.status));
  }
  return presences;
}

/** One agent's presence, for a read that has only that agent. */
export async function readAgentPresence(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
  agent: AgentPresenceSubject,
): Promise<AgentPresence> {
  const presences = await readAgentPresences(db, userId, organizationId, [agent]);
  return presences.get(agent.id) ?? 'idle';
}

export interface CloudAgentRunAssistantText {
  text: string;
  lastSequence: number;
  interactiveCards: InteractiveCard[];
}

export async function readCloudAgentRunAssistantText(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<CloudAgentRunAssistantText> {
  const rows = await db.query<{
    text: string | null;
    last_sequence: number | string | null;
    interactive_cards: unknown;
  }>(
    `select coalesce(
              string_agg(envelope->'event'->>'delta', '' order by sequence)
                filter (where envelope->'event'->>'type' = 'text-delta'
                          and jsonb_typeof(envelope->'event'->'delta') = 'string'),
              ''
            ) as text,
            coalesce(max(sequence), -1) as last_sequence,
            coalesce(
              (select jsonb_agg(operation.result->'interactiveCard'
                                order by operation.created_at, operation.id)
                 from public.cloud_agent_execution_operations operation
                where operation.run_id = $1
                  and operation.user_id = $2
                  and operation.operation_kind = 'tool'
                  and operation.status = 'completed'
                  and jsonb_typeof(operation.result->'interactiveCard') = 'object'),
              '[]'::jsonb
            ) as interactive_cards
       from public.cloud_agent_events
      where run_id = $1 and user_id = $2`,
    [input.runId, input.userId],
  );
  const row = rows[0];
  return {
    text: row?.text ?? '',
    lastSequence: z.coerce
      .number()
      .int()
      .min(-1)
      .catch(-1)
      .parse(row?.last_sequence ?? -1),
    interactiveCards: readPersistedInteractiveCards({
      [INTERACTIVE_CARDS_METADATA_KEY]: row?.interactive_cards,
    }),
  };
}

interface CloudAgentCheckpointWrite {
  userId: string;
  runId: string;
  sessionId: string;
  turnId: string;
  nextEventSequence: number;
  completedSteps: number;
  request: Record<string, unknown>;
  messages: unknown[];
  pendingToolCalls: unknown[];
  events: unknown[];
}

export async function saveCloudAgentApprovalCheckpoint(
  db: DatabaseAdapter,
  input: CloudAgentCheckpointWrite,
): Promise<CloudAgentApprovalCheckpoint> {
  const request = z.record(z.string(), z.unknown()).parse(input.request);
  const messages = checkpointMessagesForStorage(input.messages);
  const pendingToolCalls = z
    .array(PendingToolCallSchema)
    .min(1)
    .max(32)
    .parse(input.pendingToolCalls);
  const nextEventSequence = z.number().int().nonnegative().parse(input.nextEventSequence);
  const completedSteps = z.number().int().nonnegative().parse(input.completedSteps);
  const events = z.array(AgentEventEnvelopeSchema).min(3).max(34).parse(input.events);
  const hasContinuousEventCursor = events.every(
    (event, index) =>
      event.sessionId === input.sessionId &&
      event.turnId === input.turnId &&
      (index === 0 || event.sequence === events[index - 1]!.sequence + 1),
  );
  if (!hasContinuousEventCursor || events[events.length - 1]!.sequence + 1 !== nextEventSequence) {
    throw new CloudAgentApprovalDecisionError(
      'Approval checkpoint events do not match the durable event cursor',
    );
  }
  const approvalEvents = events.slice(0, -2);
  const awaitingInputEvent = events.at(-2)?.event;
  const pausedEvent = events.at(-1)?.event;
  const pendingIds = new Set(pendingToolCalls.map((call) => call.id));
  const approvalIds = new Set(
    approvalEvents.flatMap((event) =>
      event.event.type === 'approval-requested' ? [event.event.toolCallId] : [],
    ),
  );
  const hasCompleteApprovalBoundary =
    approvalEvents.length === pendingIds.size &&
    approvalIds.size === pendingIds.size &&
    [...approvalIds].every((id) => pendingIds.has(id)) &&
    awaitingInputEvent?.type === 'task-state-changed' &&
    awaitingInputEvent.state === 'awaiting_input' &&
    pausedEvent?.type === 'lifecycle' &&
    pausedEvent.phase === 'paused';
  if (!hasCompleteApprovalBoundary) {
    throw new CloudAgentApprovalDecisionError(
      'Approval checkpoint events do not form a complete approval boundary',
    );
  }

  const checkpoint = await db.transaction(async (tx) => {
    const ownedRun = await tx.query<{ id: string }>(
      `select id from public.cloud_agent_runs
        where id = $1 and user_id = $2
        for update`,
      [input.runId, input.userId],
    );
    if (!ownedRun[0]) throw new CloudAgentRunNotFoundError();

    await tx.query(
      `update public.cloud_agent_approval_checkpoints
          set state = 'resolved',
              resolved_at = coalesce(resolved_at, now()),
              lease_expires_at = null,
              updated_at = now()
        where run_id = $1 and user_id = $2 and state = 'resuming'`,
      [input.runId, input.userId],
    );

    const versionRows = await tx.query<{ next_version: number | string }>(
      `select coalesce(max(version), 0) + 1 as next_version
         from public.cloud_agent_approval_checkpoints
        where run_id = $1 and user_id = $2`,
      [input.runId, input.userId],
    );
    const version = z.coerce.number().int().positive().parse(versionRows[0]?.next_version);

    const checkpointRows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `insert into public.cloud_agent_approval_checkpoints (
         run_id, user_id, version, session_id, turn_id, next_event_sequence,
         completed_steps, request, messages, pending_tool_calls, state
       ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, 'pending')
       returning *`,
      [
        input.runId,
        input.userId,
        version,
        input.sessionId,
        input.turnId,
        nextEventSequence,
        completedSteps,
        // Serialized here, not left to the driver: node-postgres renders a JS
        // array as a Postgres array literal, `{"a","b"}`, which `::jsonb` rejects.
        JSON.stringify(request),
        JSON.stringify(messages),
        JSON.stringify(pendingToolCalls),
      ],
    );

    // A pause transaction ends with the run `awaiting_input`, so a terminal
    // notice from a checkpoint event is never a terminal this run reached.
    if (events.length > 0) {
      await appendCloudAgentEventsWithinTransaction(tx, {
        userId: input.userId,
        runId: input.runId,
        envelopes: events,
      });
    }

    await tx.query<CloudAgentRunRow>(
      `update public.cloud_agent_runs
          set state = 'awaiting_input', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and ${RUN_HAS_NOT_ENDED}
        returning *`,
      [input.runId, input.userId, TERMINAL_STATE_VALUES],
    );
    return requireApprovalCheckpoint(checkpointRows);
  });

  await announceAgentRunEvent(db, {
    userId: input.userId,
    runId: input.runId,
    event: 'approval_required',
    toolName: pendingToolCalls[0]?.qualifiedName ?? null,
  });
  return checkpoint;
}

async function lockActiveCallerRun(
  tx: DatabaseAdapter,
  input: { userId: string; organizationId: string | null; runId: string },
): Promise<void> {
  const rows = await tx.query<{
    id: string;
    state: string;
    cancellation_requested_at: string | Date | null;
  }>(
    `select id, state, cancellation_requested_at from public.cloud_agent_runs
      where id = $1 and user_id = $2 and organization_id is not distinct from $3::uuid for update`,
    [input.runId, input.userId, input.organizationId],
  );
  const run = rows[0];
  if (!run) throw new CloudAgentRunNotFoundError();
  if (run.cancellation_requested_at !== null || run.state === 'cancelled') {
    throw new DOMException('Cloud agent run was cancelled', 'AbortError');
  }
  if (TERMINAL_STATE_VALUES.includes(run.state) || run.state === 'paused') {
    throw new CloudAgentApprovalCheckpointConflictError('Cloud agent run is no longer resumable');
  }
}

function validateCallerCheckpointBoundary(
  input: Pick<CloudAgentCheckpointWrite, 'sessionId' | 'turnId' | 'nextEventSequence'>,
  messages: CloudAgentCheckpointMessage[],
  pending: CloudAgentPendingToolCall[],
  events: AgentEventEnvelope[],
): void {
  const event = events[0]?.event;
  const state = events[1]?.event;
  const lifecycle = events[2]?.event;
  if (
    events.length !== CALLER_TOOL_BOUNDARY_EVENT_COUNT ||
    event?.type !== 'caller-tools-requested' ||
    event.nextEventSequence !== input.nextEventSequence ||
    state?.type !== 'task-state-changed' ||
    state.state !== 'awaiting_input' ||
    lifecycle?.type !== 'lifecycle' ||
    lifecycle.phase !== 'paused' ||
    !events.every(
      (item, index) =>
        item.sessionId === input.sessionId &&
        item.turnId === input.turnId &&
        (index === 0 || item.sequence === events[index - 1]!.sequence + 1),
    ) ||
    events.at(-1)!.sequence + 1 !== input.nextEventSequence
  )
    throw new CloudAgentCallerResultError(
      'Caller checkpoint events do not form a complete boundary',
    );

  const expected = pending.map((call) => ({
    id: call.id,
    name: call.qualifiedName,
    args: call.args,
  }));
  const observed = event.calls.map((call) => ({
    id: call.id,
    name: call.function.name,
    args: JSON.parse(call.function.arguments) as unknown,
  }));
  if (fingerprintRequestBody(expected) !== fingerprintRequestBody(observed)) {
    throw new CloudAgentCallerResultError('Caller checkpoint calls do not match its event');
  }

  let assistantIndex = messages.length - 1;
  while (assistantIndex >= 0 && messages[assistantIndex]!.role !== 'assistant') assistantIndex--;
  const rawCalls = messages[assistantIndex]?.tool_calls;
  if (!rawCalls?.length)
    throw new CloudAgentCallerResultError('Caller checkpoint has no assistant calls');
  const calls = readCompleteCallerToolCalls(
    rawCalls.map((raw, index) =>
      raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw, index } : raw,
    ),
    rawCalls.map((raw) =>
      raw && typeof raw === 'object' ? (raw as Record<string, unknown>)['id'] : null,
    ),
  );
  if (!calls || calls.length > MAX_HOSTED_TOOL_CALLS_PER_STEP)
    throw new CloudAgentCallerResultError();
  const allIds = new Set(calls.map((call) => call.id));
  const answered = new Set<string>();
  for (const message of messages.slice(assistantIndex + 1)) {
    if (message.role !== 'tool') continue;
    const id = message.tool_call_id;
    if (!id || !allIds.has(id) || answered.has(id)) throw new CloudAgentCallerResultError();
    answered.add(id);
  }
  const unresolved = calls
    .filter((call) => !answered.has(call.id))
    .map((call) => ({
      id: call.id,
      name: call.function.name,
      args: JSON.parse(call.function.arguments) as unknown,
    }));
  if (fingerprintRequestBody(unresolved) !== fingerprintRequestBody(expected)) {
    throw new CloudAgentCallerResultError(
      'Caller checkpoint leaves unmatched assistant obligations',
    );
  }
}

export async function saveCloudAgentCallerCheckpoint(
  db: DatabaseAdapter,
  input: CloudAgentCheckpointWrite & { organizationId: string | null },
): Promise<SavedCloudAgentCallerCheckpoint> {
  const request = z.record(z.string(), z.unknown()).parse(input.request);
  if (request['caller_tool_handoff_version'] !== AGENT_EVENT_SCHEMA_VERSION) {
    throw new CloudAgentCallerResultError('The caller did not offer this continuation protocol');
  }
  const messages = checkpointMessagesForStorage(input.messages);
  const pending = z
    .array(
      PendingToolCallSchema.extend({ argsMalformed: z.literal(true).optional() }).refine(
        (call) => call.argsMalformed !== true && call.approvalScopes === undefined,
      ),
    )
    .min(1)
    .max(MAX_HOSTED_TOOL_CALLS_PER_STEP)
    .parse(input.pendingToolCalls);
  const nextEventSequence = z
    .number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER)
    .parse(input.nextEventSequence);
  const completedSteps = z.number().int().nonnegative().parse(input.completedSteps);
  const events = z
    .array(AgentEventEnvelopeSchema)
    .length(CALLER_TOOL_BOUNDARY_EVENT_COUNT)
    .parse(input.events);
  validateCallerCheckpointBoundary(input, messages, pending, events);
  const requestJson = JSON.stringify(request);
  const messagesJson = JSON.stringify(messages);
  const pendingJson = JSON.stringify(pending);

  return db.transaction(async (tx) => {
    await lockActiveCallerRun(tx, input);
    const existing = await tx.query<CloudAgentApprovalCheckpointRow>(
      `select *, (request = $5::jsonb and messages = $6::jsonb and pending_tool_calls = $7::jsonb) as same_context
         from public.cloud_agent_approval_checkpoints
        where run_id = $1 and user_id = $2 and checkpoint_kind = 'caller'
          and turn_id = $3 and next_event_sequence = $4 for update`,
      [
        input.runId,
        input.userId,
        input.turnId,
        nextEventSequence,
        requestJson,
        messagesJson,
        pendingJson,
      ],
    );
    if (existing[0]) {
      if (existing[0].state !== 'pending' || existing[0]['same_context'] !== true) {
        throw new CloudAgentApprovalCheckpointConflictError(
          'Caller checkpoint already holds a different continuation',
        );
      }
      const checkpoint = requireApprovalCheckpoint(existing);
      const stored = await tx.query<{ envelope: unknown }>(
        `select envelope from public.cloud_agent_events
          where run_id = $1 and user_id = $2 and sequence >= $3 and sequence < $4
          order by sequence`,
        [input.runId, input.userId, events[0]!.sequence, nextEventSequence],
      );
      const storedEvents = stored.map((row) => AgentEventEnvelopeSchema.parse(row.envelope));
      validateCallerCheckpointBoundary(
        input,
        checkpoint.messages,
        checkpoint.pendingToolCalls,
        storedEvents,
      );
      return { checkpoint, events: storedEvents };
    }
    const pendingRows = await tx.query<{ id: string }>(
      `select id from public.cloud_agent_approval_checkpoints
        where run_id = $1 and user_id = $2 and state = 'pending' limit 1 for update`,
      [input.runId, input.userId],
    );
    if (pendingRows[0]) {
      throw new CloudAgentApprovalCheckpointConflictError('Another checkpoint is awaiting input');
    }
    await tx.query(
      `update public.cloud_agent_approval_checkpoints set state = 'resolved',
         resolved_at = coalesce(resolved_at, now()), lease_expires_at = null, updated_at = now()
        where run_id = $1 and user_id = $2 and state = 'resuming'`,
      [input.runId, input.userId],
    );
    const versions = await tx.query<{ next_version: number | string }>(
      `select coalesce(max(version), 0) + 1 as next_version from public.cloud_agent_approval_checkpoints
        where run_id = $1 and user_id = $2`,
      [input.runId, input.userId],
    );
    const version = z.coerce.number().int().positive().parse(versions[0]?.next_version);
    const rows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `insert into public.cloud_agent_approval_checkpoints (
        run_id, user_id, version, session_id, turn_id, next_event_sequence,
        completed_steps, request, messages, pending_tool_calls, state, checkpoint_kind
      ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, 'pending', 'caller') returning *`,
      [
        input.runId,
        input.userId,
        version,
        input.sessionId,
        input.turnId,
        nextEventSequence,
        completedSteps,
        requestJson,
        messagesJson,
        pendingJson,
      ],
    );
    const checkpoint = requireApprovalCheckpoint(rows);
    await appendCloudAgentEventsWithinTransaction(tx, {
      userId: input.userId,
      runId: input.runId,
      envelopes: events,
    });
    const persistedRows = await tx.query<{ envelope: unknown }>(
      `select envelope from public.cloud_agent_events
        where run_id = $1 and user_id = $2 and sequence >= $3 and sequence < $4
        order by sequence`,
      [input.runId, input.userId, events[0]!.sequence, nextEventSequence],
    );
    const persistedEvents = persistedRows.map((row) =>
      AgentEventEnvelopeSchema.parse(row.envelope),
    );
    validateCallerCheckpointBoundary(input, messages, pending, persistedEvents);
    if (fingerprintRequestBody(persistedEvents) !== fingerprintRequestBody(events)) {
      throw new CloudAgentApprovalCheckpointConflictError('Caller event cursor is already in use');
    }
    await tx.query(
      `update public.cloud_agent_runs set state = 'awaiting_input', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and organization_id is not distinct from $4::uuid and ${RUN_HAS_NOT_ENDED}`,
      [input.runId, input.userId, TERMINAL_STATE_VALUES, input.organizationId],
    );
    return { checkpoint, events: persistedEvents };
  });
}

export async function claimCloudAgentCallerCheckpoint(
  db: DatabaseAdapter,
  input: {
    userId: string;
    organizationId: string | null;
    resume: CallerToolResumeRequest;
    leaseSeconds?: number;
  },
): Promise<ClaimedCloudAgentCallerCheckpoint> {
  const resume = CallerToolResumeRequestSchema.parse(input.resume);
  const leaseSeconds = checkpointLeaseSeconds(input.leaseSeconds);
  return db.transaction(async (tx) => {
    await lockActiveCallerRun(tx, {
      userId: input.userId,
      organizationId: input.organizationId,
      runId: resume.run_id,
    });
    const rows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `select *, created_at <= now() - make_interval(hours => $5) as expired,
        lease_expires_at <= now() as lease_expired
       from public.cloud_agent_approval_checkpoints
       where run_id = $1 and user_id = $2 and checkpoint_kind = 'caller'
         and turn_id = $3 and next_event_sequence = $4 for update`,
      [
        resume.run_id,
        input.userId,
        resume.turn_id,
        resume.next_event_sequence,
        APPROVAL_CHECKPOINT_TTL_HOURS,
      ],
    );
    if (!rows[0]) throw new CloudAgentApprovalCheckpointNotFoundError();
    if (rows[0]['expired'] === true) throw new CloudAgentApprovalCheckpointExpiredError();
    const checkpoint = requireApprovalCheckpoint(rows);
    if (
      checkpoint.state !== 'pending' &&
      !(checkpoint.state === 'resuming' && rows[0]['lease_expired'] === true)
    ) {
      throw new CloudAgentApprovalCheckpointConflictError('Caller results are already resuming');
    }
    const byId = new Map(resume.tool_results.map((result) => [result.tool_call_id, result]));
    if (
      byId.size !== checkpoint.pendingToolCalls.length ||
      checkpoint.pendingToolCalls.some((call) => !byId.has(call.id))
    )
      throw new CloudAgentCallerResultError();
    const normalizedResume = {
      ...resume,
      tool_results: CallerToolResultsSchema.parse(
        checkpoint.pendingToolCalls.map((call) => byId.get(call.id)),
      ),
    };
    const fingerprint = fingerprintRequestBody(normalizedResume);
    const storedState = rows[0].request_state;
    if (storedState !== null && storedState !== undefined) {
      const stored = z
        .object({ callerResumeFingerprint: z.string().regex(/^[a-f0-9]{64}$/) })
        .strict()
        .parse(storedState);
      if (stored.callerResumeFingerprint !== fingerprint)
        throw new CloudAgentCallerResultError('Caller results changed after being claimed');
    } else if (checkpoint.state === 'resuming')
      throw new CloudAgentCallerResultError('Caller receipt cannot be verified');

    const leaseToken = randomUUID();
    const claimedRows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `update public.cloud_agent_approval_checkpoints set state = 'resuming', lease_token = $3,
        lease_expires_at = now() + make_interval(secs => $4), request_state = $5::jsonb, updated_at = now()
       where id = $1 and user_id = $2 and checkpoint_kind = 'caller'
         and (state = 'pending' or (state = 'resuming' and lease_expires_at <= now())) returning *`,
      [
        checkpoint.id,
        input.userId,
        leaseToken,
        leaseSeconds,
        JSON.stringify({ callerResumeFingerprint: fingerprint }),
      ],
    );
    const claimed = requireApprovalCheckpoint(
      claimedRows,
      new CloudAgentApprovalCheckpointConflictError(),
    );
    const runs = await tx.query<CloudAgentRunRow>(
      `update public.cloud_agent_runs set state = 'running', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and organization_id is not distinct from $4::uuid and ${RUN_HAS_NOT_ENDED} returning *`,
      [resume.run_id, input.userId, TERMINAL_STATE_VALUES, input.organizationId],
    );
    if (!runs[0] || !claimed.leaseToken) throw new CloudAgentApprovalCheckpointConflictError();
    return { checkpoint: claimed, resume: normalizedResume, leaseToken: claimed.leaseToken };
  });
}

export async function releaseCloudAgentCallerCheckpoint(
  db: DatabaseAdapter,
  input: {
    userId: string;
    organizationId: string | null;
    runId: string;
    checkpointId: string;
    leaseToken: string;
  },
): Promise<CloudAgentApprovalCheckpoint> {
  return db.transaction(async (tx) => {
    await lockActiveCallerRun(tx, input);
    const rows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `update public.cloud_agent_approval_checkpoints set state = 'pending', lease_token = null,
         lease_expires_at = null, updated_at = now()
       where id = $1 and user_id = $2 and run_id = $3 and checkpoint_kind = 'caller'
         and lease_token = $4 and state = 'resuming' and lease_expires_at > now() returning *`,
      [input.checkpointId, input.userId, input.runId, input.leaseToken],
    );
    const checkpoint = requireApprovalCheckpoint(
      rows,
      new CloudAgentApprovalCheckpointConflictError(),
    );
    await tx.query(
      `update public.cloud_agent_runs set state = 'awaiting_input', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and organization_id is not distinct from $4::uuid and ${RUN_HAS_NOT_ENDED}`,
      [input.runId, input.userId, TERMINAL_STATE_VALUES, input.organizationId],
    );
    return checkpoint;
  });
}

export async function claimCloudAgentApprovalCheckpoint(
  db: DatabaseAdapter,
  input: {
    userId: string;
    runId: string;
    approvals: CloudAgentApprovalDecision[];
    leaseSeconds?: number;
  },
): Promise<ClaimedCloudAgentApprovalCheckpoint> {
  const approvals = z
    .array(
      z.object({
        toolCallId: z.string().min(1).max(256),
        decision: z.enum(['approved', 'rejected']),
      }),
    )
    .min(1)
    .max(32)
    .parse(input.approvals);
  const leaseSeconds = checkpointLeaseSeconds(input.leaseSeconds);

  return db.transaction(async (tx) => {
    const rows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `select * from public.cloud_agent_approval_checkpoints
        where run_id = $1 and user_id = $2 and checkpoint_kind = 'approval' and state = 'pending'
          and created_at > now() - make_interval(hours => $3)
        order by version desc
        limit 1
        for update`,
      [input.runId, input.userId, APPROVAL_CHECKPOINT_TTL_HOURS],
    );
    if (!rows[0]) {
      const expiredRows = await tx.query<{ id: string }>(
        `select id from public.cloud_agent_approval_checkpoints
          where run_id = $1 and user_id = $2 and checkpoint_kind = 'approval' and state = 'pending'
          limit 1`,
        [input.runId, input.userId],
      );
      if (expiredRows[0]) throw new CloudAgentApprovalCheckpointExpiredError();
      const decidedRows = await tx.query<{ state: string }>(
        `select state from public.cloud_agent_approval_checkpoints
          where run_id = $1 and user_id = $2 and checkpoint_kind = 'approval'
          order by version desc
          limit 1`,
        [input.runId, input.userId],
      );
      const latestState = decidedRows[0]?.state;
      if (latestState === 'resuming' || latestState === 'resolved') {
        throw new CloudAgentApprovalCheckpointConflictError(
          'This approval was already answered on another device',
        );
      }
    }
    const checkpoint = requireApprovalCheckpoint(rows);
    const pendingIds = new Set(checkpoint.pendingToolCalls.map((call) => call.id));
    const decisionIds = new Set(approvals.map((approval) => approval.toolCallId));
    const exactMatch =
      decisionIds.size === approvals.length &&
      decisionIds.size === pendingIds.size &&
      [...decisionIds].every((id) => pendingIds.has(id));
    if (!exactMatch) throw new CloudAgentApprovalDecisionError();

    const leaseToken = randomUUID();
    const claimedRows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `update public.cloud_agent_approval_checkpoints
          set state = 'resuming',
              lease_token = $3,
              lease_expires_at = now() + make_interval(secs => $4),
              updated_at = now()
        where id = $1 and user_id = $2 and state = 'pending'
        returning *`,
      [checkpoint.id, input.userId, leaseToken, leaseSeconds],
    );
    const claimed = requireApprovalCheckpoint(
      claimedRows,
      new CloudAgentApprovalCheckpointConflictError(),
    );
    // A run being stopped (its agent deleted, or Stop pressed) is not resumed by
    // an approval still parked on it; the transaction rolls the claim back.
    const resumedRuns = await tx.query<CloudAgentRunRow>(
      `update public.cloud_agent_runs
          set state = 'running', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and ${RUN_HAS_NOT_ENDED}
          and cancellation_requested_at is null
        returning *`,
      [input.runId, input.userId, TERMINAL_STATE_VALUES],
    );
    if (!resumedRuns[0]) {
      throw new CloudAgentApprovalCheckpointConflictError('Cloud agent run is no longer resumable');
    }
    if (!claimed.leaseToken) throw new CloudAgentApprovalCheckpointConflictError();
    return { checkpoint: claimed, approvals, leaseToken: claimed.leaseToken };
  });
}

export async function completeCloudAgentApprovalCheckpoint(
  db: DatabaseAdapter,
  input: {
    userId: string;
    checkpointId: string;
    leaseToken: string;
    outcome?: 'resolved' | 'failed';
  },
): Promise<CloudAgentApprovalCheckpoint> {
  const outcome = input.outcome ?? 'resolved';
  const rows = await db.query<CloudAgentApprovalCheckpointRow>(
    `update public.cloud_agent_approval_checkpoints
        set state = case when state = 'resuming' then $3 else state end,
            resolved_at = coalesce(resolved_at, now()),
            lease_expires_at = null,
            updated_at = now()
      where id = $1 and user_id = $2 and lease_token = $4
        and state in ('resuming', 'resolved', 'failed')
      returning *`,
    [input.checkpointId, input.userId, outcome, input.leaseToken],
  );
  return requireApprovalCheckpoint(
    rows,
    new CloudAgentApprovalCheckpointConflictError('Approval checkpoint lease is no longer active'),
  );
}

export async function releaseCloudAgentApprovalCheckpoint(
  db: DatabaseAdapter,
  input: {
    userId: string;
    runId: string;
    checkpointId: string;
    leaseToken: string;
  },
): Promise<CloudAgentApprovalCheckpoint> {
  return db.transaction(async (tx) => {
    const rows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `update public.cloud_agent_approval_checkpoints
          set state = 'pending',
              lease_token = null,
              lease_expires_at = null,
              updated_at = now()
        where id = $1 and user_id = $2 and lease_token = $3 and state = 'resuming'
        returning *`,
      [input.checkpointId, input.userId, input.leaseToken],
    );
    const checkpoint = requireApprovalCheckpoint(
      rows,
      new CloudAgentApprovalCheckpointConflictError(
        'Approval checkpoint lease is no longer active',
      ),
    );
    await tx.query<CloudAgentRunRow>(
      `update public.cloud_agent_runs
          set state = 'awaiting_input', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and ${RUN_HAS_NOT_ENDED}
        returning *`,
      [input.runId, input.userId, TERMINAL_STATE_VALUES],
    );
    return checkpoint;
  });
}

function mapInputCheckpoint(row: CloudAgentApprovalCheckpointRow): CloudAgentInputCheckpoint {
  const base = mapApprovalCheckpoint(row);
  return {
    ...base,
    inputRequests: InputRequestsMapSchema.parse(row.input_requests ?? {}),
    requestState: RequestStateMapSchema.parse(row.request_state ?? {}),
  };
}

function requireInputCheckpoint(
  rows: CloudAgentApprovalCheckpointRow[],
  error: Error = new CloudAgentApprovalCheckpointNotFoundError(),
): CloudAgentInputCheckpoint {
  const row = rows[0];
  if (!row) throw error;
  return mapInputCheckpoint(row);
}

/**
 * Persist a durable MCP `input_required` (MRTR) pause. This is the same
 * server-owned pause boundary as {@link saveCloudAgentApprovalCheckpoint}: the
 * validated transcript, event cursor, and paused call stay tenant-owned; the
 * client only supplies the collected responses on resume. The event boundary
 * must be exactly one `input-requested` per paused call, then
 * `task-state-changed:awaiting_input`, then `lifecycle:paused`.
 */
export async function saveCloudAgentInputCheckpoint(
  db: DatabaseAdapter,
  input: {
    userId: string;
    runId: string;
    sessionId: string;
    turnId: string;
    nextEventSequence: number;
    completedSteps: number;
    request: Record<string, unknown>;
    messages: unknown[];
    pendingToolCalls: unknown[];
    inputRequests: Record<string, Record<string, unknown>>;
    requestState: Record<string, { requestState?: string; round: number }>;
    events: unknown[];
  },
): Promise<CloudAgentInputCheckpoint> {
  const request = z.record(z.string(), z.unknown()).parse(input.request);
  const messages = checkpointMessagesForStorage(input.messages);
  const pendingToolCalls = z
    .array(PendingToolCallSchema)
    .min(1)
    .max(32)
    .parse(input.pendingToolCalls);
  const inputRequests = InputRequestsMapSchema.parse(input.inputRequests);
  const requestState = RequestStateMapSchema.parse(input.requestState);
  const nextEventSequence = z.number().int().nonnegative().parse(input.nextEventSequence);
  const completedSteps = z.number().int().nonnegative().parse(input.completedSteps);
  const events = z.array(AgentEventEnvelopeSchema).min(3).max(34).parse(input.events);
  const hasContinuousEventCursor = events.every(
    (event, index) =>
      event.sessionId === input.sessionId &&
      event.turnId === input.turnId &&
      (index === 0 || event.sequence === events[index - 1]!.sequence + 1),
  );
  if (!hasContinuousEventCursor || events[events.length - 1]!.sequence + 1 !== nextEventSequence) {
    throw new CloudAgentInputResponseError(
      'Input checkpoint events do not match the durable event cursor',
    );
  }
  const inputEvents = events.slice(0, -2);
  const awaitingInputEvent = events.at(-2)?.event;
  const pausedEvent = events.at(-1)?.event;
  const pendingIds = new Set(pendingToolCalls.map((call) => call.id));
  const requestedIds = new Set(
    inputEvents.flatMap((event) =>
      event.event.type === 'input-requested' ? [event.event.toolCallId] : [],
    ),
  );
  const hasCompleteInputBoundary =
    inputEvents.length === pendingIds.size &&
    requestedIds.size === pendingIds.size &&
    [...requestedIds].every((id) => pendingIds.has(id)) &&
    [...pendingIds].every(
      (id) => inputRequests[id] !== undefined && requestState[id] !== undefined,
    ) &&
    awaitingInputEvent?.type === 'task-state-changed' &&
    awaitingInputEvent.state === 'awaiting_input' &&
    pausedEvent?.type === 'lifecycle' &&
    pausedEvent.phase === 'paused';
  if (!hasCompleteInputBoundary) {
    throw new CloudAgentInputResponseError(
      'Input checkpoint events do not form a complete input boundary',
    );
  }

  const checkpoint = await db.transaction(async (tx) => {
    const ownedRun = await tx.query<{ id: string }>(
      `select id from public.cloud_agent_runs
        where id = $1 and user_id = $2
        for update`,
      [input.runId, input.userId],
    );
    if (!ownedRun[0]) throw new CloudAgentRunNotFoundError();

    await tx.query(
      `update public.cloud_agent_approval_checkpoints
          set state = 'resolved',
              resolved_at = coalesce(resolved_at, now()),
              lease_expires_at = null,
              updated_at = now()
        where run_id = $1 and user_id = $2 and state = 'resuming'`,
      [input.runId, input.userId],
    );

    const versionRows = await tx.query<{ next_version: number | string }>(
      `select coalesce(max(version), 0) + 1 as next_version
         from public.cloud_agent_approval_checkpoints
        where run_id = $1 and user_id = $2`,
      [input.runId, input.userId],
    );
    const version = z.coerce.number().int().positive().parse(versionRows[0]?.next_version);

    const checkpointRows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `insert into public.cloud_agent_approval_checkpoints (
         run_id, user_id, version, session_id, turn_id, next_event_sequence,
         completed_steps, request, messages, pending_tool_calls, state,
         checkpoint_kind, input_requests, request_state
       ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, 'pending',
         'input', $11::jsonb, $12::jsonb)
       returning *`,
      [
        input.runId,
        input.userId,
        version,
        input.sessionId,
        input.turnId,
        nextEventSequence,
        completedSteps,
        // Same array-versus-jsonb hazard as the approval checkpoint above.
        JSON.stringify(request),
        JSON.stringify(messages),
        JSON.stringify(pendingToolCalls),
        JSON.stringify(inputRequests),
        JSON.stringify(requestState),
      ],
    );

    // A pause transaction ends with the run `awaiting_input`, so a terminal
    // notice from a checkpoint event is never a terminal this run reached.
    if (events.length > 0) {
      await appendCloudAgentEventsWithinTransaction(tx, {
        userId: input.userId,
        runId: input.runId,
        envelopes: events,
      });
    }

    await tx.query<CloudAgentRunRow>(
      `update public.cloud_agent_runs
          set state = 'awaiting_input', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and ${RUN_HAS_NOT_ENDED}
        returning *`,
      [input.runId, input.userId, TERMINAL_STATE_VALUES],
    );
    return requireInputCheckpoint(checkpointRows);
  });

  await announceAgentRunEvent(db, {
    userId: input.userId,
    runId: input.runId,
    event: 'input_required',
    toolName: pendingToolCalls[0]?.qualifiedName ?? null,
  });
  return checkpoint;
}

export async function claimCloudAgentInputCheckpoint(
  db: DatabaseAdapter,
  input: {
    userId: string;
    runId: string;
    inputs: CloudAgentInputResponse[];
    leaseSeconds?: number;
  },
): Promise<ClaimedCloudAgentInputCheckpoint> {
  const inputs = z
    .array(
      z.object({
        toolCallId: z.string().min(1).max(256),
        inputResponses: z.record(z.string(), z.unknown()),
      }),
    )
    .min(1)
    .max(32)
    .parse(input.inputs);
  const leaseSeconds = checkpointLeaseSeconds(input.leaseSeconds);

  return db.transaction(async (tx) => {
    const rows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `select * from public.cloud_agent_approval_checkpoints
        where run_id = $1 and user_id = $2 and checkpoint_kind = 'input' and state = 'pending'
          and created_at > now() - make_interval(hours => $3)
        order by version desc
        limit 1
        for update`,
      [input.runId, input.userId, APPROVAL_CHECKPOINT_TTL_HOURS],
    );
    if (!rows[0]) {
      const expiredRows = await tx.query<{ id: string }>(
        `select id from public.cloud_agent_approval_checkpoints
          where run_id = $1 and user_id = $2 and checkpoint_kind = 'input' and state = 'pending'
          limit 1`,
        [input.runId, input.userId],
      );
      if (expiredRows[0]) throw new CloudAgentApprovalCheckpointExpiredError();
    }
    const checkpoint = requireInputCheckpoint(rows);
    const pendingIds = new Set(checkpoint.pendingToolCalls.map((call) => call.id));
    const inputIds = new Set(inputs.map((entry) => entry.toolCallId));
    const exactMatch =
      inputIds.size === inputs.length &&
      inputIds.size === pendingIds.size &&
      [...inputIds].every((id) => pendingIds.has(id));
    if (!exactMatch) throw new CloudAgentInputResponseError();

    const leaseToken = randomUUID();
    const claimedRows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `update public.cloud_agent_approval_checkpoints
          set state = 'resuming',
              lease_token = $3,
              lease_expires_at = now() + make_interval(secs => $4),
              updated_at = now()
        where id = $1 and user_id = $2 and state = 'pending'
        returning *`,
      [checkpoint.id, input.userId, leaseToken, leaseSeconds],
    );
    const claimed = requireInputCheckpoint(
      claimedRows,
      new CloudAgentApprovalCheckpointConflictError(),
    );
    const resumedRuns = await tx.query<CloudAgentRunRow>(
      `update public.cloud_agent_runs
          set state = 'running', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and ${RUN_HAS_NOT_ENDED}
          and cancellation_requested_at is null
        returning *`,
      [input.runId, input.userId, TERMINAL_STATE_VALUES],
    );
    if (!resumedRuns[0]) {
      throw new CloudAgentApprovalCheckpointConflictError('Cloud agent run is no longer resumable');
    }
    if (!claimed.leaseToken) throw new CloudAgentApprovalCheckpointConflictError();
    const resumptions: CloudAgentInputResumption[] = inputs.map((entry) => {
      const stored = claimed.requestState[entry.toolCallId];
      return {
        toolCallId: entry.toolCallId,
        inputResponses: entry.inputResponses,
        ...(stored?.requestState ? { requestState: stored.requestState } : {}),
        round: (stored?.round ?? 0) + 1,
      };
    });
    return { checkpoint: claimed, resumptions, leaseToken: claimed.leaseToken };
  });
}

// The lease lifecycle is kind-agnostic: an input checkpoint releases through the
// same versioned lease machinery as an approval one, and the resumed turn
// completes it through completeCloudAgentApprovalCheckpoint.
export function releaseCloudAgentInputCheckpoint(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; checkpointId: string; leaseToken: string },
): Promise<CloudAgentApprovalCheckpoint> {
  return releaseCloudAgentApprovalCheckpoint(db, input);
}

export interface CloudAgentDeviceStepBinding {
  deviceId: string;
  deviceName: string;
  steps: Array<{ toolCallId: string; summary: string }>;
}

export interface CloudAgentDeviceCheckpoint extends CloudAgentApprovalCheckpoint {
  deviceStep: CloudAgentDeviceStepBinding;
}

export interface CloudAgentDeviceStepResult {
  toolCallId: string;
  content: string;
  isError: boolean;
  image?: { base64: string; mimeType: 'image/png' | 'image/jpeg' };
}

export interface ClaimedCloudAgentDeviceCheckpoint {
  checkpoint: CloudAgentDeviceCheckpoint;
  results: CloudAgentDeviceStepResult[];
  leaseToken: string;
}

export class CloudAgentDeviceStepResultError extends Error {
  constructor(message = 'Device results do not match the paused device step') {
    super(message);
    this.name = 'CloudAgentDeviceStepResultError';
  }
}

export class CloudAgentDeviceMismatchError extends Error {
  constructor(message = 'This device step was issued to a different device') {
    super(message);
    this.name = 'CloudAgentDeviceMismatchError';
  }
}

function mapDeviceCheckpoint(row: CloudAgentApprovalCheckpointRow): CloudAgentDeviceCheckpoint {
  return {
    ...mapApprovalCheckpoint(row),
    deviceStep: DeviceStepBindingSchema.parse(row['device_step']),
  };
}

function requireDeviceCheckpoint(
  rows: CloudAgentApprovalCheckpointRow[],
  error: Error = new CloudAgentApprovalCheckpointNotFoundError(),
): CloudAgentDeviceCheckpoint {
  const row = rows[0];
  if (!row) throw error;
  return mapDeviceCheckpoint(row);
}

/**
 * Persist a durable pause on a step only the user's own machine can carry out.
 *
 * Same server-owned boundary as an approval: the transcript, the event cursor
 * and the paused calls stay tenant-owned, and the client supplies nothing but
 * what the step produced. The event boundary must be exactly one
 * `device-step-requested` per paused call, then `task-state-changed:awaiting_input`,
 * then `lifecycle:paused`.
 */
type SaveCloudAgentDeviceCheckpointInput = {
  userId: string;
  runId: string;
  sessionId: string;
  turnId: string;
  nextEventSequence: number;
  completedSteps: number;
  request: Record<string, unknown>;
  messages: unknown[];
  pendingToolCalls: unknown[];
  deviceStep: CloudAgentDeviceStepBinding;
  events: unknown[];
};

const REMOTE_DEVICE_STEP_DISPATCH_SPAN = 'remote.device_step.dispatch';
const REMOTE_DEVICE_STEP_CLAIM_SPAN = 'remote.device_step.claim';

function tracedRemoteStep<R>(
  name: string,
  attributes: Readonly<Record<string, unknown>>,
  operation: () => Promise<R>,
): Promise<R> {
  return withSpan(name, { kind: 'server', domain: 'tool', attributes }, async () => {
    try {
      return await operation();
    } catch (error) {
      recordFailure('remote', error instanceof Error ? error.name : typeof error);
      throw error;
    }
  });
}

export function saveCloudAgentDeviceCheckpoint(
  db: DatabaseAdapter,
  input: SaveCloudAgentDeviceCheckpointInput,
): Promise<CloudAgentDeviceCheckpoint> {
  return tracedRemoteStep(
    REMOTE_DEVICE_STEP_DISPATCH_SPAN,
    {
      [OBSERVABILITY_ATTRIBUTE.remoteSessionId]: input.runId,
      [OBSERVABILITY_ATTRIBUTE.remoteDeviceId]: input.deviceStep.deviceId,
      [OBSERVABILITY_ATTRIBUTE.sessionId]: input.sessionId,
      [OBSERVABILITY_ATTRIBUTE.turnId]: input.turnId,
    },
    () => persistCloudAgentDeviceCheckpoint(db, input),
  );
}

async function persistCloudAgentDeviceCheckpoint(
  db: DatabaseAdapter,
  input: SaveCloudAgentDeviceCheckpointInput,
): Promise<CloudAgentDeviceCheckpoint> {
  const request = z.record(z.string(), z.unknown()).parse(input.request);
  const messages = checkpointMessagesForStorage(input.messages);
  const pendingToolCalls = z
    .array(PendingToolCallSchema)
    .min(1)
    .max(MAX_DEVICE_STEPS_PER_PAUSE)
    .parse(input.pendingToolCalls);
  const deviceStep = DeviceStepBindingSchema.parse(input.deviceStep);
  const nextEventSequence = z.number().int().nonnegative().parse(input.nextEventSequence);
  const completedSteps = z.number().int().nonnegative().parse(input.completedSteps);
  const events = z.array(AgentEventEnvelopeSchema).min(3).max(10).parse(input.events);
  const hasContinuousEventCursor = events.every(
    (event, index) =>
      event.sessionId === input.sessionId &&
      event.turnId === input.turnId &&
      (index === 0 || event.sequence === events[index - 1]!.sequence + 1),
  );
  if (!hasContinuousEventCursor || events[events.length - 1]!.sequence + 1 !== nextEventSequence) {
    throw new CloudAgentDeviceStepResultError(
      'Device checkpoint events do not match the durable event cursor',
    );
  }
  const stepEvents = events.slice(0, -2);
  const awaitingInputEvent = events.at(-2)?.event;
  const pausedEvent = events.at(-1)?.event;
  const pendingIds = new Set(pendingToolCalls.map((call) => call.id));
  const requestedIds = new Set(
    stepEvents.flatMap((event) =>
      event.event.type === 'device-step-requested' ? [event.event.toolCallId] : [],
    ),
  );
  const boundIds = new Set(deviceStep.steps.map((step) => step.toolCallId));
  const hasCompleteDeviceBoundary =
    stepEvents.length === pendingIds.size &&
    requestedIds.size === pendingIds.size &&
    boundIds.size === pendingIds.size &&
    [...requestedIds].every((id) => pendingIds.has(id)) &&
    [...boundIds].every((id) => pendingIds.has(id)) &&
    stepEvents.every(
      (event) =>
        event.event.type === 'device-step-requested' &&
        event.event.deviceId === deviceStep.deviceId,
    ) &&
    awaitingInputEvent?.type === 'task-state-changed' &&
    awaitingInputEvent.state === 'awaiting_input' &&
    pausedEvent?.type === 'lifecycle' &&
    pausedEvent.phase === 'paused';
  if (!hasCompleteDeviceBoundary) {
    throw new CloudAgentDeviceStepResultError(
      'Device checkpoint events do not form a complete device boundary',
    );
  }

  const checkpoint = await db.transaction(async (tx) => {
    const ownedRun = await tx.query<{ id: string }>(
      `select id from public.cloud_agent_runs
        where id = $1 and user_id = $2
        for update`,
      [input.runId, input.userId],
    );
    if (!ownedRun[0]) throw new CloudAgentRunNotFoundError();

    await tx.query(
      `update public.cloud_agent_approval_checkpoints
          set state = 'resolved',
              resolved_at = coalesce(resolved_at, now()),
              lease_expires_at = null,
              updated_at = now()
        where run_id = $1 and user_id = $2 and state = 'resuming'`,
      [input.runId, input.userId],
    );

    const versionRows = await tx.query<{ next_version: number | string }>(
      `select coalesce(max(version), 0) + 1 as next_version
         from public.cloud_agent_approval_checkpoints
        where run_id = $1 and user_id = $2`,
      [input.runId, input.userId],
    );
    const version = z.coerce.number().int().positive().parse(versionRows[0]?.next_version);

    const checkpointRows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `insert into public.cloud_agent_approval_checkpoints (
         run_id, user_id, version, session_id, turn_id, next_event_sequence,
         completed_steps, request, messages, pending_tool_calls, state,
         checkpoint_kind, device_step
       ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, 'pending',
         'device', $11::jsonb)
       returning *`,
      [
        input.runId,
        input.userId,
        version,
        input.sessionId,
        input.turnId,
        nextEventSequence,
        completedSteps,
        JSON.stringify(request),
        JSON.stringify(messages),
        JSON.stringify(pendingToolCalls),
        JSON.stringify(deviceStep),
      ],
    );

    await appendCloudAgentEventsWithinTransaction(tx, {
      userId: input.userId,
      runId: input.runId,
      envelopes: events,
    });

    await tx.query<CloudAgentRunRow>(
      `update public.cloud_agent_runs
          set state = 'awaiting_input', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and ${RUN_HAS_NOT_ENDED}
        returning *`,
      [input.runId, input.userId, TERMINAL_STATE_VALUES],
    );
    return requireDeviceCheckpoint(checkpointRows);
  });

  await announceAgentRunEvent(db, {
    userId: input.userId,
    runId: input.runId,
    event: 'input_required',
    toolName: pendingToolCalls[0]?.qualifiedName ?? null,
  });
  return checkpoint;
}

/**
 * Claim a device pause on behalf of the device that was asked.
 *
 * A step answered by a second machine, or after the pause expired, is refused
 * before anything is written: the caller turns those into the 409 and 410 the
 * approval resume already uses, so a client never mistakes "someone else took
 * this" for "your answer was accepted".
 */
type ClaimCloudAgentDeviceCheckpointInput = {
  userId: string;
  runId: string;
  deviceId: string;
  results: CloudAgentDeviceStepResult[];
  leaseSeconds?: number;
};

export function claimCloudAgentDeviceCheckpoint(
  db: DatabaseAdapter,
  input: ClaimCloudAgentDeviceCheckpointInput,
): Promise<ClaimedCloudAgentDeviceCheckpoint> {
  return tracedRemoteStep(
    REMOTE_DEVICE_STEP_CLAIM_SPAN,
    {
      [OBSERVABILITY_ATTRIBUTE.remoteSessionId]: input.runId,
      [OBSERVABILITY_ATTRIBUTE.remoteDeviceId]: input.deviceId,
    },
    () => claimDeviceCheckpoint(db, input),
  );
}

async function claimDeviceCheckpoint(
  db: DatabaseAdapter,
  input: ClaimCloudAgentDeviceCheckpointInput,
): Promise<ClaimedCloudAgentDeviceCheckpoint> {
  const results = z
    .array(
      z.object({
        toolCallId: z.string().min(1).max(256),
        content: z.string().max(MAX_DEVICE_STEP_RESULT_LENGTH),
        isError: z.boolean(),
        image: z
          .object({
            base64: z.string().min(1).max(MAX_DEVICE_STEP_IMAGE_BASE64_LENGTH),
            mimeType: z.enum(['image/png', 'image/jpeg']),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(MAX_DEVICE_STEPS_PER_PAUSE)
    .parse(input.results);
  const leaseSeconds = Math.min(3_600, Math.max(60, Math.trunc(input.leaseSeconds ?? 300)));

  return db.transaction(async (tx) => {
    const rows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `select * from public.cloud_agent_approval_checkpoints
        where run_id = $1 and user_id = $2 and checkpoint_kind = 'device' and state = 'pending'
          and created_at > now() - make_interval(mins => $3)
        order by version desc
        limit 1
        for update`,
      [input.runId, input.userId, DEVICE_CHECKPOINT_TTL_MINUTES],
    );
    if (!rows[0]) {
      const expiredRows = await tx.query<{ id: string }>(
        `select id from public.cloud_agent_approval_checkpoints
          where run_id = $1 and user_id = $2 and checkpoint_kind = 'device' and state = 'pending'
          limit 1`,
        [input.runId, input.userId],
      );
      if (expiredRows[0]) throw new CloudAgentApprovalCheckpointExpiredError();
    }
    const checkpoint = requireDeviceCheckpoint(rows);
    if (checkpoint.deviceStep.deviceId !== input.deviceId) {
      throw new CloudAgentDeviceMismatchError();
    }
    const pendingIds = new Set(checkpoint.pendingToolCalls.map((call) => call.id));
    const resultIds = new Set(results.map((entry) => entry.toolCallId));
    const exactMatch =
      resultIds.size === results.length &&
      resultIds.size === pendingIds.size &&
      [...resultIds].every((id) => pendingIds.has(id));
    if (!exactMatch) throw new CloudAgentDeviceStepResultError();

    const leaseToken = randomUUID();
    const claimedRows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `update public.cloud_agent_approval_checkpoints
          set state = 'resuming',
              lease_token = $3,
              lease_expires_at = now() + make_interval(secs => $4),
              updated_at = now()
        where id = $1 and user_id = $2 and state = 'pending'
        returning *`,
      [checkpoint.id, input.userId, leaseToken, leaseSeconds],
    );
    const claimed = requireDeviceCheckpoint(
      claimedRows,
      new CloudAgentApprovalCheckpointConflictError(),
    );
    const resumedRuns = await tx.query<CloudAgentRunRow>(
      `update public.cloud_agent_runs
          set state = 'running', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and ${RUN_HAS_NOT_ENDED}
          and cancellation_requested_at is null
        returning *`,
      [input.runId, input.userId, TERMINAL_STATE_VALUES],
    );
    if (!resumedRuns[0]) {
      throw new CloudAgentApprovalCheckpointConflictError('Cloud agent run is no longer resumable');
    }
    if (!claimed.leaseToken) throw new CloudAgentApprovalCheckpointConflictError();
    return { checkpoint: claimed, results, leaseToken: claimed.leaseToken };
  });
}

// The lease lifecycle is kind-agnostic: a device checkpoint releases through the
// same versioned lease machinery as an approval one, and the resumed turn
// completes it through completeCloudAgentApprovalCheckpoint.
export function releaseCloudAgentDeviceCheckpoint(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; checkpointId: string; leaseToken: string },
): Promise<CloudAgentApprovalCheckpoint> {
  return releaseCloudAgentApprovalCheckpoint(db, input);
}

export class CloudAgentRunNotPausableError extends Error {
  constructor(readonly state: string) {
    super(`A ${state} task cannot be paused`);
    this.name = 'CloudAgentRunNotPausableError';
  }
}

export class CloudAgentRunNotPausedError extends Error {
  constructor(readonly state: string) {
    super(`A ${state} task is not paused`);
    this.name = 'CloudAgentRunNotPausedError';
  }
}

async function requireRunState(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<CloudAgentRun> {
  return mapRun(await readRunState(db, input));
}

/**
 * Records the user's request. The executor honours it at its next step
 * boundary, so a run between a provider call and its tool results is never cut
 * mid-thought; until then the run stays active with `pauseRequestedAt` set.
 */
export async function requestCloudAgentRunPause(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<CloudAgentRun> {
  const rows = await db.query<CloudAgentRunRow>(
    `update public.cloud_agent_runs
        set pause_requested_at = coalesce(pause_requested_at, now()),
            updated_at = now()
      where id = $1 and user_id = $2
        and state = any($3::text[])
        and cancellation_requested_at is null
      returning *`,
    [input.runId, input.userId, EXECUTOR_HELD_STATE_VALUES],
  );
  if (rows[0]) return mapRun(rows[0]);
  const run = await requireRunState(db, input);
  throw new CloudAgentRunNotPausableError(run.workState ?? run.state);
}

export async function isCloudAgentRunPauseRequested(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<boolean> {
  const rows = await db.query<{ pause_requested: boolean }>(
    `select pause_requested_at is not null and cancellation_requested_at is null
            as pause_requested
       from public.cloud_agent_runs
      where id = $1 and user_id = $2
      limit 1`,
    [input.runId, input.userId],
  );
  const row = rows[0];
  if (!row) throw new CloudAgentRunNotFoundError();
  return row.pause_requested;
}

export class CloudAgentRunNotSteerableError extends Error {
  constructor(readonly state: string) {
    super(`A ${state} task cannot take a message`);
    this.name = 'CloudAgentRunNotSteerableError';
  }
}

export class CloudAgentCodeRunNotSteerableError extends Error {
  constructor() {
    super('A Code task takes messages in its Code session');
    this.name = 'CloudAgentCodeRunNotSteerableError';
  }
}

export class CloudAgentRunSteerNotFoundError extends Error {
  constructor() {
    super('No unread message with that id is waiting on this task');
    this.name = 'CloudAgentRunSteerNotFoundError';
  }
}

export class CloudAgentRunSteerStillReadableError extends Error {
  constructor() {
    super('The task can still read this message');
    this.name = 'CloudAgentRunSteerStillReadableError';
  }
}

export class CloudAgentRunSteerQueueFullError extends Error {
  constructor() {
    super('This task already has the most messages it can hold waiting');
    this.name = 'CloudAgentRunSteerQueueFullError';
  }
}

export async function queueCloudAgentRunSteer(
  db: DatabaseAdapter,
  input: { userId: string; organizationId: string | null; runId: string; text: string },
): Promise<{ run: CloudAgentRun; steer: CloudAgentRunSteer }> {
  const steerId = randomUUID();
  const rows = await db.query<CloudAgentRunRow>(
    `update public.cloud_agent_runs
        set pending_steer = coalesce(pending_steer, '[]'::jsonb) || jsonb_build_array(
              jsonb_build_object('id', $4::text, 'text', $5::text, 'queued_at', now())
            )
      where id = $1 and user_id = $2
        and organization_id is not distinct from $7::uuid
        and state = any($3::text[])
        and cancellation_requested_at is null
        and pause_requested_at is null
        and jsonb_array_length(coalesce(pending_steer, '[]'::jsonb)) < $6
        and not exists (
          select 1
            from public.cloud_code_agent_turns code_turns
           where code_turns.user_id = cloud_agent_runs.user_id
             and code_turns.idempotency_key = cloud_agent_runs.request_id
        )
      returning *`,
    [
      input.runId,
      input.userId,
      EXECUTOR_HELD_STATE_VALUES,
      steerId,
      input.text,
      MAX_CLOUD_AGENT_PENDING_STEERS,
      input.organizationId,
    ],
  );
  const updated = rows[0] ? mapRun(rows[0]) : null;
  const steer = updated?.pendingSteers?.find((entry) => entry.id === steerId);
  if (updated && steer) return { run: updated, steer };
  const row = await readRunState(db, input);
  const codeTurns = await db.query<{ id: string }>(
    `select id
       from public.cloud_code_agent_turns
      where user_id = $1 and idempotency_key = $2
      limit 1`,
    [input.userId, row.request_id],
  );
  if (codeTurns[0]) throw new CloudAgentCodeRunNotSteerableError();
  const run = mapRun(row);
  if (
    EXECUTOR_HELD_STATE_VALUES.includes(row.state) &&
    !row.cancellation_requested_at &&
    !row.pause_requested_at &&
    mapPendingSteers(row.pending_steer).length >= MAX_CLOUD_AGENT_PENDING_STEERS
  ) {
    throw new CloudAgentRunSteerQueueFullError();
  }
  throw new CloudAgentRunNotSteerableError(run.workState ?? run.state);
}

export async function takeCloudAgentRunSteers(
  db: DatabaseAdapter,
  input: { userId: string; organizationId: string | null; runId: string },
): Promise<CloudAgentRunSteer[]> {
  const rows = await db.query<{ pending_steer: unknown }>(
    `with taken as (
       select id, pending_steer
         from public.cloud_agent_runs
        where id = $1 and user_id = $2
          and organization_id is not distinct from $3::uuid
          and pending_steer is not null
        for update
     )
     update public.cloud_agent_runs runs
        set pending_steer = null
       from taken
      where runs.id = taken.id
      returning taken.pending_steer`,
    [input.runId, input.userId, input.organizationId],
  );
  return mapPendingSteers(rows[0]?.pending_steer);
}

export async function withdrawCloudAgentRunSteer(
  db: DatabaseAdapter,
  input: { userId: string; organizationId: string | null; runId: string; steerId: string },
): Promise<CloudAgentRun> {
  const rows = await db.query<CloudAgentRunRow>(
    `update public.cloud_agent_runs
        set pending_steer = nullif(
              (select coalesce(jsonb_agg(entry order by position), '[]'::jsonb)
                 from jsonb_array_elements(pending_steer) with ordinality as entries(entry, position)
                where entry->>'id' <> $4),
              '[]'::jsonb
            )
      where id = $1 and user_id = $2
        and organization_id is not distinct from $3::uuid
        and not (state = any($5::text[]))
        and coalesce(pending_steer, '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('id', $4::text))
      returning *`,
    [input.runId, input.userId, input.organizationId, input.steerId, OPEN_STATE_VALUES],
  );
  if (rows[0]) return mapRun(rows[0]);
  const row = await readRunState(db, input);
  if (OPEN_STATE_VALUES.includes(row.state)) throw new CloudAgentRunSteerStillReadableError();
  throw new CloudAgentRunSteerNotFoundError();
}

/**
 * A pause the executor has not reached yet is withdrawn rather than resumed:
 * the run never stopped, so there is nothing to start again.
 */
export async function withdrawCloudAgentRunPauseRequest(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<CloudAgentRun | null> {
  const rows = await db.query<CloudAgentRunRow>(
    `update public.cloud_agent_runs
        set pause_requested_at = null, updated_at = now()
      where id = $1 and user_id = $2
        and state = any($3::text[])
        and pause_requested_at is not null
      returning *`,
    [input.runId, input.userId, EXECUTOR_HELD_STATE_VALUES],
  );
  return rows[0] ? mapRun(rows[0]) : null;
}

/**
 * Persist a user pause at a step boundary. Nothing is outstanding, so the
 * checkpoint carries no tool calls, and the event boundary is exactly
 * `task-state-changed:paused` then `lifecycle:paused`.
 */
export async function saveCloudAgentPauseCheckpoint(
  db: DatabaseAdapter,
  input: {
    userId: string;
    runId: string;
    sessionId: string;
    turnId: string;
    nextEventSequence: number;
    completedSteps: number;
    request: Record<string, unknown>;
    messages: unknown[];
    events: unknown[];
  },
): Promise<CloudAgentApprovalCheckpoint> {
  const request = z.record(z.string(), z.unknown()).parse(input.request);
  const messages = checkpointMessagesForStorage(input.messages);
  const nextEventSequence = z.number().int().nonnegative().parse(input.nextEventSequence);
  const completedSteps = z.number().int().nonnegative().parse(input.completedSteps);
  const events = z.array(AgentEventEnvelopeSchema).min(2).max(8).parse(input.events);
  const hasContinuousEventCursor = events.every(
    (event, index) =>
      event.sessionId === input.sessionId &&
      event.turnId === input.turnId &&
      (index === 0 || event.sequence === events[index - 1]!.sequence + 1),
  );
  const pausedStateEvent = events.at(-2)?.event;
  const pausedLifecycleEvent = events.at(-1)?.event;
  if (
    !hasContinuousEventCursor ||
    events[events.length - 1]!.sequence + 1 !== nextEventSequence ||
    pausedStateEvent?.type !== 'task-state-changed' ||
    pausedStateEvent.state !== 'paused' ||
    pausedLifecycleEvent?.type !== 'lifecycle' ||
    pausedLifecycleEvent.phase !== 'paused'
  ) {
    throw new CloudAgentApprovalDecisionError(
      'Pause checkpoint events do not form a complete pause boundary',
    );
  }

  return db.transaction(async (tx) => {
    const ownedRun = await tx.query<{ id: string }>(
      `select id from public.cloud_agent_runs
        where id = $1 and user_id = $2
        for update`,
      [input.runId, input.userId],
    );
    if (!ownedRun[0]) throw new CloudAgentRunNotFoundError();

    await tx.query(
      `update public.cloud_agent_approval_checkpoints
          set state = 'resolved',
              resolved_at = coalesce(resolved_at, now()),
              lease_expires_at = null,
              updated_at = now()
        where run_id = $1 and user_id = $2 and state = 'resuming'`,
      [input.runId, input.userId],
    );

    const versionRows = await tx.query<{ next_version: number | string }>(
      `select coalesce(max(version), 0) + 1 as next_version
         from public.cloud_agent_approval_checkpoints
        where run_id = $1 and user_id = $2`,
      [input.runId, input.userId],
    );
    const version = z.coerce.number().int().positive().parse(versionRows[0]?.next_version);

    const checkpointRows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `insert into public.cloud_agent_approval_checkpoints (
         run_id, user_id, version, session_id, turn_id, next_event_sequence,
         completed_steps, request, messages, pending_tool_calls, state, checkpoint_kind
       ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, '[]'::jsonb, 'pending', 'pause')
       returning *`,
      [
        input.runId,
        input.userId,
        version,
        input.sessionId,
        input.turnId,
        nextEventSequence,
        completedSteps,
        JSON.stringify(request),
        JSON.stringify(messages),
      ],
    );

    await appendCloudAgentEventsWithinTransaction(tx, {
      userId: input.userId,
      runId: input.runId,
      envelopes: events,
    });

    await tx.query(
      `update public.cloud_agent_runs
          set state = 'paused', pause_requested_at = null, completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and ${RUN_HAS_NOT_ENDED}`,
      [input.runId, input.userId, TERMINAL_STATE_VALUES],
    );
    return requireApprovalCheckpoint(checkpointRows);
  });
}

export interface ClaimedCloudAgentPauseCheckpoint {
  checkpoint: CloudAgentApprovalCheckpoint;
  leaseToken: string;
}

export async function claimCloudAgentPauseCheckpoint(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; leaseSeconds?: number },
): Promise<ClaimedCloudAgentPauseCheckpoint> {
  const leaseSeconds = checkpointLeaseSeconds(input.leaseSeconds);
  return db.transaction(async (tx) => {
    const rows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `select * from public.cloud_agent_approval_checkpoints
        where run_id = $1 and user_id = $2 and checkpoint_kind = 'pause' and state = 'pending'
        order by version desc
        limit 1
        for update`,
      [input.runId, input.userId],
    );
    const checkpoint = requireApprovalCheckpoint(rows);
    const leaseToken = randomUUID();
    const claimedRows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `update public.cloud_agent_approval_checkpoints
          set state = 'resuming',
              lease_token = $3,
              lease_expires_at = now() + make_interval(secs => $4),
              updated_at = now()
        where id = $1 and user_id = $2 and state = 'pending'
        returning *`,
      [checkpoint.id, input.userId, leaseToken, leaseSeconds],
    );
    const claimed = requireApprovalCheckpoint(
      claimedRows,
      new CloudAgentApprovalCheckpointConflictError(),
    );
    const resumedRuns = await tx.query<CloudAgentRunRow>(
      `update public.cloud_agent_runs
          set state = 'resuming', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and state = 'paused'
          and cancellation_requested_at is null
        returning *`,
      [input.runId, input.userId],
    );
    if (!resumedRuns[0]) {
      throw new CloudAgentApprovalCheckpointConflictError('Cloud agent run is no longer resumable');
    }
    if (!claimed.leaseToken) throw new CloudAgentApprovalCheckpointConflictError();
    return { checkpoint: claimed, leaseToken: claimed.leaseToken };
  });
}

export async function releaseCloudAgentPauseCheckpoint(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; checkpointId: string; leaseToken: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    const rows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `update public.cloud_agent_approval_checkpoints
          set state = 'pending', lease_token = null, lease_expires_at = null, updated_at = now()
        where id = $1 and user_id = $2 and lease_token = $3 and state = 'resuming'
          and checkpoint_kind = 'pause'
        returning *`,
      [input.checkpointId, input.userId, input.leaseToken],
    );
    requireApprovalCheckpoint(
      rows,
      new CloudAgentApprovalCheckpointConflictError('Pause checkpoint lease is no longer active'),
    );
    await tx.query(
      `update public.cloud_agent_runs
          set state = 'paused', completed_at = null, updated_at = now()
        where id = $1 and user_id = $2 and state = 'resuming'`,
      [input.runId, input.userId],
    );
  });
}

const HUMAN_HELD_CANCELLATION_SUMMARIES: Readonly<Record<string, string>> = Object.freeze({
  pause: 'Agent work was cancelled while paused.',
  approval: 'Agent work was cancelled while it waited for approval.',
  input: 'Agent work was cancelled while it waited for an answer.',
  device: 'Agent work was cancelled while it waited for your device.',
});

/**
 * No executor is polling a run parked on a person, so nothing would ever read
 * its cancellation request. The run is ended here instead, with the terminal
 * event journaled at the cursor the checkpoint recorded so a replaying client
 * sees it, and the checkpoint resolved so the run cannot be resumed afterwards.
 */
export async function cancelHumanHeldCloudAgentRun(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<CloudAgentRun> {
  const run = await db.transaction(async (tx) => {
    const currentRows = await tx.query<CloudAgentRunRow>(
      `select * from public.cloud_agent_runs where id = $1 and user_id = $2 limit 1 for update`,
      [input.runId, input.userId],
    );
    const current = requireRun(currentRows);
    const storedState = AgentTaskStateSchema.parse(currentRows[0]!.state);
    if (!HUMAN_HELD_TASK_STATES.includes(storedState)) return current;

    const rows = await tx.query<CloudAgentApprovalCheckpointRow>(
      `update public.cloud_agent_approval_checkpoints
          set state = 'failed', resolved_at = coalesce(resolved_at, now()),
              lease_token = null, lease_expires_at = null, updated_at = now()
        where run_id = $1 and user_id = $2 and state = 'pending'
        returning *`,
      [input.runId, input.userId],
    );
    const checkpoint = rows.reduce<CloudAgentApprovalCheckpointRow | undefined>(
      (latest, row) => (!latest || Number(row.version) > Number(latest.version) ? row : latest),
      undefined,
    );
    if (!checkpoint) return null;

    const turnId = z.string().min(1).parse(checkpoint.turn_id);
    const kind = z.string().min(1).parse(checkpoint.checkpoint_kind);
    const envelope = AgentEventEnvelopeSchema.parse({
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: z.string().min(1).parse(checkpoint.session_id),
      turnId,
      sequence: z.coerce.number().int().nonnegative().parse(checkpoint.next_event_sequence),
      emittedAtMs: Date.now(),
      event: {
        type: 'task-state-changed',
        taskId: turnId,
        state: 'cancelled',
        previousState: storedState,
        summary: HUMAN_HELD_CANCELLATION_SUMMARIES[kind] ?? 'Agent work was cancelled.',
      },
    });
    const appended = await appendCloudAgentEventsWithinTransaction(tx, {
      userId: input.userId,
      runId: input.runId,
      envelopes: [envelope],
    });
    return appended.run;
  });
  return run ?? transitionCloudAgentRun(db, { ...input, state: 'cancelled' });
}

export function isCloudAgentRunHumanHeld(state: AgentTaskState): boolean {
  return HUMAN_HELD_TASK_STATES.includes(state);
}

/**
 * What pressing stop on a Managed Cloud run does. The provider stream and the
 * background queue each answer this for themselves and the engine that runs
 * Work did not, so a surface showing a stopped run had nothing to read and
 * could only guess at what it had actually stopped.
 */
export const CLOUD_AGENT_RUN_CANCELLATION: CancellationSemantics = {
  immediatelyStopped: [
    'a run parked on a person, whose pending checkpoint is resolved so it can never be resumed',
    'every step after the one the executor is on, which is where the stop is read',
    'the durable workflow invocation behind the run, cancelled so the world stops redelivering it',
  ],
  cannotBeStopped: [
    'the provider call already in flight, whose tokens are billed and settled onto the run',
    'a tool side effect an operation already claimed its key for and dispatched',
    'a write a connector already committed on the account behalf',
  ],
  partialOutputRetained: true,
  resumable: false,
  propagatesTo: ['provider-stream', 'background-worker', 'external-side-effect', 'device-runtime'],
};

export function isCloudAgentRunTerminal(state: AgentTaskState): boolean {
  return TERMINAL_AGENT_TASK_STATES.has(state);
}
