import {
  clearCsrfToken,
  csrfTokenSignIn,
  currentSignIn,
  type SignInIdentity,
} from '@/lib/client/csrf';
import { isCsrfRejection } from '@/lib/client/csrf-rejection';
import { refreshIdentitySession } from '@/lib/identity/token';

function isSameSignIn(before: SignInIdentity, now: SignInIdentity): boolean {
  if (before.account !== null && now.account !== null) return before.account === now.account;
  return before.mark !== null && before.mark === now.mark;
}

/**
 * Sends a write, and once more if its token was refused. The token belongs to the signed-in
 * session, so a write that lands while the short-lived session cookie is being renewed is refused
 * before anything runs. `send` builds the whole request, so the second one carries a new token.
 *
 * A refusal is also what a page gets that still shows one account after another one signed in from
 * a second tab. A new token would then save the first account's change to the second, so the write
 * is sent again only for the sign-in it was meant for. The refused token stays until then, so that
 * trying again on that page is refused as well.
 */
export async function sendWithCsrfRetry(send: () => Promise<Response>): Promise<Response> {
  const meantFor = csrfTokenSignIn();
  const response = await send();
  if (!(await isCsrfRejection(response))) return response;
  await refreshIdentitySession();
  if (!isSameSignIn(meantFor, currentSignIn())) return response;
  clearCsrfToken();
  return send();
}
