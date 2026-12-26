import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { recordSettledProviderCost } = vi.hoisted(() => ({
  recordSettledProviderCost: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/services/cogs-ledger-service', () => ({ recordSettledProviderCost }));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
const MICROUSD_PER_TOKEN = vi.hoisted(() => 10);
vi.mock('@/lib/services/llm-cost-calculator', () => ({
  normalizeProviderId: (provider: string | null | undefined) => provider?.toLowerCase() ?? null,
  LLMCostCalculator: {
    calculateCostMicrousd: vi.fn(
      (_p: string, _m: string, u: { promptTokens: number; completionTokens: number }) =>
        (u.promptTokens + u.completionTokens) * MICROUSD_PER_TOKEN,
    ),
  },
}));

import { FEATURE_RATE_CARD } from '@agiworkforce/types';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';

import { recordLiveVoiceBackendCost } from '../live-voice-backend-cost';

/**
 * `AGI-32`. A live voice session delegates to a backend responses model with
 * web search, which the provider bills separately from the per-minute session
 * rate. Nothing reported it, so every token that model spent on every voice
 * session ever held was missing from `cogs_summary()`.
 *
 * The counts come from the client that held the WebRTC session, so they are
 * untrusted: a hostile or broken client must not be able to write an arbitrary
 * number into the ledger or bill the customer a second time.
 */
const BASE = {
  userId: 'user_1',
  provider: 'openai',
  sessionId: 'sess_1',
  backendModel: 'backend-model-under-test',
};

function rowFor(call = 0): Record<string, unknown> {
  return recordSettledProviderCost.mock.calls[call]![0] as Record<string, unknown>;
}

describe('live voice backend cost', () => {
  beforeEach(() => recordSettledProviderCost.mockClear());

  it('records the backend model spend the session rate never covered', async () => {
    await recordLiveVoiceBackendCost({
      ...BASE,
      reported: { inputTokens: 1_000, outputTokens: 200 },
    });

    expect(recordSettledProviderCost).toHaveBeenCalledTimes(1);
    expect(rowFor()).toMatchObject({
      provider: 'openai',
      model: 'backend-model-under-test',
      providerEstimatedCostMicrousd: 1_200 * MICROUSD_PER_TOKEN,
      actualCostCents: ledgerCentsFromMicrousd(1_200 * MICROUSD_PER_TOKEN),
      taskOutcome: 'delivered',
    });
  });

  it('never bills the customer twice for a session they already pay per minute', async () => {
    await recordLiveVoiceBackendCost({ ...BASE, reported: { inputTokens: 10, outputTokens: 10 } });

    expect(rowFor()['customerCanonicalCents']).toBe(0);
  });

  it('keys the row on the session so a retried close cannot double count', async () => {
    await recordLiveVoiceBackendCost({ ...BASE, reported: { inputTokens: 10, outputTokens: 10 } });

    expect(rowFor()['sourceRef']).toBe('live_voice_backend:sess_1');
  });

  it('writes nothing when the session delegated nothing', async () => {
    await recordLiveVoiceBackendCost({ ...BASE, reported: {} });

    expect(recordSettledProviderCost).not.toHaveBeenCalled();
  });

  it('clamps a client that claims an impossible number of tokens', async () => {
    await recordLiveVoiceBackendCost({
      ...BASE,
      reported: { inputTokens: 9e15, outputTokens: 0 },
    });

    const usage = rowFor()['usage'] as Record<string, number>;
    expect(usage['promptTokens']).toBe(10_000_000);
  });

  it('ignores negative and non-finite claims rather than trusting them', async () => {
    await recordLiveVoiceBackendCost({
      ...BASE,
      reported: { inputTokens: -500, outputTokens: Number.NaN },
    });

    expect(recordSettledProviderCost).not.toHaveBeenCalled();
  });

  it('never reports more cached tokens than input tokens', async () => {
    await recordLiveVoiceBackendCost({
      ...BASE,
      reported: { inputTokens: 100, outputTokens: 10, cachedTokens: 5_000 },
    });

    const usage = rowFor()['usage'] as Record<string, number>;
    expect(usage['cachedTokens']).toBe(100);
  });

  it('prices the input the provider served from its cache as cached', async () => {
    await recordLiveVoiceBackendCost({
      ...BASE,
      reported: { inputTokens: 1_000, outputTokens: 10, cachedTokens: 900 },
    });

    expect(LLMCostCalculator.calculateCostMicrousd).toHaveBeenLastCalledWith(
      'openai',
      'backend-model-under-test',
      expect.objectContaining({ promptTokens: 1_000, cacheReadInputTokens: 900 }),
    );
  });

  it('carries the search count on the row without tagging it as a rate card unit', async () => {
    await recordLiveVoiceBackendCost({
      ...BASE,
      reported: { inputTokens: 100, outputTokens: 10, webSearchCalls: 3 },
    });

    const usage = rowFor()['usage'] as Record<string, unknown>;
    expect(usage['webSearchCalls']).toBe(3);
    expect(rowFor()['feature']).toBeUndefined();
  });

  it('prices the provider native search calls at the published rate card rate', async () => {
    await recordLiveVoiceBackendCost({
      ...BASE,
      reported: { inputTokens: 100, outputTokens: 0, webSearchCalls: 3 },
    });

    const searchMicrousd = 3 * (FEATURE_RATE_CARD.web_search_openai.providerCogsMicrousd ?? 0);
    expect(searchMicrousd).toBeGreaterThan(0);
    expect(rowFor()).toMatchObject({
      providerEstimatedCostMicrousd: 100 * MICROUSD_PER_TOKEN + searchMicrousd,
      customerCanonicalCents: 0,
    });
    expect((rowFor()['usage'] as Record<string, unknown>)['searchCostMicrousd']).toBe(
      searchMicrousd,
    );
  });

  it('prices and records the server-chosen backend even when the report names another model', async () => {
    const claimingCheaperModel = {
      model: 'a-cheaper-model',
      inputTokens: 10,
      outputTokens: 10,
    } as Parameters<typeof recordLiveVoiceBackendCost>[0]['reported'];

    await recordLiveVoiceBackendCost({ ...BASE, reported: claimingCheaperModel });

    expect(rowFor()['model']).toBe('backend-model-under-test');
    expect(LLMCostCalculator.calculateCostMicrousd).toHaveBeenLastCalledWith(
      'openai',
      'backend-model-under-test',
      expect.objectContaining({ promptTokens: 10, completionTokens: 10 }),
    );
  });

  it('marks the row as voice spend rather than an ordinary turn', async () => {
    await recordLiveVoiceBackendCost({ ...BASE, reported: { inputTokens: 10, outputTokens: 10 } });

    const usage = rowFor()['usage'] as Record<string, unknown>;
    expect(usage['delegatedFrom']).toBe('voice_live');
    expect(usage['sessionId']).toBe('sess_1');
  });

  it('does not throw when the ledger write fails, so the session still closes', async () => {
    recordSettledProviderCost.mockRejectedValueOnce(new Error('ledger down'));

    await expect(
      recordLiveVoiceBackendCost({ ...BASE, reported: { inputTokens: 10, outputTokens: 10 } }),
    ).resolves.toBeUndefined();
  });
});
