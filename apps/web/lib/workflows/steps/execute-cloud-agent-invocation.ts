import { observeFreeLaneAttemptFailure } from '@/lib/services/free-lane/runtime-state-service';
import { withCloudAgentRunCancellation } from '@/lib/services/cloud-agent-run-cancellation';
import 'server-only';
import {
  contextPolicySnapshotIsCurrent,
  CONTEXT_POLICY_RESTART_CODE,
  CONTEXT_POLICY_RESTART_MESSAGE,
} from '@/lib/services/context-policy-snapshot';

import {
  GENERATED_FILE_SURFACES,
  GENERATED_FIGURE_IDENTITY_PATTERN,
  MCP_BACKGROUND_TASK_STATUSES,
  parseInteractiveCardDelta,
} from '@agiworkforce/cloud-contracts';
import type { InteractiveCard, RedactedThinkingBlock, ThinkingBlock } from '@agiworkforce/types';
import type { AgentTaskState } from '@agiworkforce/types/protocol';
import { z } from 'zod';
import { FatalError, RetryableError, getWorkflowMetadata, getWritable } from 'workflow';

import { ADAPTER_PROVIDERS } from '@/app/api/llm/v1/chat/completions/lib/adapter-providers';
import { buildApprovalCheckpointRequest } from '@/app/api/llm/v1/chat/completions/lib/approval-checkpoint-request';
import type { ProviderStreamShape } from '@/app/api/llm/v1/chat/completions/lib/tool-loop-anthropic';
import {
  EMPTY_CONNECTOR_TOOL_PERMISSIONS,
  loadConnectorToolPermissions,
  scopeConnectorPermissionsToTurn,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import { managedConversationGrantScope } from '@/app/api/llm/v1/chat/completions/lib/connector-tool-session-grants';
import { unreadSilenceMs } from '@/app/api/llm/v1/chat/completions/lib/provider-deadlines';
import {
  runResearchLoop,
  usageOfFailedResearchTurn,
  type ResearchLoopCheckpoint,
  type ResearchOperationExecutor,
  type ResearchSteerRecord,
  type ResearchToolRecord,
  type ResearchTurnRecord,
} from '@/app/api/llm/v1/chat/completions/lib/research-loop';
import {
  giveUpEarlierTurn,
  isEarlierTurnFrame,
} from '@/app/api/llm/v1/chat/completions/lib/replaced-turn';
import { buildResearchRunOptions } from '@/app/api/llm/v1/chat/completions/lib/research-run-options';
import { bookSupersededWorkflowSpend } from '@/lib/workflows/superseded-workflow-spend';
import {
  createTurnTiming,
  markTurnTiming,
  runWithTurnTiming,
  TURN_TIMING_SEGMENT,
} from '@/app/api/llm/v1/chat/completions/lib/turn-timing';
import { reportStepTiming } from '@/app/api/llm/v1/chat/completions/lib/turn-timing-report';
import { DEFAULT_TOOL_APPROVAL_POLICY } from '@shared/types/toolApprovalPolicy';
import { withRunTaskToolGrants } from '@/lib/services/cloud-agent-run-task-grants';
import {
  createFailoverPlan,
  retargetMessagesToModel,
} from '@/app/api/llm/v1/chat/completions/lib/managed-failover';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { ProcessedRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import { keepCreditCallAlive } from '@/lib/services/credit-call-life';
import {
  runToolLoop,
  type CollectedProviderLine,
  type FetchedSource,
  type PendingToolCall,
  type ServerToolResultSignal,
  type ServerToolStartSignal,
  type ToolLoopProviderStepResult,
  type ToolLoopToolResult,
} from '@/app/api/llm/v1/chat/completions/lib/tool-loop';
import { makeUserConnectorExecutor } from '@/lib/user-connector-tools';
import {
  cloudAgentWorkflowStopRequested,
  isCloudAgentRunPauseRequested,
  saveCloudAgentApprovalCheckpoint,
  saveCloudAgentCallerCheckpoint,
  saveCloudAgentDeviceCheckpoint,
  saveCloudAgentInputCheckpoint,
  saveCloudAgentPauseCheckpoint,
  takeCloudAgentRunSteers,
} from '@/lib/services/cloud-agent-run-service';
import { createCloudAgentEventJournal } from '@/lib/services/cloud-agent-event-journal';
import {
  getCloudAgentExecutionUsage,
  markCloudAgentProviderOperationAbsorbed,
} from '@/lib/services/cloud-agent-execution-service';
import { recordCloudAgentRunAlive } from '@/lib/services/cloud-agent-run-liveness';
import {
  CLOUD_AGENT_RESEARCH_HANDOFF_AFTER_MS,
  CLOUD_AGENT_RESEARCH_INVOCATION_DEADLINE_MS,
  CLOUD_AGENT_RESEARCH_SYNTHESIS_WINDOW_MS,
  CLOUD_AGENT_IN_FLIGHT_WINDOW_MS,
  CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
  DURABLE_STEP_LIVENESS_INTERVAL_MS,
} from '@/lib/deadline-policy';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import type { GeneratedFileRef } from '@/lib/server/container-files';
import type { GeneratedFileWire } from '@/lib/server/generated-file-persist';
import type {
  ObservedProviderUsage,
  ProviderUsageObservation,
} from '@/lib/services/managed-usage-accounting-service';
import type { SameKeys } from '@/lib/schema-key-guard';
import { executeCloudAgentOperation } from '../cloud-agent-operation-executor';
import {
  connectorToolNames,
  createCloudAgentToolPermissionGate,
} from '../cloud-agent-tool-permission-gate';
import {
  cloudAgentWorkflowBillingKey,
  parseCloudAgentWorkflowInput,
  rehydrateCloudAgentWorkflowRequest,
  type CloudAgentWorkflowInput,
} from '../cloud-agent-workflow-input';
import { continuationRequest, workflowContinuation } from '../cloud-agent-workflow-continuation';
import { projectCloudAgentWorkflowChunk } from '../cloud-agent-workflow-stream';
import { createBoundedDurableWriter } from '../durable-stream-write';
import { DURABLE_STEP_LIVENESS_FRAME, withStepLiveness } from '../durable-step-liveness';
import { DURABLE_STREAM_OPEN_FRAME } from '../durable-stream-liveness';
import { reportUnreadableStream, writeDurableFrames } from './durable-stream-frames';
import {
  settleWorkflowInvocation,
  type WorkflowTerminalOutcome,
} from './settle-workflow-invocation';

const ProviderCallObservationSchema = z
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
const providerCallObservationSchemaCoversObservation: SameKeys<
  z.infer<typeof ProviderCallObservationSchema>,
  ProviderUsageObservation
> = true;
void providerCallObservationSchemaCoversObservation;

const UsageSchema = z
  .object({
    providerCalls: z.number().int().nonnegative(),
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    cacheReadTokens: z.number().int().nonnegative(),
    cacheWriteTokens: z.number().int().nonnegative(),
    cacheWrite1hTokens: z.number().int().nonnegative(),
    cacheWrite12hTokens: z.number().int().nonnegative().optional(),
    reasoningTokens: z.number().int().nonnegative(),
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
    absorbedMicrousd: z.number().nonnegative().optional(),
    providerCostDollars: z.number().finite().nonnegative().optional(),
    providerCallObservations: z.array(ProviderCallObservationSchema).optional(),
  })
  .strict();
const usageSchemaCoversObservedProviderUsage: SameKeys<
  z.infer<typeof UsageSchema>,
  ObservedProviderUsage
> = true;
void usageSchemaCoversObservedProviderUsage;

const PendingToolCallSchema = z
  .object({
    id: z.string().min(1),
    qualifiedName: z.string().min(1),
    args: z.record(z.string(), z.unknown()),
    argsMalformed: z.literal(true).optional(),
  })
  .strict();
const pendingToolCallSchemaCoversPendingToolCall: SameKeys<
  z.infer<typeof PendingToolCallSchema>,
  PendingToolCall
> = true;
void pendingToolCallSchemaCoversPendingToolCall;

const SourceSchema = z
  .object({
    url: z.string(),
    title: z.string(),
    snippet: z.string().optional(),
    date: z.string().optional(),
  })
  .strict();
const sourceSchemaCoversFetchedSource: SameKeys<z.infer<typeof SourceSchema>, FetchedSource> = true;
void sourceSchemaCoversFetchedSource;

const GeneratedFileRefSchema = z
  .object({
    provider: z.enum(['openai', 'anthropic', 'google']),
    filename: z.string().optional(),
    containerId: z.string().optional(),
    fileId: z.string().optional(),
  })
  .strict();
const generatedFileRefSchemaCoversGeneratedFileRef: SameKeys<
  z.infer<typeof GeneratedFileRefSchema>,
  GeneratedFileRef
> = true;
void generatedFileRefSchemaCoversGeneratedFileRef;

const GeneratedFileWireSchema = z
  .object({
    id: z.string().min(1),
    file_name: z.string().min(1),
    mime_type: z.string(),
    uri: z.string().min(1),
    byte_count: z.number().nonnegative(),
    kind: z.string(),
    checksum_sha256: z.string(),
    render_identity: z.string().regex(GENERATED_FIGURE_IDENTITY_PATTERN).optional(),
    surface: z.enum(GENERATED_FILE_SURFACES),
    previewable: z.boolean(),
  })
  .strict();
const generatedFileWireSchemaCoversGeneratedFileWire: SameKeys<
  z.infer<typeof GeneratedFileWireSchema>,
  GeneratedFileWire
> = true;
void generatedFileWireSchemaCoversGeneratedFileWire;

const ServerToolStartSignalSchema = z.object({ toolCallId: z.string(), name: z.string() }).strict();
const serverToolStartSignalSchemaCoversSignal: SameKeys<
  z.infer<typeof ServerToolStartSignalSchema>,
  ServerToolStartSignal
> = true;
void serverToolStartSignalSchemaCoversSignal;

const ServerToolResultSignalSchema = z
  .object({
    toolCallId: z.string(),
    name: z.string(),
    sources: z.array(SourceSchema),
    elapsedMs: z.number(),
  })
  .strict();
const serverToolResultSignalSchemaCoversSignal: SameKeys<
  z.infer<typeof ServerToolResultSignalSchema>,
  ServerToolResultSignal
> = true;
void serverToolResultSignalSchemaCoversSignal;

const CollectedProviderLineSchema = z
  .object({
    line: z.string(),
    publicTextDelta: z.string().optional(),
    reasoningDelta: z.string().optional(),
    toolCallDelta: z.boolean().optional(),
    serverToolStart: ServerToolStartSignalSchema.optional(),
    serverToolResults: z.array(ServerToolResultSignalSchema).optional(),
    providerToolRan: z.boolean().optional(),
    serverFetchSources: z.array(SourceSchema).optional(),
    serverFetchToolCallId: z.string().optional(),
    toolCallDrafts: z
      .array(z.object({ index: z.number().int().nonnegative(), name: z.string() }).strict())
      .optional(),
    searchActivity: z.boolean().optional(),
  })
  .strict();
const collectedProviderLineSchemaCoversLine: SameKeys<
  z.infer<typeof CollectedProviderLineSchema>,
  CollectedProviderLine
> = true;
void collectedProviderLineSchemaCoversLine;

const SignedThinkingBlockSchema = z
  .object({
    type: z.literal('thinking'),
    thinking: z.string(),
    signature: z.string().optional(),
  })
  .strict();
const thinkingBlockSchemaCoversThinkingBlock: SameKeys<
  z.infer<typeof SignedThinkingBlockSchema>,
  ThinkingBlock
> = true;
void thinkingBlockSchemaCoversThinkingBlock;

const RedactedThinkingBlockSchema = z
  .object({
    type: z.literal('redacted_thinking'),
    data: z.string(),
  })
  .strict();
const redactedThinkingBlockSchemaCoversBlock: SameKeys<
  z.infer<typeof RedactedThinkingBlockSchema>,
  RedactedThinkingBlock
> = true;
void redactedThinkingBlockSchemaCoversBlock;

const ThinkingBlockSchema = z.discriminatedUnion('type', [
  SignedThinkingBlockSchema,
  RedactedThinkingBlockSchema,
]);

const BlockOrderEntrySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('thinking'), index: z.number().int().nonnegative() }).strict(),
  z
    .object({
      type: z.literal('text'),
      start: z.number().int().nonnegative(),
      end: z.number().int().nonnegative(),
    })
    .strict(),
  z.object({ type: z.literal('tool_use'), id: z.string().min(1) }).strict(),
]);

