import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const db = vi.hoisted(() => ({ execute: vi.fn(), query: vi.fn() }));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityProvider: vi.fn(),
}));

import {
  DESKTOP_SIGN_IN_GRANT_TTL_SECONDS,
  createDesktopSignInGrant,
  readInheritedSessionStart,
} from '../desktop-sign-in';
type NeonDbModule = typeof import('@/lib/server/neon-db');
type IdentityModule = typeof import('@/lib/server/identity');

const CHALLENGE = 'A'.repeat(43);
const ORIGIN_START = 1_790_000_000_000;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('SESSION_ABSOLUTE_LIFETIME_HOURS', '720');
});

afterEach(() => vi.unstubAllEnvs());

describe('createDesktopSignInGrant', () => {
  it('keeps redeemed grants for the absolute session lifetime instead of clearing them', async () => {
    await createDesktopSignInGrant('account-1', CHALLENGE, ORIGIN_START);

    const [cleanupSql, cleanupParams] = db.execute.mock.calls[0] as [string, unknown[]];
    expect(cleanupSql).toMatch(/consumed_at is null and expires_at < now\(\)/u);
    expect(cleanupSql).toMatch(/consumed_at < now\(\) - make_interval\(secs => \$2\)/u);
    expect(cleanupSql).not.toMatch(/or consumed_at is not null/u);
    expect(cleanupParams).toEqual(['account-1', 720 * 3600]);
  });

  it('stores the origin session start with the grant', async () => {
    await createDesktopSignInGrant('account-1', CHALLENGE, ORIGIN_START);

    const [insertSql, insertParams] = db.execute.mock.calls[1] as [string, unknown[]];
    expect(insertSql).toMatch(/origin_session_started_at/u);
    expect(insertParams).toEqual([
      'account-1',
      expect.stringMatching(/^[0-9a-f]{64}$/u),
      CHALLENGE,
      DESKTOP_SIGN_IN_GRANT_TTL_SECONDS,
      ORIGIN_START,
    ]);
  });
});

describe('readInheritedSessionStart', () => {
  it('looks only at redeemed grants of that user around the session start', async () => {
    db.query.mockResolvedValue([{ origin_started_at: ORIGIN_START }]);

    await expect(readInheritedSessionStart('subject-1', ORIGIN_START + 5_000)).resolves.toBe(
      ORIGIN_START,
    );
    const [sql, params] = db.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/consumed_at is not null/u);
    expect(sql).toMatch(/coalesce\(origin_session_started_at, created_at\)/u);
    expect(params[0]).toBe('subject-1');
    expect(params[1]).toBe(ORIGIN_START + 5_000);
    expect(params[2]).toBeGreaterThanOrEqual(DESKTOP_SIGN_IN_GRANT_TTL_SECONDS);
  });

  it('reads a numeric string the driver returns and answers null when no grant matches', async () => {
    db.query.mockResolvedValueOnce([{ origin_started_at: String(ORIGIN_START) }]);
    await expect(readInheritedSessionStart('subject-1', ORIGIN_START)).resolves.toBe(ORIGIN_START);

    db.query.mockResolvedValueOnce([{ origin_started_at: null }]);
    await expect(readInheritedSessionStart('subject-1', ORIGIN_START)).resolves.toBeNull();
  });

  it('throws on a value that is not a time, so the caller does not cache it', async () => {
    db.query.mockResolvedValue([{ origin_started_at: 'not a time' }]);

    await expect(readInheritedSessionStart('subject-1', ORIGIN_START)).rejects.toThrow();
  });
});
