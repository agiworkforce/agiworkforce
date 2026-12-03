import type { AgentEventEnvelope, AgentTaskState } from '@agiworkforce/types/protocol';
import { z } from 'zod';
import { AgentEventEnvelopeSchema, AgentTaskStateSchema } from './agent-events';
import { ToolApprovalActionHashSchema } from './tool-approval-action-hash';

export const MANAGED_CLOUD_AGENT_RUNS_BASE_PATH = '/api/llm/v1/chat/completions/runs';
export const MANAGED_CLOUD_AGENT_RUN_ID_HEADER = 'X-AGI-Agent-Run-Id';
export const MANAGED_CLOUD_AGENT_RUN_URL_HEADER = 'X-AGI-Agent-Run-URL';
export const MANAGED_CLOUD_TOOL_LOOP_HEADER = 'X-AGI-Tool-Loop';
/** The one tool-loop value that means this turn outlives its request. */
export const MANAGED_CLOUD_TOOL_LOOP_DURABLE = 'durable';

export const CloudAgentOriginSurfaceSchema = z.enum([
  'web',
  'desktop',
  'mobile',
  'chrome',
  'vscode',
  'cli',
  'api',
]);
export const CloudAgentWorkModeSchema = z.enum(['chat', 'agiwork', 'research']);

export const MAX_CLOUD_AGENT_PENDING_APPROVAL_ARGS_PREVIEW_LENGTH = 300;

export const CloudAgentPendingApprovalSchema = z.object({
  requestedAt: z.string().datetime(),
  toolCalls: z
    .array(
      z.object({
        toolCallId: z.string().min(1).max(256),
        name: z.string().min(1).max(512),
        argsPreview: z.string().max(MAX_CLOUD_AGENT_PENDING_APPROVAL_ARGS_PREVIEW_LENGTH),
        /** Names this exact action; an approval of an agent-bound run sends it back. */
        actionHash: ToolApprovalActionHashSchema.optional(),
      }),
    )
    .min(1)
    .max(32),
});

// The paused model-driven connector calls a run is blocked on (MCP
// `input_required`). `inputRequests` are the remote server's own, UNTRUSTED
// field definitions the host has already bounded (count/size) before persisting;
// a client renders them as a form and never treats them as instructions.
export const CloudAgentPendingInputSchema = z.object({
  requestedAt: z.string().datetime(),
  toolCalls: z
    .array(
      z.object({
        toolCallId: z.string().min(1).max(256),
        name: z.string().min(1).max(512),
        connectorId: z.string().min(1).max(256),
        round: z.number().int().nonnegative(),
        inputRequests: z.record(z.string(), z.unknown()),
      }),
    )
    .min(1)
    .max(32),
});

// The device steps a run is blocked on. A surface that is NOT the device shows
// this to say which machine the user must go to; it names the step and the
// device, never what the step will read.
export const CloudAgentPendingDeviceStepSchema = z.object({
  requestedAt: z.string().datetime(),
  deviceId: z.string().min(1).max(200),
  deviceName: z.string().min(1).max(200),
  steps: z
    .array(
      z.object({
        toolCallId: z.string().min(1).max(256),
        name: z.string().min(1).max(512),
        summary: z.string().min(1).max(400),
      }),
    )
    .min(1)
    .max(8),
});

export const MAX_CLOUD_AGENT_CONVERSATION_PREVIEW_LENGTH = 200;

export const MAX_CLOUD_AGENT_RUN_STEER_LENGTH = 4_000;
export const MAX_CLOUD_AGENT_PENDING_STEERS = 10;

export const MAX_AGIWORK_GOAL_CHARS = 2_000;
export const AGIWORK_PLAN_MAX_STEPS = 6;
export const MAX_AGIWORK_PLAN_STEP_CHARS = 300;

const STEER_PROGRESS_ID_PREFIX = 'steer:';

export function cloudAgentRunSteerProgressId(steerId: string): string {
  return `${STEER_PROGRESS_ID_PREFIX}${steerId}`;
}

