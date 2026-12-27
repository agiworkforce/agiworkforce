import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const stripeMocks = vi.hoisted(() => ({
  retrieveSubscription: vi.fn(),
  listSubscriptions: vi.fn(),
  updateSubscription: vi.fn(),
  createPreview: vi.fn(),
}));

const pricingMocks = vi.hoisted(() => ({
  getPriceSelectionForCurrency: vi.fn(),
}));

const dbMocks = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  transaction: vi.fn(
    async (
      callback: (tx: { query: typeof dbMocks.query; execute: typeof dbMocks.execute }) => unknown,
    ) => callback({ query: dbMocks.query, execute: dbMocks.execute }),
  ),
}));

const SCOPED_USER_ID = 'user_123';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn(async () => ({ userId: 'user_123' })) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@shared/utils/env', async (importOriginal) => ({
  ...(await importOriginal()),
  requireEnv: vi.fn(() => 'sk_test_dummy'),
}));
vi.mock('@/lib/security-audit', () => ({
  recordAuditEvent: vi.fn(async () => undefined),
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(),
}));
vi.mock('@/lib/server/localized-pricing-service', () => ({
  getPriceSelectionForCurrency: (...args: unknown[]) =>
    pricingMocks.getPriceSelectionForCurrency(...args),
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({
    query: dbMocks.query,
    execute: dbMocks.execute,
    transaction: dbMocks.transaction,
  }),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: {
      query: dbMocks.query,
      execute: dbMocks.execute,
      transaction: dbMocks.transaction,
    },
    userId: SCOPED_USER_ID,
    organizationId: null,
  })),
}));
vi.mock('stripe', () => ({
  default: class StripeMock {
    subscriptions = {
      retrieve: stripeMocks.retrieveSubscription,
      list: stripeMocks.listSubscriptions,
      update: stripeMocks.updateSubscription,
    };
    invoices = { createPreview: stripeMocks.createPreview };
  },
}));

import { POST } from './route';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { createUpgradePreviewToken } from '@/lib/server/stripe-upgrade-preview-token';

const SECRET = 'sk_test_dummy';
const PRORATION_DATE = Math.floor(Date.parse('2026-08-04T00:00:00.000Z') / 1000);

function teamSubscription(quantity: number) {
  return {
    id: 'sub_live123',
    customer: 'cus_123',
    status: 'active',
    currency: 'usd',
    metadata: { user_id: 'user_123', plan_tier: 'team' },
    items: {
      data: [
        {
          id: 'si_123',
          price: {
            id: 'price_team_usd',
            recurring: { interval: 'month', interval_count: 1 },
          },
          quantity,
        },
      ],
    },
  };
}

const ADDED_SEATS_QUOTE = {
  priceId: 'price_team_usd',
  currency: 'usd',
  dueTodayCents: 30_000,
  taxCents: 0,
  recurringAmountCents: 40_000,
  recurringCurrency: 'usd',
  recurringTaxBehavior: 'exclusive' as const,
};

function tokenFor(
  seats: number,
  plan: 'team' | 'max' = 'team',
  quote: Partial<typeof ADDED_SEATS_QUOTE> = {},
  issuedAtMs = Date.now(),
) {
  return createUpgradePreviewToken(
    {
      userId: 'user_123',
      plan,
      billingInterval: 'monthly',
      stripeSubscriptionId: 'sub_live123',
      seats,
      promotionCodeId: null,
      prorationDate: PRORATION_DATE,
      quote: { ...ADDED_SEATS_QUOTE, ...quote },
    },
    SECRET,
    issuedAtMs,
  );
}

