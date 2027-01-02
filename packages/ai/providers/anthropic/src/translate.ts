import type {
  ChatRequest,
  ContentBlock,
  ProviderMessage,
  TextBlock,
  ToolDef,
  ToolChoice,
} from '@agiworkforce/types';
import {
  buildPromptCachePlan,
  decodeTextFileBlock,
  getModelMetadataById,
  type ModelReasoning,
  isTextLikeFileMediaType,
  UnsupportedFileInputError,
  type PromptCachePlan,
} from '@agiworkforce/types';
import {
  isTurnContextBlock,
  joinSystemTextsAtCacheBoundary,
} from '@agiworkforce/provider-protocol';

import { finalizeAnthropicCacheBreakpoints } from './cache-breakpoints';
import { DROP_MISMATCHED_THINKING } from './thinking-binding';

type ThinkingDisplay = NonNullable<ModelReasoning['thinkingDisplay']>;

interface AnthropicTranslatedRequest {
  model: string;
  messages: AnthropicHistoryMessage[];
  system?: AnthropicSystemBlock[];
  tools?: AnthropicToolParam[];
  tool_choice?: AnthropicToolChoiceParam;
  max_tokens: number;
  temperature?: number;
  top_p?: number;
  top_k?: number;
  stop_sequences?: string[];
  thinking?:
    | { type: 'enabled'; budget_tokens: number; display?: ThinkingDisplay }
    | { type: 'disabled' }
    | { type: 'between_tools' }
    | {
        type: 'adaptive';
        display?: ThinkingDisplay;
        block_binding?: typeof DROP_MISMATCHED_THINKING;
      };
  output_config?: {
    effort?: string;
    format?: { type: 'json_schema'; schema: Record<string, unknown> };
  };
  metadata?: Record<string, unknown>;
  speed?: 'fast';
}

interface AnthropicMessageParam {
  role: 'user' | 'assistant';
  content: string | AnthropicContentBlock[];
}

/** A system message with no content that sets effort from where it stands. */
interface AnthropicEffortMessageParam {
  role: 'system';
  content: [];
  output_config: { effort: string };
}

/** A system message with text, which speaks for the operator from where it stands. */
interface AnthropicSystemMessageParam {
  role: 'system';
  content: AnthropicSystemBlock[];
}

type AnthropicHistoryMessage =
  AnthropicMessageParam | AnthropicEffortMessageParam | AnthropicSystemMessageParam;

type AnthropicContentBlock =
  | { type: 'text'; text: string; cache_control?: { type: 'ephemeral'; ttl?: '5m' | '1h' } }
  | {
      type: 'image';
      source: { type: 'base64'; media_type: string; data: string } | { type: 'url'; url: string };
    }
  | {
      type: 'document';
      title: string;
      source: { type: 'base64'; media_type: 'application/pdf'; data: string };
    }
  | {
      type: 'document';
      title: string;
      source: { type: 'text'; media_type: 'text/plain'; data: string };
    }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | {
      type: 'tool_result';
      tool_use_id: string;
      content:
        | string
        | Array<{ type: 'text'; text: string }>
        | Array<{ type: 'tool_reference'; tool_name: string }>;
      is_error?: boolean;
    }
  | { type: 'thinking'; thinking: string; signature?: string }
  | { type: 'redacted_thinking'; data: string };

interface AnthropicSystemBlock {
  type: 'text';
  text: string;
  cache_control?: { type: 'ephemeral'; ttl?: '5m' | '1h' };
}

interface AnthropicToolParam {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  defer_loading?: true;
}

type AnthropicToolChoiceParam =
  { type: 'auto' } | { type: 'any' } | { type: 'tool'; name: string } | { type: 'none' };

const DEFAULT_MAX_OUTPUT_TOKENS = 8192;

function resolveMaxOutputTokens(
  requested: number | undefined,
  registryCeiling: number | undefined,
): number {
  const wanted = requested ?? DEFAULT_MAX_OUTPUT_TOKENS;
  return registryCeiling === undefined ? wanted : Math.min(wanted, registryCeiling);
}

/**
 * A tool call is replayed on every later request of the conversation, so its
 * input must serialize to the same bytes each time or the cached prefix ends
 * there. The same call reaches this adapter parsed from the model's stream in
 * one step and reloaded from storage in a later turn, where a JSON column may
 * have reordered its keys; sorting them makes both one byte sequence.
 */
function canonicalToolInput(value: Record<string, unknown>): Record<string, unknown> {
  return canonicalJson(value) as Record<string, unknown>;
}

function canonicalJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (!value || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) sorted[key] = canonicalJson(record[key]);
  return sorted;
}

