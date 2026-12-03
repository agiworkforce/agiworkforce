import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getMinimumRequiredTier,
  getModelPriceBand,
  listChatModels,
  resolveEffectiveModelPricing,
  resolveEffectiveModelPricingForInputTokens,
} from '../model-catalog';

// A promotion is a dated fact, so the catalog often runs none on a chat model. When it runs none,
// the cheapest servable chat model carries a steep promotion ending on 2027-01-01 for the length of
// this file, before anything here reads a price, so the rules below still have a case to check.
const STAND_IN_PROMOTION_ENDS = '2027-01-01T00:00:00Z';
const STAND_IN_PRICE_FACTOR = 100;
if (!listChatModels().some((model) => model.post_promo_prices && model.promo_expires_at)) {
  const standIn = listChatModels()
    .filter((model) => getMinimumRequiredTier(model.id) !== null && model.outputCost > 0)
    .sort(
      (left, right) => left.inputCost + left.outputCost - (right.inputCost + right.outputCost),
    )[0];
  if (standIn) {
    standIn.promo_expires_at = STAND_IN_PROMOTION_ENDS;
    standIn.post_promo_prices = {
      input: standIn.inputCost * STAND_IN_PRICE_FACTOR,
      output: standIn.outputCost * STAND_IN_PRICE_FACTOR,
      ...(standIn.cached_input !== undefined
        ? { cached_input: standIn.cached_input * STAND_IN_PRICE_FACTOR }
        : {}),
    };
  }
}

const promoModels = listChatModels().filter(
  (model) => model.post_promo_prices && model.promo_expires_at,
);

function atInstant(iso: string): void {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(iso));
}

function justBefore(expiresAt: string): Date {
  return new Date(Date.parse(expiresAt) - 1);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('a promotional price is replaced by the post-promotion price on the day it ends', () => {
  it('has promotions to check', () => {
    expect(promoModels.length).toBeGreaterThan(0);
  });

  it.each(promoModels.map((model) => [model.id, model] as const))(
    '%s prices at the promotion until its expiry instant and at the post-promotion rates from it',
    (_id, model) => {
      const expiresAt = model.promo_expires_at!;
      const after = resolveEffectiveModelPricing(model, new Date(expiresAt));
      const before = resolveEffectiveModelPricing(model, justBefore(expiresAt));
      expect(before.inputCost).toBe(model.inputCost);
      expect(before.outputCost).toBe(model.outputCost);
      expect(after.inputCost).toBe(model.post_promo_prices!.input ?? model.inputCost);
      expect(after.outputCost).toBe(model.post_promo_prices!.output ?? model.outputCost);
      expect(after.cached_input).toBe(model.post_promo_prices!.cached_input ?? model.cached_input);
      expect(
        resolveEffectiveModelPricingForInputTokens(model, new Date(expiresAt), 0).inputCost,
      ).toBe(after.inputCost);
    },
  );
});

describe('plan floors and price bands follow the price in force, and a running process does not keep yesterday', () => {
  it('moves the displayed price band of a model whose promotion ends, without a restart', () => {
    const rising = promoModels.filter(
      (model) =>
        resolveEffectiveModelPricing(model, new Date(model.promo_expires_at!)).outputCost >
        model.outputCost,
    );
    expect(rising.length).toBeGreaterThan(0);
    const moved = rising.filter((model) => {
      atInstant(new Date(Date.parse(model.promo_expires_at!) - 1000).toISOString());
      const before = getModelPriceBand(model.id);
      atInstant(model.promo_expires_at!);
      const after = getModelPriceBand(model.id);
      return before !== null && after !== null && after.filled > before.filled;
    });
    expect(moved.length).toBeGreaterThan(0);
  });

  it('moves no plan floor when a promotion ends, so no one gains or loses a model', () => {
    const floors = (iso: string) => {
      atInstant(iso);
      return Object.fromEntries(
        listChatModels().map((model) => [model.id, getMinimumRequiredTier(model.id)]),
      );
    };
    const today = floors('2026-11-28T12:00:00Z');
    expect(floors('2026-12-01T00:00:00Z')).toEqual(today);
    expect(floors('2027-01-01T00:00:00Z')).toEqual(today);
  });
});
