import { createHash } from 'node:crypto';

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
  effortModelAccepts,
  getModelMetadataById,
  inlineFileBlockAsText,
} from '@agiworkforce/types';
import type { OpenAICompletionsCompatDefaults } from '@agiworkforce/provider-protocol';
import {
  normalizeOpenAIStrictToolParameters,
  resolveOpenAIReasoningEffortForModel,
  resolveOpenAIToolStrictness,
  splitSystemPromptCacheBoundary,
  stripSystemPromptCacheBoundary,
} from '@agiworkforce/provider-protocol';

import { acceptsSamplingParameters } from './sampling';
import type {
  OpenAIChatAssistantToolCall,
  OpenAIChatCompletionCreateParams,
  OpenAIChatMessageParam,
  OpenAIChatToolMessageParam,
  OpenAIChatTool,
  OpenAIChatToolChoice,
  OpenAIChatUserMessagePart,
} from './types';

function isTextBlock(b: ContentBlock): b is TextBlock {
  return b.type === 'text';
}

const PDF_MEDIA_TYPE = 'application/pdf';

function translateUserContent(
  blocks: ContentBlock[],
  acceptsPdfFiles: boolean,
): string | OpenAIChatUserMessagePart[] {
  const hasNonText = blocks.some((b) => b.type !== 'text');
  if (!hasNonText) {
    return blocks
      .filter(isTextBlock)
      .map((b) => b.text)
      .join('\n\n');
  }
  return blocks.flatMap<OpenAIChatUserMessagePart>((b) => {
    if (b.type === 'text') {
      return [{ type: 'text', text: b.text }];
    }
    if (b.type === 'image') {
      const url =
        b.source.type === 'base64'
          ? `data:${b.source.mediaType};base64,${b.source.data}`
          : b.source.url;
      return [{ type: 'image_url', image_url: b.detail ? { url, detail: b.detail } : { url } }];
    }
    if (b.type === 'file' && acceptsPdfFiles && b.source.mediaType === PDF_MEDIA_TYPE) {
      return [
        {
          type: 'file',
          file: {
            filename: b.filename,
            file_data: `data:${b.source.mediaType};base64,${b.source.data}`,
          },
        },
      ];
    }
    if (b.type === 'file') {
      // The Chat Completions wire format has no file part at all, so a
      // text-like document is inlined as text and opaque bytes raise
      // `unsupported_input`, which Auto rotates to a route that has a real
      // file channel. Throwing for every file, as this did, made every .txt
      // and .csv attachment fail on OpenRouter and on every OpenAI-compatible
      // vendor that shares this translator.
      return [
        {
          type: 'text',
          text: inlineFileBlockAsText(
            b,
            'this route speaks the Chat Completions format, which carries text and images only',
          ),
        },
      ];
    }
    return [];
  });
}

function translateAssistantContent(blocks: ContentBlock[]): {
  content: string | null;
  tool_calls: OpenAIChatAssistantToolCall[] | undefined;
} {
  const textParts = blocks.filter(isTextBlock).map((b) => b.text);
  const toolUses = blocks.filter((b) => b.type === 'tool_use') as Array<
    Extract<ContentBlock, { type: 'tool_use' }>
  >;
  const tool_calls = toolUses.length
    ? toolUses.map((tu) => ({
        id: tu.id,
        type: 'function' as const,
        function: {
          name: tu.name,
          arguments: JSON.stringify(tu.input),
        },
      }))
    : undefined;
  const content = textParts.length > 0 ? textParts.join('\n\n') : null;
  return { content, tool_calls };
}

function extractToolResultMessages(blocks: ContentBlock[]): OpenAIChatToolMessageParam[] {
  const out: OpenAIChatToolMessageParam[] = [];
  for (const b of blocks) {
    if (b.type !== 'tool_result') continue;
    const content =
      typeof b.content === 'string' ? b.content : b.content.map((tb) => tb.text).join('\n');
    out.push({
      role: 'tool',
      tool_call_id: b.toolUseId,
      content,
    });
  }
  return out;
}

