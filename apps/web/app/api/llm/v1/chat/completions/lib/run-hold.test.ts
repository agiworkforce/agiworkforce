import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDefaultModelFor, getModelMetadataById } from '@agiworkforce/types';

type ManagedUsageModule = typeof import('@/lib/services/managed-usage-request-service');

vi.mock('server-only', () => ({}));
const cover = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ManagedUsageModule>()),
  coverManagedUsageStep: cover,
}));

import { createObservedProviderUsage } from '@/lib/services/managed-usage-accounting-service';

import type { ProcessedRequest } from './request-processor';
import { coverSingleCall, createRunHold, fewerSearchesNotice } from './run-hold';

const MODEL = getModelMetadataById(getDefaultModelFor('premium', 'chat')!)!;
const spend = (inputTokens: number) => ({
  ...createObservedProviderUsage(),
  providerCalls: 1,
  inputTokens,
  outputTokens: 1_000,
});

function turn(heldMicrousd = 1): ProcessedRequest {
  return {
    provider: MODEL.provider,
    chatRequest: { model: MODEL.id },
    subscriptionTier: 'premium',
    isFlagshipRequest: false,
    managedUsage: { userId: 'user-1', estimatedCostMicrousd: heldMicrousd, estimatedCostCents: 1 },
    llmRequest: {
      model: MODEL.id,
      messages: [{ role: 'user', content: 'Compare the options.' }],
      max_tokens: 1_000,
      stream: true,
    },
  } as unknown as ProcessedRequest;
}

describe('what a run tells the ledger before each provider call', () => {
  beforeEach(() => {
    cover.mockReset().mockResolvedValue({ availableMicrousd: 1_000_000_000 });
  });

  it('is the spend of the whole run, not only what this process counted', async () => {
    const processed = turn();
    const usage = createObservedProviderUsage();
    const recordedUsage = vi.fn(async () => spend(500_000));
    const hold = createRunHold({ processed, usage, recordedUsage });
    await hold.readRecordedSpend();
    await hold.cover({ step: 7, serving: processed, request: processed.llmRequest });

    const alone = createRunHold({ processed, usage: spend(500_000) });
    await alone.cover({ step: 7, serving: processed, request: processed.llmRequest });
    const [carried, counted] = cover.mock.calls.map(([call]) => call);
    expect(carried.spentMicrousd).toBeGreaterThan(0);
    expect(carried).toEqual(counted);
  });

  it('adds what was counted after the last reading once', async () => {
    const processed = turn();
    const usage = spend(100_000);
    const hold = createRunHold({ processed, usage, recordedUsage: async () => spend(300_000) });
    await hold.readRecordedSpend();
    expect(hold.spent((counted) => counted.inputTokens)).toBe(300_000);
    usage.inputTokens += 50_000;
    expect(hold.spent((counted) => counted.inputTokens)).toBe(350_000);
  });

  it('asks again for a retry of the same call only when that one may cost more', async () => {
    const processed = turn();
    const hold = createRunHold({ processed, usage: createObservedProviderUsage() });
    const request = processed.llmRequest;
    await hold.cover({ step: 1, serving: processed, request });
    await hold.cover({ step: 1, serving: processed, request });
    expect(cover).toHaveBeenCalledTimes(1);
    await hold.cover({ step: 1, serving: processed, request: { ...request, max_tokens: 2_000 } });
    expect(cover).toHaveBeenCalledTimes(2);
    expect(cover.mock.calls[1]![0].expectedMicrousd).toBeGreaterThan(
      cover.mock.calls[0]![0].expectedMicrousd,
    );
  });

  it('keeps room for a call that has to follow', async () => {
    const processed = turn();
    const request = processed.llmRequest;
    const hold = createRunHold({ processed, usage: createObservedProviderUsage() });
    await hold.cover({ step: 1, serving: processed, request });
    await hold.cover({ step: 2, serving: processed, request, keepRoomFor: request });
    expect(cover.mock.calls[1]![0].expectedMicrousd).toBe(
      2 * cover.mock.calls[0]![0].expectedMicrousd,
    );
  });

  it('asks for an answer of one call only when it is expected to cost more than admission held', async () => {
    const enough = turn(100_000_000);
    await coverSingleCall(enough, enough);
    expect(cover).not.toHaveBeenCalled();
    const short = turn(1);
    await coverSingleCall(short, short);
    expect(cover).toHaveBeenCalledWith(
      expect.objectContaining({ operationKey: 'provider:1', spentMicrousd: 0 }),
    );
  });

  it('makes no trip for a first call that admission holds enough for, and one for the next', async () => {
    const processed = turn(100_000);
    const usage = createObservedProviderUsage();
    const hold = createRunHold({ processed, usage });
    const request = processed.llmRequest;
    await expect(hold.cover({ step: 1, serving: processed, request })).resolves.toBeNull();
    expect(cover).not.toHaveBeenCalled();
    Object.assign(usage, spend(500_000));
    await hold.cover({ step: 2, serving: processed, request });
    expect(cover).toHaveBeenCalledTimes(1);
  });

  it('asks a plan for no more room than its admission did, and credits for the whole call', async () => {
    const long = { ...turn().llmRequest, max_tokens: 50_000 };
    const plan = { ...turn(), estimatedCostMicrousd: 700 } as ProcessedRequest;
    const onCredits = { ...plan, creditFunded: true } as ProcessedRequest;
    for (const processed of [plan, onCredits]) {
      const hold = createRunHold({ processed, usage: createObservedProviderUsage() });
      await hold.cover({ step: 1, serving: processed, request: long, hasToFinish: true });
    }
    const [asPlan, asCredits] = cover.mock.calls.map(([call]) => call);
    expect(asPlan).toMatchObject({ minimumMicrousd: 700, hasToFinish: true });
    expect(asPlan.expectedMicrousd).toBeGreaterThan(700);
    expect(asCredits).toMatchObject({
      minimumMicrousd: asCredits.expectedMicrousd,
      hasToFinish: false,
    });
  });

  it('sends the searches the room pays for, and says how many those are', async () => {
    const short = turn(1);
    const serving = {
      ...short,
      provider: 'anthropic',
      llmRequest: {
        ...short.llmRequest,
        tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 5 }],
      },
    } as unknown as ProcessedRequest;
    cover.mockResolvedValue({ availableMicrousd: 1 });
    const sent = await coverSingleCall(short, serving);
    expect(sent.llmRequest.tools).toEqual([
      { type: 'web_search_20260209', name: 'web_search', max_uses: 1 },
    ]);
    expect(fewerSearchesNotice({ search: 1 }).detail).toContain('covers 1 more web search here');
    expect(fewerSearchesNotice({ search: 0 }).summary).toBe('No web search this time');
  });
});
