import { UNSENT_WORK_KEPT_DAYS } from '@agiworkforce/cloud-contracts/account-security';
import {
  ARTIFACT_RECORD_KEY,
  ARTIFACT_RECORD_KEY_BESIDE_NEWER,
  unsentPartOfArtifactRecord,
} from '@/features/chat/lib/unsent-artifact-record';
import { clerkSessionEnded } from '@/lib/clerk-session';
import { logger } from '@shared/lib/logger';
import {
  hasSessionNote,
  isOnlyAccountSince,
  noteSessionEndExplained,
  noteSignedInAccount,
  sessionReachedItsEnd,
} from './session-note';
import { noteLoggedOut } from './session-over';

/**
 * Work an account had not sent when its session came to its own end. It waits in this one entry,
 * which nothing on the page reads, until the same account signs in, another one does, or the time
 * is up. `agi.` matches APP_STORAGE_KEY_PATTERNS, so every other cleanup removes it.
 */
export const KEPT_UNSENT_WORK_KEY = 'agi.unsent-work-kept:v1';
/** Set while a person logs out on purpose, so another tab does not take that for a session that ended. */
export const LOGGING_OUT_KEY = 'agi.logging-out';
const LOGGING_OUT_LASTS_MS = 60_000;
const KEPT_MS = UNSENT_WORK_KEPT_DAYS * 24 * 60 * 60 * 1000;
/** How often the latest time seen is written down; finer than this buys a clock set back nothing. */
const SEEN_STEP_MS = 60_000;

const ARTIFACT_KEYS: readonly string[] = [ARTIFACT_RECORD_KEY, ARTIFACT_RECORD_KEY_BESIDE_NEWER];
const ARTIFACT_DRAFT_PREFIX = 'agi.artifact-draft:';
/** UNSENT_REPORT_PREFIX of lib/feedback/unsent-reports.ts, which reads this module. */
const FEEDBACK_REPORT_PREFIX = 'agi.feedback-report:';
const COMPOSER_DRAFT_KEY = /^agi-composer-draft:v\d+:/;

type Entries = Record<string, string>;

interface KeptUnsentWork {
  ownerId: string;
  endedAt: number;
  /** The latest time this browser has shown since, so a clock set back does not start the wait anew. */
  seenAt: number;
  entries: Entries;
}

function accountNamedIn(value: string): string | null {
  try {
    const accountId = (JSON.parse(value) as { accountId?: unknown } | null)?.accountId;
    return typeof accountId === 'string' ? accountId : null;
  } catch {
    return null;
  }
}

/**
 * What may wait, key by key, and only when the record itself says it is this account's: a tab can
 * be behind, and another account may have written since. Anything else goes with the session.
 */
function unsentPart(key: string, value: string, accountId: string): string | null {
  if (ARTIFACT_KEYS.includes(key)) return unsentPartOfArtifactRecord(value, accountId);
  if (
    key.startsWith(ARTIFACT_DRAFT_PREFIX) ||
    key.startsWith(FEEDBACK_REPORT_PREFIX) ||
    COMPOSER_DRAFT_KEY.test(key)
  ) {
    return accountNamedIn(value) === accountId ? value : null;
  }
  return null;
}

/** The account a stored entry says it is of, whichever tab wrote it; null when it does not say. */
export function accountOfEntry(key: string, value: string): string | null {
  if (key === CACHE_SCOPE_STORAGE_KEY) return recordedAccountId();
  if (!ARTIFACT_KEYS.includes(key)) return accountNamedIn(value);
  try {
    const ownerId = (JSON.parse(value) as { state?: { ownerId?: unknown } } | null)?.state?.ownerId;
    return typeof ownerId === 'string' ? ownerId : null;
  } catch {
    return null;
  }
}

const storedKey = (entryKey: string): string => entryKey.split('#')[0] as string;

function readKept(): KeptUnsentWork | null {
  const raw = window.localStorage.getItem(KEPT_UNSENT_WORK_KEY);
  if (raw === null) return null;
  let note: Partial<KeptUnsentWork> | null = null;
  try {
    note = JSON.parse(raw) as Partial<KeptUnsentWork> | null;
  } catch {
    note = null;
  }
  const time = (value: unknown): number => (typeof value === 'number' ? value : Number.NaN);
  const entries = note?.entries && typeof note.entries === 'object' ? note.entries : {};
  return {
    ownerId: typeof note?.ownerId === 'string' ? note.ownerId : '',
    endedAt: time(note?.endedAt),
    seenAt: time(note?.seenAt),
    entries: Object.fromEntries(
      Object.entries(entries).filter(([, value]) => typeof value === 'string'),
    ),
  };
}

