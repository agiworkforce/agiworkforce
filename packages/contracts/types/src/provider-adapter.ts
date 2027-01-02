/**
 * Provider Adapter Contract
 *
 * The single interface every LLM provider implements. Adapter shape lifted from
 * OpenClaw's `ProviderPlugin` (`packages/plugin-sdk/src/provider-entry.ts`)
 * and adapted to AGI Workforce's flat provider model.
 *
 * ## Layered design
 *
 * - `ChatRequest` is the **provider-shape request** (rich content blocks,
 *   tools, thinking config). The chat UI's `ChatMessage` (string content) is
 *   converted to `ProviderMessage[]` at the API boundary, not earlier.
 * - `StreamChunk` is the **wire-shape stream event**. Adapters convert
 *   vendor-specific SSE/NDJSON into this discriminated union.
 * - The four optional hooks (`buildReplayPolicy`, `normalizeToolSchemas`,
 *   `wrapStreamFn`) carry production-tested cross-vendor knowledge from
 *   `@agiworkforce/provider-protocol`.
 *
 * Implementations: see `packages/ai/providers/<vendor>/`.
 *
 * @module provider-adapter
 * @packageDocumentation
 */

import type { Provider } from './provider';
import type { ModelMetadata, ModelCapabilities, ModelType } from './model-catalog';
import type { Effort } from './design-system/effort';
import type { PromptCacheScope } from './prompt-cache-plan';

export * from './prompt-cache-plan';

export type AuthMethod =
  | {
      kind: 'api-key';
      envVar?: string;
      required: boolean;
      label?: string;
    }
  | {
      kind: 'oauth';
      authUrl: string;
      tokenUrl: string;
      clientId: string;
      scopes?: string[];
      label?: string;
    }
  | {
      kind: 'aws-signature';
      accessKeyEnvVar?: string;
      secretEnvVar?: string;
      regionEnvVar?: string;
      label?: string;
    }
  | { kind: 'gcp-adc'; label?: string }
  | { kind: 'none'; label?: string };

export interface ProviderCredentials {
  apiKey?: string;
  bearerToken?: string;
  oauthAccessToken?: string;
  awsAccessKeyId?: string;
  awsSecretAccessKey?: string;
  awsRegion?: string;
  customHeaders?: Record<string, string>;
}

export interface EphemeralCacheControl {
  type: 'ephemeral';
  ttl?: '5m' | '1h';
}

export interface TextBlock {
  type: 'text';
  text: string;
  cacheControl?: EphemeralCacheControl;
  /**
   * The server wrote this block for the turn, so an adapter may give it the
   * operator's role. Never set from anything a client sent: its text alone
   * proves nothing, since a person can type the same words.
   */
  turnContext?: true;
}

export interface ImageBlock {
  type: 'image';
  source: { type: 'base64'; mediaType: string; data: string } | { type: 'url'; url: string };
  detail?: 'auto' | 'low' | 'high' | 'original';
}

export interface FileBlock {
  type: 'file';
  filename: string;
  source: { type: 'base64'; mediaType: string; data: string };
}

export interface ToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface ToolResultBlock {
  type: 'tool_result';
  toolUseId: string;
  content: string | TextBlock[];
  isError?: boolean;
  /** Deferred tools this result loads, by name; a provider that defers sends them in place of `content`. */
  toolReferences?: string[];
}

export interface ThinkingBlock {
  type: 'thinking';
  thinking: string;
  signature?: string;
}

export interface RedactedThinkingBlock {
  type: 'redacted_thinking';
  data: string;
}

export type ReasoningReplayBlock = ThinkingBlock | RedactedThinkingBlock;

export function isReplayableReasoningBlock(block: ReasoningReplayBlock): boolean {
  return block.type === 'redacted_thinking' ? block.data.length > 0 : Boolean(block.signature);
}

/** What an earlier call that left no result is told as having returned. */
export const TOOL_CALL_NO_RESULT_TEXT = 'nothing';

