import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IdentitySession } from '@agiworkforce/identity';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const grants = vi.hoisted(() => ({ readInheritedSessionStart: vi.fn() }));
vi.mock('@/lib/server/desktop-sign-in', () => grants);

import { SESSION_HEARTBEAT_INTERVAL_MS } from '@agiworkforce/cloud-contracts/account-security';
import { IDLE_ENFORCEMENT_GRACE_MS, sessionAbsoluteLifetimeMs } from '../session-policy';
import {
  effectiveSessionStart,
  endSessionPastIdleLimit,
  isSessionPastAbsoluteLifetime,
  isSessionPastPickedIdleLimit,
  knownSessionLifetimeEnd,
  readSessionStarts,
  recordSessionHeartbeat,
  resetSessionStartCache,
  sessionStartedAt,
  unreadableSessionStartCount,
  type SessionAgeOperations,
  type SessionIdleOperations,
} from '../session-age';

const NOW = 1_800_000_000_000;
const HOUR_MS = 3_600_000;
const SUBJECT = 'native-subject';
const SESSION = 'sess-native';

function session(overrides: Partial<IdentitySession> = {}): IdentitySession {
  return {
    id: SESSION,
    userId: SUBJECT,
    status: 'active',
    createdAt: NOW - 60_000,
    lastActiveAt: NOW,
    expireAt: null,
    latestActivity: null,
    ...overrides,
  };
}

function createIdentity() {
  return {
    getSession: vi.fn<SessionAgeOperations['getSession']>(),
    revokeSession: vi.fn<SessionAgeOperations['revokeSession']>(),
  } satisfies SessionAgeOperations;
}