const ProviderStreamErrorSchema = z
  .object({
    message: z.string(),
    code: z.string().optional(),
    retryable: z.boolean().optional(),
  })
  .strict();

const ProviderStreamShapeSchema = z
  .object({
    chunks: z.number().int().nonnegative(),
    textChunks: z.number().int().nonnegative(),
    textChars: z.number().int().nonnegative(),
    thinkingChunks: z.number().int().nonnegative(),
    thinkingChars: z.number().int().nonnegative(),
    toolStarts: z.number().int().nonnegative(),
    stopChunks: z.number().int().nonnegative(),
    wireEvents: z.number().int().nonnegative(),
    upstreamModel: z.string().min(1).optional(),
    upstreamProvider: z.string().min(1).optional(),
    upstreamFrameShape: z
      .object({
        frames: z.number().int().nonnegative(),
        contentFrames: z.number().int().nonnegative(),
        contentChars: z.number().int().nonnegative(),
        reasoningFrames: z.number().int().nonnegative(),
        reasoningChars: z.number().int().nonnegative(),
        reasoningDetailFrames: z.number().int().nonnegative(),
        reasoningDetailItems: z.number().int().nonnegative(),
        toolCallFrames: z.number().int().nonnegative(),
        finishFrames: z.number().int().nonnegative(),
      })
      .strict()
      .optional(),
  })
  .strict();
