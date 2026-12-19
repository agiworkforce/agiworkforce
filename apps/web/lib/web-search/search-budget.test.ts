import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/services/cogs-ledger-service');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const countUserFeatureUnitsSince = vi.hoisted(() => vi.fn());
const recordSettledProviderCost = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  countUserFeatureUnitsSince,
  getOrganizationMonthToDateSpendCents: vi.fn(),
  recordSettledProviderCost,
}));

const settleCreditsDurably = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/credit-service', () => ({
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),

  CreditService: {
    settleCreditsDurably,
    generateIdempotencyKey: (userId: string, kind: string, ref: string) =>
      `${userId}:${kind}:${ref}`,
  },
  CreditSettlementUnavailableError: class extends Error {},
}));

const reserveManagedUsageRequest = vi.hoisted(() => vi.fn());
const finalizeManagedUsageRequest = vi.hoisted(() => vi.fn());
const markManagedUsageProviderStarted = vi.hoisted(() => vi.fn());
const TestManagedUsageRequestError = vi.hoisted(
  () =>
    class extends Error {
      constructor(
        message: string,
        readonly status: number,
        readonly code: string,
      ) {
        super(message);
      }
    },
);
vi.mock('@/lib/services/managed-usage-request-service', () => ({
  reserveManagedUsageRequest,
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest: (value: unknown) => JSON.stringify(value),
  estimateMicrousdOf: (source: { estimatedCostMicrousd?: number; estimatedCostCents: number }) =>
    source.estimatedCostMicrousd ?? source.estimatedCostCents * 10_000,
  markManagedUsageProviderStarted,
  ManagedUsageRequestError: TestManagedUsageRequestError,
}));

import {
  chargeMicrousdForProviderCost,
  getPlanFeatureCountLimits,
  resolveFeatureRate,
} from '@agiworkforce/types';
import {
  managedUsageCostSourceRef,
  resolveCogsCapability,
  resolveCogsUnits,
} from '@/lib/services/cogs-ledger-service';
import {
  INCLUDED_SEARCH_ADMISSION,
  readSearchAllowance,
  reserveSearchCharge,
  resolveSearchBudget,
  resolveSearchCallerKind,
  SEARCH_RATE_CARD_FEATURES,
  searchChargeIdempotencyKey,
  searchPaymentRoute,
  settleSearchCall,
  type SearchAdmission,
  type SearchCallSettlement,
} from './search-budget';

const db = {} as never;

const PERPLEXITY_PROVIDER_MICROUSD = resolveFeatureRate('web_search_perplexity')
  .providerCogsMicrousd as number;
const PERPLEXITY_CHARGE_MICROUSD = chargeMicrousdForProviderCost(PERPLEXITY_PROVIDER_MICROUSD);

const reserveInput = {
  userId: 'user-1',
  planTier: 'premium',
  requestId: 'req-1',
  callRef: 1,
  feature: 'web_search_perplexity',
  provider: 'perplexity',
  chargeMicrousd: PERPLEXITY_CHARGE_MICROUSD,
  db,
} as const;

function settlement(
  admission: SearchAdmission,
  overrides: Partial<SearchCallSettlement> = {},
): SearchCallSettlement {
  return {
    userId: 'user-1',
    admission,
    feature: 'web_search_perplexity',
    provider: 'perplexity',
    tool: 'perplexity_search',
    calls: 1,
    providerCostMicrousd: PERPLEXITY_PROVIDER_MICROUSD,
    charged: true,
    delivered: true,
    costRef: 'perplexity_search:turn-1:1',
    taskRef: 'turn-1',
    surface: 'cli',
    db,
    ...overrides,
  };
}

async function reservedAdmission(): Promise<Extract<SearchAdmission, { kind: 'reserved' }>> {
  const outcome = await reserveSearchCharge(reserveInput);
  if (outcome.outcome !== 'admitted' || outcome.admission.kind !== 'reserved') {
    throw new Error('expected a reservation');
  }
  return outcome.admission;
}