export function isCloudAgentRunSteerProgressId(progressId: string): boolean {
  return progressId.startsWith(STEER_PROGRESS_ID_PREFIX);
}

const NARRATION_PROGRESS_ID_PREFIX = 'narration:';

export function cloudAgentRunNarrationProgressId(turnId: string, index: number): string {
  return `${NARRATION_PROGRESS_ID_PREFIX}${turnId}:${index}`;
}

export function isCloudAgentRunNarrationProgressId(progressId: string): boolean {
  return progressId.startsWith(NARRATION_PROGRESS_ID_PREFIX);
}

export const CloudAgentRunSteerSchema = z.object({
  id: z.string().uuid(),
  text: z.string().min(1).max(MAX_CLOUD_AGENT_RUN_STEER_LENGTH),
  queuedAt: z.string().datetime(),
});

export const CloudAgentRunSteerRequestSchema = z
  .object({
    message: z.string().trim().min(1).max(MAX_CLOUD_AGENT_RUN_STEER_LENGTH),
  })
  .strict();

export const CloudAgentRunUsageSchema = z.object({
  providerCalls: z.number().int().min(0),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  reasoningTokens: z.number().int().min(0),
  /** Credits that bought or given credits paid; null when the plan or the free allowance paid. */
  costCents: z.number().int().min(0).nullable(),
  /** Who paid when a managed allowance did; absent on a run settled before this field. */
  funding: z.enum(['plan', 'credits']).optional(),
  settledAt: z.string().datetime(),
});

export const CloudAgentRunSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().min(1),
  requestId: z.string().min(1),
  conversationId: z.string().min(1).nullable(),
  /**
   * The agent the run belongs to, set when the run is created and never
   * changed; null for a run no agent owns. Optional because a server older
   * than the field sends none, and absent means unknown, not agent-less.
   */
  agentId: z.string().uuid().nullable().optional(),
  /**
   * Title of the conversation the run belongs to, so a list of runs can name
   * them. Optional: only the list endpoint joins it, and a run whose
   * conversation is gone has none.
   */
  conversationTitle: z.string().min(1).nullable().optional(),
  /**
   * One line of the run's own prompt: the first thing the user asked in the
   * conversation the run belongs to, so a list of runs shows what each one is
   * about and not only what it is called. Same join and same caveats as
   * {@link conversationTitle}: the list endpoint only, and absent when the
   * conversation is gone or opened with no user turn.
   */
  conversationPreview: z
    .string()
    .min(1)
    .max(MAX_CLOUD_AGENT_CONVERSATION_PREVIEW_LENGTH)
    .nullable()
    .optional(),
  originSurface: CloudAgentOriginSurfaceSchema,
  workMode: CloudAgentWorkModeSchema,
  /**
   * Always one of the nine states every client release parses, so a client
   * built before the finer Work states still reads the run.
   */
  state: AgentTaskStateSchema,
  /**
   * The full Work state: `planning`, `awaiting_approval`, `resuming`, `partial`
   * and `timed_out` where `state` reports their coarse neighbour. Optional
   * because a server older than it sends none; read `state` then.
   */
  workState: AgentTaskStateSchema.optional(),
  provider: z.string().min(1),
  model: z.string().min(1),
  lastEventSequence: z.number().int().min(-1),
  cancellationRequestedAt: z.string().datetime().nullable(),
  /** Set while a pause the user asked for waits for the run's next step boundary. */
  pauseRequestedAt: z.string().datetime().nullable().optional(),
  completedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  /**
   * How long the row has sat untouched, measured on the server that read it. A
   * client cannot compute this from `updatedAt` without sharing the server's
   * clock, and a run whose executor died stops moving `updatedAt` while its
   * state stays active, which is the only way to tell a working run from a
   * stranded one.
   *
   * Optional because a server older than this field sends no such key, and a
   * client must not read that silence as "this run has been quiet for 0 ms".
   * Absent means unknown, and every consumer owes an unknown run the benefit of
   * the doubt: treat it as alive, exactly as before the field existed.
   */
  staleForMs: z.number().int().min(0).optional(),
  pendingApproval: CloudAgentPendingApprovalSchema.optional(),
  pendingInput: CloudAgentPendingInputSchema.optional(),
  pendingDeviceStep: CloudAgentPendingDeviceStepSchema.optional(),
  pendingSteers: z.array(CloudAgentRunSteerSchema).max(MAX_CLOUD_AGENT_PENDING_STEERS).optional(),
  usage: CloudAgentRunUsageSchema.optional(),
});

