import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MICROUSD_PER_CREDIT, getModelsForProvider, isFlagshipModel } from '@agiworkforce/types';
type TypesModule = typeof import('@agiworkforce/types');
type ScanModule0 = typeof import('@/lib/services/free-trial-service');
type ScanModule1 = typeof import('@/lib/services/managed-usage-request-service');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  flagshipModels: new Set<string>(),
  begin: vi.fn(),
  settle: vi.fn(),
  reserve: vi.fn(),
  started: vi.fn(),
  finalize: vi.fn(),
}));

vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<TypesModule>();
  return {
    ...actual,
    isFlagshipModel: (modelId: string | null | undefined) =>
      Boolean(modelId && mocks.flagshipModels.has(modelId)) || actual.isFlagshipModel(modelId),
  };
});
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  beginFreeTrialRequest: mocks.begin,
  settleFreeTrialRequest: mocks.settle,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  reserveManagedUsageRequest: mocks.reserve,
  markManagedUsageProviderStarted: mocks.started,
  finalizeManagedUsageRequest: mocks.finalize,
}));

import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import {
  BACKGROUND_FAILURE_USAGE_UNKNOWN,
  reserveBackgroundUsage,
} from '../background-usage-lease';

// An ordinary (non-flagship) OpenAI text model. The provider default is a
// flagship since flagship status follows the minimum plan tier (5c75ce468f).
const MODEL = (() => {
  const id = getModelsForProvider('openai')
    .filter(
      (model) => ['chat', 'reasoning'].includes(model.modelType) && !isFlagshipModel(model.id),
    )
    .map((model) => model.id)
    .sort()[0];
  if (!id) throw new Error('The catalog has no ordinary OpenAI text model');
  return id;
})();
const DB = { query: vi.fn() };
const TITLE_USAGE = { promptTokens: 300, completionTokens: 20, totalTokens: 320 };
const ZERO_USAGE = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

const reservation = {
  db: DB,
  userId: 'user-1',
  idempotencyKey: 'title:conversation-1',
  requestHash: 'hash-1',
  leaseToken: 'lease-1',
  estimatedCostMicrousd: 10_000,
  estimatedCostCents: 1,
};

function lease(planTier: string, extra: { askedFor?: boolean } = {}) {
  return reserveBackgroundUsage({
    db: DB as never,
    userId: 'user-1',
    organizationId: null,
    planTier,
    idempotencyKey: 'title:conversation-1',
    requestHash: 'hash-1',
    provider: 'openai',
    model: MODEL,
    estimatedPromptTokens: 300,
    maxOutputTokens: 40,
    leaseSeconds: 60,
    quotaFeature: 'conversation_title',
    ...extra,
  });
}

beforeEach(() => {
  mocks.reserve.mockResolvedValue(reservation);
  mocks.started.mockResolvedValue(undefined);
  mocks.finalize.mockResolvedValue({ requestStatus: 'completed' });
  mocks.begin.mockResolvedValue({ ok: true, reservation: { id: 'free-reservation-1' } });
  mocks.settle.mockResolvedValue(undefined);
});

describe('reserveBackgroundUsage attribution', () => {
  it('settles a completed call against the chat it served, and a failed one too', async () => {
    const attribution = { workload: 'chat', sessionId: 'conversation-1' } as const;
    const background = await reserveBackgroundUsage({
      db: DB as never,
      userId: 'user-1',
      organizationId: null,
      planTier: 'max',
      idempotencyKey: 'title:conversation-1',
      requestHash: 'hash-1',
      provider: 'openai',
      model: MODEL,
      estimatedPromptTokens: 300,
      maxOutputTokens: 40,
      leaseSeconds: 60,
      attribution,
    });

    await background.completed({
      provider: 'openai',
      model: MODEL,
      usage: TITLE_USAGE,
      record: { type: 'conversation_title' },
    });
    await background.failed({ type: 'conversation_title' });

    expect(mocks.finalize).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ outcome: 'completed', attribution }),
    );
    expect(mocks.finalize).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ outcome: 'failed', attribution }),
    );
  });

  it('leaves the row unattributed when the caller names no chat', async () => {
    const background = await lease('max');
    await background.completed({
      provider: 'openai',
      model: MODEL,
      usage: TITLE_USAGE,
      record: {},
    });

    expect(mocks.finalize.mock.calls[0]?.[0]).not.toHaveProperty('attribution');
  });
});

