import { getModelMetadataById, getModelsForTierAndSurface } from '@agiworkforce/types';
import { resolveMobileCloudDispatch } from '@/src/features/chat/utils/cloudDispatchRouting';
import { unreadableImagesNotice } from '@/src/features/chat/utils/unreadableImagesNotice';

jest.mock('@/src/features/chat/utils/cloudDispatchRouting', () => ({
  resolveMobileCloudDispatch: jest.fn(),
}));

const IMAGE = { mimeType: 'image/png' };
const mockDispatch = resolveMobileCloudDispatch as jest.Mock;

// The catalog offers no chat model that cannot read images, so the first plays the part and the
// router hands the turn to the second, as it does for any model that lacks what a turn needs.
function textOnlyCloudModel() {
  const [model, other] = getModelsForTierAndSurface('max', 'mobile/cloud-chat');
  if (!model || !other) throw new Error('Canonical catalog has fewer than two cloud chat models');
  mockDispatch.mockReturnValue({ status: 'selected', dispatch: 'chat', modelKey: other.id });
  return { id: model.id, name: getModelMetadataById(model.id)?.name ?? model.id };
}

beforeEach(() => {
  mockDispatch.mockReset();
  mockDispatch.mockReturnValue({ status: 'unavailable' });
});

describe('the hint under a composer holding pictures a model cannot read', () => {
  it('names the model that will answer instead, taken from the same routing the send uses', () => {
    const model = textOnlyCloudModel();

    const notice = unreadableImagesNotice({
      selectedModelId: model.id,
      selectedModelName: model.name,
      executionMode: 'cloud',
      subscriptionTier: 'max',
      message: 'what is in this picture?',
      attachments: [IMAGE],
    });

    expect(notice).toMatch(
      new RegExp(`^${model.name} cannot read images, so .+ will answer this message\\.$`),
    );
    expect(notice).not.toContain('Choose a model');
  });

  it('answers with a model other than the one chosen', () => {
    const model = textOnlyCloudModel();

    const notice = unreadableImagesNotice({
      selectedModelId: model.id,
      selectedModelName: model.name,
      executionMode: 'cloud',
      subscriptionTier: 'max',
      message: 'what is in this picture?',
      attachments: [IMAGE],
    });

    const answering = /so (.+) will answer/.exec(notice)?.[1];
    expect(answering).toBeTruthy();
    expect(answering).not.toBe(model.name);
  });

  it('says to choose another model or remove the pictures on this phone, where nothing reroutes', () => {
    const model = textOnlyCloudModel();

    expect(
      unreadableImagesNotice({
        selectedModelId: model.id,
        selectedModelName: model.name,
        executionMode: 'local',
        subscriptionTier: 'max',
        message: 'hi',
        attachments: [IMAGE],
      }),
    ).toBe(
      `${model.name} cannot read images. Choose a model that can, or remove the images before sending.`,
    );
  });

  it('falls back to the same advice when no model can be named', () => {
    expect(
      unreadableImagesNotice({
        selectedModelId: 'not-a-registered-model',
        selectedModelName: 'This model',
        executionMode: 'cloud',
        subscriptionTier: 'max',
        message: 'hi',
        attachments: [IMAGE],
      }),
    ).toBe(
      'This model cannot read images. Choose a model that can, or remove the images before sending.',
    );
  });
});
