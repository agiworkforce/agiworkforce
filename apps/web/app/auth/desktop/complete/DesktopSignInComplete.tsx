'use client';

import { useEffect, useRef, useState } from 'react';
import { getHostBridge, hostSupportsBrowserSignIn } from '@agiworkforce/local-runtime-contract';
import { Spinner } from '@agiworkforce/ui';
import { DesktopBrowserSignIn } from '@/features/desktop-host/components/DesktopBrowserSignIn';
import { AuthStepFrame } from '@/features/auth/AuthStepFrame';
import {
  AUTH_ERROR_CLASS,
  AUTH_STANDALONE_LINK_CLASS,
  AUTH_STEP_LINKS_CLASS,
} from '@/features/auth/authStyles';
import { useIdentityTicketSignIn } from '@/features/auth/IdentityAuthAdapter';
import { toUserMessage } from '@/lib/user-error-message';
import { apiErrorMessage } from '@shared/utils/api-error';
import { PRODUCT_NAMES } from '@agiworkforce/types';

const REDEEM_PATH = '/api/auth/desktop/redeem';
const SIGNING_IN = 'Signing you in';
const FAILED_HEADING = 'Sign-in did not finish';
const INCOMPLETE = 'This sign-in link is incomplete. Start again from your browser.';
const REDEEM_FAILED = 'This sign-in could not be finished. Start again from your browser.';
const NOT_IN_THE_APP = `This sign-in could not be finished here. It only finishes inside ${PRODUCT_NAMES.desktop}: open the app and choose Continue in your browser again.`;
const SIGN_IN_HERE = 'Sign in here instead';

interface SignInGrant {
  code: string;
  verifier: string;
}

function takeGrantFromLocation(): SignInGrant | null {
  const params = new URLSearchParams(window.location.hash.slice(1));
  window.history.replaceState(null, '', window.location.pathname);
  const code = params.get('code');
  const verifier = params.get('verifier');
  return code && verifier ? { code, verifier } : null;
}

async function redeemGrant(grant: SignInGrant): Promise<string> {
  const response = await fetch(REDEEM_PATH, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(grant),
  });
  const body: unknown = await response.json().catch(() => null);
  const ticket =
    body && typeof body === 'object' ? (body as { ticket?: unknown }).ticket : undefined;
  if (!response.ok || typeof ticket !== 'string') {
    throw new Error(apiErrorMessage(body, REDEEM_FAILED));
  }
  return ticket;
}

export function DesktopSignInComplete({
  completeUrl,
  loginUrl,
}: {
  completeUrl: string;
  loginUrl: string;
}) {
  const { ready, signInWithTicket } = useIdentityTicketSignIn();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    const grant = takeGrantFromLocation();
    const finish = async (): Promise<string | null> => {
      // Only the desktop window that started this sign-in holds its verifier, so
      // a grant opened anywhere else was minted for someone else's account.
      const host = getHostBridge();
      if (host?.shell !== 'electron') return NOT_IN_THE_APP;
      if (!grant) return INCOMPLETE;
      if (!hostSupportsBrowserSignIn(host)) return REDEEM_FAILED;
      try {
        return await signInWithTicket(await redeemGrant(grant), completeUrl);
      } catch (cause) {
        return toUserMessage(cause, REDEEM_FAILED);
      }
    };
    void finish().then(setErrorMessage);
  }, [ready, signInWithTicket, completeUrl]);

  if (errorMessage === null) {
    return (
      <AuthStepFrame heading={SIGNING_IN}>
        <div role="status" className="flex items-center">
          <Spinner size="sm" aria-label={SIGNING_IN} />
        </div>
      </AuthStepFrame>
    );
  }

  return (
    <AuthStepFrame heading={FAILED_HEADING}>
      <p role="alert" className={AUTH_ERROR_CLASS}>
        {errorMessage}
      </p>
      <DesktopBrowserSignIn />
      <div className={AUTH_STEP_LINKS_CLASS}>
        <a className={AUTH_STANDALONE_LINK_CLASS} href={loginUrl}>
          {SIGN_IN_HERE}
        </a>
      </div>
    </AuthStepFrame>
  );
}