describe('reserveBackgroundUsage on a paid plan', () => {
  it('asks the shared flagship definition about the model it calls', async () => {
    mocks.flagshipModels.add(MODEL);
    try {
      await lease('max');
    } finally {
      mocks.flagshipModels.delete(MODEL);
    }

    expect(mocks.reserve).toHaveBeenCalledWith(
      expect.objectContaining({ model: MODEL, isFlagship: true }),
    );
  });

  it('leaves a background call on an ordinary model out of the flagship share', async () => {
    await lease('premium');

    expect(mocks.reserve).toHaveBeenCalledWith(expect.objectContaining({ isFlagship: false }));
  });

  it('reserves the call against the plan windows for its quota feature', async () => {
    await lease('premium');

    expect(mocks.reserve).toHaveBeenCalledWith(
      expect.objectContaining({
        db: DB,
        userId: 'user-1',
        idempotencyKey: 'title:conversation-1',
        provider: 'openai',
        model: MODEL,
        planTier: 'premium',
        isFlagship: false,
        quotaFeature: 'conversation_title',
        estimatedCostCents: LLMCostCalculator.estimateCost('openai', MODEL, 300, 40),
      }),
    );
    expect(mocks.begin).not.toHaveBeenCalled();
  });

  it('bills a sub-cent call at what it cost, not a whole ledger cent', async () => {
    const usage = await lease('premium');

    await usage.providerStarted();
    await usage.completed({
      provider: 'openai',
      model: MODEL,
      usage: TITLE_USAGE,
      record: { reason: 'title_generated' },
    });

    const costMicrousd = LLMCostCalculator.calculateCostMicrousd('openai', MODEL, TITLE_USAGE);
    expect(costMicrousd).toBeGreaterThan(0);
    expect(costMicrousd).toBeLessThan(MICROUSD_PER_CREDIT * 2);
    expect(mocks.started).toHaveBeenCalledWith(reservation);
    expect(mocks.finalize).toHaveBeenCalledWith({
      ...reservation,
      outcome: 'completed',
      actualCostMicrousd: costMicrousd,
      usage: { reason: 'title_generated' },
    });
    expect(mocks.finalize.mock.calls[0]![0]).not.toHaveProperty('actualCostCents');
  });

  it('prices the route that served the call', async () => {
    const usage = await lease('premium');

    await usage.completed({
      provider: 'openai',
      model: MODEL,
      routeId: 'openai-direct',
      usage: TITLE_USAGE,
      record: {},
    });

    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        actualCostMicrousd: LLMCostCalculator.calculateCostMicrousd(
          'openai',
          MODEL,
          TITLE_USAGE,
          undefined,
          'openai-direct',
        ),
      }),
    );
  });

  it('releases a failed call at no charge', async () => {
    const usage = await lease('premium');

    await usage.failed({ reason: 'provider_error' });

    expect(mocks.finalize).toHaveBeenCalledWith({
      ...reservation,
      outcome: 'failed',
      actualCostCents: 0,
      usage: { reason: 'provider_error' },
    });
  });
});