beforeEach(() => {
  countUserFeatureUnitsSince.mockReset();
  recordSettledProviderCost.mockReset();
  recordSettledProviderCost.mockResolvedValue(undefined);
  markManagedUsageProviderStarted.mockReset();
  markManagedUsageProviderStarted.mockResolvedValue(undefined);
  settleCreditsDurably.mockReset();
  settleCreditsDurably.mockResolvedValue({ status: 'succeeded', success: true, attempt_count: 1 });
  reserveManagedUsageRequest.mockReset();
  reserveManagedUsageRequest.mockImplementation(async (input: Record<string, unknown>) => ({
    db: input['db'],
    userId: input['userId'],
    idempotencyKey: input['idempotencyKey'],
    requestHash: input['requestHash'],
    leaseToken: 'lease-1',
    estimatedCostMicrousd: input['estimatedCostMicrousd'],
    estimatedCostCents: 1,
  }));
  finalizeManagedUsageRequest.mockReset();
  finalizeManagedUsageRequest.mockResolvedValue({
    requestStatus: 'completed',
    operationResult: 'finalized',
    settlementStatus: 'succeeded',
    actualCostMicrousd: 10_000,
    actualCostCents: 1,
  });
});

describe('resolveSearchCallerKind', () => {
  it('treats developer credentials as automated', () => {
    for (const surface of ['api', 'cli', 'vscode']) {
      expect(resolveSearchCallerKind({ surface })).toBe('automated');
    }
  });

  it('treats a person chatting on a product surface as interactive', () => {
    for (const surface of ['web', 'mobile', 'desktop', 'chrome']) {
      expect(resolveSearchCallerKind({ surface })).toBe('interactive');
    }
  });

  it('treats agi work, research and scheduled runs as automated whatever the surface', () => {
    expect(resolveSearchCallerKind({ surface: 'web', agiWork: true })).toBe('automated');
    expect(resolveSearchCallerKind({ surface: 'web', research: true })).toBe('automated');
    expect(resolveSearchCallerKind({ surface: 'web', scheduled: true })).toBe('automated');
  });
});

// Wednesday 2 December 2026, 15:30 UTC: the day began at 00:00 and the week on Monday 30 November.
const NOW = new Date('2026-12-02T15:30:00.000Z');
const DAY_START = '2026-12-02T00:00:00.000Z';
const WEEK_START = '2026-11-30T00:00:00.000Z';

function searchLimits(plan: string): { day: number; week: number } {
  const [day, week] = getPlanFeatureCountLimits(plan, 'web_search');
  return { day: day!.limit, week: week!.limit };
}

/** Answers each window's count by the window start the budget asks about. */
function countsByWindow(counts: { day: number; week: number }) {
  countUserFeatureUnitsSince.mockImplementation(
    async (_userId: string, _features: unknown, since: Date) =>
      since.toISOString() === DAY_START ? counts.day : counts.week,
  );
}

