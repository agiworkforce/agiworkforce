import * as SecureStore from 'expo-secure-store';
import { mmkvStoreWasEmptyWhenOpened, storage } from '@/lib/mmkv';
import { clearBiometricFlag } from '@/lib/biometricFlagStore';
import { clearDeviceId } from '@/lib/deviceId';
import { forgetAskFromSiriOnDevice } from '@/src/features/siri/askIntentToken';
import { forgetRememberedAccount } from './rememberedAccount';

/**
 * Kept in app storage, which deleting the app removes and an update keeps.
 * The iOS keychain survives deletion, so without this a reinstalled app came
 * back signed in to the previous account.
 */
export const INSTALL_MARKER_KEY = 'app.install-marker.v1';

/** The key `@clerk/expo/token-cache` stores the Clerk client token under (CLERK_CLIENT_JWT_KEY in the SDK). */
export const CLERK_CLIENT_TOKEN_KEY = '__clerk_client_jwt';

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
 * previous install of this app: the Clerk session, the remembered account, the
 * App Lock choice, the Ask from Siri token and the device id. Runs before
 * Clerk loads and before routing, so the app starts signed out at first run.
 * Returns whether anything was cleared.
 */
export async function forgetKeychainAfterReinstall(): Promise<boolean> {
  if (recordInstallLaunch() !== 'fresh-install') return false;
  const steps: Array<[string, () => Promise<unknown>]> = [
    [
      'Clerk session',
      () =>
        SecureStore.deleteItemAsync(CLERK_CLIENT_TOKEN_KEY, {
          keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
        }),
    ],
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
