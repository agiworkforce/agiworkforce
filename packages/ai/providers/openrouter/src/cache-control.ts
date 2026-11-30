import {
  buildPromptCachePlan,
  listCanonicalModels,
  routeCachesOnlyWhenMarked,
  type ChatRequest,
  type TextBlock,
} from '@agiworkforce/types';
import {
  isTurnContextText,
  splitSystemPromptCacheBoundary,
  splitTrailingTurnContext,
} from '@agiworkforce/provider-protocol';
import type {
  OpenAIChatCompletionCreateParams,
  OpenAIChatMessageParam,
} from '@agiworkforce/providers-openai';

export type OpenRouterAnthropicCacheRetention = 'none' | 'short' | 'long';

interface AnthropicCacheControl {
  type: 'ephemeral';
  ttl?: '5m' | '1h';
}

interface AnthropicCacheableTextBlock {
  type: 'text';
  text: string;
  cache_control?: AnthropicCacheControl;
}

const OPENROUTER_ROUTE_PROVIDER = 'open_router';

/**
 * OpenRouter passes `cache_control` to the upstream as it is and translates no
 * TTL, so the hour-long TTL goes only to a model whose developer documents it:
 * Anthropic, read from the model's catalog row.
 */
function upstreamTakesHourLongTtl(slug: string): boolean {
  return listCanonicalModels().some(
    (model) => model.openRouterSlug === slug && model.provider === 'anthropic',
  );
}

function buildCacheControl(
  retention: OpenRouterAnthropicCacheRetention,
  slug: string,
): AnthropicCacheControl | null {
  if (retention === 'none') return null;
  return retention === 'long' && upstreamTakesHourLongTtl(slug)
    ? { type: 'ephemeral', ttl: '1h' }
    : { type: 'ephemeral' };
}

type ChatMessageContent = string | Array<Record<string, unknown>>;

/**
 * The conversation entry goes on the last thing a person wrote, ahead of the
 * turn context that joins it: that text recurs on every later request and the
 * turn context does not, and in a tool loop it is re-read on every step.
 */
function markPersonTurn(params: OpenAIChatCompletionCreateParams): void {
  for (let index = params.messages.length - 1; index >= 0; index -= 1) {
    const message = params.messages[index] as unknown as {
      role: string;
      content: ChatMessageContent | null;
    };
    if (message.role !== 'user') continue;
    const parts: Array<Record<string, unknown>> =
      typeof message.content === 'string'
        ? [{ type: 'text', text: message.content }]
        : [...(message.content ?? [])];
    for (let partIndex = parts.length - 1; partIndex >= 0; partIndex -= 1) {
      const part = parts[partIndex]!;
      const text = part['text'];
      if (part['type'] !== 'text' || typeof text !== 'string' || isTurnContextText(text)) continue;
      const split = splitTrailingTurnContext(text);
      parts.splice(
        partIndex,
        1,
        ...(split
          ? [
              { ...part, text: split.before, cache_control: { type: 'ephemeral' } },
              { type: 'text', text: split.context },
            ]
          : [{ ...part, cache_control: { type: 'ephemeral' } }]),
      );
      message.content = parts;
      return;
    }
  }
}

function isSystemLikeMessage(
  msg: OpenAIChatMessageParam,
): msg is Extract<OpenAIChatMessageParam, { role: 'system' | 'developer' }> {
  return msg.role === 'system' || msg.role === 'developer';
}

function joinTextBlocks(blocks: TextBlock[]): string {
  return blocks.map((b) => b.text).join('\n\n');
}

function joinLeadingSystemMessages(messages: ChatRequest['messages']): string {
  const parts: string[] = [];
  for (const message of messages) {
    if (message.role !== 'system') break;
    parts.push(
      typeof message.content === 'string'
        ? message.content
        : joinTextBlocks(message.content.filter((b): b is TextBlock => b.type === 'text')),
    );
  }
  return parts.join('\n\n');
}

function resolveRequestSystemText(req: ChatRequest): string {
  if (req.system !== undefined) {
    return typeof req.system === 'string' ? req.system : joinTextBlocks(req.system);
  }
  return joinLeadingSystemMessages(req.messages);
}

export function applyOpenRouterAnthropicCacheControl(
  params: OpenAIChatCompletionCreateParams,
  retention: OpenRouterAnthropicCacheRetention,
  req?: ChatRequest,
): void {
  if (!routeCachesOnlyWhenMarked(OPENROUTER_ROUTE_PROVIDER, params.model)) return;
  if (req && (!buildPromptCachePlan(req).cacheable || req.promptCache?.reuse === 'single_use')) {
    return;
  }
  const cacheControl = buildCacheControl(retention, params.model);
  if (!cacheControl) return;
  markPersonTurn(params);

  const systemMessage = params.messages.find(isSystemLikeMessage);
  if (!systemMessage || systemMessage.content.length === 0) return;

  const boundarySplit = req
    ? splitSystemPromptCacheBoundary(resolveRequestSystemText(req))
    : undefined;

  if (!boundarySplit) {
    (systemMessage as unknown as { content: unknown }).content = [
      { type: 'text', text: systemMessage.content, cache_control: cacheControl },
    ];
    return;
  }

  const blocks: AnthropicCacheableTextBlock[] = [];
  if (boundarySplit.stablePrefix) {
    blocks.push({ type: 'text', text: boundarySplit.stablePrefix, cache_control: cacheControl });
  }
  if (boundarySplit.dynamicSuffix) {
    blocks.push({ type: 'text', text: boundarySplit.dynamicSuffix });
  }
  (systemMessage as unknown as { content: unknown }).content = blocks;
}