function translateContentBlock(block: ContentBlock): AnthropicContentBlock {
  switch (block.type) {
    case 'text':
      return {
        type: 'text',
        text: block.text,
        ...(block.cacheControl ? { cache_control: block.cacheControl } : {}),
      };
    case 'image':
      if (block.source.type === 'base64') {
        return {
          type: 'image',
          source: {
            type: 'base64',
            media_type: block.source.mediaType,
            data: block.source.data,
          },
        };
      }
      return {
        type: 'image',
        source: { type: 'url', url: block.source.url },
      };
    case 'file':
      if (block.source.mediaType === 'application/pdf') {
        return {
          type: 'document',
          title: block.filename,
          source: {
            type: 'base64',
            media_type: 'application/pdf',
            data: block.source.data,
          },
        };
      }
      // The same predicate every other route uses. Matching on `text/` alone
      // refused application/json and application/csv, which decode to
      // characters exactly like text/plain does.
      if (isTextLikeFileMediaType(block.source.mediaType)) {
        return {
          type: 'document',
          title: block.filename,
          source: {
            type: 'text',
            media_type: 'text/plain',
            data: decodeTextFileBlock(block),
          },
        };
      }
      throw new UnsupportedFileInputError(
        block.filename,
        block.source.mediaType,
        'Anthropic document input accepts PDF and text',
      );
    case 'tool_use':
      return {
        type: 'tool_use',
        id: block.id,
        name: block.name,
        input: canonicalToolInput(block.input),
      };
    case 'tool_result': {
      const content = block.toolReferences?.length
        ? block.toolReferences.map((name) => ({
            type: 'tool_reference' as const,
            tool_name: name,
          }))
        : typeof block.content === 'string'
          ? block.content
          : block.content.map((b) => ({ type: 'text' as const, text: b.text }));
      return {
        type: 'tool_result',
        tool_use_id: block.toolUseId,
        content,
        ...(block.isError ? { is_error: true } : {}),
      };
    }
    case 'thinking':
      return {
        type: 'thinking',
        thinking: block.thinking,
        ...(block.signature ? { signature: block.signature } : {}),
      };
    case 'redacted_thinking':
      return { type: 'redacted_thinking', data: block.data };
  }
}

function translateMessage(msg: ProviderMessage): AnthropicMessageParam | null {
  if (msg.role === 'system') {
    return null;
  }
  if (typeof msg.content === 'string') {
    // A person's message may carry a cache breakpoint on one request and not
    // on the next, and a breakpoint needs the block form; always sending that
    // form keeps the message the same bytes either way.
    return msg.role === 'user'
      ? { role: msg.role, content: [{ type: 'text', text: msg.content }] }
      : { role: msg.role, content: msg.content };
  }
  return {
    role: msg.role,
    content: msg.content.map(translateContentBlock),
  };
}

function thinksOnThisTurn(
  thinking: AnthropicTranslatedRequest['thinking'],
  reasoning: ModelReasoning | undefined,
): boolean {
  if (thinking !== undefined) return thinking.type === 'adaptive' || thinking.type === 'enabled';
  return reasoning?.thinkingDefault === 'adaptive' || reasoning?.canDisableThinking === false;
}

function isToolResultOnly(msg: ProviderMessage): boolean {
  return (
    Array.isArray(msg.content) &&
    msg.content.length > 0 &&
    msg.content.every((block) => block.type === 'tool_result')
  );
}

function isTurnContextOnly(msg: ProviderMessage): boolean {
  return (
    msg.role === 'user' &&
    Array.isArray(msg.content) &&
    msg.content.length > 0 &&
    msg.content.every(isTurnContextBlock)
  );
}

/**
 * Turn context that follows tool results, as a system message: in the user role
 * it is the newest thing "from the person" and says nothing they said. The API
 * takes a system message with text only right after a user message and before an
 * assistant one or the end, so anywhere else the context stays where it was.
 */
function turnContextAsSystemMessage(
  source: ProviderMessage[],
  index: number,
): AnthropicSystemMessageParam | undefined {
  const msg = source[index]!;
  const before = source[index - 1];
  const after = source[index + 1];
  if (!isTurnContextOnly(msg) || !before || !isToolResultOnly(before)) return undefined;
  if (after && after.role !== 'assistant') return undefined;
  const blocks = (msg.content as TextBlock[]).map(({ text }) => ({ type: 'text' as const, text }));
  return { role: 'system', content: blocks };
}

function lastTurnOpening(source: ProviderMessage[]): number {
  for (let index = source.length - 1; index >= 0; index -= 1) {
    if (opensTurn(source[index]!)) return index;
  }
  return -1;
}

