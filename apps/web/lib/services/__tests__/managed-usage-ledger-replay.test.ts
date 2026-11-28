import { describe, expect, it, vi } from 'vitest';
import { listCanonicalModels, type ModelMetadata } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
  observedListLedgerMicrousd,
  priceServerToolUsage,
  type ObservedProviderUsage,
} from '@/lib/services/managed-usage-accounting-service';

function catalogModel(description: string, predicate: (model: ModelMetadata) => boolean) {
  const model = listCanonicalModels().find(predicate);
  if (!model) throw new Error(`The catalogue has no ${description}`);
  return model;
}

const OPENAI_CACHE_WRITE_MODEL = catalogModel(
  'OpenAI model with a cache-write price and a long-prompt tier',
  (model) =>
    model.provider === 'openai' &&
    model.cached_write !== undefined &&
    model.cached_input !== undefined &&
    (model.inputTokenPricingTiers?.length ?? 0) > 0,
);
const ANTHROPIC_ONE_HOUR_MODEL = catalogModel(
  'Anthropic model with both cache-write classes and no long-prompt tier',
  (model) =>
    model.provider === 'anthropic' &&
    model.cached_write !== undefined &&
    model.cached_write_1h !== undefined &&
    (model.inputTokenPricingTiers?.length ?? 0) === 0,
);
const ANTHROPIC_TIERED_MODEL = catalogModel(
  'Anthropic model priced by prompt length',
  (model) => model.provider === 'anthropic' && (model.inputTokenPricingTiers?.length ?? 0) > 0,
);

interface ReportedCall {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cacheWrite1hTokens: number;
  reasoningTokens: number;
}

function observe(model: ModelMetadata, calls: ReportedCall[]): ObservedProviderUsage {
  const usage = createObservedProviderUsage();
  for (const call of calls) {
    accumulateObservedProviderUsage(
      usage,
      { ...call, tokenSource: 'provider_reported' },
      { provider: model.provider, model: model.id },
    );
  }
  return usage;
}

function settle(model: ModelMetadata, usage: ObservedProviderUsage): number {
  const pricing = { provider: model.provider, model: model.id };
  return (
    observedListLedgerMicrousd(usage, pricing) +
    priceServerToolUsage({
      provider: model.provider,
      webSearchRequests: usage.webSearchRequests,
      webFetchRequests: usage.webFetchRequests,
      hostedCodeExecution: usage.hostedCodeExecution,
    }).chargeMicrousd
  );
}

const OPENAI_WORK_TASK_CALLS: ReportedCall[] = [
  {
    inputTokens: 2526,
    outputTokens: 69,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    cacheWrite1hTokens: 0,
    reasoningTokens: 24,
  },
  {
    inputTokens: 5882,
    outputTokens: 116,
    cacheReadTokens: 0,
    cacheWriteTokens: 3523,
    cacheWrite1hTokens: 0,
    reasoningTokens: 82,
  },
  {
    inputTokens: 5928,
    outputTokens: 45,
    cacheReadTokens: 3652,
    cacheWriteTokens: 46,
    cacheWrite1hTokens: 0,
    reasoningTokens: 0,
  },
];

const ANTHROPIC_WORK_TASK_CALLS: ReportedCall[] = [
  {
    inputTokens: 1512,
    outputTokens: 144,
    cacheReadTokens: 0,
    cacheWriteTokens: 2142,
    cacheWrite1hTokens: 0,
    reasoningTokens: 0,
  },
  {
    inputTokens: 217,
    outputTokens: 240,
    cacheReadTokens: 0,
    cacheWriteTokens: 11_286,
    cacheWrite1hTokens: 9_869,
    reasoningTokens: 0,
  },
  {
    inputTokens: 2,
    outputTokens: 243,
    cacheReadTokens: 11_286,
    cacheWriteTokens: 492,
    cacheWrite1hTokens: 0,
    reasoningTokens: 38,
  },
];

