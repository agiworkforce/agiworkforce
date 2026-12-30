import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/logger');
type ImportedModuleType1 = typeof import('@/lib/server/neon-db');
type ImportedModuleType2 = typeof import('@/lib/auth/account-lifecycle');
type ImportedModuleType3 = typeof import('@/lib/server/identity');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const { query, readAccountStatus, getIdentityUser } = vi.hoisted(() => ({
  query: vi.fn(),
  readAccountStatus: vi.fn(),
  getIdentityUser: vi.fn(),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  getNeonDb: () => ({ query }),
}));
vi.mock('@/lib/auth/account-lifecycle', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType2>()),
  readAccountStatus,
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType3>()),
  getIdentityUser,
}));

import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';
import { STAFF_EMAIL_DOMAINS_ENV_VAR } from '@/features/admin/lib/staff-email-domains';
import {
  STAFF_IDENTITY_CACHE_TTL_MS,
  clearStaffIdentityCache,
  resolveStaffContext,
} from './staff-access';
import { clearSettingsCache } from './settings-registry';

const COMPANY = 'company.example';

function identity(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user_staff',
    primaryEmail: `person@${COMPANY}`,
    primaryEmailVerification: 'verified',
    twoFactorEnabled: true,
    ...overrides,
  };
}

const saved = {
  admin: process.env[PLATFORM_ADMIN_ENV_VAR],
  domains: process.env[STAFF_EMAIL_DOMAINS_ENV_VAR],
};

