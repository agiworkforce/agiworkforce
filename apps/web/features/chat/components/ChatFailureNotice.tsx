'use client';

import { useEffect, useState } from 'react';
import { useUiTranslation } from '@agiworkforce/ui';
import { getFriendlyError, isMissingPagePartError } from '@agiworkforce/utils';

import { networkErrorMessage } from '@/lib/user-error-message';
import { useFriendlyErrorCopy } from '@/shared/hooks/use-friendly-error-copy';
import { useRecoveryAction } from '@/shared/hooks/use-recovery-action';

export interface ChatFailureNoticeProps {
  error: Error & { digest?: string };
  onRetry: () => void;
  /** Where "Back to chat" leads; a surface with an address of its own passes it. */
  homeHref?: string;
}

/**
 * What the user sees when a conversation fails to render.
 *
 * Shared by two boundaries on purpose. `app/chat/error.tsx` is the route
 * boundary and replaces the whole page, so it is the last resort; the boundary
 * around the conversation column in `WebChatPage` catches the far more common
 * case and leaves the sidebar and the header standing. Both must say the same
 * thing and offer the same two ways out, or the same failure would read as two
 * different products depending on where it was thrown.
 */
export function ChatFailureNotice({ error, onRetry, homeHref = '/chat' }: ChatFailureNoticeProps) {
  const { t } = useUiTranslation('errors');
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const read = () => setOffline(navigator.onLine === false);
    read();
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    return () => {
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, []);

  // The online check is not redundant with `networkErrorMessage`: in production
  // Next redacts the route boundary's error to a digest, so nothing about the
  // original failure survives for the helper to read.
  const network = networkErrorMessage(error);
  const reloadCopy = useFriendlyErrorCopy(getFriendlyError(error));
  const needsReload = isMissingPagePartError(error);
  const { label, recover } = useRecoveryAction(error, onRetry);
  const title = offline
    ? t('chatFailure.offlineTitle', 'You are offline')
    : needsReload
      ? reloadCopy.title
      : t('chatFailure.title', 'Chat could not be displayed');
  const description = offline
    ? t(
        'chatFailure.offlineDescription',
        "This conversation can't load while you're offline. Your messages are saved. Reconnect and try again.",
      )
    : needsReload
      ? `${reloadCopy.message} ${reloadCopy.suggestion}`
      : network
        ? t(
            'chatFailure.networkDescription',
            '{{network}} Your messages are saved. Try again or open a different conversation.',
            { network },
          )
        : t(
            'chatFailure.description',
            "This conversation didn't display. Your messages are saved. Try again or open a different conversation.",
          );

  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        minHeight: '60vh',
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'var(--space-5)',
      }}
    >
      <div style={{ maxWidth: 440, textAlign: 'center' }}>
        <h2
          style={{
            fontSize: 20,
            fontWeight: 600,
            margin: '0 0 var(--space-2)',
            color: 'var(--text-1)',
          }}
        >
          {title}
        </h2>
        <p style={{ fontSize: 14, color: 'var(--text-3)', margin: '0 0 var(--space-5)' }}>
          {description}
        </p>
        <div
          style={{
            display: 'flex',
            gap: 'var(--space-3)',
            justifyContent: 'center',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={recover}
            style={{
              minHeight: 32,
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--settings-border)',
              background: 'var(--chat-accent-primary)',
              color: 'var(--chat-accent-on-primary)',
              padding: 'var(--space-2) var(--space-4)',
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
          <a
            href={homeHref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: 32,
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--settings-border)',
              color: 'var(--text-2)',
              padding: 'var(--space-2) var(--space-4)',
              fontSize: 14,
              textDecoration: 'none',
            }}
          >
            {t('chatFailure.backToChat', 'Back to chat')}
          </a>
        </div>
        {error.digest && (
          <p style={{ marginTop: 'var(--space-4)', fontSize: 12, color: 'var(--text-3)' }}>
            {t('boundary.errorId', 'Error ID: {{reference}}', { reference: error.digest })}
          </p>
        )}
      </div>
    </div>
  );
}
