import { describe, expect, it, vi } from 'vitest';

// The catalog half (effortUpdates on the Claude rows) ships with this change;
// until it lands, one row is given the flag here so both halves meet.
const { EFFORT_BY_MESSAGE_MODEL } = await vi.hoisted(async () => {
  const types = await import('@agiworkforce/types');
  const chosen = types
    .getModelsForProvider('anthropic')
    .find(
      (model) =>
        model.reasoning?.thinkingDefault === 'adaptive' &&
        model.reasoning.canDisableThinking === false &&
        model.reasoning.defaultEffort === 'medium',
    );
  if (!chosen) throw new Error('The catalog must hold an always-thinking Anthropic model');
  return { EFFORT_BY_MESSAGE_MODEL: chosen.id };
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

const { translateChatRequest } = await import('@agiworkforce/providers-anthropic');
const { applyAnthropicPayloadPolicyToParams, resolveAnthropicPayloadPolicy } =
  await import('@agiworkforce/provider-protocol');
const { buildAnthropicChatRequest } = await import('./canonical-request');
const { ChatCompletionRequestSchema } = await import('./request-processor');
type Processed = import('./request-processor').ProcessedRequest;

const TOOLS = [
  {
    type: 'function',
    function: { name: 'lookup', description: 'look up', parameters: { type: 'object' } },
  },
];

function wire(messages: Processed['llmRequest']['messages'], effort: string) {
  const processed = {
    provider: 'anthropic',
    llmRequest: {
      model: EFFORT_BY_MESSAGE_MODEL,
      messages,
      max_tokens: 1024,
      effort,
      tools: TOOLS,
      promptCacheScope: { userId: 'u1', repliesRecordEffort: true },
    },
  } as Processed;
  const body = translateChatRequest(buildAnthropicChatRequest(processed), {
    firstPartyHost: true,
  }) as unknown as Record<string, unknown>;
  applyAnthropicPayloadPolicyToParams(
    body,
    resolveAnthropicPayloadPolicy({
      api: 'anthropic-messages',
      provider: 'anthropic',
      enableCacheControl: true,
      cacheRetention: 'long',
    }),
  );
  return body as { messages: unknown[]; output_config?: { effort?: string } };
}

function withoutMarkers(value: unknown): string {
  return JSON.stringify(value, (key, inner: unknown) =>
    key === 'cache_control' ? undefined : inner,
  );
}

describe('a reply carries its effort back, so a change of effort keeps the cached history', () => {
  it('accepts the effort a client sends on a replayed reply', () => {
    const parsed = ChatCompletionRequestSchema.parse({
      model: EFFORT_BY_MESSAGE_MODEL,
      messages: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'hello', effort: 'low' },
        { role: 'user', content: 'again' },
      ],
    });
    expect(parsed.messages[1]).toMatchObject({ effort: 'low' });
    expect(
      ChatCompletionRequestSchema.parse({
        model: EFFORT_BY_MESSAGE_MODEL,
        messages: [{ role: 'user', content: 'hi' }],
        replays_reply_effort: true,
      }).replays_reply_effort,
    ).toBe(true);
    expect(() =>
      ChatCompletionRequestSchema.parse({
        model: EFFORT_BY_MESSAGE_MODEL,
        messages: [{ role: 'assistant', content: 'x', effort: 'turbo' }],
      }),
    ).toThrow();
  });

  it('sends turn 2 at a new effort as turn 1 plus its reply, never a rewrite', () => {
    const first = wire([{ role: 'user', content: 'quick question' }], 'low');
    const second = wire(
      [
        { role: 'user', content: 'quick question' },
        { role: 'assistant', content: 'quick answer', effort: 'low' },
        { role: 'user', content: 'now think hard' },
      ],
      'high',
    );

    expect(first.output_config?.effort).toBeUndefined();
    expect(second.output_config?.effort).toBeUndefined();
    const prefix = withoutMarkers(first.messages).slice(0, -1);
    expect(withoutMarkers(second.messages).startsWith(prefix)).toBe(true);
    expect(second.messages.at(-1)).toEqual({
      role: 'system',
      content: [],
      output_config: { effort: 'high' },
    });
  });
});
