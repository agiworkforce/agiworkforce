jest.mock('@/src/features/billing/nativePurchaseAvailability', () => ({
  NATIVE_PURCHASES_AVAILABLE: false,
}));
import {
  getModelMetadataById,
  getRoutingSlotModel,
  resolveModelFamilySlot,
} from '@agiworkforce/types';
import {
  canAccessCloudModelForTier,
  DEFAULT_AUTO_MODE_ID,
  getDefaultCloudModelIdForTier,
  getModelListForCloudAccess,
} from '../src/features/model-picker/service';

const FAST_OPENAI = resolveModelFamilySlot('openai/gpt-fast');
const FAST_ANTHROPIC = getRoutingSlotModel('fast_anthropic');
const FAST_QWEN = getRoutingSlotModel('fast_qwen');

function cloudModels(tier: string) {
  return getModelListForCloudAccess(true, tier).filter(
    (model) => model.surface === 'cloud_managed',
  );
}

describe('the AGI Cloud models a Free account can pick on the phone', () => {
  it('lists the fast OpenAI, fast Anthropic and fast Qwen models, each ready to pick', () => {
    const listed = cloudModels('free');

    expect(listed.map((model) => model.id).sort()).toEqual(
      [FAST_OPENAI, FAST_ANTHROPIC, FAST_QWEN].sort(),
    );
    for (const model of listed) {
      expect(model.availability).toBe('ready');
      expect(model.lockReason).toBeUndefined();
      expect(canAccessCloudModelForTier(model.id, 'free')).toBe(true);
    }
  });

  it('names each model by its display name', () => {
    for (const model of cloudModels('free')) {
      expect(model.name).toBe(getModelMetadataById(model.id)?.name);
    }
  });

  it('starts Free on Auto, which outlives an outage of one provider', () => {
    expect(getDefaultCloudModelIdForTier('free')).toBe(DEFAULT_AUTO_MODE_ID);
    expect(getDefaultCloudModelIdForTier('premium')).not.toBe(DEFAULT_AUTO_MODE_ID);
  });

  it('still keeps the fast OpenAI and fast Anthropic models on a paid plan', () => {
    for (const tier of ['premium', 'max']) {
      const ids = cloudModels(tier).map((model) => model.id);
      expect(ids).toEqual(expect.arrayContaining([FAST_OPENAI, FAST_ANTHROPIC]));
    }
  });
});
