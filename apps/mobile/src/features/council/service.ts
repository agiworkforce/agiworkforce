import { createCouncilApi, type CouncilApi } from '@agiworkforce/client-runtime';
import { COUNCIL_RUNS_PATH } from '@agiworkforce/cloud-contracts';
import i18next from 'i18next';
import { api } from '@/services/api';
import {
  ApiFreeCapacityError,
  ApiPaywallError,
  CloudCredentialUnavailableError,
} from '@/services/apiErrors';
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

/** What the server answered, also where this app tells it by an error without one. Null when nothing came back. */
export function statusOfFailure(error: unknown): number | null {
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === 'number') return status;
  if (error instanceof CloudCredentialUnavailableError) return 401;
  if (error instanceof ApiPaywallError) return 403;
  if (error instanceof ApiFreeCapacityError) return 429;
  const said = error instanceof Error ? /^HTTP (\d{3}):/.exec(error.message) : null;
  return said ? Number(said[1]) : null;
}

/** The answers given before the server looks whether this start is one it already has. */
const BEFORE_THE_LOOKUP: ReadonlySet<number> = new Set([401, 403, 429]);

/** Whether a start was turned down. No answer, or a fault of the server, may hide a council that began. */
export function isStartRefusal(error: unknown, mayHaveStarted: boolean): boolean {
  const status = statusOfFailure(error);
  if (status === null || status >= 500) return false;
  return !mayHaveStarted || !BEFORE_THE_LOOKUP.has(status);
}
