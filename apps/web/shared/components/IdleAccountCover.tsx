'use client';

import { useEffect } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Spinner,
  translateUi,
} from '@agiworkforce/ui';

const KEYS_THE_COVER_NEEDS: ReadonlySet<string> = new Set(['Tab', 'Enter', ' ']);

const keepOpen = (event: Event) => event.preventDefault();

/**
 * Hides the account from the moment its inactivity limit is up until its log out has gone through:
 * nobody is known to be watching, and whoever comes first need not be its owner. It cannot be
 * closed, and what the page holds, unsent words included, stays underneath.
 */
export function IdleAccountCover({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  useEffect(() => {
    // The page's own shortcuts would open its search and menus on top.
    const holdBack = (event: KeyboardEvent) => {
      if (!KEYS_THE_COVER_NEEDS.has(event.key)) event.stopImmediatePropagation();
    };
    window.addEventListener('keydown', holdBack, true);
    return () => window.removeEventListener('keydown', holdBack, true);
  }, []);

  return (
    <Dialog open>
      <DialogContent
        role="alertdialog"
        hideCloseButton
        disableAnimation
        overlayProps={{ className: 'bg-background' }}
        onEscapeKeyDown={keepOpen}
        onPointerDownOutside={keepOpen}
        onInteractOutside={keepOpen}
      >
        <DialogTitle>{failed ? 'We could not log you out yet' : 'Logging you out'}</DialogTitle>
        <DialogDescription>
          {failed
            ? 'You were away longer than the limit you chose, so your account is hidden until you are logged out. We keep trying. Check your connection, or try again now.'
            : 'You were away longer than the limit you chose.'}
        </DialogDescription>
        {failed ? (
          <Button onClick={onRetry} className="justify-self-start">
            {translateUi('common', 'retry', 'Retry')}
          </Button>
        ) : (
          <Spinner size="sm" aria-hidden="true" />
        )}
      </DialogContent>
    </Dialog>
  );
}
