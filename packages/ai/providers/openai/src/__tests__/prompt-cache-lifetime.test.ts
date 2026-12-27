import { describe, expect, it, vi } from 'vitest';
import type { ChatRequest } from '@agiworkforce/types';

// The 12-hour write price lands with the catalog half of this change; until
// then one breakpoint model is given it here, at OpenAI's documented 2.5x.
const { MODEL } = await vi.hoisted(async () => {
  const types = await import('@agiworkforce/types');
  const model = types
    .getModelsForProvider('openai')
    .find((entry) => entry.cachePolicy?.explicitBreakpoints === true);
  if (!model)
    throw new Error('The catalog must describe an OpenAI model with explicit breakpoints');
  return { MODEL: model.id };
});

type TypesModule = typeof import('@agiworkforce/types');

vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<TypesModule>();
  return {
    ...actual,
    getModelMetadataById: (id: string) => {
      const metadata = actual.getModelMetadataById(id);
      if (!metadata || id !== MODEL || metadata.cached_write === undefined) return metadata;
      return { ...metadata, cached_write_12h: metadata.cached_write * 2 };
    },
  };
});

const { formatTurnContext } = await import('@agiworkforce/provider-protocol');
const { translateChatRequestToResponses } = await import('../translate-responses');

const compat = {
  supportsStore: true,
  supportsDeveloperRole: true,
  supportsReasoningEffort: true,
  supportsUsageInStreaming: true,
  maxTokensField: 'max_completion_tokens' as const,
  thinkingFormat: 'openai' as const,
  visibleReasoningDetailTypes: [],
  supportsStrictMode: true,
};

function openingBreakpoint(promptCache: ChatRequest['promptCache']): unknown {
  const params = translateChatRequestToResponses(
    {
      model: MODEL,
      system: 'Stable product instructions.',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'hi' },
            { type: 'text', text: formatTurnContext('Time 10:00'), turnContext: true },
          ],
        },
      ],
      promptCache,
    },
    { compat, promptCacheBreakpoints: true },
  );
  const opening = params.input[0] as { content: Array<{ prompt_cache_breakpoint?: unknown }> };
  return opening.content[0]?.prompt_cache_breakpoint;
}

describe('the 12-hour lifetime of the opening developer message', () => {
  it('is used for a user who came back three times in twelve hours', () => {
    expect(openingBreakpoint({ userId: 'u1', recentSessions: { personal: 3, shared: 1 } })).toEqual(
      { mode: 'explicit', ttl: '12h' },
    );
  });

  it('is not used below the break-even or without a reading', () => {
    expect(openingBreakpoint({ userId: 'u1', recentSessions: { personal: 2 } })).toEqual({
      mode: 'explicit',
    });
    expect(openingBreakpoint({ userId: 'u1' })).toEqual({ mode: 'explicit' });
  });

  it('is never used for a Temporary Chat', () => {
    expect(
      openingBreakpoint({
        userId: 'u1',
        privacyClass: 'temporary',
        recentSessions: { personal: 9, shared: 9 },
      }),
    ).toEqual({ mode: 'explicit' });
  });
});
