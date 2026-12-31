import React from 'react';
import { Alert, Modal } from 'react-native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

jest.mock('../global.css', () => ({}));
jest.mock('../app/error', () => ({ default: () => null }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const mockReloadApp = jest.fn<Promise<void>, [string]>();
jest.mock('expo', () => ({
  ...jest.requireActual('expo'),
  reloadAppAsync: (reason: string) => mockReloadApp(reason),
}));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-crypto', () => ({ getRandomBytes: jest.fn() }));
jest.mock('expo-linking', () => ({
  getLinkingURL: () => null,
  addEventListener: () => ({ remove: jest.fn() }),
  parse: jest.fn(),
}));
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@agiworkforce/utils/uuidv7', () => ({ setUuidV7RandomSource: jest.fn() }));
jest.mock('lucide-react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return new Proxy({}, { get: () => () => <View /> });
});

const mockRenderSlot = jest.fn(() => null);
jest.mock('expo-router', () => ({
  Slot: () => mockRenderSlot(),
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => false,
  }),
  useSegments: () => [],
}));

jest.mock('@clerk/expo', () => ({
  ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({ isLoaded: false }),
  // As clerk-js 6.39.0 is before it loads: it holds no client, and signing out resolves at once.
  getClerkInstance: () => ({ loaded: false, client: undefined, signOut: async () => undefined }),
}));
const mockKeychain = new Map<string, string>();
const mockDeleteKeychainItem = jest.fn(async (key: string) => void mockKeychain.delete(key));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockKeychain.get(key) ?? null,
  deleteItemAsync: (key: string) => mockDeleteKeychainItem(key),
}));
jest.mock('@clerk/expo/token-cache', () => ({ tokenCache: {} }));
jest.mock('../src/integrations/clerk', () => ({
  CLERK_LOAD_SETTLE_MS: 8_000,
  CLERK_NATIVE_AUTH_OPTIONS: {},
  CLERK_PUBLISHABLE_KEY: 'fixture-key',
  holdTokensUntilClerkAnswers: jest.fn(),
  setClerkTokenMinter: jest.fn(),
}));

const mockInitMmkv = jest.fn().mockResolvedValue(undefined);
jest.mock('../lib/mmkv', () => ({
  rehydrateWhenMmkvReady: jest.fn(),
  storage: { getString: jest.fn() },
  initMmkvEncryption: () => mockInitMmkv(),
}));
const mockRestoreLanguage = jest.fn<Promise<{ directionChanged: boolean }>, []>();
jest.mock('../src/i18n', () => ({ restoreStoredLanguage: () => mockRestoreLanguage() }));

const mockClearBiometricFlag = jest.fn().mockResolvedValue(undefined);
const mockHydrateBiometricFlag = jest.fn<Promise<void>, []>();
jest.mock('../lib/biometricFlagStore', () => ({
  clearBiometricFlag: () => mockClearBiometricFlag(),
  hydrateBiometricFlag: () => mockHydrateBiometricFlag(),
}));

const mockEnrolledLevel = jest.fn<Promise<number>, []>();
jest.mock('expo-local-authentication', () => ({
  getEnrolledLevelAsync: () => mockEnrolledLevel(),
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
}));
const mockWipeAllLocalData = jest.fn<
  Promise<void>,
  [{ afterPersistentWipe?: () => Promise<void> }]
>();
jest.mock('../services/dsarExport', () => ({
  wipeAllLocalData: (options: { afterPersistentWipe?: () => Promise<void> }) =>
    mockWipeAllLocalData(options),
}));
const mockResetLocalInMemoryState = jest.fn().mockResolvedValue(undefined);
jest.mock('../src/features/settings/data-controls/localDataSnapshot', () => ({
  resetLocalInMemoryState: () => mockResetLocalInMemoryState(),
}));

const mockGate = {
  isUnlocked: false,
  isCovered: false,
  isReady: true,
  authenticate: jest.fn().mockResolvedValue(false),
};
jest.mock('../src/features/auth/hooks/useBiometricGate', () => ({
  useBiometricGate: () => mockGate,
}));

