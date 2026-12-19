import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  getSubscription: vi.fn(),
  privilegedQuery: vi.fn(),
  getOrCreateAccount: vi.fn(async () => 'account-1'),
  readOrganizationCollectionState: vi.fn(async () => ({ readOnly: false })),
}));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: mocks.privilegedQuery }),
}));

type SubscriptionServiceModule = typeof import('@/lib/services/subscription-service');
vi.mock('@/lib/services/subscription-service', async (importOriginal) => {
  const actual = await importOriginal<SubscriptionServiceModule>();
  return {
    ...actual,
    SubscriptionService: {
      getSubscription: mocks.getSubscription,
      resolvePeriod: actual.SubscriptionService.resolvePeriod,
    },
  };
});

vi.mock('@/lib/services/credit-service', () => ({
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),

  CreditService: { getOrCreateAccount: mocks.getOrCreateAccount },
}));

vi.mock('@/lib/services/enterprise-collection-state', () => ({
  readOrganizationCollectionState: mocks.readOrganizationCollectionState,
}));

import { getPlanUsageBudgetCents } from '@/lib/server/managed-usage-policy';
import {
  organizationFundingSubscriptionSql,
  seatRankSql,
} from '@/lib/services/entitlement-resolution';
import {
  isSeatBearingBillingPlan,
  provisionSeatMemberCreditAccounts,
  resolveEffectiveSubscription,
} from '../effective-subscription-service';

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIOD_START_DAY = Math.floor(Date.now() / DAY_MS) - 10;
const PERIOD_START = new Date(PERIOD_START_DAY * DAY_MS).toISOString();
const PERIOD_END = new Date((PERIOD_START_DAY + 30) * DAY_MS).toISOString();

const scopedDb = { query: vi.fn() } as unknown as DatabaseAdapter;

function seatCandidate(overrides: Record<string, unknown> = {}) {
  return {
    organization_id: 'org-1',
    owner_user_id: 'owner-1',
    billing_plan_tier: 'team',
    licensed_seats: 5,
    seat_rank: 3,
    subscription_id: 'sub-owner-1',
    funding_plan_tier: overrides['billing_plan_tier'] ?? 'team',
    status: 'active',
    current_period_start: PERIOD_START,
    current_period_end: PERIOD_END,
    cancel_at_period_end: false,
    stripe_subscription_id: 'sub_stripe_owner',
    stripe_price_id: 'price_team',
    apple_original_transaction_id: null,
    google_purchase_token: null,
    plan_catalog_version: 1,
    ...overrides,
  };
}

