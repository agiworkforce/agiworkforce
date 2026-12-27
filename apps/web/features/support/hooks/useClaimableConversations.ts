'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useConfirmAction } from '@agiworkforce/ui';
import type { SupportConversationSummary } from '@agiworkforce/cloud-contracts/support';
import {
  claimSupportConversation,
  describeSupportFailure,
  listClaimableSupportConversations,
  type SupportRequestFailure,
} from '../lib/conversation-client';

export type ClaimableState =
  | { kind: 'loading' }
  | { kind: 'ready'; conversations: SupportConversationSummary[] }
  | { kind: 'error'; failure: SupportRequestFailure };

export interface ClaimableConversations {
  state: ClaimableState;
  /** Why the last one could not be added. */
  claimError: string | null;
  /** Asks first, then adds the conversation to the account. */
  claim: (conversationId: string) => void;
  reload: () => void;
  dialog: ReactNode;
}

/**
 * The conversations this browser started while signed out, which the signed-in customer may
 * add to their account. The server knows them by the browser's own cookie, so an account
 * learns of none that was started elsewhere.
 */
export function useClaimableConversations(
  onClaimed: (conversationId: string) => void,
): ClaimableConversations {
  const [state, setState] = useState<ClaimableState>({ kind: 'loading' });
  const [claimError, setClaimError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const { confirm, dialog } = useConfirmAction();

  useEffect(() => {
    const controller = new AbortController();
    void listClaimableSupportConversations(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState(
          result.ok
            ? { kind: 'ready', conversations: result.data.conversations }
            : { kind: 'error', failure: result.failure },
        );
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [nonce]);

  const reload = useCallback(() => {
    setState({ kind: 'loading' });
    setNonce((value) => value + 1);
  }, []);

  const claim = useCallback(
    (conversationId: string) => {
      confirm({
        title: 'Add this conversation to your account?',
        description:
          'It will be attached to the account you are signed in to. The support team will see it with your account, and it will no longer belong to this browser. This cannot be undone from here.',
        confirmLabel: 'Add to my account',
        onConfirm: async () => {
          setClaimError(null);
          const result = await claimSupportConversation(conversationId);
          if (!result.ok) {
            setClaimError(describeSupportFailure(result.failure));
            return;
          }
          setState((current) =>
            current.kind === 'ready'
              ? {
                  kind: 'ready',
                  conversations: current.conversations.filter(
                    (entry) => entry.id !== conversationId,
                  ),
                }
              : current,
          );
          onClaimed(conversationId);
        },
      });
    },
    [confirm, onClaimed],
  );

  return { state, claimError, claim, reload, dialog };
}