/** A message a person wrote, which opens a turn, as against tool results or turn context. */
function opensTurn(msg: ProviderMessage): boolean {
  return msg.role === 'user' && !isToolResultOnly(msg) && !isTurnContextOnly(msg);
}

/**
 * Translates the conversation and, where effort travels by message, puts an
 * effort message after each person message whose turn ran at a different
 * effort from the one before it. The earlier turns' efforts come from their
 * stored replies, so the messages land at the same places on every request
 * and only ever get appended to; the top-level effort, part of the cached
 * prefix, stays at the model default.
 */
function translateMessages(
  source: ProviderMessage[],
  effort: { turnEffort: string | undefined; defaultEffort: string | undefined } | undefined,
  takesSystemMessages: boolean,
): AnthropicHistoryMessage[] {
  const out: AnthropicHistoryMessage[] = [];
  const lastOpening = lastTurnOpening(source);
  let effective = effort?.defaultEffort;
  source.forEach((msg, index) => {
    const translated =
      (takesSystemMessages ? turnContextAsSystemMessage(source, index) : undefined) ??
      translateMessage(msg);
    if (translated) out.push(translated);
    if (!effort || !opensTurn(msg)) return;
    const turnEffort = index === lastOpening ? effort.turnEffort : replyEffort(source, index);
    if (turnEffort === undefined || turnEffort === effective) return;
    out.push({ role: 'system', content: [], output_config: { effort: turnEffort } });
    effective = turnEffort;
  });
  return out;
}

/**
 * Effort messages from earlier turns are rebuilt from their replies; a reply
 * that does not say what it ran at would drop its message from the history and
 * rewrite everything after it, so such a conversation keeps the top-level
 * effort instead. The current turn's own steps ran at this turn's effort.
 */
function everyReplyRecordsEffort(source: ProviderMessage[]): boolean {
  const currentTurn = lastTurnOpening(source);
  return source.every(
    (msg, index) => index > currentTurn || msg.role !== 'assistant' || msg.effort !== undefined,
  );
}

function replyEffort(source: ProviderMessage[], opening: number): string | undefined {
  for (let index = opening + 1; index < source.length; index += 1) {
    const msg = source[index]!;
    if (opensTurn(msg)) return undefined;
    if (msg.role === 'assistant' && msg.effort !== undefined) return msg.effort;
  }
  return undefined;
}

function translateSystem(
  messages: ProviderMessage[],
  explicit?: ChatRequest['system'],
): AnthropicSystemBlock[] | undefined {
  if (explicit !== undefined) {
    if (typeof explicit === 'string') {
      return explicit ? [{ type: 'text', text: explicit }] : undefined;
    }
    return explicit.map((b: TextBlock) => ({
      type: 'text' as const,
      text: b.text,
      ...(b.cacheControl ? { cache_control: b.cacheControl } : {}),
    }));
  }
  const firstConversationIndex = messages.findIndex((m) => m.role !== 'system');
  const openingCount = firstConversationIndex === -1 ? messages.length : firstConversationIndex;
  const systemText = (m: ProviderMessage): string =>
    typeof m.content === 'string'
      ? m.content
      : m.content
          .filter((b): b is TextBlock => b.type === 'text')
          .map((b) => b.text)
          .join('\n\n');
  const text = joinSystemTextsAtCacheBoundary(
    messages.slice(0, openingCount).map(systemText),
    messages
      .slice(openingCount)
      .filter((m) => m.role === 'system')
      .map(systemText),
  );
  return text ? [{ type: 'text', text }] : undefined;
}

const TOP_LEVEL_COMBINATORS = ['oneOf', 'anyOf', 'allOf'] as const;

/**
 * Anthropic refuses a tool whose input schema has oneOf, anyOf or allOf at the
 * top level ("input_schema does not support oneOf, allOf, or anyOf at the top
 * level"), and the whole request fails with it. Other providers accept such
 * schemas, so clients send them; the combinators only narrow which properties
 * are required, and the tool's own handler validates its arguments.
 */
export function anthropicInputSchema(schema: Record<string, unknown>): Record<string, unknown> {
  if (!TOP_LEVEL_COMBINATORS.some((key) => key in schema)) return schema;
  const rest = { ...schema };
  for (const key of TOP_LEVEL_COMBINATORS) delete rest[key];
  return rest;
}

function translateTool(tool: ToolDef): AnthropicToolParam {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: anthropicInputSchema(tool.inputSchema),
    ...(tool.deferLoading ? { defer_loading: true as const } : {}),
  };
}

