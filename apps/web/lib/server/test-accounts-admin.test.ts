import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Mod0 = typeof import('@/lib/logger');
type Mod1 = typeof import('@/lib/server/neon-db');
type Mod2 = typeof import('@/lib/security-audit');
type Mod3 = typeof import('@/lib/services/entitlement-resolution');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Mod0>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Mod1>()),
  getNeonDb: vi.fn(),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<Mod3>()),
  resolveEntitlementBundle: vi.fn(),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Mod2>()),
  recordAuditEvent: vi.fn(),
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { STAFF_LIMIT_KEYS } from '@/features/admin/lib/staff-limit-definitions';
import { recordAuditEvent, sanitizeAuditDetail } from '@/lib/security-audit';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import {
  listTestAccounts,
  registerTestAccount,
  removeTestAccount,
  setTestAccountPlanOverride,
  testAccountPlanOptions,
  type TestAccountActor,
} from './test-accounts-admin';

const request = new Request('https://example.test/api/admin/test-accounts');
const ceo: TestAccountActor = { userId: 'user_ceo', staff: { kind: 'platform_admin' }, request };
const engineering: TestAccountActor = {
  userId: 'user_eng',
  staff: { kind: 'staff', role: 'engineering', email: 'e@company.test' },
  request,
};
const finance: TestAccountActor = {
  userId: 'user_fin',
  staff: { kind: 'staff', role: 'finance', email: 'f@company.test' },
  request,
};

interface FakeOptions {
  profile?: boolean;
  purchases?: { purchase?: boolean; credit_purchase?: boolean };
  billingFails?: boolean;
  insertReturns?: boolean;
  removeReturns?: boolean;
  targetHoldsRole?: boolean;
  /** The active registry entry's current override; undefined means no active entry. */
  activeOverride?: string | null;
  /** When that override expires. */
  activeExpiry?: string | null;
  /** The stored `test_account_override_days`; the table default when absent. */
  overrideDays?: number;
  limitsFail?: boolean;
}

const FREE_BUNDLE = {
  userId: 'user_t',
  plan: 'free',
  status: null,
  entitled: true,
  source: 'none',
  seatSource: null,
  subscription: null,
};

function bundle(overrides: Record<string, unknown> = {}) {
  return { ...FREE_BUNDLE, ...overrides } as never;
}

function fakeDb(options: FakeOptions = {}) {
  const calls: Array<{ sql: string; params: unknown[] | undefined }> = [];
  const db: DatabaseAdapter = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (sql.includes('from public.profiles where id')) {
        return options.profile === false ? [] : [{ id: params?.[0] }];
      }
      if (sql.includes('from public.staff_roles')) {
        return options.targetHoldsRole ? [{ user_id: params?.[0] }] : [];
      }
      if (sql.includes('as credit_purchase')) {
        if (options.billingFails) throw new Error('billing down');
        return [{ purchase: false, credit_purchase: false, ...options.purchases }];
      }
      if (sql.includes('insert into public.test_accounts')) {
        return options.insertReturns === false ? [] : [{ id: 'row_1' }];
      }
      if (sql.includes('from public.staff_limits')) {
        if (options.limitsFail) throw new Error('limits down');
        return [
          {
            ...Object.fromEntries(STAFF_LIMIT_KEYS.map((key) => [key, 5])),
            test_account_override_days: options.overrideDays ?? 30,
          },
        ];
      }
      if (sql.includes('select id, plan_override')) {
        return options.activeOverride === undefined
          ? []
          : [
              {
                id: 'row_1',
                plan_override: options.activeOverride,
                override_expires_at: options.activeExpiry ?? null,
              },
            ];
      }
      if (sql.includes('set plan_override')) return [];
      if (sql.includes('update public.test_accounts')) {
        return options.removeReturns === false ? [] : [{ reason: 'qa', plan_override: 'premium' }];
      }
      return [];
    }),
    execute: vi.fn(async () => 1),
    transaction: vi.fn(async (work: (tx: DatabaseAdapter) => Promise<unknown>) => work(db)),
  } as unknown as DatabaseAdapter;
  return { db, calls };
}

beforeEach(() => {
  vi.mocked(recordAuditEvent).mockReset();
  vi.mocked(resolveEntitlementBundle).mockReset().mockResolvedValue(bundle());
});

