import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type LoggerModule = typeof import('@/lib/logger');
type StripeClientModule = typeof import('@/lib/server/stripe-client');
type StripeProviderModule = typeof import('@/lib/server/payments/stripe-provider');
type StripeUpgradeSubscriptionModule = typeof import('@/lib/server/stripe-upgrade-subscription');

/**
 * App Store and Google Play purchases (D-2026-12-13-06): the assistant finds
 * them, explains the store's own refund route, and never offers a web refund,
 * cancellation or plan change for them.
 */

const mocks = vi.hoisted(() => ({
  bundle: null as unknown,
  charges: [] as unknown[],
  requireManaged: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitlementBundle: vi.fn(async () => mocks.bundle),
}));
vi.mock('@/lib/server/billing-owner-row', () => ({
  readBillingOwnerRow: vi.fn(async () => ({
    plan_tier: 'premium',
    status: 'active',
    stripe_customer_id: null,
    stripe_subscription_id: null,
    apple_original_transaction_id: 'orig_1',
    google_purchase_token: null,
    current_period_end: null,
  })),
  resolveBillingCustomerId: vi.fn(async () => null),
}));
vi.mock('@/lib/server/payments/stripe-provider', async (importOriginal) => ({
  ...(await importOriginal<StripeProviderModule>()),
  isStripeConfigured: () => true,
  listStripeCustomerCharges: vi.fn(async () => mocks.charges),
}));
vi.mock('@/lib/server/stripe-client', async (importOriginal) => ({
  ...(await importOriginal<StripeClientModule>()),
  getStripeClientOrNull: () => ({}),
}));
vi.mock('@/lib/server/stripe-upgrade-subscription', async (importOriginal) => ({
  ...(await importOriginal<StripeUpgradeSubscriptionModule>()),
  requireManagedStripeSubscription: mocks.requireManaged,
}));

const { refundEligibilityTool } = await import('../propose/refund');
const { planChangePreviewTool, cancelAtPeriodEndTool } = await import('../propose/subscription');
const { billingSubscriptionTool } = await import('../read/account');
const { createError } = await import('@/lib/errors');

function dbWith(storeRows: unknown[]): DatabaseAdapter {
  return {
    query: vi.fn(async (sql: string) => (sql.includes('mobile_iap_transactions') ? storeRows : [])),
    execute: vi.fn(),
    transaction: vi.fn(),
  } as unknown as DatabaseAdapter;
}

function contextOf(db: DatabaseAdapter) {
  return {
    db,
    viewer: { kind: 'customer' as const, userId: 'user_1', sessionKey: 'user_1' },
    subject: {
      conversationId: '11111111-1111-4111-8111-111111111111',
      ticketId: null,
      accountUserId: 'user_1',
    },
    now: new Date('2026-12-13T00:00:00Z'),
  };
}

const APPLE_SUBSCRIPTION = {
  userId: 'user_1',
  plan: 'premium',
  entitled: true,
  seatSource: null,
  subscription: {
    plan_tier: 'premium',
    status: 'active',
    stripe_subscription_id: null,
    stripe_price_id: null,
    apple_original_transaction_id: 'orig_1',
    google_purchase_token: null,
    cancel_at_period_end: false,
    current_period_start: new Date('2026-12-01T00:00:00Z'),
    current_period_end: new Date('2027-01-01T00:00:00Z'),
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.bundle = APPLE_SUBSCRIPTION;
  mocks.charges = [];
});

describe('store-billed purchases', () => {
  it('lists an App Store purchase as store_billed with Apple’s refund route', async () => {
    const outcome = await refundEligibilityTool.run(
      contextOf(
        dbWith([
          {
            platform: 'ios',
            product_kind: 'subscription',
            purchased_at: '2026-12-01T00:00:00Z',
            created_at: '2026-12-01T00:00:00Z',
          },
        ]),
      ),
      {},
    );
    expect(outcome.findings['payments']).toEqual([
      expect.objectContaining({
        ref: null,
        outcome: 'store_billed',
        refund_route: 'https://reportaproblem.apple.com/',
      }),
    ]);
  });

  it('says where an App Store subscription is managed', async () => {
    const outcome = await billingSubscriptionTool.run(contextOf(dbWith([])), {});
    expect(outcome.findings).toMatchObject({
      subscription_source: 'apple',
      changeable_here: false,
      store_manage_route: 'https://support.apple.com/en-us/118428',
    });
  });

  it('refuses a web plan change for a store-billed plan', async () => {
    const outcome = await planChangePreviewTool.run(contextOf(dbWith([])), {
      plan: 'max',
      billingInterval: 'monthly',
    });
    expect(outcome).toMatchObject({ status: 'refused', errorCode: 'store_billed' });
  });

  it('refuses to offer a web cancellation card for a store-billed plan, with no proposal', async () => {
    mocks.requireManaged.mockRejectedValue(
      createError.conflict('Change or cancel this subscription with Apple.'),
    );
    const db = dbWith([]);
    const outcome = await cancelAtPeriodEndTool.run(contextOf(db), {});
    expect(outcome).toMatchObject({ status: 'refused', errorCode: 'not_eligible' });
    expect(outcome.proposal).toBeUndefined();
    expect(
      vi
        .mocked(db.query)
        .mock.calls.some(([sql]) => String(sql).includes('support_action_proposals')),
    ).toBe(false);
  });

  it('refuses a refund card for anything but a web payment ref', async () => {
    const parsed = (await import('../propose/refund')).refundRequestTool.input.safeParse({
      chargeRef: 'mobile_iap:ios:12345',
      reason: 'other',
    });
    expect(parsed.success).toBe(false);
  });
});