/**
 * The tools in the order they are cached: what every account is sent, then the
 * account's own, then the deferred ones, which the API leaves out of the prompt
 * until a `tool_reference` names them.
 */
function translateTools(req: ChatRequest): AnthropicToolParam[] {
  const tools = req.tools ?? [];
  const loaded = tools.filter((tool) => !tool.deferLoading);
  return [
    ...loaded.filter((tool) => !tool.accountScoped).map(translateTool),
    // Copies, so a breakpoint placed on the wire never lands on the caller's object.
    ...((req.rawVendorTools ?? []) as AnthropicToolParam[]).map((tool) => ({ ...tool })),
    ...loaded.filter((tool) => tool.accountScoped).map(translateTool),
    ...tools.filter((tool) => tool.deferLoading).map(translateTool),
  ];
}

/**
 * How many of the leading tools every account is sent, when an account's own
 * follow them. Absent, the whole list is the same for everyone.
 */
export function anthropicSharedToolCount(req: ChatRequest): number | undefined {
  const tools = req.tools ?? [];
  if (!tools.some((tool) => tool.accountScoped || tool.deferLoading)) return undefined;
  return (
    tools.filter((tool) => !tool.accountScoped && !tool.deferLoading).length +
    (req.rawVendorTools?.length ?? 0)
  );
}

function translateToolChoice(choice: ToolChoice | undefined): AnthropicToolChoiceParam | undefined {
  if (choice === undefined) return undefined;
  if (choice === 'auto') return { type: 'auto' };
  if (choice === 'none') return { type: 'none' };
  if (choice === 'required') return { type: 'any' };
  return { type: 'tool', name: choice.name };
}

const UNSUPPORTED_SCHEMA_KEYWORDS: ReadonlySet<string> = new Set([
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'maxItems',
  '$ref',
]);
const MAX_SCHEMA_DEPTH = 32;

function schemaFitsStructuredOutputs(schema: unknown, depth = 0): boolean {
  if (depth > MAX_SCHEMA_DEPTH) return false;
  if (Array.isArray(schema)) {
    return schema.every((item) => schemaFitsStructuredOutputs(item, depth + 1));
  }
  if (!schema || typeof schema !== 'object') return true;
  const record = schema as Record<string, unknown>;
  if (record['type'] === 'object' && record['additionalProperties'] !== false) return false;
  return Object.entries(record).every(([key, value]) => {
    if (UNSUPPORTED_SCHEMA_KEYWORDS.has(key)) return false;
    if (key === 'minItems' && typeof value === 'number' && value > 1) return false;
    return schemaFitsStructuredOutputs(value, depth + 1);
  });
}

function outputFormatFor(
  req: ChatRequest,
): { type: 'json_schema'; schema: Record<string, unknown> } | undefined {
  const format = req.responseFormat;
  if (format?.type !== 'json_schema' || !schemaFitsStructuredOutputs(format.schema)) {
    return undefined;
  }
  return { type: 'json_schema', schema: format.schema };
}

function withThinkingDisplay(
  thinking: AnthropicTranslatedRequest['thinking'],
  reasoning: ModelReasoning | undefined,
): AnthropicTranslatedRequest['thinking'] {
  const display = reasoning?.thinkingDisplay;
  if (!display) return thinking;
  if (thinking === undefined) {
    const thinksByDefault =
      reasoning.thinkingDefault === 'adaptive' || reasoning.canDisableThinking === false;
    return thinksByDefault ? { type: 'adaptive', display } : undefined;
  }
  if (thinking.type === 'adaptive' || thinking.type === 'enabled') return { ...thinking, display };
  return thinking;
}

export interface TranslateChatRequestOptions {
  /**
   * The upstream documents its prompt cache as eligible under zero data
   * retention for this model. Only the adapter knows which host it calls, so
   * it decides; absent, a zero-retention turn is not cached.
   */
  zeroRetentionCaching?: boolean;
  /**
   * The request goes to Anthropic's own API. Per-message effort is a beta of
   * the Claude API; a host that speaks the Messages dialect keeps the
   * top-level effort. Every model that takes an effort message there also takes
   * a system message with text (both model lists read 2026-12-26).
   */
  firstPartyHost?: boolean;
}

