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
import { joinSystemTextsAtCacheBoundary } from '@agiworkforce/provider-protocol';

type ThinkingDisplay = NonNullable<ModelReasoning['thinkingDisplay']>;

interface AnthropicTranslatedRequest {
  model: string;
  messages: AnthropicMessageParam[];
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
    | { type: 'adaptive'; display?: ThinkingDisplay };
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
      content: string | Array<{ type: 'text'; text: string }>;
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
      return { type: 'tool_use', id: block.id, name: block.name, input: block.input };
    case 'tool_result': {
      const content =
        typeof block.content === 'string'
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
    return { role: msg.role, content: msg.content };
  }
  return {
    role: msg.role,
    content: msg.content.map(translateContentBlock),
  };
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
  };
}

function translateToolChoice(choice: ToolChoice | undefined): AnthropicToolChoiceParam | undefined {
  if (choice === undefined) return undefined;
  if (choice === 'auto') return { type: 'auto' };
  if (choice === 'none') return { type: 'none' };
  if (choice === 'required') return { type: 'any' };
  return { type: 'tool', name: choice.name };
}

type CacheableBlock = { cache_control?: { type: 'ephemeral'; ttl?: '5m' | '1h' } };

/**
 * Breakpoints are placed by whoever assembled the blocks; which of them survive
 * to the wire is the cache plan's answer, and this is the last hop before the
 * wire that can enforce it.
 *
 * Three enforcements, in the order they matter: a turn the plan will not cache
 * loses every breakpoint, including one a route-level zero-retention obligation
 * turned on after the blocks were built; a turn that would exceed Anthropic's
 * breakpoint ceiling keeps the earliest ones, since a later breakpoint caches a
 * prefix the earlier one already covers; and an hour-long write is downgraded
 * to the default when the plan asks for short retention, because a 1h write is
 * charged at twice a 5m one and nothing but a stable toolset earns it.
 */
function applyPromptCachePlan(
  system: AnthropicSystemBlock[] | undefined,
  messages: AnthropicMessageParam[],
  plan: PromptCachePlan,
): void {
  const blocks: CacheableBlock[] = [
    ...(system ?? []),
    ...messages.flatMap((message) =>
      typeof message.content === 'string' ? [] : (message.content as CacheableBlock[]),
    ),
  ];
  let kept = 0;
  for (const block of blocks) {
    if (block.cache_control === undefined) continue;
    if (!plan.cacheable || kept >= plan.maxBreakpoints) {
      delete block.cache_control;
      continue;
    }
    if (plan.retention !== 'long' && block.cache_control.ttl !== undefined) {
      block.cache_control = { type: block.cache_control.type };
    }
    kept += 1;
  }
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

export function translateChatRequest(req: ChatRequest): AnthropicTranslatedRequest {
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

  const messages = req.messages
    .map(translateMessage)
    .filter((m): m is AnthropicMessageParam => m !== null);
  const system = translateSystem(req.messages, req.system);
  applyPromptCachePlan(system, messages, buildPromptCachePlan(req));
  const translatedTools = req.tools?.map(translateTool) ?? [];
  const tools = [...translatedTools, ...((req.rawVendorTools ?? []) as AnthropicToolParam[])];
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
  const thinking = withThinkingDisplay(requestedThinking, reasoning);

  const rejectsSamplingParameters = reasoning?.rejectsSamplingParameters === true;
  const metadataUserId = req.metadata?.['user_id'];
  const userId = req.endUserId ?? (typeof metadataUserId === 'string' ? metadataUserId : undefined);
  const requestMetadata = userId ? { user_id: userId } : undefined;
  const outputFormat = outputFormatFor(req);

  return {
    model: req.model,
    messages,
    ...(system !== undefined ? { system } : {}),
    ...(tools && tools.length > 0 ? { tools } : {}),
    ...(toolChoice ? { tool_choice: toolChoice } : {}),
    max_tokens: resolveMaxOutputTokens(req.maxOutputTokens, metadata?.maxOutputTokens),
    ...(!rejectsSamplingParameters && req.temperature !== undefined
      ? { temperature: req.temperature }
      : {}),
    ...(!rejectsSamplingParameters && req.topP !== undefined ? { top_p: req.topP } : {}),
    ...(!rejectsSamplingParameters && req.topK !== undefined ? { top_k: req.topK } : {}),
    ...(req.stopSequences ? { stop_sequences: req.stopSequences } : {}),
    ...(thinking ? { thinking } : {}),
    ...(req.effort || outputFormat
      ? {
          output_config: {
            ...(req.effort ? { effort: req.effort } : {}),
            ...(outputFormat ? { format: outputFormat } : {}),
          },
        }
      : {}),
    ...(requestMetadata ? { metadata: requestMetadata } : {}),
    ...(req.speed === 'fast' ? { speed: 'fast' as const } : {}),
  };
}

export type { AnthropicTranslatedRequest };