const mockAuthState = {
  isLoading: false,
  isInitialized: false,
  initialize: jest.fn(),
  isClerkSignedIn: false,
  clerkUserId: null,
  isClerkLoaded: false,
  setClerkSignedIn: jest.fn(),
  setClerkUserId: jest.fn(),
  setClerkLoaded: jest.fn(),
};
jest.mock('../src/features/auth/store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: typeof mockAuthState) => unknown) => selector(mockAuthState),
    { getState: () => mockAuthState },
  ),
}));
jest.mock('../src/features/auth/store/termsAcceptanceStore', () => ({
  isTermsAnswerPending: jest.fn(() => false),
  useTermsAcceptanceStore: Object.assign(
    (selector: (state: { status: string; userId: null }) => unknown) =>
      selector({ status: 'unknown', userId: null }),
    { getState: () => ({ reset: jest.fn(), verify: jest.fn() }) },
  ),
}));
jest.mock('../src/features/waitlist/store', () => ({
  useWaitlistStore: Object.assign(
    (selector: (state: { setCloudAccess: jest.Mock }) => unknown) =>
      selector({ setCloudAccess: jest.fn() }),
    { getState: () => ({ setCloudAccess: jest.fn(), cloudUnlocked: false }) },
  ),
}));
jest.mock('../src/features/billing/store', () => ({
  useTierStore: Object.assign(
    (selector: (state: { refreshTier: jest.Mock }) => unknown) =>
      selector({ refreshTier: jest.fn().mockResolvedValue(false) }),
    { getState: () => ({ tier: 'free' }) },
  ),
}));
jest.mock('../src/features/chat/store/appModeStore', () => ({
  useChatAppModeStore: (selector: (state: { appMode: 'local' }) => unknown) =>
    selector({ appMode: 'local' }),
}));
jest.mock('../src/features/chat/store/cloudModeDoor', () => ({
  installCloudModeDoor: jest.fn(),
}));
jest.mock('../stores/settings/localSettingsStore', () => ({
  useLocalSettingsStore: (selector: (state: Record<string, string>) => unknown) =>
    selector({ themeMode: 'dark', accentColor: 'neutral' }),
}));
jest.mock('../stores/settings/cloudSettingsStore', () => ({
  useCloudSettingsStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ themeMode: 'dark', accentColor: 'neutral', notificationsEnabled: false }),
}));
jest.mock('../stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: { backgroundFetchEnabled: boolean }) => unknown) =>
    selector({ backgroundFetchEnabled: false }),
}));
jest.mock('../src/features/rollout', () => ({
  refreshRolloutRings: jest.fn(),
  useRolloutStore: { getState: () => ({ clear: jest.fn() }) },
}));

