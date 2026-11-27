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
import { buildPromptCachePlan, getModelMetadataById, getModelReasoning } from '@agiworkforce/types';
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
 * The turn context rides on the latest user message and is absent from that
 * message on the next turn, so the implicit breakpoint at the message's end
 * writes an entry no later turn can read. The explicit breakpoint marks the
 * part before it, the prefix the next turn repeats, and user messages keep
 * their parts uncollapsed so that prefix serializes alike with and without the
 * turn context.
 */
function userContentWithTurnBreakpoint(blocks: ContentBlock[]): ResponsesInputContent[] {
  const parts = blocksToInputContent(blocks);
  let turnContextIndex = -1;
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const part = parts[index]!;
    if (part.type === 'input_text' && isTurnContextText(part.text)) {
      turnContextIndex = index;
      break;
    }
  }
  if (turnContextIndex <= 0) return parts;
  return parts.map((part, index) =>
    index === turnContextIndex - 1
      ? { ...part, prompt_cache_breakpoint: EXPLICIT_PROMPT_CACHE_BREAKPOINT }
      : part,
  );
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

  if (messageContent.length > 0) {
    const content = keepUserParts
      ? userContentWithTurnBreakpoint(messageContent)
      : (collapseTextOnly(messageContent) ?? blocksToInputContent(messageContent));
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
 * it to, and it stays in `instructions`.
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

function translateNativeTool(tool: unknown): ResponsesNativeTool {
  if (!tool || typeof tool !== 'object' || Array.isArray(tool)) {
    throw new TypeError('OpenAI Responses native tools must be objects');
  }
  const raw = tool as Record<string, unknown>;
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

  const cacheBreakpoints =
    options.promptCacheBreakpoints === true &&
    getModelMetadataById(req.model)?.cachePolicy?.explicitBreakpoints === true &&
    req.messages.some(carriesTurnContext) &&
    buildPromptCachePlan(req).cacheable;
  const inputItems: ResponsesInputItem[] = [];
  let turnItemsEnd = -1;
  for (const msg of req.messages) {
    inputItems.push(...translateMessage(msg, cacheBreakpoints));
    if (holdsTurnContext(msg)) turnItemsEnd = inputItems.length;
  }

  const instructions = placeSystemText(
    joinedSystemText(req.messages, req.system),
    inputItems,
    turnItemsEnd,
    compat.supportsDeveloperRole,
  );

  const tools: ResponsesTool[] = [
    ...(req.tools?.map((t) => translateTool(t, compat.supportsStrictMode)) ?? []),
    ...(req.rawVendorTools?.map(translateNativeTool) ?? []),
  ];
  const usesNativeWebSearch = tools.some(
    (tool) => tool.type === 'web_search' || tool.type === 'web_search_2025_08_26',
  );
  const toolChoice = translateToolChoice(req.toolChoice, tools);

  const reasoning = resolveReasoningConfig(req, compat);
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
    ...(req.responseFormat ? { text: { format: req.responseFormat } } : {}),
  };

  return params;
}
