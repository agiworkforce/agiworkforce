'use client';

import { useState } from 'react';
import { useSignOut } from '@/lib/identity/client';
import { useAuthStore } from '@shared/stores/authentication-store';
import { LogoutConfirmation, confirmLogout } from '@shared/components/layout/LogoutConfirmation';
import { useEmbeddedSignInPath } from '@shared/components/layout/EmbeddedPage';
import { clearSignupAttemptMarkers } from '@/app/signup/signupAttemptMarkers';
import { AUTH_FOOTER_LINK_CLASS } from '@/features/auth/authStyles';

export function TermsReviewSignOut() {
  const signOut = useSignOut();
  const logout = useAuthStore((state) => state.logout);
  const signedOutPath = useEmbeddedSignInPath() ?? '/login';
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function leave() {
    setPending(true);
    setFailed(false);
    try {
      clearSignupAttemptMarkers();
      await logout();
      await signOut({ redirectUrl: signedOutPath });
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <>
      <LogoutConfirmation />
      <button
        type="button"
        className={`${AUTH_FOOTER_LINK_CLASS} min-h-11 text-sm underline disabled:opacity-50`}
        onClick={() => void confirmLogout(leave)}
        disabled={pending}
      >
        {pending ? 'Signing out…' : 'Sign out'}
      </button>
      {failed ? (
        <p role="alert" className="mt-2 text-sm text-danger-text">
          We couldn’t sign you out. Please try again.
        </p>
      ) : null}
    </>
  );
}
