'use client';

import { useRef, type RefObject } from 'react';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { Spinner } from '@agiworkforce/ui';
import { useClaimableConversations } from '../hooks/useClaimableConversations';
import { describeSupportFailure } from '../lib/conversation-client';
import {
  showMessengerView,
  type MessengerSessionEnd,
  type MessengerView,
} from '../lib/messenger-store';
import { supportSignInHref, supportSignInHrefForView } from '../lib/sign-in-return';
import styles from './Messenger.module.css';

function HomeButton({ buttonRef }: { buttonRef?: RefObject<HTMLButtonElement | null> }) {
  return (
    <button
      ref={buttonRef}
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

function SignInLink({ href }: { href: string }) {
  return (
    <a className={styles['textButton']} href={href}>
      Sign in to see your conversations
    </a>
  );
}

/**
 * Whoever asks does not hold the conversation. When this browser started it signed out and has
 * an account now, it can be added right here; otherwise nothing is said of it. The server decides
 * that: this tab may not know yet of a sign-in in another one.
 */
function MissingConversation({
  conversationId,
  signedIn,
  onAdded,
}: {
  conversationId: string;
  signedIn: boolean | null;
  onAdded: () => void;
}) {
  const homeRef = useRef<HTMLButtonElement | null>(null);
  const { state, claimError, claim, reload, dialog } = useClaimableConversations(onAdded, homeRef);

  if (state.kind === 'loading') return <Looking />;
  if (state.kind === 'error') {
    return (
      <div className={styles['notice']} role="alert">
        <p>{describeSupportFailure(state.failure, 'list')}</p>
        <button type="button" className={styles['secondaryButton']} onClick={reload}>
          Try again
        </button>
        {signedIn === false ? <SignInLink href={supportSignInHref(conversationId)} /> : null}
        <HomeButton />
      </div>
    );
  }
  if (!state.conversations.some((entry) => entry.id === conversationId)) {
    return (
      <div className={styles['notice']} role="alert">
        <p>{describeSupportFailure({ kind: 'not_found' })}</p>
        {signedIn === false ? <SignInLink href={supportSignInHref(conversationId)} /> : null}
        <HomeButton buttonRef={homeRef} />
        {dialog}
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

/** In place of the list or a conversation of an account whose session has just ended on this page. */
export function MessengerSessionEnded({
  how,
  view,
}: {
  how: MessengerSessionEnd;
  view: MessengerView;
}) {
  const { t } = useTranslation('auth');
  return (
    <div className={styles['notice']} role="alert">
      <p>
        {how === 'logged-out'
          ? t('loggedOutConversations', {
              defaultValue: 'You are logged out. Sign in again to see your conversations.',
            })
          : describeSupportFailure({ kind: 'unauthorized' })}
      </p>
      <SignInLink href={supportSignInHrefForView(view)} />
      <HomeButton />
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
  /** Null while the server has not said. */
  signedIn: boolean | null;
  /** Opened from an email link, which no longer works. */
  linkMode: boolean;
  onAdded: () => void;
}) {
  if (!linkMode && conversationId) {
    return (
      <MissingConversation
        key={conversationId}
        conversationId={conversationId}
        signedIn={signedIn}
        onAdded={onAdded}
      />
    );
  }
  return (
    <div className={styles['notice']} role="alert">
      <p>
        {!linkMode
          ? describeSupportFailure({ kind: 'not_found' })
          : signedIn === null
            ? 'This link has expired.'
            : signedIn
              ? 'This link has expired. Your conversations are on the support home.'
              : 'This link has expired. Sign in, or start a new conversation.'}
      </p>
      {signedIn === false ? <SignInLink href={supportSignInHref(conversationId)} /> : null}
      <HomeButton />
    </div>
  );
}
