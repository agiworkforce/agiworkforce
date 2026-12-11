import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/features/auth/RefusedAccountScreen', () => ({
  refusedAccountScreen: async () => null,
}));
import React from 'react';

const {
  mockGetUser,
  mockAuth,
  mockRedirect,
  mockAssertAccountActive,
  mockRequireCurrentTerms,
  mockAdultEligibility,
  mockNotFound,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockAuth: vi.fn(),
  mockRedirect: vi.fn(),
  mockAssertAccountActive: vi.fn(),
  mockRequireCurrentTerms: vi.fn(),
  mockAdultEligibility: vi.fn(),
  mockNotFound: vi.fn(),
}));

vi.mock('@clerk/nextjs/server', () => ({
  auth: () => mockAuth(),
  clerkClient: () =>
    Promise.resolve({
      users: {
        getUser: (id: string) => mockGetUser(id),
      },
    }),
}));

vi.mock('next/navigation', () => ({
  redirect: (url: string): never => mockRedirect(url) as never,
  notFound: (): never => mockNotFound() as never,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-auth', () => ({
  assertAccountActive: (...args: unknown[]) => mockAssertAccountActive(...args),
}));
vi.mock('@/lib/server/require-current-terms', () => ({
  requireCurrentTermsAcceptance: (...args: unknown[]) => mockRequireCurrentTerms(...args),
}));
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  readAdultEligibilityState: (...args: unknown[]) => mockAdultEligibility(...args),
}));

const { default: AdminLayout } = await import('@/app/admin/layout');

function throwingRedirect(url: string): never {
  const err = new Error('NEXT_REDIRECT');
  (err as unknown as Record<string, unknown>)['digest'] = `NEXT_REDIRECT;push;${url};307;`;
  throw err;
}

async function callLayout() {
  const children = React.createElement('div', null, 'admin content');
  return AdminLayout({ children });
}

describe('AdminLayout, role gate', () => {
  beforeEach(() => {
    mockAuth.mockResolvedValue({ userId: 'user-123' });
    mockGetUser.mockResolvedValue({ id: 'user-123', publicMetadata: {} });
    mockRedirect.mockImplementation(throwingRedirect);
    mockNotFound.mockImplementation(() => {
      throw new Error('NEXT_NOT_FOUND');
    });
    mockAssertAccountActive.mockResolvedValue(undefined);
    mockRequireCurrentTerms.mockResolvedValue(undefined);
    mockAdultEligibility.mockResolvedValue('confirmed');
  });

  it('sends an unauthenticated request to the session recovery page', async () => {
    mockAuth.mockResolvedValue({ userId: null });

    await expect(callLayout()).rejects.toThrow();
    expect(mockRedirect).toHaveBeenCalledWith('/session-expired?redirectTo=%2Fadmin');
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it.each(['unconfirmed', 'ineligible'])(
    'sends an admin whose age decision is %s to the review screen before reading the role',
    async (state) => {
      mockAdultEligibility.mockResolvedValue(state);

      await expect(callLayout()).rejects.toThrow();
      expect(mockRedirect).toHaveBeenCalledWith('/login/complete?redirectTo=%2Fadmin');
      expect(mockAdultEligibility).toHaveBeenCalledWith('user-123');
      expect(mockGetUser).not.toHaveBeenCalled();
    },
  );

  it('answers not found when an authenticated user has no role in publicMetadata', async () => {
    mockGetUser.mockResolvedValue({ id: 'user-123', publicMetadata: {} });

    await expect(callLayout()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it('answers not found when an authenticated user has role "member"', async () => {
    mockGetUser.mockResolvedValue({ id: 'user-123', publicMetadata: { role: 'member' } });

    await expect(callLayout()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it('answers not found when an authenticated user has role "user"', async () => {
    mockGetUser.mockResolvedValue({ id: 'user-123', publicMetadata: { role: 'user' } });

    await expect(callLayout()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it('allows access and returns children when publicMetadata.role is "admin"', async () => {
    mockGetUser.mockResolvedValue({ id: 'user-123', publicMetadata: { role: 'admin' } });
    mockRedirect.mockImplementation(() => undefined as never);

    const result = await callLayout();
    expect(result).toBeDefined();
    expect(mockRedirect).not.toHaveBeenCalledWith('/');
    expect(mockAssertAccountActive).toHaveBeenCalledWith('user-123');
    expect(mockRequireCurrentTerms).toHaveBeenCalledWith('user-123', '/admin');
  });

  it('allows access and returns children when publicMetadata.role is "owner"', async () => {
    mockGetUser.mockResolvedValue({ id: 'user-123', publicMetadata: { role: 'owner' } });
    mockRedirect.mockImplementation(() => undefined as never);

    const result = await callLayout();
    expect(result).toBeDefined();
    expect(mockRedirect).not.toHaveBeenCalledWith('/');
  });

  it('calls getUser with the userId returned from auth()', async () => {
    mockAuth.mockResolvedValue({ userId: 'user-abc' });
    mockGetUser.mockResolvedValue({ id: 'user-abc', publicMetadata: { role: 'admin' } });
    mockRedirect.mockImplementation(() => undefined as never);

    await callLayout();
    expect(mockGetUser).toHaveBeenCalledWith('user-abc');
  });
});
