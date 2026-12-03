'use client';

import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';

import { CANONICAL_POLICY_ROUTES, POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import {
  AUTH_CHECKBOX_CLASS,
  AUTH_CHECK_NOTE_CLASS,
  AUTH_CHECK_ROW_CLASS,
  AUTH_OPTIONAL_CONSENT_CLASS,
  AUTH_PRIMARY_BUTTON_CLASS,
} from '@/features/auth/authStyles';
import { AuthMarketingEmailConsent } from '@/features/auth/AuthMarketingEmailConsent';
import {
  MarketingEmailGrantProvider,
  useMarketingEmailChoice,
} from '@/features/auth/marketingEmailChoice';

import {
  clearSignupAttemptMarkers,
  hasCurrentTermsGateMarker,
  writeSignupAttemptMarkers,
} from './signupAttemptMarkers';

export { TERMS_GATE_STORAGE_KEY } from './signupAttemptMarkers';

export function TermsGate({
  children,
  blockedMessage = 'Accept the terms above to create an account. Local Mode stays free and needs no account.',
  restorePreAuthMarker = true,
  confirmationLabel,
  offerMarketingEmail = false,
  optedOutBySignal = false,
}: {
  children: ReactNode;
  blockedMessage?: ReactNode;
  restorePreAuthMarker?: boolean;
  confirmationLabel?: string;
  offerMarketingEmail?: boolean;
  optedOutBySignal?: boolean;
}) {
  const [accepted, setAccepted] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const marketingEmail = useMarketingEmailChoice(optedOutBySignal);
  const checkboxId = useId();
  const labelId = useId();
  const noteId = useId();
  const marketingEmailGrant =
    offerMarketingEmail && marketingEmail.wanted ? POLICY_LAST_UPDATED.privacy : null;

  useEffect(() => {
    if (restorePreAuthMarker && hasCurrentTermsGateMarker()) setAccepted(true);
    setHydrated(true);
  }, [restorePreAuthMarker]);

  const onToggle = (next: boolean) => {
    setAccepted(next);
    if (next) writeSignupAttemptMarkers();
    else clearSignupAttemptMarkers();
  };

  return (
    <div className={confirmationLabel ? 'flex flex-col' : 'flex flex-col gap-5'}>
      <label htmlFor={checkboxId} className={AUTH_CHECK_ROW_CLASS}>
        <input
          id={checkboxId}
          type="checkbox"
          checked={accepted}
          disabled={!hydrated || confirmed}
          aria-labelledby={labelId}
          aria-describedby={noteId}
          onChange={(event) => onToggle(event.target.checked)}
          className={AUTH_CHECKBOX_CLASS}
        />
        <span id={labelId}>
          I agree to the{' '}
          <PageLink
            href={CANONICAL_POLICY_ROUTES.terms}
            target="_blank"
            rel="noopener noreferrer"
            className="auth-inline rounded-compact text-text-primary underline underline-offset-4"
          >
            Terms of Service
          </PageLink>{' '}
          and acknowledge the{' '}
          <PageLink
            href={CANONICAL_POLICY_ROUTES.privacy}
            target="_blank"
            rel="noopener noreferrer"
            className="auth-inline rounded-compact text-text-primary underline underline-offset-4"
          >
            Privacy Policy
          </PageLink>
          .
        </span>
      </label>
      <p id={noteId} className={AUTH_CHECK_NOTE_CLASS}>
        Terms include arbitration and a class-action waiver.
      </p>

      {offerMarketingEmail ? (
        <AuthMarketingEmailConsent
          choice={marketingEmail}
          disabled={!hydrated || confirmed}
          className={AUTH_OPTIONAL_CONSENT_CLASS}
          optionalTag
        />
      ) : null}

      {confirmationLabel && !confirmed ? (
        <button
          type="button"
          className={AUTH_PRIMARY_BUTTON_CLASS}
          disabled={!hydrated || !accepted}
          onClick={() => setConfirmed(true)}
        >
          {confirmationLabel}
        </button>
      ) : accepted ? (
        <div className={confirmationLabel ? 'mt-8' : undefined}>
          <MarketingEmailGrantProvider value={marketingEmailGrant}>
            {children}
          </MarketingEmailGrantProvider>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="terms-gate-blocked" role="status">
          {blockedMessage}
        </p>
      )}
    </div>
  );
}