const providerStreamShapeSchemaCoversTrace: SameKeys<
  z.infer<typeof ProviderStreamShapeSchema>,
  ProviderStreamShape
> = true;
void providerStreamShapeSchemaCoversTrace;

/** A step whose spend is nobody's charge is left out of what the run is billed, and booked when it settles. */
function providerReceipt(usage: ObservedProviderUsage): Record<string, unknown> {
  return {
    ...usage,
    ...(usage.providerCalls === 0 && usage.absorbedMicrousd ? { absorbed: true } : {}),
  };
}

const ProviderStepResultSchema = z
  .object({
    lines: z.array(CollectedProviderLineSchema).optional(),
    providerError: ProviderStreamErrorSchema.optional(),
    finishReason: z.string().nullable(),
    pendingToolCalls: z.array(PendingToolCallSchema),
    textContent: z.string(),
    publicTextTail: z.string(),
    generatedFileRefs: z.array(GeneratedFileRefSchema),
    thinkingBlocks: z.array(ThinkingBlockSchema),
    blockOrder: z.array(BlockOrderEntrySchema).optional(),
    canonicalText: z.string(),
    usage: UsageSchema,
    providerTrace: ProviderStreamShapeSchema.optional(),
    outsideContentSeen: z.literal(true).optional(),
  })
  .strict();
const providerStepResultSchemaCoversStepResult: SameKeys<
  z.infer<typeof ProviderStepResultSchema>,
  ToolLoopProviderStepResult
> = true;
void providerStepResultSchemaCoversStepResult;

export function parseCloudAgentProviderStepResult(
  value: unknown,
): z.infer<typeof ProviderStepResultSchema> {
  return ProviderStepResultSchema.parse(value);
}

const ToolResultSchema = z
  .object({
    content: z.string(),
    isError: z.boolean(),
    retainedReference: z.string().uuid().optional(),
    loadedTools: z.array(z.string().min(1)).optional(),
    searchOutcome: z.enum(['no_results', 'results_left_out', 'allowance_spent']).optional(),
    unavailable: z.boolean().optional(),
    unavailableFamily: z.literal('execution').optional(),
    interactiveCard: z
      .custom<InteractiveCard>((value) => parseInteractiveCardDelta({ card: value }) !== null)
      .optional(),
    source: SourceSchema.optional(),
    sources: z.array(SourceSchema).optional(),
    pngResults: z.array(z.string()).optional(),
    pageImages: z
      .array(
        z
          .object({
            page: z.number().int().positive(),
            mimeType: z.literal('image/png'),
            base64: z.string(),
          })
          .strict(),
      )
      .optional(),
    generatedFiles: z.array(GeneratedFileWireSchema).optional(),
    inputRequired: z
      .object({
        inputRequests: z.record(z.string(), z.unknown()),
        requestState: z.string().optional(),
      })
      .optional(),
    backgroundTask: z
      .object({
        id: z.string().uuid(),
        status: z.enum(MCP_BACKGROUND_TASK_STATUSES),
        statusMessage: z.string().nullable(),
      })
      .strict()
      .optional(),
    scriptCalls: z
      .array(
        z
          .object({
            name: z.string(),
            status: z.enum(['completed', 'failed', 'refused']),
            elapsedMs: z.number().nonnegative(),
          })
          .strict(),
      )
      .optional(),
    freeTrialSpendMicrousd: z.number().nonnegative().optional(),
    untrustedContent: z.boolean().optional(),
    deviceScreenshot: z
      .object({ mimeType: z.literal('image/png'), base64: z.string().min(1) })
      .strict()
      .optional(),
  })
  .strict();