function translateMessages(
  msgs: ProviderMessage[],
  systemRole: 'system' | 'developer',
  acceptsPdfFiles: boolean,
): OpenAIChatMessageParam[] {
  const out: OpenAIChatMessageParam[] = [];
  for (const msg of msgs) {
    if (msg.role === 'system') {
      const text =
        typeof msg.content === 'string'
          ? msg.content
          : msg.content
              .filter(isTextBlock)
              .map((b) => b.text)
              .join('\n\n');
      out.push({ role: systemRole, content: text });
      continue;
    }
    if (msg.role === 'user') {
      const blocks = typeof msg.content === 'string' ? [] : msg.content;
      const toolResultMessages = extractToolResultMessages(blocks);
      out.push(...toolResultMessages);
      const remaining =
        typeof msg.content === 'string'
          ? msg.content
          : translateUserContent(
              blocks.filter((b) => b.type !== 'tool_result'),
              acceptsPdfFiles,
            );
      if (typeof remaining === 'string') {
        if (remaining.length > 0) {
          out.push({ role: 'user', content: remaining });
        }
      } else if (remaining.length > 0) {
        out.push({ role: 'user', content: remaining });
      }
      continue;
    }
    if (typeof msg.content === 'string') {
      out.push({ role: 'assistant', content: msg.content });
      continue;
    }
    const { content, tool_calls } = translateAssistantContent(msg.content);
    out.push({
      role: 'assistant',
      content,
      ...(tool_calls ? { tool_calls } : {}),
    });
  }
  return out;
}

function prependExplicitSystem(
  messages: OpenAIChatMessageParam[],
  system: ChatRequest['system'],
  systemRole: 'system' | 'developer',
): OpenAIChatMessageParam[] {
  if (system === undefined) return messages;
  const joined =
    typeof system === 'string' ? system : system.map((b: TextBlock) => b.text).join('\n\n');
  const text = stripSystemPromptCacheBoundary(joined);
  if (messages[0]?.role === 'system' || messages[0]?.role === 'developer') {
    return [{ role: systemRole, content: text }, ...messages.slice(1)];
  }
  return [{ role: systemRole, content: text }, ...messages];
}

function translateTool(tool: ToolDef, supportsStrictMode: boolean): OpenAIChatTool {
  const strict = resolveOpenAIToolStrictness(tool, supportsStrictMode);
  const parameters = normalizeOpenAIStrictToolParameters(tool.inputSchema, strict === true);
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: parameters as Record<string, unknown>,
      ...(strict !== undefined ? { strict } : {}),
    },
  };
}

function translateToolChoice(choice: ToolChoice | undefined): OpenAIChatToolChoice | undefined {
  if (choice === undefined) return undefined;
  if (choice === 'auto') return 'auto';
  if (choice === 'none') return 'none';
  if (choice === 'required') return 'required';
  return { type: 'function', function: { name: choice.name } };
}

function thinkingBudgetToRequestedEffort(
  budgetTokens: number | undefined,
): 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' {
  if (budgetTokens === undefined) return 'medium';
  if (budgetTokens >= 30000) return 'xhigh';
  if (budgetTokens >= 16000) return 'high';
  if (budgetTokens >= 4000) return 'medium';
  if (budgetTokens >= 1000) return 'low';
  return 'minimal';
}

const OPENAI_RESPONSES_ONLY_TOOL_TYPES = new Set(['web_search_preview', 'code_interpreter']);

const PROMPT_CACHE_KEY_PREFIX = 'sysfp';
const PROMPT_CACHE_KEY_DIGEST_LENGTH = 32;

function collectLeadingSystemMessageText(messages: ProviderMessage[]): string[] {
  const out: string[] = [];
  for (const msg of messages) {
    if (msg.role !== 'system') break;
    const text =
      typeof msg.content === 'string'
        ? msg.content
        : msg.content
            .filter(isTextBlock)
            .map((b) => b.text)
            .join('\n\n');
    out.push(text);
  }
  return out;
}

/**
 * `prompt_cache_key` is a namespace shared by everything the upstream account
 * sends, and the managed deployment sends every workspace's traffic under one
 * account. The key therefore comes from the canonical cache plan, which folds
 * the tenant, the plan version and the toolset in before this hashes anything,
 * and which withholds its material entirely for a Temporary Chat, a
 * zero-retention turn, or a caller that named no tenant.
 */
export function derivePromptCacheKey(req: ChatRequest): string | undefined {
  const explicit = req.system;
  const joinedText =
    explicit !== undefined
      ? typeof explicit === 'string'
        ? explicit
        : explicit.map((b: TextBlock) => b.text).join('\n\n')
      : collectLeadingSystemMessageText(req.messages).join('\n\n');
  const stablePrefixText = splitSystemPromptCacheBoundary(joinedText)?.stablePrefix ?? joinedText;
  const plan = buildPromptCachePlan(req, { stablePrefix: stablePrefixText });
  if (!plan.keyMaterial) return undefined;
  const digest = createHash('sha256')
    .update(plan.keyMaterial)
    .digest('hex')
    .slice(0, PROMPT_CACHE_KEY_DIGEST_LENGTH);
  return `${PROMPT_CACHE_KEY_PREFIX}_${digest}`;
}

export function wireMetadata(req: ChatRequest): Record<string, string> | undefined {
  if (!req.metadata) return undefined;
  const entries = Object.entries(req.metadata).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  );
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

export interface TranslateOptions {
  compat: OpenAICompletionsCompatDefaults;
  provider: string;
}

