import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('../logger');
type ImportedModuleType1 = typeof import('../api-auth');
type ImportedModuleType2 = typeof import('@/lib/server/staff-access');

vi.mock('server-only', () => ({}));
vi.mock('../logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../api-auth', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(),
}));

const { resolveStaffContext } = vi.hoisted(() => ({ resolveStaffContext: vi.fn() }));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType2>()),
  resolveStaffContext,
}));

import { assertAccountActive, getClerkAuthUser } from '../api-auth';
import { requireStaffCapability } from '../auth-guards';

const authUser = vi.mocked(getClerkAuthUser);
const accountActive = vi.mocked(assertAccountActive);
const request = {} as unknown as NextRequest;

beforeEach(() => {
  authUser.mockReset();
  accountActive.mockReset();
  accountActive.mockResolvedValue(undefined);
  resolveStaffContext.mockReset();
  authUser.mockResolvedValue({
    userId: 'user_1',
    sessionIdentity: { subject: 'subject_1', sessionId: 'sess_1' },
  });
});

describe('requireStaffCapability', () => {
  it('resolves staff for the session identity subject, and for none when the request has none', async () => {
    authUser.mockResolvedValue({ userId: 'user_1' });
    resolveStaffContext.mockResolvedValue(null);
    await expect(requireStaffCapability(request, 'usage.reset_one')).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(resolveStaffContext).toHaveBeenCalledWith('user_1', undefined);
  });

  it('returns the actor and the resolved staff context for a role that holds the capability', async () => {
    resolveStaffContext.mockResolvedValue({ kind: 'staff', role: 'support', email: 'a@b.test' });
    await expect(requireStaffCapability(request, 'usage.reset_one')).resolves.toMatchObject({
      userId: 'user_1',
      staff: { kind: 'staff', role: 'support', email: 'a@b.test' },
    });
    expect(resolveStaffContext).toHaveBeenCalledWith('user_1', 'subject_1');
    expect(accountActive).toHaveBeenCalledWith('user_1');
  });

  it('lets the CEO through every capability', async () => {
    resolveStaffContext.mockResolvedValue({ kind: 'platform_admin' });
    await expect(requireStaffCapability(request, 'staff.grant_roles')).resolves.toMatchObject({
      staff: { kind: 'platform_admin' },
    });
  });

  it('answers 404 to a role without the capability', async () => {
    resolveStaffContext.mockResolvedValue({ kind: 'staff', role: 'analyst', email: 'a@b.test' });
    await expect(requireStaffCapability(request, 'flags.manage')).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(requireStaffCapability(request, 'ads.manage')).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('answers 404 to anyone who is not staff', async () => {
    resolveStaffContext.mockResolvedValue(null);
    await expect(requireStaffCapability(request, 'overview.view')).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('answers 404 to a device token, whoever it belongs to', async () => {
    authUser.mockResolvedValue({ userId: 'user_1', surfaceClass: 'developer' });
    resolveStaffContext.mockResolvedValue({ kind: 'platform_admin' });
    await expect(requireStaffCapability(request, 'overview.view')).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(resolveStaffContext).not.toHaveBeenCalled();
  });

  it('propagates a failed sign-in and an inactive account', async () => {
    authUser.mockRejectedValueOnce(Object.assign(new Error('unauth'), { statusCode: 401 }));
    await expect(requireStaffCapability(request, 'overview.view')).rejects.toMatchObject({
      statusCode: 401,
    });
    resolveStaffContext.mockResolvedValue({ kind: 'staff', role: 'support', email: 'a@b.test' });
    accountActive.mockRejectedValueOnce(Object.assign(new Error('suspended'), { statusCode: 403 }));
    await expect(requireStaffCapability(request, 'overview.view')).rejects.toMatchObject({
      statusCode: 403,
    });
  });
});
