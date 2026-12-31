import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { getRoutePricingForModel } from '@agiworkforce/model-registry';
import { listCanonicalModels } from '@agiworkforce/types';

import { resolveRetailCostCents } from '../cogs-ledger-service';
import {
  isCacheTokensDisjointFromInput,
  isReasoningTokensDisjointFromOutput,
  LLMCostCalculator,
} from '../llm-cost-calculator';
import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
  observedListLedgerMicrousd,
} from '../managed-usage-accounting-service';

/**
 * The customer pays the maker's list price whichever route answered, but the
 * counts arrive in the convention of the provider that served the call. Each
 * case is one model of the catalog, served once by its maker and once by a
 * route that counts differently, for the same work.
 */
type Counts = (provider: string) => boolean;

function servedElsewhere(counts: Counts, makerSeparate: boolean) {
  const cases = listCanonicalModels()
    .filter((model) => counts(model.provider) === makerSeparate && (model.outputCost ?? 0) > 0)
    .flatMap((model) =>
      (getRoutePricingForModel(model.id) ?? [])
        .filter((sheet) => counts(sheet.provider) !== makerSeparate)
        .map((sheet) => ({ model: model.id, maker: model.provider, servedBy: sheet.provider })),
    );
  if (cases.length === 0) {
    throw new Error('The catalog has no model served by a route that counts differently');
  }
  return cases;
}

const CACHE_BESIDE_AT_MAKER = servedElsewhere(isCacheTokensDisjointFromInput, true);
const CACHE_INSIDE_AT_MAKER = servedElsewhere(isCacheTokensDisjointFromInput, false);
const REASONING_BESIDE_AT_MAKER = servedElsewhere(isReasoningTokensDisjointFromOutput, true);

function charged(
  provider: string,
  model: string,
  usage: Parameters<typeof accumulateObservedProviderUsage>[1],
): number {
  const observed = createObservedProviderUsage();
  accumulateObservedProviderUsage(observed, usage, { provider, model });
  return observedListLedgerMicrousd(observed, { provider, model });
}

const OUTPUT = 1_000;
const TOTAL_PROMPT = 100_000;
const READ = 80_000;
const WRITTEN = 10_000;
const FRESH = TOTAL_PROMPT - READ - WRITTEN;
const CACHE = { cacheReadTokens: READ, cacheWriteTokens: WRITTEN, outputTokens: OUTPUT };

describe('list price of usage counted by the route that served it', () => {
  it.each(CACHE_BESIDE_AT_MAKER)(
    'charges a cached prompt once when a gateway counts it inside the prompt: $model through $servedBy',
    ({ model, maker, servedBy }) => {
      const direct = charged(maker, model, { ...CACHE, inputTokens: FRESH });
      const viaGateway = charged(servedBy, model, { ...CACHE, inputTokens: TOTAL_PROMPT });

      expect(direct).toBeGreaterThan(0);
      expect(viaGateway).toBe(direct);
    },
  );

  it.each(CACHE_INSIDE_AT_MAKER)(
    'charges the uncached prompt in full when the route counts the cache beside it: $model through $servedBy',
    ({ model, maker, servedBy }) => {
      const direct = charged(maker, model, { ...CACHE, inputTokens: TOTAL_PROMPT });
      const viaRoute = charged(servedBy, model, { ...CACHE, inputTokens: FRESH });

      expect(direct).toBeGreaterThan(0);
      expect(viaRoute).toBe(direct);
    },
  );

  it.each(REASONING_BESIDE_AT_MAKER)(
    'charges reasoning once when a gateway counts it inside the output: $model through $servedBy',
    ({ model, maker, servedBy }) => {
      const inputTokens = 1_000;

      const direct = charged(maker, model, {
        inputTokens,
        outputTokens: 2_000,
        reasoningTokens: 5_000,
      });
      const viaGateway = charged(servedBy, model, {
        inputTokens,
        outputTokens: 7_000,
        reasoningTokens: 5_000,
      });

      expect(direct).toBeGreaterThan(0);
      expect(viaGateway).toBe(direct);
    },
  );

  it.each(CACHE_BESIDE_AT_MAKER)(
    'records the same list price beside the cost row: $model through $servedBy',
    ({ model, maker, servedBy }) => {
      const million = { cacheReadTokens: 900_000, outputTokens: OUTPUT };
      const retail = (provider: string, inputTokens: number) =>
        resolveRetailCostCents({
          capability: 'chat',
          provider,
          model,
          usage: { ...million, inputTokens },
        });
      const retailOfCalls = (provider: string, inputTokens: number) =>
        resolveRetailCostCents({
          capability: 'chat',
          provider,
          model,
          usage: { providerCallObservations: [{ ...million, inputTokens, provider, model }] },
        });

      expect(retail(servedBy, 1_000_000)).toBe(retail(maker, 100_000));
      expect(retailOfCalls(servedBy, 1_000_000)).toBe(retailOfCalls(maker, 100_000));
    },
  );

  it.each(REASONING_BESIDE_AT_MAKER)(
    'records reasoning in the list price beside the cost row: $model through $servedBy',
    ({ model, maker, servedBy }) => {
      const retail = (provider: string, outputTokens: number) =>
        resolveRetailCostCents({
          capability: 'chat',
          provider,
          model,
          usage: { inputTokens: 1_000, outputTokens, reasoningTokens: 500_000 },
        });

      expect(retail(maker, 200_000)).toBe(retail(servedBy, 700_000));
    },
  );

  it.each(CACHE_BESIDE_AT_MAKER)(
    'prices the prompt the audit reported at its uncached, cached and output rates: $model through $servedBy',
    ({ model, maker, servedBy }) => {
      const list = LLMCostCalculator.listPriceRoute(model)!;
      const rates = LLMCostCalculator.getPricing(
        maker,
        model,
        undefined,
        TOTAL_PROMPT,
        list.routeId,
      );
      const expected = Math.ceil(
        Math.round(
          (10_000 * rates.inputCostPer1MTokens +
            90_000 * rates.cachedInputCostPer1MTokens! +
            OUTPUT * rates.outputCostPer1MTokens) *
            1_000,
        ) / 1_000,
      );

      expect(
        charged(servedBy, model, {
          inputTokens: TOTAL_PROMPT,
          cacheReadTokens: 90_000,
          outputTokens: OUTPUT,
        }),
      ).toBe(expected);
    },
  );
});
