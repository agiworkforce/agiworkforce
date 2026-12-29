import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  db: {},
  identity: {},
  handle: vi.fn(),
  latestOpened: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => mocks.db }));
vi.mock('@/lib/server/identity', () => ({ getIdentityProvider: () => mocks.identity }));
vi.mock('@/lib/services/identity-events', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  handleIdentitySecurityEvent: mocks.handle,
  readLatestCompromiseOpenedAt: mocks.latestOpened,
}));

import { announceTwoFactorChange, emailChangeHeldUntil } from '../two-factor-security-events';

beforeEach(() => {
  mocks.handle.mockReset().mockResolvedValue({ assessment: { level: 'none' }, response: null });
});

describe('two-factor security event identity scope', () => {
  it('passes an explicitly owned native subject separately from the product account', async () => {
    await announceTwoFactorChange({
      userId: 'product-account',
      identitySubject: 'native-subject',
      event: 'email_changed',
      noticeRef: 'address-id',
    });

    expect(mocks.handle).toHaveBeenCalledExactlyOnceWith(mocks.db, mocks.identity, {
      userId: 'product-account',
      identitySubject: 'native-subject',
      event: 'email_changed',
      noticeRef: 'address-id',
      organizationId: null,
    });
  });

  it('does not invent a native subject for product-only consumers', async () => {
    await announceTwoFactorChange({ userId: 'product-account', event: 'password_changed' });

    expect(mocks.handle).toHaveBeenCalledExactlyOnceWith(mocks.db, mocks.identity, {
      userId: 'product-account',
      event: 'password_changed',
      organizationId: null,
    });
  });
});

describe('how long an email change waits after a possible takeover', () => {
  const HOUR_MS = 60 * 60 * 1000;
  const openedHoursAgo = (hours: number) => {
    const openedAt = new Date(Date.now() - hours * HOUR_MS);
    mocks.latestOpened.mockResolvedValue(openedAt);
    return openedAt;
  };

  it('holds it for a day from when the sessions were signed out', async () => {
    const openedAt = openedHoursAgo(23);

    await expect(emailChangeHeldUntil('user-1')).resolves.toEqual(
      new Date(openedAt.getTime() + 24 * HOUR_MS),
    );
    expect(mocks.latestOpened).toHaveBeenCalledWith(mocks.db, 'user-1');
  });

  it('does not hold it after that day, or on an account that never had one', async () => {
    openedHoursAgo(25);
    await expect(emailChangeHeldUntil('user-1')).resolves.toBeNull();

    mocks.latestOpened.mockResolvedValue(null);
    await expect(emailChangeHeldUntil('user-1')).resolves.toBeNull();
  });
});
