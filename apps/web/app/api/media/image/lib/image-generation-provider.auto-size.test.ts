import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listCanonicalModels, type ExecutableImageModel } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));
vi.mock('@shared/utils/env', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireEnv: () => 'test-key',
}));

import { generateImages, resolveProviderImageAspectRatio } from './image-generation-provider';

const [openAiImageModel] = listCanonicalModels().filter(
  (model) => model.provider === 'openai' && model.modelType === 'image' && model.imageGeneration,
) as ExecutableImageModel[];
const googleImageModel = listCanonicalModels().find(
  (model) => model.provider === 'google' && model.modelType === 'image' && model.imageApi,
) as ExecutableImageModel;

function withSizes(model: ExecutableImageModel, sizes: readonly string[]): ExecutableImageModel {
  const copy = structuredClone(model);
  (copy.imageGeneration!.agiOffers as { sizes: readonly string[] }).sizes = sizes;
  return copy;
}

const offersAuto = withSizes(openAiImageModel!, [
  ...openAiImageModel!.imageGeneration!.agiOffers.sizes.filter((size) => size !== 'auto'),
  'auto',
]);
const offersNoAuto = withSizes(
  openAiImageModel!,
  openAiImageModel!.imageGeneration!.agiOffers.sizes.filter((size) => size !== 'auto'),
);

describe('the automatic image size', () => {
  it('lets a model that offers it choose the shape when the request names none', () => {
    expect(resolveProviderImageAspectRatio(offersAuto, undefined, '1024x1024', false)).toBe('auto');
  });

  it('keeps an explicit ratio, and a size the caller sent, as they are', () => {
    expect(resolveProviderImageAspectRatio(offersAuto, '3:2', '1024x1024', false)).toBe('3:2');
    expect(resolveProviderImageAspectRatio(offersAuto, undefined, '1536x1024', true)).toBe('3:2');
  });

  it('does not invent an automatic size for a model whose catalog does not offer it', () => {
    expect(resolveProviderImageAspectRatio(offersNoAuto, undefined, '1024x1024', false)).toBe(
      '1:1',
    );
    expect(resolveProviderImageAspectRatio(googleImageModel, undefined, '1024x1024', false)).toBe(
      '1:1',
    );
  });
});

describe('the automatic size reaching the provider', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock
      .mockReset()
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ data: [{ b64_json: 'aW1hZ2U=' }] }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks the OpenAI image API for its own auto size, on a generation and on an edit', async () => {
    await generateImages({
      provider: 'openai',
      prompt: 'a tall poster of a lighthouse',
      aspectRatio: 'auto',
      quality: 'standard',
      n: 1,
      catalogModel: openAiImageModel!,
    });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toMatchObject({ size: 'auto' });

    await generateImages({
      provider: 'openai',
      prompt: 'make the sky red',
      aspectRatio: 'auto',
      quality: 'standard',
      n: 1,
      catalogModel: openAiImageModel!,
      edit: {
        operation: 'edit',
        sourceBytes: Uint8Array.from([1]),
        transparentBackground: false,
      },
    });
    const form = fetchMock.mock.calls[1]![1].body as FormData;
    expect(form.get('size')).toBe('auto');
  });

  it('refuses an automatic size for a provider that has none instead of drawing a square', async () => {
    await expect(
      generateImages({
        provider: 'google',
        prompt: 'a tall poster',
        aspectRatio: 'auto',
        quality: 'standard',
        n: 1,
        catalogModel: googleImageModel,
      }),
    ).rejects.toThrow(/no automatic size/u);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
