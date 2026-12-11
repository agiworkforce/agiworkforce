const mockApiPost = jest.fn();
const mockGetExpoPushToken = jest.fn();
type NativeToken = { type?: string; data: string };
type ExpoTokenOptions = { projectId?: string; devicePushToken?: NativeToken };
let capturedPushTokenListener: ((token: NativeToken) => void) | undefined;

function expoTokenFor(options?: ExpoTokenOptions): string {
  return options?.devicePushToken
    ? `ExponentPushToken[${options.devicePushToken.data}]`
    : 'expo-token-a';
}

async function flushPromises(): Promise<void> {
  for (let tick = 0; tick < 5; tick += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

jest.mock('../services/api', () => ({
  api: {
    post: (...args: unknown[]) => mockApiPost(...args),
  },
}));

jest.mock('@/lib/deviceId', () => ({
  getDeviceId: jest.fn().mockResolvedValue('device-1'),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { eas: { projectId: 'project-1' } } } },
}));

jest.mock('expo-notifications', () => ({
  ...jest.requireActual('@/__mocks__/expo-notifications.mock').expoNotificationsMock(),
  __esModule: true,
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  getExpoPushTokenAsync: (...args: unknown[]) => mockGetExpoPushToken(...args),
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addPushTokenListener: jest.fn((listener: (token: NativeToken) => void) => {
    capturedPushTokenListener = listener;
    return { remove: jest.fn() };
  }),
  getLastNotificationResponseAsync: jest.fn().mockResolvedValue(null),
  AndroidImportance: {
    DEFAULT: 3,
    HIGH: 4,
    MAX: 5,
    MIN: 1,
  },
}));

import {
  registerForPushNotifications,
  setupNotificationListeners,
  setPushAccountContext,
  getPushRegistrationIssue,
  type PushNotificationAccountContext,
} from '../services/notifications';
import {
  beginPushRegistration,
  postPushRegistration,
  stopPushPreferenceSync,
} from '../services/pushPreferenceSync';
import { ApiHttpError } from '../services/apiErrors';

function makeContext(
  overrides: Partial<PushNotificationAccountContext> = {},
): PushNotificationAccountContext {
  const controller = new AbortController();
  return {
    ownerId: 'account-a',
    signal: controller.signal,
    isCurrent: () => true,
    getAuthToken: async () => 'jwt-a',
    ...overrides,
  };
}

