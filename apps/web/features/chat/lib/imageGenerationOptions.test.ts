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
