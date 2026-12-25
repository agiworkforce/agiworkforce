import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  createSession: vi.fn(),
  expireSession: vi.fn(),
  retrieveSession: vi.fn(),
  applied: vi.fn(),
  clear: vi.fn(),
  createCustomer: vi.fn(),
  released: vi.fn(),
  waitlistAccess: vi.fn(),
  entitledPlan: vi.fn(),
  claim: vi.fn(),
  record: vi.fn(),
  retrieveSubscription: vi.fn(async () => ({ currency: 'usd' })),
  audit: vi.fn(),
  getUserScopedDb: vi.fn(),
  evaluateActiveWorkspacePolicy: vi.fn(
    async (
      ..._args: unknown[]
    ): Promise<{
      allowed: boolean;
      code: string;
      reason: string;
      obligations: unknown[];
      organizationId: string | null;
    }> => ({
      allowed: true,
      code: 'unscoped',
      reason: 'No workspace policy applies to this request.',
      obligations: [],
      organizationId: null,
    }),
  ),
}));

vi.mock('server-only', () => ({}));
type CreditPurchaseServiceModule = typeof import('@/lib/services/credit-purchase-service');
vi.mock('@/lib/services/credit-purchase-service', async (importOriginal) => ({
  ...(await importOriginal<CreditPurchaseServiceModule>()),
  claimCreditCheckout: mocks.claim,
  recordCreditCheckout: mocks.record,
  isCreditPurchaseApplied: mocks.applied,
  clearCreditCheckout: mocks.clear,
}));
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitledPlanTier: mocks.entitledPlan,
}));
type PlatformLeversModule = typeof import('@/lib/feature-flags/platform-levers');
type WaitlistAccessModule = typeof import('@/lib/server/billing-waitlist-access');
vi.mock('@/lib/feature-flags/platform-levers', async (importOriginal) => ({
  ...(await importOriginal<PlatformLeversModule>()),
  platformLeverOn: (key: string) =>
    key === 'platform.pay_per_use'
      ? mocks.released()
      : Promise.resolve(process.env['STRIPE_CHECKOUT_ENABLED'] === '1'),
}));
vi.mock('@/lib/server/billing-waitlist-access', async (importOriginal) => ({
  ...(await importOriginal<WaitlistAccessModule>()),
  hasBillingWaitlistAccess: mocks.waitlistAccess,
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: (...args: unknown[]) => mocks.getUserScopedDb(...args),
}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: vi.fn(() => ({})) }));
vi.mock('@/lib/services/organization-policy-gate', () => ({
  evaluateActiveWorkspacePolicy: (...args: unknown[]) =>
    mocks.evaluateActiveWorkspacePolicy(...args),
}));
vi.mock('@/lib/security-audit', () => ({
  recordAuditEvent: (...args: unknown[]) => mocks.audit(...args),
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(),
}));
vi.mock('@shared/utils/env', () => ({
  getOptionalEnv: vi.fn((name: string) =>
    name === 'STRIPE_SECRET_KEY' ? 'sk_test_dummy' : undefined,
  ),
  requireEnv: vi.fn((name: string) =>
    name === 'NEXT_PUBLIC_APP_URL' ? 'https://agiworkforce.com' : 'sk_test_dummy',
  ),
}));
vi.mock('stripe', () => ({
  default: class StripeMock {
    checkout = {
      sessions: {
        create: mocks.createSession,
        expire: mocks.expireSession,
        retrieve: mocks.retrieveSession,
      },
    };
    customers = { create: mocks.createCustomer };
    subscriptions = { retrieve: mocks.retrieveSubscription };
  },
}));

import { POST } from './route';
import { TOP_UP_CONVERSION } from '@agiworkforce/types';
import { createError } from '@/lib/errors';
import {
  WITHDRAWAL_CONSENT_STATEMENT,
  WITHDRAWAL_CONSENT_VERSION,
} from '@/lib/billing/withdrawal-consent';

const BILLING_ROW = {
  plan_tier: 'premium',
  status: 'active',
  stripe_customer_id: 'cus_123',
  stripe_subscription_id: 'sub_123',
};

