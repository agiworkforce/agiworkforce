'use client';

import { useEffect, useRef } from 'react';
import type { HostBridge } from '@agiworkforce/local-runtime-contract';
import { clerkSessionEnded } from '@/lib/clerk-session';
import { useCurrentUser } from '@/lib/identity/client';
import { reportDesktopAccount } from '../lib/runtime-client';

const SIGNED_OUT_CHECK_MS = 250;
const SIGNED_OUT_LIMIT_MS = 5_000;

/**
 * Runs `then` once the cookies agree that nobody is signed in, or at the latest
 * after the limit, so a sign-out is never kept back. Returns how to call it off.
 */
function onceSignedOut(then: () => void): () => void {
  if (clerkSessionEnded()) {
    then();
    return () => undefined;
  }
  const deadline = Date.now() + SIGNED_OUT_LIMIT_MS;
  const look = setInterval(() => {
    if (!clerkSessionEnded() && Date.now() < deadline) return;
    clearInterval(look);
    then();
  }, SIGNED_OUT_CHECK_MS);
  return () => clearInterval(look);
}

/**
 * Tells the shell which account this window is signed in as, so every CLI
 * the shell runs on this machine is that same account.
 *
 * The page is the only authority on this that cannot be raced. The shell could
 * read the account from its own cookie jar instead, but Chromium commits a
 * navigation before that jar is written, so a read taken on sign-out still
 * answers with the account the user just left.
 *
 * A page that has just loaded can have no account for a moment although one is
 * signed in: when the identity SDK's first request fails or takes too long, it
 * goes on with an empty client and corrects itself with the next answer (read in
 * clerk-js 6.42.2). The shell would close the page for that, so before the first
 * account is known, "signed out" has to agree with the cookies.
 */
export function useDesktopAccount(host: HostBridge | null): void {
  const { isLoaded, isSignedIn, user } = useCurrentUser();
  const email = user?.email ?? user?.emails[0] ?? null;

  const accountKnown = useRef(false);

  useEffect(() => {
    if (!host || !isLoaded) return undefined;
    if (isSignedIn) {
      accountKnown.current = true;
      void reportDesktopAccount(true, email);
      return undefined;
    }
    const reportSignedOut = () => void reportDesktopAccount(false, null);
    if (!accountKnown.current) return onceSignedOut(reportSignedOut);
    reportSignedOut();
    return undefined;
  }, [host, isLoaded, isSignedIn, email]);
}
