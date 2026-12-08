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
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Mod2>()),
  recordAuditEvent: vi.fn(),
}));
vi.mock('@/lib/auth/account-lifecycle', () => ({
  UNATTENDED_RUN_DENIED_STATUSES: vi.fn(),
  accountAccessForSignIn: vi.fn(),
  ownerMayRunUnattendedSql: vi.fn(),
  readAccountStatus: vi.fn(),
}));
vi.mock('@/lib/server/identity', () => ({
  getIdentityAuthorizedParties: vi.fn(),
  getIdentityProvider: vi.fn(),
  getRequestIdentity: vi.fn(),
  verifyIdentitySessionToken: vi.fn(),
  getIdentityUser: vi.fn(),
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';
import { STAFF_EMAIL_DOMAINS_ENV_VAR } from '@/features/admin/lib/staff-email-domains';
import { readAccountStatus } from '@/lib/auth/account-lifecycle';
import { recordAuditEvent, sanitizeAuditDetail } from '@/lib/security-audit';
import { getIdentityUser } from '@/lib/server/identity';
import {
  grantStaffRole,
  listStaffRoles,
  revokeStaffRole,
  type StaffRoleActor,
} from './staff-roles-admin';

const CEO_ID = 'user_ceo';
const request = new Request('https://example.test/api/admin/staff-roles');
const ceo: StaffRoleActor = { userId: CEO_ID, staff: { kind: 'platform_admin' }, request };
const support: StaffRoleActor = {
  userId: 'user_support',
  staff: { kind: 'staff', role: 'support', email: 'a@company.test' },
  request,
};

interface FakeOptions {
  profile?: boolean;
  activeRole?: string | null;
  insertReturns?: boolean;
  revokeReturns?: string | null;
}

function fakeDb(options: FakeOptions = {}) {
  const calls: Array<{ sql: string; params: unknown[] | undefined }> = [];
  const db: DatabaseAdapter = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (sql.includes('from public.profiles where id')) {
        return options.profile === false ? [] : [{ id: params?.[0] }];
      }
      if (sql.includes('select role from public.staff_roles')) {
        return options.activeRole ? [{ role: options.activeRole }] : [];
      }
      if (sql.includes('insert into public.staff_roles')) {
        return options.insertReturns === false ? [] : [{ id: 'row_1' }];
      }
      if (sql.includes('update public.staff_roles')) {
        return options.revokeReturns ? [{ role: options.revokeReturns }] : [];
      }
      if (sql.includes('from public.staff_roles r')) return [];
      return [];
    }),
    execute: vi.fn(async () => 1),
    transaction: vi.fn(async (work: (tx: DatabaseAdapter) => Promise<unknown>) => work(db)),
  } as unknown as DatabaseAdapter;
  return { db, calls };
}

const verifiedStaff = {
  id: 'user_target',
  primaryEmail: 'new.hire@company.test',
  primaryEmailVerification: 'verified',
  twoFactorEnabled: true,
};

beforeEach(() => {
  vi.mocked(recordAuditEvent).mockReset();
  vi.mocked(readAccountStatus).mockReset().mockResolvedValue('active');
  vi.mocked(getIdentityUser)
    .mockReset()
    .mockResolvedValue(verifiedStaff as never);
  process.env[STAFF_EMAIL_DOMAINS_ENV_VAR] = 'company.test';
  process.env[PLATFORM_ADMIN_ENV_VAR] = CEO_ID;
});

