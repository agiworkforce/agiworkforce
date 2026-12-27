'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';

// `agi.notice.*` outlives the log out, and session storage the page load that can follow it.
const KEPT_KEY = 'agi.notice.other-devices';

const NOTICES = {
  unconfirmed:
    'You are logged out here. We could not confirm that your other devices were logged out too. Sign in and check Active sessions.',
  'still-in':
    'Your session here ended first, so your other devices were not logged out. Sign in and log them out again.',
} as const;

export type OtherDevices = keyof typeof NOTICES;

/** Before the page moves: the next one can be loaded afresh, and a message on this one goes with it. */
export function keepOtherDevicesNotice(what: OtherDevices): void {
  try {
    window.sessionStorage.setItem(KEPT_KEY, what);
  } catch {
    // Without storage it is still shown when the page only moves inside the app.
  }
}

export function forgetOtherDevicesNotice(): void {
  try {
    window.sessionStorage.removeItem(KEPT_KEY);
  } catch {
    // Nothing was kept.
  }
}

export function showOtherDevicesNotice(what: OtherDevices): void {
  toast.warning(NOTICES[what], {
    id: 'other-devices',
    duration: Infinity,
    onDismiss: forgetOtherDevicesNotice,
  });
}

/** On the sign-in page: what "Log out everywhere" could not confirm, until the person closes it. */
export function OtherDevicesNotice() {
  useEffect(() => {
    // After the effects of the page, among them the one that starts listening for messages.
    const timer = setTimeout(() => {
      try {
        const kept = window.sessionStorage.getItem(KEPT_KEY);
        if (kept !== null && Object.hasOwn(NOTICES, kept))
          showOtherDevicesNotice(kept as OtherDevices);
      } catch {
        // Nothing was kept.
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  return null;
}