// A start in the future means the clock was set back before anything was seen of the time.
function isExpired(kept: KeptUnsentWork, now: number): boolean {
  const age = Math.max(now, kept.seenAt) - kept.endedAt;
  return kept.ownerId === '' || !(now >= kept.endedAt && age >= 0 && age < KEPT_MS);
}

function writeKept(kept: KeptUnsentWork): boolean {
  const raw = JSON.stringify(kept);
  try {
    window.localStorage.setItem(KEPT_UNSENT_WORK_KEY, raw);
    if (window.localStorage.getItem(KEPT_UNSENT_WORK_KEY) === raw) return true;
  } catch (error) {
    logger.warn('Unsent work could not be kept after the session ended:', error);
  }
  forgetKeptUnsentWork();
  return false;
}

/** The entry when its time is not up. Reading it notes the time, and removes it when it is up. */
function currentKept(now: number): KeptUnsentWork | null {
  const kept = readKept();
  if (kept === null) return null;
  if (isExpired(kept, now)) {
    forgetKeptUnsentWork();
    return null;
  }
  if (now - kept.seenAt < SEEN_STEP_MS) return kept;
  const seen = { ...kept, seenAt: now };
  return writeKept(seen) ? seen : null;
}

/** The account the cache scope in this browser is recorded for: `<account>/<workspace>`. */
export const CACHE_SCOPE_STORAGE_KEY = 'agi.cache-scope';
export const ANONYMOUS_ACCOUNT_SEGMENT = 'anonymous';

export function recordedAccountId(): string | null {
  try {
    const account = window.localStorage.getItem(CACHE_SCOPE_STORAGE_KEY)?.split('/')[0];
    return account && account !== ANONYMOUS_ACCOUNT_SEGMENT ? account : null;
  } catch {
    return null;
  }
}

export function forgetKeptUnsentWork(): void {
  try {
    window.localStorage.removeItem(KEPT_UNSENT_WORK_KEY);
  } catch {
    logger.debug('Could not remove the kept unsent work');
  }
}

/** An unanswered question kept earlier is worth more than an unchanged copy, so neither is dropped. */
function withEarlier(earlier: Entries, latest: Entries): Entries {
  const joined = { ...earlier, ...latest };
  for (const key of ARTIFACT_KEYS) {
    const before = earlier[key];
    if (before !== undefined && latest[key] !== undefined && before !== latest[key]) {
      joined[`${key}#${Object.keys(joined).length}`] = before;
    }
  }
  return joined;
}

export function isBeingLoggedOut(accountId: string, now: number = Date.now()): boolean {
  try {
    const note = JSON.parse(window.localStorage.getItem(LOGGING_OUT_KEY) ?? 'null') as {
      accountId?: unknown;
      at?: unknown;
    } | null;
    const age = typeof note?.at === 'number' ? now - note.at : Number.NaN;
    return note?.accountId === accountId && age >= 0 && age < LOGGING_OUT_LASTS_MS;
  } catch {
    return false;
  }
}

/**
 * Moves an account's unsent work out of everybody's sight and starts its time. Only for a session
 * that came to its own end: the person's inactivity limit, or the end the sign-in service had set.
 * One that is gone earlier was ended by somebody, here or on another device, and leaves nothing.
 * Returns whether anything is kept: when that cannot be written down nothing is, because nothing
 * would remove it.
 */
export function keepUnsentWork(
  accountId: string,
  reason: 'inactivity' | 'gone',
  now: number = Date.now(),
): boolean {
  try {
    const storage = window.localStorage;
    // Asked here, in one breath with the move: another tab may have signed in as somebody else.
    if (recordedAccountId() !== accountId) return false;
    // This end was settled a moment ago, by a page that is still on its way out: that stands.
    if (!hasSessionNote()) return currentKept(now)?.ownerId === accountId;
    if (!isOnlyAccountSince(accountId)) return false;
    if (isBeingLoggedOut(accountId, now)) return false;
    if (reason === 'gone' && !sessionReachedItsEnd(accountId, now)) return false;
    const found: Entries = {};
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      const value = key === null ? null : storage.getItem(key);
      const part = key === null || value === null ? null : unsentPart(key, value, accountId);
      if (key !== null && part !== null) found[key] = part;
    }
    const before = currentKept(now);
    const earlier = before?.ownerId === accountId ? before : null;
    if (before && !earlier) forgetKeptUnsentWork();
    if (Object.keys(found).length === 0) return earlier !== null;
    // Out first: the work and a second copy of it may not fit side by side.
    for (const key of Object.keys(found)) storage.removeItem(key);
    return writeKept({
      ownerId: accountId,
      endedAt: earlier?.endedAt ?? now,
      seenAt: Math.max(now, earlier?.seenAt ?? now),
      entries: withEarlier(earlier?.entries ?? {}, found),
    });
  } catch (error) {
    logger.warn('Unsent work could not be kept after the session ended:', error);
    return false;
  }
}

