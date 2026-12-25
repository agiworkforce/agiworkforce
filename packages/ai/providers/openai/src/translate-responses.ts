import type {
  ChatRequest,
  ContentBlock,
  FileBlock,
  ImageBlock,
  ProviderMessage,
  TextBlock,
  ToolDef,
  ToolChoice,
} from '@agiworkforce/types';
import {
  buildPromptCachePlan,
  chooseCacheLifetime,
  getModelMetadataById,
  getModelReasoning,
} from '@agiworkforce/types';
import type { OpenAICompletionsCompatDefaults } from '@agiworkforce/provider-protocol';
import {
  isTurnContextText,
  normalizeOpenAIStrictToolParameters,
  resolveOpenAIReasoningEffortForModel,
  resolveOpenAIToolStrictness,
  splitSystemPromptCacheBoundary,
  stripSystemPromptCacheBoundary,
} from '@agiworkforce/provider-protocol';

import type {
  ResponsesCreateParams,
  ResponsesFunctionTool,
  ResponsesInputContent,
  ResponsesInputItem,
  ResponsesInputMessage,
  ResponsesPromptCacheBreakpoint,
  ResponsesReasoningConfig,
  ResponsesNativeTool,
  ResponsesTool,
  ResponsesToolChoice,
} from './responses-types';
import { acceptsSamplingParameters } from './sampling';
import { derivePromptCacheKey, wireMetadata } from './translate';

function isTextBlock(b: ContentBlock): b is TextBlock {
  return b.type === 'text';
}
function isImageBlock(b: ContentBlock): b is ImageBlock {
  return b.type === 'image';
}
function isFileBlock(b: ContentBlock): b is FileBlock {
  return b.type === 'file';
}

function blocksToInputContent(blocks: ContentBlock[]): ResponsesInputContent[] {
  const out: ResponsesInputContent[] = [];
  for (const b of blocks) {
    if (isTextBlock(b)) {
      out.push({ type: 'input_text', text: b.text });
    } else if (isImageBlock(b)) {
      const image_url =
        b.source.type === 'base64'
          ? `data:${b.source.mediaType};base64,${b.source.data}`
          : b.source.url;
      out.push(
        b.detail
          ? { type: 'input_image', image_url, detail: b.detail }
          : { type: 'input_image', image_url },
      );
    } else if (isFileBlock(b)) {
      out.push({
        type: 'input_file',
        filename: b.filename,
        file_data: `data:${b.source.mediaType};base64,${b.source.data}`,
      });
    }
  }
  return out;
}

function collapseTextOnly(blocks: ContentBlock[]): string | undefined {
  const texts = blocks.filter(isTextBlock).map((b) => b.text);
  const hasNonText = blocks.some((b) => !isTextBlock(b));
  if (texts.length === 0) return undefined;
  return hasNonText ? undefined : texts.join('\n\n');
}

const EXPLICIT_PROMPT_CACHE_BREAKPOINT: ResponsesPromptCacheBreakpoint = { mode: 'explicit' };

/**
 * The turn context (time, the turn's guidance) holds for one turn and is gone
 * from the next. Inside the user message it would be written to the cache with
 * that message and never read again, so on a turn that caches it travels as a
 * developer message right after the user message: the implicit breakpoint at
 * the end of the user message then covers only what the next turn repeats,
 * and a developer message after the opening ones is never a cache boundary.
 */
function turnContextMessage(texts: readonly string[]): ResponsesInputMessage {
  return {
    type: 'message',
    role: 'developer',
    content: [{ type: 'input_text', text: texts.join('\n\n') }],
  };
}

function carriesTurnContext(msg: ProviderMessage): boolean {
  return (
    msg.role === 'user' &&
    Array.isArray(msg.content) &&
    msg.content.some((block) => block.type === 'text' && isTurnContextText(block.text))
  );
}

