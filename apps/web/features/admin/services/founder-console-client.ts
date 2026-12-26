import { addCsrfHeaders } from '@/lib/client/csrf';
import { requestJson } from '@/shared/utils/request-json';

export const OPERATOR_PATH = '/api/operator';

/** The screenshot sent with a report, through the staff-gated and audited read. */
export function feedbackScreenshotUrl(key: string): string {
  return `${OPERATOR_PATH}?${new URLSearchParams({ view: 'feedback-screenshot', key }).toString()}`;
}

export function operatorRead<T>(params: Record<string, string>): Promise<T> {
  return requestJson<T>(`${OPERATOR_PATH}?${new URLSearchParams(params).toString()}`, {
    cache: 'no-store',
  });
}

export async function operatorAction<T>(body: Record<string, unknown>): Promise<T> {
  return requestJson<T>(OPERATOR_PATH, {
    method: 'POST',
    headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
}

export async function adminWrite<T>(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body: unknown,
): Promise<T> {
  return requestJson<T>(path, {
    method,
    headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
}
