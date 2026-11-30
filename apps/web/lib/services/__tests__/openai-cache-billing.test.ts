import { describe, expect, it } from 'vitest';
import { translateOpenAIResponsesStream } from '@agiworkforce/providers-openai';
import { getModelMetadataById, listCanonicalModels, type StreamChunk } from '@agiworkforce/types';
import {
  createUsageAccumulator,
  ingestUsageChunk,
} from '@/app/api/llm/v1/chat/completions/lib/adapter-usage';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';

/**
 * The provider usage of one OpenAI Responses call, priced the way the chat
 * route prices it: the stream translator, then the usage accumulator, then the
 * cost calculator. OpenAI counts cache reads and writes inside `input_tokens`,
 * so ordinary input is what remains after both.
 */
const MODELS = listCanonicalModels().filter(
  (model) => model.provider === 'openai' && model.cachePolicy?.explicitBreakpoints === true,
);

async function* events(usage: Record<string, unknown>): AsyncIterable<unknown> {
  yield { type: 'response.completed', response: { id: 'resp_1', status: 'completed', usage } };
}

async function priced(modelId: string, usage: Record<string, unknown>): Promise<number> {
  const acc = createUsageAccumulator();
  for await (const chunk of translateOpenAIResponsesStream(
    events(usage) as Parameters<typeof translateOpenAIResponsesStream>[0],
  )) {
    ingestUsageChunk(acc, chunk as StreamChunk);
  }
  return LLMCostCalculator.calculateCostDollars(
    'openai',
    modelId,
    {
      promptTokens: acc.inputTokens,
      completionTokens: acc.outputTokens,
      totalTokens: acc.inputTokens + acc.outputTokens,
      ...(acc.cacheReadInputTokens ? { cacheReadInputTokens: acc.cacheReadInputTokens } : {}),
      ...(acc.cacheCreationInputTokens
        ? { cacheCreationInputTokens: acc.cacheCreationInputTokens }
        : {}),
    },
    new Date('2026-11-29T12:00:00Z'),
    `openai/${modelId}`,
  );
}

describe('OpenAI prompt cache billing', () => {
  it('has models to check', () => {
    expect(MODELS.length).toBeGreaterThan(0);
  });

  it.each(MODELS.map((model) => [model.id] as const))(
    '%s: reads at the read rate, 30-minute writes at the write rate, the rest at the input rate',
    async (modelId) => {
      const model = getModelMetadataById(modelId)!;
      const usage = {
        input_tokens: 12_000,
        output_tokens: 100,
        input_tokens_details: {
          cached_tokens: 4_000,
          cache_write_tokens: 7_000,
          cache_write_tokens_details: { ttl_30m_tokens: 7_000, ttl_12h_tokens: 0 },
        },
      };
      const expected =
        (1_000 * model.inputCost +
          4_000 * model.cached_input! +
          7_000 * model.cached_write! +
          100 * model.outputCost) /
        1_000_000;

      expect(await priced(modelId, usage)).toBeCloseTo(expected, 12);
    },
  );
});