describe('plan search count', () => {
  it('counts only the searches it admits, so a provider-run search the model promotion pays for never spends it', async () => {
    countUserFeatureUnitsSince.mockResolvedValue(0);

    await readSearchAllowance({ userId: 'user-1', planTier: 'free', db, now: NOW });

    const [, features] = countUserFeatureUnitsSince.mock.calls.at(-1)!;
    expect(features).toEqual(SEARCH_RATE_CARD_FEATURES);
    expect(SEARCH_RATE_CARD_FEATURES).not.toContain('web_search_anthropic');
  });

  it('counts each window from 00:00 UTC on its first day', async () => {
    countUserFeatureUnitsSince.mockResolvedValue(0);
    await resolveSearchBudget({
      userId: 'user-1',
      planTier: 'free',
      callerKind: 'interactive',
      db,
      now: NOW,
    });
    expect(
      countUserFeatureUnitsSince.mock.calls.map((call) => (call[2] as Date).toISOString()),
    ).toEqual([DAY_START, WEEK_START]);
  });

  it('reports the Free allowance from the same count as admission, with the reset when it is used', async () => {
    const free = searchLimits('free');
    countsByWindow({ day: free.day - 1, week: free.day - 1 });
    await expect(
      readSearchAllowance({ userId: 'user-1', planTier: 'free', db, now: NOW }),
    ).resolves.toEqual({
      status: 'available',
      used: free.day - 1,
      limit: free.day,
      windowDays: 1,
    });
    countsByWindow({ day: free.day, week: free.day });
    await expect(
      readSearchAllowance({ userId: 'user-1', planTier: 'free', db, now: NOW }),
    ).resolves.toEqual({
      status: 'exhausted',
      used: free.day,
      limit: free.day,
      windowDays: 1,
      resetsAt: '2026-12-03T00:00:00.000Z',
    });
  });

  it('names the week when the weekly count is the one used up', async () => {
    const free = searchLimits('free');
    countsByWindow({ day: 0, week: free.week });
    await expect(
      readSearchAllowance({ userId: 'user-1', planTier: 'free', db, now: NOW }),
    ).resolves.toMatchObject({
      status: 'exhausted',
      limit: free.week,
      windowDays: 7,
      resetsAt: '2026-12-07T00:00:00.000Z',
    });
  });

  it('does not claim search is available when its count cannot be read', async () => {
    countUserFeatureUnitsSince.mockRejectedValue(new Error('ledger down'));
    await expect(
      readSearchAllowance({ userId: 'user-1', planTier: 'free', db, now: NOW }),
    ).resolves.toEqual({
      status: 'unknown',
      limit: searchLimits('free').day,
      windowDays: 1,
    });
  });

  it('keeps the Free composer check off paid accounts', async () => {
    await expect(
      readSearchAllowance({ userId: 'user-1', planTier: 'premium', db }),
    ).resolves.toEqual({
      status: 'paid',
    });
    expect(countUserFeatureUnitsSince).not.toHaveBeenCalled();
  });

  it('holds a Free search against the Free usage windows while the count has room', async () => {
    countsByWindow({ day: searchLimits('free').day - 1, week: 0 });
    const decision = await resolveSearchBudget({
      userId: 'user-1',
      planTier: 'free',
      callerKind: 'interactive',
      db,
      now: NOW,
    });
    expect(decision).toEqual({ outcome: 'free_windows' });
  });

  it('refuses a search whose count cannot be read, never running it uncounted', async () => {
    countUserFeatureUnitsSince.mockRejectedValue(new Error('ledger down'));
    for (const planTier of ['free', 'premium']) {
      const decision = await resolveSearchBudget({
        userId: 'user-1',
        planTier,
        callerKind: 'interactive',
        db,
        now: NOW,
      });
      expect(decision).toEqual({ outcome: 'blocked', reason: 'count_unavailable' });
    }
  });

  it.each(['free', 'basic', 'premium', 'max', 'ultra', 'team', 'team_premium', 'enterprise'])(
    'blocks a %s search once the day is used, saying when searches start again',
    async (planTier) => {
      const limits = searchLimits(planTier);
      countsByWindow({ day: limits.day, week: limits.day });
      const decision = await resolveSearchBudget({
        userId: 'user-1',
        planTier,
        callerKind: 'interactive',
        db,
        now: NOW,
      });
      expect(decision).toMatchObject({
        outcome: 'blocked',
        reason: 'plan_bound',
        refusal: { window: 'day', limit: limits.day, resetsAt: '2026-12-03T00:00:00.000Z' },
      });
      if (decision.outcome === 'blocked' && decision.reason === 'plan_bound') {
        expect(decision.refusal.message).toContain('Thursday, 3 December at 00:00 UTC');
        expect(decision.refusal.message.toLowerCase()).not.toContain('upgrade');
      }
    },
  );

  it('charges a paid search while its count has room', async () => {
    countsByWindow({ day: 0, week: 0 });
    const decision = await resolveSearchBudget({
      userId: 'user-1',
      planTier: 'premium',
      callerKind: 'interactive',
      db,
      now: NOW,
    });
    expect(decision).toEqual({ outcome: 'charge' });
  });
});