function request(body: Record<string, unknown>) {
  return new NextRequest('https://agiworkforce.com/api/upgrade', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/upgrade, Team seat quantity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        return [
          {
            status: 'active',
            plan_tier: 'team',
            stripe_subscription_id: 'sub_live123',
            stripe_customer_id: 'cus_123',
          },
        ];
      }
      if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_123' }];
      return [];
    });
    dbMocks.execute.mockResolvedValue(1);
    stripeMocks.retrieveSubscription.mockResolvedValue(teamSubscription(5));
    pricingMocks.getPriceSelectionForCurrency.mockResolvedValue({
      priceId: 'price_team_usd',
      currency: 'usd',
      amountMinor: 2_000,
    });
    stripeMocks.createPreview.mockResolvedValue({
      currency: 'usd',
      starting_balance: 0,
      lines: {
        data: [
          {
            amount: 30_000,
            description: 'Remaining time on 20 seats',
            taxes: [],
            parent: { subscription_item_details: { proration: true } },
          },
        ],
      },
    });
    stripeMocks.updateSubscription.mockResolvedValue({
      id: 'sub_live123',
      pending_update: null,
      items: {
        data: [
          {
            price: {
              id: 'price_team_usd',
              recurring: { interval: 'month', interval_count: 1 },
            },
            quantity: 20,
          },
        ],
      },
    });
  });

  it('applies the requested seat count as the subscription item quantity', async () => {
    const response = await POST(
      request({
        plan: 'team',
        billingInterval: 'monthly',
        seats: 20,
        previewToken: tokenFor(20),
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, newPlan: 'team', seats: 20 });
    expect(stripeMocks.updateSubscription).toHaveBeenCalledWith(
      'sub_live123',
      expect.objectContaining({
        items: [{ id: 'si_123', price: 'price_team_usd', quantity: 20 }],
      }),
      expect.any(Object),
    );
  });

  it('changes nothing in Stripe when the buyer owns a workspace scheduled for deletion', async () => {
    const answer = dbMocks.query.getMockImplementation()!;
    dbMocks.query.mockImplementation(async (sql: string, params?: unknown[]) =>
      sql.includes('from public.organizations workspace')
        ? [{ deletion_scheduled: true }]
        : answer(sql, params),
    );

    const response = await POST(
      request({
        plan: 'team',
        billingInterval: 'monthly',
        seats: 20,
        previewToken: tokenFor(20),
      }),
    );

    expect(response.status).toBe(409);
    expect(stripeMocks.updateSubscription).not.toHaveBeenCalled();
  });

  it('reads the profile row through the rls scoped handle when the subscription has no stored customer', async () => {
    dbMocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        return [
          {
            status: 'active',
            plan_tier: 'team',
            stripe_subscription_id: 'sub_live123',
            stripe_customer_id: null,
          },
        ];
      }
      if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_123' }];
      return [];
    });

    const response = await POST(
      request({
        plan: 'team',
        billingInterval: 'monthly',
        seats: 20,
        previewToken: tokenFor(20),
      }),
    );

    expect(response.status).toBe(200);
    expect(getUserScopedDb).toHaveBeenCalledWith(expect.anything(), {
      resolveOrganization: false,
    });
    expect(dbMocks.query).toHaveBeenCalledWith(
      'select stripe_customer_id from profiles where id = $1 limit 1',
      [SCOPED_USER_ID],
    );
  });

  it('co-terms added seats with the current renewal, at the instant the preview quoted', async () => {
    await POST(
      request({ plan: 'team', billingInterval: 'monthly', seats: 20, previewToken: tokenFor(20) }),
    );

    const params = stripeMocks.updateSubscription.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(params['billing_cycle_anchor']).toBe('unchanged');
    expect(params['proration_behavior']).toBe('always_invoice');
    expect(params['proration_date']).toBe(PRORATION_DATE);
  });

  it.each([
    ['price today', { dueTodayCents: 29_999 }],
    ['tax line', { taxCents: 100, dueTodayCents: 30_000 }],
    ['renewal price', { recurringAmountCents: 38_000 }],
    ['price behind it', { priceId: 'price_team_old' }],
    ['currency', { currency: 'eur' }],
    ['renewal currency', { recurringCurrency: 'eur' }],
    ['tax treatment', { recurringTaxBehavior: 'inclusive' as const }],
  ])(
    'charges nothing when the agreed %s is not what the order would charge',
    async (_what, agreed) => {
      const response = await POST(
        request({
          plan: 'team',
          billingInterval: 'monthly',
          seats: 20,
          previewToken: tokenFor(20, 'team', agreed as Partial<typeof ADDED_SEATS_QUOTE>),
        }),
      );

      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        error: {
          code: 'upgrade_quote_stale',
          message: expect.stringContaining('Nothing was charged'),
        },
      });
      expect(stripeMocks.updateSubscription).not.toHaveBeenCalled();
    },
  );

  it('asks for the price again, instead of a dead end, once the agreed one has expired', async () => {
    const response = await POST(
      request({
        plan: 'team',
        billingInterval: 'monthly',
        seats: 20,
        previewToken: tokenFor(20, 'team', {}, Date.now() - 11 * 60_000),
      }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: 'upgrade_quote_stale' } });
    expect(stripeMocks.updateSubscription).not.toHaveBeenCalled();
  });

  it('charges nothing when the price cannot be confirmed', async () => {
    stripeMocks.createPreview.mockRejectedValueOnce(new Error('stripe unavailable'));

    const response = await POST(
      request({ plan: 'team', billingInterval: 'monthly', seats: 20, previewToken: tokenFor(20) }),
    );

    expect(response.status).toBe(503);
    expect(stripeMocks.updateSubscription).not.toHaveBeenCalled();
  });

  it('refuses an active store-owned plan before any Stripe lookup or mutation', async () => {
    dbMocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        return [
          {
            status: 'active',
            plan_tier: 'team',
            stripe_subscription_id: null,
            stripe_customer_id: 'cus_old',
            google_purchase_token: 'play-token-1',
          },
        ];
      }
      if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_old' }];
      return [];
    });

    const response = await POST(
      request({
        plan: 'team',
        billingInterval: 'monthly',
        seats: 20,
        previewToken: tokenFor(20),
      }),
    );

    expect(response.status).toBe(409);
    expect(stripeMocks.retrieveSubscription).not.toHaveBeenCalled();
    expect(stripeMocks.listSubscriptions).not.toHaveBeenCalled();
    expect(stripeMocks.updateSubscription).not.toHaveBeenCalled();
  });

  it('puts the seat count in the Stripe idempotency key', async () => {
    await POST(
      request({
        plan: 'team',
        billingInterval: 'monthly',
        seats: 20,
        previewToken: tokenFor(20),
      }),
    );

    const options = stripeMocks.updateSubscription.mock.calls[0]?.[2] as {
      idempotencyKey: string;
    };
    expect(options.idempotencyKey).toBe(
      `upgrade:sub_live123:price_team_usd:price_team_usd:20:${PRORATION_DATE}:none`,
    );
    expect(options.idempotencyKey).toContain(':20:');
  });

  it('refuses a preview token issued for a different seat count', async () => {
    const response = await POST(
      request({
        plan: 'team',
        billingInterval: 'monthly',
        seats: 200,
        previewToken: tokenFor(6),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { message: expect.stringMatching(/preview/i) },
    });
    expect(stripeMocks.updateSubscription).not.toHaveBeenCalled();
  });

  it('refuses a seat reduction before any Stripe mutation', async () => {
    const response = await POST(
      request({
        plan: 'team',
        billingInterval: 'monthly',
        seats: 2,
        previewToken: tokenFor(2),
      }),
    );

    expect(response.status).toBe(400);
    expect(stripeMocks.updateSubscription).not.toHaveBeenCalled();
  });

  it('refuses a cadence change before charging because Stripe would reset renewal', async () => {
    const response = await POST(
      request({
        plan: 'team',
        billingInterval: 'yearly',
        seats: 20,
        previewToken: tokenFor(20),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { message: expect.stringMatching(/keep your current monthly billing cadence/i) },
    });
    expect(stripeMocks.updateSubscription).not.toHaveBeenCalled();
  });

  it('fails the upgrade when Stripe did not apply the requested seat count', async () => {
    stripeMocks.updateSubscription.mockResolvedValue({
      id: 'sub_live123',
      pending_update: null,
      items: {
        data: [
          {
            price: {
              id: 'price_team_usd',
              recurring: { interval: 'month', interval_count: 1 },
            },
            quantity: 5,
          },
        ],
      },
    });

    const response = await POST(
      request({
        plan: 'team',
        billingInterval: 'monthly',
        seats: 20,
        previewToken: tokenFor(20),
      }),
    );

    expect(response.status).toBe(500);
  });

  it('still refuses a Team apply with no seat count', async () => {
    const response = await POST(
      request({ plan: 'team', billingInterval: 'monthly', previewToken: tokenFor(3) }),
    );

    expect(response.status).toBe(400);
    expect(stripeMocks.updateSubscription).not.toHaveBeenCalled();
  });

  it.each([
    [{ deletion_scheduled: true }, 'Cancel the account deletion to change your plan.'],
    [{ dispute_open: true }, 'Your plan is on hold while a payment dispute is open.'],
  ])('refuses a plan change while the account is held (%o)', async (state, message) => {
    const subscriptionRows = dbMocks.query.getMockImplementation()!;
    dbMocks.query.mockImplementation(async (sql: string, params?: unknown[]) =>
      sql.includes('as deletion_scheduled')
        ? [{ deletion_scheduled: false, dispute_open: false, ...state }]
        : subscriptionRows(sql, params),
    );

    const response = await POST(
      request({ plan: 'team', billingInterval: 'monthly', seats: 20, previewToken: tokenFor(20) }),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: { message } });
    expect(stripeMocks.updateSubscription).not.toHaveBeenCalled();
  });
});
