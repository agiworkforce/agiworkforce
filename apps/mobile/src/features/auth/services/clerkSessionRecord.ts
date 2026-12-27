import * as SecureStore from 'expo-secure-store';

const RECORD_KEY = 'agi.clerk-sessions.v1';
const KEYCHAIN_OPTIONS = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/** Clerk's native SDK holds one client token, so only the latest log-outs can come back. */
const LOGGED_OUT_LIMIT = 20;

/**
 * Clerk's iOS and Android SDK keeps its own copy of the client token, which no JS call removes and
 * which `@clerk/expo` signs the phone in from when its own copy is gone. A log-out the server did
 * not confirm therefore has to be remembered by session. The record sits in the keychain because it
 * must last as long as that copy: through an erase of app storage and, on iOS, a reinstall.
 * Like that copy, it does not move to another phone with a backup.
 */
let held = new Set<string>();
const loggedOut = new Set<string>();
let loading: Promise<void> | null = null;
let writing: Promise<void> = Promise.resolve();

type StoredRecord = { held?: unknown; loggedOut?: unknown };

function sessionIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

async function read(): Promise<void> {
  const stored = await SecureStore.getItemAsync(RECORD_KEY, KEYCHAIN_OPTIONS);
  if (!stored) return;
  let record: StoredRecord | null = null;
  try {
    record = JSON.parse(stored) as StoredRecord | null;
  } catch (error) {
    console.warn('[auth] the record of logged-out sessions was unreadable:', error);
  }
  if (held.size === 0) held = new Set(sessionIds(record?.held));
  const sinceLaunch = [...loggedOut];
  loggedOut.clear();
  for (const id of [...sessionIds(record?.loggedOut), ...sinceLaunch]) loggedOut.add(id);
}

/** Runs before Clerk loads. Rejects when the keychain cannot be read. */
export function loadClerkSessionRecord(): Promise<void> {
  loading ??= read().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

function save(): Promise<void> {
  writing = writing
    .then(loadClerkSessionRecord)
    .then(() =>
      SecureStore.setItemAsync(
        RECORD_KEY,
        JSON.stringify({ held: [...held], loggedOut: [...loggedOut] }),
        KEYCHAIN_OPTIONS,
      ),
    )
    .catch((error: unknown) => {
      console.warn('[auth] the record of logged-out sessions could not be saved:', error);
    });
  return writing;
}

export function isLoggedOutClerkSession(sessionId: string | null | undefined): boolean {
  return typeof sessionId === 'string' && loggedOut.has(sessionId);
}

/** Keeps which sessions the phone is signed in with, for a log-out that runs before Clerk loads. */
export function rememberClerkSessions(ids: readonly string[]): void {
  const current = ids.filter((id) => !loggedOut.has(id));
  if (current.length === 0) return;
  if (current.length === held.size && current.every((id) => held.has(id))) return;
  held = new Set(current);
  void save();
}

export function markClerkSessionsLoggedOut(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return writing;
  for (const id of ids) {
    loggedOut.delete(id);
    loggedOut.add(id);
    held.delete(id);
  }
  for (const oldest of loggedOut) {
    if (loggedOut.size <= LOGGED_OUT_LIMIT) break;
    loggedOut.delete(oldest);
  }
  return save();
}

/** For a log-out of the whole phone: the sessions Clerk lists and those the phone last held. */
export async function markEveryClerkSessionLoggedOut(listed: readonly string[]): Promise<void> {
  const marked = markClerkSessionsLoggedOut(listed);
  await loadClerkSessionRecord().catch(() => undefined);
  await Promise.all([marked, markClerkSessionsLoggedOut([...held])]);
}

export function __resetClerkSessionRecordForTests(): void {
  held.clear();
  loggedOut.clear();
  loading = null;
  writing = Promise.resolve();
}