function restore(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

beforeEach(() => {
  clearStaffIdentityCache();
  clearSettingsCache();
  query.mockReset();
  readAccountStatus.mockReset();
  getIdentityUser.mockReset();
  process.env[PLATFORM_ADMIN_ENV_VAR] = 'user_ceo';
  process.env[STAFF_EMAIL_DOMAINS_ENV_VAR] = COMPANY;
  query.mockResolvedValue([{ role: 'support' }]);
  readAccountStatus.mockResolvedValue('active');
  getIdentityUser.mockResolvedValue(identity());
});

afterEach(() => {
  vi.useRealTimers();
  restore(PLATFORM_ADMIN_ENV_VAR, saved.admin);
  restore(STAFF_EMAIL_DOMAINS_ENV_VAR, saved.domains);
});

describe('resolveStaffContext', () => {
  it('admits a verified company email with an active role on an active account', async () => {
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toEqual({
      kind: 'staff',
      role: 'support',
      email: `person@${COMPANY}`,
    });
  });

  it('admits a platform admin with a personal address and no role row', async () => {
    getIdentityUser.mockResolvedValue(
      identity({ primaryEmail: 'founder@gmail.com', primaryEmailVerification: 'unverified' }),
    );
    query.mockResolvedValue([]);
    process.env[STAFF_EMAIL_DOMAINS_ENV_VAR] = '';

    await expect(resolveStaffContext('user_ceo', 'user_ceo')).resolves.toEqual({
      kind: 'platform_admin',
    });
    expect(query).not.toHaveBeenCalled();
    expect(getIdentityUser).not.toHaveBeenCalled();
  });

  it('reads the identity of the session subject, never of the stored account id', async () => {
    await resolveStaffContext('user_staff', 'subject_1');
    expect(getIdentityUser).toHaveBeenCalledWith('subject_1');
  });

  it('denies an identity record that is not the subject that signed in', async () => {
    getIdentityUser.mockResolvedValue(identity({ id: 'someone_else' }));
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
  });

  it.each([undefined, null, ''])(
    'denies a request with no session subject (%j)',
    async (subject) => {
      await expect(resolveStaffContext('user_staff', subject)).resolves.toBeNull();
      expect(getIdentityUser).not.toHaveBeenCalled();
    },
  );

  it.each([false, undefined, null, 'true'])(
    'denies an identity whose two-factor sign-in is %j',
    async (twoFactorEnabled) => {
      getIdentityUser.mockResolvedValue(identity({ twoFactorEnabled }));
      await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
    },
  );

  it('does not ask a platform admin for a second factor', async () => {
    getIdentityUser.mockResolvedValue(identity({ twoFactorEnabled: false }));
    await expect(resolveStaffContext('user_ceo', 'user_ceo')).resolves.toEqual({
      kind: 'platform_admin',
    });
  });

  it.each(['unverified', 'unknown'])('denies a %s primary email', async (verification) => {
    getIdentityUser.mockResolvedValue(identity({ primaryEmailVerification: verification }));
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
  });

  it.each([
    [
      'Loosening the sandbox asks you to confirm in a system dialog when you save.',
      'person@other.example',
    ],
    ['a look-alike suffix', `person@evil-${COMPANY}`],
    ['a subdomain that is not listed', `person@mail.${COMPANY}`],
    ['a company name before another at sign', `${COMPANY}@other.example`],
  ])('denies %s', async (_name, email) => {
    getIdentityUser.mockResolvedValue(identity({ primaryEmail: email }));
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
  });

  it('matches the domain without regard to case', async () => {
    getIdentityUser.mockResolvedValue(
      identity({ primaryEmail: `Person@${COMPANY.toUpperCase()}` }),
    );
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toMatchObject({
      kind: 'staff',
    });
  });

  it('denies a missing primary email and a missing identity', async () => {
    getIdentityUser.mockResolvedValueOnce(identity({ primaryEmail: null }));
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
    getIdentityUser.mockResolvedValueOnce(null);
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
  });

  it('denies an account with no active role row, which is how a revoked role reads', async () => {
    query.mockResolvedValue([]);
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
    const [sql] = query.mock.calls[0] as [string];
    expect(sql).toMatch(/revoked_at is null/);
  });

  it('denies a role the application does not know', async () => {
    query.mockResolvedValue([{ role: 'owner' }]);
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
  });

  it.each([
    'locked',
    'recovery_pending',
    'suspended',
    'banned',
    'deletion_scheduled',
    'deleted',
    null,
  ])('denies an account that is %s', async (status) => {
    readAccountStatus.mockResolvedValue(status);
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
  });

  it('denies every staff member when no domain is configured', async () => {
    delete process.env[STAFF_EMAIL_DOMAINS_ENV_VAR];
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
    process.env[STAFF_EMAIL_DOMAINS_ENV_VAR] = ' , ';
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
  });

  it('denies when the role lookup, the status read or the identity lookup fails', async () => {
    query.mockRejectedValueOnce(new Error('database down'));
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();

    readAccountStatus.mockRejectedValueOnce(new Error('database down'));
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();

    getIdentityUser.mockRejectedValueOnce(new Error('identity provider down'));
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
  });

  it('denies an absent user id', async () => {
    await expect(resolveStaffContext(null, 'user_staff')).resolves.toBeNull();
    await expect(resolveStaffContext('', 'user_staff')).resolves.toBeNull();
  });

  it('reads the role again on every call, so a revocation is immediate', async () => {
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toMatchObject({
      kind: 'staff',
    });
    query.mockResolvedValue([]);
    await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
    const roleReads = query.mock.calls.filter(([sql]) => String(sql).includes('staff_roles'));
    expect(roleReads).toHaveLength(2);
  });

  it('does not honour ACCOUNT_STATUS_FAIL_OPEN', async () => {
    process.env['ACCOUNT_STATUS_FAIL_OPEN'] = 'true';
    try {
      readAccountStatus.mockRejectedValue(new Error('database down'));
      await expect(resolveStaffContext('user_staff', 'user_staff')).resolves.toBeNull();
    } finally {
      delete process.env['ACCOUNT_STATUS_FAIL_OPEN'];
    }
  });
});

describe('resolveStaffContext identity cache', () => {
  const staff = () => resolveStaffContext('user_staff', 'user_staff');

  it('reads the identity provider once for a burst of requests', async () => {
    await expect(Promise.all([staff(), staff()])).resolves.toHaveLength(2);
    for (let i = 0; i < 10; i += 1) {
      await expect(staff()).resolves.toMatchObject({ kind: 'staff' });
    }
    // The two concurrent first calls may each read; every later call reuses the read.
    expect(getIdentityUser.mock.calls.length).toBeLessThanOrEqual(2);
    getIdentityUser.mockClear();
    await staff();
    expect(getIdentityUser).not.toHaveBeenCalled();
  });

  it('reads again once the entry has expired', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
    await staff();
    expect(getIdentityUser).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + STAFF_IDENTITY_CACHE_TTL_MS - 1);
    await staff();
    expect(getIdentityUser).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 2);
    getIdentityUser.mockResolvedValue(identity({ twoFactorEnabled: false }));
    await expect(staff()).resolves.toBeNull();
    expect(getIdentityUser).toHaveBeenCalledTimes(2);
  });

  it('drops an entry older than a window that was shortened after it was stored', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
    const window = (seconds: number | null) => {
      query.mockImplementation(async (sql: string) =>
        sql.includes('platform_settings')
          ? seconds === null
            ? []
            : [{ key: 'staff_identity_cache_seconds', value: seconds }]
          : [{ role: 'support' }],
      );
      clearSettingsCache();
    };
    window(null);
    await staff();
    expect(getIdentityUser).toHaveBeenCalledTimes(1);

    // Twenty seconds later the CEO shortens the window to ten: the entry is older than that.
    vi.setSystemTime(Date.now() + 20_000);
    window(10);
    getIdentityUser.mockResolvedValue(identity({ twoFactorEnabled: false }));
    await expect(staff()).resolves.toBeNull();
    expect(getIdentityUser).toHaveBeenCalledTimes(2);
  });

  it('keeps nothing when the window is zero', async () => {
    query.mockImplementation(async (sql: string) =>
      sql.includes('platform_settings')
        ? [{ key: 'staff_identity_cache_seconds', value: 0 }]
        : [{ role: 'support' }],
    );
    clearSettingsCache();
    await staff();
    await staff();
    expect(getIdentityUser).toHaveBeenCalledTimes(2);
  });

  it('keeps the lag for an identity change within one minute', () => {
    expect(STAFF_IDENTITY_CACHE_TTL_MS).toBeLessThanOrEqual(60_000);
  });

  it('denies a revoked role at once, while the identity read is still cached', async () => {
    await expect(staff()).resolves.toMatchObject({ kind: 'staff' });
    expect(getIdentityUser).toHaveBeenCalledTimes(1);

    query.mockResolvedValue([]);
    await expect(staff()).resolves.toBeNull();
    expect(getIdentityUser).toHaveBeenCalledTimes(1);
  });

  it('denies a suspended account at once, while the identity read is still cached', async () => {
    await expect(staff()).resolves.toMatchObject({ kind: 'staff' });
    readAccountStatus.mockResolvedValue('suspended');
    await expect(staff()).resolves.toBeNull();
    expect(getIdentityUser).toHaveBeenCalledTimes(1);
  });

  it('applies a changed domain list at once, while the identity read is still cached', async () => {
    await expect(staff()).resolves.toMatchObject({ kind: 'staff' });
    process.env[STAFF_EMAIL_DOMAINS_ENV_VAR] = 'other.example';
    await expect(staff()).resolves.toBeNull();
    expect(getIdentityUser).toHaveBeenCalledTimes(1);
  });

  it('never lets the cache reach the platform-admin check', async () => {
    await expect(staff()).resolves.toMatchObject({ kind: 'staff' });
    process.env[PLATFORM_ADMIN_ENV_VAR] = 'user_staff';
    await expect(staff()).resolves.toEqual({ kind: 'platform_admin' });
    process.env[PLATFORM_ADMIN_ENV_VAR] = 'user_ceo';
    query.mockResolvedValue([]);
    await expect(staff()).resolves.toBeNull();
  });

  it('does not cache a failed lookup, a timeout or a missing record', async () => {
    getIdentityUser.mockRejectedValueOnce(new Error('rate limited'));
    await expect(staff()).resolves.toBeNull();
    getIdentityUser.mockResolvedValueOnce(null);
    await expect(staff()).resolves.toBeNull();
    getIdentityUser.mockResolvedValueOnce(identity({ id: 'someone_else' }));
    await expect(staff()).resolves.toBeNull();
    expect(getIdentityUser).toHaveBeenCalledTimes(3);

    await expect(staff()).resolves.toMatchObject({ kind: 'staff' });
    expect(getIdentityUser).toHaveBeenCalledTimes(4);
  });

  it('keeps each subject apart', async () => {
    await staff();
    getIdentityUser.mockResolvedValue(identity({ id: 'user_other', twoFactorEnabled: false }));
    await expect(resolveStaffContext('user_other', 'user_other')).resolves.toBeNull();
    expect(getIdentityUser).toHaveBeenCalledTimes(2);
    await expect(staff()).resolves.toMatchObject({ kind: 'staff' });
    expect(getIdentityUser).toHaveBeenCalledTimes(2);
  });
});
