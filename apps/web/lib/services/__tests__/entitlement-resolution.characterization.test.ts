import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  getSubscription: vi.fn(),
  privilegedQuery: vi.fn(),
  getOrCreateAccount: vi.fn(async () => 'account-1'),
  readOrganizationCollectionState: vi.fn(async () => ({ readOnly: false })),
  recordCapabilityDenial: vi.fn(),
}));

type DenialsModule = typeof import('@/lib/observability/denials');
vi.mock('@/lib/observability/denials', async (importOriginal) => ({
  ...(await importOriginal<DenialsModule>()),
  recordCapabilityDenial: mocks.recordCapabilityDenial,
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
  CreditService: { getOrCreateAccount: mocks.getOrCreateAccount },
}));
vi.mock('@/lib/services/enterprise-collection-state', () => ({
  readOrganizationCollectionState: mocks.readOrganizationCollectionState,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  isSeatBearingBillingPlan,
  resolveEffectiveSubscription,
  resolveEntitlementBundle,
} from '../effective-subscription-service';
import {
  resolveOrganizationEntitlementPlan,
  resolveUserPersonalPlanTier,
} from '../org-entitlements';

const PERIOD_START = '2026-09-01T00:00:00.000Z';
const PERIOD_END = '2026-10-01T00:00:00.000Z';
const ORG = '11111111-1111-4111-8111-111111111111';

const scopedDb = { query: vi.fn() } as unknown as DatabaseAdapter;

function ownRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub-own',
    user_id: 'member-1',
    plan_tier: 'premium',
    status: 'active',
    current_period_start: new Date(PERIOD_START),
    current_period_end: new Date(PERIOD_END),
    cancel_at_period_end: false,
    stripe_subscription_id: 'sub_stripe_own',
    stripe_price_id: 'price_pro',
    ...overrides,
  };
}

function seatCandidate(overrides: Record<string, unknown> = {}) {
  return {
    funding_plan_tier: overrides['billing_plan_tier'] ?? 'team',
    organization_id: 'org-1',
    owner_user_id: 'owner-1',
    billing_plan_tier: 'team',
    licensed_seats: 5,
    seat_rank: 2,
    subscription_id: 'sub-owner-1',
    status: 'active',
    current_period_start: PERIOD_START,
    current_period_end: PERIOD_END,
    cancel_at_period_end: false,
    stripe_subscription_id: 'sub_stripe_owner',
    stripe_price_id: 'price_team',
    apple_original_transaction_id: null,
    google_purchase_token: null,
    ...overrides,
  };
}

/**
 * Who is billed and who is blocked, pinned across the three entitlement
 * services before they were consolidated. A behaviour change here is a change
 * to money or to access, never a refactor.
 */
