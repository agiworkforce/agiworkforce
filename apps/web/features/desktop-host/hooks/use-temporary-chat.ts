'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { onAppCommand } from '@shared/lib/app-commands';
import { useChatStore } from '@shared/stores/web-chat-store';

/**
 * File > New Temporary Chat opens a new chat that stays out of history.
 *
 * It opens `/chat` and sets the same pending flag the composer's Temporary chat
 * row sets, so the next send is temporary. The flag comes last: opening a new
 * chat over one that is still being saved clears it.
 */
export function useTemporaryChat(): void {
  const router = useRouter();
  useEffect(() => {
    return onAppCommand('new-temporary-chat', () => {
      router.push('/chat');
      useChatStore.getState().setPendingTemporaryChat(true);
    });
  }, [router]);
}
