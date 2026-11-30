import { useEffect, useState } from 'react';
import { managedCloudPreferencesNamespacePath } from '@agiworkforce/cloud-contracts';
import {
  DISPLAY_PREFERENCES_NAMESPACE,
  SHOW_MODEL_NAME_DEFAULT,
  readShowModelName,
} from '@agiworkforce/types';

import { api } from '@/services/api';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
  subscribeCloudAccountEpochChange,
} from '@/src/features/auth/services/cloudAccountSession';

interface AppearanceNamespaceResponse {
  settings?: unknown;
}

/**
 * The account's "Show model name under responses" choice, for the reply footer.
 * It is set on the account, so this reads it; a Local chat has no account and a
 * failed read both keep the default, which hides the line.
 */
export function useShowModelName(): boolean {
  const [show, setShow] = useState(SHOW_MODEL_NAME_DEFAULT);
  const [account, setAccount] = useState(captureCloudAccountEpoch);

  useEffect(() => {
    const unsubscribe = subscribeCloudAccountEpochChange(() => {
      setShow(SHOW_MODEL_NAME_DEFAULT);
      setAccount(captureCloudAccountEpoch());
    });
    setAccount((shown) => (isCloudAccountEpochCurrent(shown) ? shown : captureCloudAccountEpoch()));
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!account) return;
    let cancelled = false;
    api
      .get<AppearanceNamespaceResponse>(
        managedCloudPreferencesNamespacePath(DISPLAY_PREFERENCES_NAMESPACE),
        { accountEpoch: account },
      )
      .then((data) => {
        if (!cancelled && isCloudAccountEpochCurrent(account)) {
          setShow(readShowModelName(data?.settings));
        }
      })
      .catch(() => {
        if (!cancelled) setShow(SHOW_MODEL_NAME_DEFAULT);
      });
    return () => {
      cancelled = true;
    };
  }, [account]);

  return show;
}