describe('a managed turn settles what the provider reported, priced from the catalogue', () => {
  it('bills OpenAI cached reads and cache writes at their own rates, inside the reported input', () => {
    const model = OPENAI_CACHE_WRITE_MODEL;
    const expected = OPENAI_WORK_TASK_CALLS.reduce(
      (sum, call) =>
        sum +
        Math.ceil(
          (call.inputTokens - call.cacheReadTokens - call.cacheWriteTokens) * model.inputCost +
            call.cacheReadTokens * (model.cached_input ?? 0) +
            call.cacheWriteTokens * (model.cached_write ?? 0) +
            call.outputTokens * model.outputCost,
        ),
      0,
    );

    expect(settle(model, observe(model, OPENAI_WORK_TASK_CALLS))).toBe(expected);
  });

  it('bills OpenAI reasoning tokens once, as part of the reported output', () => {
    const model = OPENAI_CACHE_WRITE_MODEL;
    const call = {
      inputTokens: 1000,
      outputTokens: 500,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
    };

    expect(settle(model, observe(model, [{ ...call, reasoningTokens: 400 }]))).toBe(
      settle(model, observe(model, [{ ...call, reasoningTokens: 0 }])),
    );
    expect(settle(model, observe(model, [{ ...call, reasoningTokens: 400 }]))).toBe(
      Math.ceil(1000 * model.inputCost + 500 * model.outputCost),
    );
  });

  it('bills the whole OpenAI request at the long-prompt price once its input passes the line', () => {
    const model = OPENAI_CACHE_WRITE_MODEL;
    const tier = model.inputTokenPricingTiers?.[0];
    if (!tier) throw new Error('the long-prompt tier is missing');
    const call: ReportedCall = {
      inputTokens: tier.thresholdTokens + 1,
      outputTokens: 100,
      cacheReadTokens: 200_000,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 0,
    };
    const longPrompt =
      (call.inputTokens - call.cacheReadTokens) * tier.inputCost +
      call.cacheReadTokens * (tier.cached_input ?? 0) +
      call.outputTokens * tier.outputCost;

    expect(Math.abs(settle(model, observe(model, [call])) - longPrompt)).toBeLessThanOrEqual(1);
  });

  it('bills Anthropic cache reads and both write classes on top of the reported input', () => {
    const model = ANTHROPIC_ONE_HOUR_MODEL;
    const expected = ANTHROPIC_WORK_TASK_CALLS.reduce(
      (sum, call) =>
        sum +
        Math.ceil(
          call.inputTokens * model.inputCost +
            call.cacheReadTokens * (model.cached_input ?? 0) +
            (call.cacheWriteTokens - call.cacheWrite1hTokens) * (model.cached_write ?? 0) +
            call.cacheWrite1hTokens * (model.cached_write_1h ?? 0) +
            call.outputTokens * model.outputCost,
        ),
      0,
    );

    expect(settle(model, observe(model, ANTHROPIC_WORK_TASK_CALLS))).toBe(expected);
  });

  it('counts cache tokens toward the Anthropic long-prompt line and prices the whole request on it', () => {
    const model = ANTHROPIC_TIERED_MODEL;
    const tier = model.inputTokenPricingTiers?.[0];
    if (!tier) throw new Error('the long-prompt tier is missing');
    const call: ReportedCall = {
      inputTokens: 1_000,
      outputTokens: 200,
      cacheReadTokens: tier.thresholdTokens,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 0,
    };
    const settled = settle(model, observe(model, [call]));
    const longPrompt =
      call.inputTokens * tier.inputCost +
      call.cacheReadTokens * (tier.cached_input ?? 0) +
      call.outputTokens * tier.outputCost;
    const shortPrompt =
      call.inputTokens * model.inputCost +
      call.cacheReadTokens * (model.cached_input ?? 0) +
      call.outputTokens * model.outputCost;

    expect(Math.abs(settled - longPrompt)).toBeLessThanOrEqual(1);
    expect(settled).toBeGreaterThan(shortPrompt);
  });

  it('adds the per-search price for each hosted web search', () => {
    const model = ANTHROPIC_ONE_HOUR_MODEL;
    const call: ReportedCall = {
      inputTokens: 100,
      outputTokens: 10,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 0,
    };
    const plain = observe(model, [call]);
    const searched = observe(model, [call]);
    searched.webSearchRequests = 2;

    expect(settle(model, searched) - settle(model, plain)).toBe(
      priceServerToolUsage({ provider: model.provider, webSearchRequests: 2 }).chargeMicrousd,
    );
    expect(
      priceServerToolUsage({ provider: model.provider, webSearchRequests: 2 }).providerMicrousd,
    ).toBe(priceServerToolUsage({ provider: model.provider, webSearchRequests: 2 }).chargeMicrousd);
  });
});
