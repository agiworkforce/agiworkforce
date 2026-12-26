import {
  SESSION_HEARTBEAT_INTERVAL_MS,
  SESSION_HEARTBEAT_PATH,
  SESSION_TIMEOUT_OFF,
} from '@agiworkforce/cloud-contracts/account-security';
import { storage } from '@/lib/mmkv';
import { api } from '@/services/api';
import type { CloudAccountEpoch } from './cloudAccountSession';

const MINUTE_MS = 60_000;
const LAST_ACTIVE_KEY_PREFIX = 'session.last-active:';
const LIMIT_KEY_PREFIX = 'session.idle-limit:';
/** How often a touch is written to storage; a closed app is measured from the last write. */
export const ACTIVITY_WRITE_INTERVAL_MS = 5_000;

function lastActiveKey(ownerId: string): string {
  return `${LAST_ACTIVE_KEY_PREFIX}${encodeURIComponent(ownerId)}`;
}

export function isPastIdleLimit(
  lastActiveAt: number | null,
  limitMinutes: number,
  now: number,
): boolean {
  if (limitMinutes <= SESSION_TIMEOUT_OFF || lastActiveAt === null || lastActiveAt > now) {
    return false;
  }
  return now - lastActiveAt >= limitMinutes * MINUTE_MS;
}

export function readLastActive(ownerId: string): number | null {
  try {
    const raw = storage.getString(lastActiveKey(ownerId));
    const value = raw === undefined ? NaN : Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeLastActive(ownerId: string, at: number): void {
  try {
    storage.set(lastActiveKey(ownerId), String(at));
  } catch (error) {
    console.warn('[session] could not record activity:', error);
  }
}

function limitKey(ownerId: string): string {
  return `${LIMIT_KEY_PREFIX}${encodeURIComponent(ownerId)}`;
}

/** What this phone knows of the limit without asking our server, for a start with no connection. */
interface StoredLimit {
  sessionId: string | null;
  minutes: number;
  /** The limit was up. It stays up for this session, whatever the clock or the setting says later. */
  passed: boolean;
}

function readStoredLimit(ownerId: string): StoredLimit | null {
  try {
    const raw = storage.getString(limitKey(ownerId));
    const record = (raw ? JSON.parse(raw) : null) as Partial<StoredLimit> | null;
    if (!record) return null;
    return {
      sessionId: typeof record.sessionId === 'string' ? record.sessionId : null,
      minutes: typeof record.minutes === 'number' ? record.minutes : SESSION_TIMEOUT_OFF,
      passed: record.passed === true,
    };
  } catch {
    return null;
  }
}

function writeStoredLimit(ownerId: string, limit: StoredLimit): void {
  try {
    storage.set(limitKey(ownerId), JSON.stringify(limit));
  } catch (error) {
    console.warn('[session] could not record the inactivity limit:', error);
  }
}

export function readIdleLimit(ownerId: string): number {
  return readStoredLimit(ownerId)?.minutes ?? SESSION_TIMEOUT_OFF;
}

export function noteIdleLimit(ownerId: string, sessionId: string | null, minutes: number): void {
  const stored = readStoredLimit(ownerId);
  writeStoredLimit(ownerId, { sessionId, minutes, passed: stored?.passed === true });
}

export function noteIdleLimitPassed(ownerId: string, sessionId: string | null): void {
  const stored = readStoredLimit(ownerId);
  writeStoredLimit(ownerId, {
    // Before the identity SDK has loaded, nobody can name the session.
    sessionId: sessionId ?? stored?.sessionId ?? null,
    minutes: stored?.minutes ?? SESSION_TIMEOUT_OFF,
    passed: true,
  });
}

/** The session that what is kept for this account belongs to, if anything is kept. */
export function idleRecordSessionId(ownerId: string): string | null {
  return readStoredLimit(ownerId)?.sessionId ?? null;
}

/** Whether nobody has used this account for its limit, from what is on this phone alone. */
export function idleLimitHasPassed(
  ownerId: string,
  sessionId: string | null,
  now: number,
): boolean {
  const stored = readStoredLimit(ownerId);
  if (!stored || isOfEarlierSession(stored, sessionId)) return false;
  return stored.passed || isPastIdleLimit(readLastActive(ownerId), stored.minutes, now);
}

function isOfEarlierSession(stored: StoredLimit, sessionId: string | null): boolean {
  return sessionId !== null && stored.sessionId !== null && stored.sessionId !== sessionId;
}

/** A new sign-in of the same account starts afresh: what an earlier session left does not count. */
export function dropIdleRecordOfEarlierSession(ownerId: string, sessionId: string | null): void {
  const stored = readStoredLimit(ownerId);
  if (stored && isOfEarlierSession(stored, sessionId)) forgetIdleRecord(ownerId);
}

/** These sessions are over, so nothing is left to hide or to measure for them. */
export function forgetIdleRecordOfSessions(ownerId: string, sessionIds: readonly string[]): void {
  const sessionId = idleRecordSessionId(ownerId);
  if (sessionId === null || sessionIds.includes(sessionId)) forgetIdleRecord(ownerId);
}

export function forgetIdleRecord(ownerId: string): void {
  try {
    storage.delete(lastActiveKey(ownerId));
    storage.delete(limitKey(ownerId));
  } catch {
    // Nothing to measure once the account has left.
  }
}

/**
 * Tells the server this phone's session is in use, as the web page does, so
 * the server's own idle check, which ends sessions whose app is gone, never
 * ends one that someone is using.
 */
export async function postSessionHeartbeat(account: CloudAccountEpoch): Promise<void> {
  await api.post<unknown>(SESSION_HEARTBEAT_PATH, undefined, { accountEpoch: account });
}

export { SESSION_HEARTBEAT_INTERVAL_MS };
