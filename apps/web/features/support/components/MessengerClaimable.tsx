'use client';

import { useId, useRef } from 'react';
import { useClaimableConversations } from '../hooks/useClaimableConversations';
import styles from './Messenger.module.css';

/**
 * Conversations this browser started while signed out. Nothing is added to the
 * account on its own: the customer adds each one, after a confirmation that
 * says what that does.
 */
export function MessengerClaimable({ onClaimed }: { onClaimed: (conversationId: string) => void }) {
  const headingId = useId();
  const sectionRef = useRef<HTMLElement | null>(null);
  const { state, claimError, claim, dialog } = useClaimableConversations(onClaimed, sectionRef);
  const conversations = state.kind === 'ready' ? state.conversations : [];

  if (conversations.length === 0 && !claimError) return dialog;

  return (
    <section ref={sectionRef} aria-labelledby={headingId} tabIndex={-1}>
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
                  claim(summary.id);
                }}
              >
                Add to my account
              </button>
            </li>
          ))}
        </ul>
        {claimError ? (
          <p className={`${styles['errorText']} ${styles['notice']}`} role="alert">
            {claimError}
          </p>
        ) : null}
      </div>
      {dialog}
    </section>
  );
}
