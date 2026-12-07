import 'server-only';

import type { IdentityProvider } from '@agiworkforce/identity';

import { logger } from '@/lib/logger';
import { readInheritedSessionStart } from '@/lib/server/desktop-sign-in';
import { hasOutlivedAbsoluteLifetime } from './session-policy';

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

// Ended at the provider so the next request is refused before it reaches here.
export async function endSessionPastAbsoluteLifetime(
  identity: SessionAgeOperations,
  sessionId: string,
  userId: string,
): Promise<void> {
  try {
    await identity.revokeSession(sessionId);
  } catch (error) {
    logger.warn({ error, userId }, '[session-age] session past its lifetime could not be revoked');
  }
}