function translateMessage(msg: ProviderMessage, cacheBreakpoints: boolean): ResponsesInputItem[] {
  if (msg.role === 'system') return [];

  const items: ResponsesInputItem[] = [];
  const keepUserParts = cacheBreakpoints && msg.role === 'user';

  if (typeof msg.content === 'string') {
    if (keepUserParts && isTurnContextText(msg.content)) return [turnContextMessage([msg.content])];
    if (keepUserParts && msg.content.length > 0) {
      items.push({
        type: 'message',
        role: msg.role,
        content: [{ type: 'input_text', text: msg.content }],
      });
      return items;
    }
    const message: ResponsesInputMessage = {
      type: 'message',
      role: msg.role,
      content: msg.content,
    };
    items.push(message);
    return items;
  }

  const messageContent: ContentBlock[] = [];
  for (const b of msg.content) {
    if (b.type === 'tool_use') {
      items.push({
        type: 'function_call',
        call_id: b.id,
        name: b.name,
        arguments: JSON.stringify(b.input),
      });
    } else if (b.type === 'tool_result') {
      const output =
        typeof b.content === 'string' ? b.content : b.content.map((c) => c.text).join('\n');
      items.push({
        type: 'function_call_output',
        call_id: b.toolUseId,
        output,
      });
    } else if (b.type === 'text' || b.type === 'image' || b.type === 'file') {
      messageContent.push(b);
    }
    // thinking blocks: drop from history (reasoning is server-side per
    // previous_response_id; replaying it confuses the model).
  }

  if (messageContent.length > 0 && keepUserParts) {
    const isContext = (b: ContentBlock) => isTextBlock(b) && isTurnContextText(b.text);
    const own = blocksToInputContent(messageContent.filter((b) => !isContext(b)));
    if (own.length > 0) items.push({ type: 'message', role: msg.role, content: own });
    const context = messageContent.filter(isContext).map((b) => (b as TextBlock).text);
    if (context.length > 0) items.push(turnContextMessage(context));
  } else if (messageContent.length > 0) {
    const content = collapseTextOnly(messageContent) ?? blocksToInputContent(messageContent);
    if (typeof content === 'string' ? content.length > 0 : content.length > 0) {
      items.push({ type: 'message', role: msg.role, content });
    }
  }

  return items;
}

function joinedSystemText(
  messages: ProviderMessage[],
  explicit?: ChatRequest['system'],
): string | undefined {
  if (explicit !== undefined) {
    return typeof explicit === 'string'
      ? explicit
      : explicit.map((b: TextBlock) => b.text).join('\n\n');
  }
  const systems = messages.filter((m) => m.role === 'system');
  if (systems.length === 0) return undefined;
  return systems
    .map((m) => {
      if (typeof m.content === 'string') return m.content;
      return m.content
        .filter(isTextBlock)
        .map((b) => b.text)
        .join('\n\n');
    })
    .join('\n\n');
}

function holdsTurnContext(msg: ProviderMessage): boolean {
  return (
    carriesTurnContext(msg) ||
    (msg.role === 'user' && typeof msg.content === 'string' && isTurnContextText(msg.content))
  );
}

/**
 * The system text after the cache boundary holds for this turn only. Kept in
 * `instructions` it would sit ahead of the whole history and rewrite it on
 * every turn that carries it, so it travels as a developer message right after
 * the turn's own message, where the turn context already sits, with the same
 * authority as `instructions`. Without a turn context there is no turn to pin
 * it to, and it stays with the stable text. Returns the text that opens the
 * conversation.
 */
function placeSystemText(
  systemText: string | undefined,
  inputItems: ResponsesInputItem[],
  turnItemsEnd: number,
  supportsDeveloperRole: boolean,
): string | undefined {
  if (systemText === undefined) return undefined;
  if (!supportsDeveloperRole || turnItemsEnd === -1) {
    return stripSystemPromptCacheBoundary(systemText);
  }
  const split = splitSystemPromptCacheBoundary(systemText);
  if (!split) return systemText.trimEnd();
  if (split.dynamicSuffix) {
    inputItems.splice(turnItemsEnd, 0, {
      type: 'message',
      role: 'developer',
      content: [{ type: 'input_text', text: stripSystemPromptCacheBoundary(split.dynamicSuffix) }],
    });
  }
  return split.stablePrefix;
}

/**
 * On models with explicit breakpoints the opening system text is the first
 * developer message of `input`, not `instructions`: on the newest of them,
 * `instructions` render after the input and are billed uncached on every
 * request, and `instructions` cannot carry a breakpoint on any of them. The
 * breakpoint after it lets every conversation of the same cache key reuse the
 * tools and system text, not only later turns of one conversation.
 */