/**
 * An earlier tool call told as text, for a request that cannot carry tool
 * turns: a protocol with no tool roles, or a provider request that offers no
 * tools. The same call always reads the same, so a replayed history stays a
 * stable cache prefix.
 */
export function toolCallHistoryText(name: string, input: string, result: string): string {
  return `[Called ${name} with ${input}. It returned: ${result}]`;
}

export type ContentBlock =
  | TextBlock
  | ImageBlock
  | FileBlock
  | ToolUseBlock
  | ToolResultBlock
  | ThinkingBlock
  | RedactedThinkingBlock;

export interface ProviderMessage {
  role: 'user' | 'assistant' | 'system';
  content: string | ContentBlock[];
  /**
   * On an assistant message: the reasoning effort its turn ran at, as stored
   * with the reply. A provider that changes effort with a message inside the
   * conversation rebuilds those messages at the same places on every request
   * from it, so a change of effort never rewrites the cached history.
   */
  effort?: Effort;
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  strict?: boolean;
  /**
   * One account's own tool, such as a connector's. It follows the tools every
   * account is sent, so a provider whose cache is shared can keep those warm
   * for everyone.
   */
  accountScoped?: boolean;
  /**
   * Declared but left out of the prompt until a tool result names it in
   * `toolReferences`. Set only for a provider that loads tools this way.
   */
  deferLoading?: boolean;
}

export type ToolChoice = 'auto' | 'none' | 'required' | { type: 'tool'; name: string };

export type ThinkingConfig =
  | {
      type: 'enabled';
      budgetTokens?: number;
      thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
      includeThoughts?: boolean;
    }
  | { type: 'disabled' }
  /**
   * Adaptive extended thinking: the model chooses its own thinking depth
   * with no client-specified budget. Anthropic-specific today (newer Claude
   * models where `anthropicUsesAdaptiveThinking()`-style capability checks
   * apply, see apps/web's request-processor.ts `buildThinkingConfig`).
   * `packages/ai/providers/anthropic/src/translate.ts` maps this straight to
   * Anthropic's `thinking: {type:'adaptive'}` request field. Other adapters
   * that don't support adaptive thinking should treat this the same as
   * `{type:'enabled'}` with no explicit budget (their own default applies).
   */
  | { type: 'adaptive' };

export type ChatResponseFormat =
  | { type: 'json_object' }
  | { type: 'json_schema'; name: string; schema: Record<string, unknown>; strict: boolean };

export interface ChatRequest {
  model: string;
  messages: ProviderMessage[];
  system?: string | TextBlock[];
  tools?: ToolDef[];
  rawVendorTools?: unknown[];
  toolChoice?: ToolChoice;
  maxOutputTokens?: number;
  temperature?: number;
  topP?: number;
  topK?: number;
  stopSequences?: string[];
  seed?: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  logitBias?: Record<string, number>;
  endUserId?: string;
  thinking?: ThinkingConfig;
  effort?: Effort;
  /** The model's fast output tier, sent only to a model whose catalogue entry has a fastTier. */
  speed?: 'fast';
  responseFormat?: ChatResponseFormat;
  /**
   * The caller's zero-retention requirement, the same signal Auto routing's
   * admission reads. An adapter whose provider honours it per request must
   * apply it here; admission only offers such a route to a requirement it has
   * declared it can meet.
   */
  zeroDataRetentionOnly?: boolean;
  /**
   * Who this turn belongs to, for the prompt cache only. `buildPromptCachePlan`
   * folds it into the cache key before anything is hashed; a request that
   * carries none of its identifiers gets no shared cache key at all, so two
   * tenants whose stable prefix matches can never land on one namespace.
   */
  promptCache?: PromptCacheScope;
  metadata?: Record<string, unknown>;
}

export interface StreamChunkText {
  type: 'text-delta';
  delta: string;
  logprobs?: unknown;
}

