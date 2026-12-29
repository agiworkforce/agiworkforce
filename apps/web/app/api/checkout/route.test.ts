import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { SITE_URL } from '@/lib/seo/site';
type ScanModule0 = typeof import('@/lib/server/billing-waitlist-access');

const stripeMocks = vi.hoisted(() => ({
  createCheckoutSession: vi.fn(),
  listCheckoutSessions: vi.fn(),
  expireCheckoutSession: vi.fn(),
  retrieveCheckoutSession: vi.fn(),
  createCustomer: vi.fn(),
  retrieveCustomer: vi.fn(),
  listSubscriptions: vi.fn(),
}));

const stripeErrors = vi.hoisted(() => {
  class StripeError extends Error {}
  class StripeInvalidRequestError extends StripeError {}
  return {
    StripeError,
    StripeCardError: class extends StripeError {},
    StripeInvalidRequestError,
    StripeAuthenticationError: class extends StripeError {},
    StripeRateLimitError: class extends StripeError {},
    StripeConnectionError: class extends StripeError {},
  };
});

const dbMocks = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  transaction: vi.fn(
    async (
      callback: (tx: { query: typeof dbMocks.query; execute: typeof dbMocks.execute }) => unknown,
    ) => callback({ query: dbMocks.query, execute: dbMocks.execute }),
  ),
}));

const waitlistAccessMocks = vi.hoisted(() => ({
  hasAccess: vi.fn(async () => true),
}));

vi.mock('server-only', () => ({}));
const checkoutSwitch = vi.hoisted(() => ({ checkoutChargesEnabled: vi.fn(async () => true) }));
vi.mock('@/lib/billing/checkout-switch', () => checkoutSwitch);
const adultEligibilityMock = vi.hoisted(() => ({
  readAdultEligibilityState: vi.fn(async () => 'confirmed'),
}));
vi.mock('@/lib/server/adult-eligibility', () => adultEligibilityMock);
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@shared/utils/env', () => ({
  getOptionalEnv: vi.fn(() => 'sk_test_dummy'),
  requireEnv: vi.fn(() => 'sk_test_dummy'),
}));
vi.mock('@clerk/nextjs/server', () => ({
  auth: vi.fn(async () => ({ userId: 'user_123' })),
  clerkClient: vi.fn(async () => ({
    users: {
      getUser: vi.fn(async () => ({
        primaryEmailAddressId: 'email_1',
        emailAddresses: [{ id: 'email_1', emailAddress: 'investor@example.com' }],
      })),
    },
  })),
}));
vi.mock('@/lib/server/localized-pricing-service', () => ({
  getCheckoutPriceSelection: vi.fn(async () => ({
    priceId: 'price_ultra_monthly',
    currency: 'usd',
    amountMinor: 20_000,
  })),
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: {
      query: dbMocks.query,
      execute: dbMocks.execute,
      transaction: dbMocks.transaction,
    },
    userId: 'user_123',
    organizationId: null,
  })),
}));
vi.mock('@/lib/server/billing-waitlist-access', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  hasBillingWaitlistAccess: waitlistAccessMocks.hasAccess,
}));
vi.mock('stripe', () => ({
  default: class StripeMock {
    static errors = stripeErrors;
    customers = {
      create: stripeMocks.createCustomer,
      retrieve: stripeMocks.retrieveCustomer,
    };
    subscriptions = {
      list: stripeMocks.listSubscriptions,
    };
    checkout = {
      sessions: {
        create: stripeMocks.createCheckoutSession,
        list: stripeMocks.listCheckoutSessions,
        expire: stripeMocks.expireCheckoutSession,
        retrieve: stripeMocks.retrieveCheckoutSession,
      },
    };
  },
}));

import { POST } from './route';
import { getUserScopedDb } from '@/lib/server/rls-db';

function makeRequest(plan: 'premium' | 'ultra' = 'ultra') {
  return new NextRequest('https://agiworkforce.com/api/checkout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-vercel-ip-country': 'US',
    },
    body: JSON.stringify({ plan, billingInterval: 'monthly' }),
  });
}

