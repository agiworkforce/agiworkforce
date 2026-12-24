import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type BillingModule = typeof import('@/lib/support/tools/read/billing');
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

const mocks = vi.hoisted(() => ({
  subscriptions: [] as unknown[],
  payments: [] as unknown[],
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
    subscriptions: { list: vi.fn(async () => ({ data: mocks.subscriptions })) },
    paymentIntents: { list: vi.fn(async () => ({ data: mocks.payments })) },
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
vi.mock('@/lib/support/tools/read/billing', async (importOriginal) => ({
  ...(await importOriginal<BillingModule>()),
  readSubjectBilling: vi.fn(async () => ({ customerId: 'cus_test12345678' })),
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

const db = {
  transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn('tx')),
} as unknown as DatabaseAdapter;
const input = { userId: 'user_1', conversationId: '11111111-1111-4111-8111-111111111111' };

function subscription(status: string, price: string, metadata: Record<string, string> = {}) {
  return {
    id: `sub_${status}${price}`,
    status,
    created: 1,
    metadata,
    items: { data: [{ price: { id: price } }] },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.subscriptions = [];
  mocks.payments = [];
  mocks.plans = [];
});

describe('resyncSubscriptionFromStripe', () => {
  it('applies a paid subscription the account does not show, through the webhook path, and verifies it', async () => {
    mocks.subscriptions = [subscription('active', 'price_premium', { user_id: 'user_1' })];
    mocks.plans = ['free', 'premium'];
    const outcome = await resyncSubscriptionFromStripe(db, input);
    expect(mocks.apply).toHaveBeenCalledWith('tx', expect.anything(), mocks.subscriptions[0]);
    expect(outcome).toMatchObject({ kind: 'applied', planBefore: 'free', planAfter: 'premium' });
  });

  it('changes nothing when the account already shows the paid plan', async () => {
    mocks.subscriptions = [subscription('active', 'price_premium')];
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
});
