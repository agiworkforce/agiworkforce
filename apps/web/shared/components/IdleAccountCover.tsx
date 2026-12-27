'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, Spinner, translateUi } from '@agiworkforce/ui';
import { accountIsCovered } from '@shared/lib/account-cover';

// Listens from when this module loads, before any part of the page does: the page's own shortcuts
// would carry on behind the cover. The browser still moves the focus and presses the button.
if (typeof window !== 'undefined') {
  for (const type of ['keydown', 'keyup'] as const)
    window.addEventListener(
      type,
      (event) => {
        if (accountIsCovered()) event.stopImmediatePropagation();
      },
      true,
    );
}

/**
 * What stands in place of the account while nobody may read it. `globals.css` takes everything else
 * in the page out of sight, print, selection, find and reach meanwhile, so this neither traps the
 * focus nor has to lie on top. The page stays mounted under it and keeps the words that were not
 * sent. Without an `action` it is waiting, and shows so.
 */
export function AccountCover({
  title,
  reason,
  action,
  testId = 'account-cover',
}: {
  title: string;
  reason?: string;
  action?: ReactNode;
  testId?: string;
}) {
  const cover = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const reasonId = useId();

  useEffect(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    document.getSelection()?.removeAllRanges();
    cover.current?.focus();
  }, []);

  return createPortal(
    <div
      ref={cover}
      data-account-cover=""
      data-testid={testId}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={reason === undefined ? undefined : reasonId}
      // Also what keeps a window that opens behind it from hiding it from a screen reader.
      aria-live="polite"
      tabIndex={-1}
      className="pointer-events-auto fixed inset-0 flex items-center justify-center overflow-y-auto bg-background p-4 text-foreground focus-visible:outline-none"
    >
      <div className="grid w-full max-w-2xl gap-4 rounded-2xl border border-border p-6 shadow-e4">
        <h1 id={titleId} className="text-lg font-semibold leading-none tracking-tight">
          {title}
        </h1>
        {reason === undefined ? null : (
          <p id={reasonId} className="text-sm text-muted-foreground">
            {reason}
          </p>
        )}
        {action ?? <Spinner size="sm" aria-hidden="true" />}
      </div>
    </div>,
    document.body,
  );
}

/**
 * The cover from the moment the inactivity limit is up until the page that showed the account is
 * gone: nobody is known to be watching, and whoever comes first need not be its owner.
 */
export function IdleAccountCover({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  return (
    <AccountCover
      testId="idle-account-cover"
      title={failed ? 'We could not log you out yet' : 'Logging you out'}
      reason={
        failed
          ? 'You were away longer than the limit you chose, so your account is hidden until you are logged out. We keep trying. Check your connection, or try again now.'
          : 'You were away longer than the limit you chose.'
      }
      action={
        failed ? (
          <Button onClick={onRetry} className="justify-self-start">
            {translateUi('common', 'retry', 'Retry')}
          </Button>
        ) : undefined
      }
    />
  );
}