const toolResultSchemaCoversToolLoopToolResult: SameKeys<
  z.infer<typeof ToolResultSchema>,
  ToolLoopToolResult
> = true;
void toolResultSchemaCoversToolLoopToolResult;

export function parseCloudAgentToolResult(value: unknown): z.infer<typeof ToolResultSchema> {
  return ToolResultSchema.parse(value);
}

const ResearchSourceAddSchema = z
  .object({
    url: z.string().min(1),
    title: z.string(),
    snippet: z.string().optional(),
    date: z.string().optional(),
    retrievedAt: z.string().optional(),
  })
  .strict();

const ResearchTurnRecordSchema = z
  .object({
    text: z.string(),
    finishReason: z.string().nullable(),
    searchEvents: z.number().int().nonnegative(),
    hostedSearches: z
      .object({
        answered: z.number().int().nonnegative(),
        failed: z.number().int().nonnegative(),
      })
      .strict()
      .optional(),
    hadToolCalls: z.boolean(),
    toolCalls: z.array(
      z
        .object({
          id: z.string().min(1),
          name: z.string(),
          args: z.record(z.string(), z.unknown()),
        })
        .strict(),
    ),
    promptTokens: z.number().nonnegative(),
    completionTokens: z.number().nonnegative(),
    canonicalText: z.string(),
    thinkingBlocks: z.array(ThinkingBlockSchema),
    blockOrder: z.array(BlockOrderEntrySchema).optional(),
    sourceAdds: z.array(ResearchSourceAddSchema),
    usage: UsageSchema,
  })
  .strict();
const researchTurnRecordSchemaCoversRecord: SameKeys<
  z.infer<typeof ResearchTurnRecordSchema>,
  ResearchTurnRecord
> = true;
void researchTurnRecordSchemaCoversRecord;

const ResearchToolRecordSchema = z
  .object({
    content: z.string(),
    isError: z.boolean(),
    sourceAdds: z.array(ResearchSourceAddSchema),
    readsUntrustedContent: z.boolean(),
    outcome: z.enum(['ran', 'refused']),
    usageLimit: z
      .object({
        message: z.string(),
        status: z.number().int(),
        code: z.string(),
        limitContext: z
          .object({ resetsAt: z.string().nullable(), alternativeModel: z.string().nullable() })
          .strict()
          .nullable(),
      })
      .strict()
      .optional(),
  })
  .strict();
const researchToolRecordSchemaCoversRecord: SameKeys<
  z.infer<typeof ResearchToolRecordSchema>,
  ResearchToolRecord
> = true;
void researchToolRecordSchemaCoversRecord;

const ResearchSteerRecordSchema = z
  .object({
    steers: z.array(z.object({ id: z.string().min(1), text: z.string() }).strict()),
  })
  .strict();
const researchSteerRecordSchemaCoversRecord: SameKeys<
  z.infer<typeof ResearchSteerRecordSchema>,
  ResearchSteerRecord
> = true;
void researchSteerRecordSchemaCoversRecord;

function researchOperations(
  db: ReturnType<typeof getNeonDb>,
  input: CloudAgentWorkflowInput,
  billingIdempotencyKey: string,
): ResearchOperationExecutor {
  return {
    turn: ({ operationKey, payload, execute }) =>
      executeCloudAgentOperation<ResearchTurnRecord>(db, {
        userId: input.userId,
        runId: input.runId,
        billingIdempotencyKey,
        operationKey,
        operationKind: 'provider',
        retrySafety: 'unsafe',
        payload,
        resultSchema: ResearchTurnRecordSchema,
        execute,
        usage: (result) => ({ ...result.usage }),
        failureUsage: (error) => {
          const spent = usageOfFailedResearchTurn(error);
          return spent ? { ...spent } : null;
        },
      }),
    tool: ({ operationKey, payload, execute }) =>
      executeCloudAgentOperation<ResearchToolRecord>(db, {
        userId: input.userId,
        runId: input.runId,
        billingIdempotencyKey,
        operationKey,
        operationKind: 'tool',
        retrySafety: 'unsafe',
        payload,
        resultSchema: ResearchToolRecordSchema,
        execute,
      }),
    steers: ({ operationKey, payload, execute }) =>
      executeCloudAgentOperation<ResearchSteerRecord>(db, {
        userId: input.userId,
        runId: input.runId,
        billingIdempotencyKey,
        operationKey,
        operationKind: 'tool',
        retrySafety: 'unsafe',
        payload,
        resultSchema: ResearchSteerRecordSchema,
        execute,
      }),
  };
}

function researchContinuation(
  input: CloudAgentWorkflowInput,
  serving: ProcessedRequest,
  checkpoint: ResearchLoopCheckpoint,
): CloudAgentWorkflowInput {
  return parseCloudAgentWorkflowInput(
    JSON.parse(
      JSON.stringify({
        ...input,
        processed: continuationRequest(serving),
        research: {
          ...input.research,
          checkpoint: {
            ...checkpoint,
            messages: retargetMessagesToModel(
              checkpoint.messages,
              input.processed,
              serving.chatRequest.model,
            ),
          },
        },
      }),
    ),
  );
}

