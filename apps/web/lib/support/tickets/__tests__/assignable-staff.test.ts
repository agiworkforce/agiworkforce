import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibServerStaffAccess = typeof import('@/lib/server/staff-access');
type ModuleLibAuthAccountLifecycle = typeof import('@/lib/auth/account-lifecycle');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  resolveStaffContext: vi.fn(),
  readAccountStatus: vi.fn(),
}));

vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerStaffAccess>()),
  resolveStaffContext: mocks.resolveStaffContext,
}));
vi.mock('@/lib/auth/account-lifecycle', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibAuthAccountLifecycle>()),
  readAccountStatus: mocks.readAccountStatus,
}));

import { listAssignableStaff } from '../desk-store';

type Db = Parameters<typeof listAssignableStaff>[0];

const ROWS = [
  { id: 'user_ceo', display_name: 'Ceo', email: null },
  { id: 'user_support_ok', display_name: 'Sam', email: null },
  { id: 'user_no_2fa', display_name: 'No Factor', email: null },
  { id: 'user_suspended', display_name: 'Suspended', email: null },
  { id: 'user_finance', display_name: 'Fin', email: null },
];

describe('the people a case can be assigned to', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveStaffContext.mockImplementation(async (userId: string) => {
      if (userId === 'user_ceo') return { kind: 'platform_admin' };
      if (userId === 'user_no_2fa') return null;
      if (userId === 'user_finance') return { kind: 'staff', role: 'finance', email: 'f@x' };
      return { kind: 'staff', role: 'support', email: 's@x' };
    });
    mocks.readAccountStatus.mockImplementation(async (userId: string) =>
      userId === 'user_suspended' ? 'suspended' : 'active',
    );
  });

  it('lists only people who would pass the staff access checks right now', async () => {
    const db = { query: vi.fn(async () => ROWS) } as unknown as Db;
    const people = await listAssignableStaff(db);
    expect(people.map((person) => person.userId)).toEqual(['user_ceo', 'user_support_ok']);
    expect(mocks.resolveStaffContext).toHaveBeenCalledWith('user_no_2fa', 'user_no_2fa');
  });

  it('lists nobody whose checks cannot be read, rather than guessing', async () => {
    mocks.readAccountStatus.mockRejectedValue(new Error('database down'));
    const db = { query: vi.fn(async () => ROWS) } as unknown as Db;
    expect(await listAssignableStaff(db)).toEqual([]);
  });
});
