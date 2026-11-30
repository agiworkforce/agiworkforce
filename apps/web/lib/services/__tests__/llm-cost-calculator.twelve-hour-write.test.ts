import { describe, expect, it } from 'vitest';

import { listCanonicalModels } from '@agiworkforce/types';

import { LLMCostCalculator, resolveCacheRates } from '../llm-cost-calculator';

const OPENAI = 'openai';
const TOKENS_PER_MILLION = 1_000_000;
const LONG_PROMPT_TOKENS = 300_000;

// The priciest model with a long-prompt tier, so the tier test exercises the doubled rate card.
const catalog = listCanonicalModels()
  .filter((model) => model.provider === OPENAI && model.cached_write_12h !== undefined)
  .filter((model) => model.inputTokenPricingTiers?.length)
  .sort((a, b) => b.inputCost - a.inputCost)[0]!;
const MODEL = catalog.id;
const writeRate = catalog.cached_write!;
const write12hRate = catalog.cached_write_12h!;

function dollars(usage: {
  promptTokens: number;
  cacheCreationInputTokens: number;
  cacheCreation12hInputTokens?: number;
  cacheCreation1hInputTokens?: number;
}): number {
  return LLMCostCalculator.calculateCostDollars(OPENAI, MODEL, {
    completionTokens: 0,
    totalTokens: usage.promptTokens,
    ...usage,
  });
}

describe('a 12-hour cache write', () => {
  it('is priced above the 30-minute write the model declares', () => {
    expect(writeRate).toBeGreaterThan(0);
    expect(write12hRate).toBeGreaterThan(writeRate);
  });

  it('bills its tokens at the 12-hour price and the rest of the writes at the 30-minute price', () => {
    const cost = dollars({
      promptTokens: 10_000,
      cacheCreationInputTokens: 5_000,
      cacheCreation12hInputTokens: 4_000,
    });
    const expected =
      (4_000 * write12hRate + 1_000 * writeRate + (10_000 - 5_000) * catalog.inputCost) /
      TOKENS_PER_MILLION;
    expect(cost).toBeCloseTo(expected, 12);
  });

  it('costs more than the same writes taken as 30-minute writes', () => {
    const base = { promptTokens: 10_000, cacheCreationInputTokens: 5_000 };
    expect(dollars({ ...base, cacheCreation12hInputTokens: 5_000 })).toBeGreaterThan(dollars(base));
  });

  it('never reads more of the writes as 12-hour than were written', () => {
    const cost = dollars({
      promptTokens: 10_000,
      cacheCreationInputTokens: 2_000,
      cacheCreation12hInputTokens: 9_000,
    });
    const expected = (2_000 * write12hRate + 8_000 * catalog.inputCost) / TOKENS_PER_MILLION;
    expect(cost).toBeCloseTo(expected, 12);
  });

  it('scales with the long-prompt tier that doubles the other cache rates', () => {
    const cost = dollars({
      promptTokens: LONG_PROMPT_TOKENS,
      cacheCreationInputTokens: 100_000,
      cacheCreation12hInputTokens: 100_000,
    });
    const tier = catalog.inputTokenPricingTiers![0]!;
    const expected =
      (100_000 * ((tier.cached_write! * write12hRate) / writeRate) +
        (LONG_PROMPT_TOKENS - 100_000) * tier.inputCost) /
      TOKENS_PER_MILLION;
    expect(cost).toBeCloseTo(expected, 12);
  });

  it('is priced the same on the serving route as on the model', () => {
    const usage = {
      promptTokens: 10_000,
      completionTokens: 0,
      totalTokens: 10_000,
      cacheCreationInputTokens: 5_000,
      cacheCreation12hInputTokens: 4_000,
    };
    expect(
      LLMCostCalculator.calculateCostDollars(OPENAI, MODEL, usage, undefined, `openai/${MODEL}`),
    ).toBe(LLMCostCalculator.calculateCostDollars(OPENAI, MODEL, usage));
  });

  it('is not priced above the standard write on a gateway route, which offers no 12-hour lifetime', () => {
    const base = {
      promptTokens: 10_000,
      completionTokens: 0,
      totalTokens: 10_000,
      cacheCreationInputTokens: 5_000,
    };
    const cost = (cacheCreation12hInputTokens: number) =>
      LLMCostCalculator.calculateCostDollars(
        'open_router',
        MODEL,
        { ...base, cacheCreation12hInputTokens },
        undefined,
        `open_router/${MODEL}`,
      );
    expect(cost(5_000)).toBe(cost(0));
  });

  it('is not priced at the one-hour rate when a model declares no 12-hour price', () => {
    const rates = resolveCacheRates({
      inputCostPer1MTokens: 10,
      cachedWriteCostPer1MTokens: 12.5,
      cachedWrite1hCostPer1MTokens: 20,
      cacheTokensDisjointFromInput: true,
    });
    expect(rates.write12h).toBe(12.5);
    expect(rates.write1h).toBe(20);
  });

  it('uses the declared 12-hour price when there is one', () => {
    const rates = resolveCacheRates({
      inputCostPer1MTokens: 10,
      cachedWriteCostPer1MTokens: 12.5,
      cachedWrite12hCostPer1MTokens: 25,
    });
    expect(rates.write12h).toBe(25);
  });
});
