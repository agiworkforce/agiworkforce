'use client';

import { useCallback, useEffect, useState, type ReactNode, type RefObject } from 'react';
import { useConfirmAction } from '@agiworkforce/ui';
import type { SupportConversationSummary } from '@agiworkforce/cloud-contracts/support';
import { browserAccount, currentAsker } from '../lib/browser-account';
import {
  claimSupportConversation,
  describeSupportFailure,
  listClaimableSupportConversations,
  type SupportRequestFailure,
} from '../lib/conversation-client';
import { useShownAccount } from './useShownAccount';

export type ClaimableState =
  | { kind: 'loading' }
  | { kind: 'ready'; conversations: SupportConversationSummary[] }
  | { kind: 'error'; failure: SupportRequestFailure };

export interface ClaimableConversations {
  state: ClaimableState;
  /** Why the last one could not be added. */
  claimError: string | null;
  /** Asks first, then adds the conversation to the account that was asked. */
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
  /** Takes keyboard focus when the button that asked is gone with its conversation. */
  fallbackFocusRef: RefObject<HTMLElement | null>,
): ClaimableConversations {
  const [state, setState] = useState<ClaimableState>({ kind: 'loading' });
  const [claimError, setClaimError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const { confirm, dismiss, dialog } = useConfirmAction();
  const startOver = useCallback(() => {
    dismiss();
    setClaimError(null);
    setNonce((value) => value + 1);
  }, [dismiss]);
  const { noteShown } = useShownAccount(true, startOver);

  useEffect(() => {
    const controller = new AbortController();
    void listClaimableSupportConversations(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (!result.ok && result.failure.kind === 'account_changed') {
          startOver();
          return;
        }
        noteShown(result.ok ? result.asker.account : browserAccount());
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
  }, [nonce, noteShown, startOver]);

  const reload = useCallback(() => {
    setState({ kind: 'loading' });
    setNonce((value) => value + 1);
  }, []);

  const claim = useCallback(
    (conversationId: string) => {
      const opener = document.activeElement;
      const asked = currentAsker();
      confirm({
        title: 'Add this conversation to your account?',
        description:
          'It will be attached to the account you are signed in to. The support team will see it with your account, and it will no longer belong to this browser. This cannot be undone from here.',
        confirmLabel: 'Add to my account',
        getRestoreTarget: () =>
          opener instanceof HTMLElement && opener.isConnected ? opener : fallbackFocusRef.current,
        onConfirm: async () => {
          setClaimError(null);
          const result = await claimSupportConversation(conversationId, asked);
          if (!result.ok && result.failure.kind === 'account_changed') {
            startOver();
            return;
          }
          if (!result.ok) setClaimError(describeSupportFailure(result.failure));
          if (!result.ok && result.failure.kind !== 'not_found') return;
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
          if (result.ok) onClaimed(conversationId);
        },
      });
    },
    [confirm, fallbackFocusRef, onClaimed, startOver],
  );

  return { state, claimError, claim, reload, dialog };
}