describe('POST /api/checkout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env['NEXT_PUBLIC_APP_URL'] = 'https://agiworkforce.com';
    dbMocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) return [];
      if (sql.includes('from profiles')) return [];
      return [];
    });
    dbMocks.execute.mockResolvedValue(1);
    stripeMocks.retrieveCustomer.mockImplementation(async (id: string) => ({ id }));
    stripeMocks.createCustomer.mockResolvedValue({ id: 'cus_123' });
    stripeMocks.listSubscriptions.mockResolvedValue({ data: [] });
    stripeMocks.createCheckoutSession.mockResolvedValue({
      id: 'cs_test_123',
      created: 1_800_000_100,
      url: 'https://checkout.stripe.test/cs_test_123',
    });
    stripeMocks.listCheckoutSessions.mockResolvedValue({ data: [] });
    stripeMocks.expireCheckoutSession.mockImplementation(async (id: string) => ({
      id,
      status: 'expired',
    }));
    waitlistAccessMocks.hasAccess.mockResolvedValue(true);
  });

  it.each([
    ['unconfirmed', 403, 'age_confirmation_required'],
    ['ineligible', 403, 'age_ineligible'],
  ])(
    'refuses an account whose age is %s before any Stripe call, pointing at /login/complete',
    async (state, status, code) => {
      adultEligibilityMock.readAdultEligibilityState.mockResolvedValueOnce(state);

      const response = await POST(makeRequest('premium'));

      expect(response.status).toBe(status);
      const body = await response.json();
      expect(body.error.code).toBe(code);
      expect(body.error.review_url).toContain('/login/complete?redirectTo=%2Fpricing');
      expect(stripeMocks.createCustomer).not.toHaveBeenCalled();
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    },
  );

  it('refuses rather than admits when the age decision cannot be read', async () => {
    adultEligibilityMock.readAdultEligibilityState.mockRejectedValueOnce(new Error('db down'));

    const response = await POST(makeRequest('premium'));

    expect(response.status).toBe(503);
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  it('sells nothing to a holder of an access code while checkout is closed', async () => {
    checkoutSwitch.checkoutChargesEnabled.mockResolvedValueOnce(false);
    waitlistAccessMocks.hasAccess.mockResolvedValue(true);

    const response = await POST(makeRequest('premium'));

    expect(response.status).toBe(400);
    expect(stripeMocks.createCustomer).not.toHaveBeenCalled();
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  it('requires redeemed waitlist access before a free account can open checkout', async () => {
    waitlistAccessMocks.hasAccess.mockResolvedValue(false);

    const response = await POST(makeRequest('premium'));

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'waitlist_access_required' },
    });
    expect(stripeMocks.createCustomer).not.toHaveBeenCalled();
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  it.each(['free', 'local-only', 'byok'])(
    'requires redeemed waitlist access for the %s tier',
    async (planTier) => {
      dbMocks.query.mockImplementation(async (sql: string) => {
        if (sql.includes('from subscriptions')) {
          return [{ status: 'active', plan_tier: planTier }];
        }
        return [];
      });
      waitlistAccessMocks.hasAccess.mockResolvedValue(false);

      const response = await POST(makeRequest('premium'));

      expect(response.status).toBe(403);
      expect(stripeMocks.createCustomer).not.toHaveBeenCalled();
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    },
  );

  it.each(['canceled', 'expired', 'incomplete_expired'])(
    'requires redeemed waitlist access when a paid row is only %s',
    async (status) => {
      dbMocks.query.mockImplementation(async (sql: string) => {
        if (sql.includes('from subscriptions')) {
          return [{ status, plan_tier: 'premium', stripe_subscription_id: 'sub_old' }];
        }
        return [];
      });
      waitlistAccessMocks.hasAccess.mockResolvedValue(false);

      const response = await POST(makeRequest('premium'));

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: 'waitlist_access_required' },
      });
      expect(stripeMocks.createCustomer).not.toHaveBeenCalled();
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    },
  );

  it('never asks the gate about an account that still holds a live paid subscription', async () => {
    dbMocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        return [{ status: 'active', plan_tier: 'premium', stripe_subscription_id: 'sub_live' }];
      }
      return [];
    });
    waitlistAccessMocks.hasAccess.mockResolvedValue(false);

    const response = await POST(makeRequest('ultra'));

    expect(response.status).toBe(409);
    expect(waitlistAccessMocks.hasAccess).not.toHaveBeenCalled();
  });

  it('reads and writes the profile row on the caller connection, never the bare pool', async () => {
    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(getUserScopedDb).toHaveBeenCalledWith(expect.anything(), {
      resolveOrganization: false,
    });
    expect(dbMocks.query).toHaveBeenCalledWith(
      'select stripe_customer_id from profiles where id = $1 limit 1',
      ['user_123'],
    );
    expect(dbMocks.execute).toHaveBeenCalledWith(
      'update profiles set stripe_customer_id = $1 where id = $2',
      ['cus_123', 'user_123'],
    );
  });

  it('returns successful checkout to billing so subscription state can refresh', async () => {
    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(stripeMocks.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        success_url: `${SITE_URL}/billing?success=true&session_id={CHECKOUT_SESSION_ID}`,
      }),
    );
  });

  it('passes a validated caller idempotency key into Stripe session creation', async () => {
    const response = await POST(
      new NextRequest('https://agiworkforce.com/api/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vercel-ip-country': 'US',
          'Idempotency-Key': 'agi.checkout.desktop.request-1',
        },
        body: JSON.stringify({ plan: 'ultra', billingInterval: 'monthly' }),
      }),
    );

    expect(response.status).toBe(200);
    expect(stripeMocks.createCheckoutSession).toHaveBeenCalledWith(expect.any(Object), {
      idempotencyKey: 'checkout:user_123:ultra:monthly:1:agi.checkout.desktop.request-1',
    });
  });

  it('refuses an active organization-managed entitlement before creating Stripe state', async () => {
    dbMocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        return [
          {
            status: 'active',
            plan_tier: 'max',
            stripe_customer_id: 'cus_123',
            stripe_subscription_id: null,
          },
        ];
      }
      if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_123' }];
      return [];
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(409);
    expect(stripeMocks.createCustomer).not.toHaveBeenCalled();
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  it.each([
    ['apple_original_transaction_id', 'apple-tx-1'],
    ['google_purchase_token', 'play-token-1'],
  ])(
    'refuses to sell over a subscription the store still bills (%s)',
    async (storeIdColumn, storeId) => {
      dbMocks.query.mockImplementation(async (sql: string) => {
        if (sql.includes('from subscriptions')) {
          return [
            {
              status: 'active',
              plan_tier: 'premium',
              stripe_customer_id: null,
              stripe_subscription_id: null,
              [storeIdColumn]: storeId,
            },
          ];
        }
        if (sql.includes('from profiles')) return [];
        return [];
      });

      const response = await POST(makeRequest('ultra'));

      expect(response.status).toBe(409);
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['apple_original_transaction_id', 'apple-tx-ended'],
    ['google_purchase_token', 'play-token-ended'],
  ])('allows a fresh checkout after the %s subscription ended', async (storeIdColumn, storeId) => {
    dbMocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        return [
          {
            status: 'expired',
            plan_tier: 'premium',
            stripe_customer_id: null,
            stripe_subscription_id: null,
            [storeIdColumn]: storeId,
          },
        ];
      }
      if (sql.includes('from profiles')) return [];
      return [];
    });

    const response = await POST(makeRequest('ultra'));

    expect(response.status).toBe(200);
    expect(stripeMocks.createCheckoutSession).toHaveBeenCalledTimes(1);
  });

  it('fails closed when the row contains contradictory billing owners', async () => {
    dbMocks.query.mockImplementation(async (sql: string) =>
      sql.includes('from subscriptions')
        ? [
            {
              status: 'canceled',
              plan_tier: 'premium',
              stripe_customer_id: 'cus_123',
              stripe_subscription_id: 'sub_live123',
              apple_original_transaction_id: 'apple-tx-1',
            },
          ]
        : [],
    );

    const response = await POST(makeRequest());

    expect(response.status).toBe(409);
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  it('does not let an unlinked paid entitlement bypass downgrade controls', async () => {
    dbMocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        return [
          {
            status: 'active',
            plan_tier: 'max',
            stripe_customer_id: 'cus_123',
            stripe_subscription_id: null,
          },
        ];
      }
      if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_123' }];
      return [];
    });

    const response = await POST(makeRequest('premium'));

    expect(response.status).toBe(409);
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  it('refuses to replace a negotiated enterprise entitlement with a self-serve plan', async () => {
    dbMocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        return [
          {
            status: 'active',
            plan_tier: 'enterprise',
            stripe_customer_id: 'cus_123',
            stripe_subscription_id: null,
          },
        ];
      }
      if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_123' }];
      return [];
    });

    const response = await POST(makeRequest('premium'));

    expect(response.status).toBe(409);
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  describe('duplicate purchase against a delayed webhook', () => {
    function returningCustomerWithNoRecordedSubscription() {
      dbMocks.query.mockImplementation(async (sql: string) => {
        if (sql.includes('from subscriptions')) return [];
        if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_123' }];
        return [];
      });
    }

    it('refuses a second checkout while Stripe is already billing the customer', async () => {
      returningCustomerWithNoRecordedSubscription();
      stripeMocks.listSubscriptions.mockImplementation(async ({ status }: { status: string }) =>
        status === 'active' ? { data: [{ id: 'sub_live_1', status: 'active' }] } : { data: [] },
      );

      const response = await POST(makeRequest());

      expect(response.status).toBe(409);
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('refuses on a trialing or past_due subscription too', async () => {
      for (const liveStatus of ['trialing', 'past_due']) {
        vi.clearAllMocks();
        returningCustomerWithNoRecordedSubscription();
        stripeMocks.listSubscriptions.mockImplementation(async ({ status }: { status: string }) =>
          status === liveStatus
            ? { data: [{ id: 'sub_live_1', status: liveStatus }] }
            : { data: [] },
        );

        const response = await POST(makeRequest());

        expect(response.status, liveStatus).toBe(409);
        expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
      }
    });

    it('lets a returning customer with no live Stripe subscription buy', async () => {
      returningCustomerWithNoRecordedSubscription();

      const response = await POST(makeRequest());

      expect(response.status).toBe(200);
      expect(stripeMocks.createCheckoutSession).toHaveBeenCalledTimes(1);
    });

    it('does not create checkout when Stripe subscription state cannot be read', async () => {
      returningCustomerWithNoRecordedSubscription();
      stripeMocks.listSubscriptions.mockRejectedValue(new Error('stripe unavailable'));

      const response = await POST(makeRequest());

      expect(response.status).toBe(503);
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('does not spend a Stripe call on a first-time buyer', async () => {
      const response = await POST(makeRequest());

      expect(response.status).toBe(200);
      expect(stripeMocks.listSubscriptions).not.toHaveBeenCalled();
    });

    // Production, 2026-08-20: every customer created against the test-mode key
    // became an id the live account does not have, and the unreadable-state
    // branch above turned that into a permanent 503 for those accounts.
    it('replaces a stored customer this Stripe account does not have', async () => {
      returningCustomerWithNoRecordedSubscription();
      // A distinct id so the assertions below cannot pass on the stale one.
      stripeMocks.createCustomer.mockResolvedValue({ id: 'cus_new_1' });
      stripeMocks.listSubscriptions.mockRejectedValue(
        Object.assign(new Error("No such customer: 'cus_123'"), { code: 'resource_missing' }),
      );

      const response = await POST(makeRequest());

      expect(response.status).toBe(200);
      expect(stripeMocks.createCustomer).toHaveBeenCalledTimes(1);
      // The dead link must not outlive the request that found it.
      expect(dbMocks.execute).toHaveBeenCalledWith(
        expect.stringContaining('update profiles set stripe_customer_id'),
        expect.arrayContaining(['cus_new_1']),
      );
      expect(stripeMocks.createCheckoutSession).toHaveBeenCalledTimes(1);
    });

    // Local, 2026-12-13: a stored customer deleted in Stripe (a dashboard deletion, or a test clock
    // removed with its customer) still answers a subscription list with an empty page, while
    // Checkout refuses it, so every Subscribe returned 503 "please retry" and never recovered.
    it('replaces a stored customer that Stripe has deleted instead of failing every checkout', async () => {
      returningCustomerWithNoRecordedSubscription();
      stripeMocks.retrieveCustomer.mockResolvedValue({ id: 'cus_123', deleted: true });
      stripeMocks.createCustomer.mockResolvedValue({ id: 'cus_new_2' });
      stripeMocks.listCheckoutSessions.mockImplementation(
        async ({ customer }: { customer: string }) => {
          if (customer === 'cus_123') {
            throw Object.assign(new Error("No such customer: 'cus_123'"), {
              code: 'resource_missing',
            });
          }
          return { data: [] };
        },
      );

      const response = await POST(makeRequest());

      expect(response.status).toBe(200);
      expect(stripeMocks.listSubscriptions).not.toHaveBeenCalled();
      // A fresh idempotency key: the first one could replay the deleted customer for 24 hours.
      expect(stripeMocks.createCustomer).toHaveBeenCalledWith(expect.any(Object), {
        idempotencyKey: 'checkout-customer:user_123:replaces:cus_123',
      });
      expect(dbMocks.execute).toHaveBeenCalledWith(
        expect.stringContaining('update profiles set stripe_customer_id'),
        expect.arrayContaining(['cus_new_2']),
      );
      expect(stripeMocks.createCheckoutSession.mock.calls[0]?.[0]).toMatchObject({
        customer: 'cus_new_2',
      });
    });

    it('replaces a stored customer that Stripe cannot find at all', async () => {
      returningCustomerWithNoRecordedSubscription();
      stripeMocks.retrieveCustomer.mockRejectedValue(
        Object.assign(new Error("No such customer: 'cus_123'"), { code: 'resource_missing' }),
      );
      stripeMocks.createCustomer.mockResolvedValue({ id: 'cus_new_3' });

      const response = await POST(makeRequest());

      expect(response.status).toBe(200);
      expect(stripeMocks.createCustomer).toHaveBeenCalledTimes(1);
      expect(stripeMocks.createCheckoutSession).toHaveBeenCalledTimes(1);
    });

    it('still refuses checkout when the stored customer cannot be read for another reason', async () => {
      returningCustomerWithNoRecordedSubscription();
      stripeMocks.retrieveCustomer.mockRejectedValue(new Error('Stripe is unreachable'));

      const response = await POST(makeRequest());

      expect(response.status).toBe(503);
      expect(stripeMocks.createCustomer).not.toHaveBeenCalled();
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    });
  });

  describe('one payable subscription checkout per account', () => {
    function openSession(id: string, created: number, overrides: Record<string, unknown> = {}) {
      return {
        id,
        created,
        mode: 'subscription',
        status: 'open',
        metadata: { user_id: 'user_123' },
        ...overrides,
      };
    }

    function returningCustomer() {
      dbMocks.query.mockImplementation(async (sql: string) => {
        if (sql.includes('from subscriptions')) return [];
        if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_123' }];
        return [];
      });
    }

    function checkoutRequest(idempotencyKey?: string) {
      return new NextRequest('https://agiworkforce.com/api/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vercel-ip-country': 'US',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: JSON.stringify({ plan: 'ultra', billingInterval: 'monthly' }),
      });
    }

    it('expires an older open subscription checkout before creating a new one', async () => {
      returningCustomer();
      stripeMocks.listCheckoutSessions.mockResolvedValueOnce({
        data: [openSession('cs_older', 1_800_000_000)],
      });

      const response = await POST(checkoutRequest());

      expect(response.status).toBe(200);
      expect(stripeMocks.listCheckoutSessions).toHaveBeenCalledWith({
        customer: 'cus_123',
        status: 'open',
        limit: 100,
      });
      expect(stripeMocks.expireCheckoutSession).toHaveBeenCalledWith('cs_older');
      expect(stripeMocks.expireCheckoutSession.mock.invocationCallOrder[0]).toBeLessThan(
        stripeMocks.createCheckoutSession.mock.invocationCallOrder[0]!,
      );
    });

    it('leaves an open credit top-up checkout alone', async () => {
      returningCustomer();
      stripeMocks.listCheckoutSessions.mockResolvedValue({
        data: [
          openSession('cs_topup', 1_800_000_000, {
            mode: 'payment',
            metadata: { user_id: 'user_123', type: 'credit_topup' },
          }),
        ],
      });

      const response = await POST(checkoutRequest());

      expect(response.status).toBe(200);
      expect(stripeMocks.expireCheckoutSession).not.toHaveBeenCalled();
    });

    it('refuses with 409 when the older checkout completed before it could be expired', async () => {
      returningCustomer();
      stripeMocks.listCheckoutSessions.mockResolvedValueOnce({
        data: [openSession('cs_older', 1_800_000_000)],
      });
      stripeMocks.expireCheckoutSession.mockRejectedValueOnce(
        new stripeErrors.StripeInvalidRequestError('Only open sessions can be expired'),
      );
      stripeMocks.retrieveCheckoutSession.mockResolvedValueOnce({
        id: 'cs_older',
        status: 'complete',
      });

      const response = await POST(checkoutRequest());

      expect(response.status).toBe(409);
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('creates nothing when open checkouts cannot be listed', async () => {
      returningCustomer();
      stripeMocks.listCheckoutSessions.mockRejectedValueOnce(new Error('stripe unavailable'));

      const response = await POST(checkoutRequest());

      expect(response.status).toBe(503);
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('creates nothing when an older checkout cannot be expired', async () => {
      returningCustomer();
      stripeMocks.listCheckoutSessions.mockResolvedValueOnce({
        data: [openSession('cs_older', 1_800_000_000)],
      });
      stripeMocks.expireCheckoutSession.mockRejectedValueOnce(new Error('stripe unavailable'));

      const response = await POST(checkoutRequest());

      expect(response.status).toBe(503);
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('fails closed without a Stripe customer instead of checking out by email', async () => {
      stripeMocks.createCustomer.mockRejectedValueOnce(new Error('stripe unavailable'));

      const response = await POST(checkoutRequest());

      expect(response.status).toBe(503);
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('always checks out against the account customer, never a bare email', async () => {
      const response = await POST(checkoutRequest());

      expect(response.status).toBe(200);
      const params = stripeMocks.createCheckoutSession.mock.calls[0]?.[0] as Record<
        string,
        unknown
      >;
      expect(params['customer']).toBe('cus_123');
      expect(params).not.toHaveProperty('customer_email');
    });

    it('keeps only the newest checkout open when two requests race', async () => {
      returningCustomer();
      stripeMocks.listCheckoutSessions.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({
        data: [
          openSession('cs_test_123', 1_800_000_100),
          openSession('cs_racing', 1_800_000_050),
          openSession('cs_newer', 1_800_000_200),
        ],
      });

      const response = await POST(checkoutRequest());

      expect(response.status).toBe(200);
      expect(stripeMocks.expireCheckoutSession.mock.calls.map((call) => call[0])).toEqual([
        'cs_racing',
      ]);
    });

    it('does not expire the checkout a retried request already created', async () => {
      returningCustomer();
      stripeMocks.listCheckoutSessions.mockResolvedValueOnce({
        data: [
          openSession('cs_test_123', 1_800_000_100, {
            metadata: { user_id: 'user_123', checkout_attempt: 'agi.checkout.web.retry-1' },
          }),
        ],
      });

      const response = await POST(checkoutRequest('agi.checkout.web.retry-1'));

      expect(response.status).toBe(200);
      expect(stripeMocks.expireCheckoutSession).not.toHaveBeenCalled();
      expect(stripeMocks.createCheckoutSession).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({ checkout_attempt: 'agi.checkout.web.retry-1' }),
        }),
        { idempotencyKey: 'checkout:user_123:ultra:monthly:1:agi.checkout.web.retry-1' },
      );
    });

    it('withdraws its own checkout when a racing one completed meanwhile', async () => {
      returningCustomer();
      stripeMocks.listCheckoutSessions
        .mockResolvedValueOnce({ data: [] })
        .mockResolvedValueOnce({ data: [openSession('cs_racing', 1_800_000_050)] });
      stripeMocks.expireCheckoutSession.mockRejectedValueOnce(
        new stripeErrors.StripeInvalidRequestError('Only open sessions can be expired'),
      );
      stripeMocks.retrieveCheckoutSession.mockResolvedValueOnce({
        id: 'cs_racing',
        status: 'complete',
      });

      const response = await POST(checkoutRequest());

      expect(response.status).toBe(409);
      expect(stripeMocks.expireCheckoutSession).toHaveBeenLastCalledWith('cs_test_123');
    });
  });

  it('does not create a customer or checkout when billing state cannot be verified', async () => {
    dbMocks.query.mockReset().mockRejectedValue(new Error('database unavailable'));

    const response = await POST(makeRequest());

    expect(response.status).toBe(503);
    expect(stripeMocks.createCustomer).not.toHaveBeenCalled();
    expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  describe('Team per-seat checkout', () => {
    function teamRequest(body: Record<string, unknown>, idempotencyKey?: string) {
      return new NextRequest('https://agiworkforce.com/api/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vercel-ip-country': 'US',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: JSON.stringify(body),
      });
    }

    it('charges the purchased seat count as the Stripe line-item quantity', async () => {
      const response = await POST(
        teamRequest({ plan: 'team', billingInterval: 'monthly', seats: 25 }),
      );

      expect(response.status).toBe(200);
      expect(stripeMocks.createCheckoutSession).toHaveBeenCalledWith(
        expect.objectContaining({
          line_items: [{ price: 'price_ultra_monthly', quantity: 25 }],
        }),
      );
    });

    it('sells no Team plan to the owner of a workspace scheduled for deletion', async () => {
      dbMocks.query.mockImplementation(async (sql: string) =>
        sql.includes('from public.organizations workspace') ? [{ deletion_scheduled: true }] : [],
      );

      const response = await POST(
        teamRequest({ plan: 'team', billingInterval: 'monthly', seats: 3 }),
      );

      expect(response.status).toBe(409);
      expect(JSON.stringify(await response.json())).toContain('Cancel the workspace deletion');
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
      expect((await POST(makeRequest())).status).toBe(200);
    });

    it('records the requested seat count in metadata for reconciliation', async () => {
      await POST(teamRequest({ plan: 'team', billingInterval: 'monthly', seats: 3 }));

      expect(stripeMocks.createCheckoutSession).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({ plan_tier: 'team', requested_seats: '3' }),
          subscription_data: {
            metadata: expect.objectContaining({ plan_tier: 'team', requested_seats: '3' }),
          },
        }),
      );
    });

    it('refuses a Team checkout with no seat count instead of billing one seat', async () => {
      const response = await POST(teamRequest({ plan: 'team', billingInterval: 'monthly' }));

      expect(response.status).toBe(400);
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('refuses a seat count on a per-account plan', async () => {
      const response = await POST(
        teamRequest({ plan: 'premium', billingInterval: 'monthly', seats: 50 }),
      );

      expect(response.status).toBe(400);
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('refuses a zero or fractional seat count', async () => {
      for (const seats of [0, -1, 2.5]) {
        vi.clearAllMocks();
        stripeMocks.createCheckoutSession.mockResolvedValue({
          id: 'cs_test_123',
          url: 'https://checkout.stripe.test/cs_test_123',
        });
        const response = await POST(
          teamRequest({ plan: 'team', billingInterval: 'monthly', seats }),
        );
        expect(response.status, `seats=${seats}`).toBe(400);
        expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
      }
    });

    it('keeps the seat count inside the Stripe idempotency key', async () => {
      await POST(
        teamRequest({ plan: 'team', billingInterval: 'monthly', seats: 5 }, 'agi.team.request-1'),
      );
      await POST(
        teamRequest({ plan: 'team', billingInterval: 'monthly', seats: 40 }, 'agi.team.request-1'),
      );

      const keys = stripeMocks.createCheckoutSession.mock.calls.map(
        (call) => (call[1] as { idempotencyKey: string }).idempotencyKey,
      );
      expect(keys).toEqual([
        'checkout:user_123:team:monthly:5:agi.team.request-1',
        'checkout:user_123:team:monthly:40:agi.team.request-1',
      ]);
      expect(new Set(keys).size).toBe(2);
    });
  });

  describe('while the account is held', () => {
    function heldBy(state: { deletion_scheduled?: boolean; dispute_open?: boolean }) {
      dbMocks.query.mockImplementation(async (sql: string) => {
        if (sql.includes('as deletion_scheduled')) {
          return [{ deletion_scheduled: false, dispute_open: false, ...state }];
        }
        return [];
      });
    }

    it('refuses checkout while account deletion is scheduled', async () => {
      heldBy({ deletion_scheduled: true });

      const response = await POST(makeRequest('premium'));

      expect(response.status).toBe(409);
      await expect(response.json()).resolves.toMatchObject({
        error: { message: 'Cancel the account deletion to change your plan.' },
      });
      expect(stripeMocks.createCustomer).not.toHaveBeenCalled();
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('refuses checkout while a payment dispute is open', async () => {
      heldBy({ dispute_open: true });

      const response = await POST(makeRequest('premium'));

      expect(response.status).toBe(409);
      expect(stripeMocks.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('opens checkout again once the deletion is cancelled', async () => {
      heldBy({ deletion_scheduled: false });

      const response = await POST(makeRequest('premium'));

      expect(response.status).toBe(200);
      expect(stripeMocks.createCheckoutSession).toHaveBeenCalledTimes(1);
    });
  });
});
