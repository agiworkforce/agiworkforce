import { clearCsrfToken } from '@/lib/client/csrf';
import { isCsrfRejection } from '@/lib/client/csrf-rejection';
import { refreshIdentitySession } from '@/lib/identity/token';

/**
 * Sends a write, and once more if its token was refused. The token belongs to the signed-in
 * session, so a write that lands while the short-lived session cookie is being renewed is refused
 * before anything runs. `send` builds the whole request, so the second one carries a new token.
 */
export async function sendWithCsrfRetry(send: () => Promise<Response>): Promise<Response> {
  const response = await send();
  if (!(await isCsrfRejection(response))) return response;
  clearCsrfToken();
  await refreshIdentitySession();
  return send();
}
