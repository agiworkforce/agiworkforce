import { describe, expect, it } from 'vitest';

import type { ChatRequest, ProviderMessage } from '@agiworkforce/types';
import { LEADING_ASSISTANT_PREFACE, normalizeConversationSequence } from './conversation-sequence';
import { createProviderAdapter } from './index';

const user = (content: ProviderMessage['content']): ProviderMessage => ({ role: 'user', content });
const assistant = (content: ProviderMessage['content']): ProviderMessage => ({
  role: 'assistant',
  content,
});

describe('normalizeConversationSequence', () => {
  it('returns a sequence that already alternates from a user turn as it is', () => {
    const messages = [user('Hi'), assistant('Hello'), user('Again')];
    expect(normalizeConversationSequence(messages)).toEqual(messages);
  });

  it('joins consecutive plain assistant messages into one', () => {
    expect(
      normalizeConversationSequence([
        user('Hi'),
        assistant('Answer'),
        assistant('Card'),
        user('Q'),
      ]),
    ).toEqual([user('Hi'), assistant('Answer\n\nCard'), user('Q')]);
  });

  it('keeps the blocks, with their cache marks, of messages it joins', () => {
    const marked = {
      type: 'text' as const,
      text: 'Answer',
      cacheControl: { type: 'ephemeral' as const },
    };
    const joined = normalizeConversationSequence([
      user('Hi'),
      assistant([marked]),
      assistant('Card'),
    ]);
    expect(joined[1]).toEqual({
      role: 'assistant',
      content: [marked, { type: 'text', text: 'Card' }],
    });
  });

  it('folds a leading assistant message into the first user message', () => {
    expect(normalizeConversationSequence([assistant('Report'), user('Thanks')])).toEqual([
      user(`${LEADING_ASSISTANT_PREFACE}\n\nReport\n\nThanks`),
    ]);
  });

  it('turns a leading assistant message into a user message when no user message follows', () => {
    expect(normalizeConversationSequence([assistant('Report'), assistant('More')])).toEqual([
      user(`${LEADING_ASSISTANT_PREFACE}\n\nReport\n\nMore`),
    ]);
  });

  it('skips system messages when it looks for the first turn, and leaves them where they are', () => {
    const system: ProviderMessage = { role: 'system', content: 'Be brief' };
    expect(normalizeConversationSequence([system, assistant('Report'), user('Thanks')])).toEqual([
      system,
      user(`${LEADING_ASSISTANT_PREFACE}\n\nReport\n\nThanks`),
    ]);
  });

  it('does not join or recast a message that carries tool calls', () => {
    const calling = assistant([{ type: 'tool_use', id: 't1', name: 'search', input: { q: 'x' } }]);
    const messages = [calling, assistant('Card'), user('Q')];
    expect(normalizeConversationSequence(messages)).toEqual(messages);
  });

  it('does not join consecutive user messages', () => {
    const messages = [user('Context'), user('Question')];
    expect(normalizeConversationSequence(messages)).toEqual(messages);
  });
});

/**
 * What each provider family puts on the wire for a thread that starts with a
 * card and has a card after an answer. The request is refused on purpose so no
 * stream is needed; only the body the adapter built is read.
 */
async function sentBody(
  providerId: 'anthropic' | 'openai' | 'google' | 'deepseek' | 'perplexity' | 'ollama',
  messages: ProviderMessage[],
): Promise<Record<string, unknown>> {
  let body: Record<string, unknown> = {};
  const fetchMock = (async (_url: unknown, init?: RequestInit) => {
    body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    return new Response('{"error":{"message":"stop"}}', { status: 400 });
  }) as typeof fetch;
  const adapter = createProviderAdapter(providerId, {
    apiKey: 'test-key',
    fetch: fetchMock,
  } as never);
  const request: ChatRequest = { model: 'model-under-test', messages, maxOutputTokens: 16 };
  for await (const chunk of adapter.stream(request, new AbortController().signal)) void chunk;
  return body;
}

const THREAD: ProviderMessage[] = [
  assistant('Card: weekly report is ready.'),
  user('Thanks, summarise it'),
  assistant('Summary.'),
  assistant('Card: a question for you.'),
  user('Answer it'),
];

function rolesOf(body: Record<string, unknown>, key: 'messages' | 'contents' | 'input'): string[] {
  return (body[key] as Array<{ role: string }>).map((item) => item.role);
}

describe('what each provider family is sent for a thread of cards', () => {
  it.each([
    ['anthropic', 'messages'],
    ['deepseek', 'messages'],
    ['perplexity', 'messages'],
    ['ollama', 'messages'],
  ] as const)('%s gets a thread that starts with the person and alternates', async (id, key) => {
    const roles = rolesOf(await sentBody(id, THREAD), key).filter((role) => role !== 'system');
    expect(roles).toEqual(['user', 'assistant', 'user']);
  });

  it('google gets a thread that starts with the person and alternates', async () => {
    expect(rolesOf(await sentBody('google', THREAD), 'contents')).toEqual([
      'user',
      'model',
      'user',
    ]);
  });

  it('openai gets the same turns', async () => {
    const body = await sentBody('openai', THREAD);
    const items = (body['input'] ?? body['messages']) as Array<{ role: string }>;
    expect(
      items
        .filter((item) => item.role !== 'system' && item.role !== 'developer')
        .map((i) => i.role),
    ).toEqual(['user', 'assistant', 'user']);
  });
});
