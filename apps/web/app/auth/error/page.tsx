'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import type { CSSProperties } from 'react';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { Button, ButtonRow, Eyebrow, Ledger, Prose } from '@/features/marketing/components/system';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import {
  AUTH_ERROR_COPY,
  AUTH_ERROR_QUERY_PARAM,
  UNKNOWN_AUTH_ERROR_CODE,
  UNKNOWN_AUTH_ERROR_COPY,
  knownAuthErrorCode,
} from './auth-error-codes';

const STATEMENT_MAX_WIDTH = '30rem';

const statementStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  textAlign: 'center',
  gap: 'var(--agi-space-5)',
  maxWidth: STATEMENT_MAX_WIDTH,
  marginInline: 'auto',
};

const ledgerWrapStyle: CSSProperties = {
  width: '100%',
  textAlign: 'start',
};

function AuthErrorBody() {
  const searchParams = useSearchParams();
  const code = knownAuthErrorCode(searchParams.get(AUTH_ERROR_QUERY_PARAM));

  return (
    <section
      aria-labelledby="auth-error-title"
      style={{ padding: 'var(--agi-section-y-md) var(--agi-gutter)' }}
    >
      <div style={statementStyle}>
        <div>
          <Eyebrow>Authentication error</Eyebrow>
          <h1 className="agi-ds-h1" id="auth-error-title">
            Sign-in didn&rsquo;t complete.
          </h1>
        </div>
        <Prose>Something went wrong while authenticating you. Most issues clear up on retry.</Prose>
        <div style={ledgerWrapStyle}>
          <Ledger
            caption="Error detail"
            rows={[
              code
                ? { label: code, value: AUTH_ERROR_COPY[code] }
                : { label: UNKNOWN_AUTH_ERROR_CODE, value: UNKNOWN_AUTH_ERROR_COPY },
            ]}
          />
        </div>
        <ButtonRow>
          <Button href="/login">Try sign-in again</Button>
        </ButtonRow>
        <Prose size="sm">
          Still stuck? Email{' '}
          <a className="agi-ds-link" href={contactMailto()}>
            {CONTACT_EMAIL}
          </a>{' '}
          with the error code above.
        </Prose>
      </div>
    </section>
  );
}

export default function AuthErrorPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <Suspense fallback={null}>
          <AuthErrorBody />
        </Suspense>
      </main>
      <MarketingFooter />
    </div>
  );
}
