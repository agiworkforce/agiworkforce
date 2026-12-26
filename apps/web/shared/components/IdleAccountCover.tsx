'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button, Spinner, translateUi } from '@agiworkforce/ui';
import { accountIsCovered } from '@shared/lib/account-cover';
import { SITE_DISPLAY_NAME } from '@/lib/seo/site';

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

/** The title of the tab names the open chat, and the page can set it again at any time. */
function useNeutralTitle(): void {
  useEffect(() => {
    let title = document.title;
    const hide = () => {
      if (document.title === SITE_DISPLAY_NAME) return;
      title = document.title;
      document.title = SITE_DISPLAY_NAME;
    };
    hide();
    const observer = new MutationObserver(hide);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      document.title = title;
    };
  }, []);
}

/**
 * What stands in place of the account from the moment its inactivity limit is up until its log out
 * has gone through: nobody is known to be watching, and whoever comes first need not be its owner.
 * `globals.css` takes everything else in the page out of sight, print, selection, find and reach
 * meanwhile, so this neither traps the focus nor has to lie on top. The page stays mounted under it
 * and keeps the words that were not sent.
 */
export function IdleAccountCover({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const cover = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const reasonId = useId();
  useNeutralTitle();

  useEffect(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    document.getSelection()?.removeAllRanges();
    cover.current?.focus();
  }, []);

  return createPortal(
    <div
      ref={cover}
      data-account-cover=""
      data-testid="idle-account-cover"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={reasonId}
      // Also what keeps a window that opens behind it from hiding it from a screen reader.
      aria-live="polite"
      tabIndex={-1}
      className="pointer-events-auto fixed inset-0 flex items-center justify-center overflow-y-auto bg-background p-4 text-foreground focus-visible:outline-none"
    >
      <div className="grid w-full max-w-2xl gap-4 rounded-2xl border border-border/70 p-6 shadow-e4">
        <h1 id={titleId} className="text-lg font-semibold leading-none tracking-tight">
          {failed ? 'We could not log you out yet' : 'Logging you out'}
        </h1>
        <p id={reasonId} className="text-sm text-muted-foreground">
          {failed
            ? 'You were away longer than the limit you chose, so your account is hidden until you are logged out. We keep trying. Check your connection, or try again now.'
            : 'You were away longer than the limit you chose.'}
        </p>
        {failed ? (
          <Button onClick={onRetry} className="justify-self-start">
            {translateUi('common', 'retry', 'Retry')}
          </Button>
        ) : (
          <Spinner size="sm" aria-hidden="true" />
        )}
      </div>
    </div>,
    document.body,
  );
}
