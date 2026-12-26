import {
  createCouncilApi,
  type CouncilApi,
  type CouncilRequestInit,
} from '@agiworkforce/client-runtime';
import { clientHandshakeHeaders } from '@agiworkforce/cloud-contracts';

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
  const error = (body as { error?: { message?: unknown; code?: unknown } | string } | null)?.error;
  const { message, code } = typeof error === 'object' && error ? error : { message: error };
  // A fault without a code is not worded by the server for the person.
  const worded = response.status < 500 || typeof code === 'string';
  return new CouncilRequestError(
    typeof message === 'string' && worded ? message.trim() : '',
    response.status,
  );
}

/** The web app's own signed-in request, for the client every app shares. */
async function request(path: string, { method, body, signal }: CouncilRequestInit) {
  const token = await getAuthToken();
  const base: Record<string, string> = {
    ...clientHandshakeHeaders({ surface: councilSurface(), version: undefined }),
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
