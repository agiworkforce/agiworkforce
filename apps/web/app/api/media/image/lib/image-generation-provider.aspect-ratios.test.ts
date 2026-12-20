import { describe, expect, it, vi } from 'vitest';
import { MANAGED_MEDIA_IMAGE_ASPECT_RATIOS } from '@agiworkforce/cloud-contracts';
import {
  getImageAspectOptionsForModel as getCatalogImageAspectOptions,
  getModelMetadataById,
  getModels,
  isExecutableImageModel,
  isModelLive,
  type ExecutableImageModel,
} from '@agiworkforce/types';
import {
  IMAGE_MODELS,
  getImageAspectOptionsForModel,
} from '@features/chat/lib/imageGenerationOptions';

vi.mock('server-only', () => ({}));

import {
  imageAspectRatiosForModel,
  resolveProviderImageAspectRatio,
} from './image-generation-provider';

const EXTREME_RATIOS = ['1:4', '4:1', '1:8', '8:1'] as const;

/** Every live image model the route can be asked for by id, not only the ones the picker lists. */
const LIVE_IMAGE_MODELS: ExecutableImageModel[] = getModels({ modelTypes: ['image'] })
  .filter(isExecutableImageModel)
  .filter(isModelLive);

function acceptedRatios(model: ExecutableImageModel): Set<string> {
  return new Set(
    MANAGED_MEDIA_IMAGE_ASPECT_RATIOS.filter(
      (ratio) => resolveProviderImageAspectRatio(model, ratio, '1024x1024') === ratio,
    ),
  );
}

describe('the shapes the image route takes (WEB-IMAGE-ASPECT-RATIO-CATALOG-01)', () => {
  it.each(IMAGE_MODELS.map((model) => [model.id] as const))(
    'takes exactly the shapes the picker offers for %s',
    (modelId) => {
      const model = getModelMetadataById(modelId) as ExecutableImageModel;
      const offered = new Set(
        getImageAspectOptionsForModel(modelId)
          .map((option) => option.id)
          .filter((id) => id !== 'auto'),
      );
      expect(offered.size).toBeGreaterThan(0);
      expect(acceptedRatios(model)).toEqual(offered);
    },
  );

  it.each(LIVE_IMAGE_MODELS.map((model) => [model.id, model] as const))(
    'takes for %s exactly the shapes its catalog entry offers and advertises',
    (_modelId, model) => {
      const offered = new Set(getCatalogImageAspectOptions(model.id).map((option) => option.id));
      expect(offered.size).toBeGreaterThan(0);
      expect(acceptedRatios(model)).toEqual(offered);
      expect(new Set(imageAspectRatiosForModel(model))).toEqual(offered);
    },
  );

  it('refuses the extreme shapes for a Gemini model whose documentation omits them', () => {
    const narrow = LIVE_IMAGE_MODELS.filter(
      (model) => model.imageApi === 'gemini' && model.imageAspectRatios?.includes('1:4') === false,
    );
    expect(narrow.length).toBeGreaterThanOrEqual(2);
    for (const model of narrow) {
      const offered = getImageAspectOptionsForModel(model.id).map((option) => option.id);
      for (const ratio of EXTREME_RATIOS) {
        expect(offered, model.id).not.toContain(ratio);
        expect(resolveProviderImageAspectRatio(model, ratio, '1024x1024'), model.id).toBeNull();
      }
    }
  });
});
