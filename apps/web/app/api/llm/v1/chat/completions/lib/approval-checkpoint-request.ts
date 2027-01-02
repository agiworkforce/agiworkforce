import { withGatedPageFetch } from '@/lib/url-fetch/url-fetch-tool';
import {
  hasUntrustedContext,
  parseTurnTrustSnapshot,
  storeTurnTrust,
  type TurnTrustSnapshot,
} from './turn-trust-context';
import { z } from 'zod';
import {
  CONTEXT_POLICY_SNAPSHOT_KEY,
  ContextPolicySnapshotSchema,
  type ContextPolicySnapshot,
} from '@/lib/services/context-policy-snapshot';
import { ROUTING_PROFILE_CHOICES } from '@agiworkforce/types';

import type { TurnAttachment } from '@/lib/e2b/attachment-staging';
import { fileSearchToolDefinitions, isFileSearchTool } from '@/lib/server/tools/file-search-tool';
import type { CloudAgentApprovalCheckpoint } from '@/lib/services/cloud-agent-run-service';
import type { ModelSelection } from './capability-preamble';
import { retargetMessagesToModel } from './managed-failover';
import type {
  CallerToolFields,
  ChatCompletionRequest,
  LargeFileTurn,
  ProcessedRequest,
} from './request-processor';
import { functionToolName } from './tool-loop-routing';
import { TurnToolProhibitionSchema, type TurnToolProhibition } from './turn-tool-prohibition';
import {
  ToolSchemaStateSchema,
  TOOL_SCHEMA_STATE_CHECKPOINT_KEY,
  withoutToolSchemaState,
  type ToolSchemaState,
} from './tool-schema-state';

const CHECKPOINT_TURN_ATTACHMENTS_KEY = 'x_turn_attachments';
const CHECKPOINT_MODEL_SELECTION_KEY = 'x_model_selection';
const CHECKPOINT_TURN_TOOL_PROHIBITION_KEY = 'x_turn_tool_prohibition';
export const CHECKPOINT_LARGE_FILE_TURN_KEY = 'x_large_file_turn';
const CHECKPOINT_UNTRUSTED_CONTEXT_KEY = 'x_untrusted_context_present';
const CHECKPOINT_TURN_TRUST_KEY = 'x_turn_trust';
const CHECKPOINT_USER_MESSAGE_KEY = 'user_message';
const CHECKPOINT_TURN_CONTEXT_KEY = 'x_turn_context';
const CHECKPOINT_CONTINUATION_SEED_KEY = 'x_assistant_continuation_seed';
const CHECKPOINT_PRIVATE_KEYS: readonly string[] = [
  CONTEXT_POLICY_SNAPSHOT_KEY,
  CHECKPOINT_TURN_ATTACHMENTS_KEY,
  CHECKPOINT_MODEL_SELECTION_KEY,
  CHECKPOINT_TURN_TOOL_PROHIBITION_KEY,
  TOOL_SCHEMA_STATE_CHECKPOINT_KEY,
  CHECKPOINT_LARGE_FILE_TURN_KEY,
  CHECKPOINT_UNTRUSTED_CONTEXT_KEY,
  CHECKPOINT_TURN_TRUST_KEY,
  CHECKPOINT_USER_MESSAGE_KEY,
  CHECKPOINT_TURN_CONTEXT_KEY,
  CHECKPOINT_CONTINUATION_SEED_KEY,
];

const CheckpointTurnContextSchema = z
  .object({ text: z.string().min(1), afterMessages: z.number().int().nonnegative() })
  .strict();

const CheckpointLargeFileTurnSchema = z.object({
  assetIds: z.array(z.string().uuid()).min(1),
  attachmentAssetIds: z.array(z.string().uuid()),
  limitTokens: z.number().int().nonnegative(),
  charged: z.number().nonnegative(),
  readingClosed: z.boolean(),
  fileToolsOffered: z.boolean(),
  stepAllowanceLeft: z.number().nonnegative().optional(),
});

const CheckpointTurnAttachmentsSchema = z.array(
  z.object({
    filename: z.string().min(1),
    mimeType: z.string().min(1),
    base64: z.string().min(1),
  }),
);

const CheckpointModelSelectionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('picked'),
    modelId: z.string().min(1),
    routingProfile: z.enum(ROUTING_PROFILE_CHOICES).optional(),
    workspaceDefaultModelId: z.string().min(1).optional(),
  }),
  z.object({ kind: z.literal('assigned') }),
]);

