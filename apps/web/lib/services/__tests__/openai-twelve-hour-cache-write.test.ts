import { describe, expect, it, vi } from 'vitest';
import { translateOpenAIResponsesStream } from '@agiworkforce/providers-openai';
import { getModelMetadataById, listCanonicalModels, type StreamChunk } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import {
  createUsageAccumulator,
  ingestUsageChunk,
} from '@/app/api/llm/v1/chat/completions/lib/adapter-usage';
import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
  observedProviderUsageLedgerMicrousd,
} from '@/lib/services/managed-usage-accounting-service';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';

/**
 * OpenAI bills a 12-hour cache write at 2.5x the input rate and a 30-minute
 * one at 1.25x. A recorded Responses completion that wrote both is carried
 * from the stream translator through each accumulator a turn settles from
 * (the tool loop's observed usage and the plain chat accumulator) to the
 * price; neither may bill the 12-hour writes at the 30-minute rate.
 */
const MODELS = listCanonicalModels().filter(
  (model) => model.provider === 'openai' && model.cached_write_12h !== undefined,
);
const AT = new Date('2026-11-30T12:00:00Z');

async function* recordedCompletion(): AsyncIterable<unknown> {
  yield {
    type: 'response.completed',
    response: {
      id: 'resp_cache_12h',
      status: 'completed',
      usage: {
        input_tokens: 20_000,
        output_tokens: 500,
        input_tokens_details: {
          cached_tokens: 4_000,
          cache_write_tokens: 10_000,
          cache_write_tokens_details: { ttl_30m_tokens: 3_000, ttl_12h_tokens: 7_000 },
        },
      },
    },
  };
}

type UsageChunk = Extract<StreamChunk, { type: 'usage' }>;

async function usageChunk(): Promise<UsageChunk> {
  for await (const chunk of translateOpenAIResponsesStream(
    recordedCompletion() as Parameters<typeof translateOpenAIResponsesStream>[0],
  )) {
    const typed = chunk as StreamChunk;
    if (typed.type === 'usage') return typed;
  }
  throw new Error('the recorded completion carried no usage');
}

function expectedDollars(modelId: string): number {
  const model = getModelMetadataById(modelId)!;
  // OpenAI counts reads and writes inside input_tokens.
  return (
    (6_000 * model.inputCost +
      4_000 * model.cached_input! +
      3_000 * model.cached_write! +
      7_000 * model.cached_write_12h! +
      500 * model.outputCost) /
    1_000_000
  );
}

describe('OpenAI 12-hour cache writes, end to end', () => {
  it('has models that declare a 12-hour write rate at 2.5x input', () => {
    expect(MODELS.length).toBeGreaterThan(0);
    for (const model of MODELS) {
      expect(model.cached_write_12h).toBeCloseTo(model.inputCost * 2.5, 10);
    }
  });

  it.each(MODELS.map((model) => [model.id] as const))(
    "%s: the tool loop's observed usage bills them at the 12-hour rate",
    async (modelId) => {
      const usage = createObservedProviderUsage();
      accumulateObservedProviderUsage(usage, await usageChunk(), {
        provider: 'openai',
        model: modelId,
      });
      expect(usage.cacheWrite12hTokens).toBe(7_000);
      const billed = observedProviderUsageLedgerMicrousd(usage, {
        provider: 'openai',
        model: modelId,
      });
      // The ledger rounds up to whole microUSD.
      expect(Math.abs(billed - expectedDollars(modelId) * 1_000_000)).toBeLessThanOrEqual(1);
    },
  );

  it.each(MODELS.map((model) => [model.id] as const))(
    '%s: the plain chat accumulator bills them at the 12-hour rate',
    async (modelId) => {
      const acc = createUsageAccumulator();
      ingestUsageChunk(acc, await usageChunk());
      expect(acc.cacheCreation12hInputTokens).toBe(7_000);
      const dollars = LLMCostCalculator.calculateCostDollars(
        'openai',
        modelId,
        {
          promptTokens: acc.inputTokens,
          completionTokens: acc.outputTokens,
          totalTokens: acc.inputTokens + acc.outputTokens,
          cacheReadInputTokens: acc.cacheReadInputTokens,
          cacheCreationInputTokens: acc.cacheCreationInputTokens,
          cacheCreation12hInputTokens: acc.cacheCreation12hInputTokens,
        },
        AT,
      );
      expect(dollars).toBeCloseTo(expectedDollars(modelId), 10);
    },
  );
});
