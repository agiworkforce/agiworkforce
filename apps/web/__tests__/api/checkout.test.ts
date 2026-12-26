import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/server/billing-waitlist-access');

const { mockCheckoutCreate, mockGetCheckoutPriceSelection, mockDbQuery } = vi.hoisted(() => ({
  mockCheckoutCreate: vi.fn(() => ({
    id: 'test-session-id',
    url: 'https://checkout.stripe.com/test',
  })),
  mockGetCheckoutPriceSelection: vi.fn(),
  mockDbQuery: vi.fn(),
}));

const waitlistAccessMocks = vi.hoisted(() => ({
  hasAccess: vi.fn(async () => true),
}));

// Checkout confirms the buyer's age before money moves; these cases are about a confirmed buyer.
const adultEligibilityMock = vi.hoisted(() => ({
  readAdultEligibilityState: vi.fn(async () => 'confirmed'),
}));
vi.mock('@/lib/server/adult-eligibility', () => adultEligibilityMock);

vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: vi.fn(() => null),
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: {
    getSubscription: vi.fn(() => null),
  },
}));

vi.mock('@/lib/server/localized-pricing-service', () => ({
  getCheckoutPriceSelection: (...args: unknown[]) => mockGetCheckoutPriceSelection(...args),
}));

const identityState = vi.hoisted(() => ({ userId: 'test-user-id' as string | null }));
vi.mock('@clerk/nextjs/server', () => ({
  auth: vi.fn(async () => ({ userId: identityState.userId, getToken: async () => 'jwt' })),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => {
    const { userId } = identityState;
    if (!userId) {
      const { createError } = await import('@/lib/errors');
      throw createError.unauthorized();
    }
    return {
      db: {
        query: mockDbQuery,
        execute: vi.fn().mockResolvedValue(1),
        transaction: vi.fn(async (fn: (db: unknown) => unknown) => fn({ query: mockDbQuery })),
      },
      userId,
      organizationId: null,
    };
  }),
}));

type FlagStoreModule = typeof import('@/lib/feature-flags/flag-store');
vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  getFlagDefinition: vi.fn(async () => null),
}));

vi.mock('@/lib/server/billing-waitlist-access', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  hasBillingWaitlistAccess: waitlistAccessMocks.hasAccess,
}));

vi.mock('stripe', () => {
  class MockStripe {
    checkout = {
      sessions: {
        create: mockCheckoutCreate,
        list: vi.fn(async () => ({ data: [] })),
        expire: vi.fn(),
      },
    };
    customers = {
      list: vi.fn(() => ({ data: [] })),
      // Checkout reads the stored customer before trusting it; these cases hold a live one.
      retrieve: vi.fn(async (id: string) => ({ id })),
    };
    subscriptions = {
      list: vi.fn(() => ({ data: [] })),
    };
  }
  return {
    default: MockStripe,
    errors: {
      StripeError: class StripeError extends Error {
        type = 'StripeError';
        code = 'test_code';
      },
    },
  };
});

const envSetup = vi.hoisted(() => {
  process.env['STRIPE_CHECKOUT_ENABLED'] = 'true';
  process.env['STRIPE_SECRET_KEY'] = 'sk_test_key';
  return {};
});
void envSetup;

import { POST } from '@/app/api/checkout/route';