export interface StreamChunkThinking {
  type: 'thinking-delta';
  delta: string;
  signature?: string;
}

export interface StreamChunkToolUseStart {
  type: 'tool-use-start';
  toolUseId: string;
  name: string;
  vendorIndex?: number;
  logprobs?: unknown;
}

export interface StreamChunkToolUseDelta {
  type: 'tool-use-delta';
  toolUseId: string;
  deltaJson: string;
  logprobs?: unknown;
}

export interface StreamChunkToolUseEnd {
  type: 'tool-use-end';
  toolUseId: string;
}

export interface StreamChunkServerToolUse {
  type: 'server-tool-use';
  toolUseId: string;
  name: string;
}

export interface StreamChunkServerToolResult {
  type: 'server-tool-result';
  toolUseId: string;
  payload: unknown;
  isError?: boolean;
}

export interface StreamChunkCitation {
  type: 'citation-delta';
  blockIndex: number;
  payload: unknown;
}

/**
 * Safety-net passthrough for an upstream stream event a provider adapter
 * does not (yet) have a dedicated translation for. `payload` is the
 * COMPLETE raw vendor event, untouched.
 *
 * Why this exists: the legacy web wire (stream-transform.ts, pre-Wave-2)
 * reshapes only the Anthropic event shapes it explicitly recognizes;
 * anything else falls through its `if/else if` chain unchanged and is
 * serialized straight onto the SSE stream as-is. Byte-stability for the
 * web v1 route means reproducing that default-passthrough behavior for
 * event types this migration didn't explicitly account for, rather than
 * silently dropping them, which
 * `packages/ai/providers/anthropic/src/stream.ts`'s translator would
 * otherwise do for any content-block/delta type outside its known set.
 *
 * Producer: any adapter's `stream.ts`, for vendor event types it
 * recognizes as "exists but not (yet) worth a dedicated StreamChunk
 * variant", currently `packages/ai/providers/anthropic/src/stream.ts` for
 * `content_block_start` block types outside {text, thinking, tool_use,
 * server_tool_use, web_search_tool_result, code_execution_tool_result,
 * web_fetch_tool_result}.
 * Consumer: `OpenAIWireAssembler` (web v1 route only, matching its
 * `citationsMode`-style opt-in), which re-serializes `payload` verbatim.
 * Surfaces without a legacy raw-passthrough wire to match should ignore
 * this chunk type.
 */
export interface StreamChunkVendorRaw {
  type: 'vendor-raw';
  payload: unknown;
  replay?: RedactedThinkingBlock;
}

export interface StreamChunkResponseMeta {
  type: 'response-meta';
  id?: string;
  /**
   * The model id the provider echoed back, verbatim. A provider silently
   * serving something other than what was asked for is invisible without it,
   * which is exactly what the lifecycle probe checks. Omitted when the wire
   * carries no such field.
   */
  model?: string;
  created?: number;
  systemFingerprint?: string;
  serviceTier?: string;
  provider?: string;
  upstreamFrameShape?: UpstreamFrameShape;
  /**
   * The prompt counts the provider sent as the answer began. They are not the
   * call's usage: a `usage` chunk closes a finished call and replaces them. They
   * stand in for it only where the stream is stopped or cut before that chunk.
   */
  openingUsage?: OpeningPromptUsage;
}

export type OpeningPromptUsage = Pick<
  StreamChunkUsage,
  'inputTokens' | 'cacheReadTokens' | 'cacheWriteTokens' | 'cacheWrite1hTokens'
>;

export interface UpstreamFrameShape {
  frames: number;
  contentFrames: number;
  contentChars: number;
  reasoningFrames: number;
  reasoningChars: number;
  reasoningDetailFrames: number;
  reasoningDetailItems: number;
  toolCallFrames: number;
  finishFrames: number;
}

