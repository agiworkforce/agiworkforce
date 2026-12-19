import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/server/neon-db');
type ImportedModuleType1 = typeof import('@/lib/security-audit');
type ImportedModuleType2 = typeof import('@/lib/server/audit-last-change');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  getNeonDb: vi.fn(),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  recordAuditEvent: vi.fn(),
}));
vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType2>()),
  readLastAuditedChanges: vi.fn(),
  readNewestAuditRecord: vi.fn(),
}));

import { MICROUSD_PER_USD } from '@agiworkforce/types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';
import { recordAuditEvent } from '@/lib/security-audit';
import { readLastAuditedChanges, readNewestAuditRecord } from '@/lib/server/audit-last-change';
import {
  assertTargetIsNotStaff,
  assertWithinAmountLimit,
  checkLimit,
  decodeStaffLimitChange,
  readStaffLimits,
  releaseLimit,
  rollBackStaffLimits,
  updateStaffLimits,
  validateStaffLimitPatch,
  type LimitedActor,
} from './staff-limits';

const USD = MICROUSD_PER_USD;

const STORED = {
  support_grant_max_microusd: String(50 * USD),
  support_money_total_microusd_per_day: String(100 * USD),
  support_usage_resets_per_day: 20,
  finance_grant_max_microusd: String(500 * USD),
  finance_refund_max_microusd: String(100 * USD),
  finance_money_total_microusd_per_day: String(1000 * USD),
  finance_plan_changes_per_day: 20,
  test_account_override_days: 30,
};

interface FakeOptions {
  limits?: Record<string, unknown> | null;
  /** What the day's count reads after the reservation; null means the reservation was refused. */
  used?: number | string | null;
  holdsRole?: boolean;
  /** The audit insert fails, so a transaction that wrote it must fail with it. */
  auditFails?: boolean;
}

function fakeDb(options: FakeOptions = {}) {
  const calls: Array<{ sql: string; params: unknown[] | undefined }> = [];
  const db: DatabaseAdapter = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (sql.includes('from public.staff_limits')) {
        return options.limits === null ? [] : [options.limits ?? STORED];
      }
      if (sql.includes('insert into public.staff_limit_usage')) {
        return options.used === null ? [] : [{ used: options.used ?? 1, usage_day: '2026-12-08' }];
      }
      if (sql.includes('from public.staff_roles')) {
        return options.holdsRole ? [{ user_id: params?.[0] }] : [];
      }
      return [];
    }),
    execute: vi.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      return 1;
    }),
    // A transaction runs its work on the same fake, and rejects when the work does,
    // as a real one rolls back.
    transaction: vi.fn(async (work: (tx: DatabaseAdapter) => Promise<unknown>) => work(db)),
  } as unknown as DatabaseAdapter;
  return { db, calls };
}

const support: LimitedActor = {
  userId: 'user_support',
  staff: { kind: 'staff', role: 'support', email: 'a@b.test' },
};
const finance: LimitedActor = {
  userId: 'user_finance',
  staff: { kind: 'staff', role: 'finance', email: 'a@b.test' },
};
const operations: LimitedActor = {
  userId: 'user_ops',
  staff: { kind: 'staff', role: 'operations', email: 'a@b.test' },
};
const ceo: LimitedActor = { userId: 'user_ceo', staff: { kind: 'platform_admin' } };

beforeEach(() => {
  vi.mocked(recordAuditEvent).mockReset();
  vi.mocked(readLastAuditedChanges).mockReset().mockResolvedValue(new Map());
  vi.mocked(readNewestAuditRecord).mockReset().mockResolvedValue(null);
  process.env[PLATFORM_ADMIN_ENV_VAR] = 'user_ceo';
});

function reserveCall(calls: Array<{ sql: string; params: unknown[] | undefined }>) {
  return calls.find((call) => call.sql.includes('insert into public.staff_limit_usage'));
}

