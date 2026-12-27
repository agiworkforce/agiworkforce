'use client';

import { useEffect, useState } from 'react';
import { isDesktopHost } from '@/features/desktop-host/lib/host';
import { headingAnchor } from '@/lib/support/doc-topics';
import { helpArticlePath } from '@/lib/support/help-paths';
import { isWebPushSupported, readBrowserNotificationPermission } from '../lib/web-push-client';

type PermissionState = NotificationPermission | 'checking' | 'unsupported' | 'desktop';

const ALLOW_NOTIFICATIONS_HEADING = 'Allow blocked notifications';
const ALLOW_NOTIFICATIONS_HREF = `${helpArticlePath('system-requirements')}#${headingAnchor(ALLOW_NOTIFICATIONS_HEADING)}`;

const PERMISSION_COPY: Record<PermissionState, string> = {
  checking: 'Checking browser notifications.',
  default: 'Browser notifications are not allowed yet.',
  denied: 'Browser notifications are blocked.',
  granted: 'Browser notifications are allowed.',
  unsupported: 'This browser can’t show notifications.',
  desktop: 'Notifications follow your system settings.',
};

export function BrowserNotificationStatus({ id }: { id: string }) {
  const [permission, setPermission] = useState<PermissionState>('checking');
  const [pushSupported, setPushSupported] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setPermission(
        isDesktopHost() ? 'desktop' : (readBrowserNotificationPermission() ?? 'unsupported'),
      );
      setPushSupported(isWebPushSupported());
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, []);

  return (
    <div
      id={id}
      role="note"
      aria-label="Browser delivery status"
      aria-live="polite"
      className="text-sm text-[var(--text-3)]"
    >
      <p className="m-0">
        {PERMISSION_COPY[permission]}
        {permission === 'granted' && !pushSupported ? ' Push is unavailable here.' : null}
        {permission === 'denied' ? (
          <>
            {' '}
            <a
              href={ALLOW_NOTIFICATIONS_HREF}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--chat-accent-primary-text)] underline underline-offset-4"
            >
              How to allow
            </a>
          </>
        ) : null}
      </p>
      <p className="sr-only">
        Covers Reply ready, Usage and Agent run updates. Saved channels are kept; email and mobile
        delivery are separate.
        {permission === 'granted' && !pushSupported
          ? ' Reply ready can still use browser popups.'
          : null}
      </p>
    </div>
  );
}
