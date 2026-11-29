import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listCanonicalModels, type ExecutableImageModel } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));
vi.mock('@shared/utils/env', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireEnv: () => 'test-key',
}));

import {
  estimateImageCostMicrousd,
  generateImages,
  imageProviderCostMicrousd,
  resolveImageCatalogModel,
} from './image-generation-provider';

const imageModels = listCanonicalModels().filter(
  (model) => model.provider === 'openai' && model.modelType === 'image' && model.imageGeneration,
) as ExecutableImageModel[];

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock
    .mockReset()
    .mockResolvedValue(
      new Response(JSON.stringify({ data: [{ b64_json: 'aW1hZ2U=' }] }), { status: 200 }),
    );
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('the OpenAI image request, per model and per path', () => {
  it.each(imageModels.map((model) => [model.name, model] as const))(
    '%s: a generation posts the offered fields to the generations endpoint',
    async (_name, model) => {
      await generateImages({
        provider: 'openai',
        prompt: 'a lighthouse',
        aspectRatio: '3:2',
        quality: 'hd',
        n: 9,
        catalogModel: model,
        transparentBackground: true,
      });
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(String(url)).toMatch(/images\/generations$/u);
      expect(JSON.parse(init.body as string)).toEqual({
        model: model.apiModelId,
        prompt: 'a lighthouse',
        size: '1536x1024',
        quality: 'high',
        n: 4,
        background: 'transparent',
        output_format: 'png',
      });
    },
  );

  it.each(imageModels.map((model) => [model.name, model] as const))(
    '%s: an edit posts form fields to the edits endpoint and sends a mask as a file',
    async (_name, model) => {
      await generateImages({
        provider: 'openai',
        prompt: 'make the sky red',
        aspectRatio: '1:1',
        quality: 'standard',
        n: 1,
        catalogModel: model,
        edit: {
          operation: 'edit',
          sourceBytes: Uint8Array.from([1]),
          maskBytes: Uint8Array.from([2]),
          transparentBackground: false,
        },
      });
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(String(url)).toMatch(/images\/edits$/u);
      const form = init.body as FormData;
      expect(
        Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string')),
      ).toEqual({
        model: model.apiModelId,
        prompt: 'make the sky red',
        size: '1024x1024',
        quality: 'medium',
        n: '1',
      });
      expect(form.get('image')).toBeInstanceOf(Blob);
      expect(form.get('mask')).toBeInstanceOf(Blob);
      expect(form.has('markup')).toBe(false);
    },
  );

  it.each(imageModels.map((model) => [model.name, model] as const))(
    '%s: xhigh quality and complexity reach the Image API on both paths',
    async (_name, model) => {
      await generateImages({
        provider: 'openai',
        prompt: 'a lighthouse',
        aspectRatio: '1:1',
        quality: 'xhigh',
        complexity: 'low',
        n: 1,
        catalogModel: model,
      });
      expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toMatchObject({
        quality: 'xhigh',
        complexity: 'low',
      });
      fetchMock
        .mockClear()
        .mockResolvedValue(
          new Response(JSON.stringify({ data: [{ b64_json: 'aW1hZ2U=' }] }), { status: 200 }),
        );
      await generateImages({
        provider: 'openai',
        prompt: 'edit it',
        aspectRatio: '1:1',
        quality: 'max',
        complexity: 'medium',
        n: 1,
        catalogModel: model,
        edit: {
          operation: 'edit',
          sourceBytes: Uint8Array.from([1]),
          transparentBackground: false,
        },
      });
      const form = fetchMock.mock.calls[0]![1].body as FormData;
      expect(form.get('quality')).toBe('max');
      expect(form.get('complexity')).toBe('medium');
    },
  );

  it('prices xhigh and max above high', () => {
    const id = imageModels[0]!.id;
    const cost = (quality: string) => imageProviderCostMicrousd('openai', 1, quality, id, 0);
    expect(cost('xhigh')).toBeGreaterThan(cost('hd'));
    expect(cost('max')).toBeGreaterThan(cost('xhigh'));
  });

  it('respects an explicit image model pick and uses its own id and declaration', () => {
    for (const model of imageModels) {
      expect(resolveImageCatalogModel('openai', model.id)?.id).toBe(model.id);
    }
  });

  it('does not send a request the model has no published cost for', async () => {
    expect(() => imageProviderCostMicrousd('openai', 1, 'hd', imageModels[0]!.id, 4)).not.toThrow();
    expect(estimateImageCostMicrousd('openai', 1, 'hd', imageModels[0]!.id, 4)).toBeGreaterThan(
      imageProviderCostMicrousd('openai', 1, 'hd', imageModels[0]!.id, 4),
    );
  });

  it('prices an edit above a generation by the input images it can carry', () => {
    const id = imageModels[0]!.id;
    expect(imageProviderCostMicrousd('openai', 1, 'standard', id, 2)).toBeGreaterThan(
      imageProviderCostMicrousd('openai', 1, 'standard', id, 0),
    );
  });
});
