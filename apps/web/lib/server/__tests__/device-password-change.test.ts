import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as SecurityAuditModule from '@/lib/security-audit';
import type * as RefreshTokenFamilyModule from '@/lib/server/refresh-token-family';

const mocks = vi.hoisted(() => ({
  db: {},
  getIdentityUser: vi.fn(),
  revokeBefore: vi.fn(),
  recordAuditEvent: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => mocks.db,

  getStripeWebhookDb: vi.fn(),
}));
vi.mock('@/lib/server/identity', () => ({
  getIdentityUser: mocks.getIdentityUser,

  getIdentityAuthorizedParties: vi.fn(),
  getIdentityProvider: vi.fn(),
  getRequestIdentity: vi.fn(),
  verifyIdentitySessionToken: vi.fn(),
}));
vi.mock('@/lib/server/refresh-token-family', async (importOriginal) => ({
  ...(await importOriginal<typeof RefreshTokenFamilyModule>()),
  revokeDeviceCredentialsIssuedBefore: mocks.revokeBefore,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<typeof SecurityAuditModule>()),
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import {
  endDeviceSignInsOlderThanPassword,
  requireDeviceSignInsNewerThanPassword,
} from '../device-password-change';

const CHANGED_AT = Date.parse('2026-12-20T10:00:00.000Z');

beforeEach(() => {
  vi.resetAllMocks();
  mocks.revokeBefore.mockResolvedValue(0);
});

describe('device sign-ins and the last password change', () => {
  it('ends the ones from before it and records how many', async () => {
    mocks.revokeBefore.mockResolvedValue(2);

    await endDeviceSignInsOlderThanPassword('user-1', { passwordUpdatedAt: CHANGED_AT });

    expect(mocks.revokeBefore).toHaveBeenCalledExactlyOnceWith(
      mocks.db,
      'user-1',
      new Date(CHANGED_AT),
    );
    expect(mocks.recordAuditEvent).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        userId: 'user-1',
        eventType: 'session_revoked',
        detail: expect.objectContaining({ resourceType: 'device', count: 2 }),
      }),
    );
  });

  it('records nothing when none was older', async () => {
    await endDeviceSignInsOlderThanPassword('user-1', { passwordUpdatedAt: CHANGED_AT });

    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it.each([null, { passwordUpdatedAt: null }])(
    'ends nothing on an account with no known password change: %j',
    async (account) => {
      await endDeviceSignInsOlderThanPassword('user-1', account);

      expect(mocks.revokeBefore).not.toHaveBeenCalled();
    },
  );

  it('refuses a device while the provider cannot say when the password changed', async () => {
    mocks.getIdentityUser.mockRejectedValue(new Error('provider offline'));

    await expect(requireDeviceSignInsNewerThanPassword('user-1')).rejects.toMatchObject({
      statusCode: 503,
    });
    expect(mocks.revokeBefore).not.toHaveBeenCalled();
  });
});

type LoggerModule = typeof import('@/lib/logger');