function openingDeveloperMessage(
  text: string,
  breakpoint: ResponsesPromptCacheBreakpoint | undefined,
): ResponsesInputMessage {
  return {
    type: 'message',
    role: 'developer',
    content: [
      breakpoint
        ? { type: 'input_text', text, prompt_cache_breakpoint: breakpoint }
        : { type: 'input_text', text },
    ],
  };
}

/**
 * The opening developer message holds the system text and the user's own
 * instructions, and the cache key is per user, so it is written for twelve
 * hours only when this user came back often enough to repay the 2.5x write
 * (`chooseCacheLifetime`), on a model the catalog prices a 12-hour write for.
 */
function openingBreakpoint(req: ChatRequest): ResponsesPromptCacheBreakpoint {
  const metadata: object | null = getModelMetadataById(req.model);
  const read = metadata && 'cached_input' in metadata ? metadata.cached_input : undefined;
  const shortWrite = metadata && 'cached_write' in metadata ? metadata.cached_write : undefined;
  const longWrite =
    metadata && 'cached_write_12h' in metadata ? metadata.cached_write_12h : undefined;
  const prices =
    typeof read === 'number' && typeof shortWrite === 'number' && typeof longWrite === 'number'
      ? { read, shortWrite, longWrite }
      : undefined;
  return chooseCacheLifetime(req, 'personal', prices) === 'long'
    ? { ...EXPLICIT_PROMPT_CACHE_BREAKPOINT, ttl: '12h' }
    : EXPLICIT_PROMPT_CACHE_BREAKPOINT;
}

function translateTool(tool: ToolDef, supportsStrictMode: boolean): ResponsesFunctionTool {
  const strict = resolveOpenAIToolStrictness(tool, supportsStrictMode);
  const parameters = normalizeOpenAIStrictToolParameters(tool.inputSchema, strict === true);
  return {
    type: 'function',
    name: tool.name,
    description: tool.description,
    parameters: parameters as Record<string, unknown>,
    ...(strict !== undefined ? { strict } : {}),
  };
}

/**
 * Our requests limit a hosted tool on the tool itself, as Anthropic's do. The
 * Responses API takes one limit for all built-in tools of a response.
 */
function hostedToolCallLimit(tools: readonly unknown[] | undefined): number | undefined {
  const limits = (tools ?? []).flatMap((tool) => {
    const uses = (tool as { max_uses?: unknown } | null)?.max_uses;
    return typeof uses === 'number' ? [uses] : [];
  });
  return limits.length > 0 ? limits.reduce((sum, uses) => sum + uses, 0) : undefined;
}

function translateNativeTool(tool: unknown): ResponsesNativeTool {
  if (!tool || typeof tool !== 'object' || Array.isArray(tool)) {
    throw new TypeError('OpenAI Responses native tools must be objects');
  }
  const { max_uses: _maxUses, ...raw } = tool as Record<string, unknown>;
  const type = raw['type'];
  if (typeof type !== 'string' || type.trim().length === 0) {
    throw new TypeError('OpenAI Responses native tools require a non-empty type');
  }
  // Responses rejects code_interpreter without a container ("Missing required
  // parameter: 'tools[].container'"); auto reuses the response's live container.
  if (type === 'code_interpreter' && raw['container'] == null) {
    return { ...raw, type, container: { type: 'auto' } };
  }
  return { ...raw, type };
}

/**
 * A hosted Responses tool is chosen by its own `type`, not by the function
 * shape: `{ type: 'web_search' }`, never `{ type: 'function', name:
 * 'web_search' }`. The canonical `ToolChoice` carries only a name, so the
 * request's own tool list is what resolves which of the two shapes to send.
 * Dated hosted variants (`web_search_2025_08_26`) answer to the undated name.
 */
function findHostedToolType(tools: readonly ResponsesTool[], name: string): string | undefined {
  return tools.find(
    (tool) =>
      tool.type !== 'function' &&
      (tool.type === name || tool.type.startsWith(`${name}${HOSTED_TOOL_VARIANT_SEPARATOR}`)),
  )?.type;
}

const HOSTED_TOOL_VARIANT_SEPARATOR = '_';

