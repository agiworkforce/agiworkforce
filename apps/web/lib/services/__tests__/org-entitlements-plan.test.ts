import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { getSubscription, getNeonDb } = vi.hoisted(() => ({
  getSubscription: vi.fn(),
  getNeonDb: vi.fn(),
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription },
}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb }));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { createDatabaseAdapterFake } from '@/test/database-adapter-fake';
import { BILLING_PLAN_UNRECOGNIZED_CODE } from '@agiworkforce/types';
import {
  resolveOrganizationEntitlementPlan,
  resolveUserPersonalPlanTier,
} from '../org-entitlements';

const ORG_A = '11111111-1111-4111-8111-111111111111';

function dbWith(rows: unknown[]) {
  const query = vi.fn(async (_sql: string, _params: unknown[] = []) => rows);
  const db = { query } as unknown as DatabaseAdapter;
  getNeonDb.mockReturnValue(db);
  return { db, query };
}

describe('resolveOrganizationEntitlementPlan', () => {
  beforeEach(() => vi.clearAllMocks());

  it('resolves through the organization Stripe anchor and checks live subscription status', async () => {
    const { query } = dbWith([{ user_id: 'owner-1', plan_tier: 'team', status: 'active' }]);
    getSubscription.mockResolvedValue({ plan_tier: 'team', status: 'active' });

    await expect(resolveOrganizationEntitlementPlan(ORG_A)).resolves.toBe('team');

    const sql = String(query.mock.calls[0]?.[0]);
    expect(sql).toMatch(/o\.stripe_subscription_id is not null/i);
    expect(sql).toMatch(/s\.stripe_subscription_id = o\.stripe_subscription_id/i);
    expect(sql).toMatch(/s\.user_id = o\.owner_user_id/i);
    expect(sql).toMatch(/o\.stripe_subscription_id is null/i);
    expect(sql).toMatch(
      /not exists[\s\S]*claimed\.stripe_subscription_id = s\.stripe_subscription_id/i,
    );
    expect(sql).toMatch(
      /claimed_owner\.id <> o\.id[\s\S]*claimed_owner\.owner_user_id = o\.owner_user_id/i,
    );
    expect(sql).toMatch(/select s\.user_id\s+from public\.organizations o/i);
    expect(sql).not.toMatch(/s\.plan_tier/i);
    expect(sql).toMatch(/where o\.id = \$1/i);
    expect(sql).not.toMatch(/o\.billing_plan_tier/i);
    expect(query.mock.calls[0]?.[1]).toEqual([ORG_A]);
  });

  /**
   * The organizations row can hold a Stripe subscription id that no
   * subscriptions row carries any more: the owner resubscribed and the new
   * subscription arrived under a different id while the organization kept the
   * old anchor. The resolver treated a present anchor as authoritative and,
   * finding nothing joined to it, called the workspace free. The QA workspace
   * was in exactly that state, holding an enterprise anchor and 600 licensed
   * seats while its owner held an active enterprise subscription under another
   * id, and the Team pane told the owner to upgrade.
   */
  it('falls back to the owner when the organization anchor matches no subscription', async () => {
    const { query } = dbWith([{ user_id: 'owner-1', plan_tier: 'enterprise', status: 'active' }]);
    getSubscription.mockResolvedValue({ plan_tier: 'enterprise', status: 'active' });

    await expect(resolveOrganizationEntitlementPlan(ORG_A)).resolves.toBe('enterprise');

    const sql = String(query.mock.calls[0]?.[0]);
    expect(
      sql,
      'a present anchor that joins to nothing must not shut the owner branch out',
    ).toMatch(/not exists[\s\S]*anchored\.stripe_subscription_id = o\.stripe_subscription_id/i);
  });

  it('still refuses when the anchor is stale and the owner subscription is dead', async () => {
    dbWith([{ user_id: 'owner-1', plan_tier: 'enterprise', status: 'canceled' }]);
    getSubscription.mockResolvedValue({ plan_tier: 'enterprise', status: 'canceled' });

    await expect(resolveOrganizationEntitlementPlan(ORG_A)).resolves.toBe('free');
  });

  it('still refuses when nothing joins at all', async () => {
    dbWith([]);

    await expect(resolveOrganizationEntitlementPlan(ORG_A)).resolves.toBe('free');
  });

  it('never reads the cached tier on the organizations row', async () => {
    const { query } = dbWith([{ user_id: 'owner-1', plan_tier: 'enterprise', status: 'active' }]);
    getSubscription.mockResolvedValue({ plan_tier: 'enterprise', status: 'active' });

    await resolveOrganizationEntitlementPlan(ORG_A);

    // billing_plan_tier is written by the Stripe webhook and never re-evaluated,
    // so it cannot turn a dead subscription into a live entitlement. It happens
    // to be right on the QA workspace; that is luck, not a source of truth.
    expect(String(query.mock.calls[0]?.[0])).not.toMatch(/o\.billing_plan_tier/i);
  });

  it.each([
    ['team', 'active', 'team'],
    ['team', 'trialing', 'team'],
    ['enterprise', 'active', 'enterprise'],
    ['enterprise', 'trialing', 'enterprise'],
    ['team', 'canceled', 'free'],
    ['team', 'incomplete_expired', 'free'],
    ['team', 'unpaid', 'free'],
    ['premium', 'active', 'premium'],
  ])('normalizes %s/%s to %s', async (planTier, status, expected) => {
    dbWith([{ user_id: 'owner-1', plan_tier: planTier, status }]);
    getSubscription.mockResolvedValue({ plan_tier: planTier, status });
    await expect(resolveOrganizationEntitlementPlan(ORG_A)).resolves.toBe(expected);
  });

  // fecbc03ffa: an unrecognised stored plan key is refused as billing_plan_unrecognized, never read as Free.
  it('refuses an unrecognised owner plan key instead of reading it as Free', async () => {
    dbWith([{ user_id: 'owner-1', plan_tier: 'unknown-tier', status: 'active' }]);
    getSubscription.mockResolvedValue({ plan_tier: 'unknown-tier', status: 'active' });
    await expect(resolveOrganizationEntitlementPlan(ORG_A)).rejects.toMatchObject({
      code: BILLING_PLAN_UNRECOGNIZED_CODE,
      raw: 'unknown-tier',
    });
  });

  it('fails closed when the organization or its billing anchor cannot be resolved', async () => {
    dbWith([]);
    await expect(resolveOrganizationEntitlementPlan(ORG_A)).resolves.toBe('free');
  });
});

