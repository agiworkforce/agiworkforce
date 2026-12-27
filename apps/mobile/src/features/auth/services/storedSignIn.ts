import { resourceCache } from '@clerk/expo/resource-cache';
import * as SecureStore from 'expo-secure-store';
import { CLERK_PUBLISHABLE_KEY } from '@/src/integrations/clerk';
import { markClerkSessionsLoggedOut } from './clerkSessionRecord';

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

async function storedSessionIds(): Promise<string[]> {
  try {
    const base = clerkResourceCacheBase('__clerk_cache_client', CLERK_PUBLISHABLE_KEY);
    const copy = await resourceCache().get(base);
    const client = (copy ? JSON.parse(copy) : null) as { sessions?: { id?: unknown }[] } | null;
    return (client?.sessions ?? []).flatMap(({ id }) => (typeof id === 'string' ? [id] : []));
  } catch (error) {
    console.warn('[auth] the sessions stored on this device could not be read:', error);
    return [];
  }
}

/**
 * The sessions in the copy are written down as logged out first: the native half of the SDK can
 * bring them back, and the copy is the only place that names them before the SDK has loaded.
 */
export async function forgetClerkOfflineCopy(): Promise<void> {
  await markClerkSessionsLoggedOut(await storedSessionIds());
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

export async function forgetClerkClientToken(): Promise<void> {
  await SecureStore.deleteItemAsync(CLERK_CLIENT_TOKEN_KEY, KEYCHAIN_OPTIONS);
}

/**
 * Signs this device out where the Clerk SDK cannot: before it has loaded, or without a server.
 * The token itself belongs to the native half of the SDK, and what goes here is its copy; a session
 * it brings back is not shown and is ended then (`endLoggedOutSessions`).
 */
export async function forgetStoredSignIn(): Promise<void> {
  await forgetClerkClientToken();
  await forgetClerkOfflineCopy();
}
