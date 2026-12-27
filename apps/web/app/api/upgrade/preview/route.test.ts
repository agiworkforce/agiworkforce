import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getBillingPlanPricing } from '@agiworkforce/types';
import openapi from '@/public/openapi.json';
import { PLAN_ENDING_CODE, SCHEDULED_CHANGE_PENDING_CODE } from '@/lib/validations/checkout';

const stripeMocks = vi.hoisted(() => ({
  retrieveSubscription: vi.fn(),
  listSubscriptions: vi.fn(),
  createInvoicePreview: vi.fn(),
  retrieveSchedule: vi.fn(),
}));

const pricingMocks = vi.hoisted(() => ({
  getPriceSelectionForCurrency: vi.fn(),
  getLocalizedPricingCatalog: vi.fn(),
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
vi.mock('@/lib/price-tier-mapping', () => ({
  resolvePlanTier: vi.fn((_metadata, priceId: string | null) =>
    priceId === 'price_max_monthly' ? 'max' : null,
  ),
}));
vi.mock('@/lib/server/localized-pricing-service', () => ({
  getPriceSelectionForCurrency: (...args: unknown[]) =>
    pricingMocks.getPriceSelectionForCurrency(...args),
  getLocalizedPricingCatalog: (...args: unknown[]) =>
    pricingMocks.getLocalizedPricingCatalog(...args),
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
    };
    subscriptionSchedules = { retrieve: stripeMocks.retrieveSchedule };
    invoices = {
      createPreview: stripeMocks.createInvoicePreview,
    };
  },
}));

import { POST } from './route';
import { getUserScopedDb } from '@/lib/server/rls-db';

function makeRequest(billingInterval: 'monthly' | 'yearly' = 'monthly') {
  return new NextRequest('https://agiworkforce.com/api/upgrade/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan: 'ultra', billingInterval }),
  });
}

function makeStripeSubscription() {
  return {
    id: 'sub_live123',
    customer: 'cus_123',
    status: 'active',
    currency: 'usd',
    metadata: { user_id: 'user_123', plan_tier: 'max' },
    items: {
      data: [
        {
          id: 'si_123',
          price: {
            id: 'price_max_monthly',
            recurring: { interval: 'month', interval_count: 1 },
          },
        },
      ],
    },
  };
}

function mockSubscriptionRow(row: Record<string, unknown>) {
  dbMocks.query.mockImplementation(async (sql: string) => {
    if (sql.includes('from subscriptions')) return [row];
    if (sql.includes('from profiles')) {
      return [{ stripe_customer_id: row['stripe_customer_id'] ?? null }];
    }
    return [];
  });
}

