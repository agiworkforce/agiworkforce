import { describe, expect, it } from 'vitest';
import { listRetiredModels } from '@agiworkforce/model-registry';
import {
  ImageRequestRefusal,
  buildOpenAIImageRequestFields,
  chargeMicrousdForProviderCost,
  getModelMetadataById,
  getRetiredModelMetadataById,
  getProviderDefaultModelId,
  imageQualityForRequest,
  isImageRequestOffered,
  listCanonicalModels,
  modelDisplayNameById,
  openAIImageProviderCostMicrousd,
  type ModelMetadata,
} from '../index';

const imageModels = listCanonicalModels().filter(
  (model) => model.provider === 'openai' && model.modelType === 'image' && model.imageGeneration,
) as Array<ModelMetadata & { imageGeneration: NonNullable<ModelMetadata['imageGeneration']> }>;

describe('the OpenAI image models in the catalog', () => {
  it('are the two current generation rows, each with its own declaration', () => {
    expect(imageModels).toHaveLength(2);
    expect(
      new Set(imageModels.map((model) => model.name.split(' ').slice(0, 3).join(' '))).size,
    ).toBe(1);
    for (const model of imageModels) {
      expect(model.imageApi).toBe('openai');
      expect(model.deprecated).not.toBe(true);
      expect(model.imageGeneration.retrievedOn).toBe('2026-11-28');
      expect(model.imageGeneration.sources.every((url) => url.startsWith('https://'))).toBe(true);
    }
  });

  it('are priced as published: $5 and $8 in, $30 out per million tokens, cached $1.25 and $2', () => {
    for (const model of imageModels) {
      const { pricing } = model.imageGeneration;
      expect(pricing).toMatchObject({
        textInputPerMillion: 5,
        textCachedInputPerMillion: 1.25,
        imageInputPerMillion: 8,
        imageCachedInputPerMillion: 2,
        imageOutputPerMillion: 30,
      });
      expect([model.inputCost, model.outputCost, model.cached_input]).toEqual([8, 30, 2]);
    }
  });

  it('declare each execution path on its own and leave the Responses tool undeclared', () => {
    for (const model of imageModels) {
      const { paths } = model.imageGeneration;
      expect(paths.imageApiGenerations.supported).toBe(true);
      expect(paths.imageApiEdits.supported).toBe(true);
      expect(paths.responsesImageGenerationTool.supported).toBeNull();
      // SVG is a generations-only format, markup and masks are edits-only, GIF is on both.
      expect(paths.imageApiGenerations.outputFormats).toContain('svg');
      expect(paths.imageApiEdits.outputFormats).not.toContain('svg');
      expect(paths.imageApiGenerations.markup).toBe(false);
      expect(paths.imageApiEdits.markup).toMatchObject({ notWithMask: true });
      expect(paths.imageApiGenerations.mask).toBe(false);
      expect(paths.imageApiEdits.mask).toBeTruthy();
      expect(paths.imageApiGenerations.outputFormats).toContain('gif');
      expect(paths.imageApiEdits.outputFormats).toContain('gif');
      expect(paths.imageApiGenerations.complexity?.default).toBe('high');
    }
  });
});

