'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { Spinner } from '@agiworkforce/ui';

import { browserSupportsPasskeys } from '@/lib/identity/passkey-support';

import { useAuthCopy } from './authCopy';
import { AuthDivider } from './AuthDivider';
import { AuthLegalFooter } from './AuthLegalFooter';
import { AuthPhaseStatus } from './AuthPhaseStatus';
import { AuthProviderButtons } from './AuthProviderButtons';
import { AuthSignupAgreement } from './AuthSignupAgreement';
import { AuthStepFrame } from './AuthStepFrame';
import { readLastUsedAuthMethod, type AuthLastUsed } from './lastUsedMethod';
import {
  AUTH_BADGE_CLASS,
  AUTH_ENTRY_CHOICES_CLASS,
  AUTH_ENTRY_LOG_IN_CLASS,
  AUTH_ENTRY_SIGN_UP_CLASS,
  AUTH_ERROR_CLASS,
  AUTH_PROVIDER_BUTTON_CLASS,
  AUTH_PROVIDER_LABEL_CLASS,
  AUTH_PROVIDER_STACK_CLASS,
} from './authStyles';
import type { AuthEntry, AuthPhase, AuthProvider, AuthProviderId } from './authContract';

/**
 * The first screen. Most people go on with a provider, so an address is asked for only after they
 * choose to log in or sign up with one. Both lead to the same address step: the account decides
 * what comes next, so a wrong choice here never locks anybody out.
 */
export function AuthEntryStep({
  providers,
  hostWayIn,
  ready,
  phase,
  error,
  providerPending,
  focusHeading = false,
  onChoose,
  onStartProvider,
  passkeySignIn = false,
  onStartPasskey,
}: {
  providers: readonly AuthProvider[];
  hostWayIn?: ReactNode;
  ready: boolean;
  phase: AuthPhase;
  error: string | null;
  providerPending: AuthProviderId | null;
  focusHeading?: boolean;
  onChoose: (entry: AuthEntry) => void;
  onStartProvider: (provider: AuthProviderId) => void;
  passkeySignIn?: boolean;
  onStartPasskey?: () => void;
}) {
  const copy = useAuthCopy();
  const agreementId = useId();
  const [passkeysSupported, setPasskeysSupported] = useState(false);
  const [lastUsed, setLastUsed] = useState<AuthLastUsed | null>(null);
  useEffect(() => {
    setPasskeysSupported(browserSupportsPasskeys());
    setLastUsed(readLastUsedAuthMethod());
  }, []);
  const busy = phase !== 'idle';
  const held = busy || !ready || providerPending !== null;
  const startPasskey = passkeySignIn && passkeysSupported ? onStartPasskey : undefined;
  const lastMethod = lastUsed?.kind === 'method' ? lastUsed.method : null;
  const lastUsedLabel = copy.text('flow.lastUsed', 'Last used');
  const otherWaysOffered = providers.length > 0 || startPasskey !== undefined;

  return (
    <AuthStepFrame
      heading={copy.text('flow.heading.entry', 'Log in or sign up')}
      focusHeading={focusHeading}
      footer={<AuthLegalFooter />}
    >
      {hostWayIn}
      <AuthProviderButtons
        providers={providers}
        pending={providerPending}
        disabled={busy || !ready}
        lastUsed={lastUsed?.kind === 'provider' ? lastUsed.provider : null}
        lastUsedLabel={lastUsedLabel}
        onStart={onStartProvider}
        describedBy={agreementId}
      />

      {startPasskey ? (
        <div
          className={
            providers.length > 0 ? `${AUTH_PROVIDER_STACK_CLASS} mt-2.5` : AUTH_PROVIDER_STACK_CLASS
          }
        >
          <button
            type="button"
            className={AUTH_PROVIDER_BUTTON_CLASS}
            disabled={held}
            aria-busy={phase === 'passkey_requested' || undefined}
            aria-describedby={agreementId}
            onClick={startPasskey}
          >
            {phase === 'passkey_requested' ? <Spinner size="sm" /> : null}
            <span className={AUTH_PROVIDER_LABEL_CLASS}>
              {copy.text('flow.passkey.cta', 'Sign in with a passkey or security key')}
            </span>
            {lastMethod === 'passkey' ? (
              <span className={AUTH_BADGE_CLASS}>{lastUsedLabel}</span>
            ) : null}
          </button>
        </div>
      ) : null}

      {otherWaysOffered ? <AuthDivider /> : null}

      <div className={AUTH_ENTRY_CHOICES_CLASS}>
        <button
          type="button"
          className={AUTH_ENTRY_LOG_IN_CLASS}
          disabled={held}
          onClick={() => onChoose('log_in')}
        >
          {copy.text('login', 'Log In')}
          {lastMethod === 'password' || lastMethod === 'email_code' ? (
            <span className={AUTH_BADGE_CLASS}>{lastUsedLabel}</span>
          ) : null}
        </button>
        <button
          type="button"
          className={AUTH_ENTRY_SIGN_UP_CLASS}
          disabled={held}
          onClick={() => onChoose('sign_up')}
        >
          {copy.text('signUp', 'Sign Up')}
        </button>
      </div>

      {error ? (
        <p role="alert" className={AUTH_ERROR_CLASS}>
          {error}
        </p>
      ) : null}

      <AuthSignupAgreement id={agreementId} />

      <AuthPhaseStatus phase={phase} />
    </AuthStepFrame>
  );
}
