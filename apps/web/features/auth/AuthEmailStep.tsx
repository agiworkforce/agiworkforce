'use client';

import { useEffect, useId, useState } from 'react';

import { browserSupportsPasskeys } from '@/lib/identity/passkey-support';

import { useAuthCopy } from './authCopy';
import { AuthField } from './AuthField';
import { AuthLegalFooter } from './AuthLegalFooter';
import { AuthPhaseStatus } from './AuthPhaseStatus';
import { AuthSignupAgreement } from './AuthSignupAgreement';
import { AuthStepFrame } from './AuthStepFrame';
import { AuthSubmitButton } from './AuthSubmitButton';
import { AUTH_ERROR_CLASS, AUTH_QUIET_BUTTON_CLASS, AUTH_STEP_LINKS_CLASS } from './authStyles';
import type { AuthEntry, AuthPhase } from './authContract';

export function AuthEmailStep({
  entry,
  ready,
  phase,
  error,
  fieldError,
  retryOffered = false,
  onSubmit,
  onRetry,
  onBack,
}: {
  entry: AuthEntry;
  ready: boolean;
  phase: AuthPhase;
  error: string | null;
  fieldError: string | null;
  retryOffered?: boolean;
  onSubmit: (email: string) => void;
  onRetry?: () => void;
  onBack: () => void;
}) {
  const copy = useAuthCopy();
  const agreementId = useId();
  const [email, setEmail] = useState('');
  const [attemptedEmail, setAttemptedEmail] = useState('');
  const [passkeysSupported, setPasskeysSupported] = useState(false);
  useEffect(() => setPasskeysSupported(browserSupportsPasskeys()), []);
  const busy = phase !== 'idle';
  const waitingInBrowser = phase === 'browser' || phase === 'enterprise_browser';

  const attempt = (action: () => void) => {
    setAttemptedEmail(email);
    action();
  };

  return (
    <AuthStepFrame
      heading={entry === 'sign_up' ? copy.text('signUp', 'Sign Up') : copy.text('login', 'Log In')}
      footer={<AuthLegalFooter />}
    >
      <form
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          attempt(() => onSubmit(email.trim()));
        }}
      >
        <AuthField
          label={copy.text('flow.email.label', 'Email address')}
          type="email"
          name="email"
          inputMode="email"
          autoComplete={passkeysSupported ? 'email webauthn' : 'email'}
          autoFocus
          required
          placeholder={copy.text('flow.email.placeholder', 'you@example.com')}
          value={email}
          error={fieldError}
          disabled={busy}
          onChange={(event) => setEmail(event.target.value)}
        />

        {error ? (
          <p role="alert" className={AUTH_ERROR_CLASS}>
            {error}
          </p>
        ) : null}

        <AuthSubmitButton
          label={copy.text('flow.continue', 'Continue')}
          busy={busy && !waitingInBrowser}
          disabled={!ready || waitingInBrowser}
          describedBy={agreementId}
        />
      </form>

      <AuthSignupAgreement id={agreementId} />

      <AuthPhaseStatus phase={phase} />

      <div className={AUTH_STEP_LINKS_CLASS}>
        <button type="button" className={AUTH_QUIET_BUTTON_CLASS} disabled={busy} onClick={onBack}>
          {copy.text('flow.back', 'Back')}
        </button>
        {retryOffered && onRetry && email === attemptedEmail ? (
          <button
            type="button"
            className={AUTH_QUIET_BUTTON_CLASS}
            disabled={busy}
            onClick={() => attempt(onRetry)}
          >
            {copy.text('flow.retry', 'Try again')}
          </button>
        ) : null}
      </div>
    </AuthStepFrame>
  );
}