export function buildApprovalCheckpointRequest(
  chatRequest: ChatCompletionRequest,
  callerToolFields: CallerToolFields = {},
  turnAttachments: readonly TurnAttachment[] = [],
  modelSelection?: ModelSelection,
  turnToolProhibition?: TurnToolProhibition | null,
  toolSchemaState?: ToolSchemaState,
  contextPolicySnapshot?: ContextPolicySnapshot,
  largeFileTurn?: LargeFileTurn,
  turnTrust?: boolean | TurnTrustSnapshot,
  turnContext?: ProcessedRequest['llmRequest']['turnContext'],
  assistantContinuationSeed?: string,
): Record<string, unknown> {
  const {
    messages: _messages,
    tools: _serverAndCallerTools,
    tool_choice: _serverOrCallerToolChoice,
    code_execution: _serverOrCallerCodeExecution,
    ...request
  } = chatRequest;
  const publicRequest = replayableCheckpointRequest(withoutToolSchemaState(request));
  const policySnapshot = ContextPolicySnapshotSchema.safeParse(contextPolicySnapshot);
  const schemaState = ToolSchemaStateSchema.safeParse(toolSchemaState);
  const savedLargeFileTurn = largeFileTurn
    ? CheckpointLargeFileTurnSchema.safeParse(largeFileTurn)
    : null;
  const trustSnapshot = typeof turnTrust === 'object' ? parseTurnTrustSnapshot(turnTrust) : null;
  const savedTurnContext = turnContext ? CheckpointTurnContextSchema.safeParse(turnContext) : null;
  const untrustedContextPresent =
    turnTrust === true || (typeof turnTrust === 'object' && turnTrust.untrusted);
  return {
    ...publicRequest,
    ...callerToolFields,
    ...(policySnapshot.success ? { [CONTEXT_POLICY_SNAPSHOT_KEY]: policySnapshot.data } : {}),
    stream: true,
    ...(turnAttachments.length > 0 ? { [CHECKPOINT_TURN_ATTACHMENTS_KEY]: turnAttachments } : {}),
    ...(modelSelection ? { [CHECKPOINT_MODEL_SELECTION_KEY]: modelSelection } : {}),
    ...(turnToolProhibition ? { [CHECKPOINT_TURN_TOOL_PROHIBITION_KEY]: turnToolProhibition } : {}),
    ...(schemaState.success ? { [TOOL_SCHEMA_STATE_CHECKPOINT_KEY]: schemaState.data } : {}),
    ...(savedLargeFileTurn?.success
      ? { [CHECKPOINT_LARGE_FILE_TURN_KEY]: savedLargeFileTurn.data }
      : {}),
    ...(untrustedContextPresent ? { [CHECKPOINT_UNTRUSTED_CONTEXT_KEY]: true } : {}),
    ...(trustSnapshot ? { [CHECKPOINT_TURN_TRUST_KEY]: trustSnapshot } : {}),
    ...(savedTurnContext?.success ? { [CHECKPOINT_TURN_CONTEXT_KEY]: savedTurnContext.data } : {}),
    ...(assistantContinuationSeed
      ? { [CHECKPOINT_CONTINUATION_SEED_KEY]: assistantContinuationSeed }
      : {}),
  };
}

/**
 * A resumed leg keeps the turn context the turn began with: the same text on the same message.
 * Request processing builds a fresh one for the resume request, with the current time and an
 * anchor after every restored message, which would move the context off the turn's first user
 * message and change its text. That is an edit of earlier history, and a provider that checks
 * replayed reasoning against its prefix (Anthropic's preserved thinking) rejects every later
 * thinking block. A checkpoint saved before the key resumes as it did before.
 */
function restoreTurnContext(processed: ProcessedRequest, request: Record<string, unknown>): void {
  const saved = CheckpointTurnContextSchema.safeParse(request[CHECKPOINT_TURN_CONTEXT_KEY]);
  if (saved.success) processed.llmRequest.turnContext = saved.data;
}

/**
 * A resumed request is rebuilt from text messages, so nothing in it says the
 * paused turn held outside content or which addresses the person showed it.
 * The saved marks only ever set the untrusted flag, never clear it; a
 * checkpoint saved before them is read from the files it kept. Whatever
 * request processing captured from the rebuilt request is replaced: its user
 * messages can hold a caller's observations, so a resume without a saved
 * snapshot shows no addresses at all.
 */
function restoreTurnTrust(processed: ProcessedRequest, request: Record<string, unknown>): void {
  const snapshot = parseTurnTrustSnapshot(request[CHECKPOINT_TURN_TRUST_KEY]);
  const holdsFiles =
    (processed.turnAttachments ?? []).length > 0 || processed.largeFileTurn !== undefined;
  const untrusted =
    snapshot?.untrusted === true ||
    request[CHECKPOINT_UNTRUSTED_CONTEXT_KEY] === true ||
    holdsFiles;
  if (untrusted) processed.untrustedContextPresent = true;
  storeTurnTrust(processed, {
    ...snapshot,
    untrusted,
    shownUrls: snapshot?.shownUrls ?? [],
    ...(holdsFiles ? { untrustedBeyondPages: true } : {}),
  });
}

/**
 * The ledger a resumed turn continues from. A checkpoint without the key was
 * saved by a turn with no large file, or by a build without the feature, and
 * resumes with no ledger. The asset ids are only a claim here; every read of
 * them repeats the owner check.
 */
