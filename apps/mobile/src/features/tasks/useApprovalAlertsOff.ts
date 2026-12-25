import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { getPushDeliveryStatus, type PushDeliveryStatus } from '@/services/notifications';
import { isPushPermissionRequestPending } from '@/services/pushPermissionStatus';
import { useCloudSettingsStore } from '@/stores/settings/cloudSettingsStore';
import { useNotificationPrefsStore } from '@/stores/notificationPrefsStore';

export function useApprovalAlertsOff(): boolean {
  const accountAlerts = useCloudSettingsStore((state) => state.notificationsEnabled);
  const taskAlerts = useNotificationPrefsStore((state) => state.categoryEnabled.tasks);
  const [delivery, setDelivery] = useState<PushDeliveryStatus | null>(null);

  useFocusEffect(
    useCallback(() => {
      let current = true;
      const read = () => {
        void getPushDeliveryStatus()
          .then((status) => {
            if (current) setDelivery(status);
          })
          .catch(() => undefined);
      };
      read();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active' && !isPushPermissionRequestPending()) read();
      });
      return () => {
        current = false;
        subscription.remove();
      };
    }, []),
  );

  return !accountAlerts || !taskAlerts || delivery === 'denied' || delivery === 'undetermined';
}
