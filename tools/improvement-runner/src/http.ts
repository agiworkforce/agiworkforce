export class HttpError extends Error {
  override readonly name = 'HttpError';
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface HttpRequest {
  readonly method: 'GET' | 'POST' | 'PUT';
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: unknown;
  /** How often to ask again when nothing came back or the server was busy. */
  readonly retries?: number;
  readonly signal?: AbortSignal | undefined;
}

export interface HttpAnswer {
  readonly status: number;
  readonly body: unknown;
  readonly headers: Headers;
}

const TIMEOUT_MS = 30_000;
const MAX_ANSWER = 16 * 1024 * 1024;

export function pause(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, milliseconds);
    signal?.addEventListener('abort', done, { once: true });
  });
}

function mayAskAgain(status: number): boolean {
  return status === 429 || status >= 500;
}

/** Sends JSON and reads JSON. A status over 299 comes back as an answer, not as an error. */
export async function requestJson(request: HttpRequest): Promise<HttpAnswer> {
  const attempts = 1 + (request.retries ?? 0);
  for (let attempt = 1; ; attempt += 1) {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const response = await fetch(request.url, {
        method: request.method,
        headers: {
          accept: 'application/json',
          'user-agent': 'agi-improvement-runner',
          ...(request.body === undefined ? {} : { 'content-type': 'application/json' }),
          ...request.headers,
        },
        ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
        // A redirect would carry the credential to an address nobody configured.
        redirect: 'error',
        signal: request.signal ? AbortSignal.any([request.signal, timeout]) : timeout,
      });
      const text = await response.text();
      if (attempt < attempts && mayAskAgain(response.status)) {
        const wait = Number(response.headers.get('retry-after'));
        await pause(wait > 0 && wait <= 60 ? wait * 1_000 : attempt * 1_000, request.signal);
        continue;
      }
      return {
        status: response.status,
        body: text.length > MAX_ANSWER ? null : parse(text),
        headers: response.headers,
      };
    } catch (error) {
      if (attempt >= attempts || request.signal?.aborted) throw error;
      await pause(attempt * 1_000, request.signal);
    }
  }
}

function parse(text: string): unknown {
  if (text === '') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