describe('automated and developer surfaces', () => {
  it('charges an automated caller, and counts it against the plan like any search', async () => {
    countsByWindow({ day: 0, week: 0 });
    await expect(
      resolveSearchBudget({
        userId: 'user-1',
        planTier: 'max',
        callerKind: 'automated',
        db,
        now: NOW,
      }),
    ).resolves.toEqual({ outcome: 'charge' });
    countsByWindow({ day: searchLimits('max').day, week: 0 });
    await expect(
      resolveSearchBudget({
        userId: 'user-1',
        planTier: 'max',
        callerKind: 'automated',
        db,
        now: NOW,
      }),
    ).resolves.toMatchObject({ outcome: 'blocked', reason: 'plan_bound' });
  });

  it('charges an automated caller on the Free plan too, never through the Free usage windows', async () => {
    countsByWindow({ day: 0, week: 0 });
    const decision = await resolveSearchBudget({
      userId: 'user-1',
      planTier: 'free',
      callerKind: 'automated',
      db,
      now: NOW,
    });
    expect(decision).toEqual({ outcome: 'charge' });
  });

  it('never refuses a Deep Research run its own searches, which the run count bounds', async () => {
    const decision = await resolveSearchBudget({
      userId: 'user-1',
      planTier: 'premium',
      callerKind: 'automated',
      research: true,
      db,
    });
    expect(decision).toEqual({ outcome: 'charge' });
    expect(countUserFeatureUnitsSince).not.toHaveBeenCalled();
  });

  it('routes payment without the count, for grounding that already ran', () => {
    expect(searchPaymentRoute({ planTier: 'premium', callerKind: 'interactive' })).toBe('charge');
    expect(searchPaymentRoute({ planTier: 'free', callerKind: 'automated' })).toBe('charge');
    expect(searchPaymentRoute({ planTier: 'free', callerKind: 'interactive' })).toBe(
      'free_windows',
    );
  });
});

