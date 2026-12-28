'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { onDemand } from '@shared/components/OnDemand';
import { clerkSessionEnded, subscribeToClerkSessionChange } from '@/lib/clerk-session';

const BrowserIdentityProvider = onDemand(
  () => import('@/lib/identity/Provider').then((module) => module.default),
  { Failed: () => null },
);

const holdsSession = () => !clerkSessionEnded();
const notOnServer = () => false;

/**
 * Keeps the customer signed in while the messenger is open. The session cookie holds a token that
 * lives for a minute and only the sign-in client renews it, which the public pages do not load. It
 * is loaded here for a browser that holds a session, never for a visitor. On a page that has the
 * client already this adds nothing. `children` are the parts that ask the client themselves.
 */
export function MessengerSession({ nonce, children }: { nonce: string; children: ReactNode }) {
  const signedIn = useSyncExternalStore(subscribeToClerkSessionChange, holdsSession, notOnServer);
  if (!signedIn) return children;
  return <BrowserIdentityProvider nonce={nonce}>{children}</BrowserIdentityProvider>;
}
