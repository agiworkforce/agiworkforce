import { storage } from '@/lib/mmkv';

const PENDING_SIGN_OUT_KEY = 'sign-out.pending:v1';

/** A log out that was started and whose end nobody has seen yet. It outlives the app being closed. */
export interface PendingSignOut {
  sessionIds: string[];
  ownerId: string | null;
  keepUnsentWork: boolean;
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

function read(): unknown {
  try {
    const raw = storage.getString(PENDING_SIGN_OUT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(value: PendingSignOut | null): void {
  try {
    if (value === null) storage.delete(PENDING_SIGN_OUT_KEY);
    else storage.set(PENDING_SIGN_OUT_KEY, JSON.stringify(value));
  } catch (error) {
    console.warn('[auth] a log out under way could not be written down:', error);
  }
}

export function beginPendingSignOut(pending: PendingSignOut): void {
  write(pending);
}

export function endPendingSignOut(): void {
  write(null);
}

export function readPendingSignOut(): PendingSignOut | null {
  const record = read() as Partial<PendingSignOut> | null;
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