const mockInvalidateCloudAccount = jest.fn();
let mockOwnerId: string | null = null;
const mockActivateCloudAccount = jest.fn();
jest.mock('../src/features/auth/services/cloudAccountSession', () => ({
  activateCloudAccount: (ownerId: string) => mockActivateCloudAccount(ownerId),
  hasCloudAccountOwner: jest.fn(() => false),
  invalidateCloudAccount: () => mockInvalidateCloudAccount(),
  recordedCloudAccountOwnerId: () => mockOwnerId,
}));
const mockClearUnsentCloudWork = jest.fn();
jest.mock('../src/features/auth/services/cloudAccountTeardown', () => ({
  clearLocalCloudAccountState: jest.fn(),
  clearUnsentCloudWork: () => mockClearUnsentCloudWork(),
}));
jest.mock('../src/features/auth/services/endedSession', () => ({
  isSignInOwedForEndedSession: jest.fn(() => false),
  oweSignInForEndedSession: jest.fn(),
  settleSignInForEndedSession: jest.fn(),
}));
jest.mock('../src/features/auth/hooks/usePushTokenAccountRegistration', () => ({
  usePushTokenAccountRegistration: jest.fn(),
}));
jest.mock('../src/features/auth/components/AccountSecurityVerificationPrompt', () => ({
  AccountSecurityVerificationPrompt: () => null,
}));
jest.mock('../src/features/auth/services/postAuthIntent', () => ({
  beginCloudPostAuthIntent: jest.fn(),
  clearPendingIntentLink: jest.fn(),
  clearPostAuthIntent: jest.fn(),
  consumePendingIntentLink: jest.fn(),
  consumePostAuthDestination: jest.fn(),
  stagePendingIntentLink: jest.fn(),
}));
jest.mock('../src/features/auth/actions/postAuthIntent', () => ({
  completePendingPostAuthIntentForLoadedSession: jest.fn(),
}));
jest.mock('../src/features/auth/services/ageGate', () => ({ isAgeGateConfirmed: jest.fn() }));
jest.mock('../src/features/auth/services/rootRouting', () => ({
  CLOUD_SIGN_IN_RETURN_PATH: '/',
  resolveRootRedirect: jest.fn(() => null),
}));
jest.mock('../src/features/auth/services/accountAddition', () => ({
  isCloudAccountAdditionOpenFor: jest.fn(() => false),
}));
jest.mock('../src/features/age-assurance/appTransaction', () => ({
  registerAppTransactionForAccount: jest.fn(),
}));
jest.mock('../src/features/share-preview/iosShareInbox', () => ({
  subscribeToIOSShareInbox: jest.fn(),
}));
jest.mock('../src/features/share-preview/sharedAttachments', () => ({
  parseSharedFilesParam: jest.fn(),
  stagedIntentFileUri: jest.fn(),
  stageSharedFileAttachments: jest.fn(),
}));
jest.mock('../src/features/edge-cases/components/OfflineBanner', () => ({
  OfflineBanner: () => null,
}));
jest.mock('../src/features/edge-cases/components/CloudSyncErrorNotice', () => ({
  CloudSyncErrorNotice: () => null,
}));
jest.mock('../src/shared/components/Toast', () => ({ ToastHost: () => null }));
jest.mock('../src/shared/components/TextScaleBoundary', () => ({
  TextScaleBoundary: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../src/shared/hooks/useLaunchSplash', () => ({
  holdLaunchSplash: jest.fn(),
  useLaunchSplashRelease: jest.fn(),
}));
jest.mock('../src/features/model-picker/useLocalModelMemoryRelease', () => ({
  useLocalModelMemoryRelease: jest.fn(),
}));
jest.mock('../src/integrations/universalLinks', () => ({
  isAgiWorkforceUniversalLinkHost: jest.fn(() => false),
}));
jest.mock('../src/lib/Capabilities', () => ({
  CapabilityProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../src/features/chat/actions/resumeGeneratedMedia', () => ({
  resumeGeneratedMedia: jest.fn(),
}));
jest.mock('../services/cloudSyncEngine', () => ({
  startCloudSyncLoop: jest.fn(),
  stopCloudSyncLoop: jest.fn(),
  syncNow: jest.fn(),
}));
const mockClearAuthSession = jest.fn().mockResolvedValue({ restartNeeded: false });
jest.mock('../services/authSession', () => ({
  clearAuthSession: () => mockClearAuthSession(),
}));
jest.mock('../services/notifications', () => ({
  setupNotificationListeners: jest.fn(),
  handleInitialNotification: jest.fn().mockResolvedValue(undefined),
  setNavigatorReady: jest.fn(),
  setPushTypeReceivedListener: jest.fn(),
  setSignedIn: jest.fn(),
}));
jest.mock('../services/backgroundFetch', () => ({
  registerBackgroundFetch: jest.fn(),
  unregisterBackgroundFetch: jest.fn(),
}));

const mockPurgeDsarTemporaryFiles = jest.fn();
jest.mock('../services/dsarTemporaryFile', () => ({
  purgeDsarTemporaryFiles: () => mockPurgeDsarTemporaryFiles(),
}));

import RootLayout from '../app/_layout';

async function renderRootLayout() {
  render(<RootLayout />);
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  mockInitMmkv.mockReset().mockResolvedValue(undefined);
  mockHydrateBiometricFlag.mockReset().mockResolvedValue(undefined);
  mockRestoreLanguage.mockReset().mockResolvedValue({ directionChanged: false });
  mockReloadApp.mockReset().mockResolvedValue(undefined);
  mockPurgeDsarTemporaryFiles.mockReset().mockResolvedValue(undefined);
});

