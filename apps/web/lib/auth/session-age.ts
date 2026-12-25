import 'server-only';

import { resolveSessionTimeout } from '@agiworkforce/cloud-contracts/account-security';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { IdentityProvider } from '@agiworkforce/identity';
import type { KeyValueStore } from '@agiworkforce/key-value';

import { logger } from '@/lib/logger';
import { readInheritedSessionStart } from '@/lib/server/desktop-sign-in';
import {
  hasOutlivedAbsoluteLifetime,
  hasOutlivedPickedIdleLimit,
  isFiniteSessionTimestamp,
  sessionAbsoluteDeadline,
  sessionAbsoluteLifetimeMs,
} from './session-policy';

export type SessionAgeOperations = Pick<IdentityProvider, 'getSession' | 'revokeSession'>;

// A session's start never changes, so one lookup answers for every later request.
// Bounded: the oldest entry goes first and is simply looked up again.
const SESSION_START_CACHE_LIMIT = 5_000;

const sessionStarts = new Map<string, number>();
const effectiveStarts = new Map<string, number>();

let unreadableStarts = 0;

/** Sessions whose start could not be read, so their age was never measured. */
export function unreadableSessionStartCount(): number {
  return unreadableStarts;
}

export function resetSessionStartCache(): void {
  sessionStarts.clear();
  effectiveStarts.clear();
  unreadableStarts = 0;
  idleLimits.clear();
}

function remember(cache: Map<string, number>, key: string, startedAt: number): void {
  if (cache.size >= SESSION_START_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, startedAt);
}

function cacheKey(subject: string, sessionId: string): string {
  return JSON.stringify([subject, sessionId]);
}

// Null means the start is unknown, not young: the caller lets an unknown through rather than
// sign everybody out when the provider is having a bad minute. A failed lookup is never cached,
// so the next request measures the age again instead of inheriting the gap.
export async function sessionStartedAt(
  identity: SessionAgeOperations,
  sessionId: string,
  subject: string,
): Promise<number | null> {
  const key = cacheKey(subject, sessionId);
  const cached = sessionStarts.get(key);
  if (cached !== undefined) return cached;

  let startedAt: number | null = null;
  try {
    const session = await identity.getSession(sessionId);
    if (
      session?.id === sessionId &&
      session.userId === subject &&
      session.createdAt !== null &&
      Number.isFinite(session.createdAt)
    ) {
      startedAt = session.createdAt;
    }
  } catch (error) {
    logger.warn({ error }, '[session-age] session start unreadable; age not measured');
    unreadableStarts += 1;
    return null;
  }

  if (startedAt === null) {
    unreadableStarts += 1;
    return null;
  }
  remember(sessionStarts, key, startedAt);
  return startedAt;
}

export interface SessionStarts {
  /** When the provider created the session. */
  readonly startedAt: number;
  /** When its absolute lifetime began: earlier when it was handed on from another session. */
  readonly effectiveStartedAt: number;
}

type StartLookup =
  | { readonly kind: 'known'; readonly starts: SessionStarts }
  | { readonly kind: 'inheritance_unknown'; readonly startedAt: number }
  | { readonly kind: 'unknown' };

async function lookUpSessionStarts(
  identity: SessionAgeOperations,
  sessionId: string,
  subject: string,
): Promise<StartLookup> {
  const startedAt = await sessionStartedAt(identity, sessionId, subject);
  if (startedAt === null) return { kind: 'unknown' };

  const key = cacheKey(subject, sessionId);
  const cached = effectiveStarts.get(key);
  if (cached !== undefined)
    return { kind: 'known', starts: { startedAt, effectiveStartedAt: cached } };

  let inherited: number | null;
  try {
    inherited = await readInheritedSessionStart(subject, startedAt);
  } catch (error) {
    logger.warn({ error }, '[session-age] inherited session start unreadable; not cached');
    return { kind: 'inheritance_unknown', startedAt };
  }
  const effectiveStartedAt = inherited === null ? startedAt : Math.min(startedAt, inherited);
  remember(effectiveStarts, key, effectiveStartedAt);
  return { kind: 'known', starts: { startedAt, effectiveStartedAt } };
}

