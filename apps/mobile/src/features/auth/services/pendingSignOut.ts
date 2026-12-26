import { storage } from '@/lib/mmkv';

const PENDING_SIGN_OUT_KEY = 'sign-out.pending:v1';
const FORGOTTEN_SESSIONS_KEY = 'sign-out.forgotten-sessions:v1';
const FORGOTTEN_SESSIONS_LIMIT = 20;

/** A log out that was started and whose end nobody has seen yet. It outlives the app being closed. */
export interface PendingSignOut {
  sessionIds: string[];
  ownerId: string | null;
  keepUnsentWork: boolean;
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

function read(key: string): unknown {
  try {
    const raw = storage.getString(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) storage.delete(key);
    else storage.set(key, JSON.stringify(value));
  } catch (error) {
    console.warn('[auth] a log out under way could not be written down:', error);
  }
}

export function beginPendingSignOut(pending: PendingSignOut): void {
  write(PENDING_SIGN_OUT_KEY, pending);
}

export function endPendingSignOut(): void {
  write(PENDING_SIGN_OUT_KEY, null);
}

export function readPendingSignOut(): PendingSignOut | null {
  const record = read(PENDING_SIGN_OUT_KEY) as Partial<PendingSignOut> | null;
  const sessionIds = strings(record?.sessionIds);
  if (!record || sessionIds.length === 0) return null;
  return {
    sessionIds,
    ownerId: typeof record.ownerId === 'string' ? record.ownerId : null,
    keepUnsentWork: record.keepUnsentWork === true,
  };
}

/** The account's session is gone: whether that is the log out the person asked for. */
export function settlePendingSignOutOf(ownerId: string | null): boolean {
  const pending = readPendingSignOut();
  endPendingSignOut();
  return pending !== null && pending.ownerId === ownerId && !pending.keepUnsentWork;
}

let forgotten: string[] | null = null;

/**
 * Sessions this phone was made to forget without ending them. The native half of the Clerk SDK
 * keeps its own copy of the sign-in, which nothing in JavaScript can remove, and hands it back on
 * the next start with a connection. Such a session is not shown again; it is ended then.
 */
export function forgottenSessionIds(): readonly string[] {
  forgotten ??= strings(read(FORGOTTEN_SESSIONS_KEY));
  return forgotten;
}

export function isForgottenSession(sessionId: string | null | undefined): boolean {
  return Boolean(sessionId) && forgottenSessionIds().includes(sessionId as string);
}

export function forgetSessions(sessionIds: readonly string[]): void {
  if (sessionIds.length === 0) return;
  forgotten = [...new Set([...forgottenSessionIds(), ...sessionIds])].slice(
    -FORGOTTEN_SESSIONS_LIMIT,
  );
  rememberForgottenSessions();
}

export function settleForgottenSessions(sessionIds: readonly string[]): void {
  forgotten = forgottenSessionIds().filter((id) => !sessionIds.includes(id));
  rememberForgottenSessions();
}

/** Writes them down again after an erase emptied the app's storage. */
export function rememberForgottenSessions(): void {
  const ids = forgottenSessionIds();
  write(FORGOTTEN_SESSIONS_KEY, ids.length > 0 ? ids : null);
}

export function __resetPendingSignOutForTests(): void {
  forgotten = null;
}