describe('reserveSearchCharge', () => {
  it('keys each call so a retry cannot charge twice', () => {
    expect(searchChargeIdempotencyKey('req-1', 2)).toBe('search:req-1:2');
    expect(searchChargeIdempotencyKey('req-1', 0, 'grounding')).toBe('search:req-1:grounding:0');
    expect(searchChargeIdempotencyKey('req-1', 3, 'places')).toBe('search:req-1:places:3');
  });

  it('holds the charge against the canonical owner before the search runs', async () => {
    const outcome = await reserveSearchCharge({ ...reserveInput, scope: 'tool' });
    expect(outcome).toEqual({
      outcome: 'admitted',
      admission: {
        kind: 'reserved',
        charge: {
          idempotencyKey: 'search:req-1:1',
          chargeMicrousd: PERPLEXITY_CHARGE_MICROUSD,
          provider: 'perplexity',
          feature: 'web_search_perplexity',
        },
        requestHash: expect.any(String),
        leaseToken: 'lease-1',
      },
    });
    const held = reserveManagedUsageRequest.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(held['idempotencyKey']).toBe('search:req-1:1');
    expect(held['estimatedCostMicrousd']).toBe(PERPLEXITY_CHARGE_MICROUSD);
    expect(held['quotaFeature']).toBe('search');
    expect(held['provider']).toBe('perplexity');
    expect(held['parentIdempotencyKey']).toBe('req-1');
    expect(held['model']).toBe('web_search_perplexity');
    expect(held['planTier']).toBe('premium');
    expect(held['isFlagship']).toBe(false);
    expect(finalizeManagedUsageRequest).not.toHaveBeenCalled();
  });

  it('refuses the call when the account is over quota', async () => {
    const refusal = new TestManagedUsageRequestError('no budget', 402, 'insufficient_credits');
    reserveManagedUsageRequest.mockRejectedValue(refusal);
    await expect(reserveSearchCharge(reserveInput)).resolves.toEqual({
      outcome: 'refused',
      error: refusal,
    });
  });

  it('refuses the call when a rolling usage limit is reached', async () => {
    reserveManagedUsageRequest.mockRejectedValue(
      new TestManagedUsageRequestError('slow down', 429, 'rolling_weekly_limit_reached'),
    );
    expect((await reserveSearchCharge(reserveInput)).outcome).toBe('refused');
  });

  it('keeps the key inside the ledger bound however long the request key is', () => {
    const requestId = `r${'x'.repeat(127)}`;
    const keys = [
      searchChargeIdempotencyKey(requestId, 1),
      searchChargeIdempotencyKey(requestId, 2),
      searchChargeIdempotencyKey(requestId, 'call_abc', 'places'),
      searchChargeIdempotencyKey(`${requestId.slice(0, -1)}y`, 1),
    ];
    for (const key of keys) expect(key).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(new Set(keys).size).toBe(keys.length);
    expect(searchChargeIdempotencyKey(requestId, 1)).toBe(searchChargeIdempotencyKey(requestId, 1));
  });

  it('holds a search whose request key is at the ledger limit instead of skipping admission', async () => {
    const requestId = `r${'x'.repeat(127)}`;
    const outcome = await reserveSearchCharge({ ...reserveInput, requestId });
    expect(outcome.outcome).toBe('admitted');
    if (outcome.outcome === 'admitted') expect(outcome.admission.kind).toBe('reserved');
    const held = reserveManagedUsageRequest.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(held['idempotencyKey']).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
  });

  it('refuses a search whose hold fails for any other reason, never running it unheld', async () => {
    reserveManagedUsageRequest.mockRejectedValue(new Error('billing down'));
    expect((await reserveSearchCharge(reserveInput)).outcome).toBe('refused');
    reserveManagedUsageRequest.mockRejectedValue(
      new TestManagedUsageRequestError('bad key', 400, 'invalid_idempotency_key'),
    );
    expect((await reserveSearchCharge({ ...reserveInput, scope: 'places' })).outcome).toBe(
      'refused',
    );
    expect((await reserveSearchCharge({ ...reserveInput, scope: 'images' })).outcome).toBe(
      'refused',
    );
  });

  it('queues the charge of grounding the model already ran when its hold cannot be placed', async () => {
    reserveManagedUsageRequest.mockRejectedValue(new Error('billing down'));
    await expect(reserveSearchCharge({ ...reserveInput, scope: 'grounding' })).resolves.toEqual({
      outcome: 'admitted',
      admission: {
        kind: 'deferred',
        charge: {
          idempotencyKey: 'search:req-1:grounding:1',
          chargeMicrousd: PERPLEXITY_CHARGE_MICROUSD,
          provider: 'perplexity',
          feature: 'web_search_perplexity',
        },
      },
    });
  });

  it('never reserves for a zero charge', async () => {
    const outcome = await reserveSearchCharge({ ...reserveInput, chargeMicrousd: 0 });
    expect(outcome).toEqual({ outcome: 'admitted', admission: INCLUDED_SEARCH_ADMISSION });
    expect(reserveManagedUsageRequest).not.toHaveBeenCalled();
  });
});