function translateResponseFormat(
  req: ChatRequest,
): OpenAIChatCompletionCreateParams['response_format'] {
  const format = req.responseFormat;
  if (!format) return undefined;
  if (format.type === 'json_object') return { type: 'json_object' };
  return {
    type: 'json_schema',
    json_schema: { name: format.name, schema: format.schema, strict: format.strict },
  };
}

export function translateChatRequest(
  req: ChatRequest,
  options: TranslateOptions,
): OpenAIChatCompletionCreateParams {
  const { compat, provider } = options;
  const systemRole = compat.supportsDeveloperRole ? 'developer' : 'system';

  const baseMessages = translateMessages(req.messages, systemRole, provider === 'openai');
  const messages = prependExplicitSystem(baseMessages, req.system, systemRole);

  const translatedTools = req.tools?.map((t) => translateTool(t, compat.supportsStrictMode)) ?? [];
  const rawVendorTools = req.rawVendorTools ?? [];
  const hasTools = translatedTools.length + rawVendorTools.length > 0;
  const vendorTools =
    provider === 'openai'
      ? rawVendorTools.filter((t) => {
          const type = (t as { type?: unknown })?.type;
          return !(typeof type === 'string' && OPENAI_RESPONSES_ONLY_TOOL_TYPES.has(type));
        })
      : rawVendorTools;
  const tools = [
    ...translatedTools,
    ...(vendorTools as OpenAIChatCompletionCreateParams['tools'] & unknown[]),
  ];
  const toolChoice = translateToolChoice(req.toolChoice);
  const promptCacheKey = derivePromptCacheKey(req);
  const responseFormat = translateResponseFormat(req);
  const metadata = wireMetadata(req);

  const reasoningEffort = resolveChatReasoningEffort(req, compat, provider, hasTools);
  // Only the model's own provider refuses them; a gateway takes them and drops what it must.
  const servedByOwnProvider =
    provider === 'openai' || getModelMetadataById(req.model)?.provider === provider;
  const sampling = !servedByOwnProvider || acceptsSamplingParameters(req.model, reasoningEffort);

  const params: OpenAIChatCompletionCreateParams = {
    model: req.model,
    messages,
    stream: true,
    stream_options: { include_usage: compat.supportsUsageInStreaming },
    ...(tools && tools.length > 0 ? { tools } : {}),
    ...(toolChoice !== undefined ? { tool_choice: toolChoice } : {}),
    ...(sampling && req.temperature !== undefined ? { temperature: req.temperature } : {}),
    ...(sampling && req.topP !== undefined ? { top_p: req.topP } : {}),
    ...(req.stopSequences ? { stop: req.stopSequences } : {}),
    ...(req.seed !== undefined ? { seed: req.seed } : {}),
    ...(req.frequencyPenalty !== undefined ? { frequency_penalty: req.frequencyPenalty } : {}),
    ...(req.presencePenalty !== undefined ? { presence_penalty: req.presencePenalty } : {}),
    ...(req.logitBias ? { logit_bias: req.logitBias } : {}),
    ...(req.endUserId ? { user: req.endUserId } : {}),
    ...(metadata ? { metadata } : {}),
    ...(promptCacheKey ? { prompt_cache_key: promptCacheKey } : {}),
    ...(responseFormat ? { response_format: responseFormat } : {}),
  };

  if (req.maxOutputTokens !== undefined) {
    if (compat.maxTokensField === 'max_completion_tokens') {
      params.max_completion_tokens = req.maxOutputTokens;
    } else {
      params.max_tokens = req.maxOutputTokens;
    }
  }

  if (reasoningEffort !== undefined) {
    params.reasoning_effort = reasoningEffort as NonNullable<
      OpenAIChatCompletionCreateParams['reasoning_effort']
    >;
  }

  return params;
}

function resolveChatReasoningEffort(
  req: ChatRequest,
  compat: OpenAICompletionsCompatDefaults,
  provider: string,
  hasTools: boolean,
): string | undefined {
  if (provider !== 'openai') {
    const metadata = getModelMetadataById(req.model);
    if (metadata?.reasoning?.request?.effortPath === 'reasoning_effort') {
      return effortModelAccepts(metadata.id, req.effort);
    }
  }
  if (!compat.supportsReasoningEffort) return undefined;
  if (req.effort === undefined && req.thinking?.type !== 'enabled') return undefined;
  if (provider === 'openai' && hasTools) return undefined;
  const requested =
    req.effort ??
    thinkingBudgetToRequestedEffort(
      req.thinking?.type === 'enabled' ? req.thinking.budgetTokens : undefined,
    );
  return (
    resolveOpenAIReasoningEffortForModel({
      model: { provider: 'openai', id: req.model },
      effort: requested,
    }) ?? undefined
  );
}