describe('POST /api/checkout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env['STRIPE_SECRET_KEY'] = 'sk_test_key';
    process.env['STRIPE_CHECKOUT_ENABLED'] = 'true';
    mockGetCheckoutPriceSelection.mockResolvedValue({
      priceId: 'price_pro_monthly',
      currency: 'usd',
      amountMinor: 2_000,
    });
    mockDbQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) return [];
      if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_test123' }];
      return [];
    });
    identityState.userId = 'test-user-id';
    waitlistAccessMocks.hasAccess.mockResolvedValue(true);
  });

  it('should return 401 if user is not authenticated', async () => {
    identityState.userId = null;

    const request = new NextRequest('http://localhost/api/checkout', {
      method: 'POST',
      body: JSON.stringify({ plan: 'premium', billingInterval: 'monthly' }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
  });

  it('should validate request body', async () => {
    const request = new NextRequest('http://localhost/api/checkout', {
      method: 'POST',
      body: JSON.stringify({ plan: 'invalid', billingInterval: 'monthly' }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toMatch(/Invalid|plan/);
  });

  it('should create checkout session for valid request', async () => {
    const request = new NextRequest('http://localhost/api/checkout', {
      method: 'POST',
      body: JSON.stringify({ plan: 'premium', billingInterval: 'monthly' }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.url).toBeDefined();
  });

  it('should reject invalid/enterprise plan', async () => {
    const request = new NextRequest('http://localhost/api/checkout', {
      method: 'POST',
      body: JSON.stringify({ plan: 'enterprise', billingInterval: 'monthly' }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toMatch(/Invalid|plan/);
  });

  it('keeps Team sales-assisted until seat and organization provisioning is wired', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: 'team', billingInterval: 'monthly' }),
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGetCheckoutPriceSelection).not.toHaveBeenCalled();
    expect(mockCheckoutCreate).not.toHaveBeenCalled();
  });

  it('supports Ultra through the canonical plan schema', async () => {
    mockGetCheckoutPriceSelection.mockResolvedValueOnce({
      priceId: 'price_ultra_monthly',
      currency: 'usd',
      amountMinor: 20_000,
    });
    const response = await POST(
      new NextRequest('http://localhost/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: 'ultra', billingInterval: 'monthly' }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mockGetCheckoutPriceSelection).toHaveBeenCalledWith('ultra', 'monthly');
  });

  it('charges the USD catalog price wherever the buyer is and lets Stripe present the local currency', async () => {
    mockGetCheckoutPriceSelection.mockResolvedValueOnce({
      priceId: 'price_pro_monthly',
      currency: 'usd',
      amountMinor: 2_000,
    });
    const response = await POST(
      new NextRequest('http://localhost/api/checkout', {
        method: 'POST',
        headers: { 'x-vercel-ip-country': 'IN' },
        body: JSON.stringify({ plan: 'premium', billingInterval: 'monthly' }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mockGetCheckoutPriceSelection).toHaveBeenCalledWith('premium', 'monthly');
    const session = (
      mockCheckoutCreate.mock.calls as unknown as Array<[Record<string, unknown>]>
    )[0]?.[0];
    expect(session).not.toHaveProperty('currency');
    expect(session).toMatchObject({
      adaptive_pricing: { enabled: true },
      line_items: [{ price: 'price_pro_monthly', quantity: 1 }],
    });
  });

  it('collects tax and a business tax id on every checkout session', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: 'premium', billingInterval: 'monthly' }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mockCheckoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        automatic_tax: { enabled: true },
        tax_id_collection: { enabled: true },
        billing_address_collection: 'required',
        customer: 'cus_test123',
        customer_update: { address: 'auto', name: 'auto' },
      }),
    );
  });

  it('rejects a client-supplied currency instead of trusting a spoofable value', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/checkout', {
        method: 'POST',
        body: JSON.stringify({
          plan: 'premium',
          billingInterval: 'monthly',
          currency: 'inr',
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGetCheckoutPriceSelection).not.toHaveBeenCalled();
  });

  it('rejects annual checkout for monthly-only plans before selecting a price', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: 'premium', billingInterval: 'yearly' }),
      }),
    );

    expect(response.status).toBe(400);
    expect(mockGetCheckoutPriceSelection).not.toHaveBeenCalled();
  });

  it('refuses to send an active subscriber through a portal plan-change bypass', async () => {
    mockDbQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        return [
          {
            status: 'active',
            plan_tier: 'premium',
            stripe_customer_id: 'cus_test123',
            stripe_subscription_id: 'sub_test123',
          },
        ];
      }
      return [{ stripe_customer_id: 'cus_test123' }];
    });

    const response = await POST(
      new NextRequest('http://localhost/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: 'max', billingInterval: 'monthly' }),
      }),
    );

    expect(response.status).toBe(409);
    expect(mockCheckoutCreate).not.toHaveBeenCalled();
  });

  it('fails closed without creating a Stripe session when subscription lookup fails', async () => {
    mockDbQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from subscriptions')) {
        throw new Error('database unavailable');
      }
      if (sql.includes('account_status')) return [{ account_status: 'active' }];
      if (sql.includes('from profiles')) return [{ stripe_customer_id: 'cus_test123' }];
      return [];
    });

    const response = await POST(
      new NextRequest('http://localhost/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: 'premium', billingInterval: 'monthly' }),
      }),
    );

    expect(response.status).toBe(503);
    expect(mockCheckoutCreate).not.toHaveBeenCalled();
  });
});
