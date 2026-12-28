import { clerkSessionId, pollClerkSessionCookie } from '@/lib/clerk-session';
import { markOfSession } from '@shared/lib/ended-session-notice';
import { logger } from '@shared/lib/logger';

/**
 * How the tab in which a session ends tells the others, at once and with why. Each of them finds the
 * end by itself too, but later and without the reason. It stays readable for a moment, for a tab
 * whose code was not there yet, and names no account. A log-out keeps `agi.notice.*`.
 */
export const SESSION_OVER_KEY = 'agi.notice.session-over';
/** A page of a slow server can take a minute to have any code. */
export const SESSION_OVER_LASTS_MS = 2 * 60_000;

/**
 * `logging-out` is written before the session is over, so that no tab can find the end before it
 * could read that the person asked for it. It is taken back when the log out fails.
 */
type SessionOverWhy = 'logging-out' | 'logged-out' | 'ended';

interface SessionOver {
  why: SessionOverWhy;
  session: string;
  at: number;
}

const WHYS: ReadonlySet<unknown> = new Set<SessionOverWhy>(['logging-out', 'logged-out', 'ended']);

const listeners = new Set<() => void>();
let removal: ReturnType<typeof setTimeout> | undefined;

function remove(): void {
  clearTimeout(removal);
  removal = undefined;
  try {
    window.localStorage.removeItem(SESSION_OVER_KEY);
  } catch {
    logger.debug('Could not remove the mark of a session that is over');
  }
}

function isSessionOver(value: unknown): value is SessionOver {
  const mark = value as Partial<SessionOver> | null;
  return (
    typeof mark === 'object' &&
    mark !== null &&
    WHYS.has(mark.why) &&
    typeof mark.session === 'string' &&
    typeof mark.at === 'number'
  );
}

function read(): SessionOver | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_OVER_KEY);
    if (raw === null) return null;
    const mark: unknown = JSON.parse(raw);
    const age = isSessionOver(mark) ? Date.now() - mark.at : Number.NaN;
    if (isSessionOver(mark) && age >= 0 && age < SESSION_OVER_LASTS_MS) return mark;
  } catch {
    // What cannot be read says nothing, and goes.
  }
  remove();
  return null;
}

/** Every tab that is open while the mark stands takes it away when its time is up. */
function removeInTime(): void {
  clearTimeout(removal);
  removal = undefined;
  const mark = read();
  if (mark !== null)
    removal = setTimeout(removeInTime, mark.at + SESSION_OVER_LASTS_MS - Date.now());
}

function write(why: SessionOverWhy, sessionId: string | null): void {
  try {
    const mark: SessionOver = { why, session: markOfSession(sessionId), at: Date.now() };
    window.localStorage.setItem(SESSION_OVER_KEY, JSON.stringify(mark));
    removeInTime();
  } catch {
    logger.debug('Could not tell the other tabs that the session is over');
  }
}

/** A session that is signed in here now and is not the one the mark speaks of. */
function isFollowedByAnother(mark: SessionOver): boolean {
  const held = clerkSessionId();
  return held !== null && markOfSession(held) !== mark.session;
}

/** The person asked to end this session. */
export function noteLogOutBegins(sessionId: string | null): void {
  write('logging-out', sessionId);
}

/** That log out did not end it. */
export function noteLogOutGivenUp(): void {
  if (read()?.why === 'logging-out') remove();
}

export function noteLoggedOut(sessionId: string | null): void {
  write('logged-out', sessionId);
}

/** It ended by itself or from elsewhere. Who found the end first cannot say that a person asked. */
export function noteSessionFoundOver(sessionId: string | null): void {
  if (read() === null) write('ended', sessionId);
}

/** Somebody is signed in: true also for the account whose last answer arrives after its end. */
export function forgetSessionOver(): void {
  const mark = read();
  if (mark !== null && isFollowedByAnother(mark)) remove();
}

/** Whether the person ends the session that was here last, or has, in whichever tab. */
export function personIsLoggingOut(): boolean {
  const mark = read();
  return mark !== null && mark.why !== 'ended' && !isFollowedByAnother(mark);
}

export function personLoggedOut(): boolean {
  return personIsLoggingOut() && read()?.why === 'logged-out';
}

/** Whether the session that the cookies still name is over, as a tab has said. */
export function heldSessionIsOver(): boolean {
  const mark = read();
  if (mark === null || mark.why === 'logging-out') return false;
  return clerkSessionId() !== null && !isFollowedByAnother(mark);
}

/** Runs when another tab has said something of the session. */
export function onSessionOver(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

if (typeof window !== 'undefined') {
  removeInTime();
  window.addEventListener('storage', (event) => {
    if (event.key !== SESSION_OVER_KEY || event.storageArea !== window.localStorage) return;
    removeInTime();
    for (const listener of listeners) listener();
    pollClerkSessionCookie();
  });
}
