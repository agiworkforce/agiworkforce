import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  resolveActiveOrganizationId: vi.fn(),
  assertTenantNotLockedDown: vi.fn(),
}));
const loggerMock = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: loggerMock,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logAuthFailure: vi.fn(),
}));
vi.mock('@/lib/observability/trace-context', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  setTenantScope: vi.fn(),
}));
vi.mock('@/lib/mfa-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertMfaPolicy: vi.fn(),
}));
vi.mock('@/lib/ip-allow-list-gate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertIpAllowList: vi.fn(),
}));
vi.mock('@/lib/services/api-key-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ApiKeyService: {},
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getNeonDb: () => ({}),
}));
vi.mock('@/lib/server/developer-token', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));
vi.mock('@/lib/server/identity-account', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));
vi.mock('@/lib/auth/account-lifecycle', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readAccountStatus: vi.fn(async () => 'active'),
}));
vi.mock('@/lib/services/org-sharing-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveActiveOrganizationId: (...args: unknown[]) => mocks.resolveActiveOrganizationId(...args),
}));
vi.mock('@/lib/feature-flags/tenant-lockdown', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertTenantNotLockedDown: (...args: unknown[]) => mocks.assertTenantNotLockedDown(...args),
}));
vi.mock('@/lib/server/request-context-cache', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getCachedAccountStatus: vi.fn(async () => 'active'),
  setCachedAccountStatus: vi.fn(),
}));
vi.mock('@/lib/free-chat-surface-policy', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/request-surface', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));
vi.mock('@/lib/server/native-session-token', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));
vi.mock('@/lib/server/session-sightings', () => ({ noteSessionSighting: vi.fn() }));
vi.mock('@/lib/server/account-security/gate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));
vi.mock('@/lib/clerk-authorized-parties', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));

import { createError } from '@/lib/errors';
import { assertAccountActive } from '@/lib/api-auth';

const request = { headers: new Headers() } as unknown as NextRequest;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolveActiveOrganizationId.mockResolvedValue('org-1');
  mocks.assertTenantNotLockedDown.mockResolvedValue(undefined);
});

describe('the workspace lockdown gate at the auth boundary', () => {
  it('checks the lockdown of the workspace the request resolves to', async () => {
    await expect(assertAccountActive('user-1', request)).resolves.toBeUndefined();

    expect(mocks.assertTenantNotLockedDown).toHaveBeenCalledExactlyOnceWith('org-1');
  });

  it('does not lock anyone out, and logs it, when the workspace lookup is down', async () => {
    mocks.resolveActiveOrganizationId.mockRejectedValue(new Error('workspace lookup is down'));

    await expect(assertAccountActive('user-1', request)).resolves.toBeUndefined();
    expect(mocks.assertTenantNotLockedDown).toHaveBeenCalledExactlyOnceWith(null);
    expect(loggerMock.warn).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
      expect.stringContaining('not locked'),
    );
  });

  it('does not lock anyone out, and logs it, when the workspace lookup outlives its deadline', async () => {
    vi.useFakeTimers();
    try {
      mocks.resolveActiveOrganizationId.mockReturnValue(new Promise(() => undefined));

      const admitted = expect(assertAccountActive('user-1', request)).resolves.toBeUndefined();
      await vi.advanceTimersByTimeAsync(2_001);
      await admitted;
      expect(mocks.assertTenantNotLockedDown).toHaveBeenCalledExactlyOnceWith(null);
      expect(loggerMock.warn).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-1' }),
        expect.stringContaining('exceeded'),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('treats a caller selector that names no workspace of theirs as nothing to check', async () => {
    mocks.resolveActiveOrganizationId.mockRejectedValue(
      createError.forbidden('You are not a member of that workspace'),
    );

    await expect(assertAccountActive('user-1', request)).resolves.toBeUndefined();
    expect(mocks.assertTenantNotLockedDown).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('refuses a workspace the lockdown check refuses', async () => {
    mocks.assertTenantNotLockedDown.mockRejectedValue(createError.forbidden('locked down'));

    await expect(assertAccountActive('user-1', request)).rejects.toMatchObject({
      statusCode: 403,
    });
  });
});
