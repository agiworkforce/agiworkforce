import { clerkSessionEnded, clerkSessionId } from '@/lib/clerk-session';
import { logger } from '@shared/lib/logger';

/**
 * What is remembered about the signed-in session while it lives, to tell afterwards whether it came
 * to its own end or was ended by somebody. `agi.` matches APP_STORAGE_KEY_PATTERNS, so a sign-out
 * and an account change remove it: whatever is noted here was noted since the browser was last clean.
 */
export const SESSION_NOTE_KEY = 'agi.session-note';
export const ACTIVITY_STORAGE_KEY = 'agi_last_activity';
/** On `window` when the person speaks in a voice call: they use the page without touching it. */
export const SPOKEN_TURN_EVENT = 'agi:spoken-turn';
const MINUTE_MS = 60_000;
/** The clocks of the browser and of the sign-in service, and the moment of noticing, differ a little. */
const TOLERANCE_MS = 2 * MINUTE_MS;

let endedWhileShown = false;
let loggedOutInAnotherTab = false;

interface SessionNote {
  accountId: string;
  /** More than one account was signed in since the last cleanup: nothing here is surely anybody's. */
  shared?: boolean;
  /** The session the two ends below belong to. */
  sessionId?: string;
  /** When the sign-in service ends the session by itself. It moves on while the session is used. */
  endsAt?: number;
  /** When this product ends the session, however much it is used. */
  lifetimeEndsAt?: number;
  /** The person's own inactivity limit. */
  idleLimitMs?: number;
  /** The session this limit has ended the use of. No time, which a clock set back would undo. */
  usedUpSessionId?: string;
}

function readNote(): SessionNote | null {
  try {
    const note = JSON.parse(
      window.localStorage.getItem(SESSION_NOTE_KEY) ?? 'null',
    ) as SessionNote | null;
    return note && typeof note === 'object' && typeof note.accountId === 'string' ? note : null;
  } catch {
    return null;
  }
}

function writeNote(note: SessionNote): void {
  try {
    const raw = JSON.stringify(note);
    if (window.localStorage.getItem(SESSION_NOTE_KEY) === raw) return;
    window.localStorage.setItem(SESSION_NOTE_KEY, raw);
  } catch {
    logger.debug('Could not remember when the session ends');
  }
}

export function noteSignedInAccount(accountId: string): void {
  endedWhileShown = false;
  loggedOutInAnotherTab = false;
  const note = readNote();
  if (note === null) writeNote({ accountId });
  else if (note.accountId !== accountId) writeNote({ ...note, accountId, shared: true });
}

/** False once the end of the session has been dealt with, by this tab or another: the note goes then. */
export function hasSessionNote(): boolean {
  return readNote() !== null;
}

/** True when this account, and no other, was signed in here since the browser was last clean. */
export function isOnlyAccountSince(accountId: string): boolean {
  const note = readNote();
  return note !== null && note.accountId === accountId && note.shared !== true;
}

interface ProviderSession {
  id?: unknown;
  user?: { id?: unknown } | null;
  expireAt?: unknown;
  abandonAt?: unknown;
}

function timeOf(value: unknown): number | null {
  const time = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : NaN;
  return Number.isFinite(time) && time > 0 ? time : null;
}

/** The note as it stands for this session: the ends of an earlier one do not carry over. */
function noteOfSession(accountId: unknown, sessionId: string | undefined): SessionNote | null {
  const note = readNote();
  if (note === null || note.accountId !== accountId) return null;
  const current = clerkSessionId();
  if (current !== null && sessionId !== undefined && current !== sessionId) return null;
  if (note.sessionId === sessionId) return note;
  const {
    endsAt: _endsAt,
    lifetimeEndsAt: _lifetimeEndsAt,
    usedUpSessionId: _usedUpSessionId,
    sessionId: _earlier,
    ...rest
  } = note;
  return sessionId === undefined ? rest : { ...rest, sessionId };
}

