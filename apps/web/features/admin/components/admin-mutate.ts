import { addCsrfHeaders } from '@/lib/client/csrf';
import { requestJson } from '@/shared/utils/request-json';

/** A console write: JSON body, CSRF header, and the server's error message on failure. */
export async function adminMutate<T>(url: string, method: string, payload: unknown): Promise<T> {
  return requestJson<T>(url, {
    method,
    headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
}