describe('resolveEffectiveSubscription', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrCreateAccount.mockResolvedValue('account-1');
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: false });
  });

  it('returns the user own subscription row without looking for a seat', async () => {
    const own = {
      id: 'sub-own',
      user_id: 'member-1',
      plan_tier: 'premium',
      status: 'active',
      current_period_start: new Date(PERIOD_START),
      current_period_end: new Date(PERIOD_END),
      stripe_subscription_id: 'sub_stripe_own',
      stripe_price_id: 'price_pro',
    };
    mocks.getSubscription.mockResolvedValue(own);

    await expect(resolveEffectiveSubscription(scopedDb, 'member-1')).resolves.toBe(own);
    expect(mocks.privilegedQuery).not.toHaveBeenCalled();
    expect(mocks.getOrCreateAccount).not.toHaveBeenCalled();
  });

  it('derives the organization tier for a seat member who has no row of their own', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate()]);

    const resolved = await resolveEffectiveSubscription(scopedDb, 'member-1');

    expect(resolved).toMatchObject({
      id: 'sub-owner-1',
      user_id: 'member-1',
      plan_tier: 'team',
      status: 'active',
      stripe_subscription_id: 'sub_stripe_owner',
      seat_source: { organizationId: 'org-1', ownerUserId: 'owner-1' },
    });
  });

  it('gives the seat member their own ledger at the plan monthly amount', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate()]);

    await resolveEffectiveSubscription(scopedDb, 'member-1');

    expect(mocks.getOrCreateAccount).toHaveBeenCalledWith(
      'member-1',
      'sub-owner-1',
      new Date(PERIOD_START),
      new Date(PERIOD_END),
      getPlanUsageBudgetCents({ tier: 'team', catalogVersion: 1 }, 'monthly'),
      scopedDb,
      1,
    );
  });

  it('keeps a seat member on the catalog version the owner bought', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate({ plan_catalog_version: null })]);

    const resolved = await resolveEffectiveSubscription(scopedDb, 'member-1');

    expect(resolved).toMatchObject({ plan_catalog_version: null });
    expect(mocks.getOrCreateAccount).toHaveBeenCalledWith(
      'member-1',
      'sub-owner-1',
      new Date(PERIOD_START),
      new Date(PERIOD_END),
      getPlanUsageBudgetCents('team', 'monthly'),
      scopedDb,
      null,
    );
  });

  it('returns null when the user is a member of nothing', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([]);

    await expect(resolveEffectiveSubscription(scopedDb, 'member-1')).resolves.toBeNull();
    expect(mocks.getOrCreateAccount).not.toHaveBeenCalled();
  });

  it('returns null when the membership sits beyond the licensed seats', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate({ licensed_seats: 2, seat_rank: 3 })]);

    await expect(resolveEffectiveSubscription(scopedDb, 'member-1')).resolves.toBeNull();
  });

  it('returns null when the owner subscription is not entitled', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate({ status: 'canceled' })]);

    await expect(resolveEffectiveSubscription(scopedDb, 'member-1')).resolves.toBeNull();
  });

  it('returns null when the organization plan carries no seats', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate({ billing_plan_tier: 'premium' })]);

    await expect(resolveEffectiveSubscription(scopedDb, 'member-1')).resolves.toBeNull();
  });

  it('blocks an enterprise seat once collection reaches read-only', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([
      seatCandidate({ billing_plan_tier: 'enterprise', status: 'past_due' }),
    ]);
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: true });

    await expect(resolveEffectiveSubscription(scopedDb, 'member-1')).resolves.toBeNull();

    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: false });
    await expect(resolveEffectiveSubscription(scopedDb, 'member-1')).resolves.toMatchObject({
      plan_tier: 'enterprise',
      status: 'past_due',
    });
  });

  it('takes the first qualifying organization when an earlier one does not qualify', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([
      seatCandidate({ organization_id: 'org-early', status: 'canceled' }),
      seatCandidate({ organization_id: 'org-late', subscription_id: 'sub-owner-late' }),
    ]);

    await expect(resolveEffectiveSubscription(scopedDb, 'member-1')).resolves.toMatchObject({
      id: 'sub-owner-late',
      seat_source: { organizationId: 'org-late', ownerUserId: 'owner-1' },
    });
  });

  it('falls back to no seat when the seat lookup itself fails', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockRejectedValue(new Error('connection reset'));

    await expect(resolveEffectiveSubscription(scopedDb, 'member-1')).resolves.toBeNull();
  });
});

describe('isSeatBearingBillingPlan', () => {
  it('accepts the per-seat and contract-priced plans only', () => {
    expect(isSeatBearingBillingPlan('team')).toBe(true);
    expect(isSeatBearingBillingPlan('enterprise')).toBe(true);
    expect(isSeatBearingBillingPlan('premium')).toBe(false);
    expect(isSeatBearingBillingPlan('free')).toBe(false);
    expect(isSeatBearingBillingPlan(null)).toBe(false);
  });
});