/**
 * Both starts of a session, or null when either could not be read. A caller
 * that must fail closed treats null as "cannot tell"; the lifetime check does
 * not, and uses `effectiveSessionStart`.
 */
export async function readSessionStarts(
  identity: SessionAgeOperations,
  sessionId: string,
  subject: string,
): Promise<SessionStarts | null> {
  const lookup = await lookUpSessionStarts(identity, sessionId, subject);
  return lookup.kind === 'known' ? lookup.starts : null;
}

/**
 * When the session's absolute lifetime began. A session minted from a desktop
 * sign-in grant carries the start of the session that made the grant, so the
 * exchange cannot restart the lifetime. When the grant record cannot be read
 * the provider start is used and the next request looks again.
 */
export async function effectiveSessionStart(
  identity: SessionAgeOperations,
  sessionId: string,
  subject: string,
): Promise<number | null> {
  const lookup = await lookUpSessionStarts(identity, sessionId, subject);
  if (lookup.kind === 'known') return lookup.starts.effectiveStartedAt;
  return lookup.kind === 'inheritance_unknown' ? lookup.startedAt : null;
}

export async function isSessionPastAbsoluteLifetime(
  identity: SessionAgeOperations,
  sessionId: string,
  subject: string,
  now: number,
): Promise<boolean> {
  return hasOutlivedAbsoluteLifetime(
    await effectiveSessionStart(identity, sessionId, subject),
    now,
  );
}

/**
 * When the absolute lifetime ends, if checking this session has already found its start. It looks
 * nothing up: an unknown end is null.
 */
export function knownSessionLifetimeEnd(sessionId: string, subject: string): number | null {
  return sessionAbsoluteDeadline(effectiveStarts.get(cacheKey(subject, sessionId)) ?? null);
}

async function endSessionAtProvider(
  identity: SessionAgeOperations,
  sessionId: string,
  userId: string,
  why: string,
): Promise<void> {
  try {
    await identity.revokeSession(sessionId);
  } catch (error) {
    logger.warn({ error, userId }, `[session-age] session ${why} could not be revoked`);
  }
}

// Ended at the provider so the next request is refused before it reaches here.
export async function endSessionPastAbsoluteLifetime(
  identity: SessionAgeOperations,
  sessionId: string,
  userId: string,
): Promise<void> {
  await endSessionAtProvider(identity, sessionId, userId, 'past its lifetime');
}

// The sign-out limit a person picked is enforced from what the server sees of the session, as a
// backstop for a tab that is gone: the browser timer alone ends nothing once the tab is closed or
// the cookie is copied.
//
// Only a session whose page reported itself is measured. The page sends a heartbeat on real input
// (`recordSessionHeartbeat`), which is what makes "no request for the limit" mean "nobody is there";
// without one, a request-only record would end a person who is reading or typing in a page, or
// using a native app that has no heartbeat. Ordinary requests renew a record that exists and never
// create one. The limit is read from the person's settings and held for a minute, so a change takes
// effect within a minute; the record is rewritten at most once a minute, so the check costs one read
// per request for sessions that report and nothing for everyone else.
const IDLE_LIMIT_CACHE_TTL_MS = 60_000;
const IDLE_LIMIT_CACHE_LIMIT = 5_000;
const LAST_ACTIVE_KEY_PREFIX = 'session-active';
const LAST_ACTIVE_WRITE_INTERVAL_MS = 60_000;

interface IdleLimit {
  minutes: number;
  // The last time the person saved settings, which a person does by acting in the page. A record
  // left from before the limit was switched on must not end the session the moment it is.
  settingsSavedAt: number | null;
  expiresAt: number;
}

const idleLimits = new Map<string, IdleLimit>();

export interface SessionIdleOperations {
  db: Pick<DatabaseAdapter, 'query'>;
  store: Pick<KeyValueStore, 'get' | 'set'> | null;
}

