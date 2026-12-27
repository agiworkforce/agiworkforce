'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { LifecycleStatus } from '@agiworkforce/types';

import {
  browserSignInIsPending,
  useBrowserSignInState,
} from '@/features/desktop-host/lib/browser-sign-in';

import {
  clearSignupAttemptMarkers,
  writeSignupAttemptMarkers,
} from '@/app/signup/signupAttemptMarkers';
import {
  classifyAuthError,
  isRetryableAuthError,
  type AuthErrorKind,
} from '@/lib/auth/error-taxonomy';
import { AuthCodeStep } from './AuthCodeStep';
import { AuthEmailStep } from './AuthEmailStep';
import { AuthEntryStep } from './AuthEntryStep';
import { AuthNewPasswordStep } from './AuthNewPasswordStep';
import { AuthNoticeStep } from './AuthNoticeStep';
import { AuthPasswordStep } from './AuthPasswordStep';
import { AuthSecondFactorStep } from './AuthSecondFactorStep';
import { IdentityBotProtection, useIdentityAuthClient } from './IdentityAuthAdapter';
import { useAuthCopy } from './authCopy';
import { rememberAuthMethod } from './lastUsedMethod';
import {
  AUTH_ACCOUNT_CHECK_TIMEOUT_MS,
  AUTH_RESEND_COOLDOWN_SECONDS,
  type AuthEntry,
  type AuthMethodId,
  type AuthPhase,
  type AuthProvider,
  type AuthProviderId,
  type AuthRedirects,
  type AuthResult,
  type AuthSecondFactor,
  type AuthStep,
} from './authContract';

const INITIAL_STEP: AuthStep = { kind: 'email' };
const RESTING_PHASE = 'idle' satisfies Extract<LifecycleStatus, 'idle'> & AuthPhase;

