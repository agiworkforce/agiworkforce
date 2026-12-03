import {
  TOOL_CALL_NO_RESULT_TEXT,
  toolCallHistoryText,
  type ChatRequest,
  type ContentBlock,
  type ProviderAdapter,
  type ProviderMessage,
  type StreamChunk,
  type TextBlock,
  type ToolResultBlock,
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

function carriesToolTurns(message: ProviderMessage): boolean {
  return (
    Array.isArray(message.content) &&
    message.content.some((block) => block.type === 'tool_use' || block.type === 'tool_result')
  );
}

function resultText(block: ToolResultBlock): string {
  return typeof block.content === 'string'
    ? block.content
    : block.content.map((part) => part.text).join('\n');
}

function carriesReasoning(message: ProviderMessage): boolean {
  return (
    Array.isArray(message.content) &&
    message.content.some((block) => block.type === 'thinking' || block.type === 'redacted_thinking')
  );
}

/**
 * Tool calls and their results told as assistant text, for a request that
 * offers no tools. Anthropic refuses tool_use and tool_result blocks unless the
 * request defines tools, and other families differ, so a turn that offers none
 * (a model without tool use, a step that withholds them) carries what earlier
 * calls did in the one form every family reads. Each call becomes the text
 * `toolCallHistoryText` gives it, in place, with its result, and its result
 * block is dropped.
 *
 * An assistant message that carries reasoning is never rewritten: Anthropic
 * rejects a latest assistant message whose thinking blocks or their order
 * changed, and its prefix check fails when the text before a thinking block
 * changed. Its calls and their results stay as they are.
 */
export function toolTurnsAsText(messages: ProviderMessage[]): ProviderMessage[] {
  const toldCalls = new Set<string>();
  for (const message of messages) {
    if (
      message.role !== 'assistant' ||
      carriesReasoning(message) ||
      !Array.isArray(message.content)
    ) {
      continue;
    }
    for (const block of message.content) {
      if (block.type === 'tool_use') toldCalls.add(block.id);
    }
  }
  if (toldCalls.size === 0) return messages;

  const results = new Map<string, string>();
  for (const message of messages) {
    if (!Array.isArray(message.content)) continue;
    for (const block of message.content) {
      if (block.type === 'tool_result' && toldCalls.has(block.toolUseId)) {
        results.set(block.toolUseId, resultText(block));
      }
    }
  }

  const told: ProviderMessage[] = [];
  for (const message of messages) {
    if (
      !carriesToolTurns(message) ||
      !Array.isArray(message.content) ||
      carriesReasoning(message)
    ) {
      told.push(message);
      continue;
    }
    const blocks: ContentBlock[] = [];
    for (const block of message.content) {
      if (block.type === 'tool_result' && toldCalls.has(block.toolUseId)) continue;
      if (block.type === 'tool_use' && toldCalls.has(block.id)) {
        blocks.push({
          type: 'text',
          text: toolCallHistoryText(
            block.name,
            JSON.stringify(block.input),
            results.get(block.id) ?? TOOL_CALL_NO_RESULT_TEXT,
          ),
        });
        continue;
      }
      blocks.push(block);
    }
    if (blocks.length > 0) told.push({ ...message, content: blocks });
  }
  return told;
}

/**
 * The adapter, with every request's turns put in that shape before it is sent,
 * and earlier tool calls told as text when the request offers no tools.
 */
export function withNormalizedConversation(adapter: ProviderAdapter): ProviderAdapter {
  return {
    ...adapter,
    stream(request: ChatRequest, signal: AbortSignal): AsyncIterable<StreamChunk> {
      const messages =
        (request.tools?.length ?? 0) > 0 ? request.messages : toolTurnsAsText(request.messages);
      return adapter.stream(
        { ...request, messages: normalizeConversationSequence(messages) },
        signal,
      );
    },
  };
}
