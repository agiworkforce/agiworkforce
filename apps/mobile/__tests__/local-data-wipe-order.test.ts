const mockAuthToken = jest.fn();
const mockClearAuthSession = jest.fn();
const mockSecureFetch = jest.fn();
const mockStopPushDelivery = jest.fn();
const mockGetDeviceId = jest.fn();
const mockSetKeychainItem = jest.fn();
const mockDeleteKeychainItem = jest.fn();
const mockExec = jest.fn();
const mockCloseDb = jest.fn();
const mockDeleteFile = jest.fn();
const mockClearCloudState = jest.fn();
const mockMarkers = new Map<string, string | boolean>();
const mockClearMmkv = jest.fn();
const mockDeleteSetAsideStores = jest.fn();
const mockRemoveViewerFileCopies = jest.fn();
const mockDeleteSetAsideDatabases = jest.fn();
const mockClerkSetActive = jest.fn();
const mockEndSession = jest.fn();
let mockClerkInstance: Record<string, unknown> | null = null;

jest.mock('@clerk/expo', () => ({ getClerkInstance: () => mockClerkInstance }));

jest.mock('../services/authSession', () => ({
  getAuthToken: () => mockAuthToken(),
  clearAuthSession: () => mockClearAuthSession(),
}));
jest.mock('../src/features/auth/services/cloudAccountTeardown', () => ({
  clearLocalCloudAccountState: () => mockClearCloudState(),
}));
jest.mock('../services/secureFetch', () => ({
  secureFetch: (...args: unknown[]) => mockSecureFetch(...args),
}));
jest.mock('../lib/deviceId', () => ({ getDeviceId: () => mockGetDeviceId() }));
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'after-first-unlock',
  setItemAsync: (...args: unknown[]) => mockSetKeychainItem(...args),
  getItemAsync: async () => null,
  deleteItemAsync: (...args: unknown[]) => mockDeleteKeychainItem(...args),
}));
jest.mock('../lib/mmkv', () => ({
  storage: {
    getBoolean: (key: string) => mockMarkers.get(key),
    getString: (key: string) => mockMarkers.get(key),
    set: (key: string, value: string | boolean) => mockMarkers.set(key, value),
    delete: (key: string) => mockMarkers.delete(key),
    clearAll: () => mockClearMmkv(),
  },
  deleteSetAsideStores: () => mockDeleteSetAsideStores(),
}));
jest.mock('../services/api', () => ({ api: { post: jest.fn(), delete: jest.fn() } }));
jest.mock('../services/notifications', () => ({
  stopPushDeliveryToThisDevice: () => mockStopPushDelivery(),
}));
jest.mock('../src/features/billing/store', () => ({ useTierStore: { getState: jest.fn() } }));
jest.mock('../src/features/model-picker/store', () => ({ useModelStore: { getState: jest.fn() } }));
jest.mock('../src/features/chat/store/appModeStore', () => ({
  useChatAppModeStore: {
    getState: () => ({ appMode: 'local' }),
    subscribe: () => () => {},
  },
}));
jest.mock('../src/features/chat/utils/newConversationModel', () => ({
  resolveNewConversationModel: jest.fn(),
}));
jest.mock('../storage/db', () => ({
  getDb: async () => ({
    withTransactionAsync: async (callback: () => Promise<void>) => callback(),
    execAsync: (...args: unknown[]) => mockExec(...args),
  }),
  closeDb: () => mockCloseDb(),
  deleteSetAsideDatabases: () => mockDeleteSetAsideDatabases(),
}));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  documentDirectory: 'file:///documents/',
  deleteAsync: (...args: unknown[]) => mockDeleteFile(...args),
  writeAsStringAsync: jest.fn(),
  EncodingType: { UTF8: 'utf8' },
}));
const mockPurgeDsarTemporaryFiles = jest.fn();
jest.mock('../services/dsarTemporaryFile', () => ({
  withDsarTemporaryFile: jest.fn(),
  purgeDsarTemporaryFiles: () => mockPurgeDsarTemporaryFiles(),
}));
const mockWithdrawSharing = jest.fn();
jest.mock('../src/features/settings/cloud-privacy/CloudProviderSharingGroup', () => ({
  withdrawSharingWithProviders: (...args: unknown[]) => mockWithdrawSharing(...args),
}));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('expo-constants', () => ({ __esModule: true, default: {} }));
jest.mock('../storage/conversations', () => ({ listConversations: jest.fn() }));
jest.mock('../storage/messages', () => ({ getMessagesForConversation: jest.fn() }));
jest.mock('../storage/memory', () => ({ listMemoryFacts: jest.fn() }));
jest.mock('../storage/customInstructions', () => ({ listCustomInstructions: jest.fn() }));
jest.mock('../storage/settingsDb', () => ({ getAllSettings: jest.fn() }));
jest.mock('../storage/installedModels', () => ({ listInstalledModels: jest.fn() }));
jest.mock('../services/complianceLedger', () => ({
  mmkvDisclosureLedger: { read: jest.fn() },
  mmkvConsentLedger: { getNamedProviderConsent: jest.fn() },
}));
jest.mock('../services/fileCreation', () => ({
  EXPORTS_DIR: 'file:///documents/exports/',
  removeViewerFileCopies: () => mockRemoveViewerFileCopies(),
}));