describe('reserveBackgroundUsage on Free', () => {
  it('holds the estimated cost in microUSD against the Free windows', async () => {
    await lease('free');

    expect(mocks.begin).toHaveBeenCalledWith({
      userId: 'user-1',
      requestId: 'title:conversation-1',
      estimatedMicrousd: LLMCostCalculator.calculateCostMicrousd('openai', MODEL, {
        promptTokens: 300,
        completionTokens: 40,
        totalTokens: 340,
      }),
      leaseSeconds: 60,
      provider: 'openai',
      model: MODEL,
      feature: 'background',
    });
    expect(mocks.reserve).not.toHaveBeenCalled();
  });

  // BILLING-FREE-NETWORK-CAP-PARTIAL-01: background calls passed no network,
  // so the Free per-network cap never counted them.
  it('carries the request network to the Free hold, so the per-network cap counts the call', async () => {
    await reserveBackgroundUsage({
      db: DB as never,
      userId: 'user-1',
      organizationId: null,
      planTier: 'free',
      idempotencyKey: 'title:conversation-1',
      requestHash: 'hash-1',
      provider: 'openai',
      model: MODEL,
      estimatedPromptTokens: 300,
      maxOutputTokens: 40,
      leaseSeconds: 60,
      networkId: 'net6:2001:db8:1:2::/64',
    });

    expect(mocks.begin).toHaveBeenCalledWith(
      expect.objectContaining({ networkId: 'net6:2001:db8:1:2::/64', feature: 'background' }),
    );
  });

  it('says a busy Free program is busy, not that the account is out', async () => {
    mocks.begin.mockResolvedValue({
      ok: false,
      code: 'program_refused',
      reason: 'capacity_busy',
      resetAt: null,
      feature: 'background',
    });
    await expect(lease('free')).rejects.toMatchObject({
      status: 429,
      code: 'free_capacity_unavailable',
      retryAt: expect.any(String),
    });
  });

  it('refuses a call the Free windows cannot cover', async () => {
    mocks.begin.mockResolvedValue({ ok: false });

    const refused = lease('free');

    await expect(refused).rejects.toBeInstanceOf(ManagedUsageRequestError);
    await expect(refused).rejects.toMatchObject({
      status: 429,
      code: 'free_trial_token_budget_reached',
    });
  });

  it('settles the Free window at the token cost of the call', async () => {
    const usage = await lease('free');

    await usage.providerStarted();
    await usage.completed({ provider: 'openai', model: MODEL, usage: TITLE_USAGE, record: {} });

    expect(mocks.settle).toHaveBeenCalledWith({
      reservation: { id: 'free-reservation-1' },
      outcome: 'completed',
      provider: 'openai',
      model: MODEL,
      usage: TITLE_USAGE,
      cost: {
        tokenMicrousd: LLMCostCalculator.calculateCostMicrousd('openai', MODEL, TITLE_USAGE),
        toolMicrousd: 0,
      },
    });
    expect(mocks.started).not.toHaveBeenCalled();
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('releases the Free hold when the call fails', async () => {
    const usage = await lease('free');

    await usage.failed({ reason: 'provider_error' });

    expect(mocks.settle).toHaveBeenCalledWith({
      reservation: { id: 'free-reservation-1' },
      outcome: 'failed',
    });
  });
});

describe('reserveBackgroundUsage when a used answer cannot be kept', () => {
  const absorbed = {
    provider: 'openai',
    model: MODEL,
    usage: TITLE_USAGE,
    reason: 'empty_summary',
  };

  it('settles a paid lease at zero and records the provider spend as absorbed', async () => {
    const background = await lease('max');
    await background.failed({ type: 'summary' }, absorbed);

    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failed',
        actualCostCents: 0,
        absorbedProviderCostMicrousd: LLMCostCalculator.calculateCostMicrousd(
          'openai',
          MODEL,
          TITLE_USAGE,
        ),
        absorbedReason: 'empty_summary',
      }),
    );
  });

  it('settles a Free lease as failed, charging nothing and keeping the spend as absorbed', async () => {
    const background = await lease('free');
    await background.failed({ type: 'summary' }, absorbed);

    const settled = mocks.settle.mock.calls[0]?.[0];
    expect(settled).toMatchObject({
      outcome: 'failed',
      provider: 'openai',
      model: MODEL,
      usage: TITLE_USAGE,
      cost: { tokenMicrousd: 0, toolMicrousd: 0 },
    });
    expect(settled.cost.absorbedMicrousd).toBeGreaterThan(0);
  });

  it('settles a plain failure with no usage, as before', async () => {
    const background = await lease('free');
    await background.failed({ type: 'summary' });

    expect(mocks.settle).toHaveBeenCalledWith({
      reservation: { id: 'free-reservation-1' },
      outcome: 'failed',
    });
  });
});

