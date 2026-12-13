import * as Notifications from 'expo-notifications';
import {
  getPushRegistrationIssue,
  registerForPushNotifications,
  stopPushDeliveryToThisDevice,
} from '@/services/notifications';

describe('stopping push delivery to this phone', () => {
  it('unregisters the system push token and drops the account binding', async () => {
    await stopPushDeliveryToThisDevice();

    expect(Notifications.unregisterForNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(getPushRegistrationIssue()).toBeNull();
  });

  it('lets a later account register a fresh token', async () => {
    await stopPushDeliveryToThisDevice();
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      status: 'granted',
    } as never);
    const controller = new AbortController();

    await registerForPushNotifications({
      ownerId: 'user-b',
      signal: controller.signal,
      isCurrent: () => true,
      getAuthToken: async () => null,
    });

    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalled();
  });
});

describe('a push address request the system never answers', () => {
  afterEach(() => jest.useRealTimers());

  it('stops waiting and reports that this device has no push address', async () => {
    jest.useFakeTimers();
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      status: 'granted',
    } as never);
    jest
      .mocked(Notifications.getExpoPushTokenAsync)
      .mockReturnValueOnce(new Promise(() => undefined) as never);
    const controller = new AbortController();

    const registering = registerForPushNotifications({
      ownerId: 'user-a',
      signal: controller.signal,
      isCurrent: () => true,
      getAuthToken: async () => null,
    });
    await jest.advanceTimersByTimeAsync(30_000);

    await expect(registering).resolves.toBeNull();
    expect(getPushRegistrationIssue()).toBe('device_token');
  });
});