describe('grantStaffRole', () => {
  it('grants a role to an active account with a verified company email and audits before and after', async () => {
    const { db, calls } = fakeDb();
    await grantStaffRole(ceo, { targetUserId: 'user_target', role: 'finance' }, db);

    const insert = calls.find((call) => call.sql.includes('insert into public.staff_roles'));
    expect(insert?.params).toEqual(['user_target', 'finance', CEO_ID]);
    expect(recordAuditEvent).toHaveBeenCalledTimes(1);
    const event = vi.mocked(recordAuditEvent).mock.calls[0]?.[0];
    expect(event).toMatchObject({ userId: CEO_ID, eventType: 'admin_policy_changed' });

    const stored = sanitizeAuditDetail(event?.detail);
    expect(stored).toMatchObject({
      resourceType: 'staff_role',
      resourceId: 'user_target',
      targetUserId: 'user_target',
      actorRole: 'platform_admin',
      role: 'finance',
      status: 'granted',
      changesBefore: ['role=none'],
      changesAfter: ['role=finance'],
    });
  });

  it('writes its audit record on the grant transaction and fails the grant when it cannot', async () => {
    const { db } = fakeDb();
    await grantStaffRole(ceo, { targetUserId: 'user_target', role: 'finance' }, db);
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ db, required: true }));

    vi.mocked(recordAuditEvent).mockRejectedValueOnce(new Error('audit table down'));
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'finance' }, db),
    ).rejects.toThrow('audit table down');
  });

  it('refuses an account with no two-factor sign-in', async () => {
    vi.mocked(getIdentityUser).mockResolvedValue({
      ...verifiedStaff,
      twoFactorEnabled: false,
    } as never);
    const { db, calls } = fakeDb();
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'support' }, db),
    ).rejects.toThrow(/no two-factor sign-in/);
    expect(calls.some((call) => call.sql.includes('insert into'))).toBe(false);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses an identity record that is not the account asked about', async () => {
    vi.mocked(getIdentityUser).mockResolvedValue({ ...verifiedStaff, id: 'someone_else' } as never);
    const { db } = fakeDb();
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'support' }, db),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('refuses a staff member as the actor, whatever the route let through', async () => {
    const { db, calls } = fakeDb();
    await expect(
      grantStaffRole(support, { targetUserId: 'user_target', role: 'finance' }, db),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(calls).toHaveLength(0);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses to make the CEO staff', async () => {
    const { db } = fakeDb();
    await expect(
      grantStaffRole(ceo, { targetUserId: CEO_ID, role: 'support' }, db),
    ).rejects.toThrow(/cannot be made staff/);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses when no company domain is configured', async () => {
    delete process.env[STAFF_EMAIL_DOMAINS_ENV_VAR];
    const { db } = fakeDb();
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'support' }, db),
    ).rejects.toThrow(/No company email domain/);
  });

  it('refuses an account that does not exist', async () => {
    const { db } = fakeDb({ profile: false });
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_missing', role: 'support' }, db),
    ).rejects.toThrow(/does not exist/);
  });

  it('refuses an account that is not active', async () => {
    vi.mocked(readAccountStatus).mockResolvedValue('suspended');
    const { db } = fakeDb();
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'support' }, db),
    ).rejects.toThrow(/not active/);
  });

  it.each(['unverified', 'unknown'])('refuses a %s primary email', async (verification) => {
    vi.mocked(getIdentityUser).mockResolvedValue({
      ...verifiedStaff,
      primaryEmailVerification: verification,
    } as never);
    const { db } = fakeDb();
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'support' }, db),
    ).rejects.toThrow(/no verified primary email/);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses a verified email on another domain, including a lookalike', async () => {
    vi.mocked(getIdentityUser).mockResolvedValue({
      ...verifiedStaff,
      primaryEmail: 'a@evil-company.test',
    } as never);
    const { db } = fakeDb();
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'support' }, db),
    ).rejects.toThrow(/not on a configured company domain/);
  });

  it('refuses an account the identity provider does not know', async () => {
    vi.mocked(getIdentityUser).mockResolvedValue(null);
    const { db } = fakeDb();
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'support' }, db),
    ).rejects.toThrow(/does not exist/);
  });

  it('fails closed when the identity provider cannot be read', async () => {
    vi.mocked(getIdentityUser).mockRejectedValue(new Error('down'));
    const { db } = fakeDb();
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'support' }, db),
    ).rejects.toMatchObject({ statusCode: 503 });
  });

  it('allows one active role per account: a second grant is refused, not stacked', async () => {
    const { db, calls } = fakeDb({ activeRole: 'support' });
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'finance' }, db),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(calls.some((call) => call.sql.includes('insert into'))).toBe(false);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('treats a concurrent grant that loses the unique index as a conflict', async () => {
    const { db } = fakeDb({ insertReturns: false });
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'finance' }, db),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses a role that is not one of the five', async () => {
    const { db } = fakeDb();
    await expect(
      grantStaffRole(ceo, { targetUserId: 'user_target', role: 'owner' as never }, db),
    ).rejects.toThrow(/not a staff role/);
  });
});

