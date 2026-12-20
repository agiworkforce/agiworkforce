'use client';

import { useEffect } from 'react';

import { useStyleStore } from '@features/chat/stores/style-store';

/**
 * Reads the signed-in account's response styles into the store: on mount, when the signed-in
 * user changes, and after the store was emptied for an account change. The store discards a
 * read that was sent before it was emptied, so without the last one a user id that moves ahead
 * of the cleanup would leave the next account's list unread.
 */
export function useAccountResponseStyles(signedInUserId: string | null): void {
  const hydrateStylesFromServer = useStyleStore((s) => s.hydrateFromServer);
  const accountEpoch = useStyleStore((s) => s.accountEpoch);
  useEffect(() => {
    void hydrateStylesFromServer();
  }, [hydrateStylesFromServer, signedInUserId, accountEpoch]);
}
