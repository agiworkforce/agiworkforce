import { describe, expect, it, vi } from 'vitest';
import type { ChatRequest, StreamChunk } from '@agiworkforce/types';

import { createAnthropicAdapter } from '../index';
import { translateChatRequest } from '../translate';
import {
  ANTHROPIC_DEFAULT_MODEL_ID,
  ANTHROPIC_ZERO_RETENTION_CACHEABLE_MODEL_ID,
  ANTHROPIC_ZERO_RETENTION_UNCACHEABLE_MODEL_ID,
} from './model-fixtures';

const TOOL = { name: 'web_search', description: 'search', inputSchema: { type: 'object' } };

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
      model: ANTHROPIC_DEFAULT_MODEL_ID,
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

function okResponse(): Response {
  return new Response(OK_STREAM, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

async function collect(stream: AsyncIterable<StreamChunk>): Promise<StreamChunk[]> {
  const out: StreamChunk[] = [];
  for await (const chunk of stream) out.push(chunk);
  return out;
}

function conversation(overrides: Partial<ChatRequest> = {}): ChatRequest {
  return {
    model: ANTHROPIC_DEFAULT_MODEL_ID,
    messages: [
      { role: 'system', content: 'You are AGI Workforce.' },
      { role: 'user', content: 'first question' },
      { role: 'assistant', content: 'first answer' },
      { role: 'user', content: 'second question' },
    ],
    tools: [TOOL],
    ...overrides,
  };
}

function cacheControls(body: Record<string, unknown>): unknown[] {
  const found: unknown[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    if (record['cache_control'] !== undefined) found.push(record['cache_control']);
    Object.values(record).forEach(visit);
  };
  visit(body['tools']);
  visit(body['system']);
  visit(body['messages']);
  return found;
}

async function sentBodies(
  req: ChatRequest,
  responses: Array<() => Response>,
): Promise<{ bodies: Array<Record<string, unknown>>; chunks: StreamChunk[] }> {
  const queue = [...responses];
  const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
    const next = queue.shift();
    if (!next) throw new Error('unexpected request');
    return next();
  });
  const adapter = createAnthropicAdapter({
    apiKey: 'test-key',
    fetch: fetch as unknown as typeof globalThis.fetch,
    enableCacheControl: true,
    cacheRetention: 'long',
  });
  const chunks = await collect(adapter.stream(req, new AbortController().signal));
  return {
    bodies: fetch.mock.calls.map(
      ([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>,
    ),
    chunks,
  };
}

describe('Anthropic cache breakpoints on the finished wire payload', () => {
  it('sends tools and system for an hour, then the previous person turn and the conversation for five minutes', async () => {
    const { bodies } = await sentBodies(conversation(), [okResponse]);

    expect(cacheControls(bodies[0]!)).toEqual([
      { type: 'ephemeral', ttl: '1h' },
      { type: 'ephemeral', ttl: '1h' },
      { type: 'ephemeral' },
      { type: 'ephemeral' },
    ]);
  });

  it('sends no marker at all on a zero-retention turn, the payload policy included', async () => {
    const { bodies } = await sentBodies(
      conversation({
        model: ANTHROPIC_ZERO_RETENTION_UNCACHEABLE_MODEL_ID,
        zeroDataRetentionOnly: true,
      }),
      [okResponse],
    );

    expect(cacheControls(bodies[0]!)).toEqual([]);
  });

  it('still caches a zero-retention turn on a model the catalog flags as eligible', async () => {
    const { bodies } = await sentBodies(
      conversation({
        model: ANTHROPIC_ZERO_RETENTION_CACHEABLE_MODEL_ID,
        zeroDataRetentionOnly: true,
      }),
      [okResponse],
    );

    expect(cacheControls(bodies[0]!).length).toBeGreaterThan(0);
  });

  it('sends no marker for a request nothing will repeat', async () => {
    const { bodies } = await sentBodies(conversation({ promptCache: { reuse: 'single_use' } }), [
      okResponse,
    ]);

    expect(cacheControls(bodies[0]!)).toEqual([]);
  });

  it('turns an hour-long marker after a five-minute one into five minutes', async () => {
    const { bodies } = await sentBodies(
      conversation({
        system: [
          { type: 'text', text: 'policy', cacheControl: { type: 'ephemeral' } },
          { type: 'text', text: 'persona', cacheControl: { type: 'ephemeral', ttl: '1h' } },
        ],
        messages: [{ role: 'user', content: 'hello' }],
      }),
      [okResponse],
    );

    const ttls = cacheControls(bodies[0]!).map(
      (control) => (control as { ttl?: string }).ttl ?? '5m',
    );
    expect(ttls.indexOf('5m')).toBeGreaterThanOrEqual(0);
    expect(ttls.slice(ttls.indexOf('5m'))).not.toContain('1h');
  });

  it('sends the request again without markers when the provider refuses them', async () => {
    const refusal = () =>
      new Response(
        JSON.stringify({
          type: 'error',
          error: {
            type: 'invalid_request_error',
            message: 'cache_control: a ttl of 1h must not follow a ttl of 5m',
          },
        }),
        { status: 400, headers: { 'content-type': 'application/json' } },
      );
    const { bodies, chunks } = await sentBodies(conversation(), [refusal, okResponse]);

    expect(bodies).toHaveLength(2);
    expect(cacheControls(bodies[0]!).length).toBeGreaterThan(0);
    expect(cacheControls(bodies[1]!)).toEqual([]);
    expect(chunks.some((chunk) => chunk.type === 'error')).toBe(false);
    expect(chunks.at(-1)).toMatchObject({ type: 'stop', reason: 'end_turn' });
  });

  it('does not retry a 400 that has nothing to do with caching', async () => {
    const refusal = () =>
      new Response(
        JSON.stringify({
          type: 'error',
          error: { type: 'invalid_request_error', message: 'messages: roles must alternate' },
        }),
        { status: 400, headers: { 'content-type': 'application/json' } },
      );
    const { bodies, chunks } = await sentBodies(conversation(), [refusal, okResponse]);

    expect(bodies).toHaveLength(1);
    expect(chunks.some((chunk) => chunk.type === 'error')).toBe(true);
  });
});

describe('cache lifetimes chosen from recent sessions', () => {
  const ttls = (body: Record<string, unknown>) =>
    cacheControls(body).map((control) => (control as { ttl?: string }).ttl ?? '5m');

  it('writes everything for five minutes when nobody came back', async () => {
    const { bodies } = await sentBodies(
      conversation({
        promptCache: { userId: 'u1', recentSessions: { personal: 1, shared: 1 } },
      }),
      [okResponse],
    );
    expect(ttls(bodies[0]!)).toEqual(['5m', '5m', '5m', '5m']);
  });

  it("holds a returning user's prefix for an hour, the shared prefix with it", async () => {
    const { bodies } = await sentBodies(
      conversation({
        promptCache: { userId: 'u1', recentSessions: { personal: 3, shared: 1 } },
      }),
      [okResponse],
    );
    expect(ttls(bodies[0]!)).toEqual(['1h', '1h', '5m', '5m']);
  });

  it('never holds a Temporary Chat for an hour', async () => {
    const { bodies } = await sentBodies(
      conversation({
        promptCache: {
          userId: 'u1',
          privacyClass: 'temporary',
          recentSessions: { personal: 9, shared: 9 },
        },
      }),
      [okResponse],
    );
    expect(ttls(bodies[0]!)).not.toContain('1h');
  });
});

describe('tool call replay', () => {
  it('serializes a replayed tool input the same way whatever order its keys arrived in', () => {
    const turn = (input: Record<string, unknown>): ChatRequest => ({
      model: ANTHROPIC_DEFAULT_MODEL_ID,
      messages: [
        { role: 'user', content: 'look it up' },
        {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 'toolu_1', name: 'web_search', input }],
        },
        {
          role: 'user',
          content: [{ type: 'tool_result', toolUseId: 'toolu_1', content: 'found' }],
        },
      ],
    });

    const streamed = translateChatRequest(
      turn({ query: 'weather', options: { region: 'us', limit: 3 } }),
    );
    const reloaded = translateChatRequest(
      turn({ options: { limit: 3, region: 'us' }, query: 'weather' }),
    );

    expect(JSON.stringify(streamed.messages)).toBe(JSON.stringify(reloaded.messages));
  });
});
