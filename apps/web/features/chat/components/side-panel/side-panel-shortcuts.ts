'use client';

import { useEffect } from 'react';
import {
  formatShortcutKeys,
  matchesShortcut,
  type ShortcutChord,
} from '@agiworkforce/unified-chat';
import { safePlatform } from '@shared/utils/browser-utils';

export const BROWSER_SHORTCUT: ShortcutChord = { key: 'B', ctrl: true, meta: true, shift: true };
export const SIDE_CHAT_SHORTCUT: ShortcutChord = { key: ';', ctrl: true, meta: true };

export function shortcutText(chord: ShortcutChord | undefined): string | undefined {
  if (!chord) return undefined;
  const isMac = safePlatform.isMac();
  return formatShortcutKeys(chord, isMac).join(isMac ? '' : '+');
}

export function useSidePanelShortcuts({
  onBrowser,
  onSideChat,
}: {
  onBrowser: (() => void) | null;
  onSideChat: (() => void) | null;
}): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      const isMac = safePlatform.isMac();
      const run =
        onBrowser && matchesShortcut(event, BROWSER_SHORTCUT, isMac)
          ? onBrowser
          : onSideChat && matchesShortcut(event, SIDE_CHAT_SHORTCUT, isMac)
            ? onSideChat
            : null;
      if (!run) return;
      event.preventDefault();
      run();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBrowser, onSideChat]);
}
