import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A checkout that replaces an unlinked entitlement carries the usage already
 * spent only when SubscriptionService.carryCreditsForUpgradePeriod would accept
 * it, read at the same catalog versions the carry receives (BILLING-UPGRADE-
 * RULE-DIVERGES-01). The relink check used to read both allowances at the
 * current catalog while the carry read the new plan at the version sold, so a
 * version with a smaller allowance passed the check and then failed the carry
 * on every redelivery. Every catalog version aliases one table today, so the
 * allowance is stubbed to differ at one version.
 */

vi.mock('server-only', () => ({}));

type LoggerModule = typeof import('@/lib/logger');
type PriceTierMappingModule = typeof import('@/lib/price-tier-mapping');
type SubscriptionServiceModule = typeof import('@/lib/services/subscription-service');
type ManagedUsagePolicyModule = typeof import('@/lib/server/managed-usage-policy');

const SHRUNK_CATALOG_VERSION = 3;

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/server/managed-usage-policy', async (importOriginal) => {
  const actual = await importOriginal<ManagedUsagePolicyModule>();
  return {
    ...actual,
    getPlanUsageBudgetCents: (
      plan: Parameters<ManagedUsagePolicyModule['getPlanUsageBudgetCents']>[0],
      interval?: Parameters<ManagedUsagePolicyModule['getPlanUsageBudgetCents']>[1],
    ) =>
      typeof plan === 'object' &&
      plan !== null &&
      plan.tier === 'ultra' &&
      plan.catalogVersion === SHRUNK_CATALOG_VERSION
        ? 1
        : actual.getPlanUsageBudgetCents(plan, interval),
  };
});

vi.mock('@/lib/price-tier-mapping', async (importOriginal) => ({
  ...(await importOriginal<PriceTierMappingModule>()),
  resolvePlanTier: () => 'ultra',
  isValidPlanTier: (tier: unknown) => tier === 'ultra',
  isPriceIdRegistered: (priceId: unknown) => priceId === 'price_ultra_monthly',
  getTierMapping: () => ({ price_ultra_monthly: { tier: 'ultra', interval: 'monthly' } }),
  getEnterpriseProductId: () => null,
  isEnterpriseProductId: () => false,
}));

const grants = vi.hoisted(() => ({
  allocateCreditsForPeriod: vi.fn().mockResolvedValue('credit-account-1'),
  resetCreditsForNewPeriod: vi.fn().mockResolvedValue('credit-account-1'),
  carryCreditsForUpgradePeriod: vi.fn().mockResolvedValue('credit-account-1'),
}));
vi.mock('@/lib/services/subscription-service', async (importOriginal) => ({
  ...(await importOriginal<SubscriptionServiceModule>()),
  SubscriptionService: grants,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type Stripe from 'stripe';
import { updateSubscriptionFromStripeSubscription, upsertSubscriptionFromSession } from '../db';

const PERIOD_START = Math.floor(Date.parse('2026-07-23T09:00:00.000Z') / 1000);
const PERIOD_END = PERIOD_START + 30 * 24 * 60 * 60;

function relinkMetadata(catalogVersion: number | null): Record<string, string> {
  return {
    user_id: 'user_1',
    plan_tier: 'ultra',
    upgrade_from: 'max',
    replace_unlinked_entitlement: 'true',
    ...(catalogVersion === null ? {} : { plan_catalog_version: String(catalogVersion) }),
  };
}

function liveSubscription(metadata: Record<string, string>): Stripe.Subscription {
  return {
    id: 'sub_live_1',
    customer: 'cus_1',
    status: 'active',
    metadata,
    items: {
      data: [
        {
          id: 'si_1',
          quantity: 1,
          current_period_start: PERIOD_START,
          current_period_end: PERIOD_END,
          price: { id: 'price_ultra_monthly' },
        },
      ],
    },
    cancel_at_period_end: false,
    canceled_at: null,
    discounts: [],
    pending_update: null,
  } as unknown as Stripe.Subscription;
}

function stripeFor(subscription: Stripe.Subscription): Stripe {
  return {
    checkout: {
      sessions: { retrieve: vi.fn().mockResolvedValue({ id: 'cs_1', total_details: null }) },
    },
    customers: {
      retrieve: vi.fn().mockResolvedValue({ id: 'cus_1', email: 'u@example.com', deleted: false }),
    },
    invoices: { list: async () => ({ has_more: false, data: [] }) },
    subscriptions: { retrieve: vi.fn().mockResolvedValue(subscription) },
  } as unknown as Stripe;
}

function unlinkedEntitlementDb(): DatabaseAdapter {
  const respond = async (sql: string): Promise<unknown[]> => {
    if (sql.includes('from subscriptions where stripe_subscription_id')) return [];
    if (sql.includes('select id from profiles where id')) return [{ id: 'user_1' }];
    if (sql.includes('from subscriptions where user_id')) {
      return [{ id: 'sub_db_1', plan_tier: 'max', stripe_subscription_id: null }];
    }
    if (sql.includes('insert into subscriptions')) return [{ id: 'sub_db_1' }];
    return [];
  };
  return {
    query: vi.fn(respond),
    execute: vi.fn(async () => 1),
  } as unknown as DatabaseAdapter;
}

async function checkoutCompleted(catalogVersion: number | null): Promise<void> {
  const metadata = relinkMetadata(catalogVersion);
  await upsertSubscriptionFromSession(
    unlinkedEntitlementDb(),
    stripeFor(liveSubscription(metadata)),
    {
      id: 'cs_1',
      customer: 'cus_1',
      subscription: 'sub_live_1',
      client_reference_id: 'user_1',
      metadata,
      line_items: { data: [{ price: { id: 'price_ultra_monthly' } }] },
    } as unknown as Stripe.Checkout.Session,
  );
}

async function subscriptionCreated(catalogVersion: number | null): Promise<void> {
  const subscription = liveSubscription(relinkMetadata(catalogVersion));
  await updateSubscriptionFromStripeSubscription(
    unlinkedEntitlementDb(),
    stripeFor(subscription),
    subscription,
  );
}

describe.each([
  ['checkout completion', checkoutCompleted],
  ['subscription.created before checkout completion', subscriptionCreated],
])('replacing an unlinked entitlement on %s', (_name, deliver) => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('carries usage when the allowance sold is at least the replaced one', async () => {
    await deliver(null);

    expect(grants.carryCreditsForUpgradePeriod).toHaveBeenCalledOnce();
    expect(grants.allocateCreditsForPeriod).not.toHaveBeenCalled();
  });

  it('resets usage, and never asks the carry, when the catalog version sold has a smaller allowance', async () => {
    await deliver(SHRUNK_CATALOG_VERSION);

    expect(grants.carryCreditsForUpgradePeriod).not.toHaveBeenCalled();
    expect(grants.allocateCreditsForPeriod).toHaveBeenCalledOnce();
  });
});