describe('session start lookup', () => {
  beforeEach(() => {
    resetSessionStartCache();
    grants.readInheritedSessionStart.mockReset();
    grants.readInheritedSessionStart.mockResolvedValue(null);
    vi.stubEnv('SESSION_ABSOLUTE_LIFETIME_HOURS', '1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('names the end of the lifetime from the check alone, earlier for a session handed on', async () => {
    const identity = createIdentity();
    identity.getSession.mockResolvedValue(session());
    grants.readInheritedSessionStart.mockResolvedValue(NOW - HOUR_MS / 2);
    expect(knownSessionLifetimeEnd(SESSION, SUBJECT)).toBeNull();
    await isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW);
    expect(knownSessionLifetimeEnd(SESSION, SUBJECT)).toBe(NOW + HOUR_MS / 2);
    expect(identity.getSession).toHaveBeenCalledTimes(1);
  });

  it('measures the age on the next request after a failed lookup', async () => {
    const identity = createIdentity();
    identity.getSession
      .mockRejectedValueOnce(new Error('provider unavailable'))
      .mockResolvedValue(session({ createdAt: NOW - HOUR_MS }));

    await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
      false,
    );
    await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
      true,
    );
    expect(identity.getSession).toHaveBeenCalledTimes(2);
    expect(unreadableSessionStartCount()).toBe(1);
  });

  it.each([
    ['missing session', null],
    ['different session', session({ id: 'sess-foreign' })],
    ['different subject', session({ userId: 'foreign-subject' })],
    ['unknown start', session({ createdAt: null })],
    ['NaN start', session({ createdAt: Number.NaN })],
    ['infinite start', session({ createdAt: Number.POSITIVE_INFINITY })],
    ['negative infinite start', session({ createdAt: Number.NEGATIVE_INFINITY })],
  ] as const)(
    'does not cache a %s or let it hide a later known over-age session',
    async (_label, first) => {
      const identity = createIdentity();
      identity.getSession
        .mockResolvedValueOnce(first)
        .mockResolvedValue(session({ createdAt: NOW - HOUR_MS }));

      await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
        false,
      );
      await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
        true,
      );
      await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
        true,
      );
      expect(identity.getSession).toHaveBeenCalledTimes(2);
      expect(unreadableSessionStartCount()).toBe(1);
    },
  );

  it('caches a verified start while measuring age again on every request', async () => {
    const identity = createIdentity();
    identity.getSession.mockResolvedValue(session({ createdAt: NOW }));

    await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
      false,
    );
    await expect(
      isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW + HOUR_MS),
    ).resolves.toBe(true);
    expect(identity.getSession).toHaveBeenCalledExactlyOnceWith(SESSION);
    expect(unreadableSessionStartCount()).toBe(0);
  });

  it('keeps the same session id separate for different native subjects', async () => {
    const identity = createIdentity();
    identity.getSession
      .mockResolvedValueOnce(session())
      .mockResolvedValue(session({ userId: 'other-native', createdAt: NOW - HOUR_MS }));

    await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
      false,
    );
    await expect(
      isSessionPastAbsoluteLifetime(identity, SESSION, 'other-native', NOW),
    ).resolves.toBe(true);
    await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
      false,
    );
    expect(identity.getSession).toHaveBeenCalledTimes(2);
  });

  it('keeps different sessions separate for the same native subject', async () => {
    const identity = createIdentity();
    identity.getSession
      .mockResolvedValueOnce(session())
      .mockResolvedValue(session({ id: 'sess-other', createdAt: NOW - HOUR_MS }));

    await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
      false,
    );
    await expect(isSessionPastAbsoluteLifetime(identity, 'sess-other', SUBJECT, NOW)).resolves.toBe(
      true,
    );
    expect(identity.getSession.mock.calls).toEqual([[SESSION], ['sess-other']]);
  });

  it('does not reuse a cached age for an unexpected subject or contaminate its owner', async () => {
    const identity = createIdentity();
    identity.getSession.mockResolvedValue(session({ createdAt: NOW - HOUR_MS }));

    await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
      true,
    );
    await expect(
      isSessionPastAbsoluteLifetime(identity, SESSION, 'foreign-subject', NOW),
    ).resolves.toBe(false);
    await expect(
      isSessionPastAbsoluteLifetime(identity, SESSION, 'foreign-subject', NOW),
    ).resolves.toBe(false);
    await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
      true,
    );
    expect(identity.getSession).toHaveBeenCalledTimes(3);
    expect(unreadableSessionStartCount()).toBe(2);
  });

  it('keeps tuple keys distinct when identifiers contain separators', async () => {
    const identity = createIdentity();
    identity.getSession
      .mockResolvedValueOnce(session({ id: 'c', userId: 'a:b', createdAt: 0 }))
      .mockResolvedValueOnce(session({ id: 'b:c', userId: 'a', createdAt: NOW }));

    await expect(sessionStartedAt(identity, 'c', 'a:b')).resolves.toBe(0);
    await expect(sessionStartedAt(identity, 'b:c', 'a')).resolves.toBe(NOW);
    await expect(sessionStartedAt(identity, 'c', 'a:b')).resolves.toBe(0);
    expect(identity.getSession).toHaveBeenCalledTimes(2);
  });

  it('ends a session minted from a desktop grant when the session that made the grant reaches its lifetime', async () => {
    const identity = createIdentity();
    const mintedAt = NOW - 60_000;
    identity.getSession.mockResolvedValue(session({ createdAt: mintedAt }));
    grants.readInheritedSessionStart.mockResolvedValue(NOW - HOUR_MS);

    await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
      true,
    );
    expect(grants.readInheritedSessionStart).toHaveBeenCalledExactlyOnceWith(SUBJECT, mintedAt);
    await expect(sessionStartedAt(identity, SESSION, SUBJECT)).resolves.toBe(mintedAt);
    await expect(readSessionStarts(identity, SESSION, SUBJECT)).resolves.toEqual({
      startedAt: mintedAt,
      effectiveStartedAt: NOW - HOUR_MS,
    });
  });

  it('keeps the first origin through a chain of desktop grants', async () => {
    const identity = createIdentity();
    const firstOrigin = NOW - 50 * 60_000;
    identity.getSession
      .mockResolvedValueOnce(session({ id: 'sess-a', createdAt: NOW - 40 * 60_000 }))
      .mockResolvedValueOnce(session({ id: 'sess-b', createdAt: NOW - 60_000 }));
    grants.readInheritedSessionStart.mockResolvedValueOnce(firstOrigin);

    const carried = await effectiveSessionStart(identity, 'sess-a', SUBJECT);
    expect(carried).toBe(firstOrigin);

    grants.readInheritedSessionStart.mockResolvedValueOnce(carried);
    await expect(effectiveSessionStart(identity, 'sess-b', SUBJECT)).resolves.toBe(firstOrigin);
    await expect(
      isSessionPastAbsoluteLifetime(identity, 'sess-b', SUBJECT, firstOrigin + HOUR_MS),
    ).resolves.toBe(true);
  });

  it('never lets an inherited start make a session younger than its provider start', async () => {
    const identity = createIdentity();
    identity.getSession.mockResolvedValue(session({ createdAt: NOW - HOUR_MS }));
    grants.readInheritedSessionStart.mockResolvedValue(NOW);

    await expect(effectiveSessionStart(identity, SESSION, SUBJECT)).resolves.toBe(NOW - HOUR_MS);
  });

  it('measures from the provider start and looks again when the grant record is unreadable', async () => {
    const identity = createIdentity();
    identity.getSession.mockResolvedValue(session({ createdAt: NOW - 60_000 }));
    grants.readInheritedSessionStart
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockResolvedValue(NOW - HOUR_MS);

    await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
      false,
    );
    await expect(readSessionStarts(identity, SESSION, SUBJECT)).resolves.toEqual({
      startedAt: NOW - 60_000,
      effectiveStartedAt: NOW - HOUR_MS,
    });
    await expect(isSessionPastAbsoluteLifetime(identity, SESSION, SUBJECT, NOW)).resolves.toBe(
      true,
    );
    expect(grants.readInheritedSessionStart).toHaveBeenCalledTimes(2);
    expect(identity.getSession).toHaveBeenCalledTimes(1);
  });

  it('reports no starts to a fail-closed caller while the grant record is unreadable', async () => {
    const identity = createIdentity();
    identity.getSession.mockResolvedValue(session());
    grants.readInheritedSessionStart.mockRejectedValue(new Error('database unavailable'));

    await expect(readSessionStarts(identity, SESSION, SUBJECT)).resolves.toBeNull();
  });
});