export function AuthFlow({
  providers,
  passkeySignIn = false,
  mfaEmailFallback = false,
  redirects,
  hostWayIn,
}: {
  providers: readonly AuthProvider[];
  passkeySignIn?: boolean;
  mfaEmailFallback?: boolean;
  redirects: AuthRedirects;
  hostWayIn?: ReactNode;
}) {
  const client = useIdentityAuthClient(redirects, {
    mfaEmailFallback,
    onSignUpStarted: writeSignupAttemptMarkers,
  });
  const copy = useAuthCopy();

  const [step, setStep] = useState<AuthStep>(INITIAL_STEP);
  const [entry, setEntry] = useState<AuthEntry | null>(null);
  const [cameBack, setCameBack] = useState(false);
  const [phase, setPhase] = useState<AuthPhase>(RESTING_PHASE);
  const [providerPending, setProviderPending] = useState<AuthProviderId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<AuthErrorKind | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState<number | null>(null);
  const lastAction = useRef<{ action: () => Promise<AuthResult>; phase: AuthPhase } | null>(null);
  const inFlight = useRef(false);
  const attempt = useRef(0);
  const browserWasPending = useRef(false);

  const browserSignIn = useBrowserSignInState();
  const browserPending = browserSignInIsPending(browserSignIn);
  const visiblePhase = browserPending && phase === RESTING_PHASE ? 'browser' : phase;
  const busy = visiblePhase !== RESTING_PHASE;

  useEffect(() => {
    if (browserPending) {
      browserWasPending.current = true;
      return;
    }
    if (!browserWasPending.current && phase !== 'browser' && phase !== 'enterprise_browser') return;
    browserWasPending.current = false;
    attempt.current += 1;
    inFlight.current = false;
    lastAction.current = null;
    clearSignupAttemptMarkers();
    setProviderPending(null);
    setPhase(RESTING_PHASE);
  }, [browserPending, phase]);

  const clearMessages = useCallback(() => {
    setError(null);
    setErrorKind(null);
    setFieldError(null);
    setRetryAfterSeconds(null);
  }, []);

  const apply = useCallback((result: AuthResult) => {
    if (result.status === 'next') {
      lastAction.current = null;
      setStep(result.step);
      return;
    }
    if (result.status === 'failed') {
      setErrorKind(result.kind);
      setRetryAfterSeconds(result.retryAfterSeconds ?? null);
      if (result.field) setFieldError(result.message);
      else setError(result.message);
    }
  }, []);

  const providerReturnRead = useRef(false);
  useEffect(() => {
    if (!client.isReady || providerReturnRead.current) return;
    providerReturnRead.current = true;
    const returned = client.readProviderReturn();
    if (returned) {
      clearSignupAttemptMarkers();
      apply(returned);
    }
  }, [apply, client]);

  const run = useCallback(
    async (action: () => Promise<AuthResult>, nextPhase: AuthPhase) => {
      if (inFlight.current || busy || !client.isReady) return;
      inFlight.current = true;
      const running = ++attempt.current;
      clearMessages();
      lastAction.current = { action, phase: nextPhase };
      setPhase(nextPhase);
      let handingOff = false;
      const stalled =
        nextPhase === 'checking_account'
          ? setTimeout(() => {
              if (running !== attempt.current) return;
              attempt.current += 1;
              inFlight.current = false;
              setPhase(RESTING_PHASE);
              apply({
                status: 'failed',
                kind: 'network_unreachable',
                message: copy.text(
                  'flow.accountCheckTimeout',
                  'The security check did not finish. Try again.',
                ),
              });
            }, AUTH_ACCOUNT_CHECK_TIMEOUT_MS)
          : null;
      try {
        const result = await action();
        if (running !== attempt.current) return;
        if (result.status === 'redirecting') {
          handingOff = true;
          setPhase(result.phase ?? 'redirecting');
        } else if (result.status === 'complete') {
          handingOff = true;
          setPhase('signing_in');
        } else {
          apply(result);
        }
      } catch (error) {
        if (running !== attempt.current) return;
        const kind = classifyAuthError(error).kind;
        apply({ status: 'failed', kind, message: copy.errorCopy(kind).message });
      } finally {
        if (stalled) clearTimeout(stalled);
        if (!handingOff && running === attempt.current) {
          inFlight.current = false;
          setPhase(RESTING_PHASE);
        }
      }
    },
    [apply, busy, clearMessages, client.isReady, copy],
  );

  const onRetry = useCallback(() => {
    const previous = lastAction.current;
    if (previous) void run(previous.action, previous.phase);
  }, [run]);

  const onEditEmail = useCallback(() => {
    clearSignupAttemptMarkers();
    clearMessages();
    setStep(INITIAL_STEP);
    lastAction.current = null;
    void client.restart();
  }, [clearMessages, client]);

  const onBackToEntry = useCallback(() => {
    onEditEmail();
    setEntry(null);
    setCameBack(true);
  }, [onEditEmail]);

  const onStartProvider = useCallback(
    async (provider: AuthProviderId) => {
      if (inFlight.current || providerPending !== null || busy || !client.isReady) return;
      inFlight.current = true;
      const running = ++attempt.current;
      clearMessages();
      setProviderPending(provider);
      setPhase('redirecting');
      writeSignupAttemptMarkers();
      let handingOff = false;
      try {
        const result = await client.startProvider(provider);
        if (running !== attempt.current) return;
        if (result.status === 'redirecting') {
          handingOff = true;
          rememberAuthMethod({ kind: 'provider', provider });
          setPhase(result.phase ?? 'redirecting');
          if (result.phase === 'browser') setProviderPending(null);
          return;
        }
        apply(result);
      } catch (error) {
        if (running !== attempt.current) return;
        const kind = classifyAuthError(error).kind;
        apply({ status: 'failed', kind, message: copy.errorCopy(kind).message });
      } finally {
        if (!handingOff && running === attempt.current) {
          clearSignupAttemptMarkers();
          inFlight.current = false;
          setProviderPending(null);
          setPhase(RESTING_PHASE);
        }
      }
    },
    [apply, busy, clearMessages, client, copy, providerPending],
  );

  const onStartPasskey = useCallback(() => {
    void run(() => {
      clearSignupAttemptMarkers();
      rememberAuthMethod({ kind: 'method', method: 'passkey' });
      return client.signInWithPasskey();
    }, 'passkey_requested');
  }, [client, run]);

  const onChooseMethod = useCallback(
    (method: AuthMethodId) => {
      void run(
        () => {
          rememberAuthMethod({ kind: 'method', method });
          return client.startMethod(method);
        },
        method === 'passkey' ? 'passkey_requested' : 'sending_code',
      );
    },
    [client, run],
  );

  const onUseFactor = useCallback(
    (factor: AuthSecondFactor) => {
      void run(() => client.switchSecondFactor(factor), 'sending_code');
    },
    [client, run],
  );

  const retryOffered = errorKind !== null && isRetryableAuthError(errorKind);

  if (step.kind === 'notice') {
    return (
      <AuthNoticeStep
        notice={step.notice}
        retryAfterSeconds={step.retryAfterSeconds}
        onRestart={onEditEmail}
      />
    );
  }

  if (step.kind === 'password') {
    return (
      <AuthPasswordStep
        email={step.email}
        phase={visiblePhase}
        error={error}
        fieldError={fieldError}
        methods={step.methods.filter((method) => method !== 'password')}
        onSubmit={(password) => {
          void run(() => {
            rememberAuthMethod({ kind: 'method', method: 'password' });
            return client.submitPassword(password);
          }, 'verifying');
        }}
        onEditEmail={onEditEmail}
        onForgotPassword={() => void run(() => client.startPasswordReset(), 'sending_code')}
        onChooseMethod={onChooseMethod}
      />
    );
  }

  if (step.kind === 'code') {
    return (
      <AuthCodeStep
        email={step.email}
        purpose={step.purpose}
        phase={visiblePhase}
        error={error}
        fieldError={fieldError}
        resendBlockedSeconds={
          errorKind === 'rate_limited' ? (retryAfterSeconds ?? AUTH_RESEND_COOLDOWN_SECONDS) : null
        }
        methods={step.methods.filter((method) => method !== 'email_code')}
        onSubmit={(code) => void run(() => client.submitCode(code, step.purpose), 'verifying')}
        onResend={() => void run(() => client.resendCode(step.purpose), 'sending_code')}
        onEditEmail={onEditEmail}
        onChooseMethod={onChooseMethod}
      />
    );
  }

  if (step.kind === 'second_factor') {
    return (
      <AuthSecondFactorStep
        factor={step.factor}
        alternatives={step.alternatives}
        phase={visiblePhase}
        error={error}
        fieldError={fieldError}
        onSubmit={(code) =>
          void run(() => client.submitSecondFactor(code, step.factor), 'verifying')
        }
        onUseFactor={onUseFactor}
        onEditEmail={onEditEmail}
      />
    );
  }

  if (step.kind === 'new_password') {
    return (
      <>
        <AuthNewPasswordStep
          email={step.email}
          purpose={step.purpose}
          phase={visiblePhase}
          error={error}
          fieldError={fieldError}
          onEditEmail={step.purpose === 'sign_up' ? onEditEmail : undefined}
          onSubmit={(password) =>
            void run(() => client.submitNewPassword(password, step.purpose), 'verifying')
          }
        />
        <IdentityBotProtection />
      </>
    );
  }

  return (
    <>
      {entry === null ? (
        <AuthEntryStep
          providers={providers}
          hostWayIn={hostWayIn}
          ready={client.isReady}
          phase={visiblePhase}
          error={error ?? fieldError}
          providerPending={providerPending}
          focusHeading={cameBack}
          onChoose={(chosen) => {
            clearMessages();
            setEntry(chosen);
          }}
          onStartProvider={(provider) => void onStartProvider(provider)}
          passkeySignIn={passkeySignIn}
          onStartPasskey={onStartPasskey}
        />
      ) : (
        <AuthEmailStep
          entry={entry}
          ready={client.isReady}
          phase={visiblePhase}
          error={error}
          fieldError={fieldError}
          retryOffered={retryOffered}
          onRetry={onRetry}
          onBack={onBackToEntry}
          onSubmit={(email) => {
            void run(async () => {
              clearSignupAttemptMarkers();
              return client.startWithEmail(email);
            }, 'checking_account');
          }}
        />
      )}
      <IdentityBotProtection />
    </>
  );
}