type WorkflowInvocationResult =
  | { kind: 'continue'; input: CloudAgentWorkflowInput }
  | { kind: 'terminal'; outcome: WorkflowTerminalOutcome }
  /** The request-scoped transport took the turn over; this run owns nothing of it. */
  | { kind: 'superseded' };

function currentWorkflowRunId(): string | null {
  try {
    return getWorkflowMetadata().workflowRunId;
  } catch (error) {
    logger.warn({ error }, 'A durable step could not read its workflow run id');
    return null;
  }
}

export async function executeCloudAgentWorkflowInvocation(
  rawInput: CloudAgentWorkflowInput,
): Promise<WorkflowInvocationResult> {
  'use step';

  const timing = createTurnTiming();
  const stepTiming = rawInput.continuation
    ? null
    : reportStepTiming(timing, {
        turnId: rawInput.processed.requestId,
        provider: rawInput.processed.provider,
        model: rawInput.processed.chatRequest.model,
      });
  try {
    return await runWithTurnTiming(timing, () => runCloudAgentWorkflowInvocation(rawInput));
  } finally {
    stepTiming?.end();
  }
}

async function runCloudAgentWorkflowInvocation(
  rawInput: CloudAgentWorkflowInput,
): Promise<WorkflowInvocationResult> {
  const openFrameWritten = writeDurableFrames(rawInput.runId, 'open', [DURABLE_STREAM_OPEN_FRAME]);
  openFrameWritten.catch(() => undefined);

  const input = parseCloudAgentWorkflowInput(rawInput);
  const db = getNeonDb();
  const managedUsageDb = createClaimedUserScopedDb(db, {
    userId: input.userId,
    organizationId: input.processed.organizationId ?? null,
  });
  // Rehydrate onto the side the discriminant names. A free-trial turn must come
  // back as `processed.freeTrial` so the tool loop applies the free output cap
  // rather than the managed per-step reservation -- durable is a transport
  // choice, not a licence to skip the tier's budget.
  const processed = rehydrateCloudAgentWorkflowRequest(input, managedUsageDb);
  if (!processed.creditFunded || !processed.managedUsage) {
    return runRestoredInvocation(input, processed, managedUsageDb, openFrameWritten);
  }
  const stopSigning = keepCreditCallAlive(processed.managedUsage);
  try {
    return await runRestoredInvocation(input, processed, managedUsageDb, openFrameWritten);
  } finally {
    stopSigning();
  }
}