describe('entitlement resolution characterization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrCreateAccount.mockResolvedValue('account-1');
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: false });
    mocks.privilegedQuery.mockResolvedValue([]);
  });

  it('an own subscription wins and no seat lookup happens', async () => {
    mocks.getSubscription.mockResolvedValue(ownRow());

    const bundle = await resolveEntitlementBundle(scopedDb, 'member-1');

    expect(bundle).toMatchObject({
      userId: 'member-1',
      plan: 'premium',
      status: 'active',
      entitled: true,
      source: 'subscription',
      seatSource: null,
      denialReason: null,
    });
    expect(mocks.privilegedQuery).not.toHaveBeenCalled();
    expect(await resolveEffectiveSubscription(scopedDb, 'member-1')).toMatchObject({
      id: 'sub-own',
      plan_tier: 'premium',
    });
  });

  it('no own row and no seat resolves free, unentitled, entitlement_missing', async () => {
    mocks.getSubscription.mockResolvedValue(null);

    const bundle = await resolveEntitlementBundle(scopedDb, 'member-1');
    expect(mocks.privilegedQuery).toHaveBeenCalledWith(
      expect.stringContaining("membership.status = 'active'"),
      ['member-1'],
    );

    expect(bundle).toMatchObject({
      plan: 'free',
      status: null,
      entitled: false,
      source: 'none',
      subscription: null,
      denialReason: 'entitlement_missing',
    });
  });

  it('a seat within licensed_seats entitles the member to the organization plan', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate()]);

    const bundle = await resolveEntitlementBundle(scopedDb, 'member-1');

    expect(bundle).toMatchObject({
      plan: 'team',
      entitled: true,
      source: 'seat',
      seatSource: { organizationId: 'org-1', ownerUserId: 'owner-1' },
      denialReason: null,
    });
    expect(bundle.subscription).toMatchObject({ user_id: 'member-1', plan_tier: 'team' });
    expect(mocks.getOrCreateAccount).toHaveBeenCalledTimes(1);
  });

  it('a look at an account by somebody else counts no denial and opens no ledger', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    await resolveEntitlementBundle(scopedDb, 'member-1', { readOnly: true });
    expect(mocks.recordCapabilityDenial).not.toHaveBeenCalled();

    mocks.privilegedQuery.mockResolvedValue([seatCandidate()]);
    const bundle = await resolveEntitlementBundle(scopedDb, 'member-1', { readOnly: true });
    expect(bundle).toMatchObject({ plan: 'team', source: 'seat' });
    expect(mocks.getOrCreateAccount).not.toHaveBeenCalled();
  });

  it('counts one denial when the person themselves is refused', async () => {
    mocks.getSubscription.mockResolvedValue(ownRow({ status: 'past_due' }));
    await resolveEntitlementBundle(scopedDb, 'member-1');
    expect(mocks.recordCapabilityDenial).toHaveBeenCalledTimes(1);
    expect(mocks.recordCapabilityDenial).toHaveBeenCalledWith({
      layer: 'entitlement',
      reason: 'payment_required',
      organizationId: null,
    });
  });

  it('a seat beyond licensed_seats does not entitle', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate({ seat_rank: 9, licensed_seats: 5 })]);

    const bundle = await resolveEntitlementBundle(scopedDb, 'member-1');

    expect(bundle).toMatchObject({ plan: 'free', source: 'none', entitled: false });
    expect(mocks.getOrCreateAccount).not.toHaveBeenCalled();
  });

  it('a seat on a plan that does not bear seats does not entitle', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate({ billing_plan_tier: 'premium' })]);

    expect(isSeatBearingBillingPlan('premium')).toBe(false);
    expect(isSeatBearingBillingPlan('team')).toBe(true);
    await expect(resolveEntitlementBundle(scopedDb, 'member-1')).resolves.toMatchObject({
      plan: 'free',
      source: 'none',
    });
  });

  it('a seat whose funding subscription moved to an individual plan does not entitle', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate({ funding_plan_tier: 'premium' })]);

    await expect(resolveEntitlementBundle(scopedDb, 'member-1')).resolves.toMatchObject({
      plan: 'free',
      source: 'none',
      entitled: false,
    });
    expect(mocks.getOrCreateAccount).not.toHaveBeenCalled();
  });

  it('a seat whose funding subscription was cancelled to Free does not entitle', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([
      seatCandidate({ funding_plan_tier: 'free', status: 'canceled' }),
    ]);

    await expect(resolveEntitlementBundle(scopedDb, 'member-1')).resolves.toMatchObject({
      plan: 'free',
      source: 'none',
    });
  });

  it('a seat funded by a seat plan of another family does not entitle', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([
      seatCandidate({ billing_plan_tier: 'enterprise', funding_plan_tier: 'team' }),
    ]);

    await expect(resolveEntitlementBundle(scopedDb, 'member-1')).resolves.toMatchObject({
      plan: 'free',
      source: 'none',
    });
  });

  it('finds the funding subscription through the shared anchor-then-unclaimed-owner rule', async () => {
    mocks.getSubscription.mockResolvedValue(null);

    await resolveEntitlementBundle(scopedDb, 'member-1');

    const sql = String(mocks.privilegedQuery.mock.calls[0]?.[0]);
    expect(sql).toMatch(
      /owner_subscription\.stripe_subscription_id = organization\.stripe_subscription_id/,
    );
    expect(sql).toMatch(
      /claimed\.stripe_subscription_id = owner_subscription\.stripe_subscription_id/,
    );
    expect(sql).toMatch(/owner_subscription\.plan_tier as funding_plan_tier/);
  });

  it('leaves out of the seat lookup the person who pays, not the owner, so a new owner keeps a seat', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([
      seatCandidate({ owner_user_id: 'member-1', seat_rank: 1 }),
    ]);

    const bundle = await resolveEntitlementBundle(scopedDb, 'member-1');

    const [sql] = mocks.privilegedQuery.mock.calls[0] as [string];
    expect(sql).toContain('owner_subscription.user_id <> membership.user_id');
    expect(sql).not.toContain('organization.owner_user_id <> membership.user_id');
    expect(bundle).toMatchObject({ plan: 'team', source: 'seat' });
  });

  it('seats a contracted organization through the same resolver as a self-serve one', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([
      seatCandidate({ organization_id: 'org-self-serve', billing_plan_tier: 'team' }),
    ]);
    const selfServe = await resolveEntitlementBundle(scopedDb, 'member-1');

    mocks.privilegedQuery.mockResolvedValue([
      seatCandidate({
        organization_id: 'org-contracted',
        billing_plan_tier: 'enterprise',
        stripe_subscription_id: null,
      }),
    ]);
    const contracted = await resolveEntitlementBundle(scopedDb, 'member-1');

    expect(selfServe).toMatchObject({ plan: 'team', source: 'seat', entitled: true });
    expect(contracted).toMatchObject({
      plan: 'enterprise',
      source: 'seat',
      entitled: true,
      seatSource: { organizationId: 'org-contracted' },
    });
    expect(mocks.readOrganizationCollectionState).toHaveBeenCalledTimes(1);
    expect(mocks.readOrganizationCollectionState).toHaveBeenCalledWith(
      expect.anything(),
      'org-contracted',
    );
  });

  it('a member of a hand-granted Enterprise plan with no stored period shares a rolling month, never the epoch', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-09T10:00:00.000Z'));
    try {
      mocks.getSubscription.mockResolvedValue(null);
      mocks.privilegedQuery.mockResolvedValue([
        seatCandidate({
          billing_plan_tier: 'enterprise',
          funding_plan_tier: 'enterprise',
          stripe_subscription_id: null,
          stripe_customer_id: null,
          current_period_start: '2026-10-15T00:00:00.000Z',
          current_period_end: null,
        }),
      ]);

      const bundle = await resolveEntitlementBundle(scopedDb, 'member-1');

      expect(bundle).toMatchObject({ plan: 'enterprise', source: 'seat', entitled: true });
      const start = bundle.subscription!.current_period_start;
      const end = bundle.subscription!.current_period_end;
      expect(start.getTime()).toBeLessThanOrEqual(Date.now());
      expect(end.getTime()).toBeGreaterThan(Date.now());
      expect(end.getTime()).toBeGreaterThan(start.getTime());
      expect(mocks.getOrCreateAccount).toHaveBeenCalledTimes(1);
      expect(mocks.getOrCreateAccount).toHaveBeenCalledWith(
        'member-1',
        'sub-owner-1',
        start,
        end,
        expect.any(Number),
        expect.anything(),
        undefined,
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("a seat on a Stripe plan keeps the owner's stored period", async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate()]);

    const bundle = await resolveEntitlementBundle(scopedDb, 'member-1');

    expect(bundle.subscription).toMatchObject({
      current_period_start: new Date(PERIOD_START),
      current_period_end: new Date(PERIOD_END),
    });
  });

  it('holds a contracted seat on its collection state, which a self-serve seat never reads', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: true });
    mocks.privilegedQuery.mockResolvedValue([
      seatCandidate({ billing_plan_tier: 'enterprise', stripe_subscription_id: null }),
    ]);

    await expect(resolveEntitlementBundle(scopedDb, 'member-1')).resolves.toMatchObject({
      plan: 'free',
      source: 'none',
      entitled: false,
    });
  });

  it('a failed seat lookup falls back to free rather than throwing', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockRejectedValue(new Error('rls'));

    await expect(resolveEntitlementBundle(scopedDb, 'member-1')).resolves.toMatchObject({
      plan: 'free',
      source: 'none',
      entitled: false,
    });
  });

  it("a caller that reports the plan to a client can have a member's failed seat lookup throw", async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockRejectedValue(new Error('rls'));
    vi.mocked(scopedDb.query).mockResolvedValueOnce([{ member: 1 }]);

    await expect(
      resolveEntitlementBundle(scopedDb, 'member-1', { throwOnSeatLookupError: true }),
    ).rejects.toThrow('rls');
    expect(scopedDb.query).toHaveBeenCalledWith(
      'select 1 as member from public.organization_members where user_id = $1 limit 1',
      ['member-1'],
    );
  });

  it('fails closed when both the seat lookup and self-membership probe fail', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockRejectedValue(new Error('seat unavailable'));
    vi.mocked(scopedDb.query).mockRejectedValueOnce(new Error('membership unavailable'));

    await expect(
      resolveEntitlementBundle(scopedDb, 'member-1', { throwOnSeatLookupError: true }),
    ).rejects.toThrow('membership unavailable');
    expect(mocks.getOrCreateAccount).not.toHaveBeenCalled();
  });

  it('keeps a personal account on its own plan when the seat lookup fails', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockRejectedValue(new Error('rls'));
    vi.mocked(scopedDb.query).mockResolvedValueOnce([]);

    await expect(
      resolveEntitlementBundle(scopedDb, 'member-1', { throwOnSeatLookupError: true }),
    ).resolves.toMatchObject({ plan: 'free', source: 'none' });
  });

  it('an unreadable own subscription fails the resolution rather than guessing a plan', async () => {
    mocks.getSubscription.mockRejectedValue(new Error('subscriptions unavailable'));
    mocks.privilegedQuery.mockResolvedValue([seatCandidate()]);

    await expect(resolveEntitlementBundle(scopedDb, 'member-1')).rejects.toThrow(
      'subscriptions unavailable',
    );
    await expect(resolveEffectiveSubscription(scopedDb, 'member-1')).rejects.toThrow(
      'subscriptions unavailable',
    );
    expect(mocks.privilegedQuery).not.toHaveBeenCalled();
    expect(mocks.getOrCreateAccount).not.toHaveBeenCalled();
  });

  it.each(['funding organization', 'collection state'])(
    'an unreadable enterprise %s cannot select another entitlement',
    async (failureSource) => {
      const failure = new Error(`${failureSource} unavailable`);
      mocks.getSubscription.mockResolvedValue(
        ownRow({ plan_tier: 'enterprise', stripe_subscription_id: null }),
      );
      if (failureSource === 'funding organization') {
        mocks.privilegedQuery.mockRejectedValue(failure);
      } else {
        mocks.privilegedQuery.mockResolvedValue([{ organization_id: ORG }]);
        mocks.readOrganizationCollectionState.mockRejectedValue(failure);
      }

      await expect(resolveEntitlementBundle(scopedDb, 'member-1')).rejects.toBe(failure);
      await expect(
        resolveEntitlementBundle(scopedDb, 'member-1', { includeSeats: false }),
      ).rejects.toBe(failure);
      await expect(resolveEffectiveSubscription(scopedDb, 'member-1')).rejects.toBe(failure);
      await expect(resolveUserPersonalPlanTier(scopedDb, 'member-1')).rejects.toBe(failure);
      expect(mocks.privilegedQuery).toHaveBeenCalledTimes(4);
      for (const [sql] of mocks.privilegedQuery.mock.calls) {
        expect(sql).toContain(') governing');
      }
      expect(mocks.getOrCreateAccount).not.toHaveBeenCalled();
      if (failureSource === 'funding organization') {
        expect(mocks.readOrganizationCollectionState).not.toHaveBeenCalled();
      }
    },
  );

  it('a genuinely absent enterprise funding organization leaves entitlement unchanged', async () => {
    mocks.getSubscription.mockResolvedValue(
      ownRow({ plan_tier: 'enterprise', stripe_subscription_id: null }),
    );
    mocks.privilegedQuery.mockResolvedValue([]);

    await expect(
      resolveEntitlementBundle(scopedDb, 'member-1', { includeSeats: false }),
    ).resolves.toMatchObject({ plan: 'enterprise', entitled: true, source: 'subscription' });
    expect(mocks.readOrganizationCollectionState).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'honors readable own enterprise collection readOnly=%s',
    async (readOnly) => {
      mocks.getSubscription.mockResolvedValue(
        ownRow({ plan_tier: 'enterprise', stripe_subscription_id: null }),
      );
      mocks.privilegedQuery.mockResolvedValue([{ organization_id: ORG }]);
      mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly });

      await expect(
        resolveEntitlementBundle(scopedDb, 'member-1', { includeSeats: false }),
      ).resolves.toMatchObject({
        plan: readOnly ? 'free' : 'enterprise',
        entitled: !readOnly,
        source: 'subscription',
        denialReason: readOnly ? 'payment_required' : null,
      });
      expect(mocks.readOrganizationCollectionState).toHaveBeenCalledWith(expect.anything(), ORG);
    },
  );

  it('includeSeats false stops at the user own row', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate()]);

    const bundle = await resolveEntitlementBundle(scopedDb, 'member-1', { includeSeats: false });

    expect(bundle).toMatchObject({ plan: 'free', source: 'none' });
    expect(mocks.privilegedQuery).not.toHaveBeenCalled();
  });

  it('an unpaid own subscription is billed on its plan but blocked as payment_required', async () => {
    mocks.getSubscription.mockResolvedValue(ownRow({ status: 'past_due' }));

    const bundle = await resolveEntitlementBundle(scopedDb, 'member-1');

    expect(bundle.entitled).toBe(false);
    expect(bundle.denialReason).toBe('payment_required');
    expect(bundle.source).toBe('subscription');
  });

  it('resolveUserPersonalPlanTier ignores seats so a seat cannot entitle its own transfer', async () => {
    mocks.getSubscription.mockResolvedValue(null);
    mocks.privilegedQuery.mockResolvedValue([seatCandidate()]);

    await expect(resolveUserPersonalPlanTier(scopedDb, 'member-1')).resolves.toBe('free');
    expect(mocks.privilegedQuery).not.toHaveBeenCalled();
  });

  it('organization entitlement resolves from the owner row on the service pool', async () => {
    mocks.privilegedQuery.mockResolvedValue([
      { user_id: 'owner-1', plan_tier: 'team', status: 'active' },
    ]);
    mocks.getSubscription.mockResolvedValue(ownRow({ user_id: 'owner-1', plan_tier: 'team' }));

    await expect(resolveOrganizationEntitlementPlan(ORG)).resolves.toBe('team');
    expect(mocks.privilegedQuery.mock.calls[0]?.[1]).toEqual([ORG]);
  });

  it('an organization whose owner row joins to nothing is free', async () => {
    mocks.privilegedQuery.mockResolvedValue([{ user_id: null, plan_tier: null, status: null }]);

    await expect(resolveOrganizationEntitlementPlan(ORG)).resolves.toBe('free');
    expect(mocks.getSubscription).not.toHaveBeenCalled();
  });
});