function translateToolChoice(
  choice: ToolChoice | undefined,
  tools: readonly ResponsesTool[],
): ResponsesToolChoice | undefined {
  if (choice === undefined) return undefined;
  if (choice === 'auto') return 'auto';
  if (choice === 'none') return 'none';
  if (choice === 'required') return 'required';
  const hostedType = findHostedToolType(tools, choice.name);
  if (hostedType !== undefined) return { type: hostedType };
  return { type: 'function', name: choice.name };
}

const REASONING_SUMMARY_MODE: NonNullable<ResponsesReasoningConfig['summary']> = 'auto';
const FALLBACK_REASONING_EFFORT = 'medium' as const;

function thinkingBudgetToEffort(
  budgetTokens: number | undefined,
): 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' {
  if (budgetTokens === undefined) return FALLBACK_REASONING_EFFORT;
  if (budgetTokens >= 30000) return 'xhigh';
  if (budgetTokens >= 16000) return 'high';
  if (budgetTokens >= 4000) return FALLBACK_REASONING_EFFORT;
  if (budgetTokens >= 1000) return 'low';
  return 'minimal';
}

function resolveReasoningConfig(
  req: ChatRequest,
  compat: OpenAICompletionsCompatDefaults,
): ResponsesReasoningConfig | undefined {
  if (!compat.supportsReasoningEffort) return undefined;
  if (req.thinking?.type === 'disabled') return undefined;

  const modelReasoning = getModelReasoning(req.model);
  const hasExplicitSignal = req.effort !== undefined || req.thinking?.type === 'enabled';
  if (!hasExplicitSignal && !modelReasoning.capable) return undefined;

  const requested =
    req.effort ??
    (req.thinking?.type === 'enabled'
      ? thinkingBudgetToEffort(req.thinking.budgetTokens)
      : (modelReasoning.defaultEffort ?? FALLBACK_REASONING_EFFORT));

  const resolved = resolveOpenAIReasoningEffortForModel({
    model: { provider: 'openai', id: req.model },
    effort: requested,
  });

  return resolved
    ? {
        effort: resolved as NonNullable<ResponsesReasoningConfig['effort']>,
        summary: REASONING_SUMMARY_MODE,
      }
    : undefined;
}

/**
 * Effort for a model that changes it mid-conversation with a
 * `configuration_update` item. The request-level effort renders into the
 * hidden system text ahead of the tools, so it stays at the model's default on
 * every turn and the turn's own effort travels as an update at the end of the
 * input, where nothing a later turn repeats follows it.
 */
function resolveEffortByUpdate(
  req: ChatRequest,
  compat: OpenAICompletionsCompatDefaults,
  turn: ResponsesReasoningConfig | undefined,
): { reasoning: ResponsesReasoningConfig | undefined; update: ResponsesInputItem | undefined } {
  const base = resolveReasoningConfig({ ...req, effort: undefined, thinking: undefined }, compat);
  if (!base) return { reasoning: turn, update: undefined };
  const turnEffort =
    turn?.effort ??
    (req.thinking?.type === 'disabled' && compat.supportsReasoningEffort
      ? resolveOpenAIReasoningEffortForModel({
          model: { provider: 'openai', id: req.model },
          effort: 'none',
        })
      : undefined);
  if (turnEffort === undefined || turnEffort === base.effort) {
    return { reasoning: base, update: undefined };
  }
  return {
    reasoning: base,
    update: {
      type: 'configuration_update',
      reasoning: { effort: turnEffort as NonNullable<ResponsesReasoningConfig['effort']> },
    },
  };
}

export interface TranslateResponsesOptions {
  compat: OpenAICompletionsCompatDefaults;
  previousResponseId?: string;
  store?: boolean;
  serviceTier?: 'auto' | 'default' | 'flex';
  promptCacheBreakpoints?: boolean;
}

