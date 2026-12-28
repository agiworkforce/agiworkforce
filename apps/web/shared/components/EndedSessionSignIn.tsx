'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { hasClerkSessionCookie, pollClerkSessionCookie } from '@/lib/clerk-session';
import { signInFromHereUrl } from '@shared/lib/sign-in-from-here';
import { hasSessionEndedWhileShown, onSessionEndedWhileShown } from '@shared/stores/session-note';

/**
 * For the pages for visitors at whose address a signed-in browser gets the product. When a session is
 * ended elsewhere the identity SDK refreshes the page, which turns the product into this one before
 * anything has said why. The person goes on to the sign-in page, which does.
 */
export function EndedSessionSignIn(): null {
  const router = useRouter();
  useEffect(() => {
    // Without a page load: what is left of the account is still being cleared here.
    const signIn = () => router.replace(signInFromHereUrl());
    pollClerkSessionCookie();
    if (hasSessionEndedWhileShown() && !hasClerkSessionCookie()) signIn();
    return onSessionEndedWhileShown((ended) => {
      if (ended) signIn();
    });
  }, [router]);
  return null;
}