export function translateChatRequest(
  req: ChatRequest,
  options: TranslateChatRequestOptions = {},
): AnthropicTranslatedRequest {
  const metadata = getModelMetadataById(req.model);
  const reasoning = metadata?.reasoning;
  const effortOrder = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
  const maximumDisabledEffort = reasoning?.maxEffortWhenThinkingDisabled;
  if (
    req.thinking?.type === 'disabled' &&
    req.effort &&
    maximumDisabledEffort &&
    effortOrder.indexOf(req.effort) > effortOrder.indexOf(maximumDisabledEffort)
  ) {
    throw new Error(
      `Thinking is disabled for ${req.model}; effort must be ${maximumDisabledEffort} or lower.`,
    );
  }

  if (req.speed === 'fast' && !metadata?.fastTier) {
    throw new Error(`${req.model} has no fast output tier.`);
  }

  const system = translateSystem(req.messages, req.system);
  const tools = translateTools(req);
  const toolChoice = translateToolChoice(req.toolChoice);

  const requestedThinking =
    reasoning?.thinkingDefault === 'adaptive' &&
    reasoning.supportsManualThinking === false &&
    req.thinking?.type !== 'disabled' &&
    req.thinking !== undefined
      ? { type: 'adaptive' as const }
      : req.thinking?.type === 'enabled'
        ? {
            type: 'enabled' as const,
            budget_tokens: req.thinking.budgetTokens ?? 8000,
          }
        : req.thinking?.type === 'disabled'
          ? { type: reasoning?.disabledThinkingType ?? ('disabled' as const) }
          : req.thinking?.type === 'adaptive'
            ? { type: 'adaptive' as const }
            : undefined;
  const displayedThinking = withThinkingDisplay(requestedThinking, reasoning);
  // Only the first-party API takes the control, and only beside adaptive thinking.
  const thinking =
    options.firstPartyHost === true && displayedThinking?.type === 'adaptive'
      ? { ...displayedThinking, block_binding: DROP_MISMATCHED_THINKING }
      : displayedThinking;
  const effortByMessage =
    req.effort !== undefined &&
    options.firstPartyHost === true &&
    metadata?.cachePolicy?.effortUpdates === true &&
    thinksOnThisTurn(thinking, reasoning) &&
    req.promptCache?.repliesRecordEffort === true &&
    everyReplyRecordsEffort(req.messages) &&
    anthropicPromptCachePlan(req, options).cacheable &&
    req.promptCache?.reuse !== 'single_use';
  const messages = translateMessages(
    req.messages,
    effortByMessage
      ? { turnEffort: req.effort, defaultEffort: reasoning?.defaultEffort }
      : undefined,
    options.firstPartyHost === true && metadata?.cachePolicy?.effortUpdates === true,
  );

  const rejectsSamplingParameters = reasoning?.rejectsSamplingParameters === true;
  const metadataUserId = req.metadata?.['user_id'];
  const userId = req.endUserId ?? (typeof metadataUserId === 'string' ? metadataUserId : undefined);
  const requestMetadata = userId ? { user_id: userId } : undefined;
  const outputFormat = outputFormatFor(req);

  const translated: AnthropicTranslatedRequest = {
    model: req.model,
    messages,
    ...(system !== undefined ? { system } : {}),
    ...(tools.length > 0 ? { tools } : {}),
    ...(toolChoice ? { tool_choice: toolChoice } : {}),
    max_tokens: resolveMaxOutputTokens(req.maxOutputTokens, metadata?.maxOutputTokens),
    ...(!rejectsSamplingParameters && req.temperature !== undefined
      ? { temperature: req.temperature }
      : {}),
    ...(!rejectsSamplingParameters && req.topP !== undefined ? { top_p: req.topP } : {}),
    ...(!rejectsSamplingParameters && req.topK !== undefined ? { top_k: req.topK } : {}),
    ...(req.stopSequences ? { stop_sequences: req.stopSequences } : {}),
    ...(thinking ? { thinking } : {}),
    ...((req.effort && !effortByMessage) || outputFormat
      ? {
          output_config: {
            ...(req.effort && !effortByMessage ? { effort: req.effort } : {}),
            ...(outputFormat ? { format: outputFormat } : {}),
          },
        }
      : {}),
    ...(requestMetadata ? { metadata: requestMetadata } : {}),
    ...(req.speed === 'fast' ? { speed: 'fast' as const } : {}),
  };
  finalizeAnthropicCacheBreakpoints(
    translated as unknown as Record<string, unknown>,
    anthropicPromptCachePlan(req, options),
    req.promptCache?.reuse,
    req.promptCache?.recentSessions !== undefined,
  );
  return translated;
}

export function anthropicPromptCachePlan(
  req: ChatRequest,
  options: TranslateChatRequestOptions = {},
): PromptCachePlan {
  return buildPromptCachePlan(req, {
    ...(options.zeroRetentionCaching === true ? { zeroRetentionCaching: true } : {}),
  });
}

export type { AnthropicTranslatedRequest };