describe('revokeStaffRole', () => {
  it('revokes at once and audits the role that was removed', async () => {
    const { db, calls } = fakeDb({ revokeReturns: 'engineering' });
    await revokeStaffRole(ceo, { targetUserId: 'user_target' }, db);

    const update = calls.find((call) => call.sql.includes('update public.staff_roles'));
    expect(update?.sql).toContain('revoked_at = now()');
    expect(update?.params).toEqual(['user_target', CEO_ID]);
    const stored = sanitizeAuditDetail(vi.mocked(recordAuditEvent).mock.calls[0]?.[0].detail);
    expect(stored).toMatchObject({
      actorRole: 'platform_admin',
      previousRole: 'engineering',
      status: 'revoked',
      changesBefore: ['role=engineering'],
      changesAfter: ['role=none'],
    });
  });

  it('revokes without checking the account, so a suspended person loses the role too', async () => {
    vi.mocked(readAccountStatus).mockResolvedValue('suspended');
    vi.mocked(getIdentityUser).mockResolvedValue(null);
    const { db } = fakeDb({ revokeReturns: 'support' });
    await expect(revokeStaffRole(ceo, { targetUserId: 'user_target' }, db)).resolves.toBeDefined();
    expect(readAccountStatus).not.toHaveBeenCalled();
    expect(getIdentityUser).not.toHaveBeenCalled();
  });

  it('refuses an account with no active role and writes no audit', async () => {
    const { db } = fakeDb({ revokeReturns: null });
    await expect(revokeStaffRole(ceo, { targetUserId: 'user_target' }, db)).rejects.toThrow(
      /no active staff role/,
    );
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses a staff member as the actor', async () => {
    const { db, calls } = fakeDb({ revokeReturns: 'support' });
    await expect(
      revokeStaffRole(support, { targetUserId: 'user_target' }, db),
    ).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(calls).toHaveLength(0);
  });
});

describe('listStaffRoles', () => {
  it('reports whether any company domain is configured', async () => {
    const { db } = fakeDb();
    expect((await listStaffRoles(db)).emailDomainsConfigured).toBe(true);
    delete process.env[STAFF_EMAIL_DOMAINS_ENV_VAR];
    expect((await listStaffRoles(db)).emailDomainsConfigured).toBe(false);
  });

  it('drops a row whose stored role is not a known role', async () => {
    const db = {
      query: vi.fn(async () => [
        {
          id: '1',
          user_id: 'u1',
          role: 'support',
          granted_by: CEO_ID,
          granted_at: '2026-12-08T00:00:00.000Z',
          revoked_at: null,
          revoked_by: null,
          email: 'a@company.test',
        },
        {
          id: '2',
          user_id: 'u2',
          role: 'wizard',
          granted_by: CEO_ID,
          granted_at: '2026-12-08T00:00:00.000Z',
          revoked_at: null,
          revoked_by: null,
          email: null,
        },
      ]),
    } as unknown as DatabaseAdapter;
    const view = await listStaffRoles(db);
    expect(view.roles.map((entry) => entry.userId)).toEqual(['u1']);
  });
});