describe('registerTestAccount', () => {
  it.each([
    ['the CEO', ceo, 'user_ceo'],
    ['Engineering', engineering, 'user_eng'],
  ])('refuses %s registering their own account', async (_label, actor, own) => {
    const { db, calls } = fakeDb();
    await expect(
      registerTestAccount(actor, { targetUserId: own, reason: 'mine' }, db),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(calls.some((call) => call.sql.includes('insert into'))).toBe(false);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses Engineering registering an account that holds a staff role', async () => {
    const { db, calls } = fakeDb({ targetHoldsRole: true });
    await expect(
      registerTestAccount(engineering, { targetUserId: 'user_colleague', reason: 'qa' }, db),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(calls.some((call) => call.sql.includes('insert into'))).toBe(false);
  });

  it.each([
    ['the CEO', ceo],
    ['Engineering', engineering],
  ])('registers an account for %s and audits before, after and reason', async (_label, actor) => {
    const { db, calls } = fakeDb();
    await registerTestAccount(
      actor,
      { targetUserId: 'user_t', reason: ' QA login for billing ' },
      db,
    );

    const insert = calls.find((call) => call.sql.includes('insert into public.test_accounts'));
    expect(insert?.params).toEqual(['user_t', 'QA login for billing', actor.userId]);
    const stored = sanitizeAuditDetail(vi.mocked(recordAuditEvent).mock.calls[0]?.[0].detail);
    expect(stored).toMatchObject({
      resourceType: 'test_account',
      resourceId: 'user_t',
      actorRole: actor.staff.kind === 'staff' ? 'engineering' : 'platform_admin',
      status: 'registered',
      reason: 'QA login for billing',
      changesBefore: ['test_account=false'],
      changesAfter: ['test_account=true'],
    });
  });

  it('writes its audit record on the registration transaction and fails the entry when it cannot', async () => {
    const { db } = fakeDb();
    await registerTestAccount(engineering, { targetUserId: 'user_t', reason: 'qa' }, db);
    expect(recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ db, required: true }));

    vi.mocked(recordAuditEvent).mockRejectedValueOnce(new Error('audit table down'));
    await expect(
      registerTestAccount(engineering, { targetUserId: 'user_t2', reason: 'qa' }, db),
    ).rejects.toThrow('audit table down');
  });

  it('refuses a role without the capability, whatever the route let through', async () => {
    const { db, calls } = fakeDb();
    await expect(
      registerTestAccount(finance, { targetUserId: 'user_t', reason: 'qa' }, db),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(calls).toHaveLength(0);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it.each([
    ['a paid plan', { plan: 'premium' }],
    ['a team plan', { plan: 'ultra' }],
    ['a workspace seat', { source: 'seat', plan: 'premium' }],
    ['an unrecognised plan key', { plan: 'platinum' }],
    ['a Stripe subscription on a free row', { subscription: { stripe_subscription_id: 'sub_1' } }],
    ['an Apple transaction', { subscription: { apple_original_transaction_id: 'a1' } }],
    ['a Google purchase token', { subscription: { google_purchase_token: 'g1' } }],
  ])('refuses a real customer with %s', async (_label, overrides) => {
    vi.mocked(resolveEntitlementBundle).mockResolvedValue(bundle(overrides));
    const { db, calls } = fakeDb();
    await expect(
      registerTestAccount(ceo, { targetUserId: 'user_t', reason: 'qa' }, db),
    ).rejects.toThrow(/real customer/);
    expect(calls.some((call) => call.sql.includes('insert into'))).toBe(false);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it.each([
    ['a credit purchase', { purchase: true }],
    ['an expiring credit purchase', { credit_purchase: true }],
  ])('refuses an account with %s', async (_label, purchases) => {
    const { db, calls } = fakeDb({ purchases });
    await expect(
      registerTestAccount(ceo, { targetUserId: 'user_t', reason: 'qa' }, db),
    ).rejects.toThrow(/bought credits/);
    expect(calls.some((call) => call.sql.includes('insert into'))).toBe(false);
  });

  it.each(['free', 'byok', 'local-only'])(
    'admits an account on the free-of-charge tier %s',
    async (plan) => {
      vi.mocked(resolveEntitlementBundle).mockResolvedValue(bundle({ plan }));
      const { db } = fakeDb();
      await expect(
        registerTestAccount(ceo, { targetUserId: 'user_t', reason: 'qa' }, db),
      ).resolves.toBeDefined();
    },
  );

  it('fails closed when the entitlement cannot be resolved', async () => {
    vi.mocked(resolveEntitlementBundle).mockRejectedValue(new Error('billing down'));
    const { db, calls } = fakeDb();
    await expect(
      registerTestAccount(ceo, { targetUserId: 'user_t', reason: 'qa' }, db),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(calls.some((call) => call.sql.includes('insert into'))).toBe(false);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('fails closed when the purchase history cannot be read', async () => {
    const { db, calls } = fakeDb({ billingFails: true });
    await expect(
      registerTestAccount(ceo, { targetUserId: 'user_t', reason: 'qa' }, db),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(calls.some((call) => call.sql.includes('insert into'))).toBe(false);
  });

  it('refuses an account that does not exist', async () => {
    const { db } = fakeDb({ profile: false });
    await expect(
      registerTestAccount(ceo, { targetUserId: 'user_x', reason: 'qa' }, db),
    ).rejects.toThrow(/does not exist/);
  });

  it.each(['', '   ', 'x'.repeat(281)])(
    'refuses a missing or oversized reason %#',
    async (reason) => {
      const { db } = fakeDb();
      await expect(
        registerTestAccount(ceo, { targetUserId: 'user_t', reason }, db),
      ).rejects.toThrow(/reason/);
      expect(recordAuditEvent).not.toHaveBeenCalled();
    },
  );

  it('answers a conflict when the account is already registered', async () => {
    const { db } = fakeDb({ insertReturns: false });
    await expect(
      registerTestAccount(ceo, { targetUserId: 'user_t', reason: 'qa' }, db),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });
});

describe('removeTestAccount', () => {
  it('removes by dating the entry and audits before and after', async () => {
    const { db, calls } = fakeDb();
    await removeTestAccount(engineering, { targetUserId: 'user_t' }, db);
    const update = calls.find((call) => call.sql.includes('update public.test_accounts'));
    expect(update?.sql).toContain('removed_at = now()');
    expect(calls.some((call) => /delete\s+from/i.test(call.sql))).toBe(false);
    const stored = sanitizeAuditDetail(vi.mocked(recordAuditEvent).mock.calls[0]?.[0].detail);
    expect(stored).toMatchObject({
      actorRole: 'engineering',
      status: 'removed',
      changesBefore: ['test_account=true', 'plan_override=premium'],
      changesAfter: ['test_account=false', 'plan_override=none'],
    });
  });

  it('refuses an account that is not registered and writes no audit', async () => {
    const { db } = fakeDb({ removeReturns: false });
    await expect(removeTestAccount(ceo, { targetUserId: 'user_t' }, db)).rejects.toThrow(
      /not a test account/,
    );
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses a role without the capability', async () => {
    const { db } = fakeDb();
    await expect(removeTestAccount(finance, { targetUserId: 'user_t' }, db)).rejects.toMatchObject({
      statusCode: 403,
    });
  });
});

describe('listTestAccounts', () => {
  it('maps rows to entries', async () => {
    const db = {
      query: vi.fn(async () => [
        {
          id: '1',
          user_id: 'u1',
          reason: 'qa',
          created_by: 'user_ceo',
          created_at: '2026-12-08T00:00:00.000Z',
          removed_at: null,
          removed_by: null,
          plan_override: 'premium',
          override_updated_at: '2026-12-08T01:00:00.000Z',
          override_updated_by: 'user_eng',
          override_expires_at: '2027-01-07T01:00:00.000Z',
          email: 'q@example.test',
        },
        {
          id: '2',
          user_id: 'u2',
          reason: 'qa',
          created_by: 'user_ceo',
          created_at: '2026-12-07T00:00:00.000Z',
          removed_at: '2026-12-08T00:00:00.000Z',
          removed_by: 'user_ceo',
          plan_override: 'max',
          override_updated_at: null,
          override_updated_by: null,
          override_expires_at: '2027-01-07T01:00:00.000Z',
          email: null,
        },
      ]),
    } as unknown as DatabaseAdapter;
    await expect(listTestAccounts(db)).resolves.toEqual([
      {
        id: '1',
        userId: 'u1',
        email: 'q@example.test',
        reason: 'qa',
        createdBy: 'user_ceo',
        createdAt: '2026-12-08T00:00:00.000Z',
        removedAt: null,
        removedBy: null,
        planOverride: 'premium',
        overrideUpdatedAt: '2026-12-08T01:00:00.000Z',
        overrideUpdatedBy: 'user_eng',
        overrideExpiresAt: '2027-01-07T01:00:00.000Z',
      },
      expect.objectContaining({ id: '2', planOverride: null, overrideExpiresAt: null }),
    ]);
  });

  it('offers the catalog self-serve individual plans, named as the catalog names them', () => {
    const options = testAccountPlanOptions();
    expect(options.map((option) => option.tier)).toEqual(['premium', 'max', 'ultra']);
    expect(options.every((option) => option.label.length > 0)).toBe(true);
  });
});

describe('setTestAccountPlanOverride', () => {
  const set = (actor: TestAccountActor, planOverride: string | null, db: DatabaseAdapter) =>
    setTestAccountPlanOverride(actor, { targetUserId: 'user_t', planOverride }, db);

  describe('with a fixed clock', () => {
    const NOW = new Date('2026-12-08T10:00:00.000Z');
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('sets the plan for the CEO, with an expiry from the stored limit, and audits before and after in the same transaction', async () => {
      const { db, calls } = fakeDb({ activeOverride: null, overrideDays: 7 });
      await set(ceo, 'premium', db);

      const select = calls.find((call) => call.sql.includes('select id, plan_override'));
      expect(select?.sql).toContain('removed_at is null');
      expect(select?.sql).toContain('for update');
      const limitsRead = calls.find((call) => call.sql.includes('from public.staff_limits'));
      expect(limitsRead).toBeDefined();
      const update = calls.find((call) => call.sql.includes('set plan_override'));
      const expiresAt = new Date('2026-12-15T10:00:00.000Z');
      expect(update?.params).toEqual(['row_1', 'premium', 'user_ceo', 'user_t', expiresAt]);
      expect(recordAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({ db, required: true }),
      );
      const stored = sanitizeAuditDetail(vi.mocked(recordAuditEvent).mock.calls[0]?.[0].detail);
      expect(stored).toMatchObject({
        resourceType: 'test_account',
        resourceId: 'user_t',
        actorRole: 'platform_admin',
        status: 'plan_override_set',
        changesBefore: ['plan_override=none', 'plan_override_expires_at=none'],
        changesAfter: [
          'plan_override=premium',
          `plan_override_expires_at=${expiresAt.toISOString()}`,
        ],
      });
    });

    it('uses the default thirty days the table declares when the limit has not been changed', async () => {
      const { db, calls } = fakeDb({ activeOverride: null });
      await set(ceo, 'premium', db);
      const update = calls.find((call) => call.sql.includes('set plan_override'));
      expect(update?.params?.[4]).toEqual(new Date('2027-01-07T10:00:00.000Z'));
    });

    it('renews the expiry when the same plan is set again, recording the old expiry', async () => {
      const { db, calls } = fakeDb({
        activeOverride: 'premium',
        activeExpiry: '2026-12-09T00:00:00.000Z',
        overrideDays: 2,
      });
      await set(ceo, 'premium', db);
      const update = calls.find((call) => call.sql.includes('set plan_override'));
      expect(update?.params?.[4]).toEqual(new Date('2026-12-10T10:00:00.000Z'));
      const stored = sanitizeAuditDetail(vi.mocked(recordAuditEvent).mock.calls[0]?.[0].detail);
      expect(stored).toMatchObject({
        changesBefore: [
          'plan_override=premium',
          'plan_override_expires_at=2026-12-09T00:00:00.000Z',
        ],
        changesAfter: [
          'plan_override=premium',
          'plan_override_expires_at=2026-12-10T10:00:00.000Z',
        ],
      });
    });

    it('clears the plan and its expiry, and records what they were', async () => {
      const { db, calls } = fakeDb({
        activeOverride: 'max',
        activeExpiry: '2026-12-20T00:00:00.000Z',
      });
      await set(ceo, null, db);
      const update = calls.find((call) => call.sql.includes('set plan_override'));
      expect(update?.params).toEqual(['row_1', null, 'user_ceo', 'user_t', null]);
      expect(calls.some((call) => call.sql.includes('from public.staff_limits'))).toBe(false);
      const stored = sanitizeAuditDetail(vi.mocked(recordAuditEvent).mock.calls[0]?.[0].detail);
      expect(stored).toMatchObject({
        status: 'plan_override_cleared',
        changesBefore: ['plan_override=max', 'plan_override_expires_at=2026-12-20T00:00:00.000Z'],
        changesAfter: ['plan_override=none', 'plan_override_expires_at=none'],
      });
    });
  });

  it('writes nothing and records nothing when clearing an account that has no override', async () => {
    const { db, calls } = fakeDb({ activeOverride: null });
    await set(ceo, null, db);
    expect(calls.some((call) => call.sql.includes('set plan_override'))).toBe(false);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses Engineering, which may register and remove test accounts but never set a plan', async () => {
    const { db, calls } = fakeDb({ activeOverride: null });
    await expect(set(engineering, 'premium', db)).rejects.toMatchObject({ statusCode: 403 });
    await expect(set(engineering, null, db)).rejects.toMatchObject({ statusCode: 403 });
    expect(calls).toHaveLength(0);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses, and writes nothing, when the stored expiry length cannot be read', async () => {
    const { db, calls } = fakeDb({ activeOverride: null, limitsFail: true });
    await expect(set(ceo, 'premium', db)).rejects.toMatchObject({ statusCode: 503 });
    expect(calls.some((call) => call.sql.includes('set plan_override'))).toBe(false);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('fails the change when its audit record cannot be written', async () => {
    const { db } = fakeDb({ activeOverride: null });
    vi.mocked(recordAuditEvent).mockRejectedValueOnce(new Error('audit table down'));
    await expect(set(ceo, 'premium', db)).rejects.toThrow('audit table down');
  });

  it('refuses an account that is not an active test account', async () => {
    const { db, calls } = fakeDb();
    await expect(set(ceo, 'premium', db)).rejects.toThrow(/not a test account/);
    expect(calls.some((call) => call.sql.includes('set plan_override'))).toBe(false);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it.each(['free', 'team', 'team_premium', 'enterprise', 'byok', 'platinum'])(
    'refuses %s as a plan override',
    async (tier) => {
      const { db, calls } = fakeDb({ activeOverride: null });
      await expect(set(ceo, tier, db)).rejects.toThrow(/self-serve plan/);
      expect(calls).toHaveLength(0);
    },
  );

  it('refuses a role without the capability, whatever the route let through', async () => {
    const { db, calls } = fakeDb({ activeOverride: null });
    await expect(set(finance, 'premium', db)).rejects.toMatchObject({ statusCode: 403 });
    expect(calls).toHaveLength(0);
  });

  it("refuses the actor's own account", async () => {
    const own = fakeDb({ activeOverride: null });
    await expect(
      setTestAccountPlanOverride(
        ceo,
        { targetUserId: 'user_ceo', planOverride: 'premium' },
        own.db,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it("checks the account's own billing without the override, and refuses a real customer", async () => {
    vi.mocked(resolveEntitlementBundle).mockResolvedValue(
      bundle({ subscription: { plan_tier: 'premium', stripe_subscription_id: 'sub_1' } }),
    );
    const { db, calls } = fakeDb({ activeOverride: null });
    await expect(set(ceo, 'max', db)).rejects.toThrow(/real customer/);
    expect(resolveEntitlementBundle).toHaveBeenCalledWith(db, 'user_t', {
      includeTestAccountOverride: false,
    });
    expect(calls.some((call) => call.sql.includes('set plan_override'))).toBe(false);
  });

  it.each(['byok', 'local-only'])(
    'refuses a plan on an account whose own row is on %s, which the read would ignore',
    async (plan) => {
      vi.mocked(resolveEntitlementBundle).mockResolvedValue(
        bundle({ plan, subscription: { plan_tier: plan } }),
      );
      const { db } = fakeDb({ activeOverride: null });
      await expect(set(ceo, 'premium', db)).rejects.toThrow(/local models or its own key/);
      expect(recordAuditEvent).not.toHaveBeenCalled();
    },
  );

  it('refuses an account that has bought credits since it was registered', async () => {
    const { db } = fakeDb({ activeOverride: null, purchases: { purchase: true } });
    await expect(set(ceo, 'premium', db)).rejects.toThrow(/bought credits/);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('fails closed when the billing state cannot be read', async () => {
    vi.mocked(resolveEntitlementBundle).mockRejectedValue(new Error('billing down'));
    const { db } = fakeDb({ activeOverride: null });
    await expect(set(ceo, 'premium', db)).rejects.toMatchObject({ statusCode: 503 });
  });
});