export interface StreamChunkUsage {
  type: 'usage';
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  cacheWrite1hTokens?: number;
  /**
   * The part of `cacheWriteTokens` written with a 12-hour lifetime (OpenAI
   * `ttl_12h_tokens`), which the provider bills above a 30-minute write.
   */
  cacheWrite12hTokens?: number;
  reasoningTokens?: number;
  costUsd?: number;
  cacheDiscountUsd?: number;
  providerReportedCostUsd?: number;
  webSearchRequests?: number;
  webFetchRequests?: number;
  codeExecutionRequests?: number;
  codeExecutionContainerIds?: string[];
  /** The output tier the provider says served the call; the bill follows it. */
  speed?: 'standard' | 'fast';
}

/**
 * The failure classification an adapter already computed, carried whole.
 *
 * `message` is free text and part of it can be attacker-chosen: the refusal an
 * adapter raises for a file a route cannot read concatenates the attachment's
 * filename. A consumer that re-runs a classifier over that string lets whoever
 * named the file pick the failure class, and with it whether the turn is
 * retried, rotated onto another provider, or ended. The adapter holds the
 * structured answer at the moment it fails; this field is how that answer
 * survives the chunk boundary instead of being re-derived from prose.
 *
 * Adapters fill it from their own classifier. A consumer that finds it absent
 * falls back to reading `message`, so an adapter with nothing structured to
 * report keeps working unchanged.
 */
export interface StreamChunkErrorClassification {
  category: string;
  code: string;
  retryable: boolean;
  fallbackable: boolean;
  status?: number;
  retryAfterSeconds?: number;
  providerHint?: string;
  /** This route already got its second try, or took the request; send it nowhere but another route. */
  sameRouteSpent?: boolean;
}

export interface StreamChunkError {
  type: 'error';
  code?: string;
  message: string;
  retryable?: boolean;
  retryAfterSeconds?: number;
  /**
   * The id this failure carries in the server's own log line and in the
   * response's request-id header, stamped where the chunk is turned into copy
   * rather than by the adapter, which cannot see it.
   *
   * A failure that happens after streaming has started never reaches a status
   * code or a JSON error body, so without this field it is the one class of
   * failure a reader cannot quote anything about. An adapter leaves it unset.
   */
  requestId?: string;
  classification?: StreamChunkErrorClassification;
}

export interface StreamChunkStop {
  type: 'stop';
  /**
   * `'refusal'` is the first-class safety-stop member (mirrors the agent
   * event envelope's `AgentEventStopReason::Refusal`): the provider's safety
   * layer stopped the response. It is the canonical target for BOTH
   * Anthropic's `stop_reason: 'refusal'` and OpenAI's wire
   * `finish_reason: 'content_filter'`, one honest concept, not two
   * vendor-specific ones, and distinct from `'error'` (transport/provider
   * failure) and from normal completion.
   *
   * `'pause_turn'` is NOT a completion: the provider suspended a still-running
   * turn (Anthropic's `stop_reason: 'pause_turn'`, emitted for long-running
   * server tools) and the turn is resumable by sending the response back.
   * Callers must not report it as a finished answer.
   */
  reason:
    | 'end_turn'
    | 'max_tokens'
    | 'tool_use'
    | 'stop_sequence'
    | 'refusal'
    | 'pause_turn'
    | 'error'
    | 'cancel';
  /**
   * The vendor's own terminal signal verbatim (Gemini `finishReason` or
   * `promptFeedback.blockReason`, e.g. `'SAFETY'`, `'MAX_TOKENS'`, `'OTHER'`).
   * `reason` above is the canonical 8-way vocabulary every adapter maps onto;
   * this field preserves the untranslated vendor string for a consumer that
   * needs finer granularity than that vocabulary carries (SAFETY vs
   * RECITATION vs BLOCKLIST all collapse to `reason: 'refusal'`). Omitted
   * when the adapter has no such signal to report.
   */
  providerFinishReason?: string;
}

