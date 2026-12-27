import {
  createCouncilApi,
  isCouncilLimitOutdated,
  type CouncilApi,
} from '@agiworkforce/client-runtime';
import { FREE_TRIAL_GATEWAY, getAuthToken } from './freeTrialClient';
import { platformRequestHeaders } from '../../platformHeaders';
import { t } from '../../i18n';

const MAX_REFUSAL_CHARS = 500;

/** The account's own words for a refusal, or an empty message when it gave none a person can use. */
export class ChromeCouncilError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The start named a limit that no longer fits what it sent, so only a new estimate helps. */
    readonly limitOutdated = false,
  ) {
    super(message);
    this.name = 'ChromeCouncilError';
  }
}

/** What the account answered a failed request with. Null when nothing came back. */
export function councilErrorStatus(error: unknown): number | null {
  return error instanceof ChromeCouncilError ? error.status : null;
}

export function councilErrorText(error: unknown, fallback: string): string {
  return error instanceof ChromeCouncilError && error.message ? error.message : fallback;
}

async function readRefusal(response: Response): Promise<ChromeCouncilError> {
  const body: unknown = await response.json().catch(() => null);
  const error = (body as { error?: { message?: unknown } | string } | null)?.error;
  const message = typeof error === 'string' ? error : error?.message;
  return new ChromeCouncilError(
    typeof message === 'string' && response.status < 500
      ? message.trim().slice(0, MAX_REFUSAL_CHARS)
      : '',
    response.status,
    isCouncilLimitOutdated(body),
  );
}

export interface ChromeCouncilDependencies {
  getAuthToken: () => Promise<string | null | undefined>;
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
}

/** The council API over this extension's signed-in account requests. */
export function createChromeCouncilApi(
  dependencies: Partial<ChromeCouncilDependencies> = {},
): CouncilApi {
  const readToken = dependencies.getAuthToken ?? getAuthToken;
  const fetchImpl =
    dependencies.fetchImpl ?? ((input: string, init?: RequestInit) => fetch(input, init));
  return createCouncilApi(async (path, { method, body, signal }) => {
    const token = await readToken();
    if (!token) throw new ChromeCouncilError(t('spCouncilSignIn'), 401);
    const response = await fetchImpl(`${FREE_TRIAL_GATEWAY}${path}`, {
      method,
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Requested-With': 'XMLHttpRequest',
        ...platformRequestHeaders(),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) throw await readRefusal(response);
    return response.json();
  });
}
