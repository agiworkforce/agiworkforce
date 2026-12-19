'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import { useConfirmAction } from '@agiworkforce/ui';
import type { SupportConversationSummary } from '@agiworkforce/cloud-contracts/support';
import {
  claimSupportConversation,
  describeSupportFailure,
  listClaimableSupportConversations,
} from '../lib/conversation-client';
import styles from './Messenger.module.css';

/**
 * Conversations this browser started while signed out. Nothing is added to the
 * account on its own: the customer adds each one, after a confirmation that
 * says what that does.
 */
export function MessengerClaimable({ onClaimed }: { onClaimed: (conversationId: string) => void }) {
  const headingId = useId();
  const [conversations, setConversations] = useState<SupportConversationSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmAction();

  useEffect(() => {
    const controller = new AbortController();
    void listClaimableSupportConversations(controller.signal)
      .then((result) => {
        if (result.ok) setConversations(result.data.conversations);
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, []);

  const claim = useCallback(
    (summary: SupportConversationSummary) => {
      confirm({
        title: 'Add this conversation to your account?',
        description:
          'It will be attached to the account you are signed in to. The support team will see it with your account, and it will no longer belong to this browser. This cannot be undone from here.',
        confirmLabel: 'Add to my account',
        onConfirm: async () => {
          setError(null);
          const result = await claimSupportConversation(summary.id);
          if (!result.ok) {
            setError(describeSupportFailure(result.failure));
            return;
          }
          setConversations((current) => current.filter((entry) => entry.id !== summary.id));
          onClaimed(result.data.conversation.id);
        },
      });
    },
    [confirm, onClaimed],
  );

  if (conversations.length === 0 && !error) return dialog;

  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className={styles['sectionLabel']}>
        Conversations from this browser while signed out
      </h3>
      <div className={styles['card']}>
        <ul className={styles['list']}>
          {conversations.map((summary) => (
            <li key={summary.id} className={styles['claimRow']}>
              <span className={styles['rowMain']}>
                <span className={styles['rowTitle']}>
                  {summary.title ?? summary.lastMessagePreview ?? 'Support conversation'}
                </span>
                {summary.case ? (
                  <span className={styles['rowPreview']}>{summary.case.statusLabel}</span>
                ) : null}
              </span>
              <button
                type="button"
                className={styles['secondaryButton']}
                onClick={() => {
                  claim(summary);
                }}
              >
                Add to my account
              </button>
            </li>
          ))}
        </ul>
        {error ? (
          <p className={`${styles['errorText']} ${styles['notice']}`} role="alert">
            {error}
          </p>
        ) : null}
      </div>
      {dialog}
    </section>
  );
}
