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
