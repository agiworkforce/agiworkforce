import { getCsrfToken } from '@/lib/client/csrf';
import type { UseStepUp } from '@/features/settings/hooks/useStepUp';
import { apiErrorMessage } from '@/shared/utils/api-error';

/**
 * A staff-console write: JSON body, the CSRF header, and a fresh step-up proof
 * bound to `resourceId`, which must be the value the route passes to
 * `requireStepUp`. Throws the server's message on a refusal; a person who closes
 * the step-up dialog surfaces as the step-up cancellation error.
 */
export async function sendWithStepUp<T>(
  withStepUp: UseStepUp['withStepUp'],
  url: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  payload: unknown,
  resourceId: string,
  fallback: string,
  extraHeaders: Record<string, string> = {},
): Promise<T> {
  const response = await withStepUp(async (headers) => {
    const csrf = await getCsrfToken();
    return fetch(url, {
      method,
      credentials: 'include',
      cache: 'no-store',
      headers: {
        ...extraHeaders,
        ...headers,
        'Content-Type': 'application/json',
        'x-csrf-token': csrf,
      },
      body: JSON.stringify(payload),
    });
  }, resourceId);
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(apiErrorMessage(body, fallback));
  return body as T;
}

export async function readJson<T>(url: string, fallback: string): Promise<T> {
  const response = await fetch(url, { credentials: 'include', cache: 'no-store' });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(apiErrorMessage(body, fallback));
  return body as T;
}
