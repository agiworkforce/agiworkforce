import { describe, expect, it, vi } from 'vitest';
import type { ChatRequest, ProviderMessage, StreamChunk } from '@agiworkforce/types';

const { EFFORT_BY_MESSAGE_MODEL, OTHER_MODEL } = await vi.hoisted(async () => {
  const types = await import('@agiworkforce/types');
  const anthropic = types.getModelsForProvider('anthropic');
  const chosen = anthropic.find(
    (model) =>
      model.reasoning?.thinkingDefault === 'adaptive' &&
      model.reasoning.canDisableThinking === false &&
      model.reasoning.defaultEffort === 'medium',
  );
  const other = anthropic.find((model) => model.id !== chosen?.id);
  if (!chosen || !other) throw new Error('The catalog must hold two Anthropic models');
  return { EFFORT_BY_MESSAGE_MODEL: chosen.id, OTHER_MODEL: other.id };
});

type TypesModule = typeof import('@agiworkforce/types');

vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<TypesModule>();
  return {
    ...actual,
    getModelMetadataById: (id: string) => {
      const metadata = actual.getModelMetadataById(id);
      if (!metadata || id !== EFFORT_BY_MESSAGE_MODEL) return metadata;
      return {
        ...metadata,
        cachePolicy: {
          writeMultiplier: 1.25,
          readDiscount: 0.05,
          minCacheLifeMin: 5,
          explicitBreakpoints: true,
          effortUpdates: true,
        },
      };
    },
  };
});

const {
  ANTHROPIC_PER_MESSAGE_EFFORT_BETA,
  ANTHROPIC_THINKING_BINDING_BETA,
  createAnthropicAdapter,
} = await import('../index');
const { translateChatRequest: translate } = await import('../translate');

const TOOL = { name: 'web_search', description: 'search', inputSchema: { type: 'object' } };
const EFFORT_LOW = { role: 'system', content: [], output_config: { effort: 'low' } };
const EFFORT_HIGH = { role: 'system', content: [], output_config: { effort: 'high' } };

const translateChatRequest = (req: ChatRequest) => translate(req, { firstPartyHost: true });

function turn(messages: ProviderMessage[], overrides: Partial<ChatRequest> = {}): ChatRequest {
  return {
    model: EFFORT_BY_MESSAGE_MODEL,
    messages,
    tools: [TOOL],
    promptCache: { repliesRecordEffort: true },
    ...overrides,
  };
}

function withoutMarkers(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value), (key, inner: unknown) =>
    key === 'cache_control' ? undefined : inner,
  );
}

