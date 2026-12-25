import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

const mocks = vi.hoisted(() => ({
  resolveEntitlementBundle: vi.fn(),
  upgradeOfferOpenFor: vi.fn(),
}));

vi.mock('@/lib/services/entitlement-resolution', () => ({
  resolveEntitledPlanTier: vi.fn(),
  resolveEntitlementBundle: mocks.resolveEntitlementBundle,
}));
vi.mock('@/lib/server/billing-waitlist-access', () => ({
  upgradeOfferOpenFor: mocks.upgradeOfferOpenFor,
}));
vi.mock('@/lib/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { usageRefusalForAccount } from '../account-usage-refusal';
import {
  ManagedUsageRequestError,
  TOP_UP_HREF,
  USAGE_HREF,
} from '../managed-usage-request-service';

const db = {} as DatabaseAdapter;
const declined = () =>
  new ManagedUsageRequestError(
    'Plan usage is used up. Wait for the reset.',
    402,
    'insufficient_credits',
  );

const stripePro = {
  plan: 'premium',
  subscription: { plan_tier: 'premium', stripe_subscription_id: 'sub_1', seat_source: null },
};
const teamSeat = {
  plan: 'team',
  subscription: {
    plan_tier: 'team',
    stripe_subscription_id: 'owner-sub',
    seat_source: { organizationId: 'org-1', ownerUserId: 'owner-1' },
  },
};

beforeEach(() => {
  mocks.resolveEntitlementBundle.mockReset();
  mocks.upgradeOfferOpenFor.mockReset().mockResolvedValue(true);
});

describe('a usage refusal on a route outside the chat request', () => {
  it('tells a Stripe-billed buyer how to keep going, with the Billing recovery', async () => {
    mocks.resolveEntitlementBundle.mockResolvedValue(stripePro);
    const refusal = await usageRefusalForAccount(declined(), { db, userId: 'u', surface: 'web' });
    expect(refusal.error.message).toBe(
      'Plan usage is used up. Add usage credits or wait for the reset.',
    );
    expect(refusal.recovery).toEqual({ action: 'top_up', href: TOP_UP_HREF });
  });

  it('offers a seat member no purchase', async () => {
    mocks.resolveEntitlementBundle.mockResolvedValue(teamSeat);
    const refusal = await usageRefusalForAccount(declined(), { db, userId: 'u', surface: 'web' });
    expect(refusal.error.message).toBe(
      'Plan usage is used up. Wait for the reset or ask whoever manages your plan.',
    );
    expect(refusal.recovery).toEqual({ action: 'view_usage', href: USAGE_HREF });
  });

  it('offers the phone no purchase in words (store rules)', async () => {
    mocks.resolveEntitlementBundle.mockResolvedValue(stripePro);
    const refusal = await usageRefusalForAccount(declined(), {
      db,
      userId: 'u',
      surface: 'mobile',
    });
    expect(refusal.error.message).toBe('Plan usage is used up. Wait for the reset.');
  });

  it('keeps the ledger sentence when the account cannot be read', async () => {
    mocks.resolveEntitlementBundle.mockRejectedValue(new Error('db down'));
    const error = declined();
    const refusal = await usageRefusalForAccount(error, { db, userId: 'u', surface: 'web' });
    expect(refusal.error).toBe(error);
    expect(refusal.recovery).toBeNull();
  });

  it('reads nothing for a refusal that is not about plan usage', async () => {
    const conflict = new ManagedUsageRequestError(
      'Used for another body.',
      409,
      'idempotency_conflict',
    );
    const refusal = await usageRefusalForAccount(conflict, { db, userId: 'u', surface: 'web' });
    expect(refusal.error).toBe(conflict);
    expect(mocks.resolveEntitlementBundle).not.toHaveBeenCalled();
  });
});
