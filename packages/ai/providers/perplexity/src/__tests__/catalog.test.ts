import { getModelsForProvider } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import { PERPLEXITY_MODEL_CATALOG } from '../catalog';

describe('PERPLEXITY_MODEL_CATALOG', () => {
  // The provider's chat API ended and its rows were retired with it, so the
  // catalog may be empty. What must hold is that it lists the registry's rows
  // for this provider and nothing else, so a retired row cannot linger here.
  it('lists exactly the registry rows for this provider', () => {
    const registryIds = getModelsForProvider('perplexity', { includeDeprecated: true })
      .map((model) => model.id)
      .sort();
    expect(PERPLEXITY_MODEL_CATALOG.map((model) => model.id).sort()).toEqual(registryIds);
  });

  it('only contains models with provider === "perplexity"', () => {
    for (const m of PERPLEXITY_MODEL_CATALOG) {
      expect(m.provider).toBe('perplexity');
    }
  });

  it('every entry exposes id + provider (ModelInfo shape)', () => {
    for (const m of PERPLEXITY_MODEL_CATALOG) {
      expect(m.id).toBeTruthy();
      expect(m.provider).toBeTruthy();
    }
  });
});
