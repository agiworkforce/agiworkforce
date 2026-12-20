import { afterEach, describe, expect, it, vi } from 'vitest';
import { MANAGED_MEDIA_IMAGE_REF_MAX_BYTES } from '@agiworkforce/cloud-contracts';
import { MEDIA_IMAGE_TOO_LARGE_MESSAGE } from '@features/media/lib/media-image-refs';
import { fitEditImages, selectEditCapableImageModel } from './imageGenerationOptions';

const admissions: Record<string, { supports_edit: boolean }> = {
  'fixture-draw': { supports_edit: false },
  'fixture-promo': { supports_edit: true },
  'fixture-edit': { supports_edit: true },
  'fixture-edit-second': { supports_edit: true },
};

describe('selectEditCapableImageModel', () => {
  it('returns the first paid model whose admission supports editing', () => {
    const models = [
      { id: 'fixture-draw', source: 'paid' },
      { id: 'fixture-edit', source: 'paid' },
      { id: 'fixture-edit-second', source: 'paid' },
    ];
    expect(selectEditCapableImageModel(models, (id) => admissions[id])?.id).toBe('fixture-edit');
  });

  it('skips promotional models even when they report editing', () => {
    const models = [
      { id: 'fixture-promo', source: 'promotional' },
      { id: 'fixture-draw', source: 'paid' },
    ];
    expect(selectEditCapableImageModel(models, (id) => admissions[id])).toBeUndefined();
  });

  it('accepts catalog entries that carry no source', () => {
    expect(selectEditCapableImageModel([{ id: 'fixture-edit' }], (id) => admissions[id])?.id).toBe(
      'fixture-edit',
    );
  });

  it('returns nothing for a model the availability list does not know', () => {
    expect(
      selectEditCapableImageModel([{ id: 'unlisted' }], (id) => admissions[id]),
    ).toBeUndefined();
  });
});

describe('resolveImageGenerationRequestOptions without an explicit model', () => {
  it('keeps the edit and its source image so the server edits instead of redrawing', async () => {
    const { resolveImageGenerationRequestOptions, IMAGE_MODEL_AUTOMATIC } =
      await import('./imageGenerationOptions');
    const resolved = resolveImageGenerationRequestOptions('auto', IMAGE_MODEL_AUTOMATIC, {
      operation: 'edit',
      sourceImage: { b64_json: 'c291cmNl' },
    });
    expect(resolved).toMatchObject({
      operation: 'edit',
      sourceImage: { b64_json: 'c291cmNl' },
    });
    expect(resolved).not.toHaveProperty('model');
  });
});

describe('fitEditImages', () => {
  const oversized = () =>
    new File([new Uint8Array(MANAGED_MEDIA_IMAGE_REF_MAX_BYTES + 1)], 'photo.png', {
      type: 'image/png',
    });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('passes a source and mask within the limit through untouched', async () => {
    const source = new Blob([new Uint8Array(10)], { type: 'image/png' });
    const mask = new Blob([new Uint8Array(5)], { type: 'image/png' });
    await expect(fitEditImages(source, mask)).resolves.toEqual({ source, mask });
  });

  it('refuses an oversized source by name when the browser cannot redraw it', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    await expect(fitEditImages(oversized())).rejects.toThrow(MEDIA_IMAGE_TOO_LARGE_MESSAGE);
  });

  it('redraws an oversized source and its mask to the same smaller size', async () => {
    const drawn: Array<{ width: number; height: number }> = [];
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 8000, height: 4000, close: vi.fn() })),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      drawn.push({ width: this.width, height: this.height });
      return { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    } as unknown as HTMLCanvasElement['getContext']);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
      callback: BlobCallback,
      type?: string,
    ) {
      callback(new Blob([new Uint8Array(100)], { type: type ?? 'image/png' }));
    });

    const fitted = await fitEditImages(
      oversized(),
      new Blob([new Uint8Array(10)], { type: 'image/png' }),
    );

    expect(fitted.source.size).toBeLessThanOrEqual(MANAGED_MEDIA_IMAGE_REF_MAX_BYTES);
    expect(fitted.mask?.type).toBe('image/png');
    expect(drawn).toEqual([
      { width: 2048, height: 1024 },
      { width: 2048, height: 1024 },
    ]);
  });
});