function checkpointLargeFileTurn(request: Record<string, unknown>): LargeFileTurn | undefined {
  const parsed = CheckpointLargeFileTurnSchema.safeParse(request[CHECKPOINT_LARGE_FILE_TURN_KEY]);
  return parsed.success ? parsed.data : undefined;
}

/**
 * A resumed request carries no file part, so processing it offers no file
 * tools; the paused turn offered them, and its tool list must not change.
 */
function restoreLargeFileTools(processed: ProcessedRequest): void {
  const ledger = processed.largeFileTurn;
  if (!ledger?.fileToolsOffered) return;
  if (processed.turnToolProhibition?.allTools === true) {
    ledger.fileToolsOffered = false;
    return;
  }
  processed.llmRequest.tools = [
    ...(processed.llmRequest.tools ?? []).filter(
      (tool) => !isFileSearchTool(functionToolName(tool)),
    ),
    ...fileSearchToolDefinitions({ largeFileTurn: true }),
  ];
}

function replayableCheckpointRequest(request: Record<string, unknown>): Record<string, unknown> {
  if (!CHECKPOINT_PRIVATE_KEYS.some((key) => Object.hasOwn(request, key))) return request;
  return Object.fromEntries(
    Object.entries(request).filter(([key]) => !CHECKPOINT_PRIVATE_KEYS.includes(key)),
  );
}

export function checkpointRequestForResume(
  request: Record<string, unknown>,
  isFreeTierRequest: boolean,
): Record<string, unknown> {
  const replayable = replayableCheckpointRequest(request);
  if (!isFreeTierRequest) return replayable;
  const {
    tools: _legacyInjectedTools,
    tool_choice: _legacyInjectedChoice,
    ...freeRequest
  } = replayable;
  return freeRequest;
}

export function checkpointTurnToolProhibition(
  request: Record<string, unknown>,
): TurnToolProhibition | undefined {
  const parsed = TurnToolProhibitionSchema.safeParse(request[CHECKPOINT_TURN_TOOL_PROHIBITION_KEY]);
  return parsed.success ? parsed.data : undefined;
}

function checkpointTurnAttachments(request: Record<string, unknown>): TurnAttachment[] {
  const parsed = CheckpointTurnAttachmentsSchema.safeParse(
    request[CHECKPOINT_TURN_ATTACHMENTS_KEY],
  );
  return parsed.success ? parsed.data : [];
}

export function restoreCheckpointedTurn(
  processed: ProcessedRequest,
  checkpoint: Pick<CloudAgentApprovalCheckpoint, 'request' | 'messages'>,
): void {
  const schemaState = ToolSchemaStateSchema.safeParse(
    checkpoint.request[TOOL_SCHEMA_STATE_CHECKPOINT_KEY],
  );
  processed.toolSchemaState = schemaState.success ? schemaState.data : undefined;
  processed.turnAttachments = checkpointTurnAttachments(checkpoint.request);
  processed.largeFileTurn = checkpointLargeFileTurn(checkpoint.request);
  restoreTurnTrust(processed, checkpoint.request);
  restoreLargeFileTools(processed);
  restoreCheckpointMessages(processed, checkpoint);
  restoreTurnContext(processed, checkpoint.request);
  restoreGatedPageFetch(processed);
  // The run's own text starts after the answer it continues, so a resumed leg
  // saved without this would drop that answer.
  const continuationSeed = checkpoint.request[CHECKPOINT_CONTINUATION_SEED_KEY];
  if (typeof continuationSeed === 'string' && continuationSeed) {
    processed.assistantContinuationSeed = continuationSeed;
  }
}

function restoreCheckpointMessages(
  processed: ProcessedRequest,
  checkpoint: Pick<CloudAgentApprovalCheckpoint, 'request' | 'messages'>,
): void {
  const renderedModel = checkpoint.request['model'];
  const selection = CheckpointModelSelectionSchema.safeParse(
    checkpoint.request[CHECKPOINT_MODEL_SELECTION_KEY],
  );
  if (!selection.success || typeof renderedModel !== 'string') {
    processed.llmRequest.messages = checkpoint.messages;
    return;
  }
  processed.modelSelection = selection.data;
  processed.llmRequest.messages = retargetMessagesToModel(
    checkpoint.messages,
    { chatRequest: { model: renderedModel }, modelSelection: selection.data },
    processed.chatRequest.model,
  );
}

/**
 * Request processing chose the page fetch from the text-only resume request,
 * which cannot show the upload or outside content the paused turn held. Once
 * the turn's own messages and mark are back, a provider-run fetch gives way to
 * the gated one, as it did on the first leg.
 */
function restoreGatedPageFetch(processed: ProcessedRequest): void {
  if (!hasUntrustedContext(processed, processed.llmRequest.messages)) return;
  processed.llmRequest.tools = withGatedPageFetch(processed.llmRequest.tools);
}
