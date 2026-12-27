import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isEntitledSubscriptionStatus } from '@agiworkforce/types';

type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');

const mocks = vi.hoisted(() => ({
  getBalance: vi.fn(),
  resolveSubscription: vi.fn(),
}));

vi.mock('server-only', () => ({}));

vi.mock('@/lib/services/credit-service', async (importOriginal) => ({
  ...(await importOriginal<LibServicesCreditServiceModule>()),
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),
  CreditService: { getBalance: mocks.getBalance },
}));

vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<LibServicesUsageLimitPromotionServiceModule>()),
  readSummaryPromotions: vi.fn(async () => null),
}));

vi.mock('@/lib/services/effective-subscription-service', async () => {
  const { usageAllowanceSubject } = await vi.importActual<EntitlementResolutionModule>(
    '@/lib/services/entitlement-resolution',
  );
  return {
    resolveEntitlementBundle: async () => {
      const subscription = await mocks.resolveSubscription();
      return {
        subscription,
        plan: subscription?.plan_tier ?? 'free',
        entitled: Boolean(subscription) && isEntitledSubscriptionStatus(subscription.status),
      };
    },
    usageAllowanceSubject,
  };
});

vi.mock('@/lib/server/spendable-credits', () => ({
  spendShortfall: vi.fn(async () => null),
  getSpendableCredits: vi.fn(async () => ({
    availableCents: 0,
    overageEnabled: false,
    selfServe: true,
  })),
}));

vi.mock('@/lib/server/rolling-usage', async (importOriginal) => ({
  ...(await importOriginal<LibServerRollingUsageModule>()),
  getRollingUsage: vi.fn(async () => ({ usedMicrousd: 0, usedCents: 0, halfUsedAt: null })),
  getAccountOverageMicrousd: vi.fn(async () => 0),
}));

vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<LibServicesFreeTrialServiceModule>()),
  getFreeTrialPublicUsage: vi.fn(),
}));

vi.mock('@/lib/early-access/free-usage-program', async (importOriginal) => ({
  ...(await importOriginal<LibEarlyAccessFreeUsageProgramModule>()),
  previewFreeUsageStop: vi.fn(async () => null),
}));

vi.mock('@/lib/services/bonus-credit-service', async (importOriginal) => ({
  ...(await importOriginal<LibServicesBonusCreditServiceModule>()),
  getPrepaidCreditBalances: vi.fn(async () => null),
}));

import { getManagedUsageSummary } from './managed-usage-summary-service';
type LibServicesCreditServiceModule = typeof import('@/lib/services/credit-service');
type LibServicesUsageLimitPromotionServiceModule =
  typeof import('@/lib/services/usage-limit-promotion-service');
type LibServerRollingUsageModule = typeof import('@/lib/server/rolling-usage');
type LibServicesFreeTrialServiceModule = typeof import('@/lib/services/free-trial-service');
type LibServicesBonusCreditServiceModule = typeof import('@/lib/services/bonus-credit-service');
type LibEarlyAccessFreeUsageProgramModule = typeof import('@/lib/early-access/free-usage-program');

const db = { query: vi.fn() } as never;

const EMPTY_BALANCE = {
  account_id: '',
  period_start: '',
  period_end: '',
  credits_allocated_microusd: 0,
  credits_used_microusd: 0,
  credits_remaining_microusd: 0,
};

function subscription(overrides: Record<string, unknown> = {}) {
  return {
    plan_tier: 'premium',
    status: 'active',
    plan_catalog_version: null,
    current_period_start: new Date('2026-10-19T00:00:00.000Z'),
    current_period_end: new Date('2026-11-19T00:00:00.000Z'),
    ...overrides,
  };
}

