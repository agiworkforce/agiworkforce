import { describe, expect, it, vi } from 'vitest';

type TypesModule = typeof import('@agiworkforce/types');
type DescribeRetiredModel = TypesModule['describeRetiredModel'];

const RETIRED_MODEL_ID = 'fixture-retired-chat-model';

const shared = vi.hoisted(() => ({
  successor: null as string | null,
  offered: [] as Array<{ modelId: string; allowed: boolean }>,
}));

vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<TypesModule>();
  const describeRetiredModel: DescribeRetiredModel = (modelId, canOffer) => {
    if (modelId !== RETIRED_MODEL_ID) return actual.describeRetiredModel(modelId, canOffer);
    const successor = shared.successor;
    const allowed = successor !== null && canOffer !== undefined && canOffer(successor);
    if (successor) shared.offered.push({ modelId: successor, allowed });
    return {
      retiredName: 'Fixture Retired Model',
      successorId: allowed ? successor : null,
      successorName: allowed ? 'Fixture Successor' : null,
      text: allowed ? 'retired, with successor' : 'retired',
    };
  };
  return { ...actual, describeRetiredModel };
});

const { AVAILABLE_MODELS, describeModelSubstitution, resolveSelectableModelId } =
  await import('./model-store');

describe('describeModelSubstitution', () => {
  it('uses the shared retirement notice and offers a successor this plan can pick', () => {
    const fallbackId = resolveSelectableModelId(RETIRED_MODEL_ID);
    const successor = AVAILABLE_MODELS.find(
      (model) =>
        model.providerKey !== 'managed_cloud' &&
        model.availability !== 'coming_soon' &&
        model.id !== fallbackId,
    );
    expect(successor).toBeDefined();
    shared.successor = successor!.id;
    shared.offered = [];

    expect(describeModelSubstitution(RETIRED_MODEL_ID, 'max')).toEqual({
      requestedId: RETIRED_MODEL_ID,
      resolvedId: fallbackId,
      text: 'retired, with successor',
      successorId: successor!.id,
      successorName: 'Fixture Successor',
    });
    expect(shared.offered).toEqual([{ modelId: successor!.id, allowed: true }]);
  });

  it('withholds a successor the surface cannot offer', () => {
    shared.successor = 'fixture-successor-not-in-catalog';
    shared.offered = [];
    expect(describeModelSubstitution(RETIRED_MODEL_ID, 'max')).toMatchObject({
      text: 'retired',
      successorId: null,
    });
    expect(shared.offered).toEqual([
      { modelId: 'fixture-successor-not-in-catalog', allowed: false },
    ]);
  });

  it('says in one line what a model with no retirement record was swapped for', () => {
    const fallbackId = resolveSelectableModelId('fixture-unknown-model');
    const fallbackName = AVAILABLE_MODELS.find((model) => model.id === fallbackId)!.name;
    expect(describeModelSubstitution('fixture-unknown-model', 'free')).toEqual({
      requestedId: 'fixture-unknown-model',
      resolvedId: fallbackId,
      text: `fixture-unknown-model is no longer available, so this chat now uses ${fallbackName}.`,
      successorId: null,
      successorName: null,
    });
  });
});
