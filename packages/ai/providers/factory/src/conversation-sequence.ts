import type {
  ChatRequest,
  ContentBlock,
  ProviderAdapter,
  ProviderMessage,
  StreamChunk,
  TextBlock,
} from '@agiworkforce/types';

/**
 * Said to the model once, in front of an opening assistant message that had to
 * become a person turn (a thread that begins with a card the agent posted).
 */
export const LEADING_ASSISTANT_PREFACE = 'Earlier in this conversation you posted:';

function plainText(message: ProviderMessage): TextBlock[] | null {
  if (typeof message.content === 'string') return [{ type: 'text', text: message.content }];
  return message.content.every((block): block is TextBlock => block.type === 'text')
    ? message.content
    : null;
}

function joined(first: ProviderMessage, second: ProviderMessage): ProviderMessage | null {
  const left = plainText(first);
  const right = plainText(second);
  if (!left || !right) return null;
  if (typeof first.content === 'string' && typeof second.content === 'string') {
    return { ...first, content: `${first.content}\n\n${second.content}` };
  }
  const blocks: ContentBlock[] = [...left, ...right];
  return { ...first, content: blocks };
}

/**
 * The turns a provider is asked to continue, in the one shape every family
 * accepts: after the system messages the first turn is the person's, and
 * plain assistant text never follows plain assistant text. Providers differ in
 * what they refuse (some join consecutive turns, some reject them, some
 * reject a conversation that opens with the assistant), so this is done once,
 * for all of them, where adapters are built.
 *
 * A sequence that already has that shape comes back unchanged. Only plain
 * text is joined or recast; a message with tool calls, results, images or
 * reasoning is left alone, and so are consecutive person turns.
 */
export function normalizeConversationSequence(messages: ProviderMessage[]): ProviderMessage[] {
  const merged: ProviderMessage[] = [];
  for (const message of messages) {
    const previous = merged[merged.length - 1];
    const combined =
      previous && previous.role === 'assistant' && message.role === 'assistant'
        ? joined(previous, message)
        : null;
    if (combined) merged[merged.length - 1] = combined;
    else merged.push(message);
  }

  const opening = merged.findIndex((message) => message.role !== 'system');
  const first = opening === -1 ? undefined : merged[opening];
  if (!first || first.role !== 'assistant') return merged;
  const text = plainText(first);
  if (!text) return merged;

  const recast: ProviderMessage = {
    role: 'user',
    content: `${LEADING_ASSISTANT_PREFACE}\n\n${text.map((block) => block.text).join('\n\n')}`,
  };
  const next = merged[opening + 1];
  const folded = next && next.role === 'user' ? joined(recast, next) : null;
  return folded
    ? [...merged.slice(0, opening), folded, ...merged.slice(opening + 2)]
    : [...merged.slice(0, opening), recast, ...merged.slice(opening + 1)];
}

/** The adapter, with every request's turns put in that shape before it is sent. */
export function withNormalizedConversation(adapter: ProviderAdapter): ProviderAdapter {
  return {
    ...adapter,
    stream(request: ChatRequest, signal: AbortSignal): AsyncIterable<StreamChunk> {
      return adapter.stream(
        { ...request, messages: normalizeConversationSequence(request.messages) },
        signal,
      );
    },
  };
}
