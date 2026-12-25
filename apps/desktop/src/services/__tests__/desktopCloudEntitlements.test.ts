import { describe, expect, it } from 'vitest';
import {
  BILLING_PLAN_CAPABILITY_TIERS,
  BILLING_PLAN_PRICING,
  getAutoRoutingProfiles,
  getModelMetadataById,
  getModelsForTierAndSurface,
  getPlanMaxSandboxes,
  type BillingPlanCapability,
  type BillingPlanTier,
} from '@agiworkforce/types';

import {
  canUseDesktopCloudAgiWork,
  canUseDesktopCloudCodeExecution,
  canUseDesktopCloudImageGeneration,
  canUseDesktopCloudResearch,
  resolveDesktopCloudPickerModels,
} from '../desktopCloudEntitlements';

const MODEL_TYPES: Array<'chat' | 'code' | 'reasoning' | 'multimodal' | 'search'> = [
  'chat',
  'code',
  'reasoning',
  'multimodal',
  'search',
];

const BILLING_TIERS = Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[];

// The billing catalog owns which plans hold a capability; the projection must follow it exactly,
// and a capability held by every plan or by none would make that comparison vacuous.
function expectFollowsCatalog(
  capability: BillingPlanCapability,
  canUse: (tier: BillingPlanTier) => boolean,
) {
  const holders = BILLING_PLAN_CAPABILITY_TIERS[capability];
  const projected = BILLING_TIERS.filter(canUse);
  expect(projected).toEqual(BILLING_TIERS.filter((tier) => holders.includes(tier)));
  expect(projected.length).toBeGreaterThan(0);
  expect(projected.length).toBeLessThan(BILLING_TIERS.length);
}

const modelOptions = () => ({ modelTypes: [...MODEL_TYPES] });

function discoveredMaxCatalog() {
  return [
    ...getModelsForTierAndSurface('max', 'desktop/cloud-chat', modelOptions()).map((model) => ({
      id: model.id,
      name: model.name,
      provider: model.provider,
    })),
    {
      id: 'image-only-row-that-does-not-belong-in-chat',
      name: 'Image only',
      provider: 'example',
    },
  ];
}

describe('Desktop Cloud entitlement projection', () => {
  it('fails closed until the account plan has hydrated', () => {
    expect(resolveDesktopCloudPickerModels(discoveredMaxCatalog(), null)).toEqual([]);
    expect(canUseDesktopCloudAgiWork(null)).toBe(false);
    expect(canUseDesktopCloudImageGeneration(null)).toBe(false);
    expect(canUseDesktopCloudCodeExecution(null, true)).toBe(false);
    expect(canUseDesktopCloudResearch(null, 'auto')).toBe(false);
  });

  it('prepends canonical Auto and intersects discovery with the hydrated tier and Desktop runtime', () => {
    const discovered = discoveredMaxCatalog();
    const premium = resolveDesktopCloudPickerModels(discovered, 'premium');
    const max = resolveDesktopCloudPickerModels(discovered, 'max');
    const allowedPremiumIds = new Set(
      getModelsForTierAndSurface('premium', 'desktop/cloud-chat', modelOptions()).map(
        (model) => model.id,
      ),
    );

    expect(premium[0]?.id).toBe('auto');
    expect(premium.slice(1).every((model) => allowedPremiumIds.has(model.id))).toBe(true);
    expect(premium.map((model) => model.id)).not.toContain(
      'image-only-row-that-does-not-belong-in-chat',
    );
    expect(new Set(premium.map((model) => model.id)).size).toBe(premium.length);
    expect(max.length).toBeGreaterThan(premium.length);
  });

  it('does not advertise Auto without a live admitted backing model', () => {
    expect(resolveDesktopCloudPickerModels([], 'premium')).toEqual([]);
  });

  it('matches the server billing gates for AGI Work, images, and managed sandboxes', () => {
    expectFollowsCatalog('agi_work', (tier) => canUseDesktopCloudAgiWork(tier));
    expectFollowsCatalog('image_generation', (tier) => canUseDesktopCloudImageGeneration(tier));

    for (const tier of BILLING_TIERS) {
      expect(canUseDesktopCloudCodeExecution(tier, true)).toBe(getPlanMaxSandboxes(tier) > 0);
      expect(canUseDesktopCloudCodeExecution(tier, false)).toBe(false);
    }
  });

  it('does not advertise Deep Research below the canonical tier policy', () => {
    const auto = getAutoRoutingProfiles()[0]?.id;
    expect(auto).toBeTruthy();
    expectFollowsCatalog('deep_research', (tier) => canUseDesktopCloudResearch(tier, auto));
  });

  it('combines tier admission with the selected model capability and fails closed on unknown', () => {
    const discovered = discoveredMaxCatalog();
    const researchModel = discovered.find(
      (model) => getModelMetadataById(model.id)?.capabilities.research === true,
    );
    const nonResearchModel = discovered.find(
      (model) => getModelMetadataById(model.id)?.capabilities.research !== true,
    );
    expect(researchModel).toBeTruthy();
    expect(nonResearchModel).toBeTruthy();

    expect(canUseDesktopCloudResearch('max', researchModel?.id)).toBe(true);
    expect(canUseDesktopCloudResearch('max', nonResearchModel?.id)).toBe(false);
    expect(canUseDesktopCloudResearch('max', 'unknown-model')).toBe(false);
    expect(canUseDesktopCloudResearch('max', null)).toBe(false);
  });
});
