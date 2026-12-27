import { useEffect, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import {
  clerkSessionEnded,
  hasClerkSessionCookie,
  subscribeToClerkSessionChange,
} from '@/lib/clerk-session';
import { sessionExpiredRedirect } from '@/lib/server/session-expired';
import { pageNeedsAccount, standsForVisitorsPage } from '@shared/lib/page-needs-account';
import { signInFromHereUrl } from '@shared/lib/sign-in-from-here';
import { useAuthStore } from '@shared/stores/authentication-store';
import { noteSessionEndedWhileShown, sessionEndIsExplained } from '@shared/stores/session-note';
import { heldSessionIsOver, onSessionOver } from '@shared/stores/session-over';
import { sessionStanding } from '@shared/stores/session-standing';

const MOVE_LIMIT_MS = 10 * 1000;

/** What comes after a page whose session is over. */
export type PageAfterSession = 'sign-in' | 'page-for-visitors';

const sessionIsOver = () => (clerkSessionEnded() || heldSessionIsOver()) && pageNeedsAccount();
/** Whoever logged out is not asked to sign in again where a visitor has a page. */
const staysAtAddress = () => standsForVisitorsPage() && sessionEndIsExplained();

function pageAfterSession(): PageAfterSession | null {
  if (!sessionIsOver()) return null;
  return staysAtAddress() ? 'page-for-visitors' : 'sign-in';
}

const noPageOnServer = () => null;
const notOnServer = () => false;

function subscribe(listener: () => void): () => void {
  const unsubscribe = [subscribeToClerkSessionChange(listener), onSessionOver(listener)];
  return () => unsubscribe.forEach((stop) => stop());
}

/**
 * Moves a page that needs an account and has none left, and says where to once its session is over.
 *
 * The identity SDK refreshes the page when it is told of the end, but not always: an answer of the
 * sign-in service that reaches this tab first empties the session it holds without a refresh, and
 * the SDK then takes the later word of the end for old news (clerk-js `updateClient` and
 * `handleUnauthenticated`). Nor does it where it found no session when it started. So this does.
 *
 * Where a refresh brings the page for visitors, which says nothing of the end, it goes to sign-in
 * instead, unless the person logged out: a navigation takes the place of a refresh that is under way.
 *
 * `leaving` is for a page that is already on its way out for a reason of its own.
 */
export function usePageWithoutAccount({ leaving }: { leaving: boolean }): PageAfterSession | null {
  const next = useSyncExternalStore(subscribe, pageAfterSession, noPageOnServer);
  const isOver = next !== null;
  // The word of another tab can come first, and until then the server still brings the account.
  const cookiesAreGone = useSyncExternalStore(subscribe, clerkSessionEnded, notOnServer);
  const isSignedOut = useAuthStore((state) => sessionStanding(state) === 'signed-out');
  const hasNoAccount = (isOver || isSignedOut) && !leaving;
  const router = useRouter();

  const canMove = isOver && cookiesAreGone && !leaving;
  useEffect(() => {
    if (!canMove) return;
    // Also when no lookup had said yet whose page this is, which the account store goes by.
    noteSessionEndedWhileShown();
    // Without a page load: what is left of the account is still being cleared here.
    if (standsForVisitorsPage() && !staysAtAddress()) router.replace(signInFromHereUrl());
    else router.refresh();
  }, [canMove, router]);

  useEffect(() => {
    if (!hasNoAccount) return;
    let timer: ReturnType<typeof setTimeout>;
    const move = () => {
      if (!pageNeedsAccount()) return;
      if (!hasClerkSessionCookie()) {
        noteSessionEndedWhileShown();
        if (standsForVisitorsPage() && !staysAtAddress()) {
          window.location.replace(signInFromHereUrl());
          return;
        }
        // The server sends this address to sign-in, and brings the person back to it, or has a
        // page for visitors here.
        window.location.reload();
      } else if (document.visibilityState === 'hidden') {
        // The SDK renews the session of a tab only once it is looked at: it may well be alive.
        wait();
      } else {
        // The server refused a session this browser still holds. That page finds out which is right.
        const { pathname, search } = window.location;
        window.location.replace(sessionExpiredRedirect(`${pathname}${search}`));
      }
    };
    const wait = () => {
      timer = setTimeout(move, MOVE_LIMIT_MS);
    };
    wait();
    return () => clearTimeout(timer);
  }, [hasNoAccount]);

  return next;
}
