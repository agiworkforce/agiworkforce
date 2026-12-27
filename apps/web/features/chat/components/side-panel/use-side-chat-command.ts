'use client';

import { useEffect } from 'react';
import { getHostBridge } from '@agiworkforce/local-runtime-contract';
import { onAppCommand } from '@shared/lib/app-commands';

/** Keeps the desktop app's View menu in step with the side chat, and answers it. */
export function useSideChatCommand({
  available,
  open,
  toggle,
}: {
  available: boolean;
  open: boolean;
  toggle: () => void;
}): void {
  useEffect(() => {
    const host = getHostBridge();
    host?.setSideChatState?.({ available, open: available && open });
    return () => host?.setSideChatState?.({ available: false, open: false });
  }, [available, open]);

  useEffect(
    () => (available ? onAppCommand('toggle-side-chat', toggle) : undefined),
    [available, toggle],
  );
}