describe('managed usage summary period', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reports the plan period when no credit account covers now, so a lapse is not hidden', async () => {
    mocks.getBalance.mockResolvedValue(EMPTY_BALANCE);
    mocks.resolveSubscription.mockResolvedValue(subscription());

    const summary = await getManagedUsageSummary(db, 'user-1');

    expect(summary.period_start).toBe('2026-10-19T00:00:00.000Z');
    expect(summary.period_end).toBe('2026-11-19T00:00:00.000Z');
    expect(summary.usage_allocation).toBe('pending');
  });

  it('reports the rolled month of a hand-granted plan as the reset date', async () => {
    mocks.getBalance.mockResolvedValue(EMPTY_BALANCE);
    mocks.resolveSubscription.mockResolvedValue(
      subscription({
        current_period_start: new Date('2026-11-19T00:00:00.000Z'),
        current_period_end: new Date('2026-12-19T00:00:00.000Z'),
      }),
    );

    const summary = await getManagedUsageSummary(db, 'user-1');

    expect(summary.period_end).toBe('2026-12-19T00:00:00.000Z');
  });

  it('reports the credit account period once one covers now', async () => {
    mocks.getBalance.mockResolvedValue({
      ...EMPTY_BALANCE,
      account_id: 'account-1',
      period_start: '2026-11-19T00:00:00.000Z',
      period_end: '2026-12-19T00:00:00.000Z',
      credits_allocated_microusd: 1_000_000,
      credits_remaining_microusd: 1_000_000,
    });
    mocks.resolveSubscription.mockResolvedValue(subscription());

    const summary = await getManagedUsageSummary(db, 'user-1');

    expect(summary.period_start).toBe('2026-11-19T00:00:00.000Z');
    expect(summary.period_end).toBe('2026-12-19T00:00:00.000Z');
    expect(summary.usage_allocation).toBe('provisioned');
  });

  it('reports no period when there is neither an account nor a subscription', async () => {
    mocks.getBalance.mockResolvedValue(null);
    mocks.resolveSubscription.mockResolvedValue(null);
    const { getFreeTrialPublicUsage } = await import('@/lib/services/free-trial-service');
    vi.mocked(getFreeTrialPublicUsage).mockResolvedValue(null as never);

    const summary = await getManagedUsageSummary(db, 'user-1');

    expect(summary.period_end).toBeNull();
  });
});

describe('managed usage summary, Free program stop', () => {
  const FREE_USAGE = {
    usagePercentage: 10,
    resetAt: null,
    sessionUsagePercentage: 20,
    sessionResetAt: null,
    weeklyUsagePercentage: 15,
    weeklyResetAt: null,
    hasUsageRemaining: true,
    monthlyUsedMicrousd: 0,
    weeklyUsedMicrousd: 0,
    fiveHourUsedMicrousd: 0,
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.getBalance.mockResolvedValue(null);
    mocks.resolveSubscription.mockResolvedValue(null);
    const { getFreeTrialPublicUsage } = await import('@/lib/services/free-trial-service');
    vi.mocked(getFreeTrialPublicUsage).mockResolvedValue(FREE_USAGE as never);
  });

  it('closes a Free account with room left when the shared daily stop would refuse its turn', async () => {
    const { previewFreeUsageStop } = await import('@/lib/early-access/free-usage-program');
    vi.mocked(previewFreeUsageStop).mockResolvedValue({
      reason: 'public_budget_exhausted',
      resetAt: '2026-12-14T00:00:00.000Z',
    });

    const summary = await getManagedUsageSummary(db, 'user-free');

    expect(previewFreeUsageStop).toHaveBeenCalledTimes(1);
    expect(previewFreeUsageStop).toHaveBeenCalledWith(db, {
      userId: 'user-free',
      providers: expect.arrayContaining([expect.any(String)]),
      feature: 'chat',
    });
    expect(summary.has_usage_remaining).toBe(false);
    expect(summary.program_stop).toEqual({
      reason: 'public_budget_exhausted',
      message: expect.stringContaining("today's shared limit"),
      resets_at: '2026-12-14T00:00:00.000Z',
    });
    // The account's own meters still say what it used; the stop is the program's.
    expect(summary.session_usage_percentage).toBe(20);
  });

  it('asks about every provider a Free model runs on in one read, so one paused provider cannot close the composer', async () => {
    // The preview answers a stop only when every provider it is asked about would refuse.
    const { previewFreeUsageStop } = await import('@/lib/early-access/free-usage-program');

    const summary = await getManagedUsageSummary(db, 'user-free');

    expect(previewFreeUsageStop).toHaveBeenCalledTimes(1);
    const asked = vi.mocked(previewFreeUsageStop).mock.calls[0]?.[1].providers ?? [];
    expect(asked.length).toBeGreaterThan(1);
    expect(new Set(asked).size).toBe(asked.length);
    expect(summary.has_usage_remaining).toBe(true);
    expect(summary).not.toHaveProperty('program_stop');
  });

  it('leaves an admitted Free account open and says nothing about a stop', async () => {
    const summary = await getManagedUsageSummary(db, 'user-free');

    expect(summary.has_usage_remaining).toBe(true);
    expect(summary).not.toHaveProperty('program_stop');
  });

  it('asks nothing when the account own windows are already spent', async () => {
    const { getFreeTrialPublicUsage } = await import('@/lib/services/free-trial-service');
    vi.mocked(getFreeTrialPublicUsage).mockResolvedValue({
      ...FREE_USAGE,
      hasUsageRemaining: false,
    } as never);
    const { previewFreeUsageStop } = await import('@/lib/early-access/free-usage-program');

    const summary = await getManagedUsageSummary(db, 'user-free');

    expect(previewFreeUsageStop).not.toHaveBeenCalled();
    expect(summary.has_usage_remaining).toBe(false);
    expect(summary).not.toHaveProperty('program_stop');
  });
});
