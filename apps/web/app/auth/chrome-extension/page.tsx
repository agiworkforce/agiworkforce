'use client';

import Link from 'next/link';
import { useSession } from '@/lib/identity/client';
import {
  CREATE_ACCOUNT_LABEL,
  webEntryHref,
  webSignInHref,
} from '@/features/marketing/components/system/nav';
import { EntryPage } from '@/features/site/entry/EntryPage';
import { LinkedCard } from '@/features/site/entry/LinkedCard';
import { AGI_END, CHROME_END } from '@/features/site/entry/EndMarks';
import styles from '@/features/site/entry/entry.module.css';

const RETURN_PATH = '/auth/chrome-extension';

export default function ChromeExtensionAuthCompletePage() {
  const { isLoaded, isSignedIn } = useSession();

  return (
    <EntryPage>
      <LinkedCard
        from={CHROME_END}
        to={AGI_END}
        state={isLoaded && isSignedIn ? 'joined' : 'waiting'}
        labelledBy="chrome-auth-title"
      >
        <div>
          <p className={styles['kicker']}>Extension</p>
          <h1 className="s-h2" id="chrome-auth-title">
            {!isLoaded
              ? 'Checking your account.'
              : isSignedIn
                ? 'Signed in to AGI Cloud.'
                : 'Sign in to continue.'}
          </h1>
        </div>
        {!isLoaded ? (
          <p className="s-copy" role="status">
            Checking your Cloud session…
          </p>
        ) : isSignedIn ? (
          <p className="s-copy" role="status">
            Return to the AGI side panel in Chrome to continue with your account.
          </p>
        ) : (
          <>
            <p className="s-copy" role="alert">
              Sign in on the web so OAuth and your existing AGI session can be securely shared with
              the extension.
            </p>
            <div className={`s-actions ${styles['actions']}`}>
              <Link href={webSignInHref(RETURN_PATH)} className="s-btn">
                Sign in to Cloud
              </Link>
              <Link href={webEntryHref(RETURN_PATH)} className="s-btn" data-kind="line">
                {CREATE_ACCOUNT_LABEL}
              </Link>
            </div>
          </>
        )}
      </LinkedCard>
    </EntryPage>
  );
}
