'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Action } from '@/features/site/components/Action';
import { EntryCard, EntryPage } from '@/features/site/entry/EntryPage';
import styles from '@/features/site/entry/entry.module.css';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import {
  AUTH_ERROR_COPY,
  AUTH_ERROR_QUERY_PARAM,
  UNKNOWN_AUTH_ERROR_CODE,
  UNKNOWN_AUTH_ERROR_COPY,
  knownAuthErrorCode,
} from './auth-error-codes';

function AuthErrorBody() {
  const searchParams = useSearchParams();
  const code = knownAuthErrorCode(searchParams.get(AUTH_ERROR_QUERY_PARAM));

  return (
    <EntryCard labelledBy="auth-error-title">
      <div>
        <p className={styles['kicker']}>Authentication error</p>
        <h1 className="s-h2" id="auth-error-title">
          Sign-in didn&rsquo;t complete.
        </h1>
      </div>
      <p className="s-copy">
        Something went wrong while authenticating you. Most issues clear up on retry.
      </p>
      <dl className={styles['panel']} aria-label="Error detail">
        <dt className="s-mono">{code ?? UNKNOWN_AUTH_ERROR_CODE}</dt>
        <dd>{code ? AUTH_ERROR_COPY[code] : UNKNOWN_AUTH_ERROR_COPY}</dd>
      </dl>
      <Action href="/login">Try sign-in again</Action>
      <p className={styles['foot']}>
        Still stuck? Email{' '}
        <a className="s-link" href={contactMailto()}>
          {CONTACT_EMAIL}
        </a>{' '}
        with the error code above.
      </p>
    </EntryCard>
  );
}

export default function AuthErrorPage() {
  return (
    <EntryPage>
      <Suspense fallback={null}>
        <AuthErrorBody />
      </Suspense>
    </EntryPage>
  );
}
