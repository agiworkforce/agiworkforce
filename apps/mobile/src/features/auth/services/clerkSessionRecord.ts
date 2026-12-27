import * as SecureStore from 'expo-secure-store';

const RECORD_KEY = 'agi.clerk-sessions.v1';
const KEYCHAIN_OPTIONS = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/** Clerk's native SDK holds one client token, so only the latest log-outs can come back. */
const LOGGED_OUT_LIMIT = 20;

/**
 * The sessions this phone left without anybody seeing them end: an erase without a connection, an
 * App Lock reset before Clerk has loaded, a reinstall. The client token belongs to Clerk's iOS and
 * Android SDK, which keeps it through all of these, and it signs the phone in again. Such a session
 * is refused and ended when it comes back (`endLoggedOutSessions`). The record sits in the keychain
 * because it must last as long as that token: through an erase of app storage and, on iOS, a
 * reinstall. Like that token, it does not move to another phone with a backup.
 */
const loggedOut = new Set<string>();
let loading: Promise<void> | null = null;
let writing: Promise<void> = Promise.resolve();

function sessionIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

async function read(): Promise<void> {
  const stored = await SecureStore.getItemAsync(RECORD_KEY, KEYCHAIN_OPTIONS);
  if (!stored) return;
  let record: { loggedOut?: unknown } | null = null;
  try {
    record = JSON.parse(stored) as { loggedOut?: unknown } | null;
  } catch (error) {
    console.warn('[auth] the record of logged-out sessions was unreadable:', error);
  }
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

export function isLoggedOutClerkSession(sessionId: string | null | undefined): boolean {
  return typeof sessionId === 'string' && loggedOut.has(sessionId);
}

/** They are refused at once; the promise resolves when that is also written down. */
export function markClerkSessionsLoggedOut(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return writing;
  for (const id of ids) {
    loggedOut.delete(id);
    loggedOut.add(id);
  }
  writing = writing
    .then(loadClerkSessionRecord)
    .then(() => {
      for (const oldest of loggedOut) {
        if (loggedOut.size <= LOGGED_OUT_LIMIT) break;
        loggedOut.delete(oldest);
      }
      return SecureStore.setItemAsync(
        RECORD_KEY,
        JSON.stringify({ loggedOut: [...loggedOut] }),
        KEYCHAIN_OPTIONS,
      );
    })
    .catch((error: unknown) => {
      console.warn('[auth] the record of logged-out sessions could not be saved:', error);
    });
  return writing;
}

export function __resetClerkSessionRecordForTests(): void {
  loggedOut.clear();
  loading = null;
  writing = Promise.resolve();
}
