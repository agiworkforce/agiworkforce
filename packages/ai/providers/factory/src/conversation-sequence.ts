import type {
  ChatRequest,
  ContentBlock,
  ProviderAdapter,
  ProviderMessage,
  StreamChunk,
  TextBlock,
} from '@agiworkforce/types';

/**
 * The person turn put in front of a conversation that opens with the assistant
 * (a thread that begins with a card the agent posted). It is fixed and carries
 * nothing from the conversation: whatever the assistant wrote stays in the
 * assistant role, because text the agent produced can hold content it read on
 * a web page and must never be taken for the person's own words.
 */
export const OPENING_USER_PLACEHOLDER = '(The conversation continues.)';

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
 * plain assistant text never follows plain assistant text. Nothing the
 * assistant wrote is ever moved into the person's role. Providers differ in
 * what they refuse (some join consecutive turns, some reject them, some
 * reject a conversation that opens with the assistant), so this is done once,
 * for all of them, where adapters are built.
 *
 * A sequence that already has that shape comes back unchanged. Only plain
 * assistant text is joined; a message with tool calls, results, images or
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
  if (opening === -1 || merged[opening]?.role !== 'assistant') return merged;
  return [
    ...merged.slice(0, opening),
    { role: 'user', content: OPENING_USER_PLACEHOLDER },
    ...merged.slice(opening),
  ];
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
