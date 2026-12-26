import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type BillingOwnerRowModule = typeof import('@/lib/server/billing-owner-row');
type ConversationModule = typeof import('@/lib/support/conversation');
type DbModule = typeof import('@/app/api/stripe-webhook/lib/db');
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type LoggerModule = typeof import('@/lib/logger');
type PriceTierMappingModule = typeof import('@/lib/price-tier-mapping');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type StripeClientModule = typeof import('@/lib/server/stripe-client');
type StripePriceRegistryModule = typeof import('@/lib/stripe-price-registry');

/**
 * billing.resync_subscription applies only what Stripe shows paid for the account's
 * own customer, never lowers access, and is a no-op the second time.
 */

const KEPT_CHARGE = {
  id: 'ch_1',
  customer: 'cus_test12345678',
  amount: 2_000,
  amount_refunded: 0,
  refunded: false,
  disputed: false,
};

const mocks = vi.hoisted(() => ({
  subscriptions: [] as Record<string, unknown>[],
  payments: [] as unknown[],
  customerId: 'cus_test12345678' as string | null,
  row: null as Record<string, unknown> | null,
  profileExists: true,
  customerOwnedByOther: false,
  openDispute: false,
  wonCharge: false,
  invoice: { status: 'paid' } as Record<string, unknown>,
  refunds: [] as unknown[],
  charge: {} as Record<string, unknown>,
  sessions: [] as unknown[],
  live: null as Record<string, unknown> | null,
  others: {} as Record<string, Record<string, unknown>>,
  sessionList: vi.fn(),
  plans: [] as string[],
  apply: vi.fn(),
  append: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(),
}));
vi.mock('@/lib/server/stripe-client', async (importOriginal) => ({
  ...(await importOriginal<StripeClientModule>()),
  getStripeClientOrNull: () => ({
    subscriptions: {
      list: vi.fn(async () => ({ data: mocks.subscriptions })),
      retrieve: vi.fn(async (id: string) => {
        const known =
          mocks.live ?? mocks.others[id] ?? mocks.subscriptions.find((entry) => entry['id'] === id);
        if (!known)
          throw Object.assign(new Error('No such subscription'), { code: 'resource_missing' });
        return known;
      }),
    },
    invoices: {
      retrieve: vi.fn(async (id: string) => ({ id, ...mocks.invoice })),
      list: vi.fn(async () => ({ data: [{ id: 'in_paid', status: 'paid' }] })),
    },
    invoicePayments: {
      list: vi.fn(async () => ({
        has_more: false,
        data: [{ payment: { type: 'payment_intent', payment_intent: 'pi_1' } }],
      })),
    },
    paymentIntents: {
      list: vi.fn(async () => ({ data: mocks.payments })),
      retrieve: vi.fn(async () => ({ latest_charge: { ...KEPT_CHARGE, ...mocks.charge } })),
    },
    refunds: { list: vi.fn(async () => ({ data: mocks.refunds })) },
    checkout: { sessions: { list: mocks.sessionList } },
  }),
}));
vi.mock('@/lib/stripe-price-registry', async (importOriginal) => ({
  ...(await importOriginal<StripePriceRegistryModule>()),
  loadStripePriceRegistry: vi.fn(),
}));
vi.mock('@/lib/price-tier-mapping', async (importOriginal) => ({
  ...(await importOriginal<PriceTierMappingModule>()),
  resolvePlanTier: (_metadata: unknown, priceId: string) =>
    ({ price_premium: 'premium', price_max: 'max' })[priceId] ?? null,
}));
vi.mock('@/app/api/stripe-webhook/lib/db', async (importOriginal) => ({
  ...(await importOriginal<DbModule>()),
  updateSubscriptionFromStripeSubscription: mocks.apply,
}));
vi.mock('@/lib/server/billing-owner-row', async (importOriginal) => ({
  ...(await importOriginal<BillingOwnerRowModule>()),
  readBillingOwnerRow: vi.fn(async () => mocks.row),
  resolveBillingCustomerId: vi.fn(async () => mocks.customerId),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitlementBundle: vi.fn(async () => {
    const plan = mocks.plans.shift() ?? 'free';
    return { plan, entitled: plan !== 'free' };
  }),
}));
vi.mock('@/lib/support/conversation', async (importOriginal) => ({
  ...(await importOriginal<ConversationModule>()),
  appendConversationEvent: mocks.append,
}));

