const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 'AfterFirstUnlockThisDeviceOnly';

jest.mock('expo-secure-store', () => ({
  __esModule: true,
  setItemAsync: jest.fn<Promise<void>, [string, string, object?]>(),
  getItemAsync: jest.fn<Promise<string | null>, [string]>(),
  deleteItemAsync: jest.fn<Promise<void>, [string]>(),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'AfterFirstUnlockThisDeviceOnly',
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const _SecureStoreMock = require('expo-secure-store') as {
  setItemAsync: jest.Mock;
  getItemAsync: jest.Mock;
  deleteItemAsync: jest.Mock;
};
const mockSetItemAsync = _SecureStoreMock.setItemAsync;
const mockGetItemAsync = _SecureStoreMock.getItemAsync;
const mockDeleteItemAsync = _SecureStoreMock.deleteItemAsync;

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const _cloudAuthMock = require('../services/authSession') as {
  getAuthToken: jest.Mock;
};
const mockEndClerkSessions = jest.fn();
const mockForgetClerkSessions = jest.fn(async (..._args: unknown[]) => undefined);

jest.mock('../services/endClerkSession', () => ({
  ...jest.requireActual('../services/endClerkSession'),
  endClerkSessions: (...args: unknown[]) => mockEndClerkSessions(...args),
  forgetClerkSessions: (...args: unknown[]) => mockForgetClerkSessions(...args),
}));
jest.mock('../src/integrations/clerk', () => ({
  ...jest.requireActual('../src/integrations/clerk'),
  getClerkSurfaceToken: async () => 'captured-surface-proof',
}));

const mockSession = { id: 'session-123' };
const mockDeviceClerk = { session: mockSession, client: { signedInSessions: [mockSession] } };

jest.mock('../src/features/accounts/deviceAccounts', () => ({
  getDeviceAccountsClerk: () => mockDeviceClerk,
  activeDeviceSessionId: () => mockSession.id,
  readDeviceAccounts: () => ({ multiSession: false, accounts: [] }),
  planSignOutHandover: () => null,
  deviceAccountErrorMessage: () => 'Could not log out of this account. Try again.',
  DeviceAccountError: class DeviceAccountError extends Error {},
}));
const mockGetAuthToken = _cloudAuthMock.getAuthToken;

jest.mock('../stores/settings/settingsSyncStateStore', () => ({
  useSettingsSyncStateStore: {
    getState: jest.fn(),
  },
}));

jest.mock('../stores/settingsStore', () => ({
  useSettingsStore: {
    getState: jest.fn(),
    setState: jest.fn(),
  },
}));

jest.mock('../stores/settings/cloudSettingsStore', () => ({
  useCloudSettingsStore: {
    getState: jest.fn(),
    setState: jest.fn(),
    getInitialState: jest.requireActual('../stores/settings/cloudSettingsStore')
      .useCloudSettingsStore.getInitialState,
  },
}));

jest.mock('../src/features/billing/store', () => ({
  useTierStore: {
    getState: jest.fn(),
  },
}));

jest.mock('../src/features/artifacts/store', () => ({
  useArtifactStore: {
    getState: jest.fn(),
  },
  clearAccountScopedArtifactState: jest.fn(),
  clearUnsentArtifactWork: jest.fn(),
}));

jest.mock('../src/features/chat/store/appModeStore', () => ({
  useChatAppModeStore: {
    getState: () => ({ appMode: 'cloud' }),
    setState: jest.fn(),
  },
}));

jest.mock('../src/features/auth/services/signOutPushTokenCleanup', () => ({
  releasePushDeviceRegistration: jest.fn(),
}));

jest.mock('../src/features/siri/askIntentToken', () => ({
  captureAskIntentForSignOut: jest.fn(() => ({ hadToken: false })),
  restoreAskIntentAfterCapture: jest.fn(),
  revokeAskIntentForSignOut: jest.fn(),
}));

jest.mock('../src/features/auth/services/cloudAccountSession', () => ({
  invalidateCloudAccount: jest.fn(),
  recordedCloudAccountOwnerId: jest.fn(() => null),
}));

jest.mock('../services/cloudSyncEngine', () => ({
  stopCloudSyncLoop: jest.fn(),
}));

jest.mock('../stores/chat/cloudSyncStateStore', () => ({
  useCloudSyncStateStore: {
    getState: jest.fn(() => ({ reset: jest.fn() })),
  },
}));

jest.mock('../stores/chat/chatCloudMessageStore', () => ({
  useChatCloudMessageStore: {
    getState: jest.fn(() => ({ conversations: [], clearCloudData: jest.fn() })),
  },
}));

jest.mock('../stores/chat/chatExecutionStore', () => ({
  clearCloudExecutionState: jest.fn(),
}));

jest.mock('../src/features/chat/actions/runImageGenerationTurn', () => ({
  clearCloudImageGenerationState: jest.fn(),
}));

jest.mock('../src/features/chat/actions/runVideoGenerationTurn', () => ({
  clearCloudVideoGenerationState: jest.fn(),
}));

jest.mock('../stores/chat/chatMessageStore', () => ({
  clearCloudConversationPagination: jest.fn(),
  useChatMessageStore: {
    getState: jest.fn(() => ({ clearCloudConversationSelection: jest.fn() })),
  },
}));

jest.mock('../src/features/model-picker/store', () => ({
  useModelStore: {
    getState: jest.fn(() => ({ selectedModel: 'local-model', setModel: jest.fn() })),
  },
}));

jest.mock('../services/offlineQueue', () => ({
  clearAccountScopedOfflineQueue: jest.fn(),
}));

jest.mock('../src/features/chat/draftStore', () => ({
  clearAccountScopedDrafts: jest.fn(),
}));

jest.mock('../stores/memory/cloudMemoryStore', () => ({
  useCloudMemoryStore: {
    getState: jest.fn(() => ({ clearCloudMemoryData: jest.fn() })),
  },
}));

jest.mock('../stores/memory/memorySyncStateStore', () => ({
  useMemorySyncStateStore: {
    getState: jest.fn(() => ({ resetMemorySync: jest.fn() })),
  },
}));

jest.mock('../stores/projects/cloudProjectStore', () => ({
  useCloudProjectStore: {
    getState: jest.fn(() => ({ projects: [], clearCloudProjectData: jest.fn() })),
  },
}));

jest.mock('../stores/projects/projectSyncStateStore', () => ({
  useProjectSyncStateStore: {
    getState: jest.fn(() => ({ resetProjectSync: jest.fn() })),
  },
}));

jest.mock('../stores/agentControlStore', () => ({
  useAgentControlStore: {
    getState: jest.fn(() => ({ clearCloudOverrides: jest.fn() })),
  },
}));

jest.mock('../src/features/schedules/store', () => ({
  useScheduleStore: {
    getState: jest.fn(() => ({ clearAccountSchedules: jest.fn() })),
  },
}));

jest.mock('../services/api', () => ({
  resetApiAccountState: jest.fn(),
}));

jest.mock('../services/notifications', () => ({
  notificationCenterStore: { clear: jest.fn() },
  clearDeliveredNotifications: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../services/backgroundFetch', () => ({
  resetBackgroundFetchAccountState: jest.fn(),
}));

jest.mock('../stores/chat/chatViewStore', () => ({
  useChatViewStore: {
    getState: jest.fn(() => ({ clearCloudSearchState: jest.fn() })),
  },
}));

jest.mock('../src/features/waitlist/store', () => ({
  useWaitlistStore: {
    getState: jest.fn(() => ({ clear: jest.fn() })),
  },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const _settingsSyncMock = require('../stores/settings/settingsSyncStateStore') as {
  useSettingsSyncStateStore: { getState: jest.Mock };
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const _settingsMock = require('../stores/settingsStore') as {
  useSettingsStore: { getState: jest.Mock; setState: jest.Mock };
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const _cloudSettingsMock = require('../stores/settings/cloudSettingsStore') as {
  useCloudSettingsStore: { getState: jest.Mock; setState: jest.Mock };
};
const mockResetSettingsSync = jest.fn();
const mockCloudSettingsSetState = _cloudSettingsMock.useCloudSettingsStore.setState as jest.Mock;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const _tierMock = require('../src/features/billing/store') as {
  useTierStore: { getState: jest.Mock };
};
const mockClearAccountEntitlements = jest.fn();

// eslint-disable-next-line @typescript-eslint/no-require-imports
const _artifactMock = require('../src/features/artifacts/store') as {
  useArtifactStore: { getState: jest.Mock };
  clearAccountScopedArtifactState: jest.Mock;
};
const mockClearCloudArtifacts = _artifactMock.clearAccountScopedArtifactState;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const _appModeMock = require('../src/features/chat/store/appModeStore') as {
  useChatAppModeStore: { setState: jest.Mock };
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const _pushTokenCleanupMock = require('../src/features/auth/services/signOutPushTokenCleanup') as {
  releasePushDeviceRegistration: jest.Mock;
};

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb) => cb()),
  rehydrateWhenMmkvReady: jest.fn((store, _name) => {
    if (store && store.persist && typeof store.persist.rehydrate === 'function')
      store.persist.rehydrate();
  }),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

import { useAuthStore } from '../src/features/auth/store';
import { act } from '@testing-library/react-native';
import { FEATURES } from '../lib/v1FeatureFlags';
import { revokeAskIntentForSignOut } from '../src/features/siri/askIntentToken';

function getState() {
  return useAuthStore.getState();
}

function resetAuthStore() {
  useAuthStore.setState({
    isLoading: true,
    isInitialized: false,
    isClerkSignedIn: false,
    clerkUserId: null,
  });
}

/** Our own server is told in the background: a log out does not wait for it. */
async function signOutAndTellServer() {
  await act(async () => {
    await getState().signOut();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('authStore, secure storage persistence', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetAuthStore();

    mockEndClerkSessions.mockResolvedValue(null);
    mockGetAuthToken.mockResolvedValue('captured-clerk-jwt');
    _pushTokenCleanupMock.releasePushDeviceRegistration.mockResolvedValue(undefined);

    mockSetItemAsync.mockResolvedValue(undefined);
    mockGetItemAsync.mockResolvedValue(null);
    mockDeleteItemAsync.mockResolvedValue(undefined);

    _settingsSyncMock.useSettingsSyncStateStore.getState.mockReturnValue({
      resetSettingsSync: mockResetSettingsSync,
    });
    _settingsMock.useSettingsStore.getState.mockReturnValue({});
    _tierMock.useTierStore.getState.mockReturnValue({
      clearAccountEntitlements: mockClearAccountEntitlements,
    });
    _artifactMock.useArtifactStore.getState.mockReturnValue({
      clearCloudArtifacts: mockClearCloudArtifacts,
    });
  });

  it('keeps the signed-in account and rejects when its session could not be ended', async () => {
    mockEndClerkSessions.mockRejectedValue(new Error('Network error'));

    useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: 'user-123' });

    await act(async () => {
      await expect(getState().signOut()).rejects.toThrow('Could not log out of this account.');
    });

    expect(getState().isClerkSignedIn).toBe(true);
    expect(getState().clerkUserId).toBe('user-123');
    expect(mockClearCloudArtifacts).not.toHaveBeenCalled();
    expect(mockForgetClerkSessions).not.toHaveBeenCalled();
  });

  it('signOut resets settings sync cursor and clears personalization (account-B isolation)', async () => {
    useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: 'user-123' });

    await act(async () => {
      await getState().signOut();
    });

    expect(mockResetSettingsSync).toHaveBeenCalledTimes(1);

    expect(mockCloudSettingsSetState).toHaveBeenCalledWith(
      expect.objectContaining({
        personalization: expect.objectContaining({
          fullName: '',
          nickname: '',
          occupation: '',
          instructions: '',
          style: 'default',
          warmth: 50,
          enthusiasm: 50,
          headersLists: 50,
          emoji: 50,
        }),
        memoryEnabled: false,
        includeSensitiveTopics: false,
        settingsUpdatedAt: null,
      }),
    );
  });

  it('signOut clears every cached account entitlement (no stale plan/tool grants)', async () => {
    useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: 'user-123' });

    await act(async () => {
      await getState().signOut();
    });

    expect(mockClearAccountEntitlements).toHaveBeenCalledTimes(1);
  });

  it('signOut atomically returns the persisted app mode to Local', async () => {
    useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: 'user-123' });

    await act(async () => {
      await getState().signOut();
    });

    expect(_appModeMock.useChatAppModeStore.setState).toHaveBeenCalledWith({ appMode: 'local' });
  });

  it('leaves the account on screen until its session is over', async () => {
    let resolveExternalSignOut: ((client: null) => void) | undefined;
    mockEndClerkSessions.mockReturnValue(
      new Promise<null>((resolve) => {
        resolveExternalSignOut = resolve;
      }),
    );
    useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: 'user-123' });

    const pendingSignOut = getState().signOut();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(mockEndClerkSessions).toHaveBeenCalledTimes(1);
    expect(getState().isClerkSignedIn).toBe(true);
    expect(_appModeMock.useChatAppModeStore.setState).not.toHaveBeenCalled();

    resolveExternalSignOut?.(null);
    await act(async () => {
      await pendingSignOut;
    });
    expect(getState().isClerkSignedIn).toBe(false);
    expect(_appModeMock.useChatAppModeStore.setState).toHaveBeenCalledWith({ appMode: 'local' });
  });

  it('signOut clears cloud artifacts (account-B isolation)', async () => {
    useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: 'user-123' });

    await act(async () => {
      await getState().signOut();
    });

    expect(mockClearCloudArtifacts).toHaveBeenCalledTimes(1);
  });

  it('signOut unregisters the device push token (account-B push-notification isolation)', async () => {
    useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: 'user-123' });

    await signOutAndTellServer();

    expect(_pushTokenCleanupMock.releasePushDeviceRegistration).toHaveBeenCalledWith(
      'captured-clerk-jwt',
      'session',
      'captured-surface-proof',
    );
  });

  it('tells our own server about the session only once it is over', async () => {
    useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: 'user-123' });

    await signOutAndTellServer();

    const cleanupOrder =
      _pushTokenCleanupMock.releasePushDeviceRegistration.mock.invocationCallOrder[0];
    const sessionEndOrder = mockEndClerkSessions.mock.invocationCallOrder[0];
    expect(cleanupOrder).toBeGreaterThan(sessionEndOrder);
  });

  it('revokes the Siri token with what the session proved itself with while it was alive', async () => {
    useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: 'user-123' });

    await signOutAndTellServer();

    const revoke = jest.mocked(revokeAskIntentForSignOut);
    expect(revoke).toHaveBeenCalledWith(
      'captured-clerk-jwt',
      { hadToken: false },
      'captured-surface-proof',
    );
    expect(mockGetAuthToken.mock.invocationCallOrder[0]).toBeLessThan(
      mockEndClerkSessions.mock.invocationCallOrder[0],
    );
  });
});
