'use client';

import { addCsrfHeaders, clearCsrfToken } from '@/lib/client/csrf';
import { isCsrfRejection } from '@/lib/client/csrf-rejection';

/**
 * `FEEDBACK_PATH` of the contracts package, written out because public help pages load this file
 * and would load every contract with it. A test holds the two together.
 */
export const FEEDBACK_ENDPOINT = '/api/feedback';
export const FEEDBACK_REQUEST_TIMEOUT_MS = 30_000;

/**
 * One feedback write: a time limit over all of it, and one more try when only the page's token was
 * out of date. That refusal comes before anything runs, so the repeat stores nothing twice.
 */
export async function postFeedback(
  body: object,
  timeoutMs: number = FEEDBACK_REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const timedOut = new Promise<never>((_, reject) => {
    controller.signal.addEventListener('abort', () =>
      reject(new DOMException('The feedback request took too long', 'TimeoutError')),
    );
  });
  const payload = JSON.stringify(body);
  const attempt = async () =>
    fetch(FEEDBACK_ENDPOINT, {
      method: 'POST',
      credentials: 'include',
      headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
      body: payload,
      signal: controller.signal,
    });
  const exchange = async () => {
    const response = await attempt();
    if (!(await isCsrfRejection(response))) return response;
    clearCsrfToken();
    return attempt();
  };
  try {
    return await Promise.race([exchange(), timedOut]);
  } finally {
    clearTimeout(timer);
  }
}
