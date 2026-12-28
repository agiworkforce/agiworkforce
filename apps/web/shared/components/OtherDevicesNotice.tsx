'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';
import { endedSessionNotice } from '@shared/lib/ended-session-notice';

const NOTICE_ID = 'other-devices';
const keptNotice = endedSessionNotice('agi.notice.other-devices');

const NOTICES = {
  unconfirmed:
    'You are logged out here. We could not confirm that your other devices were logged out too. Sign in and check Active sessions.',
  'still-in':
    'Your session here ended first, so your other devices were not logged out. Sign in and log them out again.',
} as const;

export type OtherDevices = keyof typeof NOTICES;

/** Before the page moves: the next one can be loaded afresh, and a message on this one goes with it. */
export function keepOtherDevicesNotice(what: OtherDevices, sessionId: string): void {
  keptNotice.keep(what, sessionId);
}

export function forgetOtherDevicesNotice(): void {
  keptNotice.forget();
}

export function showOtherDevicesNotice(what: OtherDevices): void {
  toast.warning(NOTICES[what], {
    id: NOTICE_ID,
    duration: Infinity,
    onDismiss: forgetOtherDevicesNotice,
  });
}

/**
 * On the sign-in page: what "Log out everywhere" could not confirm, until the person closes it or
 * somebody signs in.
 */
export function OtherDevicesNotice() {
  useEffect(() => {
    // After the effects of the page, among them the one that starts listening for messages.
    const timer = setTimeout(() => {
      const kept = keptNotice.read();
      if (kept !== null && Object.hasOwn(NOTICES, kept))
        showOtherDevicesNotice(kept as OtherDevices);
    }, 0);
    const stopWatching = keptNotice.watch(() => toast.dismiss(NOTICE_ID));
    return () => {
      clearTimeout(timer);
      stopWatching();
    };
  }, []);
  return null;
}
