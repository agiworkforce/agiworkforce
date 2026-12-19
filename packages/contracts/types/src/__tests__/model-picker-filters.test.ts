import { describe, expect, it } from 'vitest';
import { listChatModels } from '../model-catalog';
import {
  MODEL_PICKER_FILTER_IDS,
  modelMatchesPickerFilter,
  modelMatchesPickerFilters,
} from '../model-picker-filters';

describe('model picker filters', () => {
  const models = listChatModels();

  it('reads each filter from the catalog', () => {
    for (const model of models) {
      expect(modelMatchesPickerFilter(model.id, 'instant')).toBe(model.speed === 'very-fast');
      expect(modelMatchesPickerFilter(model.id, 'images')).toBe(model.capabilities.vision === true);
    }
  });

  it('finds at least one model for every filter, so no chip is a dead end', () => {
    for (const filter of MODEL_PICKER_FILTER_IDS)
      expect(
        models.some((model) => modelMatchesPickerFilter(model.id, filter)),
        filter,
      ).toBe(true);
  });

  it('matches nothing for an unknown model and everything for no filter', () => {
    expect(modelMatchesPickerFilter('not-a-model', 'images')).toBe(false);
    expect(modelMatchesPickerFilters('not-a-model', [])).toBe(true);
  });
});
