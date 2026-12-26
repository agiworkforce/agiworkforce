import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type LoggerModule = typeof import('@/lib/logger');
type StripeClientModule = typeof import('@/lib/server/stripe-client');
type StripeUpgradeSubscriptionModule = typeof import('@/lib/server/stripe-upgrade-subscription');

/**
 * The plan-change preview never presents a catalog price as an amount due: a
 * downgrade gets the exact renewal price from the billing plan-change state, and a
 * purchase or an upgrade gets the list price, labelled, with the amount due left
 * to checkout.
 */

const mocks = vi.hoisted(() => ({
  bundle: null as unknown,
  state: null as unknown,
  requireManaged: vi.fn(),
}));

type PlanChangeModule = typeof import('@/lib/server/stripe-plan-change');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitlementBundle: vi.fn(async () => mocks.bundle),
}));
vi.mock('@/lib/server/stripe-client', async (importOriginal) => ({
  ...(await importOriginal<StripeClientModule>()),
  getStripeClientOrNull: () => ({}),
}));
vi.mock('@/lib/server/stripe-upgrade-subscription', async (importOriginal) => ({
  ...(await importOriginal<StripeUpgradeSubscriptionModule>()),
  requireManagedStripeSubscription: mocks.requireManaged,
}));
vi.mock('@/lib/server/stripe-plan-change', async (importOriginal) => ({
  ...(await importOriginal<PlanChangeModule>()),
  readPlanChangeState: vi.fn(async () => mocks.state),
}));

const { planChangePreviewTool } = await import('../propose/subscription');

const context = {
  db: {} as DatabaseAdapter,
  viewer: { kind: 'customer' as const, userId: 'user_1', sessionKey: 'user_1' },
  subject: {
    conversationId: '11111111-1111-4111-8111-111111111111',
    ticketId: null,
    accountUserId: 'user_1',
  },
  now: new Date('2026-12-13T00:00:00Z'),
};

function paidOn(plan: string) {
  return {
    plan,
    entitled: true,
    seatSource: null,
    subscription: {
      plan_tier: plan,
      status: 'active',
      stripe_subscription_id: 'sub_test1234567890',
      apple_original_transaction_id: null,
      google_purchase_token: null,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireManaged.mockResolvedValue({});
});

describe('subscription.plan_change_preview', () => {
  it('gives a downgrade the exact renewal price and start date from billing', async () => {
    mocks.bundle = paidOn('max');
    mocks.state = {
      plan: 'max',
      periodEnd: '2027-01-10T00:00:00.000Z',
      downgradeBlock: null,
      downgradeTargets: [
        { plan: 'premium', price: { amountCents: 2_000, currency: 'usd', interval: 'monthly' } },
      ],
    };
    const outcome = await planChangePreviewTool.run(context, {
      plan: 'premium',
      billingInterval: 'monthly',
    });
    expect(outcome.findings).toMatchObject({
      direction: 'downgrade',
      renewal_price: '$20.00 per month',
      starts_on: 'Jan 10, 2027',
    });
    expect(outcome.findings).not.toHaveProperty('list_price');
  });

  it('refuses a downgrade billing does not offer', async () => {
    mocks.bundle = paidOn('max');
    mocks.state = {
      plan: 'max',
      periodEnd: '2027-01-10T00:00:00.000Z',
      downgradeBlock: 'pending_cancellation',
      downgradeTargets: [],
    };
    const outcome = await planChangePreviewTool.run(context, {
      plan: 'premium',
      billingInterval: 'monthly',
    });
    expect(outcome).toMatchObject({ status: 'refused', errorCode: 'pending_cancellation' });
  });

  it('labels an upgrade’s price as the list price and leaves the amount due to checkout', async () => {
    mocks.bundle = paidOn('premium');
    const outcome = await planChangePreviewTool.run(context, {
      plan: 'max',
      billingInterval: 'monthly',
    });
    expect(outcome.findings).toMatchObject({
      direction: 'upgrade',
      list_price: expect.stringMatching(/per month, before tax$/),
      amount_due: 'Shown exactly at checkout before the customer pays; it is not computed here.',
      checkout_url: '/settings/billing',
    });
    expect(outcome.findings).not.toHaveProperty('catalog_price');
  });

  it.each(['premium', 'max'])(
    'does not offer a personal %s plan an upgrade to Team that billing refuses',
    async (plan) => {
      mocks.bundle = paidOn(plan);
      const outcome = await planChangePreviewTool.run(context, {
        plan: 'team',
        billingInterval: 'monthly',
        seats: 5,
      });
      expect(outcome).toMatchObject({
        status: 'refused',
        errorCode: 'personal_to_organization',
        findings: { contact_at: '/contact-sales' },
      });
    },
  );

  it.each(['premium', 'max', 'ultra'] as const)(
    'does not offer a Team plan a move to a personal %s plan that billing refuses',
    async (plan) => {
      mocks.bundle = paidOn('team');
      mocks.state = {
        plan: 'team',
        periodEnd: '2027-01-10T00:00:00.000Z',
        downgradeBlock: 'organization_plan',
        downgradeTargets: [],
      };
      const outcome = await planChangePreviewTool.run(context, {
        plan,
        billingInterval: 'monthly',
      });
      expect(outcome).toMatchObject({
        status: 'refused',
        errorCode: 'organization_to_personal',
        findings: { contact_at: '/contact-sales' },
      });
    },
  );

  it('never multiplies a per-seat price by the seat count', async () => {
    mocks.bundle = { plan: 'free', entitled: false, seatSource: null, subscription: null };
    const outcome = await planChangePreviewTool.run(context, {
      plan: 'team',
      billingInterval: 'monthly',
      seats: 5,
    });
    expect(outcome.findings).toMatchObject({
      seats: 5,
      list_price: expect.stringMatching(/ per seat per month, before tax$/),
      checkout_url: '/pricing',
    });
  });
});