import { withSignInService } from '../test-utils/clerkDouble';
import { wipeAllLocalData } from '../services/dsarExport';
import { useAuthStore } from '../src/features/auth/store';
import {
  activateCloudAccount,
  captureCloudAccountEpoch,
  __resetCloudAccountSessionForTests,
} from '../src/features/auth/services/cloudAccountSession';
import { ASK_INTENT_KEYCHAIN_KEY } from '../src/features/siri/askIntentToken';

function clerkSession(id: string, userId: string) {
  return {
    id,
    status: 'active',
    user: { id: userId, primaryEmailAddress: { emailAddress: `${userId}@example.com` } },
    publicUserData: { identifier: `${userId}@example.com`, userId },
  };
}

function clerkWith(sessions: ReturnType<typeof clerkSession>[], multiSession: boolean) {
  const clerk = {
    __internal_environment: { authConfig: { singleSessionMode: !multiSession } },
    session: sessions[0] ?? null,
    client: { signedInSessions: sessions },
    setActive: (...args: unknown[]) => mockClerkSetActive(...args),
  };
  const service = withSignInService(clerk);
  service.onRequest = (path) => mockEndSession(path);
  return clerk;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const siriTokenDeletions = () =>
  mockDeleteKeychainItem.mock.calls.filter(([key]) => key === ASK_INTENT_KEYCHAIN_KEY);

describe('local wipe cleanup ordering', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    __resetCloudAccountSessionForTests();
    mockMarkers.clear();
    mockMarkers.set('ask-from-siri-enabled-v1', true);
    mockAuthToken.mockResolvedValue('captured-clerk-token');
    mockGetDeviceId.mockResolvedValue('old-install');
    mockSecureFetch.mockResolvedValue({ ok: true });
    mockClearMmkv.mockImplementation(() => mockMarkers.clear());
    useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: 'account-a' });
    mockClerkInstance = clerkWith([clerkSession('sess_a', 'account-a')], false);
  });

  it('ends every account on the phone instead of handing over to a second one', async () => {
    mockClerkInstance = clerkWith(
      [clerkSession('sess_a', 'account-a'), clerkSession('sess_b', 'account-b')],
      true,
    );

    await wipeAllLocalData();

    expect(mockClerkSetActive).not.toHaveBeenCalled();
    expect(mockEndSession.mock.calls).toEqual([
      ['/client/sessions/sess_a/remove'],
      ['/client/sessions/sess_b/remove'],
    ]);
    expect(mockClearAuthSession).not.toHaveBeenCalled();
    const unregister = new URL(mockSecureFetch.mock.calls[0]![0] as string);
    expect(unregister.pathname).toBe('/api/mobile/push-token');
    expect(unregister.searchParams.get('release')).toBe('session');
    expect(mockEndSession.mock.invocationCallOrder[0]).toBeLessThan(
      mockClearMmkv.mock.invocationCallOrder[0]!,
    );
  });

  it.each(['enabled', 'pending'])(
    'retains the old identity and %s Siri marker while auth is deferred',
    async (marker) => {
      if (marker === 'pending') {
        mockMarkers.clear();
        mockMarkers.set('ask-from-siri-pending-revoke-token-v1', 'install');
      }
      const token = deferred<string>();
      const authStarted = deferred<void>();
      mockAuthToken.mockImplementation(() => {
        authStarted.resolve(undefined);
        return token.promise;
      });
      activateCloudAccount('account-a');
      const epoch = captureCloudAccountEpoch();
      const resetIdentity = jest.fn(async () => {
        mockGetDeviceId.mockResolvedValue('new-install');
      });
      const wipe = wipeAllLocalData({ afterPersistentWipe: resetIdentity });
      await authStarted.promise;

      expect(useAuthStore.getState().isClerkSignedIn).toBe(true);
      expect(captureCloudAccountEpoch()).toEqual(epoch);
      expect(mockClearCloudState).not.toHaveBeenCalled();
      expect(mockExec).not.toHaveBeenCalled();
      expect(mockClearMmkv).not.toHaveBeenCalled();
      expect(resetIdentity).not.toHaveBeenCalled();
      if (marker === 'pending') {
        expect(mockMarkers.get('ask-from-siri-pending-revoke-token-v1')).toBe('install');
      }

      token.resolve('captured-clerk-token');
      await wipe;

      expect(captureCloudAccountEpoch()).toBeNull();
      expect(mockClearCloudState).toHaveBeenCalledTimes(1);

      expect(mockAuthToken).toHaveBeenCalledTimes(1);
      expect(mockEndSession).toHaveBeenCalledTimes(1);
      expect(mockSecureFetch).toHaveBeenCalledTimes(2);
      const endpoints = mockSecureFetch.mock.calls.map(([url]) => new URL(url));
      expect(endpoints[0].searchParams.get('deviceId')).toBe('old-install');
      expect(endpoints[1].searchParams.get('installId')).toBe('old-install');
      expect(mockSecureFetch.mock.invocationCallOrder[1]).toBeLessThan(
        mockExec.mock.invocationCallOrder[0],
      );
      expect(mockEndSession.mock.invocationCallOrder[0]).toBeLessThan(
        mockClearMmkv.mock.invocationCallOrder[0],
      );
      expect(mockClearMmkv.mock.invocationCallOrder[0]).toBeLessThan(
        resetIdentity.mock.invocationCallOrder[0],
      );
      expect(resetIdentity).toHaveBeenCalledTimes(1);
      expect(mockDeleteKeychainItem).toHaveBeenCalledWith(
        ASK_INTENT_KEYCHAIN_KEY,
        expect.any(Object),
      );
    },
  );

  it('removes the stored sign-in, so an erase without a server cannot be undone by a restart', async () => {
    mockClerkInstance = { loaded: false, client: undefined, setActive: jest.fn() };

    await wipeAllLocalData();

    expect(mockDeleteKeychainItem).toHaveBeenCalledWith('__clerk_client_jwt', expect.any(Object));
  });

  it('writes down outside the storage it erases which sessions it could not end, so they are not shown again', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockEndSession.mockImplementation(() => {
      throw new TypeError('Network request failed');
    });

    await wipeAllLocalData();

    expect(mockClearMmkv).toHaveBeenCalledTimes(1);
    expect(mockSetKeychainItem).toHaveBeenCalledWith(
      'agi.clerk-sessions.v1',
      '{"loggedOut":["sess_a"]}',
      expect.any(Object),
    );
    expect(useAuthStore.getState().isClerkSignedIn).toBe(false);
    warn.mockRestore();
  });

  it('withdraws sharing with AI providers before it ends any account', async () => {
    await wipeAllLocalData();

    expect(mockWithdrawSharing).toHaveBeenCalledTimes(1);
    expect(mockWithdrawSharing).toHaveBeenCalledWith('this-device');
    expect(mockWithdrawSharing.mock.invocationCallOrder[0]).toBeLessThan(
      mockClearCloudState.mock.invocationCallOrder[0]!,
    );
    expect(mockWithdrawSharing.mock.invocationCallOrder[0]).toBeLessThan(
      mockEndSession.mock.invocationCallOrder[0]!,
    );
    expect(mockWithdrawSharing.mock.invocationCallOrder[0]).toBeLessThan(
      mockSecureFetch.mock.invocationCallOrder[0]!,
    );
  });

  it('deletes nothing when the withdrawal cannot be recorded', async () => {
    mockWithdrawSharing.mockRejectedValueOnce(new Error('storage unavailable'));

    await expect(wipeAllLocalData()).rejects.toThrow('storage unavailable');

    expect(mockSecureFetch).not.toHaveBeenCalled();
    expect(mockExec).not.toHaveBeenCalled();
    expect(mockClearMmkv).not.toHaveBeenCalled();
  });

  it('waits for cleanup completion before deleting persistent data', async () => {
    const response = deferred<{ ok: boolean }>();
    const started = deferred<void>();
    mockSecureFetch.mockImplementationOnce(() => {
      started.resolve(undefined);
      return response.promise;
    });
    const wipe = wipeAllLocalData();
    await started.promise;
    expect(mockExec).not.toHaveBeenCalled();
    expect(mockClearMmkv).not.toHaveBeenCalled();
    response.resolve({ ok: true });
    await wipe;
    expect(mockClearMmkv).toHaveBeenCalledTimes(1);
  });

  it('removes every model folder and the copies of stores set aside after a restore', async () => {
    await wipeAllLocalData();

    expect(mockDeleteSetAsideDatabases).toHaveBeenCalledTimes(1);
    expect(mockDeleteSetAsideStores).toHaveBeenCalledTimes(1);
    const deleted = mockDeleteFile.mock.calls.map(([uri]) => uri);
    expect(deleted).toEqual(
      expect.arrayContaining([
        'file:///documents/models/',
        'file:///documents/react-native-executorch/',
      ]),
    );
  });

  it('removes the retained data exports before it deletes any persistent data', async () => {
    await wipeAllLocalData();

    expect(mockPurgeDsarTemporaryFiles).toHaveBeenCalledTimes(1);
    expect(mockPurgeDsarTemporaryFiles.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockEndSession.mock.invocationCallOrder[0]!,
    );
    expect(mockPurgeDsarTemporaryFiles.mock.invocationCallOrder[0]).toBeLessThan(
      mockExec.mock.invocationCallOrder[0]!,
    );
  });

  it('removes the retained data exports even when persistent deletion fails', async () => {
    mockExec.mockRejectedValueOnce(new Error('database unavailable'));

    await expect(wipeAllLocalData()).rejects.toThrow('database unavailable');

    expect(mockPurgeDsarTemporaryFiles).toHaveBeenCalledTimes(1);
  });

  it('removes the files kept for Local chats', async () => {
    await wipeAllLocalData();

    expect(mockDeleteFile.mock.calls.map(([uri]) => uri)).toContain(
      'file:///documents/chat-attachments/',
    );
  });

  it('waits for the viewing copies to be removed after the exports folder', async () => {
    const removal = deferred<void>();
    mockRemoveViewerFileCopies.mockImplementation(() => removal.promise);
    let finished = false;
    const wipe = wipeAllLocalData().then(() => {
      finished = true;
    });
    for (let turn = 0; turn < 50 && mockRemoveViewerFileCopies.mock.calls.length === 0; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    expect(mockRemoveViewerFileCopies).toHaveBeenCalledTimes(1);
    expect(finished).toBe(false);
    const exportsDeletion = mockDeleteFile.mock.calls.findIndex(
      ([uri]) => uri === 'file:///documents/exports/',
    );
    expect(mockDeleteFile.mock.invocationCallOrder[exportsDeletion]).toBeLessThan(
      mockRemoveViewerFileCopies.mock.invocationCallOrder[0]!,
    );

    removal.resolve(undefined);
    await wipe;
    expect(finished).toBe(true);
  });

  it('keeps best-effort cleanup failures from blocking the local wipe', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      mockSecureFetch.mockRejectedValue(new Error('network unavailable'));
      const resetIdentity = jest.fn();
      await wipeAllLocalData({ afterPersistentWipe: resetIdentity });
      expect(mockSecureFetch).toHaveBeenCalledTimes(4);
      expect(mockEndSession).toHaveBeenCalledTimes(1);
      expect(siriTokenDeletions()).toHaveLength(1);
      expect(mockClearMmkv).toHaveBeenCalledTimes(1);
      expect(resetIdentity).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it.each([
    ['the sign-out release fails', () => mockSecureFetch.mockRejectedValue(new Error('offline'))],
    ['there is no credential to release with', () => mockAuthToken.mockResolvedValue(null)],
    ['the release succeeds', () => undefined],
  ])(
    'retires the phone push token before erasing what a retry would need when %s',
    async (_label, arrange) => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      try {
        arrange();
        await wipeAllLocalData();
        expect(mockStopPushDelivery).toHaveBeenCalledTimes(1);
        expect(mockStopPushDelivery.mock.invocationCallOrder[0]).toBeGreaterThan(
          mockEndSession.mock.invocationCallOrder[0]!,
        );
        expect(mockStopPushDelivery.mock.invocationCallOrder[0]).toBeLessThan(
          mockClearMmkv.mock.invocationCallOrder[0]!,
        );
      } finally {
        warn.mockRestore();
      }
    },
  );

  it('does not let a push token retirement that never settles hold the wipe', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    try {
      mockStopPushDelivery.mockReturnValueOnce(new Promise(() => undefined));
      const wipe = wipeAllLocalData();
      for (let turn = 0; turn < 50 && mockStopPushDelivery.mock.calls.length === 0; turn += 1) {
        await Promise.resolve();
        await new Promise((resolve) => setImmediate(resolve));
      }
      expect(mockStopPushDelivery).toHaveBeenCalledTimes(1);
      expect(mockClearMmkv).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(5_000);
      await wipe;
      expect(mockClearMmkv).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
      warn.mockRestore();
    }
  });

  it('still wipes when the phone push token cannot be retired', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      mockStopPushDelivery.mockRejectedValueOnce(new Error('notifications unavailable'));
      await wipeAllLocalData();
      expect(mockClearMmkv).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it('still clears the local Siri token and wipes when no auth token is available', async () => {
    mockAuthToken.mockResolvedValue(null);
    await wipeAllLocalData();
    expect(mockSecureFetch).not.toHaveBeenCalled();
    expect(siriTokenDeletions()).toHaveLength(1);
    expect(mockEndSession).toHaveBeenCalledTimes(1);
    expect(mockClearMmkv).toHaveBeenCalledTimes(1);
  });

  it('propagates persistent deletion failure without clearing identity or reporting completion', async () => {
    mockExec.mockRejectedValueOnce(new Error('database unavailable'));
    const resetIdentity = jest.fn();
    await expect(wipeAllLocalData({ afterPersistentWipe: resetIdentity })).rejects.toThrow(
      'database unavailable',
    );
    expect(mockEndSession).toHaveBeenCalledTimes(1);
    expect(mockClearMmkv).not.toHaveBeenCalled();
    expect(resetIdentity).not.toHaveBeenCalled();
    expect(mockDeleteFile).not.toHaveBeenCalled();
  });

  it('stops before deleting data if sign-out unexpectedly rejects', async () => {
    const signOutAllAccounts = jest
      .spyOn(useAuthStore.getState(), 'signOutAllAccounts')
      .mockRejectedValueOnce(new Error('teardown failure'));
    try {
      await expect(wipeAllLocalData()).rejects.toThrow('teardown failure');
      expect(signOutAllAccounts).toHaveBeenCalledTimes(1);
      expect(mockExec).not.toHaveBeenCalled();
      expect(mockClearMmkv).not.toHaveBeenCalled();
      expect(mockDeleteFile).not.toHaveBeenCalled();
    } finally {
      signOutAllAccounts.mockRestore();
    }
  });

  it('does not repeat logout if resetting defaults fails after persistent deletion', async () => {
    await expect(
      wipeAllLocalData({
        afterPersistentWipe: async () => {
          throw new Error('reset failure');
        },
      }),
    ).rejects.toThrow('reset failure');
    expect(mockAuthToken).toHaveBeenCalledTimes(1);
    expect(mockEndSession).toHaveBeenCalledTimes(1);
    expect(mockClearMmkv).toHaveBeenCalledTimes(1);
    expect(mockDeleteFile).not.toHaveBeenCalled();
  });
});