const mockLoadSessionRecord = jest.fn(async () => undefined);
jest.mock('@/src/features/auth/services/clerkSessionRecord', () => ({
  ...jest.requireActual('@/src/features/auth/services/clerkSessionRecord'),
  loadClerkSessionRecord: () => mockLoadSessionRecord(),
}));
jest.mock('@/src/features/auth/services/reinstallReset', () => ({
  forgetKeychainAfterReinstall: jest.fn().mockResolvedValue(false),
}));

describe('RootLayout start-up export sweep', () => {
  it('removes data exports a killed process left in the cache, even while the app is locked', async () => {
    mockGate.isUnlocked = false;

    await renderRootLayout();

    expect(mockPurgeDsarTemporaryFiles).toHaveBeenCalledTimes(1);
  });

  it('keeps starting when the sweep fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockPurgeDsarTemporaryFiles.mockRejectedValue(new Error('disk unavailable'));
    try {
      await renderRootLayout();
      await act(async () => {
        await Promise.resolve();
      });

      expect(warn).toHaveBeenCalledWith(
        '[RootLayout] Leftover data export cleanup failed:',
        expect.any(Error),
      );
      expect(screen.getByTestId('app-lock-overlay')).toBeTruthy();
    } finally {
      warn.mockRestore();
    }
  });
});

describe('RootLayout app lock at cold launch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGate.isUnlocked = false;
    mockGate.isCovered = false;
    mockGate.isReady = true;
    mockAuthState.isInitialized = false;
    mockAuthState.isLoading = false;
    mockGate.authenticate.mockResolvedValue(false);
  });

  it('clears the keychain an earlier install left before it reads the App Lock setting', async () => {
    const order: string[] = [];
    const reinstallReset = jest.requireMock('@/src/features/auth/services/reinstallReset') as {
      forgetKeychainAfterReinstall: jest.Mock;
    };
    reinstallReset.forgetKeychainAfterReinstall.mockImplementation(async () => {
      order.push('keychain reset');
      return true;
    });
    mockHydrateBiometricFlag.mockImplementation(async () => {
      order.push('app lock read');
    });

    await renderRootLayout();

    expect(order).toEqual(['keychain reset', 'app lock read']);
  });

  it('knows which sessions this phone logged out of before anything else can start', async () => {
    let finish!: () => void;
    mockLoadSessionRecord.mockImplementationOnce(
      () => new Promise<undefined>((resolve) => (finish = () => resolve(undefined))),
    );

    await renderRootLayout();
    expect(mockHydrateBiometricFlag).not.toHaveBeenCalled();
    expect(mockRestoreLanguage).not.toHaveBeenCalled();

    await act(async () => finish());
    expect(mockHydrateBiometricFlag).toHaveBeenCalledTimes(1);
  });

  it('shows the lock overlay, not only a spinner, while the gate is locked before initialize', async () => {
    await renderRootLayout();

    expect(screen.getByTestId('app-lock-overlay')).toBeTruthy();
    expect(screen.getByTestId('app-lock-unlock')).toBeTruthy();
    expect(screen.getByTestId('app-lock-reset')).toBeTruthy();
    expect(screen.UNSAFE_getByType(Modal).props.visible).toBe(true);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(mockAuthState.initialize).not.toHaveBeenCalled();
  });

  it('asks for biometrics again when Unlock is pressed after a cancelled prompt', async () => {
    await renderRootLayout();

    fireEvent.press(screen.getByTestId('app-lock-unlock'));
    fireEvent.press(screen.getByTestId('app-lock-unlock'));

    expect(mockGate.authenticate).toHaveBeenCalledTimes(2);
  });

  it('keeps the spinner for the unlocked, still-initializing state', async () => {
    mockGate.isUnlocked = true;

    await renderRootLayout();

    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByTestId('app-lock-overlay')).toBeNull();
    expect(mockAuthState.initialize).toHaveBeenCalledTimes(1);
  });

  it('keeps the spinner until the gate has read the lock setting', async () => {
    mockGate.isReady = false;

    await renderRootLayout();

    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByTestId('app-lock-overlay')).toBeNull();
  });
});

type AlertButtons = Parameters<typeof Alert.alert>[2];

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
  });
}

