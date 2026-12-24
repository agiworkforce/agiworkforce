import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));

interface RegistryEntry {
  id: string;
  user_id: string;
  removed_at: string | null;
  plan_override: string | null;
  override_expires_at: string | null;
}

const state = vi.hoisted(() => ({
  entries: [] as RegistryEntry[],
  purchasers: new Set<string>(),
  registryFails: null as null | (Error & { code?: string }),
  seatRows: [] as unknown[],
  registrySql: [] as string[],
  indexReads: 0,
}));

const mocks = vi.hoisted(() => ({
  getSubscription: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  logger: { info: vi.fn(), warn: mocks.warn, debug: vi.fn(), error: mocks.error },
}));

// The service connection. The registry read is answered from an in-memory
// registry that applies the rule the SQL states (active entry, an override, no
// purchase); a separate test pins that the SQL states it.
vi.mock('@/lib/server/neon-db', () => ({
  getStripeWebhookDb: vi.fn(),
  getNeonDb: () => ({
    query: vi.fn(async (sql: string, params: unknown[]) => {
      if (sql.includes('from public.test_accounts')) {
        if (state.registryFails) throw state.registryFails;
        if (!params) {
          state.indexReads += 1;
          return state.entries
            .filter(
              (entry) =>
                entry.removed_at === null &&
                entry.plan_override !== null &&
                entry.override_expires_at !== null &&
                Date.parse(entry.override_expires_at) > Date.now(),
            )
            .map(({ user_id }) => ({ user_id }));
        }
        state.registrySql.push(sql);
        const userId = params[0] as string;
        if (state.purchasers.has(userId)) return [];
        return state.entries
          .filter(
            (entry) =>
              entry.user_id === userId &&
              entry.removed_at === null &&
              entry.plan_override !== null &&
              entry.override_expires_at !== null &&
              Date.parse(entry.override_expires_at) > Date.now(),
          )
          .map(({ id, plan_override }) => ({ id, plan_override }))
          .slice(0, 1);
      }
      if (sql.includes("membership.status = 'active'")) return state.seatRows;
      return [];
    }),
  }),
}));
type SubscriptionServiceModule = typeof import('@/lib/services/subscription-service');
vi.mock('@/lib/services/subscription-service', async (importOriginal) => {
  const actual = await importOriginal<SubscriptionServiceModule>();
  // The seat path derives its period through resolvePeriod, so it keeps the real one.
  return {
    ...actual,
    SubscriptionService: {
      getSubscription: mocks.getSubscription,
      resolvePeriod: actual.SubscriptionService.resolvePeriod,
    },
  };
});
vi.mock('@/lib/services/credit-service', () => ({
  CreditSettlementUnavailableError: vi.fn(),
  MICROUSD_PER_LEDGER_CENT: vi.fn(),
  creditBalanceHasAvailableMicrousd: vi.fn(),
  ledgerCentsFromMicrousd: vi.fn(),
  microusdFromLedgerCents: vi.fn(),
  resolveSettlementMicrousd: vi.fn(),
  CreditService: { getOrCreateAccount: vi.fn(async () => 'account-1') },
}));
vi.mock('@/lib/services/enterprise-collection-state', () => ({
  COLLECTION_STAGES: vi.fn(),
  CURRENT_COLLECTION_STATE: vi.fn(),
  deriveCollectionState: vi.fn(),
  readOrganizationCollectionState: vi.fn(async () => ({ readOnly: false })),
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  resolveEffectiveSubscription,
  resolveEntitledPlanTier,
  resolveEntitlementBundle,
  servesTestAccountWithoutMonthlyLedger,
  usageAllowanceSubject,
  invalidateTestAccountOverrideIndex,
} from '../entitlement-resolution';

const scopedQuery = vi.fn(async () => []);
const scopedDb = { query: scopedQuery } as unknown as DatabaseAdapter;

function ownRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub-own',
    user_id: 'user_t',
    plan_tier: 'free',
    status: 'active',
    current_period_start: new Date('2026-12-01T00:00:00.000Z'),
    current_period_end: new Date('2027-01-01T00:00:00.000Z'),
    cancel_at_period_end: false,
    stripe_subscription_id: null,
    stripe_price_id: null,
    ...overrides,
  };
}

