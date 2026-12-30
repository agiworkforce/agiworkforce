import { addCsrfHeaders, clearCsrfToken, CsrfTokenError } from '@/lib/client/csrf';
import { isCsrfRejection } from '@/lib/client/csrf-rejection';
import { clerkSessionSubject } from '@/lib/clerk-session';
import { refreshIdentitySession } from '@/lib/identity/token';
import { pageReaderId } from '@shared/stores/page-account';

const REFUSED_STATUS = 403;

/**
 * Sends a write of the account this page shows, and once more if its token was refused. The token
 * belongs to the signed-in session, so a write that lands while the short-lived session cookie is
 * being renewed is refused before anything runs.
 *
 * All tabs share that cookie. While it names somebody who signed in from another tab, nothing is
 * sent: it would save the change of the account on this page to theirs. It is read after the token
 * is there, because a token made for the other account would be accepted.
 */
export async function sendWithCsrfRetry(
  headers: HeadersInit,
  send: (headers: HeadersInit) => Promise<Response>,
): Promise<Response> {
  const account = pageReaderId();
  const attempt = async () => {
    const withToken = await addCsrfHeaders(headers);
    const held = clerkSessionSubject();
    if (account !== null && held !== null && held !== account) {
      throw new CsrfTokenError(REFUSED_STATUS);
    }
    return send(withToken);
  };
  const response = await attempt();
  if (!(await isCsrfRejection(response))) return response;
  await refreshIdentitySession();
  if (account === null || clerkSessionSubject() !== account) return response;
  clearCsrfToken();
  return attempt();
}
