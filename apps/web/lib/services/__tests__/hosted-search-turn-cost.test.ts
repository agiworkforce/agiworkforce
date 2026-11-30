import { beforeEach, describe, expect, it, vi } from 'vitest';
import { translateGeminiStream } from '@agiworkforce/providers-google';
import { translateOpenAIResponsesStream } from '@agiworkforce/providers-openai';
import { listCanonicalModels, resolveFeatureRate, type StreamChunk } from '@agiworkforce/types';

type RequestServiceModule = typeof import('@/lib/services/managed-usage-request-service');

const finalize = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<RequestServiceModule>()),
  finalizeManagedUsageRequest: finalize,
}));

import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
  finalizeObservedManagedUsage,
  observedProviderUsageLedgerMicrousd,
} from '@/lib/services/managed-usage-accounting-service';

/**
 * E2E-95. A deep research turn on OpenAI runs its searches inside the
 * provider's own turn (web_search_call items in the Responses output). The
 * turn's single cost row must carry what those searches cost: N calls at the
 * rate card's documented per-call price on top of the tokens, with the count
 * and the search cost in its metadata. A recorded Responses completion is fed
 * through the stream translator and the usage accumulation the tool loop
 * uses, then through the settlement's pricing.
 */
const MODEL = listCanonicalModels().find((model) => model.provider === 'openai')!.id;
const SEARCHES = 7;

function searchCall(index: number) {
  return {
    type: 'web_search_call',
    id: `ws_${index}`,
    status: 'completed',
    action: { type: 'search', query: `incentive query ${index}` },
  };
}

async function* recordedTurn(): AsyncIterable<unknown> {
  yield {
    type: 'response.completed',
    response: {
      id: 'resp_research_round',
      status: 'completed',
      output: [
        ...Array.from({ length: SEARCHES }, (_, index) => searchCall(index)),
        // An open-page action is not a search and is not priced as one.
        {
          type: 'web_search_call',
          id: 'ws_open',
          status: 'completed',
          action: { type: 'open_page', url: 'https://example.test/' },
        },
        // A failed search is not billed.
        { ...searchCall(99), status: 'failed' },
        {
          type: 'message',
          id: 'msg_1',
          role: 'assistant',
          content: [{ type: 'output_text', text: 'Notes.', annotations: [] }],
        },
      ],
      usage: {
        input_tokens: 70_000,
        output_tokens: 4_000,
        input_tokens_details: { cached_tokens: 0 },
      },
    },
  };
}

beforeEach(() => {
  finalize.mockReset();
  finalize.mockResolvedValue({
    requestStatus: 'completed',
    operationResult: 'finalized',
    settlementStatus: 'succeeded',
    actualCostMicrousd: 0,
    actualCostCents: 0,
  });
});

describe('hosted search inside a research turn (E2E-95)', () => {
  it("prices every search call into the turn's provider cost and names them in its metadata", async () => {
    const usage = createObservedProviderUsage();
    const pricing = { provider: 'openai', model: MODEL };
    for await (const chunk of translateOpenAIResponsesStream(
      recordedTurn() as Parameters<typeof translateOpenAIResponsesStream>[0],
    )) {
      const typed = chunk as StreamChunk;
      if (typed.type === 'usage') accumulateObservedProviderUsage(usage, typed, pricing);
    }
    expect(usage.webSearchRequests).toBe(SEARCHES);

    await finalizeObservedManagedUsage({
      reservation: {
        db: {} as never,
        userId: 'user-research',
        idempotencyKey: 'agi.chat.web.send.research-turn',
        requestHash: 'f'.repeat(64),
        leaseToken: 'lease',
        estimatedCostMicrousd: 2_000_000,
        estimatedCostCents: 200,
      },
      provider: 'openai',
      model: MODEL,
      usage,
      reason: 'research_completed',
    });

    const perCall = resolveFeatureRate('web_search_openai').providerCogsMicrousd!;
    expect(perCall).toBeGreaterThan(0);
    const tokens = observedProviderUsageLedgerMicrousd(usage, pricing);
    const settled = finalize.mock.calls[0]![0] as {
      providerCostMicrousd: number;
      usage: Record<string, unknown>;
    };
    expect(settled.providerCostMicrousd).toBe(tokens + SEARCHES * perCall);
    expect(settled.usage).toMatchObject({
      searchCalls: SEARCHES,
      searchCostMicrousd: SEARCHES * perCall,
    });
  });

  it('prices Gemini grounding queries the same way, once per distinct query', async () => {
    const google = listCanonicalModels().find((model) => model.provider === 'google')!.id;
    const queries = ['colorado solar rebate 2027', 'denver battery incentive', 'itc 2027 rate'];
    // Recorded shape of a streamed grounded answer: the metadata repeats on
    // the last chunk, and only the three distinct queries were run.
    async function* recordedGemini(): AsyncIterable<unknown> {
      yield {
        candidates: [
          {
            content: { role: 'model', parts: [{ text: 'Colorado offers ' }] },
            groundingMetadata: { webSearchQueries: queries.slice(0, 2) },
          },
        ],
      };
      yield {
        candidates: [
          {
            content: { role: 'model', parts: [{ text: 'several incentives.' }] },
            finishReason: 'STOP',
            groundingMetadata: {
              webSearchQueries: queries,
              groundingChunks: [{ web: { uri: 'https://example.test/rebate', title: 'Rebate' } }],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 20_000, candidatesTokenCount: 1_500 },
      };
    }
    const usage = createObservedProviderUsage();
    const pricing = { provider: 'google', model: google };
    for await (const chunk of translateGeminiStream(
      recordedGemini() as Parameters<typeof translateGeminiStream>[0],
    )) {
      const typed = chunk as StreamChunk;
      if (typed.type === 'usage') accumulateObservedProviderUsage(usage, typed, pricing);
    }
    expect(usage.webSearchRequests).toBe(queries.length);

    await finalizeObservedManagedUsage({
      reservation: {
        db: {} as never,
        userId: 'user-research',
        idempotencyKey: 'agi.chat.web.send.research-gemini',
        requestHash: 'e'.repeat(64),
        leaseToken: 'lease',
        estimatedCostMicrousd: 2_000_000,
        estimatedCostCents: 200,
      },
      provider: 'google',
      model: google,
      usage,
      reason: 'research_completed',
    });

    const perCall = resolveFeatureRate('web_search_grounding').providerCogsMicrousd!;
    expect(perCall).toBeGreaterThan(0);
    const settled = finalize.mock.calls[0]![0] as {
      providerCostMicrousd: number;
      actualCostMicrousd: number;
      usage: Record<string, unknown>;
    };
    expect(settled.providerCostMicrousd).toBe(
      observedProviderUsageLedgerMicrousd(usage, pricing) + queries.length * perCall,
    );
    expect(settled.usage).toMatchObject({
      searchCalls: queries.length,
      searchCostMicrousd: queries.length * perCall,
    });
  });
});
