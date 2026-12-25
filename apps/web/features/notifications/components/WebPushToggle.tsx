'use client';

import { useCallback, useEffect, useState } from 'react';
import { Switch } from '@agiworkforce/ui';
import {
  disableWebPush,
  enableWebPush,
  isWebPushSupported,
  readNotificationPermission,
  readNotificationWorker,
} from '../lib/web-push-client';
import { WEB_PUSH_REFUSAL_COPY } from '../lib/web-push-copy';
import { isDesktopHost } from '@/features/desktop-host/lib/host';

type ToggleState = 'unsupported' | 'desktop' | 'blocked' | 'off' | 'on';

const STATE_DESCRIPTION: Record<ToggleState, string> = {
  unsupported: 'Browser push is unavailable here.',
  desktop:
    'The desktop app uses system notifications. Manage Agent notifications in General desktop settings.',
  blocked: WEB_PUSH_REFUSAL_COPY.denied,
  off: 'Get told when a run finishes, fails, or needs your approval.',
  on: 'Registered in this browser.',
};
const TURN_OFF_FAILED = 'This browser could not be turned off. Try again.';

export interface WebPushToggleState {
  checked: boolean;
  disabled: boolean;
  unavailable: boolean;
  /** The last switch did not take, and `description` says why. */
  failed: boolean;
  description: string;
  onCheckedChange: (next: boolean) => void;
}

export function useWebPushToggle(): WebPushToggleState {
  const [state, setState] = useState<ToggleState>('unsupported');
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (isDesktopHost()) {
      setState('desktop');
      return undefined;
    }
    if (!isWebPushSupported()) return undefined;

    let active = true;
    let refreshId = 0;
    const refresh = async () => {
      const currentRefreshId = ++refreshId;
      const registration = await readNotificationWorker();
      const subscription = await registration?.pushManager.getSubscription().catch(() => null);
      if (!active || currentRefreshId !== refreshId) return;
      setSubscribed(Boolean(subscription));
      if (readNotificationPermission() === 'denied') {
        setState('blocked');
        return;
      }
      setState(subscription ? 'on' : 'off');
    };
    const refreshOnFocus = () => void refresh();
    const refreshOnVisibility = () => {
      if (document.visibilityState === 'visible') void refresh();
    };

    void refresh();
    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnVisibility);

    return () => {
      active = false;
      refreshId += 1;
      window.removeEventListener('focus', refreshOnFocus);
      document.removeEventListener('visibilitychange', refreshOnVisibility);
    };
  }, []);

  const change = useCallback(async (next: boolean) => {
    setBusy(true);
    setFailure(null);
    try {
      if (!next) {
        if (await disableWebPush()) {
          setSubscribed(false);
          setState('off');
          return;
        }
        const registration = await readNotificationWorker();
        const held = await registration?.pushManager.getSubscription().catch(() => null);
        setSubscribed(Boolean(held));
        setState(held ? 'on' : 'off');
        setFailure(held ? TURN_OFF_FAILED : null);
        return;
      }
      const result = await enableWebPush();
      setSubscribed(result === 'enabled');
      setState(result === 'enabled' ? 'on' : result === 'denied' ? 'blocked' : 'off');
      setFailure(result === 'enabled' ? null : WEB_PUSH_REFUSAL_COPY[result]);
    } finally {
      setBusy(false);
    }
  }, []);

  const interactive = state === 'off' || state === 'on';
  const failed = interactive && failure !== null;

  return {
    checked: subscribed,
    disabled: busy || !interactive,
    unavailable: !interactive,
    failed,
    description: failed ? failure : STATE_DESCRIPTION[state],
    onCheckedChange: (next) => void change(next),
  };
}

/**
 * The durable way back in after the one-time offer was dismissed or denied,
 * and the only place a user can turn this browser off again.
 */
export function WebPushToggle() {
  const { checked, disabled, description, onCheckedChange } = useWebPushToggle();

  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium">Browser notifications</p>
        <p aria-live="polite" className="text-xs text-muted-foreground">
          {description}
        </p>
      </div>
      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        aria-label="Browser notifications"
      />
    </div>
  );
}