/**
 * Whether this browser still holds an account whose session is over: nobody logged out here, and no
 * page that could clean up after it has noticed yet.
 */
export function holdsAccountOfEndedSession(now: number = Date.now()): boolean {
  const accountId = clerkSessionEnded() ? recordedAccountId() : null;
  return accountId !== null && !isBeingLoggedOut(accountId, now);
}

/** Whether the entry holds work of this account that may still wait. */
export function keepsUnsentWorkOf(accountId: string | null, now: number = Date.now()): boolean {
  try {
    return accountId !== null && currentKept(now)?.ownerId === accountId;
  } catch {
    return false;
  }
}

/** Whether to say on the sign-in screen that something waits. Whose it is stays unsaid. */
export function hasKeptUnsentWork(now: number = Date.now()): boolean {
  try {
    return currentKept(now) !== null;
  } catch {
    return false;
  }
}

export function expireKeptUnsentWork(now: number = Date.now()): void {
  hasKeptUnsentWork(now);
}

export function noteLoggingOut(accountId: string | null, sessionId: string | null): void {
  forgetKeptUnsentWork();
  noteLoggedOutByPerson(accountId, sessionId);
}

/** So no tab, this one included, says of a log out by the person that their session ended. */
export function noteLoggedOutByPerson(accountId: string | null, sessionId: string | null): void {
  noteSessionEndExplained();
  try {
    if (accountId !== null)
      window.localStorage.setItem(LOGGING_OUT_KEY, JSON.stringify({ accountId, at: Date.now() }));
  } catch {
    logger.debug('Could not note the log-out for the other tabs');
  }
  // Last: the other tabs act on it, and read what is noted above.
  noteLoggedOut(sessionId);
}

function forgetLoggingOut(): void {
  try {
    window.localStorage.removeItem(LOGGING_OUT_KEY);
  } catch {
    logger.debug('Could not remove the note of a log-out');
  }
}

/** What a page of another account wrote after that account's session was over, and named as its. */
function removeDraftsOfOthers(accountId: string): void {
  const storage = window.localStorage;
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
  for (const key of keys) {
    if (!key || !(key.startsWith(ARTIFACT_DRAFT_PREFIX) || COMPOSER_DRAFT_KEY.test(key))) continue;
    const owner = accountNamedIn(storage.getItem(key) ?? '');
    if (owner !== null && owner !== accountId) storage.removeItem(key);
  }
}

/** True once the part is back where the account's pages find it, and stored there. */
async function putBack(key: string, value: string, accountId: string): Promise<boolean> {
  if (ARTIFACT_KEYS.includes(storedKey(key))) {
    const { takeKeptArtifactRecord } = await import('@/features/chat/stores/artifacts-store');
    return recordedAccountId() === accountId && takeKeptArtifactRecord(value, accountId);
  }
  if (COMPOSER_DRAFT_KEY.test(key)) {
    const { adoptKeptDrafts } =
      await import('@/features/chat/components/Composer/composer-draft-storage');
    if (recordedAccountId() !== accountId) return false;
    adoptKeptDrafts(accountId, { [key]: value });
    return true;
  }
  if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
  return true;
}

/**
 * An account has signed in. Its own work comes back; anybody else's goes at once. Each part leaves
 * the entry only when it is back, so a page that goes away in between loses nothing: the next one
 * goes on, and what is put back twice is there once.
 */
export async function settleKeptUnsentWork(accountId: string, now = Date.now()): Promise<void> {
  try {
    forgetLoggingOut();
    noteSignedInAccount(accountId);
    let kept = currentKept(now);
    if (kept && kept.ownerId !== accountId) {
      forgetKeptUnsentWork();
      kept = null;
    }
    if (recordedAccountId() !== accountId) return;
    removeDraftsOfOthers(accountId);
    for (const [key, value] of Object.entries(kept?.entries ?? {})) {
      // The account, asked again of each part: an entry can hold what is not its owner's.
      const own = unsentPart(storedKey(key), value, accountId);
      if (own !== null && !(await putBack(key, own, accountId))) continue;
      if (recordedAccountId() !== accountId) return;
      const left = readKept();
      if (left?.ownerId !== accountId) return;
      delete left.entries[key];
      if (Object.keys(left.entries).length === 0) forgetKeptUnsentWork();
      else writeKept(left);
    }
  } catch (error) {
    logger.error('Kept unsent work could not be put back:', error);
  }
}
