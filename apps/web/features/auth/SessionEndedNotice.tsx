'use client';

import { useEffect, useState } from 'react';

import { holdsAccountOfEndedSession } from '@shared/stores/kept-unsent-work';
import { onSessionEndedWhileShown, takeSessionEndedWhileShown } from '@shared/stores/session-note';

import { useAuthCopy } from './authCopy';

/** Why a page that was signed in a moment ago asks for a sign-in: its session was ended elsewhere. */
export function SessionEndedNotice({ className }: { className: string }) {
  const copy = useAuthCopy();
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    if (takeSessionEndedWhileShown() || holdsAccountOfEndedSession()) setEnded(true);
    return onSessionEndedWhileShown((endedElsewhere) => {
      takeSessionEndedWhileShown();
      setEnded(endedElsewhere);
    });
  }, []);
  return (
    <p role="status" className={ended ? className : undefined} data-testid="session-ended">
      {ended ? copy.text('sessionEnded', 'Your session ended. Sign in again to continue.') : null}
    </p>
  );
}
