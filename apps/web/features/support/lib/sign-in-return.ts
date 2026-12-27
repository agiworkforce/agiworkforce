import { buildLoginUrl } from '@/features/auth/authRoutes';

/** The conversation to open again on the page a customer signed in from. */
const RETURN_PARAM = 'support-conversation';

/** The sign-in page, which leads back to this page with the messenger on the conversation. */
export function supportSignInHref(conversationId: string | null): string {
  const here = new URL(window.location.href);
  if (conversationId) here.searchParams.set(RETURN_PARAM, conversationId);
  return buildLoginUrl({
    redirectTo: `${here.pathname}${here.search}${here.hash}`,
    requestedRedirect: true,
    desktopSurface: false,
    authRetry: false,
  });
}

/** Takes the conversation to return to out of the address. */
export function takeConversationToReturnTo(): string | null {
  const here = new URL(window.location.href);
  const conversationId = here.searchParams.get(RETURN_PARAM);
  if (!conversationId) return null;
  here.searchParams.delete(RETURN_PARAM);
  window.history.replaceState(window.history.state, '', here.toString());
  return conversationId;
}
