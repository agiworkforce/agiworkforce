import {
  parseAccountUnavailableRefusal,
  type AccountUnavailableRefusal,
} from '@agiworkforce/cloud-contracts';

const API_PATH_PREFIX = '/api/';
const FORBIDDEN = 403;

interface FetchHost {
  fetch: typeof fetch;
  location: { origin: string };
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function isOwnApiCall(input: RequestInfo | URL, origin: string): boolean {
  try {
    const url = new URL(requestUrl(input), origin);
    return url.origin === origin && url.pathname.startsWith(API_PATH_PREFIX);
  } catch {
    return false;
  }
}

/** Clones before the first await, so the caller still receives an unread body. */
export async function readAccountUnavailableRefusal(
  response: Response,
): Promise<AccountUnavailableRefusal | null> {
  if (response.status !== FORBIDDEN) return null;
  if (!(response.headers.get('content-type') ?? '').includes('json')) return null;
  return parseAccountUnavailableRefusal(
    await response
      .clone()
      .json()
      .catch(() => null),
  );
}

/**
 * The web client has no shared request helper, so `fetch` is the one place
 * every same-origin API refusal passes. The response is returned untouched.
 */
export function observeAccountRefusals(
  host: FetchHost,
  report: (refusal: AccountUnavailableRefusal) => void,
): () => void {
  const original = host.fetch;
  const send = original.bind(host);
  const observed: typeof fetch = async (input, init) => {
    const response = await send(input, init);
    if (response.status === FORBIDDEN && isOwnApiCall(input, host.location.origin)) {
      void readAccountUnavailableRefusal(response).then((refusal) => {
        if (refusal) report(refusal);
      });
    }
    return response;
  };
  host.fetch = observed;
  return () => {
    if (host.fetch === observed) host.fetch = original;
  };
}