async function pressAlertButton(alert: jest.SpyInstance, title: string, text: string) {
  const call = alert.mock.calls.find(([shown]) => shown === title);
  expect(call).toBeDefined();
  const button = ((call?.[2] ?? []) as NonNullable<AlertButtons>).find(
    (candidate) => candidate.text === text,
  );
  expect(button).toBeDefined();
  await act(async () => {
    button?.onPress?.();
  });
  await settle();
}

describe('RootLayout app lock reset', () => {
  let alert: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockGate.isUnlocked = false;
    mockGate.isCovered = false;
    mockGate.isReady = true;
    mockAuthState.isInitialized = false;
    mockAuthState.isLoading = false;
    mockEnrolledLevel.mockResolvedValue(1);
    mockWipeAllLocalData.mockImplementation(async (options) => {
      await options.afterPersistentWipe?.();
    });
    alert = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
  });

  afterEach(() => alert.mockRestore());

  async function pressReset() {
    await act(async () => {
      fireEvent.press(within(screen.getByTestId('app-lock-in-app')).getByTestId('app-lock-reset'));
    });
    await settle();
  }

  it('reset with a device lock set erases Local data before App Lock turns off', async () => {
    await renderRootLayout();
    expect(mockRenderSlot).not.toHaveBeenCalled();
    await pressReset();

    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0]?.[0]).toBe('Erase AGI data on this device?');
    expect(alert.mock.calls[0]?.[1]).toMatch(
      /Local chats, memory, settings and models are deleted and you['’]re signed out\. Cloud chats stay in your account\./,
    );
    expect(mockWipeAllLocalData).not.toHaveBeenCalled();
    expect(mockClearBiometricFlag).not.toHaveBeenCalled();

    await pressAlertButton(alert, 'Erase AGI data on this device?', 'Erase and reset');

    expect(mockWipeAllLocalData).toHaveBeenCalledTimes(1);
    expect(mockResetLocalInMemoryState).toHaveBeenCalledTimes(1);
    expect(mockReloadApp).toHaveBeenCalledTimes(1);
  });

  it('reset over the open app erases Local data and restarts the app', async () => {
    mockAuthState.isInitialized = true;
    await renderRootLayout();
    expect(mockRenderSlot).toHaveBeenCalled();
    expect(
      within(screen.getByTestId('app-lock-in-app')).getByTestId('app-lock-overlay'),
    ).toBeOnTheScreen();

    await pressReset();
    await pressAlertButton(alert, 'Erase AGI data on this device?', 'Erase and reset');

    expect(mockWipeAllLocalData).toHaveBeenCalledTimes(1);
    expect(mockReloadApp).toHaveBeenCalledTimes(1);
  });

  it('treats an unreadable device lock as set, so the reset still erases', async () => {
    mockEnrolledLevel.mockRejectedValue(new Error('LocalAuthentication unavailable'));
    await renderRootLayout();
    await pressReset();

    expect(alert.mock.calls[0]?.[0]).toBe('Erase AGI data on this device?');
  });

  it('keeps App Lock on when the erase fails', async () => {
    mockWipeAllLocalData.mockRejectedValue(new Error('The database is busy'));
    await renderRootLayout();
    await pressReset();
    await pressAlertButton(alert, 'Erase AGI data on this device?', 'Erase and reset');

    expect(mockResetLocalInMemoryState).not.toHaveBeenCalled();
    expect(mockClearBiometricFlag).not.toHaveBeenCalled();
    expect(mockReloadApp).not.toHaveBeenCalled();
    expect(alert).toHaveBeenLastCalledWith(
      'Local data was not erased',
      'App Lock is still on. Try again.',
    );
    expect(screen.getByTestId('app-lock-overlay')).toBeOnTheScreen();
  });

  it('restarts instead of claiming the lock is on when the erase fails after clearing it', async () => {
    mockWipeAllLocalData.mockImplementation(async (options) => {
      await options.afterPersistentWipe?.();
      throw new Error('The model folder could not be removed');
    });
    await renderRootLayout();
    await pressReset();
    await pressAlertButton(alert, 'Erase AGI data on this device?', 'Erase and reset');

    expect(mockResetLocalInMemoryState).toHaveBeenCalledTimes(1);
    expect(mockReloadApp).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalledWith('Local data was not erased', expect.any(String));
  });

  it('runs one erase when the confirmation is pressed twice', async () => {
    let finishWipe!: () => void;
    mockWipeAllLocalData.mockImplementation(
      () => new Promise<void>((resolve) => (finishWipe = resolve)),
    );
    await renderRootLayout();
    await pressReset();
    await pressAlertButton(alert, 'Erase AGI data on this device?', 'Erase and reset');
    await pressAlertButton(alert, 'Erase AGI data on this device?', 'Erase and reset');

    expect(mockWipeAllLocalData).toHaveBeenCalledTimes(1);
    await act(async () => finishWipe());
  });

  it('keeps App Lock and the unsent work, and says so, when the account could not be signed out', async () => {
    mockEnrolledLevel.mockResolvedValue(0);
    mockOwnerId = 'account-a';
    mockClearAuthSession.mockRejectedValueOnce(
      Object.assign(new Error('Network request failed'), { code: 'network_error' }),
    );
    await renderRootLayout();
    await pressReset();
    await pressAlertButton(alert, 'Reset app lock and sign out?', 'Reset and sign out');

    expect(mockClearBiometricFlag).not.toHaveBeenCalled();
    expect(mockClearUnsentCloudWork).not.toHaveBeenCalled();
    expect(mockInvalidateCloudAccount).not.toHaveBeenCalled();
    expect(alert).toHaveBeenLastCalledWith(
      'App lock was not reset',
      'Could not reach the server. Check your connection and try again.',
    );
    mockOwnerId = null;
  });

  describe('at a cold start, before the identity SDK has loaded', () => {
    const TOKEN = '__clerk_client_jwt';

    beforeEach(() => {
      mockEnrolledLevel.mockResolvedValue(0);
      mockKeychain.set(TOKEN, 'stored-sign-in');
      mockClearAuthSession.mockImplementationOnce(() =>
        jest
          .requireActual<typeof import('../services/authSession')>('../services/authSession')
          .clearAuthSession(),
      );
    });

    it('takes the stored sign-in away before the lock opens, then starts the app fresh', async () => {
      const lockClearedWith: (string | undefined)[] = [];
      mockClearBiometricFlag.mockImplementationOnce(async () => {
        lockClearedWith.push(mockKeychain.get(TOKEN));
      });
      await renderRootLayout();
      await pressReset();
      await pressAlertButton(alert, 'Reset app lock and sign out?', 'Reset and sign out');
      await settle();
      await settle();
      await settle();

      expect(lockClearedWith).toEqual([undefined]);
      expect(mockReloadApp).toHaveBeenCalledTimes(1);
    });

    it('keeps the lock while the stored sign-in cannot be removed', async () => {
      mockDeleteKeychainItem.mockRejectedValueOnce(new Error('keychain busy'));
      await renderRootLayout();
      await pressReset();
      await pressAlertButton(alert, 'Reset app lock and sign out?', 'Reset and sign out');

      expect(mockKeychain.get(TOKEN)).toBe('stored-sign-in');
      expect(mockClearBiometricFlag).not.toHaveBeenCalled();
      expect(alert).toHaveBeenLastCalledWith('App lock was not reset', expect.any(String));
    });
  });

  it('reset with no device lock set keeps Local chats', async () => {
    mockEnrolledLevel.mockResolvedValue(0);
    await renderRootLayout();
    await pressReset();

    expect(alert.mock.calls[0]?.[0]).toBe('Reset app lock and sign out?');
    expect(alert.mock.calls[0]?.[1]).toMatch(
      /This turns off App Lock and signs you out\. Local chats stay on this device\./,
    );

    await pressAlertButton(alert, 'Reset app lock and sign out?', 'Reset and sign out');

    expect(mockClearAuthSession).toHaveBeenCalledTimes(1);
    expect(mockClearUnsentCloudWork).toHaveBeenCalledTimes(1);
    expect(mockClearBiometricFlag).toHaveBeenCalledTimes(1);
    expect(mockWipeAllLocalData).not.toHaveBeenCalled();
  });
});

