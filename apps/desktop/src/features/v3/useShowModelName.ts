import { useEffect, useState } from 'react';
import {
  DISPLAY_PREFERENCES_NAMESPACE,
  SHOW_MODEL_NAME_DEFAULT,
  readShowModelName,
} from '@agiworkforce/types';

import { getCloudPreferenceNamespace } from '../../api/cloudAccountSettings';

/**
 * The account's "Show model name under responses" choice, for the reply footer.
 * Only a signed-in Managed Cloud window has an account document to read; a
 * Local chat has none and keeps the default, and a failed read keeps it too.
 */
export function useShowModelName(
  enabled: boolean,
  accountId: string | null,
  sessionEpoch: number | null,
): boolean {
  const [show, setShow] = useState(SHOW_MODEL_NAME_DEFAULT);

  useEffect(() => {
    if (!enabled) {
      setShow(SHOW_MODEL_NAME_DEFAULT);
      return;
    }
    let cancelled = false;
    getCloudPreferenceNamespace(DISPLAY_PREFERENCES_NAMESPACE)
      .then((stored) => {
        if (!cancelled) setShow(readShowModelName(stored));
      })
      .catch(() => {
        if (!cancelled) setShow(SHOW_MODEL_NAME_DEFAULT);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, accountId, sessionEpoch]);

  return show;
}