const { resyncSubscriptionFromStripe } = await import('../resync-subscription');

const query = vi.fn(async (sql: string) => {
  if (sql.includes('billing_disputes') && sql.includes("'open'")) {
    return mocks.openDispute ? [{ id: 'dp_open' }] : [];
  }
  if (sql.includes('billing_disputes')) {
    return mocks.wonCharge ? [{ id: 'dp_won' }] : [];
  }
  if (sql.includes('stripe_customer_id = $1')) {
    return mocks.customerOwnedByOther ? [{ id: 'user_other' }] : [];
  }
  if (sql.includes('from public.profiles')) return mocks.profileExists ? [{ id: 'user_1' }] : [];
  return [];
});
const tx = { query };
const db = {
  query,
  transaction: vi.fn(async (fn: (inner: unknown) => Promise<unknown>) => fn(tx)),
} as unknown as DatabaseAdapter;
const input = { userId: 'user_1' };

function subscription(
  status: string,
  price: string,
  metadata: Record<string, string> = {},
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: `sub_${status}${price.replace('_', '')}`,
    status,
    created: 1_000,
    customer: 'cus_test12345678',
    latest_invoice: 'in_1',
    pause_collection: null,
    metadata,
    items: { data: [{ price: { id: price } }] },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.subscriptions = [];
  mocks.payments = [];
  mocks.plans = [];
  Object.assign(mocks, {
    customerId: 'cus_test12345678',
    row: null,
    profileExists: true,
    customerOwnedByOther: false,
    openDispute: false,
    wonCharge: false,
    invoice: { status: 'paid' },
    refunds: [],
    charge: {},
    live: null,
    others: {},
  });
  mocks.sessionList.mockResolvedValue({ data: [] });
});

