import { buildLoginUrl } from '@/features/auth/authRoutes';
import type { MessengerView } from './messenger-store';

/** What to open again on the page a customer signed in from: a conversation's id, or one of these. */
const RETURN_PARAM = 'support-conversation';
const RETURN_TO_LIST = 'list';
const RETURN_TO_NEW = 'new';

function signInHref(returnTo: string | null): string {
  const here = new URL(window.location.href);
  if (returnTo) here.searchParams.set(RETURN_PARAM, returnTo);
  return buildLoginUrl({
    redirectTo: `${here.pathname}${here.search}${here.hash}`,
    requestedRedirect: true,
    desktopSurface: false,
    authRetry: false,
  });
}

/** The sign-in page, which leads back to this page with the messenger on the conversation. */
export function supportSignInHref(conversationId: string | null): string {
  return signInHref(conversationId);
}

/** The same for the list and for a conversation that has no message yet. */
export function supportSignInHrefForView(view: MessengerView): string {
  if (view.kind === 'home') return signInHref(null);
  if (view.kind === 'conversations') return signInHref(RETURN_TO_LIST);
  return signInHref(view.conversationId ?? RETURN_TO_NEW);
}

/** Takes the view to return to out of the address. */
export function takeViewToReturnTo(): MessengerView | null {
  const here = new URL(window.location.href);
  const returnTo = here.searchParams.get(RETURN_PARAM);
  if (!returnTo) return null;
  here.searchParams.delete(RETURN_PARAM);
  window.history.replaceState(window.history.state, '', here.toString());
  if (returnTo === RETURN_TO_LIST) return { kind: 'conversations' };
  return { kind: 'conversation', conversationId: returnTo === RETURN_TO_NEW ? null : returnTo };
}
