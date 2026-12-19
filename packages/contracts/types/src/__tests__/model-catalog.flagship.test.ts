import { modelRegistry } from '@agiworkforce/model-registry';
import { describe, expect, it } from 'vitest';

import {
  isFlagshipModel,
  getAllowedModelsForTier,
  getMinimumRequiredTier,
  getModelMetadataById,
  getSlotForModel,
  listCanonicalModels,
  SLOT_REGISTRY,
} from '../model-catalog';

/**
 * Owner rule of 2026-12-01: the proprietary share binds on a model some plan
 * can reach whose weights are not published, except the everyday models Auto
 * uses on every plan. Asserted against the catalog's own fields and families,
 * not a list of ids.
 */
describe('isFlagshipModel, the proprietary share', () => {
  const planModels = [
    ...getAllowedModelsForTier('economy'),
    ...getAllowedModelsForTier('premium_additions'),
    ...getAllowedModelsForTier('flagship_additions'),
  ];
  const capped = planModels.filter((modelId) => isFlagshipModel(modelId));

  it('binds on some plan models and spares others, or the cases below prove nothing', () => {
    expect(capped.length).toBeGreaterThan(0);
    expect(capped.length).toBeLessThan(planModels.length);
  });

  it('binds on exactly the plan models whose weights are closed and that are not everyday', () => {
    for (const model of listCanonicalModels()) {
      const reachable = getMinimumRequiredTier(model.id) !== null;
      expect(isFlagshipModel(model.id), model.id).toBe(
        reachable && model.openWeight !== true && model.tierPolicy?.everyday !== true,
      );
    }
  });

  it('spares every open-weight plan model and binds on every closed Max model', () => {
    for (const modelId of planModels) {
      if (getModelMetadataById(modelId)?.openWeight === true) {
        expect(isFlagshipModel(modelId), modelId).toBe(false);
      }
    }
    for (const modelId of getAllowedModelsForTier('flagship_additions')) {
      if (getModelMetadataById(modelId)?.openWeight !== true) {
        expect(isFlagshipModel(modelId), modelId).toBe(true);
      }
    }
  });

  it('keeps the everyday class to the fast OpenAI and fast Anthropic chat families', () => {
    // A family promotion that drops `tierPolicy.everyday` would silently halve
    // Auto's own default, so the active models of those families are pinned.
    const families = Object.values(
      modelRegistry.families as Record<
        string,
        { provider: string; tier: string; activeModelKey: string }
      >,
    );
    const chatTypes = new Set(['chat', 'code', 'reasoning', 'multimodal']);
    const everydayFamilies = families
      .filter(
        (family) =>
          (family.provider === 'openai' || family.provider === 'anthropic') &&
          family.tier === 'fast' &&
          chatTypes.has(getModelMetadataById(family.activeModelKey)?.modelType ?? ''),
      )
      .map((family) => family.activeModelKey)
      .sort();
    const everyday = listCanonicalModels()
      .filter((model) => model.tierPolicy?.everyday === true)
      .map((model) => model.id)
      .sort();
    expect(everydayFamilies).toHaveLength(2);
    expect(everyday).toEqual(everydayFamilies);
    for (const modelId of everyday) expect(isFlagshipModel(modelId), modelId).toBe(false);
  });

  it('does not depend on which routing slot a model sits in first, or on sitting in one', () => {
    const slotModels = new Set(Object.values(SLOT_REGISTRY).map((entry) => entry.modelId));
    const unslotted = capped.filter((modelId) => !slotModels.has(modelId));
    const slotted = capped.filter((modelId) => getSlotForModel(modelId) !== null);
    expect(slotted.length).toBeGreaterThan(0);
    for (const modelId of [...unslotted, ...slotted]) {
      expect(isFlagshipModel(modelId), modelId).toBe(true);
    }
  });

  it('is false for the router alias and empty input', () => {
    expect(isFlagshipModel('auto')).toBe(false);
    expect(isFlagshipModel(null)).toBe(false);
    expect(isFlagshipModel('')).toBe(false);
  });
});
