import { describe, expect, it } from 'vitest';

import { listCanonicalModels, type ModelMetadata } from '@agiworkforce/types';

import { LLMCostCalculator } from '../llm-cost-calculator';

const ANTHROPIC = 'anthropic';
const PER_MILLION = 1_000_000;

const anthropicRows = listCanonicalModels().filter(
  (model) => model.provider === ANTHROPIC && model.cached_write_1h !== undefined,
);
const tieredRow = anthropicRows.find((model) => model.inputTokenPricingTiers?.length)!;

function dollars(model: ModelMetadata, usage: Record<string, number>): number {
  return LLMCostCalculator.calculateCostDollars(ANTHROPIC, model.id, {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    ...usage,
  });
}

describe('Anthropic cache writes are priced by lifetime', () => {
  it('finds Claude rows, one of them with a long-prompt tier', () => {
    expect(anthropicRows.length).toBeGreaterThan(0);
    expect(tieredRow).toBeDefined();
  });

  it.each(anthropicRows.map((model) => [model.id, model] as const))(
    '%s bills 5-minute writes at 1.25x, 1-hour writes at 2x and reads at its read rate',
    (_id, model) => {
      const input = model.inputCost;
      // Short prompts stay under any long-prompt tier.
      const usage = {
        promptTokens: 1_000,
        cacheReadInputTokens: 2_000,
        cacheCreationInputTokens: 3_000,
        cacheCreation1hInputTokens: 1_000,
      };
      const expected =
        (1_000 * input + 2_000 * model.cached_input! + 2_000 * input * 1.25 + 1_000 * input * 2) /
        PER_MILLION;
      expect(dollars(model, usage)).toBeCloseTo(expected, 12);
    },
  );

  it('counts cache reads and writes toward prompt length when choosing the tier', () => {
    const tier = tieredRow.inputTokenPricingTiers![0]!;
    const justUnder = tier.thresholdTokens - 1_000;
    const plain = dollars(tieredRow, { promptTokens: justUnder });
    expect(plain).toBeCloseTo((justUnder * tieredRow.inputCost) / PER_MILLION, 12);

    // The same uncached prompt plus 2,000 cached tokens crosses the threshold, so the whole
    // request, the cached tokens included, is billed at the tier's rates.
    const crossed = dollars(tieredRow, {
      promptTokens: justUnder,
      cacheReadInputTokens: 1_000,
      cacheCreationInputTokens: 1_000,
      cacheCreation1hInputTokens: 1_000,
    });
    const expected =
      (justUnder * tier.inputCost + 1_000 * tier.cached_input! + 1_000 * tier.cached_write_1h!) /
      PER_MILLION;
    expect(crossed).toBeCloseTo(expected, 12);
  });
});

describe('Gemini cache writes', () => {
  const billed = listCanonicalModels().filter(
    (model) => model.provider === 'google' && model.cached_write !== undefined,
  );

  it.each(billed.map((model) => [model.id, model] as const))(
    '%s bills the written part of the prompt at its write rate, inside the prompt count',
    (_id, model) => {
      const cost = LLMCostCalculator.calculateCostDollars('google', model.id, {
        promptTokens: 10_000,
        completionTokens: 0,
        totalTokens: 10_000,
        cacheReadInputTokens: 6_000,
        cacheCreationInputTokens: 4_000,
      });
      expect(cost).toBeCloseTo(
        (6_000 * model.cached_input! + 4_000 * model.cached_write!) / PER_MILLION,
        12,
      );
    },
  );
});