describe('the sign-out limit a person picked', () => {
  const MINUTE_MS = 60_000;
  const USER = 'account-1';
  const GRACE_MS = IDLE_ENFORCEMENT_GRACE_MS;

  function operations(
    settings: unknown,
    initial: Record<string, unknown> = {},
    savedAt: number | null = null,
  ) {
    const values = new Map<string, unknown>(Object.entries(initial));
    const query = vi.fn(async () =>
      settings === undefined ? [] : [{ settings, saved_at_ms: savedAt }],
    );
    const get = vi.fn(async (key: string) => values.get(key) ?? null);
    const set = vi.fn(async (key: string, value: unknown) => {
      values.set(key, value);
      return true;
    });
    return {
      values,
      query,
      get,
      set,
      ops: {
        db: { query } as unknown as SessionIdleOperations['db'],
        store: { get, set } as unknown as SessionIdleOperations['store'],
      } satisfies SessionIdleOperations,
    };
  }

  const key = `session-active:${SESSION}`;

  beforeEach(() => {
    resetSessionStartCache();
  });

  it('ends a session whose page last reported longer ago than the limit and the grace, without renewing it', async () => {
    const { ops, set } = operations(
      { session_timeout: 15 },
      { [key]: NOW - 15 * MINUTE_MS - GRACE_MS - 1 },
    );

    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW)).resolves.toBe(true);
    expect(set).not.toHaveBeenCalled();
  });

  it('keeps a session whose record trails the person by a heartbeat interval, so the last-second warning can still be answered', async () => {
    const { ops } = operations(
      { session_timeout: 15 },
      { [key]: NOW - 15 * MINUTE_MS - SESSION_HEARTBEAT_INTERVAL_MS },
    );

    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW)).resolves.toBe(false);
  });

  it('admits a session inside the limit and renews its record at most once a minute', async () => {
    const { ops, set, values } = operations(
      { session_timeout: 15 },
      { [key]: NOW - 5 * MINUTE_MS },
    );

    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW)).resolves.toBe(false);
    expect(values.get(key)).toBe(NOW);
    expect(set).toHaveBeenCalledTimes(1);

    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW + 10_000)).resolves.toBe(
      false,
    );
    expect(set).toHaveBeenCalledTimes(1);
  });

  it('never measures a session whose page has not reported, and never starts a record from an ordinary request', async () => {
    const { ops, get, set } = operations({ session_timeout: 15 });

    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW)).resolves.toBe(false);
    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW + 3 * HOUR_MS)).resolves.toBe(
      false,
    );

    expect(get).toHaveBeenCalledWith(key);
    expect(set).not.toHaveBeenCalled();
  });

  it.each([
    ['no setting row', undefined],
    ['the limit set to Never', { session_timeout_off: true, session_timeout: 15 }],
    ['an unset limit', {}],
    ['a limit the product does not offer', { session_timeout: 7 }],
    ['a settings value that is not an object', 'not-json'],
  ])('never ends a session for %s and records nothing', async (_label, settings) => {
    const { ops, get, set } = operations(settings, { [key]: NOW - 10 * 24 * 60 * MINUTE_MS });

    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW)).resolves.toBe(false);
    expect(get).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it.each([
    ['a non-numeric last report', 'yesterday'],
    ['a last report in the future', NOW + HOUR_MS],
  ])('treats %s as unknown and does not end the session', async (_label, stored) => {
    const { ops, set } = operations({ session_timeout: 15 }, { [key]: stored });

    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW)).resolves.toBe(false);
    expect(set).not.toHaveBeenCalled();
  });

  it('counts saving settings as activity, so switching the limit on does not end the session the moment it is on', async () => {
    const stale = { [key]: NOW - 3 * HOUR_MS };

    const savedJustNow = operations({ session_timeout: 15 }, stale, NOW - 2 * MINUTE_MS);
    await expect(isSessionPastPickedIdleLimit(savedJustNow.ops, USER, SESSION, NOW)).resolves.toBe(
      false,
    );

    resetSessionStartCache();
    const savedLongAgo = operations({ session_timeout: 15 }, stale, NOW - 2 * HOUR_MS);
    await expect(isSessionPastPickedIdleLimit(savedLongAgo.ops, USER, SESSION, NOW)).resolves.toBe(
      true,
    );
  });

  it('lets the request through, unmeasured, when the setting cannot be read, and reads it again next time', async () => {
    const { ops, query } = operations({ session_timeout: 15 }, { [key]: NOW - HOUR_MS });
    query.mockRejectedValueOnce(new Error('settings unavailable'));

    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW)).resolves.toBe(false);
    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW)).resolves.toBe(true);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('lets the request through when the shared store cannot be read or is absent', async () => {
    const { ops, get } = operations({ session_timeout: 15 }, { [key]: NOW - HOUR_MS });
    get.mockRejectedValueOnce(new Error('store unavailable'));

    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW)).resolves.toBe(false);
    await expect(
      isSessionPastPickedIdleLimit({ ...ops, store: null }, USER, SESSION, NOW),
    ).resolves.toBe(false);
  });

  it('reads the setting once a minute, so a changed limit applies within a minute', async () => {
    const { ops, query } = operations({ session_timeout: 15 }, { [key]: NOW - 5 * MINUTE_MS });

    await isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW);
    await isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW + 30_000);
    expect(query).toHaveBeenCalledTimes(1);

    await isSessionPastPickedIdleLimit(ops, USER, SESSION, NOW + 61_000);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('revokes the session at the provider and tolerates a provider that refuses', async () => {
    const identity = createIdentity();
    identity.revokeSession.mockResolvedValueOnce(undefined);

    await endSessionPastIdleLimit(identity, SESSION, USER);
    expect(identity.revokeSession).toHaveBeenCalledExactlyOnceWith(SESSION);

    identity.revokeSession.mockRejectedValueOnce(new Error('provider unavailable'));
    await expect(endSessionPastIdleLimit(identity, SESSION, USER)).resolves.toBeUndefined();
  });
});