describe('the Image API request for each path', () => {
  const model = imageModels[0]!;
  const base = { prompt: 'a lighthouse' };

  it('sends the offered generation fields under the catalog model id', () => {
    expect(
      buildOpenAIImageRequestFields(model, 'imageApiGenerations', {
        ...base,
        size: '1536x1024',
        quality: 'high',
        n: 2,
        background: 'transparent',
        outputFormat: 'png',
      }),
    ).toEqual({
      model: model.apiModelId,
      prompt: 'a lighthouse',
      size: '1536x1024',
      quality: 'high',
      n: 2,
      background: 'transparent',
      output_format: 'png',
    });
  });

  it('sends the same offered fields on the edits path, with a mask allowed', () => {
    expect(
      buildOpenAIImageRequestFields(model, 'imageApiEdits', {
        ...base,
        size: '1024x1024',
        quality: 'medium',
        mask: true,
      }),
    ).toEqual({
      model: model.apiModelId,
      prompt: 'a lighthouse',
      size: '1024x1024',
      quality: 'medium',
    });
  });

  it('accepts xhigh, max, custom sizes and complexity where documented, and refuses bad ones', () => {
    expect(
      buildOpenAIImageRequestFields(model, 'imageApiGenerations', {
        ...base,
        size: '1536x864',
        quality: 'xhigh',
        complexity: 'low',
      }),
    ).toMatchObject({ size: '1536x864', quality: 'xhigh', complexity: 'low' });
    for (const size of ['1000x1000', '4096x1024', '3840x3840', '256x256', '2560x640']) {
      expect(() =>
        buildOpenAIImageRequestFields(model, 'imageApiGenerations', { ...base, size }),
      ).toThrow(ImageRequestRefusal);
    }
    expect(() =>
      buildOpenAIImageRequestFields(model, 'imageApiGenerations', { ...base, complexity: 'max' }),
    ).toThrow(ImageRequestRefusal);
  });

  it('allows SVG on generations with n 1 only, and never on edits', () => {
    expect(
      buildOpenAIImageRequestFields(model, 'imageApiGenerations', {
        ...base,
        outputFormat: 'svg',
        n: 1,
      }),
    ).toMatchObject({ output_format: 'svg', n: 1 });
    for (const bad of [
      { outputFormat: 'svg', n: 2 },
      { outputFormat: 'svg', n: 1, partialImages: 1 },
      { outputFormat: 'svg', n: 1, outputCompression: 50 },
    ]) {
      expect(() =>
        buildOpenAIImageRequestFields(model, 'imageApiGenerations', { ...base, ...bad }),
      ).toThrow(ImageRequestRefusal);
    }
    expect(() =>
      buildOpenAIImageRequestFields(model, 'imageApiEdits', { ...base, outputFormat: 'svg' }),
    ).toThrow(ImageRequestRefusal);
  });

  it('checks the animated GIF fields on both paths and refuses them for any other format', () => {
    for (const path of ['imageApiGenerations', 'imageApiEdits'] as const) {
      expect(
        buildOpenAIImageRequestFields(model, path, {
          ...base,
          outputFormat: 'gif',
          frameCount: 9,
          frameDurationMs: 200,
        }),
      ).toMatchObject({ output_format: 'gif', frame_count: 9, frame_duration_ms: 200 });
      for (const bad of [
        { frameCount: 1 },
        { frameCount: 17 },
        { frameDurationMs: 15 },
        { frameDurationMs: 205 },
      ]) {
        expect(() =>
          buildOpenAIImageRequestFields(model, path, { ...base, outputFormat: 'gif', ...bad }),
        ).toThrow(ImageRequestRefusal);
      }
      expect(() =>
        buildOpenAIImageRequestFields(model, path, { ...base, outputFormat: 'png', frameCount: 9 }),
      ).toThrow(ImageRequestRefusal);
    }
  });

  it('allows markup on the edits path only and never with a mask', () => {
    expect(() =>
      buildOpenAIImageRequestFields(model, 'imageApiEdits', { ...base, markup: true }),
    ).not.toThrow();
    expect(() =>
      buildOpenAIImageRequestFields(model, 'imageApiEdits', { ...base, markup: true, mask: true }),
    ).toThrow(ImageRequestRefusal);
    expect(() =>
      buildOpenAIImageRequestFields(model, 'imageApiGenerations', { ...base, markup: true }),
    ).toThrow(ImageRequestRefusal);
    expect(() =>
      buildOpenAIImageRequestFields(model, 'imageApiGenerations', { ...base, mask: true }),
    ).toThrow(ImageRequestRefusal);
  });

  it('keeps transparency to png or webp, compression to jpeg or webp, and partial images to 0 to 3', () => {
    expect(() =>
      buildOpenAIImageRequestFields(model, 'imageApiGenerations', {
        ...base,
        background: 'transparent',
        outputFormat: 'jpeg',
      }),
    ).toThrow(ImageRequestRefusal);
    expect(() =>
      buildOpenAIImageRequestFields(model, 'imageApiGenerations', {
        ...base,
        outputFormat: 'png',
        outputCompression: 50,
      }),
    ).toThrow(ImageRequestRefusal);
    expect(
      buildOpenAIImageRequestFields(model, 'imageApiGenerations', {
        ...base,
        outputFormat: 'webp',
        outputCompression: 50,
        partialImages: 3,
      }),
    ).toMatchObject({ output_compression: 50, partial_images: 3 });
    expect(() =>
      buildOpenAIImageRequestFields(model, 'imageApiGenerations', { ...base, partialImages: 4 }),
    ).toThrow(ImageRequestRefusal);
  });

  it('offers the documented auto size on both models, which a request prices at the dearest size', () => {
    for (const row of imageModels) {
      expect(isImageRequestOffered(row, { size: 'auto' })).toBe(true);
      expect(
        openAIImageProviderCostMicrousd(row, { quality: 'medium', size: 'auto' }),
      ).not.toBeNull();
    }
  });

  it('offers only what its cost is bounded for, a subset of what the provider documents', () => {
    expect(isImageRequestOffered(model, { size: '1024x1024', quality: 'high', n: 4 })).toBe(true);
    for (const inside of [
      { quality: 'xhigh' },
      { quality: 'max', size: '1536x1024' },
      { complexity: 'low' },
      { complexity: 'high' },
    ]) {
      expect(isImageRequestOffered(model, inside)).toBe(true);
    }
    for (const outside of [
      { quality: 'auto' },
      { complexity: 'extreme' },
      { size: '1536x864' },
      { outputFormat: 'svg' },
      { outputFormat: 'gif' },
      { n: 5 },
    ]) {
      expect(isImageRequestOffered(model, outside)).toBe(false);
    }
    expect(imageQualityForRequest(model, 'hd')).toBe('high');
    expect(imageQualityForRequest(model, 'xhigh')).toBe('xhigh');
    expect(imageQualityForRequest(model, 'max')).toBe('max');
    expect(imageQualityForRequest(model, 'standard')).toBe('medium');
    expect(imageQualityForRequest(model, undefined)).toBe('medium');
  });
});

