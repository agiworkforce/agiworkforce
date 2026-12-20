import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { storage } from '@/lib/mmkv';
import { fetchPreferenceNamespace, patchPreferenceNamespace } from '@/services/preferences';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
  isStaleCloudAccountOperation,
  subscribeCloudAccountEpochChange,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';
import { useSettingsStore } from '@/stores/settingsStore';

/** The account document the server enforces (apps/web managed-content-safety-service). */
const SAFETY_NAMESPACE = 'safety';
const SAFETY_KEY = 'reduceSensitiveContent';

/**
 * Builds before the account sync kept this switch on the device only. The first
 * account read after upgrading carries a device "on" up to the account once, so
 * the upgrade never turns a filter off; afterwards the account value wins.
 */
const DEVICE_CHOICE_CARRIED_KEY = 'safety.reduceSensitiveContent.deviceChoiceCarried.v1';

export type SensitiveContentPreferenceStatus = 'device' | 'loading' | 'ready' | 'unavailable';

function readAccountValue(settings: unknown): boolean {
  return (
    typeof settings === 'object' &&
    settings !== null &&
    (settings as Record<string, unknown>)[SAFETY_KEY] === true
  );
}

function save(enabled: boolean, account: CloudAccountEpoch): Promise<void> {
  return patchPreferenceNamespace(
    SAFETY_NAMESPACE,
    { [SAFETY_KEY]: enabled },
    { accountEpoch: account },
  );
}

/**
 * Reduce sensitive content is one account setting when a Cloud account is
 * active: the server enforces it for Cloud turns and the device copy, which the
 * phone's own filter reads for Local turns, mirrors it. Without an account the
 * device copy is the whole setting.
 */
export function useSensitiveContentPreference() {
  const enabled = useSettingsStore((state) => state.reduceSensitiveContent);
  const [account, setAccount] = useState(captureCloudAccountEpoch);
  const [status, setStatus] = useState<SensitiveContentPreferenceStatus>(
    account ? 'loading' : 'device',
  );
  const writes = useRef(0);

  useEffect(() => {
    const unsubscribe = subscribeCloudAccountEpochChange(() => {
      const next = captureCloudAccountEpoch();
      setStatus(next ? 'loading' : 'device');
      setAccount(next);
    });
    setAccount((shown) => (isCloudAccountEpochCurrent(shown) ? shown : captureCloudAccountEpoch()));
    return unsubscribe;
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!account) {
        setStatus('device');
        return;
      }
      const writesAtStart = writes.current;
      let cancelled = false;
      setStatus((current) => (current === 'ready' ? current : 'loading'));
      fetchPreferenceNamespace(SAFETY_NAMESPACE, { accountEpoch: account, strictSettings: true })
        .then(async (settings) => {
          if (cancelled || !isCloudAccountEpochCurrent(account)) return;
          if (writes.current !== writesAtStart) {
            setStatus('ready');
            return;
          }
          const { reduceSensitiveContent: device, setReduceSensitiveContent } =
            useSettingsStore.getState();
          let value = readAccountValue(settings);
          if (!value && device && storage.getString(DEVICE_CHOICE_CARRIED_KEY) !== 'true') {
            await save(true, account);
            value = true;
          }
          storage.set(DEVICE_CHOICE_CARRIED_KEY, 'true');
          if (cancelled || !isCloudAccountEpochCurrent(account)) return;
          if (writes.current === writesAtStart) setReduceSensitiveContent(value);
          setStatus('ready');
        })
        .catch((error: unknown) => {
          if (cancelled || isStaleCloudAccountOperation(error)) return;
          if (!isCloudAccountEpochCurrent(account)) return;
          setStatus((current) => (current === 'ready' ? current : 'unavailable'));
        });
      return () => {
        cancelled = true;
      };
    }, [account]),
  );

  const setEnabled = useCallback(
    (next: boolean) => {
      const { reduceSensitiveContent: previous, setReduceSensitiveContent } =
        useSettingsStore.getState();
      const active = captureCloudAccountEpoch();
      if (!active || status !== 'ready') {
        if (!active) setReduceSensitiveContent(next);
        return;
      }
      writes.current += 1;
      const write = writes.current;
      setReduceSensitiveContent(next);
      save(next, active).catch((error: unknown) => {
        if (isStaleCloudAccountOperation(error) || writes.current !== write) return;
        if (!isCloudAccountEpochCurrent(active)) return;
        setReduceSensitiveContent(previous);
        Alert.alert(
          'Not saved',
          'Reduce sensitive content could not be saved to your account. Check your connection and try again.',
        );
      });
    },
    [status],
  );

  return { enabled, status, setEnabled };
}