describe('RootLayout cold startup recovery', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockRenderSlot.mockClear();
    mockGate.isReady = true;
    mockGate.isUnlocked = true;
    mockGate.isCovered = false;
    mockAuthState.isInitialized = true;
    mockAuthState.isLoading = false;
  });

  afterEach(() => jest.useRealTimers());

  async function waitForStartupDeadline() {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000);
    });
  }

  it.each([
    {
      stage: 'encrypted storage',
      stall: () => mockInitMmkv.mockImplementation(() => new Promise(() => {})),
      // The App Lock flag is read only after storage opens and the keychain left
      // by an earlier install is cleared, so a storage stall never reaches it.
      appLockReads: 0,
    },
    {
      stage: 'stored language',
      stall: () => mockRestoreLanguage.mockImplementation(() => new Promise(() => {})),
      appLockReads: 1,
    },
    {
      stage: 'the app lock setting',
      stall: () => {
        mockGate.isReady = false;
        mockGate.isUnlocked = false;
        mockHydrateBiometricFlag.mockImplementation(() => new Promise(() => {}));
      },
      appLockReads: 1,
    },
  ])('offers a restart when $stage never finishes loading', async ({ stall, appLockReads }) => {
    stall();
    await renderRootLayout();
    expect(screen.getByRole('progressbar')).toBeOnTheScreen();

    await waitForStartupDeadline();
    expect(screen.getByText('The app is taking longer to open')).toBeOnTheScreen();
    expect(mockRenderSlot).not.toHaveBeenCalled();

    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockReloadApp).toHaveBeenCalledTimes(1);
    expect(mockInitMmkv).toHaveBeenCalledTimes(1);
    expect(mockHydrateBiometricFlag).toHaveBeenCalledTimes(appLockReads);
    expect(screen.getByRole('button', { name: 'Restarting' })).toBeDisabled();

    fireEvent.press(screen.getByRole('button', { name: 'Restarting' }));
    expect(mockReloadApp).toHaveBeenCalledTimes(1);
  });

  it('lets a late encrypted store open the app if a restart was not requested', async () => {
    let finishStorage!: () => void;
    mockInitMmkv.mockReturnValueOnce(new Promise<void>((resolve) => (finishStorage = resolve)));
    await renderRootLayout();
    await waitForStartupDeadline();
    expect(screen.getByText('The app is taking longer to open')).toBeOnTheScreen();

    await act(async () => finishStorage());

    expect(mockRenderSlot).toHaveBeenCalled();
    expect(screen.queryByText('The app is taking longer to open')).not.toBeOnTheScreen();
    expect(mockReloadApp).not.toHaveBeenCalled();
  });

  it('keeps startup gated while restarting even if encrypted storage becomes ready', async () => {
    let finishStorage!: () => void;
    let failRestart!: (reason: Error) => void;
    mockInitMmkv.mockReturnValueOnce(new Promise<void>((resolve) => (finishStorage = resolve)));
    mockReloadApp.mockReturnValueOnce(new Promise<void>((_, reject) => (failRestart = reject)));
    await renderRootLayout();
    await waitForStartupDeadline();

    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => finishStorage());

    expect(mockRenderSlot).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Restarting' })).toBeDisabled();

    await act(async () => failRestart(new Error('The native restart did not start')));
    expect(mockRenderSlot).toHaveBeenCalled();
  });

  it('retries an actual encrypted storage failure without restarting the app', async () => {
    mockInitMmkv.mockRejectedValueOnce(new Error('The keystore is unavailable'));
    await renderRootLayout();

    expect(screen.getByText('Secure storage unavailable')).toBeOnTheScreen();
    expect(mockRenderSlot).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    });

    expect(mockInitMmkv).toHaveBeenCalledTimes(2);
    expect(mockReloadApp).not.toHaveBeenCalled();
    expect(mockRenderSlot).toHaveBeenCalled();
  });

  it('keeps the original app lock when only a person can unlock it', async () => {
    mockGate.isUnlocked = false;
    mockAuthState.isInitialized = false;
    await renderRootLayout();
    await waitForStartupDeadline();

    expect(screen.getByTestId('app-lock-overlay')).toBeOnTheScreen();
    expect(screen.queryByText('The app is taking longer to open')).not.toBeOnTheScreen();
    expect(mockRenderSlot).not.toHaveBeenCalled();
  });
});
