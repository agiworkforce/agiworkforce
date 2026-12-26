import { createCouncilApi, type CouncilApi } from '@agiworkforce/client-runtime';
import { COUNCIL_RUNS_PATH } from '@agiworkforce/cloud-contracts';
import i18next from 'i18next';
import { api } from '@/services/api';
import { ApiPaywallError } from '@/services/apiErrors';
import { toUserMessage } from '@/services/userMessage';

/** The server saves the messages, prices every seat and opens the run before it answers. */
const START_TIMEOUT_MS = 60_000;

export const councilApi: CouncilApi = createCouncilApi((path, { method, body, signal }) => {
  const options = {
    ...(signal ? { signal } : {}),
    ...(path === COUNCIL_RUNS_PATH ? { timeout: START_TIMEOUT_MS } : {}),
  };
  switch (method) {
    case 'GET':
      return api.get<unknown>(path, options);
    case 'POST':
      return api.post<unknown>(path, body, options);
    case 'PATCH':
      return api.patch<unknown>(path, body, options);
    case 'DELETE':
      return api.delete<unknown>(path, options);
  }
});

/**
 * The server's own sentence for a refusal. A plan refusal names the plans that
 * include Council, which this app may not do while it sells nothing.
 */
export function councilFailureMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiPaywallError)
    return i18next.t('council.setup.unavailable', { ns: 'chat' });
  return toUserMessage(error, fallback);
}

export function statusOfFailure(error: unknown): number | null {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : null;
}
