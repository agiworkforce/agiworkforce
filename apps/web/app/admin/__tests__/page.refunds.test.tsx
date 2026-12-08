import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({ subject: vi.fn(), staff: vi.fn() }));

class NotFoundSignal extends Error {}

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new NotFoundSignal('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/lib/server/identity', () => ({
  getIdentityAuthorizedParties: vi.fn(),
  getIdentityProvider: vi.fn(),
  verifyIdentitySessionToken: vi.fn(),
  getRequestIdentity: async () => ({ subject: mocks.subject() }),
  getIdentityUser: vi.fn(),
}));
vi.mock('@/lib/server/staff-access', () => ({
  STAFF_IDENTITY_CACHE_TTL_MS: vi.fn(),
  clearStaffIdentityCache: vi.fn(),
  resolveStaffContext: (...args: unknown[]) => mocks.staff(...args),
}));
vi.mock('@/features/admin/pages/RefundOperationsPage', () => ({
  default: () => null,
}));

import AdminRefundsPage from '../refunds/page';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.subject.mockReturnValue('user_1');
});

describe('the refunds page', () => {
  it('opens for the CEO', async () => {
    mocks.staff.mockResolvedValue({ kind: 'platform_admin' });
    await expect(AdminRefundsPage()).resolves.toBeTruthy();
  });

  it('opens for Finance, which holds the refund capability', async () => {
    mocks.staff.mockResolvedValue({ kind: 'staff', role: 'finance', email: 'a@b.test' });
    await expect(AdminRefundsPage()).resolves.toBeTruthy();
  });

  it.each(['support', 'operations', 'engineering', 'analyst'] as const)(
    'is not found for %s',
    async (role) => {
      mocks.staff.mockResolvedValue({ kind: 'staff', role, email: 'a@b.test' });
      await expect(AdminRefundsPage()).rejects.toBeInstanceOf(NotFoundSignal);
    },
  );

  it('is not found for an account with no role', async () => {
    mocks.staff.mockResolvedValue(null);
    await expect(AdminRefundsPage()).rejects.toBeInstanceOf(NotFoundSignal);
  });
});
