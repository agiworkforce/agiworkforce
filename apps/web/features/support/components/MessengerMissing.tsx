'use client';

import { Spinner } from '@agiworkforce/ui';
import { useClaimableConversations } from '../hooks/useClaimableConversations';
import { describeSupportFailure } from '../lib/conversation-client';
import { showMessengerView } from '../lib/messenger-store';
import styles from './Messenger.module.css';

function HomeButton() {
  return (
    <button
      type="button"
      className={styles['secondaryButton']}
      onClick={() => {
        showMessengerView({ kind: 'home' });
      }}
    >
      Go to support home
    </button>
  );
}

function Looking() {
  return (
    <div className={styles['loadingRow']} role="status">
      <Spinner size="sm" aria-hidden="true" />
      Loading the conversation
    </div>
  );
}

/**
 * The signed-in account does not hold the conversation. When this browser started it signed
 * out, it can be added right here; otherwise nothing is said of it.
 */
function MissingFromAccount({
  conversationId,
  onAdded,
}: {
  conversationId: string;
  onAdded: () => void;
}) {
  const { state, claimError, claim, reload, dialog } = useClaimableConversations(onAdded);

  if (state.kind === 'loading') return <Looking />;
  if (state.kind === 'error') {
    return (
      <div className={styles['notice']} role="alert">
        <p>{describeSupportFailure(state.failure, 'list')}</p>
        <button type="button" className={styles['secondaryButton']} onClick={reload}>
          Try again
        </button>
        <HomeButton />
      </div>
    );
  }
  if (!state.conversations.some((entry) => entry.id === conversationId)) {
    return (
      <div className={styles['notice']} role="alert">
        <p>{describeSupportFailure({ kind: 'not_found' })}</p>
        <HomeButton />
      </div>
    );
  }
  return (
    <div className={styles['notice']}>
      <p role="status">
        You started this conversation in this browser before you signed in. Add it to your account
        to read it and go on with it.
      </p>
      <button
        type="button"
        className={styles['primaryButton']}
        onClick={() => {
          claim(conversationId);
        }}
      >
        Add to my account
      </button>
      {claimError ? (
        <p className={styles['errorText']} role="alert">
          {claimError}
        </p>
      ) : null}
      <HomeButton />
      {dialog}
    </div>
  );
}

/** In place of a conversation the server does not give to whoever asks, with a way on. */
export function MessengerMissing({
  conversationId,
  signedIn,
  linkMode,
  onAdded,
}: {
  conversationId: string | null;
  /** Null until the account context has loaded. */
  signedIn: boolean | null;
  /** Opened from an email link, which no longer works. */
  linkMode: boolean;
  onAdded: () => void;
}) {
  if (signedIn === null) return <Looking />;
  if (signedIn && !linkMode && conversationId) {
    return (
      <MissingFromAccount key={conversationId} conversationId={conversationId} onAdded={onAdded} />
    );
  }
  return (
    <div className={styles['notice']} role="alert">
      <p>
        {!linkMode
          ? describeSupportFailure({ kind: 'not_found' })
          : signedIn
            ? 'This link has expired. Your conversations are on the support home.'
            : 'This link has expired. Sign in, or start a new conversation.'}
      </p>
      {signedIn ? null : (
        <a className={styles['textButton']} href="/login">
          Sign in to see your conversations
        </a>
      )}
      <HomeButton />
    </div>
  );
}