describe('effort sent by message on a model whose registry row allows it', () => {
  it('keeps the top-level effort at the default and puts the turn effort after the question', () => {
    const translated = translateChatRequest(
      turn([{ role: 'user', content: 'quick question' }], { effort: 'low' }),
    );

    expect(translated.output_config?.effort).toBeUndefined();
    expect(withoutMarkers(translated.messages)).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'quick question' }] },
      EFFORT_LOW,
    ]);
  });

  it('rebuilds earlier effort messages in place, so the next turn only appends', () => {
    const first = translateChatRequest(
      turn([{ role: 'user', content: 'quick question' }], { effort: 'low' }),
    );
    const second = translateChatRequest(
      turn(
        [
          { role: 'user', content: 'quick question' },
          { role: 'assistant', content: 'quick answer', effort: 'low' },
          { role: 'user', content: [{ type: 'text', text: 'now think hard' }] },
        ],
        { effort: 'high' },
      ),
    );

    expect(withoutMarkers(second.messages)).toEqual([
      ...(withoutMarkers(first.messages) as unknown[]),
      { role: 'assistant', content: 'quick answer' },
      { role: 'user', content: [{ type: 'text', text: 'now think hard' }] },
      EFFORT_HIGH,
    ]);
    expect(second.output_config?.effort).toBeUndefined();
  });

  it("keeps a tool loop's effort message after the person's question on every step", () => {
    const translated = translateChatRequest(
      turn(
        [
          { role: 'user', content: 'look it up' },
          {
            role: 'assistant',
            content: [{ type: 'tool_use', id: 't1', name: 'web_search', input: {} }],
          },
          { role: 'user', content: [{ type: 'tool_result', toolUseId: 't1', content: 'found' }] },
        ],
        { effort: 'low' },
      ),
    );

    expect(translated.messages.map((message) => message.role)).toEqual([
      'user',
      'system',
      'assistant',
      'user',
    ]);
  });

  it('sends no effort message where the turn effort is the model default', () => {
    const translated = translateChatRequest(
      turn([{ role: 'user', content: 'hi' }], { effort: 'medium' }),
    );

    expect(translated.messages.map((message) => message.role)).toEqual(['user']);
    expect(translated.output_config?.effort).toBeUndefined();
  });

  it('keeps the top-level effort when an earlier reply does not record its effort', () => {
    const translated = translateChatRequest(
      turn(
        [
          { role: 'user', content: 'first' },
          { role: 'assistant', content: 'reply' },
          { role: 'user', content: 'second' },
        ],
        { effort: 'high' },
      ),
    );

    expect(translated.messages.map((message) => message.role)).toEqual([
      'user',
      'assistant',
      'user',
    ]);
    expect(translated.output_config?.effort).toBe('high');
  });

  it('keeps the top-level effort on a request nothing will repeat', () => {
    const translated = translateChatRequest(
      turn([{ role: 'user', content: 'title this' }], {
        effort: 'low',
        promptCache: { reuse: 'single_use' },
      }),
    );

    expect(translated.output_config?.effort).toBe('low');
    expect(translated.messages.map((message) => message.role)).toEqual(['user']);
  });

  it('keeps the top-level effort on a model whose row does not allow it', () => {
    const translated = translateChatRequest({
      model: OTHER_MODEL,
      messages: [{ role: 'user', content: 'hi' }],
      effort: 'low',
    });

    expect(translated.output_config?.effort).toBe('low');
    expect(translated.messages.map((message) => message.role)).toEqual(['user']);
  });

  it('sends the per-message effort beta and keeps the conversation breakpoint on the question', async () => {
    const fetch = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        new Response(
          [
            {
              type: 'message_start',
              message: {
                id: 'msg',
                type: 'message',
                role: 'assistant',
                content: [],
                model: EFFORT_BY_MESSAGE_MODEL,
                stop_reason: null,
                stop_sequence: null,
                usage: { input_tokens: 1, output_tokens: 0 },
              },
            },
            {
              type: 'message_delta',
              delta: { stop_reason: 'end_turn', stop_sequence: null },
              usage: { output_tokens: 1 },
            },
            { type: 'message_stop' },
          ]
            .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
            .join(''),
          { status: 200, headers: { 'content-type': 'text/event-stream' } },
        ),
    );
    const adapter = createAnthropicAdapter({
      apiKey: 'test-key',
      fetch: fetch as unknown as typeof globalThis.fetch,
      enableCacheControl: true,
      cacheRetention: 'long',
    });
    const chunks: StreamChunk[] = [];
    for await (const chunk of adapter.stream(
      turn([{ role: 'user', content: 'quick question' }], { effort: 'low' }),
      new AbortController().signal,
    )) {
      chunks.push(chunk);
    }

    const init = fetch.mock.calls[0]![1]!;
    expect(new Headers(init.headers).get('anthropic-beta')).toBe(
      [ANTHROPIC_PER_MESSAGE_EFFORT_BETA, ANTHROPIC_THINKING_BINDING_BETA].join(','),
    );
    const body = JSON.parse(String(init.body)) as { messages: Array<Record<string, unknown>> };
    expect(body.messages[0]).toEqual({
      role: 'user',
      content: [{ type: 'text', text: 'quick question', cache_control: { type: 'ephemeral' } }],
    });
    expect(body.messages[1]).toEqual(EFFORT_LOW);
  });

  it('keeps the top-level effort on a host that speaks the Messages dialect', () => {
    const translated = translate(
      turn([{ role: 'user', content: 'quick question' }], { effort: 'low' }),
    );

    expect(translated.output_config?.effort).toBe('low');
    expect(translated.messages.map((message) => message.role)).toEqual(['user']);
  });

  it('keeps the top-level effort for a client that does not resend reply effort', () => {
    const translated = translateChatRequest(
      turn([{ role: 'user', content: 'quick question' }], { effort: 'low', promptCache: {} }),
    );

    expect(translated.output_config?.effort).toBe('low');
    expect(translated.messages.map((message) => message.role)).toEqual(['user']);
  });
});