describe('POST /api/upgrade/preview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        return [
          {
            status: 'active',
            plan_tier: 'max',
            stripe_subscription_id: 'sub_live123',
            stripe_customer_id: 'cus_123',
          },
        ];
      }
      if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_123' }];
      return [];
    });
    dbMocks.execute.mockResolvedValue(1);
    stripeMocks.retrieveSubscription.mockResolvedValue(makeStripeSubscription());
    stripeMocks.listSubscriptions.mockResolvedValue({ data: [makeStripeSubscription()] });
    pricingMocks.getPriceSelectionForCurrency.mockResolvedValue({
      priceId: 'price_ultra_monthly',
      currency: 'usd',
      amountMinor: 20_000,
    });
    pricingMocks.getLocalizedPricingCatalog.mockResolvedValue({
      country: 'US',
      requestedCurrency: 'usd',
      plans: {
        ultra: {
          monthly: {
            amountMinor: 20_000,
            currency: 'usd',
            checkoutReady: true,
          },
        },
      },
    });
    stripeMocks.createInvoicePreview.mockResolvedValue({
      // The shape `billing_cycle_anchor: 'now'` actually returns: a proration
      // credit for unused time on the old plan, and the new plan's full period
      // as a NON-proration line. Both are charged today, and the cycle restarts.
      amount_due: 10_042,
      currency: 'usd',
      lines: {
        data: [
          {
            amount: -9_958,
            parent: { subscription_item_details: { proration: true } },
            taxes: [],
          },
          {
            amount: 20_000,
            parent: { subscription_item_details: { proration: false } },
            taxes: [],
          },
        ],
      },
    });
  });

  // Both fixtures are transcribed from real Anthropic upgrade invoices, so the
  // expected totals are what a production Stripe `always_invoice` upgrade
  // actually charged rather than a number derived from the same code under test.
  it('quotes the tax-inclusive proration total, matching a real invoice for a $20 plan upgraded to a $100 plan', async () => {
    // Invoice DGHE2KZA-0006: the $100 plan $100.00 (+$6.60 tax) and the unused $20 plan
    // -$19.36 (-$1.28 tax) => $85.96 charged.
    stripeMocks.createInvoicePreview.mockResolvedValue({
      amount_due: 18_596,
      currency: 'usd',
      lines: {
        data: [
          {
            amount: -1_936,
            parent: { subscription_item_details: { proration: true } },
            taxes: [{ amount: -128 }],
          },
          {
            amount: 10_000,
            parent: { subscription_item_details: { proration: false } },
            taxes: [{ amount: 660 }],
          },
        ],
      },
    });

    const response = await POST(makeRequest());
    expect(await response.json()).toMatchObject({ amountDueNowCents: 8_596 });
  });

  it('matches a real invoice for a $100 plan upgraded to a $200 plan', async () => {
    // Invoice DGHE2KZA-0007: the $200 plan $200.00 and the unused $100 plan -$89.13,
    // subtotal $110.87 with $7.32 tax => $118.19 charged.
    stripeMocks.createInvoicePreview.mockResolvedValue({
      amount_due: 31_819,
      currency: 'usd',
      lines: {
        data: [
          {
            amount: -8_913,
            parent: { subscription_item_details: { proration: true } },
            taxes: [{ amount: -588 }],
          },
          {
            amount: 20_000,
            parent: { subscription_item_details: { proration: false } },
            taxes: [{ amount: 1_320 }],
          },
        ],
      },
    });

    const response = await POST(makeRequest());
    expect(await response.json()).toMatchObject({ amountDueNowCents: 11_819 });
  });

  it('previews an owned live Stripe subscription', async () => {
    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      amountDueNowCents: 10_042,
      recurringAmountCents: 20_000,
      currency: 'usd',
      previewToken: expect.any(String),
    });
    expect(stripeMocks.retrieveSubscription).toHaveBeenCalledWith('sub_live123', {
      expand: ['items.data.price'],
    });
    const subscriptionDetails =
      stripeMocks.createInvoicePreview.mock.calls[0]?.[0]?.subscription_details;
    expect(subscriptionDetails).toMatchObject({
      proration_behavior: 'always_invoice',
    });
    expect(subscriptionDetails).toMatchObject({ billing_cycle_anchor: 'now' });
    // Stripe rejects proration_date alongside an anchor reset.
    expect(subscriptionDetails).not.toHaveProperty('proration_date');
  });

  it('quotes no price for a plan the customer cancelled in the Stripe portal', async () => {
    stripeMocks.retrieveSubscription.mockResolvedValue({
      ...makeStripeSubscription(),
      cancel_at_period_end: false,
      cancel_at: 1_788_000_000,
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatchObject({
      code: 'subscription_pending_cancellation',
      ends_at: 1_788_000_000,
    });
    expect(stripeMocks.createInvoicePreview).not.toHaveBeenCalled();
  });

  it('quotes no price while a plan change is scheduled, and says how to remove it', async () => {
    stripeMocks.retrieveSubscription.mockResolvedValue({
      ...makeStripeSubscription(),
      schedule: 'sub_sched_1',
    });
    stripeMocks.retrieveSchedule.mockResolvedValue({
      id: 'sub_sched_1',
      status: 'active',
      end_behavior: 'release',
      current_phase: { start_date: 100, end_date: 200 },
      phases: [
        { start_date: 100, end_date: 200, items: [] },
        { start_date: 200, end_date: 300, items: [] },
      ],
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatchObject({
      code: 'scheduled_change_pending',
      message: expect.stringContaining('Keep your current plan in Settings > Billing'),
    });
    expect(stripeMocks.createInvoicePreview).not.toHaveBeenCalled();
  });

  it('answers with the fields the public API description lists', async () => {
    const response = await POST(makeRequest());

    expect(Object.keys(await response.json()).sort()).toEqual(
      Object.keys(openapi.components.schemas.UpgradePreview.properties).sort(),
    );
  });

  it.each(['/upgrade/preview', '/upgrade'] as const)(
    'names the 409 refusals of %s in the public API description',
    (path) => {
      const { description } = openapi.paths[path].post.responses['409'];

      expect(description).toContain(PLAN_ENDING_CODE);
      expect(description).toContain(SCHEDULED_CHANGE_PENDING_CODE);
    },
  );

  it('quotes the renewal at the USD catalog price, tax-exclusive', async () => {
    pricingMocks.getPriceSelectionForCurrency.mockResolvedValue({
      priceId: 'price_ultra_monthly',
      currency: 'usd',
      amountMinor: 20_000,
    });
    expect(await (await POST(makeRequest())).json()).toMatchObject({
      recurringAmountCents: 20_000,
      recurringCurrency: 'usd',
      recurringTaxBehavior: 'exclusive',
    });
  });

  it('reads the profile row through the rls scoped handle when the subscription has no stored customer', async () => {
    dbMocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        return [
          {
            status: 'active',
            plan_tier: 'max',
            stripe_subscription_id: 'sub_live123',
            stripe_customer_id: null,
          },
        ];
      }
      if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_123' }];
      return [];
    });

    await POST(makeRequest());

    expect(getUserScopedDb).toHaveBeenCalledWith(expect.anything(), {
      resolveOrganization: false,
    });
    expect(dbMocks.query).toHaveBeenCalledWith(
      'select stripe_customer_id from profiles where id = $1 limit 1',
      [SCOPED_USER_ID],
    );
  });

  it('returns localized full-price checkout for an ended organization-managed plan', async () => {
    mockSubscriptionRow({
      status: 'canceled',
      plan_tier: 'max',
      stripe_subscription_id: null,
      stripe_customer_id: null,
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: {
        code: 'checkout_required',
      },
      checkout: {
        amountDueNowCents: 20_000,
        recurringAmountCents: 20_000,
        currency: 'usd',
      },
    });
    expect(pricingMocks.getLocalizedPricingCatalog).toHaveBeenCalledWith('US');
    expect(stripeMocks.retrieveSubscription).not.toHaveBeenCalled();
    expect(stripeMocks.listSubscriptions).not.toHaveBeenCalled();
  });

  it('sends a genuine free user to localized full-price checkout', async () => {
    dbMocks.query.mockImplementation(async (sql: string) =>
      sql.includes('from subscriptions') ? [] : [],
    );

    const response = await POST(makeRequest());

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { code: 'checkout_required' },
      checkout: {
        amountDueNowCents: 20_000,
        recurringAmountCents: 20_000,
        currency: 'usd',
      },
    });
    expect(stripeMocks.listSubscriptions).not.toHaveBeenCalled();
    expect(stripeMocks.createInvoicePreview).not.toHaveBeenCalled();
  });

  it('moves a yearly Premium subscriber onto the monthly price, crediting the unused year', async () => {
    mockSubscriptionRow({
      status: 'active',
      plan_tier: 'premium',
      stripe_subscription_id: 'sub_live123',
      stripe_customer_id: 'cus_123',
    });
    const yearlyPro = {
      ...makeStripeSubscription(),
      metadata: { user_id: 'user_123', plan_tier: 'premium' },
      items: {
        data: [
          {
            id: 'si_123',
            price: { id: 'price_pro_yearly', recurring: { interval: 'year', interval_count: 1 } },
          },
        ],
      },
    };
    stripeMocks.retrieveSubscription.mockResolvedValue(yearlyPro);
    stripeMocks.listSubscriptions.mockResolvedValue({ data: [yearlyPro] });
    pricingMocks.getPriceSelectionForCurrency.mockResolvedValue({
      priceId: 'price_max_monthly',
      currency: 'usd',
      amountMinor: 10_000,
    });
    stripeMocks.createInvoicePreview.mockResolvedValue({
      currency: 'usd',
      lines: {
        data: [
          {
            amount: -18_300,
            parent: { subscription_item_details: { proration: true } },
            taxes: [],
          },
          {
            amount: 10_000,
            parent: { subscription_item_details: { proration: false } },
            taxes: [],
          },
        ],
      },
    });

    const response = await POST(
      new NextRequest('https://agiworkforce.com/api/upgrade/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: 'max', billingInterval: 'monthly' }),
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      amountDueNowCents: 0,
      charge: { totalCents: -8_300, totalDueTodayCents: 0, creditToBalanceCents: 8_300 },
      grandfatheredNotice: expect.stringContaining(
        `If you already pay yearly for ${getBillingPlanPricing('premium').label}, nothing changes.`,
      ),
    });
    expect(stripeMocks.createInvoicePreview).toHaveBeenCalledWith(
      expect.objectContaining({
        subscription_details: expect.objectContaining({
          items: [{ id: 'si_123', price: 'price_max_monthly', quantity: 1 }],
          billing_cycle_anchor: 'now',
        }),
      }),
    );
  });

  it('refuses yearly billing for an individual plan before reading billing state', async () => {
    const response = await POST(makeRequest('yearly'));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: {
        message: expect.stringContaining(
          `${getBillingPlanPricing('ultra').label} is not sold with yearly billing`,
        ),
      },
    });
    expect(stripeMocks.createInvoicePreview).not.toHaveBeenCalled();
  });

  it('fails closed when subscription state cannot be verified', async () => {
    dbMocks.query.mockReset().mockRejectedValue(new Error('database unavailable'));

    const response = await POST(makeRequest());

    expect(response.status).toBe(503);
    expect(stripeMocks.listSubscriptions).not.toHaveBeenCalled();
    expect(stripeMocks.createInvoicePreview).not.toHaveBeenCalled();
  });

  it('does not recover an active subscription whose billing owner is unverified', async () => {
    mockSubscriptionRow({
      status: 'active',
      plan_tier: 'max',
      stripe_subscription_id: 'not-a-stripe-subscription-id',
      stripe_customer_id: 'cus_123',
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(409);
    expect(stripeMocks.listSubscriptions).not.toHaveBeenCalled();
    expect(stripeMocks.createInvoicePreview).not.toHaveBeenCalled();
  });

  it('sends an ended Apple subscription to full-price checkout, never Stripe proration', async () => {
    mockSubscriptionRow({
      status: 'expired',
      plan_tier: 'max',
      stripe_subscription_id: null,
      stripe_customer_id: null,
      apple_original_transaction_id: 'apple-tx-ended',
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: 'checkout_required' } });
    expect(stripeMocks.listSubscriptions).not.toHaveBeenCalled();
    expect(stripeMocks.createInvoicePreview).not.toHaveBeenCalled();
  });

  describe('Team seat changes', () => {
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

    function teamRequest(seats?: number, billingInterval: 'monthly' | 'yearly' = 'monthly') {
      return new NextRequest('https://agiworkforce.com/api/upgrade/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: 'team',
          billingInterval,
          ...(seats === undefined ? {} : { seats }),
        }),
      });
    }

    beforeEach(() => {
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
      stripeMocks.retrieveSubscription.mockResolvedValue(teamSubscription(5));
      pricingMocks.getPriceSelectionForCurrency.mockResolvedValue({
        priceId: 'price_team_usd',
        currency: 'usd',
        amountMinor: 2_000,
      });
    });

    it('prices a seat increase at the requested quantity, not the current one', async () => {
      const response = await POST(teamRequest(12));

      expect(response.status).toBe(200);
      expect(stripeMocks.createInvoicePreview).toHaveBeenCalledWith(
        expect.objectContaining({
          subscription_details: expect.objectContaining({
            items: [{ id: 'si_123', price: 'price_team_usd', quantity: 12 }],
          }),
        }),
      );
    });

    it('co-terms a seat increase and quotes only the prorated seats due today', async () => {
      stripeMocks.createInvoicePreview.mockResolvedValue({
        currency: 'usd',
        starting_balance: 0,
        lines: {
          data: [
            {
              amount: 7_000,
              description: 'Remaining time on 7 x Team',
              period: { start: 1_788_000_000, end: 1_789_500_000 },
              parent: { subscription_item_details: { proration: true } },
              taxes: [{ amount: 700 }],
            },
            {
              amount: 24_000,
              description: '12 x Team (next period)',
              period: { start: 1_789_500_000, end: 1_792_000_000 },
              parent: { subscription_item_details: { proration: false } },
              taxes: [{ amount: 2_400 }],
            },
          ],
        },
      });

      const response = await POST(teamRequest(12));
      const body = (await response.json()) as {
        amountDueNowCents: number;
        charge: { lineItems: unknown[]; renewsAt: string | null };
      };

      expect(body.amountDueNowCents).toBe(7_700);
      expect(body.charge.lineItems).toHaveLength(1);
      expect(body.charge.renewsAt).toBe(new Date(1_789_500_000 * 1000).toISOString());
      const details = stripeMocks.createInvoicePreview.mock.calls.at(-1)?.[0]?.subscription_details;
      expect(details).toMatchObject({
        billing_cycle_anchor: 'unchanged',
        proration_behavior: 'always_invoice',
        proration_date: expect.any(Number),
      });
    });

    it('quotes the recurring amount as unit price x seats', async () => {
      const response = await POST(teamRequest(12));

      expect(await response.json()).toMatchObject({
        recurringAmountCents: 24_000,
        seats: 12,
      });
    });

    it('refuses a cadence change because Stripe would reset the renewal date', async () => {
      const response = await POST(teamRequest(12, 'yearly'));

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: { message: expect.stringMatching(/keep your current monthly billing cadence/i) },
      });
      expect(stripeMocks.createInvoicePreview).not.toHaveBeenCalled();
    });

    it('refuses a seat reduction rather than issuing an unscoped credit', async () => {
      const response = await POST(teamRequest(2));

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: { message: expect.stringMatching(/Reduce seats from Settings/i) },
      });
      expect(stripeMocks.createInvoicePreview).not.toHaveBeenCalled();
    });

    it('refuses a no-op seat change', async () => {
      const response = await POST(teamRequest(5));

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: { message: expect.stringMatching(/already has 5 seats/i) },
      });
      expect(stripeMocks.createInvoicePreview).not.toHaveBeenCalled();
    });

    it('refuses a Team preview with no seat count', async () => {
      const response = await POST(teamRequest());

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: { message: expect.stringMatching(/seats/i) },
      });
      expect(stripeMocks.createInvoicePreview).not.toHaveBeenCalled();
    });
  });
});
