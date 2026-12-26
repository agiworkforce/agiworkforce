import {
  createCouncilApi,
  type CouncilApi,
  type CouncilRequestInit,
} from '@agiworkforce/client-runtime';

import { isDesktopHost } from '@/features/desktop-host/lib/host';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { getAuthToken } from '@shared/lib/get-auth-token';

export type { CouncilApi };

/** Which app this page is, for the account's own rules about each. */
export const councilSurface = () => (isDesktopHost() ? 'desktop' : 'web');

export class CouncilRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'CouncilRequestError';
  }
}

async function failure(response: Response): Promise<CouncilRequestError> {
  const body: unknown = await response.json().catch(() => null);
  const error = (body as { error?: { message?: unknown } | string } | null)?.error;
  const message = typeof error === 'string' ? error : error?.message;
  return new CouncilRequestError(
    typeof message === 'string' && response.status < 500 ? message.trim() : '',
    response.status,
  );
}

/** The web app's own signed-in request, for the client every app shares. */
async function request(path: string, { method, body, signal }: CouncilRequestInit) {
  const token = await getAuthToken();
  const base: Record<string, string> = {
    'X-AGI-Surface': councilSurface(),
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  const response = await fetch(path, {
    method,
    headers: method === 'GET' ? base : await addCsrfHeaders(base),
    cache: 'no-store',
    ...(signal ? { signal } : {}),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw await failure(response);
  return response.json().catch(() => null) as Promise<unknown>;
}

export const councilApi: CouncilApi = createCouncilApi(request);
