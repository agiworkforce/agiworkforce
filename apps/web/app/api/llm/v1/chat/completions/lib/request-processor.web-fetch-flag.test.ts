import { describe, expect, it, vi } from 'vitest';

type TypesModule = typeof import('@agiworkforce/types');

const FLAGGED_MODEL = 'fixture-anthropic-without-native-fetch';

vi.mock('server-only', () => ({}));
vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<TypesModule>();
  const anthropic = actual
    .listCanonicalModels()
    .find((model) => model.provider === 'anthropic' && model.capabilities.tools !== false);
  return {
    ...actual,
    getModelMetadataById: (modelId: string | null | undefined) =>
      modelId === FLAGGED_MODEL && anthropic
        ? {
            ...anthropic,
            id: FLAGGED_MODEL,
            providerCompatibility: { ...anthropic.providerCompatibility, nativeWebFetch: false },
          }
        : actual.getModelMetadataById(modelId),
  };
});

const { resolveWebFetchTools } = await import('./request-processor');

describe('resolveWebFetchTools for an Anthropic model whose catalog row turns native fetch off', () => {
  it('falls back to the function url_fetch tool', () => {
    const tools = resolveWebFetchTools({
      providerLower: 'anthropic',
      model: FLAGGED_MODEL,
      tools: undefined,
      toolsCapable: true,
      stream: true,
      pageFetches: 12,
    });

    expect(tools).toContainEqual(
      expect.objectContaining({
        type: 'function',
        function: expect.objectContaining({ name: 'url_fetch' }),
      }),
    );
    expect(tools).not.toContainEqual(expect.objectContaining({ name: 'web_fetch' }));
  });
});
