import * as SecureStore from 'expo-secure-store';
import { mmkvStoreWasEmptyWhenOpened, storage } from '@/lib/mmkv';
import { clearBiometricFlag } from '@/lib/biometricFlagStore';
import { clearDeviceId } from '@/lib/deviceId';
import { forgetAskFromSiriOnDevice } from '@/src/features/siri/askIntentToken';
import { CLERK_PUBLISHABLE_KEY } from '@/src/integrations/clerk';
import { forgetRememberedAccount } from './rememberedAccount';

/**
 * Kept in app storage, which deleting the app removes and an update keeps.
 * The iOS keychain survives deletion, so without this a reinstalled app came
 * back signed in to the previous account.
 */
export const INSTALL_MARKER_KEY = 'app.install-marker.v1';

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

async function forgetClerkResourceCache(publishableKey: string): Promise<void> {
  for (const name of CLERK_RESOURCE_CACHE_NAMES) {
    const base = clerkResourceCacheBase(name, publishableKey);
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

export type InstallLaunch = 'fresh-install' | 'existing-install';

/**
 * Records this install and says whether this is its first launch. An install
 * whose app storage already held data when it was opened was set up by a
 * build older than the marker, so it is an update, not a new install. What the
 * store held is read as it was opened, before start-up code wrote to it.
 */
export function recordInstallLaunch(): InstallLaunch {
  if (storage.getString(INSTALL_MARKER_KEY) !== undefined) return 'existing-install';
  storage.set(INSTALL_MARKER_KEY, new Date().toISOString());
  return mmkvStoreWasEmptyWhenOpened() ? 'fresh-install' : 'existing-install';
}

/**
 * On the first launch after an install, removes what the keychain kept from a
 * previous install of this app: the Clerk session and its offline copy, the remembered account, the
 * App Lock choice, the Ask from Siri token and the device id. Runs before
 * Clerk loads and before routing, so the app starts signed out at first run.
 * Returns whether anything was cleared.
 */
export async function forgetKeychainAfterReinstall(): Promise<boolean> {
  if (recordInstallLaunch() !== 'fresh-install') return false;
  const steps: Array<[string, () => Promise<unknown>]> = [
    ['Clerk session', () => SecureStore.deleteItemAsync(CLERK_CLIENT_TOKEN_KEY, KEYCHAIN_OPTIONS)],
    ['Clerk offline copy', () => forgetClerkResourceCache(CLERK_PUBLISHABLE_KEY)],
    ['remembered account', () => forgetRememberedAccount()],
    ['App Lock choice', () => clearBiometricFlag()],
    ['Ask from Siri token', () => forgetAskFromSiriOnDevice()],
    ['device id', () => clearDeviceId()],
  ];
  for (const [label, step] of steps) {
    try {
      await step();
    } catch (error) {
      console.warn(`[reinstall] could not clear the ${label} kept from an earlier install:`, error);
    }
  }
  return true;
}