async function runRestoredInvocation(
  input: CloudAgentWorkflowInput,
  processed: ProcessedRequest,
  managedUsageDb: DatabaseAdapter,
  openFrameWritten: Promise<unknown>,
): Promise<WorkflowInvocationResult> {
  const db = getNeonDb();
  markTurnTiming(TURN_TIMING_SEGMENT.stepRestore);

  const reloadConnectorPermissions = async () =>
    scopeConnectorPermissionsToTurn(
      await loadConnectorToolPermissions(
        managedUsageDb,
        input.userId,
        processed.organizationId ?? null,
        managedConversationGrantScope(
          processed.conversationId,
          processed.conversationIsTemporary === true,
        ),
      ),
      {
        temporary: processed.conversationIsTemporary === true,
        disabledConnectorIds: processed.chatRequest.disabled_connector_ids,
      },
    );
  const policySnapshotCurrent = contextPolicySnapshotIsCurrent(
    managedUsageDb,
    input.userId,
    processed.organizationId ?? null,
    processed.contextPolicySnapshot,
  );
  const connectorPermissionsLoaded =
    input.connectorPermissions || input.mcpTools.some((tool) => tool.origin === 'connector')
      ? reloadConnectorPermissions()
      : Promise.resolve(EMPTY_CONNECTOR_TOOL_PERMISSIONS);
  connectorPermissionsLoaded.catch(() => undefined);
  const policyCurrent = await policySnapshotCurrent;
  await openFrameWritten;
  if (!policyCurrent) {
    throw Object.assign(new FatalError(CONTEXT_POLICY_RESTART_MESSAGE), {
      code: CONTEXT_POLICY_RESTART_CODE,
    });
  }
  // The run's Allow for this task grants, as the approve route read them for
  // this leg, laid over the verdicts this step just reloaded.
  const currentConnectorPermissions = withRunTaskToolGrants(
    await connectorPermissionsLoaded,
    new Set(input.taskToolGrants ?? []),
    input.toolApprovalPolicy ?? DEFAULT_TOOL_APPROVAL_POLICY,
  );
  markTurnTiming(TURN_TIMING_SEGMENT.stepPolicy);
  const billingLedgerKey = cloudAgentWorkflowBillingKey(input.billing);
  const connectorExecutor = input.mcpTools.some((tool) => tool.origin === 'connector')
    ? makeUserConnectorExecutor(input.userId, input.processed.organizationId ?? null)
    : undefined;
  const toolPermissionGate = createCloudAgentToolPermissionGate(db, {
    userId: input.userId,
    organizationId: input.processed.organizationId ?? null,
    connectorToolNames: connectorToolNames(input.mcpTools),
    conversationId: processed.conversationId,
    temporary: processed.conversationIsTemporary === true,
    disabledConnectorIds: processed.chatRequest.disabled_connector_ids,
  });
  let nextInput: CloudAgentWorkflowInput | null = null;
  let approvalCheckpointSaved = false;
  let inputCheckpointSaved = false;
  let pauseCheckpointSaved = false;
  let reportedFailure = false;
  // Set by the tool loop where it ends a provider block as the declined sentence.
  let safetyDeclined = false;
  let providerFault = false;
  // False only when the blocked leg continued an answer already on screen.
  let declinedSentenceShown = true;
  let lastStopReason: string | undefined;
  let reportedFailureCode: string | undefined;
  let lastTaskState: AgentTaskState | undefined;
  const cancellation = new AbortController();
  const workflowRunId = currentWorkflowRunId();
  let superseded = false;
  const stopRequested = async (): Promise<boolean> => {
    const stop = await cloudAgentWorkflowStopRequested(db, {
      userId: input.userId,
      organizationId: input.processed.organizationId ?? null,
      runId: input.runId,
      workflowRunId,
    });
    if (stop === 'superseded' && !superseded) {
      superseded = true;
      logger.warn(
        { event: 'cloud_agent_workflow_superseded', runId: input.runId, workflowRunId },
        'The request-scoped transport took this turn over; the durable step stops',
      );
    }
    if (stop) cancellation.abort();
    return stop !== null;
  };
  let serving: ProcessedRequest = processed;
  const failover = createFailoverPlan(processed, {
    signal: cancellation.signal,
    isProviderDispatchable: (candidate) => Boolean(ADAPTER_PROVIDERS[candidate]),
    modelPolicy: processed.modelPolicy ?? null,
    ...(processed.freeLane ? { onAttemptFailure: observeFreeLaneAttemptFailure } : {}),
  });

  // Every invocation of a run works on one reservation, so each asks the run's
  // own ledger what has been spent: settlement charges by the same reading.
  const recordedUsage = () =>
    getCloudAgentExecutionUsage(db, {
      userId: input.userId,
      runId: input.runId,
      billingIdempotencyKey: billingLedgerKey,
    });
  const research = input.research;
  const invocationStartedAt = Date.now();
  const researchGenerator = research
    ? runResearchLoop(
        processed,
        { userId: input.userId, token: '' },
        {
          onProviderFault: (fault) => {
            providerFault = fault;
          },
          ...buildResearchRunOptions({
            processed,
            userId: input.userId,
            runId: input.runId,
            db: managedUsageDb,
            connectorIds: research.connectorIds,
            fileSources: research.fileSources,
            fileOutcome: research.fileOutcome,
            connectorPermissions: currentConnectorPermissions,
            toolApprovalPolicy: input.toolApprovalPolicy ?? DEFAULT_TOOL_APPROVAL_POLICY,
            signal: cancellation.signal,
            failover: {
              next: (error, context) => {
                const attempt = failover.next(error, context);
                if (attempt) serving = attempt.processed;
                return attempt;
              },
            },
            onCancellationRequested: () => cancellation.abort(),
            onReportStored: () => undefined,
          }),
          operations: researchOperations(db, input, billingLedgerKey),
          recordedUsage,
          reloadConnectorPermissions,
          ...(research.checkpoint ? { resumeFrom: research.checkpoint } : {}),
          invocation: {
            startedAtMs: invocationStartedAt,
            handOffAfterMs: CLOUD_AGENT_RESEARCH_HANDOFF_AFTER_MS,
            synthesisStartsWithinMs: CLOUD_AGENT_RESEARCH_SYNTHESIS_WINDOW_MS,
            deadlineMs: CLOUD_AGENT_RESEARCH_INVOCATION_DEADLINE_MS,
            onCheckpoint: async (checkpoint) => {
              nextInput = researchContinuation(input, serving, checkpoint);
            },
          },
        },
      )
    : null;
  const journal = createCloudAgentEventJournal({ db, userId: input.userId, runId: input.runId });
  const generator =
    researchGenerator ??
    runToolLoop(processed, {
      onSafetyDeclined: (details) => {
        safetyDeclined = true;
        declinedSentenceShown = details?.sentenceShown !== false;
      },
      onProviderFault: (fault) => {
        providerFault = fault;
      },
      mcpTools: input.mcpTools,
      approvalMode: input.approvalMode,
      toolApprovalPolicy: input.toolApprovalPolicy,
      agentRunId: input.runId,
      connectorPermissions: currentConnectorPermissions,
      sessionGrantRefusal: (name, risk) => toolPermissionGate.refusalFor(name, risk),
      userId: input.userId,
      connectorExecutor,
      signal: cancellation.signal,
      resume: input.continuation?.resume,
      eventSessionId: input.continuation?.eventSessionId,
      eventTurnId: input.continuation?.eventTurnId,
      initialEventSequence: input.continuation?.initialEventSequence,
      initialCompletedSteps: input.continuation?.initialCompletedSteps,
      recordedUsage,
      invocationContinuation: input.continuation?.invocationContinuation,
      resumedFromPause: input.continuation?.resumedFromPause,
      maxDurationMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
      inFlightWindowMs: CLOUD_AGENT_IN_FLIGHT_WINDOW_MS,
      isCancellationRequested: stopRequested,
      failover: {
        next: (error, context) => {
          const attempt = failover.next(error, context);
          if (attempt) serving = attempt.processed;
          return attempt;
        },
      },
      shouldPropagateExecutionError: (error) =>
        error instanceof FatalError || error instanceof RetryableError,
      onProviderAttemptAbsorbed: (operationKey, absorbedMicrousd) =>
        markCloudAgentProviderOperationAbsorbed(db, {
          userId: input.userId,
          runId: input.runId,
          operationKey,
          ...(absorbedMicrousd === undefined ? {} : { absorbedMicrousd }),
        }),
      providerExecutor: ({ operationKey, step, request, execute, failureUsage }) =>
        executeCloudAgentOperation<ToolLoopProviderStepResult>(db, {
          userId: input.userId,
          runId: input.runId,
          billingIdempotencyKey: billingLedgerKey,
          operationKey,
          operationKind: 'provider',
          retrySafety: 'unsafe',
          payload: { step, request },
          resultSchema: ProviderStepResultSchema,
          execute: async () => {
            const { lines, ...persisted } = await execute();
            return persisted;
          },
          usage: (result) => providerReceipt(result.usage),
          failureUsage: () => {
            const spent = failureUsage();
            return spent ? providerReceipt(spent) : null;
          },
        }),
      toolExecutor: async ({ operationKey, retrySafety, toolCall, execute }) => {
        const refused = await toolPermissionGate.refusalFor(toolCall.qualifiedName);
        if (refused) return refused;
        return executeCloudAgentOperation<ToolLoopToolResult>(db, {
          userId: input.userId,
          runId: input.runId,
          billingIdempotencyKey: billingLedgerKey,
          operationKey,
          operationKind: 'tool',
          retrySafety,
          payload: toolCall,
          toolName: toolCall.qualifiedName,
          resultSchema: ToolResultSchema,
          execute,
          usage: (result) =>
            result.freeTrialSpendMicrousd
              ? { toolSpendMicrousd: result.freeTrialSpendMicrousd }
              : {},
        });
      },
      onInvocationCheckpoint: async (checkpoint) => {
        nextInput = workflowContinuation(input, serving, checkpoint);
        // `serving` can be a failover's copy taken while the earlier turn still stood.
        if (!processed.replacingQuestion) delete nextInput.processed.replacingQuestion;
      },
      ...(processed.replacingQuestion
        ? {
            giveUpEarlierTurn: async () => {
              const ended = await giveUpEarlierTurn({
                db: managedUsageDb,
                userId: input.userId,
                runId: input.runId,
                processed,
              });
              if (ended) cancellation.abort();
              return ended;
            },
          }
        : {}),
      isPauseRequested: () =>
        isCloudAgentRunPauseRequested(db, { userId: input.userId, runId: input.runId }),
      takeSteerMessages: () =>
        takeCloudAgentRunSteers(db, {
          userId: input.userId,
          organizationId: input.processed.organizationId ?? null,
          runId: input.runId,
        }),
      onPauseCheckpoint: async (checkpoint) => {
        await journal.flush();
        await saveCloudAgentPauseCheckpoint(db, {
          userId: input.userId,
          runId: input.runId,
          sessionId: checkpoint.sessionId,
          turnId: checkpoint.turnId,
          nextEventSequence: checkpoint.nextEventSequence,
          completedSteps: checkpoint.completedSteps,
          request: buildApprovalCheckpointRequest(
            processed.chatRequest,
            processed.callerToolFields,
            processed.turnAttachments,
            processed.modelSelection,
            processed.turnToolProhibition,
            checkpoint.toolSchemaState,
            processed.contextPolicySnapshot,
            processed.largeFileTurn,
            checkpoint.turnTrust ?? processed.untrustedContextPresent,
            processed.llmRequest.turnContext,
            processed.assistantContinuationSeed,
          ),
          messages: checkpoint.messages,
          events: checkpoint.events,
        });
        pauseCheckpointSaved = true;
      },
      onCallerToolCheckpoint: async (checkpoint) => {
        const saved = await saveCloudAgentCallerCheckpoint(db, {
          userId: input.userId,
          organizationId: input.processed.organizationId ?? null,
          runId: input.runId,
          sessionId: checkpoint.sessionId,
          turnId: checkpoint.turnId,
          nextEventSequence: checkpoint.nextEventSequence,
          completedSteps: checkpoint.completedSteps,
          request: buildApprovalCheckpointRequest(
            processed.chatRequest,
            processed.callerToolFields,
            processed.turnAttachments,
            processed.modelSelection,
            processed.turnToolProhibition,
            checkpoint.toolSchemaState,
            processed.contextPolicySnapshot,
            processed.largeFileTurn,
            checkpoint.turnTrust ?? processed.untrustedContextPresent,
            processed.llmRequest.turnContext,
            processed.assistantContinuationSeed,
          ),
          messages: checkpoint.messages,
          pendingToolCalls: checkpoint.pendingToolCalls,
          events: checkpoint.events,
        });
        approvalCheckpointSaved = true;
        return saved;
      },
      onApprovalCheckpoint: async (checkpoint) => {
        await journal.flush();
        await saveCloudAgentApprovalCheckpoint(db, {
          userId: input.userId,
          runId: input.runId,
          sessionId: checkpoint.sessionId,
          turnId: checkpoint.turnId,
          nextEventSequence: checkpoint.nextEventSequence,
          completedSteps: checkpoint.completedSteps,
          request: buildApprovalCheckpointRequest(
            processed.chatRequest,
            processed.callerToolFields,
            processed.turnAttachments,
            processed.modelSelection,
            processed.turnToolProhibition,
            checkpoint.toolSchemaState,
            processed.contextPolicySnapshot,
            processed.largeFileTurn,
            checkpoint.turnTrust ?? processed.untrustedContextPresent,
            processed.llmRequest.turnContext,
            processed.assistantContinuationSeed,
          ),
          messages: checkpoint.messages,
          pendingToolCalls: checkpoint.pendingToolCalls,
          events: checkpoint.events,
        });
        approvalCheckpointSaved = true;
      },
      onInputCheckpoint: async (checkpoint) => {
        await journal.flush();
        await saveCloudAgentInputCheckpoint(db, {
          userId: input.userId,
          runId: input.runId,
          sessionId: checkpoint.sessionId,
          turnId: checkpoint.turnId,
          nextEventSequence: checkpoint.nextEventSequence,
          completedSteps: checkpoint.completedSteps,
          request: buildApprovalCheckpointRequest(
            processed.chatRequest,
            processed.callerToolFields,
            processed.turnAttachments,
            processed.modelSelection,
            processed.turnToolProhibition,
            checkpoint.toolSchemaState,
            processed.contextPolicySnapshot,
            processed.largeFileTurn,
            checkpoint.turnTrust ?? processed.untrustedContextPresent,
            processed.llmRequest.turnContext,
            processed.assistantContinuationSeed,
          ),
          messages: checkpoint.messages,
          pendingToolCalls: checkpoint.pendingToolCalls,
          inputRequests: checkpoint.inputRequests,
          requestState: checkpoint.requestState,
          events: checkpoint.events,
        });
        inputCheckpointSaved = true;
      },
      onDeviceCheckpoint: async (checkpoint) => {
        await journal.flush();
        await saveCloudAgentDeviceCheckpoint(db, {
          userId: input.userId,
          runId: input.runId,
          sessionId: checkpoint.sessionId,
          turnId: checkpoint.turnId,
          nextEventSequence: checkpoint.nextEventSequence,
          completedSteps: checkpoint.completedSteps,
          request: buildApprovalCheckpointRequest(
            processed.chatRequest,
            processed.callerToolFields,
            processed.turnAttachments,
            processed.modelSelection,
            processed.turnToolProhibition,
            checkpoint.toolSchemaState,
            processed.contextPolicySnapshot,
            processed.largeFileTurn,
            checkpoint.turnTrust ?? processed.untrustedContextPresent,
            processed.llmRequest.turnContext,
            processed.assistantContinuationSeed,
          ),
          messages: checkpoint.messages,
          pendingToolCalls: checkpoint.pendingToolCalls,
          deviceStep: checkpoint.deviceStep,
          events: checkpoint.events,
        });
        inputCheckpointSaved = true;
      },
    });

  const writer = getWritable<Uint8Array>().getWriter();
  const stream = createBoundedDurableWriter(writer, {
    onUnreadable: reportUnreadableStream(input.runId, 'projection'),
  });
  try {
    for await (const paced of withStepLiveness(
      withCloudAgentRunCancellation(generator, {
        db,
        userId: input.userId,
        runId: input.runId,
        controller: cancellation,
        isStopRequested: stopRequested,
        // A task and a research run are left to work alone; a chat answer has a reader or none.
        ...(research || processed.chatRequest.work_mode === 'agiwork'
          ? {}
          : {
              unread: {
                requestId: processed.requestId,
                silenceMs: unreadSilenceMs({
                  model: processed.llmRequest.model,
                  effort: processed.llmRequest.effort,
                  usesTools: processed.answersWithoutTools !== true,
                }),
              },
            }),
      }),
      DURABLE_STEP_LIVENESS_INTERVAL_MS,
    )) {
      if (paced.kind === 'beat') {
        await journal.flush();
        await recordCloudAgentRunAlive(db, {
          userId: input.userId,
          organizationId: input.processed.organizationId ?? null,
          runId: input.runId,
        }).catch((error: unknown) => {
          logger.warn(
            { error, runId: input.runId },
            'A running step could not record that it is alive',
          );
        });
        await stream.write(new TextEncoder().encode(DURABLE_STEP_LIVENESS_FRAME));
        continue;
      }
      // A replaced step's events belong to no one: the request-scoped turn
      // writes the run's journal and stream from here on.
      if (superseded) continue;
      if (input.processed.replacingQuestion && isEarlierTurnFrame(paced.value)) {
        await stream.write(paced.value);
        continue;
      }
      for (const projected of projectCloudAgentWorkflowChunk(paced.value)) {
        if (projected.envelope) {
          await journal.append(projected.envelope);
          if (projected.envelope.event.type === 'error') {
            reportedFailure = true;
            reportedFailureCode ??= projected.envelope.event.code;
          }
          if (projected.envelope.event.type === 'task-state-changed') {
            lastTaskState = projected.envelope.event.state;
          }
          if (projected.envelope.event.type === 'stop') {
            lastStopReason = projected.envelope.event.reason;
          }
          if (
            research &&
            projected.envelope.event.type === 'stop' &&
            projected.envelope.event.reason === 'error'
          ) {
            reportedFailure = true;
          }
        }
        await stream.write(new TextEncoder().encode(projected.sse));
      }
    }
    await journal.flush();
  } finally {
    await journal.flush().catch((error: unknown) => {
      logger.warn(
        { error, runId: input.runId },
        'Buffered cloud agent events could not be journaled at step exit',
      );
    });
    writer.releaseLock();
  }

  // Nothing is settled: the turn's reservation belongs to the request-scoped
  // execution that replaced this one, and it finalizes the turn. What this run
  // already spent is booked as absorbed against that reservation.
  if (superseded) {
    await bookSupersededWorkflowSpend(
      db,
      managedUsageDb,
      { userId: input.userId, runId: input.runId, billing: input.billing },
      { provider: serving.provider, model: serving.chatRequest.model },
      workflowRunId,
    );
    return { kind: 'superseded' };
  }
  if (nextInput) return { kind: 'continue', input: nextInput };

  const outcome: WorkflowTerminalOutcome = pauseCheckpointSaved
    ? 'paused'
    : approvalCheckpointSaved || inputCheckpointSaved
      ? 'awaiting_input'
      : lastTaskState === 'cancelled'
        ? 'cancelled'
        : reportedFailure || lastTaskState === 'failed'
          ? 'failed'
          : 'completed';
  await settleWorkflowInvocation(input, outcome, serving, reportedFailureCode, {
    safetyDeclined: outcome === 'completed' && safetyDeclined,
    ...(declinedSentenceShown ? {} : { declinedSentenceShown: false }),
    safetyStopped: lastStopReason === 'refusal',
    ...(providerFault ? { providerFault } : {}),
  });
  return { kind: 'terminal', outcome };
}