/**
 * The version of the envelope shape itself, not of the chunk it rides on. A
 * consumer that reads a version above the one it knows must keep the fields it
 * understands and ignore the rest rather than refuse the chunk.
 */
export const STREAM_ENVELOPE_SCHEMA_VERSION = 1;

/**
 * Identity and ordering for a single stream event, additive to the wire shape
 * so a client that has never heard of it reads the stream exactly as before.
 */
export interface StreamEnvelope {
  schemaVersion: number;
  eventId: string;
  /** Monotonic within one turn, starting at 1. Gaps and repeats are detectable. */
  sequence: number;
  emittedAt: number;
  conversationId?: string;
  turnId?: string;
  toolInvocationId?: string;
}

export interface StreamEnvelopeCarrier {
  envelope?: StreamEnvelope;
}

export type StreamChunk = (
  | StreamChunkText
  | StreamChunkThinking
  | StreamChunkToolUseStart
  | StreamChunkToolUseDelta
  | StreamChunkToolUseEnd
  | StreamChunkServerToolUse
  | StreamChunkServerToolResult
  | StreamChunkCitation
  | StreamChunkVendorRaw
  | StreamChunkResponseMeta
  | StreamChunkUsage
  | StreamChunkError
  | StreamChunkStop
) &
  StreamEnvelopeCarrier;

export function isStreamEnvelope(value: unknown): value is StreamEnvelope {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<StreamEnvelope>;
  return (
    typeof candidate.schemaVersion === 'number' &&
    typeof candidate.eventId === 'string' &&
    candidate.eventId.length > 0 &&
    typeof candidate.sequence === 'number' &&
    Number.isInteger(candidate.sequence) &&
    candidate.sequence > 0 &&
    typeof candidate.emittedAt === 'number'
  );
}

/**
 * `unsequenced` is the compatibility answer: a producer that stamps nothing is
 * older, not broken, and its stream must still be read to the end.
 */
export type StreamSequenceVerdict = 'in-order' | 'duplicate' | 'gap' | 'unsequenced';

export interface StreamSequenceState {
  readonly lastSequence: number | null;
  readonly verdict: StreamSequenceVerdict;
  /** How many sequence numbers the gap skipped, 0 for every other verdict. */
  readonly missing: number;
}

export const INITIAL_STREAM_SEQUENCE_STATE: StreamSequenceState = {
  lastSequence: null,
  verdict: 'unsequenced',
  missing: 0,
};

export function inspectStreamSequence(
  state: StreamSequenceState,
  envelope: StreamEnvelope | null | undefined,
): StreamSequenceState {
  if (!envelope) return { ...state, verdict: 'unsequenced', missing: 0 };
  const last = state.lastSequence;
  if (last === null) return { lastSequence: envelope.sequence, verdict: 'in-order', missing: 0 };
  if (envelope.sequence <= last) return { ...state, verdict: 'duplicate', missing: 0 };
  if (envelope.sequence === last + 1) {
    return { lastSequence: envelope.sequence, verdict: 'in-order', missing: 0 };
  }
  return {
    lastSequence: envelope.sequence,
    verdict: 'gap',
    missing: envelope.sequence - last - 1,
  };
}

export interface ModelInfo {
  id: string;
  name?: string;
  provider: Provider;
  modelType?: ModelType;
  /** Parameter count in billions, where the provider publishes one. */
  sizeBillion?: number;
  contextWindow?: number;
  maxOutputTokens?: number;
  capabilities?: Partial<ModelCapabilities>;
  inputCostPerMillion?: number;
  outputCostPerMillion?: number;
}

/**
 * What a provider can do, so business logic can ask that instead of asking who
 * the provider is. Every `provider === 'openai'` branch outside an adapter is a
 * trait that was never named; scripts/check-capability-boundaries.mjs tracks
 * the remaining ones.
 */
export const PROVIDER_TRAITS = [
  'adaptive-thinking',
  'native-web-fetch',
  'native-web-search',
  'server-side-file-store',
  'audio-transcription',
  'image-generation',
  'video-generation',
  'strict-tool-schemas',
  'zero-data-retention',
] as const;

