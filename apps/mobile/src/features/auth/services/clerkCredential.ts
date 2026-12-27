import * as SecureStore from 'expo-secure-store';
import { storage } from '@/lib/mmkv';
import type { DeviceAccountsClerk } from '@/src/features/accounts/deviceAccounts';
import { CLERK_PUBLISHABLE_KEY } from '@/src/integrations/clerk';
import { isLoggedOutClerkSession, loadClerkSessionRecord } from './clerkSessionRecord';

const SIGN_OUT_PENDING_KEY = 'auth.sign-out-pending.v1';

/** The key `@clerk/expo/token-cache` stores the Clerk client token under (CLERK_CLIENT_JWT_KEY in the SDK). */
export const CLERK_CLIENT_TOKEN_KEY = '__clerk_client_jwt';

/**
 * The offline copies `@clerk/expo/resource-cache` keeps of the Clerk
 * environment, client and session token. Each is stored in two keychain slots
 * (A and B), every slot as a metadata entry, numbered chunks and a completion
 * flag, under the base name the SDK builds from the publishable key.
 */
export const CLERK_RESOURCE_CACHE_NAMES = [
  '__clerk_cache_environment',
  '__clerk_cache_client',
  '__clerk_cache_session_jwt',
] as const;

const KEYCHAIN_OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

export function clerkResourceCacheBase(name: string, publishableKey: string): string {
  return `${name}_${publishableKey.split('=').join('')}`;
}

export async function forgetClerkClientToken(): Promise<void> {
  await SecureStore.deleteItemAsync(CLERK_CLIENT_TOKEN_KEY, KEYCHAIN_OPTIONS);
}

export async function forgetClerkResourceCache(): Promise<void> {
  for (const name of CLERK_RESOURCE_CACHE_NAMES) {
    const base = clerkResourceCacheBase(name, CLERK_PUBLISHABLE_KEY);
    for (const slot of ['A', 'B']) {
      const slotKey = `${base}-${slot}`;
      await SecureStore.deleteItemAsync(`${slotKey}-complete`, KEYCHAIN_OPTIONS);
      const metadata = await SecureStore.getItemAsync(`${slotKey}-metadata`, KEYCHAIN_OPTIONS);
      const parsed: unknown = metadata ? JSON.parse(metadata) : null;
      const totalChunks =
        parsed !== null &&
        typeof parsed === 'object' &&
        typeof (parsed as { totalChunks?: unknown }).totalChunks === 'number'
          ? (parsed as { totalChunks: number }).totalChunks
          : 0;
      for (let chunk = 0; chunk < totalChunks; chunk += 1) {
        await SecureStore.deleteItemAsync(`${slotKey}-chunk-${chunk}`, KEYCHAIN_OPTIONS);
      }
      await SecureStore.deleteItemAsync(`${slotKey}-metadata`, KEYCHAIN_OPTIONS);
    }
    await SecureStore.deleteItemAsync(`${base}-latest`, KEYCHAIN_OPTIONS);
  }
}

/** Set before a log-out waits on anything, so closing the app during the wait cannot undo it. */
export function markSignOutPending(): void {
  try {
    storage.set(SIGN_OUT_PENDING_KEY, new Date().toISOString());
  } catch (error) {
    // A log-out goes on without the mark: clearing the account now matters more.
    console.warn('[auth] a log-out could not be marked as started:', error);
  }
}

export function clearSignOutPending(): void {
  try {
    storage.delete(SIGN_OUT_PENDING_KEY);
  } catch (error) {
    console.warn('[auth] a finished log-out could not be unmarked:', error);
  }
}

/**
 * Clerk keeps its client token when the server did not confirm a log-out, and
 * that token alone signs the account in again at the next launch.
 */
export async function forgetClerkCredential(): Promise<void> {
  await forgetClerkClientToken();
  await forgetClerkResourceCache();
}

/** Runs at launch before Clerk loads. Rejects when the logged-out sessions cannot be read. */
export async function finishInterruptedSignOut(): Promise<void> {
  await loadClerkSessionRecord();
  if (storage.getString(SIGN_OUT_PENDING_KEY) === undefined) return;
  try {
    await forgetClerkCredential();
    clearSignOutPending();
  } catch (error) {
    console.warn('[auth] an interrupted log-out could not be finished:', error);
  }
}

/**
 * Ends on the server the sessions this phone logged out of and Clerk brought back. A log-out that
 * still runs releases the push registration with its session first and ends it itself.
 */
export async function endLoggedOutClerkSessions(clerk: DeviceAccountsClerk | null): Promise<void> {
  if (!clerk?.client || storage.getString(SIGN_OUT_PENDING_KEY) !== undefined) return;
  const back = clerk.client.signedInSessions.filter(({ id }) => isLoggedOutClerkSession(id));
  for (const { id } of back) {
    try {
      await clerk.signOut({ sessionId: id });
    } catch (error) {
      console.warn('[auth] a logged-out session could not be ended on the server yet:', error);
    }
  }
}