describe('settleSearchCall', () => {
  it('settles the held charge through the canonical owner and records one COGS row at provider cost', async () => {
    const admission = await reservedAdmission();

    await settleSearchCall(settlement(admission));

    expect(markManagedUsageProviderStarted).toHaveBeenCalledTimes(1);
    expect(finalizeManagedUsageRequest).toHaveBeenCalledTimes(1);
    const settled = finalizeManagedUsageRequest.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(settled['idempotencyKey']).toBe('search:req-1:1');
    expect(settled['leaseToken']).toBe('lease-1');
    expect(settled['outcome']).toBe('completed');
    expect(settled['actualCostMicrousd']).toBe(PERPLEXITY_CHARGE_MICROUSD);
    expect(settled['providerCostMicrousd']).toBe(PERPLEXITY_PROVIDER_MICROUSD);
    expect(settled['quotaFeature']).toBe('search');
    expect((settled['usage'] as Record<string, unknown>)['surface']).toBe('cli');

    expect(recordSettledProviderCost).toHaveBeenCalledTimes(1);
    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        provider: 'perplexity',
        providerEstimatedCostMicrousd: PERPLEXITY_PROVIDER_MICROUSD,
        customerCanonicalMicrousd: PERPLEXITY_CHARGE_MICROUSD,
        sourceRef: managedUsageCostSourceRef({
          userId: 'user-1',
          idempotencyKey: admission.charge.idempotencyKey,
          requestHash: admission.requestHash,
        }),
        taskOutcome: 'delivered',
        feature: 'web_search_perplexity',
      }),
    );
    expect(settleCreditsDurably).not.toHaveBeenCalled();
  });

  it('records a call settled after the turn was stopped as stopped, still charged (E2E-66)', async () => {
    const admission = await reservedAdmission();

    await settleSearchCall({ ...settlement(admission), stopped: true });

    expect(finalizeManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'completed',
        actualCostMicrousd: PERPLEXITY_CHARGE_MICROUSD,
      }),
    );
    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        customerCanonicalMicrousd: PERPLEXITY_CHARGE_MICROUSD,
        taskOutcome: 'stopped',
      }),
    );
  });

  it('releases the hold at no charge but still records the vendor spend of a call that failed', async () => {
    const admission = await reservedAdmission();

    await settleSearchCall(settlement(admission, { charged: false, delivered: false }));

    expect(markManagedUsageProviderStarted).not.toHaveBeenCalled();
    expect(finalizeManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
    );
    expect(recordSettledProviderCost).toHaveBeenCalledTimes(1);
    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        providerEstimatedCostMicrousd: PERPLEXITY_PROVIDER_MICROUSD,
        customerCanonicalMicrousd: 0,
        sourceRef: 'perplexity_search:turn-1:1',
        taskOutcome: 'undelivered',
      }),
    );
  });

  it('records an included call as vendor spend with nothing charged', async () => {
    await settleSearchCall(settlement(INCLUDED_SEARCH_ADMISSION, { calls: 2 }));

    expect(finalizeManagedUsageRequest).not.toHaveBeenCalled();
    expect(settleCreditsDurably).not.toHaveBeenCalled();
    expect(recordSettledProviderCost).toHaveBeenCalledTimes(1);
    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        providerEstimatedCostMicrousd: PERPLEXITY_PROVIDER_MICROUSD,
        customerCanonicalMicrousd: 0,
        sourceRef: 'perplexity_search:turn-1:1',
      }),
    );
    const usage = (
      recordSettledProviderCost.mock.calls[0]?.[0] as { usage: Record<string, unknown> }
    ).usage;
    expect(resolveCogsCapability(usage)).toBe('tool');
    expect(resolveCogsUnits('tool', usage)).toEqual({ unitBasis: 'request', units: 2 });
  });

  it('queues the charge of a grounding call whose hold could not be placed', async () => {
    reserveManagedUsageRequest.mockRejectedValue(new Error('billing down'));
    const outcome = await reserveSearchCharge({ ...reserveInput, scope: 'grounding' });
    if (outcome.outcome !== 'admitted') throw new Error('expected an admission');

    await settleSearchCall(settlement(outcome.admission));

    expect(settleCreditsDurably).toHaveBeenCalledTimes(1);
    expect(settleCreditsDurably).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        amountMicrousd: PERPLEXITY_CHARGE_MICROUSD,
        idempotencyKey: 'user-1:reconciliation:search:req-1:grounding:1:deferred',
      }),
      db,
    );
    expect(recordSettledProviderCost).toHaveBeenCalledTimes(1);
    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        customerCanonicalMicrousd: PERPLEXITY_CHARGE_MICROUSD,
        sourceRef: 'perplexity_search:turn-1:1',
      }),
    );
  });

  it('writes nothing for a call that cost nothing and charged nothing', async () => {
    await settleSearchCall(
      settlement(INCLUDED_SEARCH_ADMISSION, { calls: 0, providerCostMicrousd: 0 }),
    );

    expect(recordSettledProviderCost).not.toHaveBeenCalled();
    expect(finalizeManagedUsageRequest).not.toHaveBeenCalled();
  });

  it('leaves the hold to recovery when settlement cannot be written', async () => {
    const admission = await reservedAdmission();
    finalizeManagedUsageRequest.mockRejectedValue(new Error('settlement down'));
    await expect(settleSearchCall(settlement(admission))).resolves.toBeUndefined();
  });
});