export const CloudAgentRunSnapshotPageSchema = z.object({
  run: CloudAgentRunSchema,
  events: z.array(AgentEventEnvelopeSchema),
  nextAfterSequence: z.number().int().min(-1),
});

export const CloudAgentRunListPageSchema = z.object({
  runs: z.array(CloudAgentRunSchema),
  nextCursor: z.string().min(1).max(512).nullable(),
});

export const CloudAgentRunCancellationResponseSchema = z.object({
  run: CloudAgentRunSchema,
});

export const CloudAgentRunSteerResponseSchema = z.object({
  run: CloudAgentRunSchema,
  steer: CloudAgentRunSteerSchema,
});

export const CloudAgentRunSteerWithdrawResponseSchema = z.object({
  run: CloudAgentRunSchema,
});

export type CloudAgentOriginSurface = z.infer<typeof CloudAgentOriginSurfaceSchema>;
export type CloudAgentWorkMode = z.infer<typeof CloudAgentWorkModeSchema>;
export type CloudAgentRun = z.infer<typeof CloudAgentRunSchema>;
export type CloudAgentRunSnapshotReply = z.input<typeof CloudAgentRunSnapshotPageSchema>;
export type CloudAgentRunReply = z.input<typeof CloudAgentRunCancellationResponseSchema>;
export type CloudAgentPendingApproval = z.infer<typeof CloudAgentPendingApprovalSchema>;
export type CloudAgentPendingInput = z.infer<typeof CloudAgentPendingInputSchema>;
export type CloudAgentPendingDeviceStep = z.infer<typeof CloudAgentPendingDeviceStepSchema>;
export type CloudAgentRunUsage = z.infer<typeof CloudAgentRunUsageSchema>;
export type CloudAgentRunSteer = z.infer<typeof CloudAgentRunSteerSchema>;
export type CloudAgentRunSteerResponse = z.infer<typeof CloudAgentRunSteerResponseSchema>;
export type CloudAgentRunSteerWithdrawResponse = z.infer<
  typeof CloudAgentRunSteerWithdrawResponseSchema
>;

export interface CloudAgentRunSnapshotPage {
  run: CloudAgentRun;
  events: AgentEventEnvelope[];
  nextAfterSequence: number;
}

export interface CloudAgentRunListPage {
  runs: CloudAgentRun[];
  nextCursor: string | null;
}

export function managedCloudAgentRunPath(runId: string): string {
  const parsed = z.string().uuid().parse(runId);
  return `${MANAGED_CLOUD_AGENT_RUNS_BASE_PATH}/${encodeURIComponent(parsed)}`;
}

const STEERABLE_RUN_STATES: ReadonlySet<AgentTaskState> = new Set<AgentTaskState>([
  'queued',
  'planning',
  'running',
  'resuming',
]);

export function isCloudAgentRunSteerable(
  run: Pick<CloudAgentRun, 'state' | 'workState' | 'pauseRequestedAt' | 'cancellationRequestedAt'>,
): boolean {
  return (
    STEERABLE_RUN_STATES.has(run.workState ?? run.state) &&
    !run.pauseRequestedAt &&
    !run.cancellationRequestedAt
  );
}

export function isCloudAgentRunFollowBoundary(state: AgentTaskState): boolean {
  return state !== 'queued' && state !== 'running';
}