export function translateChatRequestToResponses(
  req: ChatRequest,
  options: TranslateResponsesOptions,
): ResponsesCreateParams {
  const { compat } = options;

  const cachePolicy = getModelMetadataById(req.model)?.cachePolicy;
  const explicitCaching =
    options.promptCacheBreakpoints === true && cachePolicy?.explicitBreakpoints === true;
  // OpenAI documents every prompt caching feature, both the 30m and 12h
  // lifetimes, as compatible with zero data retention: encrypted KV tensors in
  // GPU-local storage, gone within 24 hours (developers.openai.com/api/docs/
  // guides/prompt-caching and /guides/your-data, read 2026-11-29), so a
  // zero-retention turn caches here. A single-use request nothing will repeat
  // marks no breakpoint and turns the implicit one off, so it writes nothing.
  const writesCache =
    explicitCaching &&
    buildPromptCachePlan(req, { zeroRetentionCaching: true }).cacheable &&
    req.promptCache?.reuse !== 'single_use';
  const cacheBreakpoints = writesCache && req.messages.some(holdsTurnContext);
  const inputItems: ResponsesInputItem[] = [];
  let turnItemsEnd = -1;
  for (const msg of req.messages) {
    inputItems.push(...translateMessage(msg, cacheBreakpoints));
    if (holdsTurnContext(msg)) turnItemsEnd = inputItems.length;
  }

  const openingText = placeSystemText(
    joinedSystemText(req.messages, req.system),
    inputItems,
    turnItemsEnd,
    compat.supportsDeveloperRole,
  );
  const opensWithDeveloper =
    explicitCaching &&
    compat.supportsDeveloperRole &&
    openingText !== undefined &&
    openingText !== '';
  if (opensWithDeveloper) {
    inputItems.unshift(
      openingDeveloperMessage(openingText, writesCache ? openingBreakpoint(req) : undefined),
    );
  }
  const instructions = opensWithDeveloper ? undefined : openingText;

  const tools: ResponsesTool[] = [
    ...(req.tools?.map((t) => translateTool(t, compat.supportsStrictMode)) ?? []),
    ...(req.rawVendorTools?.map(translateNativeTool) ?? []),
  ];
  const usesNativeWebSearch = tools.some(
    (tool) => tool.type === 'web_search' || tool.type === 'web_search_2025_08_26',
  );
  const toolChoice = translateToolChoice(req.toolChoice, tools);
  const maxToolCalls = hostedToolCallLimit(req.rawVendorTools);

  const turnReasoning = resolveReasoningConfig(req, compat);
  // Only a conversation turn, whose prefix the next turn repeats, keeps the
  // default effort; any other request states its own.
  const { reasoning, update } =
    cacheBreakpoints && cachePolicy?.effortUpdates === true
      ? resolveEffortByUpdate(req, compat, turnReasoning)
      : { reasoning: turnReasoning, update: undefined };
  if (update) inputItems.push(update);
  const sampling = acceptsSamplingParameters(req.model, reasoning?.effort);

  const promptCacheKey = derivePromptCacheKey(req);
  const metadata = wireMetadata(req);

  const params: ResponsesCreateParams = {
    model: req.model,
    input: inputItems,
    stream: true,
    ...(instructions ? { instructions } : {}),
    ...(tools.length > 0 ? { tools } : {}),
    ...(usesNativeWebSearch ? { include: ['web_search_call.action.sources'] as const } : {}),
    ...(toolChoice !== undefined ? { tool_choice: toolChoice } : {}),
    ...(maxToolCalls !== undefined ? { max_tool_calls: maxToolCalls } : {}),
    ...(req.maxOutputTokens !== undefined ? { max_output_tokens: req.maxOutputTokens } : {}),
    ...(sampling && req.temperature !== undefined ? { temperature: req.temperature } : {}),
    ...(sampling && req.topP !== undefined ? { top_p: req.topP } : {}),
    ...(reasoning ? { reasoning } : {}),
    ...(options.previousResponseId ? { previous_response_id: options.previousResponseId } : {}),
    ...(options.store !== undefined ? { store: options.store } : {}),
    ...(options.serviceTier ? { service_tier: options.serviceTier } : {}),
    ...(metadata ? { metadata } : {}),
    ...(req.endUserId ? { user: req.endUserId } : {}),
    ...(promptCacheKey ? { prompt_cache_key: promptCacheKey } : {}),
    ...(explicitCaching && !writesCache
      ? { prompt_cache_options: { mode: 'explicit' as const } }
      : {}),
    ...(req.responseFormat ? { text: { format: req.responseFormat } } : {}),
  };

  return params;
}