describe('the heartbeat that starts measuring a session', () => {
  const USER = 'account-1';
  const key = `session-active:${SESSION}`;

  beforeEach(() => {
    resetSessionStartCache();
  });

  it('records the time under the session, for as long as a session can live', async () => {
    const set = vi.fn(async () => true);

    await expect(recordSessionHeartbeat({ set }, USER, SESSION, NOW)).resolves.toBe(true);
    expect(set).toHaveBeenCalledExactlyOnceWith(key, NOW, {
      ttlSeconds: Math.ceil(sessionAbsoluteLifetimeMs() / 1000),
    });
  });

  it('is what makes a quiet session measurable: a page that reported and went silent is ended', async () => {
    const values = new Map<string, unknown>();
    const store = {
      get: vi.fn(async (k: string) => values.get(k) ?? null),
      set: vi.fn(async (k: string, v: unknown) => {
        values.set(k, v);
        return true;
      }),
    };
    const db = {
      query: vi.fn(async () => [{ settings: { session_timeout: 15 }, saved_at_ms: null }]),
    } as unknown as SessionIdleOperations['db'];
    const ops = { db, store } as unknown as SessionIdleOperations;

    const later = NOW + 15 * 60_000 + IDLE_ENFORCEMENT_GRACE_MS + 1;
    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, later)).resolves.toBe(false);

    await recordSessionHeartbeat(store, USER, SESSION, NOW);
    await expect(isSessionPastPickedIdleLimit(ops, USER, SESSION, later)).resolves.toBe(true);
  });

  it.each([
    ['no shared store', null, false],
    [
      'a store that refuses the write',
      {
        set: vi.fn(async () => {
          throw new Error('store unavailable');
        }),
      },
      false,
    ],
  ])('reports that nothing was recorded for %s', async (_label, store, expected) => {
    await expect(
      recordSessionHeartbeat(
        store as Parameters<typeof recordSessionHeartbeat>[0],
        USER,
        SESSION,
        NOW,
      ),
    ).resolves.toBe(expected);
  });
});