describe('provisionSeatMemberCreditAccounts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrCreateAccount.mockResolvedValue('account-1');
  });

  it('allocates the plan monthly amount to every seated member of the sweep', async () => {
    const db = {
      query: vi.fn(async () => [
        {
          organization_id: 'org-1',
          billing_plan_tier: 'team',
          funding_plan_tier: 'team',
          user_id: 'member-1',
        },
        {
          organization_id: 'org-1',
          billing_plan_tier: 'team',
          funding_plan_tier: 'team',
          user_id: 'member-2',
        },
      ]),
    } as unknown as DatabaseAdapter;

    const provisioned = await provisionSeatMemberCreditAccounts(db, {
      ownerUserId: 'owner-1',
      subscriptionId: 'sub-owner-1',
      periodStart: new Date(PERIOD_START),
      periodEnd: new Date(PERIOD_END),
      catalogVersion: 1,
    });

    expect(provisioned).toBe(2);
    expect(mocks.getOrCreateAccount).toHaveBeenNthCalledWith(
      1,
      'member-1',
      'sub-owner-1',
      new Date(PERIOD_START),
      new Date(PERIOD_END),
      getPlanUsageBudgetCents({ tier: 'team', catalogVersion: 1 }, 'monthly'),
      db,
      1,
    );
  });

  it('finds the members of the organizations the swept subscription funds, by the shared funding rule', async () => {
    const query = vi.fn(async (_sql: string, _params?: unknown[]) => []);
    const db = { query } as unknown as DatabaseAdapter;

    await provisionSeatMemberCreditAccounts(db, {
      ownerUserId: 'owner-1',
      subscriptionId: 'sub-owner-1',
      periodStart: new Date(PERIOD_START),
      periodEnd: new Date(PERIOD_END),
    });

    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain(organizationFundingSubscriptionSql('organization', 'funding'));
    expect(sql).toContain('where funding.id = $1');
    expect(sql).not.toContain('organization.owner_user_id = $1');
    expect(params).toEqual(['sub-owner-1']);
  });

  it('ranks and caps swept members exactly as seat entitlement does', async () => {
    const query = vi.fn(async (_sql: string, _params?: unknown[]) => []);
    const db = { query } as unknown as DatabaseAdapter;

    await provisionSeatMemberCreditAccounts(db, {
      ownerUserId: 'owner-1',
      subscriptionId: 'sub-owner-1',
      periodStart: new Date(PERIOD_START),
      periodEnd: new Date(PERIOD_END),
    });

    expect(String(query.mock.calls[0]?.[0])).toContain(
      `${seatRankSql('organization', 'membership')} <= organization.licensed_seats`,
    );
  });

  it('opens no ledger when the funding subscription is not a seat plan of the organization family', async () => {
    const db = {
      query: vi.fn(async () => [
        {
          organization_id: 'org-1',
          billing_plan_tier: 'team',
          funding_plan_tier: 'enterprise',
          user_id: 'member-1',
        },
        {
          organization_id: 'org-1',
          billing_plan_tier: 'team',
          funding_plan_tier: 'premium',
          user_id: 'member-2',
        },
      ]),
    } as unknown as DatabaseAdapter;

    await expect(
      provisionSeatMemberCreditAccounts(db, {
        ownerUserId: 'owner-1',
        subscriptionId: 'sub-owner-1',
        periodStart: new Date(PERIOD_START),
        periodEnd: new Date(PERIOD_END),
      }),
    ).resolves.toBe(0);
    expect(mocks.getOrCreateAccount).not.toHaveBeenCalled();
  });

  it('keeps sweeping when one member ledger fails', async () => {
    const db = {
      query: vi.fn(async () => [
        {
          organization_id: 'org-1',
          billing_plan_tier: 'team',
          funding_plan_tier: 'team',
          user_id: 'member-1',
        },
        {
          organization_id: 'org-1',
          billing_plan_tier: 'team',
          funding_plan_tier: 'team',
          user_id: 'member-2',
        },
      ]),
    } as unknown as DatabaseAdapter;
    mocks.getOrCreateAccount.mockRejectedValueOnce(new Error('deadlock detected'));

    await expect(
      provisionSeatMemberCreditAccounts(db, {
        ownerUserId: 'owner-1',
        subscriptionId: 'sub-owner-1',
        periodStart: new Date(PERIOD_START),
        periodEnd: new Date(PERIOD_END),
      }),
    ).resolves.toBe(1);
  });
});
