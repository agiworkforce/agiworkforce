'use client';

import { useSyncExternalStore } from 'react';
import { SiteHeader } from '@/features/site/components/SiteHeader';
import { clerkSessionEnded, subscribeToClerkSessionChange } from '@/lib/clerk-session';
import { hasBrowserSessionCookie, parseCookieHeader } from '@/lib/session-cookie';
import { heldSessionIsOver, onSessionOver } from '@shared/stores/session-over';
import { useEmbeddedPage } from './EmbeddedPage';

/** The check `proxy.ts` makes, and what another tab has said of the session since. */
function holdsSession(): boolean {
  return (
    !clerkSessionEnded() &&
    !heldSessionIsOver() &&
    hasBrowserSessionCookie(parseCookieHeader(document.cookie))
  );
}

const notOnServer = () => false;

function subscribe(listener: () => void): () => void {
  const stops = [subscribeToClerkSessionChange(listener), onSessionOver(listener)];
  return () => stops.forEach((stop) => stop());
}

// Reachable from both server and client module graphs, so it cannot call next/headers: the sign-in
// state is read from document.cookie after mount, and followed while the page is open.
export function Header({ minimal = false }: { minimal?: boolean } = {}) {
  const embedded = useEmbeddedPage();
  const signedIn = useSyncExternalStore(subscribe, holdsSession, notOnServer);

  if (embedded) return null;
  return <SiteHeader minimal={minimal} signedIn={signedIn} />;
}