describe("entitlement never depends on the caller's row visibility", () => {
  /**
   * `public.subscriptions` has RLS forced, and entitlement resolves from the
   * OWNER's row. Passing a caller-scoped adapter therefore returned NULL for
   * every administrator who was not the owner, resolved to `free`, and refused
   * all ten organization routes on a workspace holding a valid Enterprise plan.
   *
   * The guard is structural: the function must take an organization id alone
   * and reach for the privileged connection itself. If someone reintroduces a
   * `db` parameter, a scoped adapter can be threaded in again and the bug
   * returns silently, a mocked adapter always "sees" the owner's row, so no
   * unit test would notice.
   */
  it('takes an organization id only, and reads on the privileged connection', async () => {
    const { db, query } = dbWith([
      { user_id: 'owner-1', plan_tier: 'enterprise', status: 'active' },
    ]);
    getSubscription.mockResolvedValue({ plan_tier: 'enterprise', status: 'active' });

    expect(
      resolveOrganizationEntitlementPlan.length,
      'signature must be (organizationId) only',
    ).toBe(1);

    await expect(resolveOrganizationEntitlementPlan(ORG_A)).resolves.toBe('enterprise');

    expect(getNeonDb, 'must resolve on the privileged connection').toHaveBeenCalled();
    expect(query.mock.calls.length).toBeGreaterThan(0);
    expect(getSubscription).toHaveBeenCalledWith(db, 'owner-1');
  });
});

describe('resolveUserPersonalPlanTier', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getNeonDb.mockReturnValue(createDatabaseAdapterFake());
  });

  it.each([
    ['team', 'active', 'team'],
    ['enterprise', 'trialing', 'enterprise'],
    ['team', 'canceled', 'free'],
  ])(
    'normalizes %s/%s to %s through the same pipeline the organization resolver uses',
    async (planTier, status, expected) => {
      const db = { query: vi.fn() } as unknown as DatabaseAdapter;
      getSubscription.mockResolvedValue({ plan_tier: planTier, status });

      await expect(resolveUserPersonalPlanTier(db, 'some-user')).resolves.toBe(expected);
      expect(getSubscription).toHaveBeenCalledWith(db, 'some-user');
    },
  );

  // fecbc03ffa: an unrecognised stored plan key is refused as billing_plan_unrecognized, never read as Free.
  it('refuses an unrecognised personal plan key through the same pipeline', async () => {
    const db = { query: vi.fn() } as unknown as DatabaseAdapter;
    getSubscription.mockResolvedValue({ plan_tier: 'unknown-tier', status: 'active' });

    await expect(resolveUserPersonalPlanTier(db, 'some-user')).rejects.toMatchObject({
      code: BILLING_PLAN_UNRECOGNIZED_CODE,
      raw: 'unknown-tier',
    });
  });

  it('returns free when the user has no subscription row', async () => {
    const db = { query: vi.fn() } as unknown as DatabaseAdapter;
    getSubscription.mockResolvedValue(null);

    await expect(resolveUserPersonalPlanTier(db, 'some-user')).resolves.toBe('free');
  });

  it('is the exact function the organization resolver delegates to for its owner fallback', async () => {
    const { db } = dbWith([{ user_id: 'owner-1', plan_tier: 'enterprise', status: 'active' }]);
    getSubscription.mockResolvedValue({ plan_tier: 'enterprise', status: 'active' });

    await resolveOrganizationEntitlementPlan(ORG_A);
    const orgResolverCall = getSubscription.mock.calls.at(-1);

    getSubscription.mockClear();
    getSubscription.mockResolvedValue({ plan_tier: 'enterprise', status: 'active' });
    await resolveUserPersonalPlanTier(db, 'owner-1');
    const directCall = getSubscription.mock.calls.at(-1);

    expect(directCall).toEqual(orgResolverCall);
  });
});
