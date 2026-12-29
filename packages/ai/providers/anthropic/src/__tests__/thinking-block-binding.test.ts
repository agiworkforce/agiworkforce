import { describe, expect, it, vi } from 'vitest';
import type { ChatRequest, ProviderMessage, StreamChunk } from '@agiworkforce/types';

import { ANTHROPIC_THINKING_BINDING_BETA, createAnthropicAdapter } from '../index';
import { translateChatRequest } from '../translate';
import { ANTHROPIC_BETWEEN_TOOLS_MODEL_ID, ANTHROPIC_PREMIUM_MODEL_ID } from './model-fixtures';

const TOOL = { name: 'gmail_search', description: 'search mail', inputSchema: { type: 'object' } };

const BOUND_TO_ANOTHER_CONVERSATION =
  'messages.2.content.0: Invalid `signature` in `thinking` block. The block is bound to a ' +
  'different conversation. Remove the block, or set ' +
  '`thinking.block_binding.prefix_mismatch_behavior` to "drop_block". The `system` prompt and ' +
  'the `tools` list both differ from when this block was created.';

/** The second step of a tool turn: the first step thought, called a tool and got its result. */
const SECOND_STEP: ProviderMessage[] = [
  { role: 'system', content: 'You are AGI Workforce.' },
  { role: 'user', content: 'how many messages match?' },
  {
    role: 'assistant',
    content: [
      { type: 'thinking', thinking: 'search first', signature: 'sig-step-1' },
      { type: 'redacted_thinking', data: 'opaque-step-1' },
      { type: 'tool_use', id: 'toolu_1', name: 'gmail_search', input: { q: 'subject:x' } },
    ],
  },
  {
    role: 'user',
    content: [{ type: 'tool_result', toolUseId: 'toolu_1', content: '0 messages' }],
  },
];

function secondStep(overrides: Partial<ChatRequest> = {}): ChatRequest {
  return {
    model: ANTHROPIC_PREMIUM_MODEL_ID,
    messages: SECOND_STEP,
    tools: [TOOL],
    thinking: { type: 'adaptive' },
    ...overrides,
  };
}

function sse(events: object[]): string {
  return events
    .map(
      (event) => `event: ${(event as { type: string }).type}\ndata: ${JSON.stringify(event)}\n\n`,
    )
    .join('');
}

const OK_STREAM = sse([
  {
    type: 'message_start',
    message: {
      id: 'msg_ok',
      type: 'message',
      role: 'assistant',
      content: [],
      model: ANTHROPIC_PREMIUM_MODEL_ID,
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 0 },
    },
  },
  {
    type: 'message_delta',
    delta: { stop_reason: 'end_turn', stop_sequence: null },
    usage: { output_tokens: 5 },
  },
  { type: 'message_stop' },
]);

const okResponse = (): Response =>
  new Response(OK_STREAM, { status: 200, headers: { 'content-type': 'text/event-stream' } });

const refusal = (message: string) => (): Response =>
  new Response(
    JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message } }),
    {
      status: 400,
      headers: { 'content-type': 'application/json' },
    },
  );

interface SentRequest {
  body: Record<string, unknown>;
  betas: string[];
}

async function send(
  req: ChatRequest,
  responses: Array<() => Response>,
  baseUrl?: string,
): Promise<{ sent: SentRequest[]; chunks: StreamChunk[] }> {
  const queue = [...responses];
  const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
    const next = queue.shift();
    if (!next) throw new Error('unexpected request');
    return next();
  });
  const adapter = createAnthropicAdapter({
    apiKey: 'test-key',
    fetch: fetch as unknown as typeof globalThis.fetch,
    ...(baseUrl ? { baseUrl } : {}),
  });
  const chunks: StreamChunk[] = [];
  for await (const chunk of adapter.stream(req, new AbortController().signal)) chunks.push(chunk);
  return {
    sent: fetch.mock.calls.map(([, init]) => ({
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      betas: (new Headers(init?.headers).get('anthropic-beta') ?? '').split(',').filter(Boolean),
    })),
    chunks,
  };
}

function blockTypes(body: Record<string, unknown>): string[][] {
  return (body['messages'] as Array<{ content: unknown }>).map((message) =>
    Array.isArray(message.content)
      ? (message.content as Array<{ type: string }>).map((block) => block.type)
      : ['string'],
  );
}