describe('image aspect ratios come from the model catalog (WEB-IMAGE-ASPECT-RATIO-CATALOG-01)', () => {
  it('offers Auto first and then exactly the catalog shapes for every image model', async () => {
    const { IMAGE_MODELS, getImageAspectOptionsForModel } =
      await import('./imageGenerationOptions');
    const { getImageAspectOptionsForModel: catalogOptions } = await import('@agiworkforce/types');
    expect(IMAGE_MODELS.length).toBeGreaterThan(0);
    for (const model of IMAGE_MODELS) {
      const [first, ...rest] = getImageAspectOptionsForModel(model.id);
      expect(first?.id).toBe('auto');
      expect(rest).toEqual(catalogOptions(model.id));
    }
  });

  it('offers the extreme Gemini shapes only for a model whose catalog entry records them', async () => {
    const { IMAGE_MODELS, getImageAspectOptionsForModel } =
      await import('./imageGenerationOptions');
    const { getModelMetadataById } = await import('@agiworkforce/types');
    const extreme = ['1:4', '4:1', '1:8', '8:1'];
    const gemini = IMAGE_MODELS.filter((model) => model.imageApi === 'gemini');
    expect(gemini.length).toBeGreaterThan(0);
    for (const model of gemini) {
      const recorded = getModelMetadataById(model.id)?.imageAspectRatios;
      expect(recorded, model.id).toBeDefined();
      const ids = getImageAspectOptionsForModel(model.id).map((option) => option.id);
      for (const ratio of extreme) {
        expect(
          ids.some((id) => id === ratio),
          `${model.id} ${ratio}`,
        ).toBe(recorded!.includes(ratio));
      }
    }
  });

  it('never offers a Gemini model a shape its documentation omits', async () => {
    const { IMAGE_MODELS, getImageAspectOptionsForModel } =
      await import('./imageGenerationOptions');
    const { getModelMetadataById } = await import('@agiworkforce/types');
    const narrow = IMAGE_MODELS.filter(
      (model) =>
        model.imageApi === 'gemini' &&
        getModelMetadataById(model.id)?.imageAspectRatios?.includes('1:4') === false,
    );
    expect(narrow.length).toBeGreaterThanOrEqual(2);
    for (const model of narrow) {
      const ids = getImageAspectOptionsForModel(model.id).map((option) => option.id);
      for (const ratio of ['1:4', '4:1', '1:8', '8:1']) {
        expect(ids, model.id).not.toContain(ratio);
      }
    }
  });

  it('never offers a shape no offered image model takes', async () => {
    const { IMAGE_MODELS, getImageAspectOptionsForModel } =
      await import('./imageGenerationOptions');
    const { isImageAspectSupported } = await import('@agiworkforce/types');
    const offered = new Set(
      [undefined, ...IMAGE_MODELS.map((model) => model.id)].flatMap((id) =>
        getImageAspectOptionsForModel(id).map((option) => option.id),
      ),
    );
    for (const shape of offered) {
      if (shape === 'auto') continue;
      expect(IMAGE_MODELS.some((model) => isImageAspectSupported(model.id, shape))).toBe(true);
    }
  });

  it('lists for Automatic only the shapes every image model takes', async () => {
    const { IMAGE_MODELS, IMAGE_MODEL_AUTOMATIC, getImageAspectOptionsForModel } =
      await import('./imageGenerationOptions');
    const { isImageAspectSupported } = await import('@agiworkforce/types');
    const automatic = getImageAspectOptionsForModel(IMAGE_MODEL_AUTOMATIC);
    expect(automatic[0]?.id).toBe('auto');
    for (const option of automatic.slice(1)) {
      for (const model of IMAGE_MODELS) {
        expect(isImageAspectSupported(model.id, option.id)).toBe(true);
      }
    }
  });
});
