import * as SecureStore from 'expo-secure-store';
import { CLERK_PUBLISHABLE_KEY } from '@/src/integrations/clerk';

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

export async function forgetClerkOfflineCopy(): Promise<void> {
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
 * The token is the only way back into the session, so nothing on the phone can resume it.
 */
export async function forgetStoredSignIn(): Promise<void> {
  await forgetClerkClientToken();
  await forgetClerkOfflineCopy();
}
