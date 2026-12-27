import { useEffect, useSyncExternalStore } from 'react';
import { isProductPath } from '@agiworkforce/types/product-routes';
import { buildLoginUrl } from '@/features/auth/authRoutes';
import {
  clerkSessionEnded,
  hasClerkSessionCookie,
  subscribeToClerkSessionChange,
} from '@/lib/clerk-session';
import { productRewriteOf } from '@/lib/product-rewrites';
import { sessionExpiredRedirect } from '@/lib/server/session-expired';
import { useAuthStore } from '@shared/stores/authentication-store';
import { noteSessionEndedWhileShown } from '@shared/stores/session-note';
import { sessionStanding } from '@shared/stores/session-standing';

const MOVE_LIMIT_MS = 10 * 1000;

const standsForVisitorsPage = () => productRewriteOf(window.location.pathname) !== null;
/** Outside the product a page has words of its own for a visitor and stays. */
const pageNeedsAccount = () => isProductPath(window.location.pathname) || standsForVisitorsPage();
const sessionIsOver = () => clerkSessionEnded() && pageNeedsAccount();
const notOnServer = () => false;

/**
 * Moves a page that needs an account and has none left, and says whether its session is over.
 *
 * The identity SDK moves it by refreshing it, once, when it is told of the end. An answer of the
 * sign-in service that reaches this tab first empties the session it holds without a refresh, and
 * the SDK then takes the later word of the end for old news (clerk-js `updateClient` and
 * `handleUnauthenticated`). Nothing else would move the page.
 *
 * `leaving` is for a page that is already on its way out for a reason of its own.
 */
export function usePageWithoutAccount({ leaving }: { leaving: boolean }): boolean {
  const isOver = useSyncExternalStore(subscribeToClerkSessionChange, sessionIsOver, notOnServer);
  const isSignedOut = useAuthStore((state) => sessionStanding(state) === 'signed-out');
  const hasNoAccount = (isOver || isSignedOut) && !leaving;

  useEffect(() => {
    if (!hasNoAccount) return;
    let timer: ReturnType<typeof setTimeout>;
    const move = () => {
      if (!pageNeedsAccount()) return;
      const { pathname, search } = window.location;
      const address = `${pathname}${search}`;
      if (!hasClerkSessionCookie()) {
        // Also when no lookup had said yet whose page this is, which the account store goes by.
        noteSessionEndedWhileShown();
        if (standsForVisitorsPage()) {
          // Loaded again without a session it is the page for visitors, which says nothing of the end.
          window.location.replace(
            buildLoginUrl({
              redirectTo: address,
              requestedRedirect: true,
              desktopSurface: false,
              authRetry: false,
            }),
          );
          return;
        }
        // The server sends this address to sign-in, and brings the person back to it.
        window.location.reload();
      } else if (document.visibilityState === 'hidden') {
        // The SDK renews the session of a tab only once it is looked at: it may well be alive.
        wait();
      } else {
        // The server refused a session this browser still holds. That page finds out which is right.
        window.location.replace(sessionExpiredRedirect(address));
      }
    };
    const wait = () => {
      timer = setTimeout(move, MOVE_LIMIT_MS);
    };
    wait();
    return () => clearTimeout(timer);
  }, [hasNoAccount]);

  return isOver;
}