const FREE_BUYER = { ...BILLING_ROW, plan_tier: 'free', stripe_subscription_id: null };

function request(amountUsd: unknown) {
  return new NextRequest('https://agiworkforce.com/api/billing/top-up', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': 'topup-request-123',
    },
    body: JSON.stringify({ amountUsd }),
  });
}

function ledgerState(state: { billing?: Record<string, unknown> | null; onHold?: boolean }) {
  mocks.query.mockImplementation(async (sql: string) => {
    if (sql.includes('from subscriptions'))
      return state.billing === null ? [] : [state.billing ?? BILLING_ROW];
    if (sql.includes('usage_credits_held_at')) return [{ on_hold: state.onHold === true }];
    return [];
  });
}

describe('POST /api/billing/top-up', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env['STRIPE_CHECKOUT_ENABLED'] = '1';
    mocks.getUserScopedDb.mockResolvedValue({
      db: { query: mocks.query, execute: mocks.query },
      userId: 'user_123',
      organizationId: null,
    });
    ledgerState({});
    mocks.released.mockResolvedValue(true);
    mocks.waitlistAccess.mockResolvedValue(true);
    mocks.entitledPlan.mockResolvedValue('free');
    mocks.claim.mockResolvedValue({ status: 'claimed', hasSettledPayment: true });
    mocks.record.mockResolvedValue(true);
    mocks.applied.mockResolvedValue(false);
    mocks.retrieveSession.mockResolvedValue({ id: 'cs_123', status: 'open' });
    mocks.createCustomer.mockResolvedValue({ id: 'cus_new' });
    mocks.createSession.mockResolvedValue({
      id: 'cs_123',
      url: 'https://checkout.stripe.com/c/pay/cs_123',
    });
  });

  it('creates a $20 checkout for exactly 1,600 credits with charge-visible metadata', async () => {
    const response = await POST(request(20));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      url: 'https://checkout.stripe.com/c/pay/cs_123',
      amountUsd: 20,
      topUpUnits: 1_600,
      priceCents: 2_000,
      discountPercent: 0,
    });
    const metadata = {
      type: 'credit_topup',
      user_id: 'user_123',
      conversion: TOP_UP_CONVERSION,
      amount_usd: '20',
      price_cents: '2000',
      discount_percent: '0',
      credit_amount_cents: '800',
      top_up_units: '1600',
      auto_reload: 'false',
      attempt: 'topup-request-123',
      withdrawal_consent_version: WITHDRAWAL_CONSENT_VERSION,
    };
    expect(mocks.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'payment',
        customer: 'cus_123',
        client_reference_id: 'user_123',
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'usd',
              unit_amount: 2_000,
              tax_behavior: 'exclusive',
              product_data: { name: 'AGI top-up, 1,600 credits', description: '1,600 credits' },
            },
          },
        ],
        metadata,
        payment_intent_data: { metadata },
        automatic_tax: { enabled: true },
        adaptive_pricing: { enabled: true },
        consent_collection: { terms_of_service: 'required' },
        custom_text: {
          terms_of_service_acceptance: {
            message: expect.stringContaining(WITHDRAWAL_CONSENT_STATEMENT),
          },
        },
      }),
      { idempotencyKey: 'topup:user_123:20:topup-request-123' },
    );
    expect(mocks.createSession.mock.calls[0]?.[0]).not.toHaveProperty('currency');
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_123',
        eventType: 'checkout_started',
        detail: expect.objectContaining({ resourceType: 'credit_topup', count: 1_600 }),
      }),
    );
  });

  it('charges the discounted pack price while granting the full pack', async () => {
    const response = await POST(request(100));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      amountUsd: 100,
      topUpUnits: 8_000,
      priceCents: 9_000,
      discountPercent: 10,
    });
    expect(mocks.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [
          expect.objectContaining({
            price_data: expect.objectContaining({
              unit_amount: 9_000,
              product_data: {
                name: 'AGI top-up, 8,000 credits',
                description: '8,000 credits, 10% off',
              },
            }),
          }),
        ],
        metadata: expect.objectContaining({
          price_cents: '9000',
          discount_percent: '10',
          credit_amount_cents: '4000',
          top_up_units: '8000',
        }),
      }),
      expect.anything(),
    );
  });

  it.each([9, 1_001, 20.5, '20', null])(
    'rejects %s outside whole dollars from $10 to $1,000 before Stripe',
    async (amountUsd) => {
      const response = await POST(request(amountUsd));

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: { message: 'Choose a whole-dollar top-up from $10 to $1000.' },
      });
      expect(mocks.createSession).not.toHaveBeenCalled();
    },
  );

  it('takes the one checkout slot before Stripe, and names the session in it after', async () => {
    expect((await POST(request(250))).status).toBe(200);

    expect(mocks.claim).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_123',
        customerId: 'cus_123',
        amountUsd: 250,
        key: 'topup-request-123',
      }),
    );
    expect(mocks.claim.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.createSession.mock.invocationCallOrder[0]!,
    );
    expect(mocks.record).toHaveBeenCalledWith(expect.anything(), 'user_123', {
      key: 'topup-request-123',
      amountUsd: 250,
      sessionId: 'cs_123',
    });
    // A buyer with a settled payment keeps every way to pay.
    const session = mocks.createSession.mock.calls[0]?.[0];
    expect(session).not.toHaveProperty('payment_method_types');
    expect(session).not.toHaveProperty('wallet_options');
  });

  it.each([
    [{ status: 'over_limit', roomUsd: 100, hasSettledPayment: true }, 400, 'up to $100 more today'],
    [{ status: 'over_limit', roomUsd: 5, hasSettledPayment: false }, 400, 'is 7 days old'],
    [{ status: 'opening' }, 409, 'Another credit checkout'],
    [{ status: 'settling' }, 409, 'still being confirmed'],
  ])('opens nothing when the slot answers %o', async (claim, status, message) => {
    mocks.claim.mockResolvedValue(claim);

    const response = await POST(request(50));

    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({
      error: { message: expect.stringContaining(message) },
    });
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('opens nothing when the slot cannot be read, and closes a session that lost it', async () => {
    mocks.claim.mockRejectedValueOnce(new Error('connection lost'));
    expect((await POST(request(50))).status).toBe(503);
    expect(mocks.createSession).not.toHaveBeenCalled();

    mocks.record.mockResolvedValue(false);
    expect((await POST(request(50))).status).toBe(409);
    expect(mocks.expireSession).toHaveBeenCalledWith('cs_123');
  });

  it('sends no one back to a checkout whose credits are already booked', async () => {
    mocks.record.mockResolvedValue(false);
    mocks.applied.mockResolvedValue(true);
    mocks.retrieveSession.mockResolvedValue({ id: 'cs_123', status: 'complete' });

    const response = await POST(request(50));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { message: expect.stringContaining('This purchase is complete') },
    });
    expect(mocks.expireSession).not.toHaveBeenCalled();
    expect(mocks.clear).toHaveBeenCalledWith(expect.anything(), 'user_123', {
      key: 'topup-request-123',
      amountUsd: 50,
    });
  });

  it('refuses checkout while paid checkout is switched off', async () => {
    process.env['STRIPE_CHECKOUT_ENABLED'] = 'false';

    const response = await POST(request(20));

    expect(response.status).toBe(503);
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('refuses a caller with no session before reading anything', async () => {
    mocks.getUserScopedDb.mockRejectedValueOnce(createError.unauthorized());

    const response = await POST(request(20));

    expect(response.status).toBe(401);
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('sells a top-up to a plan still billed in an earlier currency, in USD, without reading that currency', async () => {
    mocks.retrieveSubscription.mockResolvedValueOnce({ currency: 'INR' });

    const response = await POST(request(20));

    expect(response.status).toBe(200);
    expect(mocks.retrieveSubscription).not.toHaveBeenCalled();
    expect(mocks.createSession).toHaveBeenCalledTimes(1);
  });

  it('refuses a top-up once the workspace billing hold blocks new paid usage', async () => {
    mocks.evaluateActiveWorkspacePolicy.mockResolvedValueOnce({
      allowed: false,
      code: 'billing_past_due',
      reason: 'New paid usage is on hold: payment is 65 days past due.',
      obligations: [],
      organizationId: 'org_1',
    });

    const response = await POST(request(20));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { message: expect.stringContaining('65 days past due') },
    });
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('refuses a top-up with a 503 when the workspace billing status cannot be confirmed', async () => {
    mocks.evaluateActiveWorkspacePolicy.mockResolvedValueOnce({
      allowed: false,
      code: 'workspace_policy_unavailable',
      reason: 'We could not confirm your workspace billing status, so this purchase was stopped.',
      obligations: [],
      organizationId: null,
    });

    const response = await POST(request(20));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: 'SERVICE_UNAVAILABLE' } });
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('rejects a plan with no Stripe or store billing owner, such as an organization-managed one', async () => {
    ledgerState({
      billing: { ...BILLING_ROW, stripe_customer_id: null, stripe_subscription_id: null },
    });

    const response = await POST(request(20));
    expect(response.status).toBe(400);
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('refuses a top-up while bought credits are on hold for review', async () => {
    ledgerState({ onHold: true });

    const response = await POST(request(20));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { message: expect.stringContaining('on hold while we check a purchase') },
    });
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  describe('without a plan', () => {
    it.each([
      ['on Free', FREE_BUYER],
      ['with no subscription at all', null],
    ])(
      'sells credits %s, turns them on and asks the bank to confirm the payer',
      async (_, billing) => {
        ledgerState({ billing });
        mocks.claim.mockResolvedValue({ status: 'claimed', hasSettledPayment: false });

        const response = await POST(request(10));

        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ topUpUnits: 800, priceCents: 1_000 });
        expect(mocks.createSession.mock.calls[0]?.[0]).toMatchObject({
          mode: 'payment',
          metadata: { user_id: 'user_123', turns_on_usage_credits: 'true' },
          payment_intent_data: {
            metadata: { user_id: 'user_123', turns_on_usage_credits: 'true' },
          },
          payment_method_types: ['card'],
          payment_method_options: { card: { request_three_d_secure: 'any' } },
          wallet_options: { link: { display: 'never' } },
        });
      },
    );

    it('sells nothing while the release switch is off', async () => {
      mocks.released.mockResolvedValue(false);
      ledgerState({ billing: FREE_BUYER });

      expect((await POST(request(10))).status).toBe(400);
      expect(mocks.createSession).not.toHaveBeenCalled();
    });

    it('sells nothing to a person whose plan is a seat someone else pays for', async () => {
      mocks.entitledPlan.mockResolvedValue('team');
      ledgerState({ billing: null });

      expect((await POST(request(10))).status).toBe(400);
      expect(mocks.createSession).not.toHaveBeenCalled();
    });

    it('sells nothing to an account the staged release of plans has not let in', async () => {
      mocks.waitlistAccess.mockResolvedValue(false);
      ledgerState({ billing: FREE_BUYER });

      expect((await POST(request(10))).status).toBe(403);
      expect(mocks.createSession).not.toHaveBeenCalled();
    });
  });

  it.each([
    [{ deletion_scheduled: true }, 'Cancel the account deletion to buy credits.'],
    [{ dispute_open: true }, 'Your plan is on hold while a payment dispute is open.'],
  ])('refuses a top-up while the account is held (%o)', async (state, message) => {
    const ledgerRows = mocks.query.getMockImplementation()!;
    mocks.query.mockImplementation(async (sql: string, ...rest: unknown[]) =>
      sql.includes('as deletion_scheduled')
        ? [{ deletion_scheduled: false, dispute_open: false, ...state }]
        : ledgerRows(sql, ...rest),
    );

    const response = await POST(request(20));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: { message } });
    expect(mocks.createSession).not.toHaveBeenCalled();
  });
});