export type ProviderTrait = (typeof PROVIDER_TRAITS)[number];

/**
 * Absent traits mean the adapter has not declared any, which reads as "does
 * not do this". A caller that needs a trait an adapter cannot state must treat
 * it as unsupported rather than guessing from the vendor name.
 */
export function providerAdapterHasTrait(
  adapter: Pick<ProviderAdapter, 'traits'>,
  trait: ProviderTrait,
): boolean {
  return adapter.traits?.includes(trait) ?? false;
}

export interface ProviderCatalogContext {
  apiKey?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}

export interface ReplayPolicyContext {
  modelId: string;
  baseUrl?: string;
  capabilities?: ModelMetadata['capabilities'];
}

export interface NormalizeToolSchemasContext {
  tools: ToolDef[];
  modelId: string;
  strict?: boolean;
}

export interface WrapStreamFnContext {
  modelId: string;
  baseUrl?: string;
}

export interface ReplayPolicy {
  sanitizeForReplay(messages: ProviderMessage[]): ProviderMessage[];
}

export interface ProviderAdapterConfig {
  apiKey?: string;
  baseUrl?: string;
  credentials?: ProviderCredentials;
  defaultMaxOutputTokens?: number;
  fetch?: typeof fetch;
}

export interface ProviderAdapter {
  readonly id: Provider;
  readonly label: string;
  readonly auth: readonly AuthMethod[];
  readonly config: ProviderAdapterConfig;
  readonly traits?: readonly ProviderTrait[];

  catalog(ctx?: ProviderCatalogContext): Promise<ModelInfo[]>;

  buildReplayPolicy?(ctx: ReplayPolicyContext): ReplayPolicy;

  normalizeToolSchemas?(ctx: NormalizeToolSchemasContext): void;

  wrapStreamFn?(
    ctx: WrapStreamFnContext,
  ): (req: ChatRequest, signal: AbortSignal) => AsyncIterable<StreamChunk>;

  stream(req: ChatRequest, signal: AbortSignal): AsyncIterable<StreamChunk>;
}

/**
 * Where a cancellation signal actually reaches. `external-side-effect` is the
 * boundary nothing crosses: a request already accepted by a third party is not
 * recalled by aborting the caller.
 */
export type CancellationScope =
  'provider-stream' | 'background-worker' | 'external-side-effect' | 'device-runtime';

/**
 * The five questions a cancellable operation has to answer, as a value rather
 * than as prose, so a surface can render the truth instead of guessing at it.
 * A caller that shows "stopped" while an external write is still landing has
 * told the user something false.
 */
export interface CancellationSemantics {
  /** Torn down the moment the signal fires. */
  immediatelyStopped: readonly string[];
  /** Already committed elsewhere; the signal cannot recall it. */
  cannotBeStopped: readonly string[];
  /** Whether output produced before the stop is kept rather than discarded. */
  partialOutputRetained: boolean;
  /** Whether the stopped work resumes from where it stopped, or restarts. */
  resumable: boolean;
  propagatesTo: readonly CancellationScope[];
}

/**
 * What `AbortSignal` on `ProviderAdapter.stream` buys. The socket closes and no
 * further chunk is read, but tokens the provider already billed are billed, and
 * a tool call the model asked for that a consumer already dispatched runs to
 * completion on its own path.
 */
export const PROVIDER_STREAM_CANCELLATION: CancellationSemantics = {
  immediatelyStopped: [
    'the HTTP response body is closed and no further chunk is read',
    'no further tool call is dispatched from this stream',
  ],
  cannotBeStopped: [
    'tokens the provider has already generated and billed',
    'a tool call already handed to its executor',
    'a write a tool already committed to a third party',
  ],
  partialOutputRetained: true,
  resumable: false,
  propagatesTo: ['provider-stream'],
};