function lastActiveKey(sessionId: string): string {
  return `${LAST_ACTIVE_KEY_PREFIX}:${sessionId}`;
}

function lastActiveTtlSeconds(): number {
  return Math.ceil(sessionAbsoluteLifetimeMs() / 1000);
}

// Null means the limit is unknown, never "none": an unreadable setting lets the request through
// like an unreadable session start does, and is not held, so the next request reads it again.
async function pickedIdleLimit(
  db: SessionIdleOperations['db'],
  userId: string,
  now: number,
): Promise<IdleLimit | null> {
  const cached = idleLimits.get(userId);
  if (cached && cached.expiresAt > now) return cached;
  try {
    const [row] = await db.query<{ settings: unknown; saved_at_ms: unknown }>(
      `select settings, (extract(epoch from updated_at) * 1000)::float8 as saved_at_ms
         from public.user_settings where user_id = $1 limit 1`,
      [userId],
    );
    const settings = row?.settings;
    const minutes =
      settings !== null && typeof settings === 'object' && !Array.isArray(settings)
        ? resolveSessionTimeout(settings as Record<string, unknown>)
        : 0;
    const savedAt = Number(row?.saved_at_ms);
    const limit: IdleLimit = {
      minutes,
      settingsSavedAt: Number.isFinite(savedAt) ? savedAt : null,
      expiresAt: now + IDLE_LIMIT_CACHE_TTL_MS,
    };
    if (idleLimits.size >= IDLE_LIMIT_CACHE_LIMIT) {
      const oldest = idleLimits.keys().next().value;
      if (oldest !== undefined) idleLimits.delete(oldest);
    }
    idleLimits.set(userId, limit);
    return limit;
  } catch (error) {
    logger.warn({ error, userId }, '[session-age] idle limit unreadable; limit not enforced');
    return null;
  }
}

export async function isSessionPastPickedIdleLimit(
  operations: SessionIdleOperations,
  userId: string,
  sessionId: string,
  now: number,
): Promise<boolean> {
  const limit = await pickedIdleLimit(operations.db, userId, now);
  if (limit === null || limit.minutes <= 0 || !operations.store) return false;

  const key = lastActiveKey(sessionId);
  try {
    const lastActiveAt = await operations.store.get<number>(key);
    if (!isFiniteSessionTimestamp(lastActiveAt) || lastActiveAt > now) return false;

    const savedAt = limit.settingsSavedAt;
    const countedFrom =
      isFiniteSessionTimestamp(savedAt) && savedAt <= now
        ? Math.max(lastActiveAt, savedAt)
        : lastActiveAt;
    if (hasOutlivedPickedIdleLimit(countedFrom, limit.minutes, now)) return true;

    if (now - lastActiveAt >= LAST_ACTIVE_WRITE_INTERVAL_MS) {
      await operations.store.set(key, now, { ttlSeconds: lastActiveTtlSeconds() });
    }
  } catch (error) {
    logger.warn(
      { error, userId },
      '[session-age] last activity unreadable; idle limit not applied',
    );
  }
  return false;
}

/**
 * The page reports that its person used it. Called only after the request passed the idle check,
 * so a session already past its limit is refused before it can be renewed here.
 */
export async function recordSessionHeartbeat(
  store: Pick<KeyValueStore, 'set'> | null,
  userId: string,
  sessionId: string,
  now: number,
): Promise<boolean> {
  if (!store) return false;
  try {
    await store.set(lastActiveKey(sessionId), now, { ttlSeconds: lastActiveTtlSeconds() });
    return true;
  } catch (error) {
    logger.warn({ error, userId }, '[session-age] heartbeat could not be recorded');
    return false;
  }
}

export async function endSessionPastIdleLimit(
  identity: SessionAgeOperations,
  sessionId: string,
  userId: string,
): Promise<void> {
  await endSessionAtProvider(identity, sessionId, userId, 'past the idle limit the person picked');
}