describe('resyncSubscriptionFromStripe', () => {
  it('applies a paid subscription the account does not show, through the webhook path, and verifies it', async () => {
    mocks.subscriptions = [subscription('active', 'price_premium', { user_id: 'user_1' })];
    mocks.plans = ['free', 'premium'];
    const outcome = await resyncSubscriptionFromStripe(db, input);
    expect(mocks.apply).toHaveBeenCalledWith(
      tx,
      expect.anything(),
      mocks.subscriptions[0],
      expect.anything(),
    );
    expect(outcome).toMatchObject({ kind: 'applied', planBefore: 'free', planAfter: 'premium' });
  });

  it('changes nothing when the account already shows the paid plan', async () => {
    mocks.subscriptions = [subscription('active', 'price_premium')];
    mocks.row = { stripe_subscription_id: 'sub_activepricepremium', plan_tier: 'premium' };
    mocks.plans = ['premium'];
    const outcome = await resyncSubscriptionFromStripe(db, input);
    expect(outcome.kind).toBe('already_in_sync');
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it('never applies a subscription that would lower the plan the account has', async () => {
    mocks.subscriptions = [subscription('active', 'price_premium')];
    mocks.plans = ['max'];
    const outcome = await resyncSubscriptionFromStripe(db, input);
    expect(outcome).toMatchObject({ kind: 'refused', code: 'would_lower_access' });
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it('ignores a subscription another account’s checkout named', async () => {
    mocks.subscriptions = [subscription('active', 'price_max', { user_id: 'user_someone_else' })];
    mocks.plans = ['free', 'premium'];
    const outcome = await resyncSubscriptionFromStripe(db, input);
    expect(outcome).toMatchObject({ kind: 'refused', code: 'nothing_paid' });
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it.each([
    [[], [], 'nothing_paid'],
    [
      [subscription('incomplete', 'price_premium')],
      [{ status: 'requires_payment_method' }],
      'payment_incomplete',
    ],
    [
      [subscription('incomplete', 'price_premium')],
      [{ status: 'processing' }],
      'payment_processing',
    ],
    [[subscription('canceled', 'price_premium')], [], 'nothing_paid'],
  ])('refuses and explains when Stripe shows nothing paid (%#)', async (subs, payments, code) => {
    mocks.subscriptions = subs;
    mocks.payments = payments;
    const outcome = await resyncSubscriptionFromStripe(db, input);
    expect(outcome).toMatchObject({ kind: 'refused', code });
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it('reports a write that did not take as unfinished, for a person', async () => {
    mocks.subscriptions = [subscription('active', 'price_max')];
    mocks.plans = ['free', 'free'];
    const outcome = await resyncSubscriptionFromStripe(db, input);
    expect(outcome).toMatchObject({ kind: 'refused', code: 'apply_failed' });
  });

  it('orders the applied snapshot before events Stripe may still be sending', async () => {
    mocks.subscriptions = [subscription('active', 'price_premium')];
    mocks.plans = ['free', 'premium'];
    const before = Math.floor(Date.now() / 1000);
    await resyncSubscriptionFromStripe(db, input);
    const { eventSequence } = mocks.apply.mock.calls[0]?.[3] as { eventSequence: number };
    expect(eventSequence).toBeLessThan(before);
    expect(eventSequence).toBeGreaterThan(before - 600);
  });

  it('stores a paid subscription the account does not hold even when it already has that plan', async () => {
    mocks.subscriptions = [subscription('active', 'price_premium')];
    mocks.plans = ['premium', 'premium'];
    await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
      kind: 'applied',
    });
    expect(mocks.apply).toHaveBeenCalledOnce();
  });

  describe('refuses a subscription that is active but not a purchase to honour', () => {
    beforeEach(() => {
      mocks.subscriptions = [subscription('active', 'price_premium')];
      mocks.plans = ['free', 'premium'];
    });

    afterEach(() => {
      expect(mocks.apply).not.toHaveBeenCalled();
    });

    it.each(['draft', 'open', 'void', 'uncollectible'])(
      'when its latest invoice is %s',
      async (status) => {
        mocks.invoice = { status };
        await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
          kind: 'refused',
          subscriptionId: 'sub_activepricepremium',
        });
      },
    );

    it.each([
      ['in full', 2_000],
      ['in part', 500],
    ])('when its payment was refunded %s', async (_how, amount) => {
      mocks.charge = { amount_refunded: amount, refunded: amount === 2_000 };
      await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
        code: 'payment_refunded',
      });
    });

    it('when a payment on it was disputed and not won back', async () => {
      mocks.charge = { disputed: true };
      await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
        code: 'payment_on_hold',
      });
    });

    it('when the customer has an open dispute here', async () => {
      mocks.openDispute = true;
      await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
        code: 'payment_on_hold',
      });
    });

    it('when its collection is paused', async () => {
      mocks.subscriptions[0]!['pause_collection'] = { behavior: 'void' };
      await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
        code: 'payment_on_hold',
      });
    });

    it('when a store bills the account', async () => {
      mocks.row = {
        plan_tier: 'premium',
        status: 'active',
        apple_original_transaction_id: '1000001',
        current_period_end: new Date(Date.now() + 86_400_000),
      };
      await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
        code: 'billed_by_store',
      });
    });

    it('when the account no longer exists', async () => {
      mocks.profileExists = false;
      await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
        code: 'account_not_found',
      });
    });

    it.each(['active', 'past_due'])(
      'when the account keeps another subscription that is %s, which the webhook would refund',
      async (status) => {
        mocks.row = { stripe_subscription_id: 'sub_kept', plan_tier: 'premium', status };
        mocks.others = { sub_kept: { id: 'sub_kept', status } };
        await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
          code: 'duplicate_subscription',
        });
      },
    );

    it('when only its metadata names the plan', async () => {
      mocks.subscriptions = [subscription('active', 'price_unknown', { plan_tier: 'max' })];
      await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
        code: 'apply_failed',
      });
    });

    it('when it ended while it was being checked', async () => {
      mocks.live = subscription('canceled', 'price_premium');
      await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
        code: 'apply_failed',
      });
    });
  });

  it('honours a payment whose dispute was won, and one the desk refunded but kept the plan for', async () => {
    mocks.subscriptions = [subscription('active', 'price_premium')];
    mocks.plans = ['free', 'premium'];
    mocks.charge = { disputed: true, amount_refunded: 2_000, refunded: true };
    mocks.wonCharge = true;
    mocks.refunds = [
      {
        status: 'succeeded',
        created: 1,
        metadata: { operator_user_id: 'staff', end_plan: 'false' },
      },
    ];
    await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
      kind: 'applied',
    });
  });

  it('keeps the first of two paid subscriptions, as the webhook does, and refuses the second', async () => {
    const first = subscription('active', 'price_premium', {}, { id: 'sub_first', created: 1 });
    const second = subscription('active', 'price_max', {}, { id: 'sub_second', created: 2 });
    mocks.subscriptions = [second, first];
    mocks.plans = ['free', 'free', 'premium'];
    await expect(
      resyncSubscriptionFromStripe(db, { ...input, subscriptionId: 'sub_second' }),
    ).resolves.toMatchObject({ code: 'duplicate_subscription', subscriptionId: 'sub_second' });
    expect(mocks.apply).not.toHaveBeenCalled();

    await expect(resyncSubscriptionFromStripe(db, input)).resolves.toMatchObject({
      kind: 'applied',
    });
    expect(mocks.apply.mock.calls[0]?.[2]).toBe(first);
  });

  it('refuses a named subscription that is not on the account’s own customer', async () => {
    mocks.subscriptions = [];
    await expect(
      resyncSubscriptionFromStripe(db, { ...input, subscriptionId: 'sub_elsewhere' }),
    ).resolves.toMatchObject({ code: 'customer_mismatch', subscriptionId: 'sub_elsewhere' });
  });

  describe('an account with no customer on record', () => {
    const named = { ...input, subscriptionId: 'sub_activepricepremium' };
    const session = {
      status: 'complete',
      mode: 'subscription',
      client_reference_id: 'user_1',
      customer: 'cus_test12345678',
    };

    beforeEach(() => {
      mocks.customerId = null;
      mocks.subscriptions = [subscription('active', 'price_premium', { user_id: 'user_1' })];
      mocks.plans = ['free', 'premium'];
    });

    it('is proven by the completed checkout that made the subscription', async () => {
      mocks.sessionList.mockResolvedValue({ data: [session] });
      await expect(resyncSubscriptionFromStripe(db, named)).resolves.toMatchObject({
        kind: 'applied',
      });
    });

    it.each([
      ['no checkout made it', []],
      ['the checkout named someone else', [{ ...session, client_reference_id: 'user_2' }]],
      ['the checkout never completed', [{ ...session, status: 'open' }]],
      ['the checkout was for another customer', [{ ...session, customer: 'cus_other' }]],
    ])('is not proven by the subscription metadata when %s', async (_reason, sessions) => {
      mocks.sessionList.mockResolvedValue({ data: sessions });
      await expect(resyncSubscriptionFromStripe(db, named)).resolves.toMatchObject({
        code: 'customer_mismatch',
      });
      expect(mocks.apply).not.toHaveBeenCalled();
    });

    it('is not proven when that customer belongs to another account', async () => {
      mocks.sessionList.mockResolvedValue({ data: [session] });
      mocks.customerOwnedByOther = true;
      await expect(resyncSubscriptionFromStripe(db, named)).resolves.toMatchObject({
        code: 'customer_mismatch',
      });
    });
  });
});
