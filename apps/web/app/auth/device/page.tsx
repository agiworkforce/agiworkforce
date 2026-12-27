'use client';

import { useCurrentUser, useSignOut } from '@/lib/identity/client';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { EntryPage } from '@/features/site/entry/EntryPage';
import { LinkedCard, type LinkState } from '@/features/site/entry/LinkedCard';
import { AGI_END, DESKTOP_END } from '@/features/site/entry/EndMarks';
import { Settled } from '@/features/site/entry/Settled';
import styles from '@/features/site/entry/entry.module.css';
import { toUserMessage } from '@/lib/user-error-message';
import { apiErrorMessage } from '@shared/utils/api-error';
import { buildLoginUrl, buildSignupUrl, type AuthRouteContext } from '@/features/auth/authRoutes';
import {
  DEVICE_AUTHORIZATION_APPROVE_PATH,
  DEVICE_AUTHORIZATION_CODE_PATH,
  DeviceAuthorizationLookupResponseSchema,
  type DeviceAuthorizationLookupResponse,
} from '@agiworkforce/cloud-contracts';

function formatUserCode(value: string): string {
  const clean = value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

function getTermsAcceptanceUrl(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const candidate = (body as { acceptanceUrl?: unknown }).acceptanceUrl;
  return typeof candidate === 'string' && candidate.startsWith('/login/complete?')
    ? candidate
    : null;
}

function parseDeviceAuthorizationDetails(body: unknown): DeviceAuthorizationLookupResponse | null {
  const parsed = DeviceAuthorizationLookupResponseSchema.safeParse(body);
  return parsed.success && parsed.data.scopes.length > 0 ? parsed.data : null;
}

function DeviceForm() {
  const searchParams = useSearchParams();
  const { t, i18n } = useTranslation(['auth', 'common']);
  const { isLoaded, isSignedIn, user } = useCurrentUser();
  const signOut = useSignOut();
  const isDesktopSurface = searchParams.get('surface') === 'desktop';
  const [code, setCode] = useState(formatUserCode(searchParams.get('user_code') || ''));
  const [details, setDetails] = useState<DeviceAuthorizationLookupResponse | null>(null);
  const [lookupState, setLookupState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'error' | 'info' } | null>(null);
  const [approved, setApproved] = useState(false);
  const [declined, setDeclined] = useState(false);
  const router = useRouter();
  const [termsReviewHref, setTermsReviewHref] = useState<string | null>(null);
  const redirectParams = new URLSearchParams();
  if (code) redirectParams.set('user_code', code);
  if (isDesktopSurface) redirectParams.set('surface', 'desktop');
  const redirectQuery = redirectParams.toString();
  const redirectPath = `/auth/device${redirectQuery ? `?${redirectQuery}` : ''}`;
  const accountRoute: AuthRouteContext = {
    redirectTo: redirectPath,
    desktopSurface: isDesktopSurface,
    authRetry: false,
    requestedRedirect: true,
  };
  const signInHref = buildLoginUrl(accountRoute);
  const signUpHref = buildSignupUrl(accountRoute);
  const accountEmail = user?.email ?? user?.emails[0] ?? null;
  const accountName =
    user?.fullName ||
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    user?.username ||
    null;
  const hasCompleteCode = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !hasCompleteCode) {
      setDetails(null);
      setLookupError(null);
      setLookupState('idle');
      return;
    }

    const controller = new AbortController();
    setDetails(null);
    setLookupError(null);
    setLookupState('loading');
    void fetch(`${DEVICE_AUTHORIZATION_CODE_PATH}?user_code=${encodeURIComponent(code)}`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as unknown;
        if (!response.ok)
          throw new Error(apiErrorMessage(body, i18n.t('auth:device.approvalFailed')));
        const parsed = parseDeviceAuthorizationDetails(body);
        if (!parsed || parsed.user_code !== code) {
          throw new Error(i18n.t('auth:device.unverifiedRequest'));
        }
        if (!controller.signal.aborted) {
          setDetails(parsed);
          setLookupState('ready');
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLookupError(toUserMessage(error, i18n.t('auth:device.lookupFailed')));
        setLookupState('error');
      });

    return () => controller.abort();
  }, [code, hasCompleteCode, isLoaded, isSignedIn, i18n]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    return submitDecision('approve');
  }

  async function submitDecision(action: 'approve' | 'deny') {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setMessage({
        text: t('auth:device.signInFirst'),
        type: 'error',
      });
      return;
    }
    if (lookupState !== 'ready' || !details || details.user_code !== code) {
      setMessage({
        text: t('auth:device.verifyBeforeApproving'),
        type: 'error',
      });
      return;
    }

    const failureText = t(
      action === 'deny' ? 'auth:device.declineFailed' : 'auth:device.approvalFailed',
    );
    setLoading(true);
    setDeclining(action === 'deny');
    setMessage(null);
    setTermsReviewHref(null);
    try {
      const csrfRes = await fetch('/api/csrf', { method: 'GET', credentials: 'include' });
      const csrfJson = (await csrfRes.json().catch(() => null)) as { token?: string } | null;
      if (!csrfRes.ok || !csrfJson?.token) {
        throw new Error(t('auth:device.csrfFailed'));
      }

      const res = await fetch(DEVICE_AUTHORIZATION_APPROVE_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfJson.token },
        credentials: 'include',
        body: JSON.stringify({
          user_code: code.trim().toUpperCase(),
          ...(action === 'deny' ? { action } : {}),
          ...(isDesktopSurface ? { surface: 'desktop' } : {}),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setTermsReviewHref(getTermsAcceptanceUrl(body));
        throw new Error(apiErrorMessage(body, failureText));
      }
      if (action === 'deny') setDeclined(true);
      else setApproved(true);
    } catch (err) {
      setMessage({
        text: toUserMessage(err, failureText),
        type: 'error',
      });
    } finally {
      setLoading(false);
      setDeclining(false);
    }
  }

  async function onSwitchAccount() {
    setSwitchingAccount(true);
    setMessage(null);
    try {
      await signOut({ byPerson: true, redirectUrl: signInHref, redirectWithoutSession: true });
    } catch {
      setMessage({ text: t('common:logOutFailed'), type: 'error' });
    } finally {
      setSwitchingAccount(false);
    }
  }

  const card = (state: LinkState, children: ReactNode) => (
    <LinkedCard from={DESKTOP_END} to={AGI_END} state={state} labelledBy="device-auth-title">
      {children}
    </LinkedCard>
  );

  if (approved) {
    return card(
      'joined',
      <>
        <h1 id="device-auth-title" className="sr-only">
          {t('auth:device.approvedTitle')}
        </h1>
        <Settled
          title={t('auth:device.approvedTitle')}
          description={t('auth:device.approvedDetail')}
        >
          <button
            type="button"
            className="s-btn"
            data-kind="line"
            onClick={() => {
              router.push('/chat?settings=account');
            }}
          >
            {t('auth:device.approvedManage')}
          </button>
        </Settled>
      </>,
    );
  }

  if (declined) {
    return card(
      'apart',
      <>
        <h1 id="device-auth-title" className="sr-only">
          {t('auth:device.declinedTitle')}
        </h1>
        <Settled
          title={t('auth:device.declinedTitle')}
          description={t('auth:device.declinedDetail')}
        />
      </>,
    );
  }

  return card(
    'waiting',
    <>
      <div>
        <p className={styles['kicker']}>{t('auth:device.eyebrow')}</p>
        <h1 className="s-h2" id="device-auth-title">
          {t('auth:device.title')}
        </h1>
      </div>
      <p className="s-copy">
        {t('auth:device.lede')} <strong>{t('auth:device.ledeWarning')}</strong>
      </p>
      {isLoaded && !isSignedIn ? (
        <div role="alert" className={styles['panel']}>
          <p>
            {t('auth:device.signInFirst')}{' '}
            <Link href={signInHref} className="s-link">
              {t('common:navSignIn')}
            </Link>
            {' or '}
            <Link href={signUpHref} className="s-link">
              {t('auth:createAccount')}
            </Link>
          </p>
        </div>
      ) : null}
      {isLoaded && isSignedIn ? (
        <div className={styles['account']} aria-label={t('auth:device.accountRegion')}>
          <div>
            <span className={styles['kicker']}>{t('auth:device.approvingAs')}</span>
            <strong>{accountName || accountEmail || t('auth:device.signedInFallback')}</strong>
            {accountEmail && accountEmail !== accountName ? <small>{accountEmail}</small> : null}
          </div>
          <button
            type="button"
            onClick={() => void onSwitchAccount()}
            disabled={switchingAccount}
            className={`s-link ${styles['button']}`}
          >
            {switchingAccount ? t('auth:device.switching') : t('auth:device.useDifferentAccount')}
          </button>
        </div>
      ) : null}
      <form onSubmit={onSubmit} aria-busy={lookupState === 'loading'} className={styles['stack']}>
        <div className={`s-field ${styles['wide']}`}>
          <label htmlFor="device-code">{t('auth:device.codeLabel')}</label>
          <input
            id="device-code"
            name="user_code"
            type="text"
            value={code}
            onChange={(e) => {
              setCode(formatUserCode(e.target.value));
              setMessage(null);
              setTermsReviewHref(null);
            }}
            required
            placeholder="ABCD-1234"
            autoComplete="off"
            inputMode="text"
            pattern="[A-Z0-9]{4}-[A-Z0-9]{4}"
            maxLength={9}
            className={`s-input ${styles['code']}`}
          />
        </div>
        {lookupState === 'loading' ? (
          <p role="status" className="s-small s-soft">
            {t('auth:device.verifyingApp')}
          </p>
        ) : null}
        {lookupState === 'error' && lookupError ? (
          <p role="alert" className="s-error">
            {lookupError}
          </p>
        ) : null}
        {lookupState === 'ready' && details ? (
          <section aria-labelledby="device-auth-request-title" className={styles['panel']}>
            <span className={styles['kicker']}>{t('auth:device.verifiedRequestingApp')}</span>
            <h2 id="device-auth-request-title" className="s-h3">
              {details.client.name}
            </h2>
            <p>{t('auth:device.approvalGrants')}</p>
            <ul role="list" className={styles['scopes']}>
              {details.scopes.map((scope) => (
                <li key={scope.id}>
                  <strong>{scope.label}</strong> <small>{scope.description}</small>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {message && (
          <p
            role={message.type === 'error' ? 'alert' : 'status'}
            data-message-type={message.type}
            className={message.type === 'error' ? 's-error' : 's-small'}
          >
            {message.text}
          </p>
        )}
        {termsReviewHref ? (
          <Link href={termsReviewHref} className="s-link">
            Review current policies
          </Link>
        ) : null}
        <div className={styles['pair']}>
          <button
            type="submit"
            disabled={
              loading ||
              !hasCompleteCode ||
              !isLoaded ||
              (isLoaded && !isSignedIn) ||
              lookupState !== 'ready'
            }
            className="s-btn"
          >
            {!isLoaded
              ? t('auth:device.checking')
              : isSignedIn
                ? loading && !declining
                  ? t('auth:device.approving')
                  : lookupState === 'loading'
                    ? t('auth:device.verifyingRequest')
                    : t('auth:device.approve')
                : t('auth:device.signInRequired')}
          </button>
          <button
            type="button"
            className="s-btn"
            data-kind="line"
            onClick={() => void submitDecision('deny')}
            disabled={
              loading || !hasCompleteCode || !isLoaded || !isSignedIn || lookupState !== 'ready'
            }
          >
            {declining ? t('auth:device.declining') : t('common:decline')}
          </button>
        </div>
      </form>
      <div className={styles['foot']}>
        <p>
          <strong>{t('auth:device.cloudNoteHeading')}</strong> {t('auth:device.cloudNoteBody')}
          {!isDesktopSurface ? (
            <>
              {' '}
              <Link href="/pricing" className="s-link">
                {t('auth:device.comparePlans')}
              </Link>
            </>
          ) : null}
        </p>
        <p>
          {t('auth:device.legalPrefix')}{' '}
          <Link href="/terms" className="s-link">
            {t('auth:device.termsLink')}
          </Link>{' '}
          {t('auth:and')}{' '}
          <Link href="/privacy" className="s-link">
            {t('auth:device.privacyLink')}
          </Link>
          .
        </p>
      </div>
    </>,
  );
}

function DeviceAuthContent() {
  const searchParams = useSearchParams();
  const isDesktopSurface = searchParams.get('surface') === 'desktop';

  if (isDesktopSurface) {
    return (
      <div data-site="page">
        <main
          id="main-content"
          className={styles['appWindow']}
          data-testid="desktop-device-auth-shell"
        >
          <DeviceForm />
        </main>
      </div>
    );
  }

  return (
    <EntryPage>
      <DeviceForm />
    </EntryPage>
  );
}

export default function AuthDevicePage() {
  return (
    <Suspense fallback={null}>
      <DeviceAuthContent />
    </Suspense>
  );
}