/**
 * Copies the end the sign-in service has set. It moves while the session is used, so this repeats.
 * A tab in the background holds an older copy of it, so within a session it only moves forward.
 */
export function noteSessionEnd(): void {
  if (typeof window === 'undefined') return;
  const session = (window as unknown as { Clerk?: { session?: ProviderSession | null } }).Clerk
    ?.session;
  if (!session) return;
  const note = noteOfSession(
    session.user?.id,
    typeof session.id === 'string' ? session.id : undefined,
  );
  if (note === null) return;
  const ends = [timeOf(session.expireAt), timeOf(session.abandonAt)].filter(
    (time): time is number => time !== null,
  );
  if (ends.length === 0) return;
  writeNote({ ...note, endsAt: Math.max(Math.min(...ends), timeOf(note.endsAt) ?? 0) });
}

/** The end this product sets itself, as the server names it with the account. */
export function noteSessionLifetime(accountId: string, session: { id: string; endsAt: number }) {
  const note = noteOfSession(accountId, session.id);
  if (note !== null) writeNote({ ...note, lifetimeEndsAt: session.endsAt });
}

/** The inactivity limit is up, so this product's use of the session ends now, in every tab. */
export function noteInactivityLimitPassed(accountId: string): void {
  const sessionId = clerkSessionId() ?? readNote()?.sessionId;
  const note = noteOfSession(accountId, sessionId);
  if (note !== null && sessionId !== undefined) writeNote({ ...note, usedUpSessionId: sessionId });
}

/**
 * The signed-in session when the inactivity limit has already ended its use: a page loaded again,
 * or another tab, must not open an account that is only waiting for its log out to go through.
 * `ACCOUNT_COVER_SCRIPT` says the same before the page has any code.
 */
export function usedUpSessionId(): string | null {
  const usedUp = readNote()?.usedUpSessionId;
  if (usedUp === undefined || clerkSessionEnded()) return null;
  const current = clerkSessionId();
  return current === null || current === usedUp ? usedUp : null;
}

/** This page was showing an account when its session was found to be over, and the person did not end it here. */
export function noteSessionEndedWhileShown(): void {
  endedWhileShown = !loggedOutInAnotherTab;
}

/**
 * Remembered by the page, because the log-out clears what it wrote for the other tabs, and one of
 * them can wake long after that. It can also find the session gone before it is told why.
 */
export function noteLoggedOutInAnotherTab(): void {
  loggedOutInAnotherTab = true;
  endedWhileShown = false;
}

export function takeSessionEndedWhileShown(): boolean {
  const ended = endedWhileShown;
  endedWhileShown = false;
  return ended;
}

/** `minutes` of 0 is no limit. */
export function noteInactivityLimit(accountId: string, minutes: number): void {
  const note = readNote();
  if (note === null || note.accountId !== accountId) return;
  const { idleLimitMs: _earlier, ...rest } = note;
  writeNote(minutes > 0 ? { ...rest, idleLimitMs: minutes * MINUTE_MS } : rest);
}

function lastActivityAt(): number | null {
  try {
    return timeOf(Number(window.localStorage.getItem(ACTIVITY_STORAGE_KEY)));
  } catch {
    return null;
  }
}

/**
 * Whether the session of this account had come to its own end by `now`: the time the sign-in
 * service had set, the longest this product lets a session live, or the person's inactivity limit,
 * which the server also applies. One that is gone before the earliest of them was ended by
 * somebody. Without a readable note the answer is no.
 */
export function sessionReachedItsEnd(accountId: string, now: number): boolean {
  const note = readNote();
  if (note === null || note.accountId !== accountId) return false;
  if (note.usedUpSessionId !== undefined) return true;
  const activity = lastActivityAt();
  const ends = [
    timeOf(note.endsAt),
    timeOf(note.lifetimeEndsAt),
    typeof note.idleLimitMs === 'number' && activity !== null ? activity + note.idleLimitMs : null,
  ];
  return ends.some((end) => end !== null && now >= end - TOLERANCE_MS);
}