describe('checkLimit on an amount', () => {
  it('admits up to the role limit and refuses above it', async () => {
    const { db } = fakeDb();
    await expect(
      checkLimit({ actor: support, action: 'credit_grant', quantity: 50 * USD }, db),
    ).resolves.toMatchObject({ limited: true, max: 50 * USD });
    await expect(
      checkLimit({ actor: support, action: 'credit_grant', quantity: 50 * USD + 1 }, db),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('gives finance its own larger grant limit and a refund limit', async () => {
    const { db } = fakeDb();
    await expect(
      checkLimit({ actor: finance, action: 'credit_grant', quantity: 500 * USD }, db),
    ).resolves.toMatchObject({ limited: true });
    await expect(
      checkLimit({ actor: finance, action: 'refund', quantity: 100 * USD }, db),
    ).resolves.toMatchObject({ limited: true });
    await expect(
      checkLimit({ actor: finance, action: 'refund', quantity: 100 * USD + 1 }, db),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('counts the amount against the role daily money total on the handle it was given', async () => {
    const { db, calls } = fakeDb({ used: 60 * USD });
    const decision = await checkLimit(
      { actor: support, action: 'credit_grant', quantity: 40 * USD },
      db,
    );
    expect(decision).toEqual({
      limited: true,
      key: 'support_grant_max_microusd',
      used: null,
      max: 50 * USD,
      dailyTotal: { key: 'support_money_total_microusd_per_day', used: 60 * USD, max: 100 * USD },
      reservations: [
        { key: 'support_money_total_microusd_per_day', day: '2026-12-08', amount: 40 * USD },
      ],
    });
    expect(reserveCall(calls)?.params).toEqual([
      'user_support',
      'support_money_total_microusd_per_day',
      100 * USD,
      40 * USD,
    ]);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('shares one daily money total between a role grants and refunds', async () => {
    const { db, calls } = fakeDb();
    await checkLimit({ actor: finance, action: 'credit_grant', quantity: 10 * USD }, db);
    await checkLimit({ actor: finance, action: 'refund', quantity: 10 * USD }, db);
    const keys = calls
      .filter((call) => call.sql.includes('insert into public.staff_limit_usage'))
      .map((call) => call.params?.[1]);
    expect(keys).toEqual([
      'finance_money_total_microusd_per_day',
      'finance_money_total_microusd_per_day',
    ]);
  });

  it('refuses once the daily money total would pass, in words a person can read', async () => {
    const { db } = fakeDb({ used: null });
    const refusal = await checkLimit(
      { actor: support, action: 'credit_grant', quantity: 10 * USD },
      db,
    ).catch((error: unknown) => error);
    expect(refusal).toMatchObject({ statusCode: 403 });
    expect((refusal as Error).message).toMatch(/daily limit.*CEO/);
    expect(refusal).toMatchObject({ userSafe: true });
  });

  it('makes every refusal user-safe so it reaches the client', async () => {
    const { db } = fakeDb();
    for (const input of [
      { actor: support, action: 'credit_grant', quantity: 51 * USD },
      { actor: support, action: 'refund', quantity: 1 },
      { actor: operations, action: 'credit_grant', quantity: 1 },
      { actor: support, action: 'credit_grant', quantity: 0 },
    ] as const) {
      const refusal = await checkLimit(input, db).catch((error: unknown) => error);
      expect(refusal, JSON.stringify(input)).toMatchObject({ userSafe: true });
    }
  });

  it.each([0, -1, 1.5, Number.NaN, undefined])('refuses the amount %s', async (quantity) => {
    const { db } = fakeDb();
    await expect(
      checkLimit(
        { actor: support, action: 'credit_grant', ...(quantity === undefined ? {} : { quantity }) },
        db,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('follows the stored value, not a number in code', async () => {
    const { db } = fakeDb({ limits: { ...STORED, support_grant_max_microusd: '1000000' } });
    await expect(
      checkLimit({ actor: support, action: 'credit_grant', quantity: 2 * USD }, db),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('refuses outright when the daily money total is zero', async () => {
    const { db } = fakeDb({
      limits: { ...STORED, support_money_total_microusd_per_day: '0' },
      used: null,
    });
    await expect(
      checkLimit({ actor: support, action: 'credit_grant', quantity: 1 }, db),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('does not limit the CEO and reads nothing', async () => {
    const { db } = fakeDb();
    await expect(
      checkLimit({ actor: ceo, action: 'credit_grant', quantity: 10_000 * USD }, db),
    ).resolves.toEqual({ limited: false });
    expect(db.query).not.toHaveBeenCalled();
  });

  it('refuses an action the role has no limit for', async () => {
    const { db } = fakeDb();
    await expect(
      checkLimit({ actor: operations, action: 'refund', quantity: 1 }, db),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      checkLimit({ actor: support, action: 'refund', quantity: 1 }, db),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(checkLimit({ actor: support, action: 'plan_change' }, db)).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('refuses when the limits cannot be read, with no fallback value', async () => {
    for (const options of [
      { limits: null },
      { limits: { ...STORED, support_grant_max_microusd: 'x' } },
    ]) {
      const { db } = fakeDb(options);
      await expect(
        checkLimit({ actor: support, action: 'credit_grant', quantity: 1 }, db),
      ).rejects.toMatchObject({ statusCode: 503 });
    }
    const failing = {
      query: vi.fn().mockRejectedValue(new Error('down')),
    } as unknown as DatabaseAdapter;
    await expect(readStaffLimits(failing)).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe('checkLimit on a daily count', () => {
  it('counts the action on the handle it was given and reports the count', async () => {
    const { db, calls } = fakeDb({ used: 3 });
    await expect(checkLimit({ actor: support, action: 'usage_reset' }, db)).resolves.toEqual({
      limited: true,
      key: 'support_usage_resets_per_day',
      used: 3,
      max: 20,
      dailyTotal: null,
      reservations: [{ key: 'support_usage_resets_per_day', day: '2026-12-08', amount: 1 }],
    });
    const reserve = reserveCall(calls);
    expect(reserve?.params).toEqual(['user_support', 'support_usage_resets_per_day', 20, 1]);
    expect(reserve?.sql).toMatch(/at time zone 'utc'/);
    expect(reserve?.sql).toMatch(/used \+ \$4::bigint <= \$3::bigint/);
  });

  it('counts a quantity in one reservation', async () => {
    const { db, calls } = fakeDb({ used: 10 });
    await checkLimit({ actor: support, action: 'usage_reset', quantity: 10 }, db);
    expect(reserveCall(calls)?.params?.[3]).toBe(10);
  });

  it('bounds Finance plan changes by a count of their own', async () => {
    const { db, calls } = fakeDb({ used: 1 });
    await expect(checkLimit({ actor: finance, action: 'plan_change' }, db)).resolves.toMatchObject({
      limited: true,
      key: 'finance_plan_changes_per_day',
      max: 20,
    });
    expect(reserveCall(calls)?.params?.[1]).toBe('finance_plan_changes_per_day');
  });

  it('refuses once the increment is refused at the limit', async () => {
    const { db } = fakeDb({ used: null });
    await expect(checkLimit({ actor: support, action: 'usage_reset' }, db)).rejects.toMatchObject({
      statusCode: 403,
      userSafe: true,
    });
  });

  it('refuses outright when the daily limit is zero', async () => {
    const { db, calls } = fakeDb({ limits: { ...STORED, support_usage_resets_per_day: 0 } });
    await expect(checkLimit({ actor: support, action: 'usage_reset' }, db)).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(reserveCall(calls)).toBeUndefined();
  });

  it('does not open a transaction of its own', async () => {
    const { db } = fakeDb({ used: 1 });
    await checkLimit({ actor: support, action: 'usage_reset' }, db);
    expect(db.transaction).not.toHaveBeenCalled();
  });
});

describe('assertWithinAmountLimit', () => {
  it('counts nothing, admits up to the per-action maximum and refuses above it', async () => {
    const { db, calls } = fakeDb();
    await expect(
      assertWithinAmountLimit({ actor: support, action: 'credit_grant', quantity: 50 * USD }, db),
    ).resolves.toBeUndefined();
    await expect(
      assertWithinAmountLimit(
        { actor: support, action: 'credit_grant', quantity: 50 * USD + 1 },
        db,
      ),
    ).rejects.toMatchObject({ statusCode: 403, userSafe: true });
    expect(reserveCall(calls)).toBeUndefined();
  });

  it('refuses a role with no limit for the action, and ignores the CEO and count limits', async () => {
    const { db } = fakeDb();
    await expect(
      assertWithinAmountLimit({ actor: operations, action: 'refund', quantity: 1 }, db),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      assertWithinAmountLimit({ actor: ceo, action: 'refund', quantity: 10 ** 12 }, db),
    ).resolves.toBeUndefined();
    await expect(
      assertWithinAmountLimit({ actor: support, action: 'usage_reset' }, db),
    ).resolves.toBeUndefined();
  });
});

describe('releaseLimit', () => {
  it('gives back exactly what the check counted, on the day it counted it', async () => {
    const { db, calls } = fakeDb({ used: 5 });
    const decision = await checkLimit({ actor: finance, action: 'refund', quantity: 30 * USD }, db);
    await releaseLimit(finance, decision, db);
    const release = calls.find((call) => call.sql.includes('update public.staff_limit_usage'));
    expect(release?.sql).toMatch(/greatest\(used - \$4::bigint, 0\)/);
    expect(release?.params).toEqual([
      'user_finance',
      'finance_money_total_microusd_per_day',
      '2026-12-08',
      30 * USD,
    ]);
  });

  it('does nothing for an unlimited actor', async () => {
    const { db } = fakeDb();
    await releaseLimit(ceo, { limited: false }, db);
    expect(db.execute).not.toHaveBeenCalled();
  });
});

describe('assertTargetIsNotStaff', () => {
  it('refuses the actor own account and an account holding a staff role', async () => {
    const own = fakeDb();
    await expect(assertTargetIsNotStaff(support, 'user_support', own.db)).rejects.toMatchObject({
      statusCode: 403,
      userSafe: true,
    });
    expect(own.calls).toHaveLength(0);

    const colleague = fakeDb({ holdsRole: true });
    await expect(
      assertTargetIsNotStaff(support, 'user_colleague', colleague.db),
    ).rejects.toMatchObject({ statusCode: 403, userSafe: true });
  });

  it('refuses the CEO’s own account as a target, which holds no staff role row', async () => {
    const { db } = fakeDb();
    await expect(assertTargetIsNotStaff(finance, 'user_ceo', db)).rejects.toMatchObject({
      statusCode: 403,
      userSafe: true,
    });
  });

  it('admits an account with no active staff role', async () => {
    const { db, calls } = fakeDb();
    await expect(assertTargetIsNotStaff(finance, 'user_customer', db)).resolves.toBeUndefined();
    expect(calls[0]?.sql).toMatch(/revoked_at is null/);
  });

  it('does not limit the CEO, and refuses when the lookup fails', async () => {
    const { db } = fakeDb({ holdsRole: true });
    await expect(assertTargetIsNotStaff(ceo, 'user_ceo', db)).resolves.toBeUndefined();
    const failing = {
      query: vi.fn().mockRejectedValue(new Error('down')),
    } as unknown as DatabaseAdapter;
    await expect(assertTargetIsNotStaff(support, 'user_customer', failing)).rejects.toMatchObject({
      statusCode: 503,
    });
  });

  it('refuses an empty target', async () => {
    const { db } = fakeDb();
    await expect(assertTargetIsNotStaff(support, '', db)).rejects.toMatchObject({
      statusCode: 403,
    });
  });
});

describe('changing the limits', () => {
  const request = new Request('https://app.example/api/admin/staff-limits');

  it('validates the patch before any write', () => {
    expect(validateStaffLimitPatch({ support_usage_resets_per_day: 5 })).toEqual({
      support_usage_resets_per_day: 5,
    });
    expect(validateStaffLimitPatch({ finance_money_total_microusd_per_day: 5 * 10 ** 9 })).toEqual({
      finance_money_total_microusd_per_day: 5 * 10 ** 9,
    });
    for (const bad of [
      { unknown_limit: 1 },
      { support_usage_resets_per_day: -1 },
      { support_usage_resets_per_day: 1.5 },
      { support_usage_resets_per_day: 2_147_483_648 },
      { finance_plan_changes_per_day: 2_147_483_648 },
      { finance_refund_max_microusd: '5' },
    ]) {
      expect(() => validateStaffLimitPatch(bad)).toThrow();
    }
  });

  it('writes only what changed, in one transaction with its audit record, and audits the old and new value', async () => {
    const { db, calls } = fakeDb();
    await updateStaffLimits(
      { ...ceo, request },
      { support_usage_resets_per_day: 5, finance_refund_max_microusd: 100 * USD },
      'set',
      db,
    );
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(calls.find((call) => call.sql.includes('for update'))).toBeDefined();
    expect(db.execute).toHaveBeenCalledTimes(1);
    const [sql, params] = vi.mocked(db.execute).mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/set support_usage_resets_per_day = \$1, updated_at = now\(\)/);
    expect(params).toEqual([5]);
    expect(recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_ceo',
        eventType: 'admin_policy_changed',
        db,
        required: true,
        detail: expect.objectContaining({
          resourceType: 'staff_limits',
          resourceId: 'staff_limits',
          actorRole: 'platform_admin',
          source: 'operator',
          changesBefore: ['support_usage_resets_per_day=20'],
          changesAfter: ['support_usage_resets_per_day=5'],
        }),
      }),
    );
  });

  it('fails the change when its audit record cannot be written', async () => {
    const { db } = fakeDb();
    vi.mocked(recordAuditEvent).mockRejectedValueOnce(new Error('audit table down'));
    await expect(
      updateStaffLimits({ ...ceo, request }, { support_usage_resets_per_day: 5 }, 'set', db),
    ).rejects.toThrow('audit table down');
  });

  it('writes nothing when nothing changed', async () => {
    const { db } = fakeDb();
    await updateStaffLimits({ ...ceo, request }, { support_usage_resets_per_day: 20 }, 'set', db);
    expect(db.execute).not.toHaveBeenCalled();
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses a change from any staff role, whatever calls it', async () => {
    const { db } = fakeDb();
    await expect(
      updateStaffLimits(
        { ...support, request },
        { support_grant_max_microusd: 10 ** 12 },
        'set',
        db,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(db.execute).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
  });
});

describe('rolling the limits back', () => {
  const request = new Request('https://app.example/api/admin/staff-limits');

  function newest(overrides: Record<string, unknown> = {}, userId: string | null = 'user_ceo') {
    vi.mocked(readNewestAuditRecord).mockResolvedValue({
      userId,
      details: {
        resource_type: 'staff_limits',
        resource_id: 'staff_limits',
        source: 'operator',
        actorRole: 'platform_admin',
        status: 'set',
        changesBefore: ['support_usage_resets_per_day=20'],
        changesAfter: ['support_usage_resets_per_day=5'],
        ...overrides,
      },
    });
  }

  it('restores the value the last change replaced, in one transaction, and audits it', async () => {
    const { db } = fakeDb({ limits: { ...STORED, support_usage_resets_per_day: 5 } });
    newest();
    await rollBackStaffLimits({ ...ceo, request }, db);
    expect(db.transaction).toHaveBeenCalledTimes(1);
    const [, params] = vi.mocked(db.execute).mock.calls[0] as [string, unknown[]];
    expect(params).toEqual([20]);
    expect(recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        db,
        required: true,
        detail: expect.objectContaining({ status: 'rolled_back', actorRole: 'platform_admin' }),
      }),
    );
  });

  it('reads the source for a resource of the right type, event type and id', async () => {
    const { db } = fakeDb({ limits: { ...STORED, support_usage_resets_per_day: 5 } });
    newest();
    await rollBackStaffLimits({ ...ceo, request }, db);
    expect(readNewestAuditRecord).toHaveBeenCalledWith(
      'admin_policy_changed',
      'staff_limits',
      'staff_limits',
      db,
    );
  });

  it.each([
    ['an actor who is not a platform admin', {}, 'user_support'],
    ['an actor with no account', {}, null],
    ['a record from another surface', { source: 'support' }, 'user_ceo'],
    ['a record from a staff actor role', { actorRole: 'finance' }, 'user_ceo'],
    ['a record in another state', { status: 'registered' }, 'user_ceo'],
    ['a record with no before values', { changesBefore: [] }, 'user_ceo'],
    ['a record with a before value it did not write', { changesBefore: ['nope=1'] }, 'user_ceo'],
  ])('refuses to restore from %s', async (_label, overrides, userId) => {
    const { db } = fakeDb();
    newest(overrides, userId);
    await expect(rollBackStaffLimits({ ...ceo, request }, db)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(db.execute).not.toHaveBeenCalled();
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('has nothing to roll back when there is no record', async () => {
    const { db } = fakeDb();
    await expect(rollBackStaffLimits({ ...ceo, request }, db)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it('refuses a staff role', async () => {
    const { db } = fakeDb();
    await expect(rollBackStaffLimits({ ...support, request }, db)).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('decodes only entries it wrote', () => {
    expect(decodeStaffLimitChange(['support_usage_resets_per_day=7'])).toEqual({
      support_usage_resets_per_day: 7,
    });
    expect(decodeStaffLimitChange(['nope=1'])).toBeNull();
    expect(decodeStaffLimitChange(['support_usage_resets_per_day=oops'])).toBeNull();
    expect(decodeStaffLimitChange([])).toBeNull();
  });
});
