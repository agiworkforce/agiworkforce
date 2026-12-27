const mockStorage = new Map<string, string>();
let mockStoreWasEmpty = true;
jest.mock('@/lib/mmkv', () => ({
  mmkvStoreWasEmptyWhenOpened: () => mockStoreWasEmpty,
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => mockStorage.set(key, value),
    delete: (key: string) => mockStorage.delete(key),
    getAllKeys: () => [...mockStorage.keys()],
  },
}));

const mockKeychain = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 'after-first-unlock',
  getItemAsync: async (key: string) => mockKeychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockKeychain.set(key, value),
  deleteItemAsync: async (key: string) => {
    mockKeychain.delete(key);
  },
}));
jest.mock('@/src/integrations/clerk', () => ({ CLERK_PUBLISHABLE_KEY: 'pk_test_abc=' }));

const mockClearBiometricFlag = jest.fn(async () => undefined);
const mockClearDeviceId = jest.fn(async () => undefined);
const mockForgetAskFromSiri = jest.fn(async () => undefined);
const mockForgetRememberedAccount = jest.fn(async () => undefined);
jest.mock('@/lib/biometricFlagStore', () => ({
  clearBiometricFlag: () => mockClearBiometricFlag(),
}));
jest.mock('@/lib/deviceId', () => ({ clearDeviceId: () => mockClearDeviceId() }));
jest.mock('@/src/features/siri/askIntentToken', () => ({
  forgetAskFromSiriOnDevice: () => mockForgetAskFromSiri(),
}));
jest.mock('@/src/features/auth/services/rememberedAccount', () => ({
  forgetRememberedAccount: () => mockForgetRememberedAccount(),
}));

import {
  INSTALL_MARKER_KEY,
  forgetKeychainAfterReinstall,
} from '@/src/features/auth/services/reinstallReset';
import {
  __resetClerkSessionRecordForTests,
  isLoggedOutClerkSession,
  loadClerkSessionRecord,
} from '@/src/features/auth/services/clerkSessionRecord';
import {
  CLERK_CLIENT_TOKEN_KEY,
  CLERK_RESOURCE_CACHE_NAMES,
  clerkResourceCacheBase,
} from '@/src/features/auth/services/storedSignIn';

beforeEach(() => {
  jest.clearAllMocks();
  mockStorage.clear();
  mockStoreWasEmpty = true;
  mockKeychain.clear();
  __resetClerkSessionRecordForTests();
  mockKeychain.set(CLERK_CLIENT_TOKEN_KEY, 'previous-install-session');
});

describe('the first launch after an install', () => {
  it('clears what the keychain kept from a previous install, so the app starts signed out', async () => {
    await expect(forgetKeychainAfterReinstall()).resolves.toBe(true);

    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(false);
    expect(mockForgetRememberedAccount).toHaveBeenCalledTimes(1);
    expect(mockClearBiometricFlag).toHaveBeenCalledTimes(1);
    expect(mockForgetAskFromSiri).toHaveBeenCalledTimes(1);
    expect(mockClearDeviceId).toHaveBeenCalledTimes(1);
    expect(mockStorage.has(INSTALL_MARKER_KEY)).toBe(true);
  });

  it('clears nothing on later launches of the same install', async () => {
    await forgetKeychainAfterReinstall();
    mockKeychain.set(CLERK_CLIENT_TOKEN_KEY, 'this-install-session');
    jest.clearAllMocks();

    await expect(forgetKeychainAfterReinstall()).resolves.toBe(false);
    expect(mockKeychain.get(CLERK_CLIENT_TOKEN_KEY)).toBe('this-install-session');
    expect(mockClearDeviceId).not.toHaveBeenCalled();
  });

  it('treats an update from a build without the marker as the same install', async () => {
    mockStoreWasEmpty = false;
    mockStorage.set('onboarding-done', 'true');

    await expect(forgetKeychainAfterReinstall()).resolves.toBe(false);
    expect(mockKeychain.get(CLERK_CLIENT_TOKEN_KEY)).toBe('previous-install-session');
    expect(mockStorage.has(INSTALL_MARKER_KEY)).toBe(true);
  });

  it('still clears the rest when one item cannot be removed', async () => {
    mockClearBiometricFlag.mockRejectedValueOnce(new Error('keychain busy'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(forgetKeychainAfterReinstall()).resolves.toBe(true);
    expect(mockForgetAskFromSiri).toHaveBeenCalledTimes(1);
    expect(mockClearDeviceId).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('still wipes a fresh install when start-up code wrote to storage before the check', async () => {
    mockStorage.set('notification-center', '{}');

    await expect(forgetKeychainAfterReinstall()).resolves.toBe(true);
    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(false);
  });

  it('clears the offline copy of the Clerk client, environment and session token', async () => {
    const client = clerkResourceCacheBase('__clerk_cache_client', 'pk_test_abc=');
    expect(client).toBe('__clerk_cache_client_pk_test_abc');
    for (const name of CLERK_RESOURCE_CACHE_NAMES) {
      const base = clerkResourceCacheBase(name, 'pk_test_abc=');
      mockKeychain.set(`${base}-latest`, 'B');
      mockKeychain.set(`${base}-B-complete`, 'true');
      mockKeychain.set(`${base}-B-metadata`, JSON.stringify({ totalChunks: 2 }));
      mockKeychain.set(`${base}-B-chunk-0`, 'previous');
      mockKeychain.set(`${base}-B-chunk-1`, 'account');
    }

    await forgetKeychainAfterReinstall();

    expect([...mockKeychain.keys()].filter((key) => key.startsWith('__clerk_cache_'))).toEqual([]);
  });

  it('writes down the sessions of the previous install, which the native SDK can bring back', async () => {
    const client = clerkResourceCacheBase('__clerk_cache_client', 'pk_test_abc=');
    const copy = JSON.stringify({ sessions: [{ id: 'sess_a' }, { id: 'sess_b' }] });
    mockKeychain.set(`${client}-latest`, 'A');
    mockKeychain.set(`${client}-A-complete`, 'true');
    mockKeychain.set(`${client}-A-metadata`, JSON.stringify({ totalChunks: 1 }));
    mockKeychain.set(`${client}-A-chunk-0`, copy);

    await forgetKeychainAfterReinstall();

    expect(isLoggedOutClerkSession('sess_a') && isLoggedOutClerkSession('sess_b')).toBe(true);
  });

  it('still refuses a session the previous install left, although nothing else names it any more', async () => {
    mockKeychain.set('agi.clerk-sessions.v1', JSON.stringify({ loggedOut: ['sess_erased'] }));

    await forgetKeychainAfterReinstall();
    await loadClerkSessionRecord();

    expect(isLoggedOutClerkSession('sess_erased')).toBe(true);
  });
});