describe('what happens to replayed thinking when the request before it changed', () => {
  it('asks the first-party API to drop a mismatched block instead of refusing the request', () => {
    const translated = translateChatRequest(secondStep(), { firstPartyHost: true });

    expect(translated.thinking).toMatchObject({
      type: 'adaptive',
      block_binding: { prefix_mismatch_behavior: 'drop_block' },
    });
  });

  it('sends no binding control to a host that only speaks the Messages dialect', () => {
    const translated = translateChatRequest(secondStep(), { firstPartyHost: false });

    expect(translated.thinking).not.toHaveProperty('block_binding');
  });

  it('adds nothing to the thinking-off setting, which takes no other field', () => {
    const translated = translateChatRequest(
      secondStep({ model: ANTHROPIC_BETWEEN_TOOLS_MODEL_ID, thinking: { type: 'disabled' } }),
      { firstPartyHost: true },
    );

    expect(translated.thinking).toEqual({ type: 'between_tools' });
  });

  it('sends the control with the beta that permits it', async () => {
    const { sent } = await send(secondStep(), [okResponse]);

    expect(sent).toHaveLength(1);
    expect(sent[0]!.betas).toContain(ANTHROPIC_THINKING_BINDING_BETA);
    expect(sent[0]!.body['thinking']).toMatchObject({
      block_binding: { prefix_mismatch_behavior: 'drop_block' },
    });
  });

  it('leaves the beta off when it sends no control', async () => {
    const { sent } = await send(secondStep(), [okResponse], 'https://gateway.example/anthropic');

    expect(sent[0]!.betas).not.toContain(ANTHROPIC_THINKING_BINDING_BETA);
    expect(sent[0]!.body['thinking']).not.toHaveProperty('block_binding');
  });
});

describe('recovering when the provider still refuses a replayed thinking block', () => {
  it('sends the step again without thinking blocks and finishes the turn', async () => {
    const { sent, chunks } = await send(
      secondStep(),
      [refusal(BOUND_TO_ANOTHER_CONVERSATION), okResponse],
      'https://gateway.example/anthropic',
    );

    expect(sent).toHaveLength(2);
    expect(blockTypes(sent[0]!.body)[1]).toEqual(['thinking', 'redacted_thinking', 'tool_use']);
    expect(blockTypes(sent[1]!.body)[1]).toEqual(['tool_use']);
    expect(blockTypes(sent[1]!.body)[2]).toEqual(['tool_result']);
    expect(chunks.some((chunk) => chunk.type === 'error')).toBe(false);
    expect(chunks.at(-1)).toMatchObject({ type: 'stop', reason: 'end_turn' });
  });

  it('finishes a turn with thinking off after a declined tool left the tool list', async () => {
    const { sent, chunks } = await send(
      secondStep({
        model: ANTHROPIC_BETWEEN_TOOLS_MODEL_ID,
        thinking: { type: 'disabled' },
        tools: [{ ...TOOL, name: 'calendar_search' }],
      }),
      [refusal(BOUND_TO_ANOTHER_CONVERSATION), okResponse],
    );

    expect(sent).toHaveLength(2);
    expect(sent[0]!.body['thinking']).toEqual({ type: 'between_tools' });
    expect(blockTypes(sent[1]!.body).slice(1)).toEqual([['tool_use'], ['tool_result']]);
    expect(chunks.some((chunk) => chunk.type === 'error')).toBe(false);
  });

  it('removes a reply that held nothing but thinking, so no empty message is sent', async () => {
    const messages: ProviderMessage[] = [
      { role: 'user', content: 'first' },
      {
        role: 'assistant',
        content: [{ type: 'thinking', thinking: 'only a thought', signature: 'sig-only' }],
      },
      { role: 'user', content: 'second' },
    ];
    const { sent } = await send(
      secondStep({ messages }),
      [refusal(BOUND_TO_ANOTHER_CONVERSATION), okResponse],
      'https://gateway.example/anthropic',
    );

    expect((sent[1]!.body['messages'] as Array<{ role: string }>).map((m) => m.role)).toEqual([
      'user',
      'user',
    ]);
  });

  it('reports the refusal when there is no thinking block left to remove', async () => {
    const { sent, chunks } = await send(
      secondStep(),
      [refusal(BOUND_TO_ANOTHER_CONVERSATION), refusal(BOUND_TO_ANOTHER_CONVERSATION), okResponse],
      'https://gateway.example/anthropic',
    );

    expect(sent).toHaveLength(2);
    expect(chunks.some((chunk) => chunk.type === 'error')).toBe(true);
  });

  it('sends the step again without the control when the API does not accept it', async () => {
    const { sent, chunks } = await send(secondStep(), [
      refusal('thinking.block_binding: Extra inputs are not permitted'),
      okResponse,
    ]);

    expect(sent).toHaveLength(2);
    expect(sent[1]!.body['thinking']).not.toHaveProperty('block_binding');
    expect(sent[1]!.betas).not.toContain(ANTHROPIC_THINKING_BINDING_BETA);
    expect(chunks.some((chunk) => chunk.type === 'error')).toBe(false);
  });

  it('does not retry a refusal that is about something else', async () => {
    const { sent, chunks } = await send(secondStep(), [
      refusal('messages: roles must alternate'),
      okResponse,
    ]);

    expect(sent).toHaveLength(1);
    expect(chunks.some((chunk) => chunk.type === 'error')).toBe(true);
  });
});
