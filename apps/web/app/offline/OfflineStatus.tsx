'use client';

import { useOnlineStatus } from '@agiworkforce/unified-chat';
import { Ends } from '@/features/site/entry/LinkedCard';
import { AGI_END, DESKTOP_END } from '@/features/site/entry/EndMarks';
import styles from '@/features/site/entry/statement.module.css';

/** The line between this computer and AGI, whole or broken as the browser reports it. */
export function OfflineLine() {
  const online = useOnlineStatus();

  return (
    <Ends
      from={DESKTOP_END}
      to={AGI_END}
      state={online === null ? 'waiting' : online ? 'joined' : 'apart'}
      className={styles['line']}
    />
  );
}

export function OfflineHeading() {
  const online = useOnlineStatus();

  return (
    <h1 className="s-hero">
      {online === null
        ? 'Checking your connection.'
        : online
          ? 'You’re back online.'
          : 'You’re offline.'}
    </h1>
  );
}

const KEPT_WORK = 'Nothing you had open was lost, and unsent messages stay in the composer.';

export function OfflineSummary() {
  const online = useOnlineStatus();

  return (
    <p className="s-lead">
      {online === true ? KEPT_WORK : `Chat cannot reach the network. ${KEPT_WORK}`}
    </p>
  );
}

export function OfflineCaptivePortalHint() {
  const online = useOnlineStatus();

  if (online === true) return null;

  return (
    <p className={`s-small ${styles['hint']}`}>
      A captive portal (hotel, airport, or office Wi-Fi that wants a sign-in first) looks identical
      to being offline. Open any other site to see whether it redirects you to a login page; a VPN
      or corporate proxy that blocks our domains produces the same result.
    </p>
  );
}

export function OfflineStatus() {
  const online = useOnlineStatus();

  return (
    <div role="status" aria-live="polite" className={styles['status']}>
      <button type="button" className="s-btn" onClick={() => window.location.reload()}>
        Retry
      </button>
      <p className="s-small">
        {online === null
          ? 'Checking your connection…'
          : online
            ? 'Your connection is back. Retry to pick up where you left off.'
            : 'Still no connection. This page updates on its own when the network returns.'}
      </p>
    </div>
  );
}