describe('the provider cost of one request', () => {
  const model = imageModels[0]!;
  const published: Record<string, Record<string, number>> = {
    low: { '1024x1024': 823, '1536x1024': 664, '1024x1536': 664 },
    medium: { '1024x1024': 1449, '1536x1024': 1132, '1024x1536': 1132 },
    high: { '1024x1024': 1756, '1536x1024': 1372, '1024x1536': 1372 },
    xhigh: { '1024x1024': 3122, '1536x1024': 2459, '1024x1536': 2459 },
    max: { '1024x1024': 7024, '1536x1024': 5488, '1024x1536': 5488 },
  };

  it('carries the output-token counts the cost calculator page shows', () => {
    expect(model.imageGeneration.pricing.outputTokensByQualityAndSize).toEqual(published);
  });

  it('prices output tokens at $30 per million plus the declared input allowance', () => {
    const { inputAllowance } = model.imageGeneration.pricing;
    const text = inputAllowance.textTokens * 5;
    const image = inputAllowance.tokensPerInputImage * 8;
    expect(openAIImageProviderCostMicrousd(model, { quality: 'low', size: '1024x1024' })).toBe(
      Math.ceil((823 * 30 + text) / 1),
    );
    expect(
      openAIImageProviderCostMicrousd(model, {
        quality: 'high',
        size: '1536x1024',
        inputImages: 2,
      }),
    ).toBe(Math.ceil(1372 * 30 + text + 2 * image));
    expect(
      openAIImageProviderCostMicrousd(model, { quality: 'medium', size: '1024x1024', n: 3 }),
    ).toBe(3 * Math.ceil(1449 * 30 + text));
  });

  it('prices an unspecified size at the dearest published size for the quality', () => {
    const dearest = openAIImageProviderCostMicrousd(model, {
      quality: 'medium',
      size: '1024x1024',
    });
    expect(openAIImageProviderCostMicrousd(model, { quality: 'medium' })).toBe(dearest);
    expect(openAIImageProviderCostMicrousd(model, { quality: 'medium', size: 'auto' })).toBe(
      dearest,
    );
  });

  it('has no price for a combination OpenAI publishes no token count for, so it must not be sent', () => {
    expect(openAIImageProviderCostMicrousd(model, { quality: 'auto' })).toBeNull();
    expect(
      openAIImageProviderCostMicrousd(model, { quality: 'max', size: '2048x2048' }),
    ).toBeNull();
    expect(openAIImageProviderCostMicrousd(model, { quality: 'low', size: '1536x864' })).toBeNull();
  });

  it('never charges a customer less than the provider cost of any offered combination', () => {
    for (const image of imageModels) {
      for (const requested of ['standard', 'hd', 'xhigh', 'max']) {
        for (const inputImages of [0, 1, 4]) {
          const cost = openAIImageProviderCostMicrousd(image, {
            quality: imageQualityForRequest(image, requested),
            n: 1,
            inputImages,
          });
          expect(cost).not.toBeNull();
          expect(chargeMicrousdForProviderCost(cost!)).toBeGreaterThanOrEqual(cost!);
        }
      }
    }
  });

  it('holds the worst case of the dearest offered request, quality max at four images with four inputs', () => {
    const { pricing } = model.imageGeneration;
    const worst = openAIImageProviderCostMicrousd(model, { quality: 'max', n: 4, inputImages: 4 })!;
    const perImage =
      7024 * 30 +
      pricing.inputAllowance.textTokens * 5 +
      4 * pricing.inputAllowance.tokensPerInputImage * 8;
    expect(worst).toBe(4 * Math.ceil(perImage));
    expect(chargeMicrousdForProviderCost(worst)).toBeGreaterThanOrEqual(worst);
  });

  it('covers the published medium output of a square image, which the old flat estimate did not', () => {
    const microusd = openAIImageProviderCostMicrousd(model, {
      quality: 'medium',
      size: '1024x1024',
    });
    expect(microusd!).toBeGreaterThanOrEqual(Math.ceil((1449 * 30) / 1));
    expect(microusd!).toBeGreaterThan(40_000);
  });
});

describe('image routing and history', () => {
  it("makes the current generation OpenAI's default image model, never a retired one", () => {
    const defaultId = getProviderDefaultModelId('openai', 'imageOutput');
    const defaultModel = getModelMetadataById(defaultId);
    expect(defaultModel?.modelType).toBe('image');
    expect(defaultModel?.imageGeneration).toBeDefined();
    expect(getRetiredModelMetadataById(defaultModel!.id)).toBeNull();
    expect(imageModels.map((model) => model.id)).toContain(defaultModel!.id);
  });

  it('keeps every retired OpenAI image model nameable and attributable to its successor', () => {
    const retired = listRetiredModels().filter(
      (record) => record.provider === 'openai' && record.modelType === 'image',
    );
    expect(retired.length).toBeGreaterThanOrEqual(3);
    for (const record of retired) {
      expect(getModelMetadataById(record.id)).toBeNull();
      expect(modelDisplayNameById(record.id)).toBe(record.displayName);
      const successor = getModelMetadataById(record.replacedBy);
      expect(successor?.modelType).toBe('image');
      expect(successor?.imageGeneration).toBeDefined();
    }
  });
});
