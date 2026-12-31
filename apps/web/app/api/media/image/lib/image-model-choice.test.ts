import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getModels, type ExecutableImageModel } from '@agiworkforce/types';
type OriginalModule1 = typeof import('./image-generation-provider');

vi.mock('server-only', () => ({}));

const automaticImageModel = vi.fn();
vi.mock('./image-generation-provider', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  automaticImageModel: (options?: unknown) => automaticImageModel(options),
  isProviderAvailable: () => true,
  resolveImageCatalogModel: () => null,
  resolveImageProviderFromCatalogModel: (id: string) =>
    id === OPENAI_MODEL.id ? 'openai' : id === GOOGLE_MODEL.id ? 'google' : null,
}));

import { automaticEditNotice, resolveImageModelChoice } from './image-model-choice';

const images = getModels({ modelTypes: ['image'] }) as unknown as ExecutableImageModel[];
const OPENAI_MODEL = images.find((model) => model.imageApi === 'openai')!;
const GOOGLE_MODEL = images.find((model) => model.imageApi !== 'openai')!;

beforeEach(() => {
  automaticImageModel.mockReset();
  automaticImageModel.mockImplementation((options?: { needsEdit?: boolean }) =>
    options?.needsEdit ? OPENAI_MODEL : GOOGLE_MODEL,
  );
});

describe('resolveImageModelChoice on Automatic', () => {
  it('runs a plain generation on the model Automatic names, with no notice', () => {
    const choice = resolveImageModelChoice({ savedModelId: null, needsEdit: false });

    expect(choice).toMatchObject({ ok: true, source: 'automatic', model: { id: GOOGLE_MODEL.id } });
    expect(choice.ok && choice.notice).toBeFalsy();
  });

  it('hands the model of the founder’s console to Automatic, for the picture and for the edit notice', () => {
    resolveImageModelChoice({
      savedModelId: null,
      needsEdit: true,
      chosenModelId: GOOGLE_MODEL.id,
    });

    expect(automaticImageModel.mock.calls.map(([options]) => options)).toEqual([
      { needsEdit: true, chosenModelId: GOOGLE_MODEL.id },
      { chosenModelId: GOOGLE_MODEL.id },
    ]);
  });

  it('says so when an edit has to run on another model because Automatic cannot edit', () => {
    const choice = resolveImageModelChoice({ savedModelId: null, needsEdit: true });

    expect(choice).toMatchObject({ ok: true, model: { id: OPENAI_MODEL.id } });
    expect(choice.ok && choice.notice).toBe(automaticEditNotice(GOOGLE_MODEL.id, OPENAI_MODEL.id));
    expect(choice.ok && choice.notice).toContain("can't edit images");
  });

  it('adds no notice when the model Automatic names can edit', () => {
    automaticImageModel.mockImplementation(() => OPENAI_MODEL);

    const choice = resolveImageModelChoice({ savedModelId: null, needsEdit: true });

    expect(choice.ok && choice.notice).toBeFalsy();
  });
});
