/**
 * The installed `expo-notifications` shows a notification in full, with sound, when the app has not
 * said within 3 seconds how to show it. The iOS and Android half is held in memory here.
 */
import type { Notification, NotificationBehavior } from 'expo-notifications';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import {
  PUSH_ACCOUNT_BINDING_DOMAIN,
  PUSH_ACCOUNT_BINDING_FIELD,
} from '@agiworkforce/cloud-contracts';

const SYSTEM_LIMIT_MS = 3_000;
const IN_FULL: NotificationBehavior = {
  shouldShowBanner: true,
  shouldShowList: true,
  shouldPlaySound: true,
  shouldSetBadge: true,
};

type CloudAccountSession = typeof import('@/src/features/auth/services/cloudAccountSession');
type Listener = (event: { id: string; notification: Notification }) => void;

const mockPhone = {
  listeners: new Map<string, Listener>(),
  waiting: new Map<string, ReturnType<typeof setTimeout>>(),
  shown: new Map<string, NotificationBehavior>(),
  addListener: (event: string, listener: Listener) => {
    mockPhone.listeners.set(event, listener);
    return { remove: () => mockPhone.listeners.delete(event) };
  },
  handleNotificationAsync: async (id: string, behavior: NotificationBehavior) => {
    if (!mockPhone.waiting.has(id)) throw new Error('Notification has already been handled.');
    clearTimeout(mockPhone.waiting.get(id));
    mockPhone.waiting.delete(id);
    if (behavior.shouldShowBanner || behavior.shouldShowList) mockPhone.shown.set(id, behavior);
  },
};
let mockSavedPreferences: string | null = null;

jest.mock('expo-notifications', () => {
  const { modules } = (globalThis as unknown as { expo: { modules: Record<string, unknown> } })
    .expo;
  modules['ExpoNotificationsHandlerModule'] = mockPhone;
  return {
    ...jest.requireActual('@/__mocks__/expo-notifications.mock').expoNotificationsMock(),
    ...jest.requireActual('expo-notifications/build/NotificationsHandler'),
    dismissNotificationAsync: async (id: string) => void mockPhone.shown.delete(id),
  };
});
jest.mock('@/lib/mmkv', () => ({
  rehydrateWhenMmkvReady: jest.fn(),
  whenMmkvReady: jest.fn((ready: () => void) => ready()),
  storage: { getString: jest.fn(), set: jest.fn(), delete: jest.fn() },
  mmkvStorage: {
    getItem: () => mockSavedPreferences,
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

const ACCOUNT = 'user_on_screen';
const OTHER_ACCOUNT = 'user_who_left';

let prefs: typeof import('../stores/notificationPrefsStore').useNotificationPrefsStore;

const repliesSwitched = (on: boolean) =>
  JSON.stringify({ state: { categoryEnabled: { chat_replies: on } }, version: 5 });

/** An app that is busy hears of the notification, and of the limit, once it is free again. */
function arrives(account: string, { busyMs = 0 } = {}) {
  const id = `for-${account}`;
  const notification = {
    date: 0,
    request: {
      identifier: id,
      trigger: { type: 'push' },
      content: {
        data: {
          type: 'chat_message',
          priority: 'normal',
          [PUSH_ACCOUNT_BINDING_FIELD]: bytesToHex(sha256(PUSH_ACCOUNT_BINDING_DOMAIN + account)),
        },
      },
    },
  } as unknown as Notification;
  const tell = (event: string) => mockPhone.listeners.get(event)?.({ id, notification });
  setTimeout(() => tell('onHandleNotification'), busyMs);
  const limit = setTimeout(() => {
    mockPhone.waiting.delete(id);
    mockPhone.shown.set(id, IN_FULL);
    setTimeout(() => tell('onHandleNotificationTimeout'), Math.max(0, busyMs - SYSTEM_LIMIT_MS));
  }, SYSTEM_LIMIT_MS);
  mockPhone.waiting.set(id, limit);
  return { shown: () => mockPhone.shown.get(id) ?? null };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetModules();
  mockPhone.listeners.clear();
  mockPhone.waiting.clear();
  mockPhone.shown.clear();
  mockSavedPreferences = repliesSwitched(true);
  ({ useNotificationPrefsStore: prefs } = jest.requireActual('../stores/notificationPrefsStore'));
  jest
    .requireActual<CloudAccountSession>('@/src/features/auth/services/cloudAccountSession')
    .activateCloudAccount(ACCOUNT);
  jest.requireActual('../services/notifications');
});

afterEach(() => {
  jest.useRealTimers();
});

it('does not show a notification whose switch cannot be read in time', async () => {
  const notice = arrives(ACCOUNT);

  await jest.advanceTimersByTimeAsync(SYSTEM_LIMIT_MS);
  expect(notice.shown()).toBeNull();

  await jest.advanceTimersByTimeAsync(10_000);
  expect(notice.shown()).toBeNull();
});

it('shows it the way the app says when the switch can be read a moment later', async () => {
  const notice = arrives(ACCOUNT);

  await jest.advanceTimersByTimeAsync(1_000);
  await prefs.persist.rehydrate();
  await jest.advanceTimersByTimeAsync(10_000);

  expect(notice.shown()).toEqual({ ...IN_FULL, shouldPlaySound: false });
});

describe('when the app was too busy to answer and the system showed it', () => {
  const busyMs = SYSTEM_LIMIT_MS + 1_000;

  it.each([
    ['it is for another account', OTHER_ACCOUNT, true],
    ['the person switched it off', ACCOUNT, false],
  ])('is taken back because %s', async (_why, account, switchedOn) => {
    mockSavedPreferences = repliesSwitched(switchedOn);
    await prefs.persist.rehydrate();
    const notice = arrives(account, { busyMs });

    await jest.advanceTimersByTimeAsync(SYSTEM_LIMIT_MS);
    expect(notice.shown()).toEqual(IN_FULL);

    await jest.advanceTimersByTimeAsync(10_000);
    expect(notice.shown()).toBeNull();
  });

  it('stays when the person wants it', async () => {
    await prefs.persist.rehydrate();
    const notice = arrives(ACCOUNT, { busyMs });

    await jest.advanceTimersByTimeAsync(SYSTEM_LIMIT_MS + 10_000);
    expect(notice.shown()).toEqual(IN_FULL);
  });
});