function register(
  planOverride: string | null,
  userId = 'user_t',
  expiresAt: string | null = '2099-01-01T00:00:00.000Z',
) {
  state.entries.push({
    id: '22222222-2222-4222-8222-222222222222',
    user_id: userId,
    removed_at: null,
    plan_override: planOverride,
    override_expires_at: expiresAt,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.entries = [];
  state.purchasers = new Set();
  state.registryFails = null;
  state.seatRows = [];
  state.registrySql = [];
  state.indexReads = 0;
  invalidateTestAccountOverrideIndex();
  mocks.getSubscription.mockResolvedValue(null);
});

describe('a plan override on a registered test account', () => {
  it('serves an account with no billing of its own as the override plan', async () => {
    register('premium');

    const bundle = await resolveEntitlementBundle(scopedDb, 'user_t');

    expect(bundle).toMatchObject({
      plan: 'premium',
      entitled: true,
      source: 'test_account',
      seatSource: null,
      denialReason: null,
      subscription: {
        plan_tier: 'premium',
        status: 'active',
        stripe_subscription_id: null,
        apple_original_transaction_id: null,
        google_purchase_token: null,
      },
    });
    // The metering path, the plan-tier readers and the usage windows read the same plan.
    expect(usageAllowanceSubject(bundle)).toEqual({ tier: 'premium', catalogVersion: null });
    expect(await resolveEntitledPlanTier(scopedDb, 'user_t')).toBe('premium');
    expect((await resolveEffectiveSubscription(scopedDb, 'user_t'))?.plan_tier).toBe('premium');
  });

  it('marks the synthesised subscription so no ledger or provider write can take it for a row', async () => {
    register('max');
    const bundle = await resolveEntitlementBundle(scopedDb, 'user_t');
    expect(bundle.subscription?.id).toMatch(/^test-account:/);
    expect(bundle.subscription?.stripe_price_id).toBeNull();
  });

  it('applies over an own free row without a payment-provider record', async () => {
    mocks.getSubscription.mockResolvedValue(ownRow());
    register('premium');
    expect(await resolveEntitledPlanTier(scopedDb, 'user_t')).toBe('premium');
  });

  it('reads the registry on the service connection, never the customer-scoped one', async () => {
    register('premium');
    await resolveEntitlementBundle(scopedDb, 'user_t');
    expect(state.registrySql).toHaveLength(1);
    for (const [sql] of scopedQuery.mock.calls as unknown as Array<[string]>) {
      expect(sql).not.toContain('test_accounts');
    }
  });

  it('states the registry rule in the read itself: active entry, an override, no purchase', async () => {
    register('premium');
    await resolveEntitlementBundle(scopedDb, 'user_t');
    const sql = state.registrySql[0] ?? '';
    expect(sql).toContain('removed_at is null');
    expect(sql).toContain('plan_override is not null');
    expect(sql).toContain('override_expires_at > now()');
    expect(sql).toContain("transaction_type = 'purchase'");
    expect(sql).toContain('expiring_credit_purchases');
  });

  it('is gone on the next resolution once the entry is removed', async () => {
    register('premium');
    expect(await resolveEntitledPlanTier(scopedDb, 'user_t')).toBe('premium');

    state.entries[0]!.removed_at = '2026-12-08T12:00:00.000Z';
    invalidateTestAccountOverrideIndex();

    const bundle = await resolveEntitlementBundle(scopedDb, 'user_t');
    expect(bundle).toMatchObject({ plan: 'free', source: 'none', entitled: false });
  });

  it('is ignored once its expiry has passed, and again served while it has not', async () => {
    register('premium', 'user_t', '2026-12-08T12:00:00.000Z');
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-08T11:59:59.000Z'));
      expect(await resolveEntitledPlanTier(scopedDb, 'user_t')).toBe('premium');

      vi.setSystemTime(new Date('2026-12-08T12:00:01.000Z'));
      expect(await resolveEntitlementBundle(scopedDb, 'user_t')).toMatchObject({
        plan: 'free',
        source: 'none',
        entitled: false,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('is ignored when it carries no expiry at all', async () => {
    register('premium', 'user_t', null);
    expect(await resolveEntitledPlanTier(scopedDb, 'user_t')).toBe('free');
  });

  it('is gone on the next resolution once the override is cleared', async () => {
    register('premium');
    state.entries[0]!.plan_override = null;
    expect(await resolveEntitledPlanTier(scopedDb, 'user_t')).toBe('free');
  });

  it('costs an ordinary account no registry read once the holders are known, however often it is checked', async () => {
    register('premium', 'someone_else');
    for (let i = 0; i < 25; i += 1) {
      expect(await resolveEntitlementBundle(scopedDb, 'user_t')).toMatchObject({ source: 'none' });
    }
    expect(state.indexReads).toBe(1);
    expect(state.registrySql).toHaveLength(0);
  });

  it('shares one holders read between concurrent checks', async () => {
    await Promise.all(
      Array.from({ length: 10 }, () => resolveEntitlementBundle(scopedDb, 'user_t')),
    );
    expect(state.indexReads).toBe(1);
  });

  it('reads the holders again once their lifetime has passed', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-08T10:00:00.000Z'));
      await resolveEntitlementBundle(scopedDb, 'user_t');
      vi.setSystemTime(new Date('2026-12-08T10:00:16.000Z'));
      await resolveEntitlementBundle(scopedDb, 'user_t');
      expect(state.indexReads).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is ignored for an account that is not registered', async () => {
    register('premium', 'someone_else');
    expect(await resolveEntitlementBundle(scopedDb, 'user_t')).toMatchObject({
      plan: 'free',
      source: 'none',
    });
  });

  it('is ignored once the account has bought credits', async () => {
    register('premium');
    state.purchasers.add('user_t');
    expect(await resolveEntitledPlanTier(scopedDb, 'user_t')).toBe('free');
  });

  it.each([
    ['a paid subscription', ownRow({ plan_tier: 'max', stripe_subscription_id: 'sub_1' })],
    ['a lapsed paid subscription', ownRow({ plan_tier: 'premium', status: 'canceled' })],
    ['a Stripe record on a free row', ownRow({ stripe_subscription_id: 'sub_1' })],
    ['an Apple transaction', ownRow({ apple_original_transaction_id: 'a1' })],
    ['a Google purchase token', ownRow({ google_purchase_token: 'g1' })],
  ])('never replaces the billing of an account with %s', async (_label, row) => {
    mocks.getSubscription.mockResolvedValue(row);
    register('ultra');

    const bundle = await resolveEntitlementBundle(scopedDb, 'user_t');
    expect(bundle.source).toBe('subscription');
    expect(bundle.subscription?.id).toBe('sub-own');
    expect(bundle.plan).not.toBe('ultra');
  });

  it.each(['byok', 'local-only'])('leaves an own %s row as it is', async (tier) => {
    mocks.getSubscription.mockResolvedValue(ownRow({ plan_tier: tier }));
    register('premium');
    expect(await resolveEntitledPlanTier(scopedDb, 'user_t')).toBe(tier);
  });

  it('does not read the registry at all for a paying subscriber', async () => {
    mocks.getSubscription.mockResolvedValue(
      ownRow({ plan_tier: 'premium', stripe_subscription_id: 's' }),
    );
    register('max');
    await resolveEntitlementBundle(scopedDb, 'user_t');
    expect(state.registrySql).toHaveLength(0);
  });

  it('never replaces a workspace seat', async () => {
    state.seatRows = [
      {
        organization_id: 'org-1',
        owner_user_id: 'owner-1',
        billing_plan_tier: 'team',
        funding_plan_tier: 'team',
        licensed_seats: 5,
        seat_rank: 2,
        subscription_id: 'sub-owner-1',
        status: 'active',
        current_period_start: '2026-12-01T00:00:00.000Z',
        current_period_end: '2027-01-01T00:00:00.000Z',
        cancel_at_period_end: false,
        stripe_subscription_id: 'sub_stripe_owner',
        stripe_price_id: 'price_team',
        apple_original_transaction_id: null,
        google_purchase_token: null,
      },
    ];
    register('max');
    const bundle = await resolveEntitlementBundle(scopedDb, 'user_t');
    expect(bundle.source).toBe('seat');
    expect(state.registrySql).toHaveLength(0);
  });

  it.each(['free', 'team', 'team_premium', 'enterprise', 'byok', 'platinum'])(
    'ignores a stored override that is not a self-serve individual plan (%s)',
    async (tier) => {
      register(tier);
      expect(await resolveEntitledPlanTier(scopedDb, 'user_t')).toBe('free');
    },
  );

  it('is left out when the question is what the account holds in its own right', async () => {
    register('premium');
    expect(await resolveEntitledPlanTier(scopedDb, 'user_t', { includeSeats: false })).toBe('free');
    expect(
      await resolveEntitledPlanTier(scopedDb, 'user_t', { includeTestAccountOverride: false }),
    ).toBe('free');
    expect(state.registrySql).toHaveLength(0);
  });

  it('falls back to own billing, quietly, before migration 0471 is applied', async () => {
    register('premium');
    state.registryFails = Object.assign(new Error('column "plan_override" does not exist'), {
      code: '42703',
    });
    expect(await resolveEntitledPlanTier(scopedDb, 'user_t')).toBe('free');
    expect(mocks.warn).not.toHaveBeenCalled();
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it('falls back to own billing when the registry cannot be read, and says so', async () => {
    register('premium');
    state.registryFails = Object.assign(new Error('connection reset'), { code: '08006' });
    expect(await resolveEntitledPlanTier(scopedDb, 'user_t')).toBe('free');
    expect(mocks.warn).toHaveBeenCalledTimes(1);
  });
});

describe('the monthly ledger exemption, re-checked through the owner at the call site', () => {
  it('holds for an active test account the owner resolves to its override', async () => {
    register('premium');
    const bundle = await resolveEntitlementBundle(scopedDb, 'user_t');
    await expect(
      servesTestAccountWithoutMonthlyLedger(scopedDb, 'user_t', bundle.subscription!),
    ).resolves.toBe(true);
  });

  it('does not hold once the override has expired, even for the subscription it issued', async () => {
    register('premium');
    const issued = (await resolveEntitlementBundle(scopedDb, 'user_t')).subscription!;
    state.entries[0]!.override_expires_at = '2020-01-01T00:00:00.000Z';
    await expect(servesTestAccountWithoutMonthlyLedger(scopedDb, 'user_t', issued)).resolves.toBe(
      false,
    );
  });

  it('does not hold once the entry is removed, even for the subscription it issued', async () => {
    register('premium');
    const issued = (await resolveEntitlementBundle(scopedDb, 'user_t')).subscription!;
    state.entries[0]!.removed_at = '2026-12-08T12:00:00.000Z';
    await expect(servesTestAccountWithoutMonthlyLedger(scopedDb, 'user_t', issued)).resolves.toBe(
      false,
    );
  });

  it('does not hold for a subscription that merely carries the prefix', async () => {
    const forged = {
      id: 'test-account:22222222-2222-4222-8222-222222222222',
      user_id: 'user_t',
      plan_tier: 'max',
    };
    await expect(servesTestAccountWithoutMonthlyLedger(scopedDb, 'user_t', forged)).resolves.toBe(
      false,
    );
    register('premium');
    await expect(servesTestAccountWithoutMonthlyLedger(scopedDb, 'user_t', forged)).resolves.toBe(
      false,
    );
    await expect(
      servesTestAccountWithoutMonthlyLedger(scopedDb, 'someone_else', {
        ...forged,
        plan_tier: 'premium',
      }),
    ).resolves.toBe(false);
  });

  it('never reads anything for a real subscription', async () => {
    mocks.getSubscription.mockClear();
    await expect(
      servesTestAccountWithoutMonthlyLedger(scopedDb, 'user_t', {
        id: 'sub-own',
        user_id: 'user_t',
        plan_tier: 'premium',
      }),
    ).resolves.toBe(false);
    expect(mocks.getSubscription).not.toHaveBeenCalled();
    expect(state.registrySql).toHaveLength(0);
  });

  it('does not hold for a paying subscriber the registry still lists', async () => {
    register('premium');
    const issued = (await resolveEntitlementBundle(scopedDb, 'user_t')).subscription!;
    mocks.getSubscription.mockResolvedValue(
      ownRow({ plan_tier: 'premium', stripe_subscription_id: 'sub_1' }),
    );
    await expect(servesTestAccountWithoutMonthlyLedger(scopedDb, 'user_t', issued)).resolves.toBe(
      false,
    );
  });
});
