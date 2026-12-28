'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupportConversationSummary } from '@agiworkforce/cloud-contracts/support';
import { listSupportConversations, type SupportRequestFailure } from '../lib/conversation-client';
import { browserAccount } from '../lib/browser-account';
import { useShownAccount } from './useShownAccount';

export type ConversationListState =
  | { kind: 'loading' }
  | { kind: 'ready'; conversations: SupportConversationSummary[]; nextCursor: string | null }
  | { kind: 'error'; failure: SupportRequestFailure };

export interface SupportConversationList {
  state: ConversationListState;
  loadingMore: boolean;
  refresh: () => void;
  loadMore: () => void;
}

/** The caller's conversations, newest first, read again whenever the messenger opens. */
export function useSupportConversations(active: boolean): SupportConversationList {
  const [state, setState] = useState<ConversationListState>({ kind: 'loading' });
  const [loadingMore, setLoadingMore] = useState(false);
  const [nonce, setNonce] = useState(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const refresh = useCallback(() => {
    setNonce((value) => value + 1);
  }, []);
  const olderRef = useRef<AbortController | null>(null);
  const startOver = useCallback(() => {
    olderRef.current?.abort();
    setLoadingMore(false);
    setState({ kind: 'loading' });
    refresh();
  }, [refresh]);
  const { noteShown } = useShownAccount(active, startOver);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void listSupportConversations({ signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (!result.ok && result.failure.kind === 'account_changed') {
          startOver();
          return;
        }
        noteShown(result.ok ? result.asker.account : browserAccount());
        setState(
          result.ok
            ? {
                kind: 'ready',
                conversations: result.data.conversations,
                nextCursor: result.data.nextCursor,
              }
            : { kind: 'error', failure: result.failure },
        );
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [active, nonce, noteShown, startOver]);

  const loadMore = useCallback(() => {
    const current = stateRef.current;
    if (current.kind !== 'ready' || !current.nextCursor || loadingMore) return;
    const controller = new AbortController();
    olderRef.current = controller;
    setLoadingMore(true);
    void listSupportConversations({ cursor: current.nextCursor, signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setLoadingMore(false);
        if (!result.ok) {
          if (result.failure.kind === 'account_changed') startOver();
          return;
        }
        setState((previous) => {
          if (previous.kind !== 'ready') return previous;
          const seen = new Set(previous.conversations.map((entry) => entry.id));
          return {
            kind: 'ready',
            conversations: [
              ...previous.conversations,
              ...result.data.conversations.filter((entry) => !seen.has(entry.id)),
            ],
            nextCursor: result.data.nextCursor,
          };
        });
      })
      .catch(() => undefined);
  }, [loadingMore, startOver]);

  return { state, loadingMore, refresh, loadMore };
}
