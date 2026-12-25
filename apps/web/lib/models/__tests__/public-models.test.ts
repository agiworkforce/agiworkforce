import { getAllowedModelsForTier } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import { monthlyApiCost, requestPrice } from '../api-cost';
import { publicModelGroups } from '../public-models';

const groups = publicModelGroups(new Date('2026-12-24T00:00:00Z'));
const models = groups.flatMap((group) => group.models);

describe('public model list', () => {
  it('shows every model a plan includes, once', () => {
    const roster = new Set(
      (['economy', 'premium_additions', 'flagship_additions'] as const).flatMap((tier) =>
        getAllowedModelsForTier(tier),
      ),
    );
    expect(new Set(models.map((model) => model.id))).toEqual(roster);
    expect(models).toHaveLength(roster.size);
  });

  it('has a name, developer, context window and price for each', () => {
    for (const model of models) {
      expect(model.name, model.id).not.toBe('');
      expect(model.developer, model.id).not.toBe('');
      expect(model.contextWindow, model.id).toBeGreaterThan(0);
      expect(model.price.inputCost, model.id).toBeGreaterThan(0);
      expect(model.price.outputCost, model.id).toBeGreaterThan(0);
    }
  });
});

describe('monthly API cost', () => {
  const model = {
    price: { inputCost: 2, outputCost: 10, cachedInputCost: 0.2 },
    longPromptTiers: [
      { aboveTokens: 100_000, inputCost: 4, outputCost: 15, cachedInputCost: 0.4 },
      { aboveTokens: 200_000, inputCost: 8, outputCost: 30, cachedInputCost: null },
    ],
  };

  it('charges input and output at the base rate', () => {
    const cost = monthlyApiCost(model, {
      inputTokens: 1_000,
      outputTokens: 500,
      requestsPerMonth: 1_000,
      cachedShare: 0,
    });
    expect(cost).toBeCloseTo(2 + 5);
  });

  it('charges the cached share at the cached rate', () => {
    const cost = monthlyApiCost(model, {
      inputTokens: 1_000,
      outputTokens: 0,
      requestsPerMonth: 1_000,
      cachedShare: 0.5,
    });
    expect(cost).toBeCloseTo(1 + 0.1);
  });

  it('moves the whole request to the longest tier it passes, and not at the limit itself', () => {
    expect(requestPrice(model, 100_000)).toBe(model.price);
    expect(requestPrice(model, 100_001).inputCost).toBe(4);
    expect(requestPrice(model, 250_000).inputCost).toBe(8);
  });

  it('bills cached tokens in full where no cached rate is published', () => {
    const cost = monthlyApiCost(model, {
      inputTokens: 250_000,
      outputTokens: 0,
      requestsPerMonth: 1,
      cachedShare: 1,
    });
    expect(cost).toBeCloseTo(2);
  });
});