describe('push-token registration ownership', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedPushTokenListener = undefined;
    mockApiPost.mockReset().mockResolvedValue(undefined);
    mockGetExpoPushToken.mockReset().mockResolvedValue({ data: 'expo-token-a' });
  });

  afterEach(() => {
    stopPushPreferenceSync();
    setPushAccountContext(null);
  });

  it('posts the token with the JWT captured for the current Clerk owner', async () => {
    const controller = new AbortController();
    const context = makeContext({ signal: controller.signal });

    await registerForPushNotifications(context);

    expect(mockApiPost).toHaveBeenCalledWith(
      '/api/mobile/push-token',
      expect.objectContaining({
        deviceId: 'device-1',
        pushToken: 'expo-token-a',
        platform: 'ios',
        preferences: expect.objectContaining({
          categories: expect.any(Object),
          eventTypes: expect.any(Object),
          quietHours: expect.any(Object),
          timezone: expect.any(String),
        }),
      }),
      {
        headers: { Authorization: 'Bearer jwt-a' },
        auth401Recovery: 'caller-owned',
        signal: controller.signal,
      },
    );
  });

  it('does not post when account A becomes stale while Expo resolves its token', async () => {
    let current = true;
    let resolveExpoToken!: (value: { data: string }) => void;
    mockGetExpoPushToken.mockReturnValueOnce(
      new Promise<{ data: string }>((resolve) => {
        resolveExpoToken = resolve;
      }),
    );
    const registration = registerForPushNotifications(makeContext({ isCurrent: () => current }));
    await Promise.resolve();
    current = false;
    resolveExpoToken({ data: 'stale-token-a' });

    await expect(registration).resolves.toBeNull();
    expect(mockApiPost).not.toHaveBeenCalled();
  });

  it('reports a caller-owned authentication refusal as failed registration', async () => {
    mockApiPost.mockRejectedValueOnce(new ApiHttpError('Sign in again', 401, 'auth_required'));
    await expect(
      postPushRegistration(beginPushRegistration('expo-token-a', makeContext())),
    ).resolves.toBe(false);
    expect(mockApiPost).toHaveBeenCalledTimes(1);
  });

  it('ignores a captured account-A native token-refresh callback after switching to B', async () => {
    let current = true;
    const removeListeners = setupNotificationListeners(makeContext({ isCurrent: () => current }));
    expect(capturedPushTokenListener).toBeDefined();

    current = false;
    capturedPushTokenListener?.({ data: 'stale-refreshed-token-a' });
    await Promise.resolve();
    await Promise.resolve();

    expect(mockApiPost).not.toHaveBeenCalled();
    removeListeners();
  });
  it('exchanges a native refresh for its Expo token and supersedes an older lookup', async () => {
    mockGetExpoPushToken.mockImplementation(async (options?: ExpoTokenOptions) => ({
      data: expoTokenFor(options),
    }));
    const context = makeContext();
    const remove = setupNotificationListeners(context);
    let resolveExpo!: (value: { data: string }) => void;
    mockGetExpoPushToken.mockReturnValueOnce(
      new Promise<{ data: string }>((resolve) => {
        resolveExpo = resolve;
      }),
    );
    const pending = registerForPushNotifications(context);
    await flushPromises();
    capturedPushTokenListener?.({ type: 'ios', data: 'new-native-token' });
    await flushPromises();
    resolveExpo({ data: 'old-expo-token' });
    await expect(pending).resolves.toBeNull();
    expect(mockGetExpoPushToken).toHaveBeenLastCalledWith({
      projectId: 'project-1',
      devicePushToken: { type: 'ios', data: 'new-native-token' },
    });
    expect(mockApiPost).toHaveBeenCalledTimes(1);
    expect(mockApiPost.mock.calls[0]?.[1].pushToken).toBe('ExponentPushToken[new-native-token]');
    remove();
  });

  it('never posts the raw native token the listener receives', async () => {
    mockGetExpoPushToken.mockImplementation(async (options?: ExpoTokenOptions) => ({
      data: expoTokenFor(options),
    }));
    const remove = setupNotificationListeners(makeContext());
    capturedPushTokenListener?.({ type: 'ios', data: 'abc123apns' });
    await flushPromises();
    expect(mockApiPost).toHaveBeenCalledTimes(1);
    expect(mockApiPost.mock.calls[0]?.[1].pushToken).toBe('ExponentPushToken[abc123apns]');
    remove();
  });

  it('retires pending registration when the provider clears context', async () => {
    const context = makeContext();
    setPushAccountContext(context);
    let resolvePost!: () => void;
    mockApiPost.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolvePost = resolve;
      }),
    );
    const pending = registerForPushNotifications(context);
    for (let tick = 0; tick < 12; tick += 1) await Promise.resolve();
    setPushAccountContext(null);
    resolvePost();
    await expect(pending).resolves.toBeNull();
    expect(getPushRegistrationIssue()).toBeNull();
  });

  it('ignores old native callbacks and cleanup after listeners are replaced', async () => {
    mockGetExpoPushToken.mockImplementation(async (options?: ExpoTokenOptions) => ({
      data: expoTokenFor(options),
    }));
    const context = makeContext();
    const oldCleanup = setupNotificationListeners(context);
    const oldCallback = capturedPushTokenListener;
    const cleanup = setupNotificationListeners(context);
    oldCleanup();
    oldCallback?.({ type: 'ios', data: 'old-listener-token' });
    capturedPushTokenListener?.({ type: 'ios', data: 'current-listener-token' });
    await flushPromises();
    expect(mockApiPost).toHaveBeenCalledTimes(1);
    expect(mockApiPost.mock.calls[0]?.[1].pushToken).toBe(
      'ExponentPushToken[current-listener-token]',
    );
    cleanup();
  });
});
