import { beforeEach, describe, expect, it, vi } from 'vitest';

type Mod0 = typeof import('@/lib/logger');
type Mod1 = typeof import('@/lib/server/neon-db');
type Mod2 = typeof import('@/lib/security-audit');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Mod0>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Mod1>()),
  getNeonDb: vi.fn(),
}));
vi.mock('@/lib/services/entitlement-resolution', () => ({
  resolveEntitlementBundle: vi.fn(),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Mod2>()),
  recordAuditEvent: vi.fn(),
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { recordAuditEvent, sanitizeAuditDetail } from '@/lib/security-audit';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import {
  listTestAccounts,
  registerTestAccount,
  removeTestAccount,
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
      if (sql.includes('update public.test_accounts')) {
        return options.removeReturns === false ? [] : [{ reason: 'qa' }];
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
    ['a paid plan', { plan: 'pro' }],
    ['a team plan', { plan: 'max_15x' }],
    ['a workspace seat', { source: 'seat', plan: 'pro' }],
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
      changesBefore: ['test_account=true'],
      changesAfter: ['test_account=false'],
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
          email: 'q@example.test',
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
      },
    ]);
  });
});