// BILLING-BACKGROUND-FAILURE-COST-ROW-01: the owner chose that a call failing
// after the provider started is not charged and its provider cost is always
// recorded. Before, it settled at zero and wrote no cost row.
describe('reserveBackgroundUsage when the provider started and no usage came back', () => {
  const admissionMicrousd = () =>
    LLMCostCalculator.calculateCostMicrousd('openai', MODEL, {
      promptTokens: 300,
      completionTokens: 40,
      totalTokens: 340,
    });

  it('settles a paid call at zero and records its admission estimate as absorbed cost', async () => {
    const background = await lease('max');
    await background.providerStarted();
    await background.failed({ reason: 'stream_error' });

    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failed',
        // Nobody asked for the call, so the account's day never charges it.
        neverCharged: true,
        actualCostCents: 0,
        absorbedProviderCostMicrousd: admissionMicrousd(),
        absorbedReason: BACKGROUND_FAILURE_USAGE_UNKNOWN,
      }),
    );
    expect(admissionMicrousd()).toBeGreaterThan(0);
  });

  it('settles a Free call charging nothing and books the estimate on its cost row', async () => {
    const background = await lease('free');
    await background.providerStarted();
    await background.failed({ reason: 'stream_error' });

    expect(mocks.settle).toHaveBeenCalledWith({
      reservation: { id: 'free-reservation-1' },
      outcome: 'failed',
      neverCharged: true,
      provider: 'openai',
      model: MODEL,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: admissionMicrousd() },
    });
  });

  it('records nothing for a call that failed before the provider started', async () => {
    const background = await lease('max');
    await background.failed({ reason: 'route_refused' });

    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.not.objectContaining({ absorbedProviderCostMicrousd: expect.anything() }),
    );
  });

  // The provider returned an unusable answer that reported no usage: before, the
  // zero-usage absorbed branch settled at zero and booked nothing.
  it('books the admission estimate for a paid answer absorbed with no usage', async () => {
    const background = await lease('max');
    await background.providerStarted();
    await background.failed(
      { type: 'summary' },
      { provider: 'openai', model: MODEL, usage: ZERO_USAGE, reason: 'empty_summary' },
    );

    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failed',
        actualCostCents: 0,
        absorbedProviderCostMicrousd: admissionMicrousd(),
        absorbedReason: BACKGROUND_FAILURE_USAGE_UNKNOWN,
      }),
    );
  });

  it('books the admission estimate for a Free answer absorbed with no usage', async () => {
    const background = await lease('free');
    await background.failed(
      { type: 'summary' },
      { provider: 'openai', model: MODEL, usage: ZERO_USAGE, reason: 'empty_summary' },
    );

    expect(mocks.settle).toHaveBeenCalledWith({
      reservation: { id: 'free-reservation-1' },
      outcome: 'failed',
      neverCharged: true,
      provider: 'openai',
      model: MODEL,
      usage: ZERO_USAGE,
      cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: admissionMicrousd() },
    });
  });

  it('keeps the measured spend when the caller reports what the provider produced', async () => {
    const background = await lease('max');
    await background.providerStarted();
    await background.failed(
      { type: 'summary' },
      { provider: 'openai', model: MODEL, usage: TITLE_USAGE, reason: 'empty_summary' },
    );

    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        absorbedProviderCostMicrousd: LLMCostCalculator.calculateCostMicrousd(
          'openai',
          MODEL,
          TITLE_USAGE,
        ),
        absorbedReason: 'empty_summary',
      }),
    );
  });

  it('puts only a call the person asked for, with its use counted, under the day for uncharged turns', async () => {
    const counted = {
      provider: 'openai',
      model: MODEL,
      usage: TITLE_USAGE,
      reason: 'reply_unusable',
    };
    for (const [extra, absorbed, neverCharged] of [
      [{ askedFor: true }, counted, false],
      [{ askedFor: true }, { ...counted, neverCharged: true }, true],
      [{ askedFor: true }, undefined, true],
      [{}, counted, true],
    ] as const) {
      for (const [plan, settle] of [
        ['max', mocks.finalize],
        ['free', mocks.settle],
      ] as const) {
        settle.mockClear();
        const background = await lease(plan, extra);
        await background.providerStarted();
        await background.failed({ type: 'quick_write' }, absorbed);
        expect(settle).toHaveBeenCalledWith(expect.objectContaining({ neverCharged }));
      }
    }
  });
});

describe('reserveBackgroundUsage on Free with a repeated id', () => {
  it('answers a repeated id still running as in progress, not as a Free limit', async () => {
    mocks.begin.mockResolvedValue({
      ok: false,
      code: 'budget_reached',
      resetAt: null,
      repeated: 'in_progress',
    });

    await expect(lease('free')).rejects.toMatchObject({
      status: 409,
      code: 'idempotency_in_progress',
    });
  });

  it('answers a repeated id that already settled as a replay', async () => {
    mocks.begin.mockResolvedValue({
      ok: false,
      code: 'budget_reached',
      resetAt: null,
      repeated: 'settled',
    });

    await expect(lease('free')).rejects.toMatchObject({ status: 409, code: 'idempotency_replay' });
  });

  it('keeps the Free limit answer for a refusal that is not a repeated id', async () => {
    mocks.begin.mockResolvedValue({ ok: false, code: 'budget_reached', resetAt: null });

    await expect(lease('free')).rejects.toMatchObject({
      status: 429,
      code: 'free_trial_token_budget_reached',
    });
  });
});
