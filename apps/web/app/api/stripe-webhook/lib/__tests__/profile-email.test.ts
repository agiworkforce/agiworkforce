import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  allocateCredits: vi.fn(),
  carryUpgradeCredits: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: {
    allocateCreditsForPeriod: mocks.allocateCredits,
    carryCreditsForUpgradePeriod: mocks.carryUpgradeCredits,
  },
}));
vi.mock('@/lib/services/credit-service', async (importOriginal) => ({
  ...(await importOriginal<CreditServiceModule>()),
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),
  CreditService: {},
}));
vi.mock('@/lib/price-tier-mapping', async (importOriginal) => ({
  ...(await importOriginal<PriceTierMappingModule>()),
  resolvePlanTier: () => 'premium',
  isValidPlanTier: (tier: unknown) => tier === 'premium',
  isPriceIdRegistered: () => true,
  getTierMapping: () => ({ price_pro_monthly: { tier: 'premium', interval: 'monthly' } }),
  getEnterpriseProductId: () => null,
  isEnterpriseProductId: () => false,
}));

import { ensureProfileExists, upsertSubscriptionFromSession } from '../db';
type LoggerModule = typeof import('@/lib/logger');
type CreditServiceModule = typeof import('@/lib/services/credit-service');
type PriceTierMappingModule = typeof import('@/lib/price-tier-mapping');

const UNVERIFIED_EMAIL = 'someone-else@example.com';

function makeStripe() {
  return {
    checkout: {
      sessions: { retrieve: vi.fn().mockResolvedValue({ id: 'cs_1', total_details: null }) },
    },
    customers: {
      retrieve: vi.fn().mockResolvedValue({ id: 'cus_1', email: UNVERIFIED_EMAIL, deleted: false }),
    },
    invoices: { list: async () => ({ has_more: false, data: [] }) },
    subscriptions: {
      retrieve: vi.fn().mockResolvedValue({
        id: 'sub_live_1',
        status: 'active',
        cancel_at_period_end: false,
        canceled_at: null,
        items: {
          data: [
            {
              quantity: 1,
              price: { id: 'price_pro_monthly' },
              current_period_start: 1_700_000_000,
              current_period_end: 1_702_592_000,
            },
          ],
        },
      }),
    },
  };
}

function session() {
  return {
    id: 'cs_1',
    customer: 'cus_1',
    subscription: 'sub_live_1',
    client_reference_id: 'user_1',
    metadata: { user_id: 'user_1', plan_tier: 'premium' },
    line_items: { data: [{ price: { id: 'price_pro_monthly' }, quantity: 1 }] },
    automatic_tax: { enabled: true, status: 'complete' },
    total_details: { amount_tax: 0 },
    customer_details: { email: UNVERIFIED_EMAIL },
  } as never;
}

const db = () => ({ query: mocks.query, execute: mocks.execute }) as never;

function profileInserts() {
  return [...mocks.execute.mock.calls, ...mocks.query.mock.calls].filter(([sql]) =>
    /insert into (public\.)?profiles/i.test(String(sql)),
  );
}

describe('a checkout never writes the Stripe customer email into profiles', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('select id from profiles where id')) return [];
      if (sql.includes('insert into subscriptions')) return [{ id: 'sub_db_1' }];
      return [];
    });
    mocks.execute.mockResolvedValue(1);
  });

  it('creates the missing profile with its id only', async () => {
    await ensureProfileExists(db(), 'user_1');

    const [insert] = profileInserts();
    expect(String(insert?.[0])).not.toMatch(/email/i);
    expect(insert?.[1]).toEqual(['user_1']);
  });

  it('creates the profile for a first checkout without the buyer email', async () => {
    const stripe = makeStripe();

    await upsertSubscriptionFromSession(db(), stripe as never, session());

    expect(profileInserts()).toHaveLength(1);
    const written = JSON.stringify([...mocks.query.mock.calls, ...mocks.execute.mock.calls]);
    expect(written).not.toContain(UNVERIFIED_EMAIL);
    expect(stripe.customers.retrieve).not.toHaveBeenCalled();
  });
});
