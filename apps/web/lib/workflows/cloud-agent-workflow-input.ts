import { z } from 'zod';
import { FREE_FUNDING_CLASSES } from '@/lib/billing/funding-class';
import { CLOUD_COMPUTER_SITE_MAX_LENGTH } from '@/lib/device-steps/cloud-computer-approval';
import { FREE_USAGE_FEATURES } from '@/lib/early-access/free-usage-constants';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  CallerToolResultsSchema,
  CallerToolObservationsSchema,
  CLOUD_COMPUTER_ACTION_CLASSES,
  MAX_DEVICE_STEP_IMAGE_BASE64_LENGTH,
  TOOL_APPROVAL_GUIDANCE_MAX_LENGTH,
  ToolApprovalActionHashSchema,
} from '@agiworkforce/cloud-contracts';
import { MAX_DEVICE_STEP_RESULT_LENGTH } from '@agiworkforce/local-runtime-contract';
import type { ProcessedRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import type {
  ApprovalMode,
  ResumeApproval,
  ResumeFromPause,
  ResumeDeviceResult,
  ResumeInputResponse,
  ToolApprovalDecision,
} from '@/app/api/llm/v1/chat/completions/lib/tool-loop';
import {
  isEffort,
  isResearchStep,
  PRODUCT_ANALYTICS_SURFACES,
  type Effort,
  type PromptCachePrivacyClass,
  type PromptCacheScope,
  type ResearchStep,
} from '@agiworkforce/types';
import type {
  ResearchLoopCheckpoint,
  ResearchSourceEntry,
} from '@/app/api/llm/v1/chat/completions/lib/research-loop';
import type {
  ResearchFileOutcome,
  ResearchFileSource,
} from '@/app/api/llm/v1/chat/completions/lib/research-sources';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import type { FreeTrialReservation } from '@/lib/services/free-trial-service';
import type { ManagedUsageRequestReservation } from '@/lib/services/managed-usage-request-service';
import { UsageAttributionSchema } from '@/lib/billing/usage-attribution';
import { TOOL_APPROVAL_POLICIES, type ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';
import { MAX_RUN_TASK_TOOL_GRANTS } from '@/app/api/llm/v1/chat/completions/lib/tool-approval-action';
import type {
  ConnectorToolPermissionEntry,
  ConnectorToolPermissions,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import type { RequestedParameters } from '@/app/api/llm/v1/chat/completions/lib/request-parameters';
import type { SameKeys } from '@/lib/schema-key-guard';
import {
  isManagedToolInventoryVersion,
  MANAGED_TOOL_INVENTORY_MESSAGE_NAME,
} from '@/app/api/llm/v1/chat/completions/lib/managed-tool-inventory';

const ThinkingConfigSchema = z
  .object({ type: z.string().min(1), budget_tokens: z.number().int().positive().optional() })
  .strict();
const thinkingConfigSchemaCoversLlmRequest: SameKeys<
  z.infer<typeof ThinkingConfigSchema>,
  NonNullable<ProcessedRequest['llmRequest']['thinking']>
> = true;
void thinkingConfigSchemaCoversLlmRequest;

const ManagedToolInventoryVersionSchema = z
  .number()
  .int()
  .positive()
  .refine(isManagedToolInventoryVersion, 'Unregistered managed tool inventory prompt version');

const MessageSchema = z
  .object({
    role: z.enum(['system', 'user', 'assistant', 'tool']),
    content: z.string(),
    multimodal_content: z.array(z.unknown()).optional(),
    tool_calls: z.array(z.unknown()).optional(),
    tool_call_id: z.string().optional(),
    effort: z.custom<Effort>((value) => isEffort(value)).optional(),
    __canonicalThinking: z.array(z.unknown()).optional(),
    __canonicalBlockOrder: z.array(z.unknown()).optional(),
    __retainedToolResultReference: z.string().uuid().optional(),
    __preloadedTools: z.array(z.string().min(1)).optional(),
    __toolReferences: z.array(z.string().min(1)).optional(),
    name: z.literal(MANAGED_TOOL_INVENTORY_MESSAGE_NAME).optional(),
    __managedToolInventoryVersion: ManagedToolInventoryVersionSchema.optional(),
  })
  .strict()
  .refine(
    (message) =>
      message.name === undefined
        ? message.__managedToolInventoryVersion === undefined
        : message.role === 'system' && message.__managedToolInventoryVersion !== undefined,
    'Managed tool inventory metadata requires a complete system slot',
  );
const messageSchemaCoversLlmRequest: SameKeys<
  z.infer<typeof MessageSchema>,
  ProcessedRequest['llmRequest']['messages'][number]
> = true;
void messageSchemaCoversLlmRequest;

const PROMPT_CACHE_PRIVACY_CLASSES = ['standard', 'temporary', 'zero_retention'] as const;
const promptCachePrivacyClassesCoverType: SameKeys<
  Record<PromptCachePrivacyClass, true>,
  Record<(typeof PROMPT_CACHE_PRIVACY_CLASSES)[number], true>
> = true;
void promptCachePrivacyClassesCoverType;

const PromptCacheScopeSchema = z
  .object({
    organizationId: z.string().nullable().optional(),
    userId: z.string().nullable().optional(),
    workspaceId: z.string().nullable().optional(),
    privacyClass: z.enum(PROMPT_CACHE_PRIVACY_CLASSES).optional(),
    promptVersion: z.string().nullable().optional(),
    reuse: z.enum(['conversation', 'single_use']).optional(),
    recentSessions: z
      .object({
        personal: z.number().int().nonnegative().optional(),
        shared: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
    repliesRecordEffort: z.boolean().optional(),
  })
  .strict();
const promptCacheScopeSchemaCoversScope: SameKeys<
  z.infer<typeof PromptCacheScopeSchema>,
  PromptCacheScope
> = true;
void promptCacheScopeSchemaCoversScope;

const ResponseFormatSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('json_object') }).strict(),
  z
    .object({
      type: z.literal('json_schema'),
      name: z.string(),
      schema: z.record(z.string(), z.unknown()),
      strict: z.boolean(),
    })
    .strict(),
]);

const RequestParametersSchema = z
  .object({
    top_p: z.number().finite().optional(),
    stop: z.array(z.string()).optional(),
    seed: z.number().int().optional(),
    frequency_penalty: z.number().finite().optional(),
    presence_penalty: z.number().finite().optional(),
    logit_bias: z.record(z.string(), z.number().finite()).optional(),
    user: z.string().optional(),
  })
  .strict();
const requestParametersSchemaCoversParameters: SameKeys<
  z.infer<typeof RequestParametersSchema>,
  RequestedParameters
> = true;
void requestParametersSchemaCoversParameters;

const LlmRequestSchema = z
  .object({
    model: z.string().min(1),
    messages: z.array(MessageSchema),
    temperature: z.number().finite().optional(),
    max_tokens: z.number().int().positive(),
    stream: z.boolean().optional(),
    tools: z.array(z.unknown()).optional(),
    deferredTools: z
      .array(z.object({ definition: z.unknown(), loaded: z.boolean() }).strict())
      .optional(),
    tool_choice: z.unknown().optional(),
    thinking_mode: z.boolean().optional(),
    thinking: ThinkingConfigSchema.optional(),
    effort: z.string().optional(),
    speed: z.literal('fast').optional(),
    usePromptCache: z.boolean().optional(),
    responseFormat: ResponseFormatSchema.optional(),
    requestParameters: RequestParametersSchema.optional(),
    promptCacheScope: PromptCacheScopeSchema.optional(),
    turnContext: z
      .object({ text: z.string().min(1), afterMessages: z.number().int().nonnegative() })
      .strict()
      .optional(),
  })
  .strict();
const llmRequestSchemaCoversProcessedRequest: SameKeys<
  z.infer<typeof LlmRequestSchema>,
  ProcessedRequest['llmRequest']
> = true;
void llmRequestSchemaCoversProcessedRequest;

const ProcessedRequestSchema = z
  .object({
    requestId: z.string().min(1),
    organizationId: z.string().uuid().nullable().optional(),
    chatRequest: z
      .object({
        model: z.string().min(1),
        messages: z.array(z.unknown()),
        work_mode: z.enum(['chat', 'agiwork']).optional(),
      })
      .passthrough(),
    conversationId: z.string().optional(),
    requestedModel: z.string().min(1),
    provider: z.string().min(1),
    estimatedCostMicrousd: z.number().finite().nonnegative().optional(),
    estimatedCostCents: z.number().finite().nonnegative(),
    estimatedPromptTokens: z.number().int().nonnegative(),
    maxTokens: z.number().int().positive(),
    usedFallback: z.boolean(),
    fallbackReason: z.string().optional(),
    originalModel: z.string().min(1),
    managedToolInventoryVersion: ManagedToolInventoryVersionSchema.optional(),
    fallbackModels: z.array(z.string().min(1)).optional(),
    subscriptionTier: z.string().min(1).optional(),
    resolvedTaskType: z.string().min(1),
    classifierConfidence: z.number().finite(),
    resolvedSlot: z.string().nullable(),
    quotaFeature: z.string().min(1),
    quotaWarningHeader: z.string().nullable(),
    isFlagshipRequest: z.boolean(),
    researchMode: z.boolean().optional(),
    indicResult: z.record(z.string(), z.unknown()),
    llmRequest: LlmRequestSchema,
    managedUsage: z.never().optional(),
    freeTrial: z.never().optional(),
  })
  .passthrough();

// The transport carries EITHER reservation, discriminated on `kind`. Durability
// is a property of the transport, not of the tier that paid for the turn: a
// free-trial turn is just as capable of outliving its client connection, and
// before this union it was the only tier that could not (AGI-126).
//
// `provider`/`model`/`quotaFeature` are listed because `reserveManagedUsageRequest`
// really returns them. The previous `.strict()` shape omitted all three, so every
// production reservation failed this parse -- see the regression test in
// cloud-agent-workflow-input.test.ts.
const ManagedBillingSchema = z
  .object({
    kind: z.literal('managed'),
    userId: z.string().min(1),
    idempotencyKey: z.string().min(8).max(128),
    requestHash: z.string().min(1),
    leaseToken: z.string().uuid(),
    estimatedCostMicrousd: z.number().finite().nonnegative().optional(),
    estimatedCostCents: z.number().finite().nonnegative(),
    quotaFeature: z.string().min(1).optional(),
    provider: z.string().min(1).optional(),
    model: z.string().min(1).optional(),
    routeId: z.string().min(1).nullable().optional(),
    fundedByUsageCredits: z.boolean().optional(),
    attribution: UsageAttributionSchema.optional(),
    artifactSubjectKey: z
      .string()
      .regex(/^(published|owned):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
      .optional(),
    unchargedDayMicrousd: z.number().finite().nonnegative().optional(),
    secondTry: z.literal(true).optional(),
  })
  .strict();

const FreeTrialBillingSchema = z
  .object({
    kind: z.literal('free_trial'),
    userId: z.string().min(1),
    requestId: z.string().min(1).max(256),
    reservedMicrousd: z.number().finite().nonnegative(),
    unmetered: z.literal(true).optional(),
    // Carried across the invocation boundary so a durable turn returns its
    // unspent global event headroom too. Dropping it here would leave every
    // durable event turn holding its whole reservation forever, which spends
    // the event budget at many times the real rate.
    eventBudget: z
      .object({ reservedMicrousd: z.number().finite().nonnegative() })
      .strict()
      .optional(),
    // Carried for the same reason, and because the durable steps build the
    // provider adapter from it: a turn the promotion pays for must stay on the
    // credential that reserved its spend.
    promotion: z
      .object({
        promotionId: z.string().min(1),
        credentialId: z.string().min(1),
        isolated: z.boolean(),
        reservedMicrousd: z.number().finite().nonnegative(),
      })
      .strict()
      .optional(),
    // A durable turn keeps the funding class and switched-off features it was
    // admitted with, so its tool calls obey the same kill switches.
    fundingClass: z.enum(FREE_FUNDING_CLASSES).optional(),
    disabledFeatures: z.array(z.enum(FREE_USAGE_FEATURES)).readonly().optional(),
    // The chat the turn served, so a durable turn's cost row still joins to it.
    conversationId: z.string().min(1).optional(),
    // The app the turn came from, for its cost row and product event.
    surface: z.enum(PRODUCT_ANALYTICS_SURFACES).optional(),
    // A hold cut to 0463's per-hold cap stays marked, so a durable turn that
    // runs out of it is not told the account's reset time.
    heldAtCap: z.literal(true).optional(),
    secondTry: z.literal(true).optional(),
  })
  .strict();

const BillingSchema = z.discriminatedUnion('kind', [ManagedBillingSchema, FreeTrialBillingSchema]);

const McpToolSchema = z
  .object({
    qualifiedName: z.string().min(1),
    serverId: z.string().min(1),
    toolName: z.string().min(1),
    description: z.string(),
    origin: z.enum(['operator', 'connector']).optional(),
    serverLabel: z.string().optional(),
    inputSchema: z.record(z.string(), z.unknown()),
    annotations: z.record(z.string(), z.unknown()).optional(),
    googleUserData: z.literal(true).optional(),
  })
  .strict();
const mcpToolSchemaCoversWebMcpToolDef: SameKeys<
  z.infer<typeof McpToolSchema>,
  WebMcpToolDef
> = true;
void mcpToolSchemaCoversWebMcpToolDef;

export type SerializedProcessedRequest = Omit<ProcessedRequest, 'managedUsage' | 'freeTrial'>;
export type SerializedManagedUsageReservation = Omit<ManagedUsageRequestReservation, 'db'> & {
  kind: 'managed';
};
export type SerializedFreeTrialReservation = FreeTrialReservation;

const managedBillingSchemaCoversReservation: SameKeys<
  z.infer<typeof ManagedBillingSchema>,
  SerializedManagedUsageReservation
> = true;
void managedBillingSchemaCoversReservation;
const freeTrialBillingSchemaCoversReservation: SameKeys<
  z.infer<typeof FreeTrialBillingSchema>,
  SerializedFreeTrialReservation
> = true;
void freeTrialBillingSchemaCoversReservation;

/** Whichever reservation paid for this turn, carried across the invocation boundary. */
export type CloudAgentWorkflowBilling =
  SerializedManagedUsageReservation | SerializedFreeTrialReservation;

export interface CloudAgentWorkflowInput {
  version: 1;
  runId: string;
  userId: string;
  processed: SerializedProcessedRequest;
  billing: CloudAgentWorkflowBilling;
  mcpTools: WebMcpToolDef[];
  approvalMode: ApprovalMode;
  toolApprovalPolicy?: ToolApprovalPolicy;
  connectorPermissions?: ConnectorToolPermissionEntry[];
  /** The run's Allow for this task grants when this leg started. */
  taskToolGrants?: string[];
  continuation?: {
    eventSessionId: string;
    eventTurnId: string;
    initialEventSequence: number;
    initialCompletedSteps: number;
    invocationContinuation: boolean;
    resume?: ResumeApproval;
    resumedFromPause?: ResumeFromPause;
  };
  predecessorApproval?: {
    checkpointId: string;
    leaseToken: string;
  };
  research?: CloudAgentWorkflowResearch;
}

export interface CloudAgentWorkflowResearch {
  connectorIds: string[];
  fileSources: ResearchFileSource[];
  fileOutcome?: ResearchFileOutcome;
  checkpoint?: ResearchLoopCheckpoint;
}

const ToolApprovalDecisionSchema = z
  .object({
    toolCallId: z.string().min(1).max(256),
    decision: z.enum(['approved', 'rejected']),
  })
  .strict();
const toolApprovalDecisionSchemaCoversDecision: SameKeys<
  z.infer<typeof ToolApprovalDecisionSchema>,
  ToolApprovalDecision
> = true;
void toolApprovalDecisionSchemaCoversDecision;

const ResumeInputResponseSchema = z
  .object({
    toolCallId: z.string().min(1).max(256),
    inputResponses: z.record(z.string(), z.unknown()),
    requestState: z.string().optional(),
    round: z.number().int().nonnegative(),
  })
  .strict();
const resumeInputResponseSchemaCoversResponse: SameKeys<
  z.infer<typeof ResumeInputResponseSchema>,
  ResumeInputResponse
> = true;
void resumeInputResponseSchemaCoversResponse;

const ResumeDeviceResultSchema = z
  .object({
    toolCallId: z.string().min(1).max(256),
    content: z.string().max(MAX_DEVICE_STEP_RESULT_LENGTH),
    isError: z.boolean(),
    image: z
      .object({
        base64: z.string().min(1).max(MAX_DEVICE_STEP_IMAGE_BASE64_LENGTH),
        mimeType: z.enum(['image/png', 'image/jpeg']),
      })
      .strict()
      .optional(),
  })
  .strict();
const resumeDeviceResultSchemaCoversResult: SameKeys<
  z.infer<typeof ResumeDeviceResultSchema>,
  ResumeDeviceResult
> = true;
void resumeDeviceResultSchemaCoversResult;

const ResumeApprovalSchema = z
  .object({
    approvals: z.array(ToolApprovalDecisionSchema).min(1).max(32).optional(),
    cloudComputerActions: z
      .record(z.string().min(1).max(256), z.enum(CLOUD_COMPUTER_ACTION_CLASSES))
      .optional(),
    cloudComputerSites: z
      .record(z.string().min(1).max(256), z.string().min(1).max(CLOUD_COMPUTER_SITE_MAX_LENGTH))
      .optional(),
    unreadMail: z.array(z.string().min(1).max(256)).min(1).max(32).optional(),
    shownContentHashes: z
      .record(z.string().min(1).max(256), ToolApprovalActionHashSchema)
      .optional(),
    inputResponses: z.array(ResumeInputResponseSchema).min(1).max(32).optional(),
    deviceResults: z.array(ResumeDeviceResultSchema).min(1).max(8).optional(),
    callerResults: CallerToolResultsSchema.optional(),
    callerObservations: CallerToolObservationsSchema.optional(),
    guidance: z.string().trim().min(1).max(TOOL_APPROVAL_GUIDANCE_MAX_LENGTH).optional(),
  })
  .strict();
const resumeApprovalSchemaCoversResumeApproval: SameKeys<
  z.infer<typeof ResumeApprovalSchema>,
  ResumeApproval
> = true;
void resumeApprovalSchemaCoversResumeApproval;

const ContinuationSchema = z
  .object({
    eventSessionId: z.string().min(1),
    eventTurnId: z.string().min(1),
    initialEventSequence: z.number().int().nonnegative(),
    initialCompletedSteps: z.number().int().nonnegative(),
    invocationContinuation: z.boolean(),
    resume: ResumeApprovalSchema.optional(),
    resumedFromPause: z
      .object({
        guidance: z.string().trim().min(1).max(TOOL_APPROVAL_GUIDANCE_MAX_LENGTH).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
const continuationSchemaCoversWorkflowInput: SameKeys<
  z.infer<typeof ContinuationSchema>,
  NonNullable<CloudAgentWorkflowInput['continuation']>
> = true;
void continuationSchemaCoversWorkflowInput;

const ResearchSourceEntrySchema = z
  .object({
    url: z.string().min(1),
    title: z.string(),
    snippet: z.string().optional(),
    date: z.string().optional(),
    retrievedAt: z.string().optional(),
  })
  .strict();
const researchSourceEntrySchemaCoversEntry: SameKeys<
  z.infer<typeof ResearchSourceEntrySchema>,
  ResearchSourceEntry
> = true;
void researchSourceEntrySchemaCoversEntry;

const ResearchFileSourceSchema = z
  .object({ url: z.string().min(1), title: z.string(), snippet: z.string() })
  .strict();
const researchFileSourceSchemaCoversSource: SameKeys<
  z.infer<typeof ResearchFileSourceSchema>,
  ResearchFileSource
> = true;
void researchFileSourceSchemaCoversSource;

// Upper clamps of the research loop's own step limits: 8 model turns, each with
// a first pass plus 2 tool passes, each pass running up to 8 calls.
export const RESEARCH_CHECKPOINT_MAX_TOOL_CALL_IDS = 8 * (1 + 2) * 8;
export const RESEARCH_CHECKPOINT_MAX_TOOL_CALL_ID_LENGTH = 256;

const ResearchCheckpointSchema = z
  .object({
    stage: z.enum(['gathering', 'synthesis']),
    round: z.number().int().positive(),
    iteration: z.number().int().nonnegative(),
    startedAtMs: z.number().finite().nonnegative(),
    nextEventSequence: z.number().int().nonnegative(),
    nextOperationOrdinal: z.number().int().nonnegative(),
    plan: z.array(z.custom<ResearchStep>(isResearchStep)),
    sources: z.array(ResearchSourceEntrySchema),
    messages: z.array(MessageSchema),
    totalSearches: z.number().int().nonnegative(),
    totalFetches: z.number().int().nonnegative(),
    rewritesUsed: z.number().int().nonnegative(),
    newSourcesPerRound: z.array(z.number().int().nonnegative()),
    cutShortReason: z.string().nullable(),
    lastTurnError: z.string().nullable(),
    sensitiveSourceAvailable: z.boolean(),
    untrustedContentInContext: z.boolean(),
    toolCallIds: z
      .array(z.string().min(1).max(RESEARCH_CHECKPOINT_MAX_TOOL_CALL_ID_LENGTH))
      .max(RESEARCH_CHECKPOINT_MAX_TOOL_CALL_IDS)
      .optional(),
  })
  .strict();
const researchCheckpointSchemaCoversCheckpoint: SameKeys<
  z.infer<typeof ResearchCheckpointSchema>,
  ResearchLoopCheckpoint
> = true;
void researchCheckpointSchemaCoversCheckpoint;

const RESEARCH_FILE_OUTCOMES = [
  'read',
  'no_match',
  'failed',
  'temporary_chat',
] as const satisfies readonly ResearchFileOutcome[];

const ResearchSchema = z
  .object({
    connectorIds: z.array(z.string().min(1)),
    fileSources: z.array(ResearchFileSourceSchema),
    fileOutcome: z.enum(RESEARCH_FILE_OUTCOMES).optional(),
    checkpoint: ResearchCheckpointSchema.optional(),
  })
  .strict();
const researchSchemaCoversWorkflowInput: SameKeys<
  z.infer<typeof ResearchSchema>,
  CloudAgentWorkflowResearch
> = true;
void researchSchemaCoversWorkflowInput;

const PredecessorApprovalSchema = z
  .object({
    checkpointId: z.string().uuid(),
    leaseToken: z.string().uuid(),
  })
  .strict();
const predecessorApprovalSchemaCoversWorkflowInput: SameKeys<
  z.infer<typeof PredecessorApprovalSchema>,
  NonNullable<CloudAgentWorkflowInput['predecessorApproval']>
> = true;
void predecessorApprovalSchemaCoversWorkflowInput;

const CloudAgentWorkflowInputSchema = z
  .object({
    version: z.literal(1),
    runId: z.string().uuid(),
    userId: z.string().min(1),
    processed: ProcessedRequestSchema,
    billing: BillingSchema,
    mcpTools: z.array(McpToolSchema),
    approvalMode: z.enum(['auto', 'manual']),
    toolApprovalPolicy: z.enum(TOOL_APPROVAL_POLICIES).optional(),
    connectorPermissions: z
      .array(
        z.object({
          connectorId: z.string().min(1),
          toolName: z.string().min(1),
          level: z.enum(['allow', 'ask', 'deny']),
        }),
      )
      .optional(),
    taskToolGrants: z.array(z.string().min(1).max(512)).max(MAX_RUN_TASK_TOOL_GRANTS).optional(),
    continuation: ContinuationSchema.optional(),
    predecessorApproval: PredecessorApprovalSchema.optional(),
    research: ResearchSchema.optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.userId !== input.billing.userId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Workflow user does not own the billing reservation',
        path: ['billing', 'userId'],
      });
    }
  });
const cloudAgentWorkflowInputSchemaCoversWorkflowInput: SameKeys<
  z.infer<typeof CloudAgentWorkflowInputSchema>,
  CloudAgentWorkflowInput
> = true;
void cloudAgentWorkflowInputSchemaCoversWorkflowInput;

export function parseCloudAgentWorkflowInput(value: unknown): CloudAgentWorkflowInput {
  return CloudAgentWorkflowInputSchema.parse(value) as unknown as CloudAgentWorkflowInput;
}

/**
 * A turn arrived at the durable transport carrying neither a managed-usage nor a
 * free-trial reservation. Named so a caller can tell "this turn is not billable
 * through either tier" (degrade quietly to the inline transport) apart from "the
 * Workflow platform is down" (degrade loudly).
 */
export class CloudAgentWorkflowBillingUnavailableError extends Error {
  constructor() {
    super('A managed usage or free-trial reservation is required to start a durable agent turn');
    this.name = 'CloudAgentWorkflowBillingUnavailableError';
  }
}

/**
 * The key every durable operation and settlement row is written under. Managed
 * turns are keyed by their billing idempotency key; free-trial turns by the
 * request id their reservation row is keyed by -- the same key
 * `buildManagedAgentStream` records inline usage under for a free turn.
 */
export function cloudAgentWorkflowBillingKey(billing: CloudAgentWorkflowBilling): string {
  return billing.kind === 'managed' ? billing.idempotencyKey : billing.requestId;
}

/**
 * Put the live reservation back on the serialized request, on the side the
 * discriminant says it came from.
 *
 * This is the single point that preserves the request's billing boundary:
 * `processed.freeTrial` carries Free access and any shared event reservation,
 * while `processed.managedUsage` carries a paid account reservation. Setting
 * the wrong one would charge Free traffic to a paid account ledger.
 */
export function rehydrateCloudAgentWorkflowRequest(
  input: CloudAgentWorkflowInput,
  db: DatabaseAdapter,
): ProcessedRequest {
  const processed = { ...input.processed } as ProcessedRequest;
  if (input.billing.kind === 'managed') {
    const { kind: _kind, ...reservation } = input.billing;
    return { ...processed, managedUsage: { db, ...reservation } };
  }
  return { ...processed, freeTrial: { ...input.billing } };
}

function serializeBilling(processed: ProcessedRequest): CloudAgentWorkflowBilling {
  if (processed.managedUsage) {
    const { db: _db, ...reservation } = processed.managedUsage;
    return { kind: 'managed', ...reservation };
  }
  if (processed.freeTrial) return { ...processed.freeTrial };
  throw new CloudAgentWorkflowBillingUnavailableError();
}

export function buildCloudAgentWorkflowInput(input: {
  runId: string;
  userId: string;
  processed: ProcessedRequest;
  mcpTools: WebMcpToolDef[];
  approvalMode: ApprovalMode;
  toolApprovalPolicy?: ToolApprovalPolicy;
  connectorPermissions?: ConnectorToolPermissions;
  taskToolGrants?: readonly string[];
  continuation?: CloudAgentWorkflowInput['continuation'];
  predecessorApproval?: CloudAgentWorkflowInput['predecessorApproval'];
  research?: CloudAgentWorkflowResearch;
}): CloudAgentWorkflowInput {
  const billing = serializeBilling(input.processed);

  const { managedUsage: _managedUsage, freeTrial: _freeTrial, ...processed } = input.processed;
  const candidate = {
    version: 1 as const,
    runId: input.runId,
    userId: input.userId,
    processed,
    billing,
    mcpTools: input.mcpTools,
    approvalMode: input.approvalMode,
    toolApprovalPolicy: input.toolApprovalPolicy,
    connectorPermissions: input.connectorPermissions?.entries,
    ...(input.taskToolGrants?.length ? { taskToolGrants: [...input.taskToolGrants] } : {}),
    continuation: input.continuation,
    predecessorApproval: input.predecessorApproval,
    research: input.research,
  };

  return parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(candidate)));
}
