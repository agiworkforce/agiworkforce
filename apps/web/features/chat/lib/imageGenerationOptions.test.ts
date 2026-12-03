import { describe, expect, it } from 'vitest';
import { selectEditCapableImageModel } from './imageGenerationOptions';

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
      sourceImageBase64: 'c291cmNl',
    });
    expect(resolved).toMatchObject({ operation: 'edit', sourceImageBase64: 'c291cmNl' });
    expect(resolved).not.toHaveProperty('model');
  });
});
