import { describe, expect, it } from 'vitest';

import {
  isFlagshipModel,
  getAllowedModelsForTier,
  getMinimumRequiredTier,
  getSlotForModel,
  listCanonicalModels,
  SLOT_REGISTRY,
} from '../model-catalog';

/**
 * The flagship weekly share binds only on models this answers true for, so it
 * has to name every model the catalog gates at Max and nothing below it. It is
 * asserted against the catalog's own tier list rather than a list of ids.
 */
describe('isFlagshipModel', () => {
  const flagshipTier = getAllowedModelsForTier('flagship_additions');

  it('names every model the catalog gates at Max', () => {
    expect(flagshipTier.length).toBeGreaterThan(0);
    for (const modelId of flagshipTier) {
      expect(isFlagshipModel(modelId), modelId).toBe(true);
    }
  });

  it('holds for a flagship whose first routing slot is not a flagship slot name the old check matched', () => {
    // The old check matched only `flagship_*_pro_plus`, and a model's first slot
    // is whichever the registry lists first. Every flagship the share exists for
    // resolved to a slot that check missed.
    const missedBySlot = flagshipTier.filter((modelId) => {
      const slot = getSlotForModel(modelId);
      return slot !== 'flagship_coding_pro_plus' && slot !== 'flagship_general_pro_plus';
    });
    expect(missedBySlot.length).toBeGreaterThan(0);
    for (const modelId of missedBySlot) expect(isFlagshipModel(modelId), modelId).toBe(true);
  });

  it('holds for a flagship that sits in no routing slot at all', () => {
    const slotModels = new Set(Object.values(SLOT_REGISTRY).map((entry) => entry.modelId));
    const unslotted = flagshipTier.filter((modelId) => !slotModels.has(modelId));
    for (const modelId of unslotted) expect(isFlagshipModel(modelId), modelId).toBe(true);
  });

  it('agrees with the published plan floor for every catalog model', () => {
    for (const model of listCanonicalModels()) {
      expect(isFlagshipModel(model.id), model.id).toBe(getMinimumRequiredTier(model.id) === 'max');
    }
  });

  it('is false for models below Max and for the router alias', () => {
    for (const modelId of [
      ...getAllowedModelsForTier('economy'),
      ...getAllowedModelsForTier('pro_additions'),
    ]) {
      expect(isFlagshipModel(modelId), modelId).toBe(false);
    }
    expect(isFlagshipModel('auto')).toBe(false);
    expect(isFlagshipModel(null)).toBe(false);
    expect(isFlagshipModel('')).toBe(false);
  });
});
