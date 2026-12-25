import { translateUi } from './translate';

const NETWORK_FAILURE = /failed to fetch|networkerror|network request failed|\bload failed\b/i;
const HTTP_STATUS_SUFFIX = /\(HTTP\s+(\d{3})\)\s*$/;
const REQUEST_STATUS_SENTENCE =
  /(?:\((?:HTTP\s+)?|\b(?:HTTP|status|answered|responded|returned|rejected|failed)\b(?:\s+(?:with|status|HTTP|code))*\s*:?\s+)([45]\d{2})\)?[.!]?\s*$/i;

export function offlineErrorMessage(): string {
  return translateUi(
    'errors',
    'network.offline',
    'You appear to be offline. Check your connection.',
  );
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function networkErrorMessage(error: unknown): string | null {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  // Offline, the sign-in token cannot be refreshed, which reads as signed out.
  if (isOffline() && SIGNED_OUT_PHRASES.includes(barePhrase(raw))) return offlineErrorMessage();
  if (!(error instanceof TypeError || NETWORK_FAILURE.test(raw))) return null;
  return isOffline()
    ? offlineErrorMessage()
    : translateUi('errors', 'network.unreachable', 'Could not reach the server.');
}

export function httpStatusMessage(status: number | undefined): string | null {
  if (typeof status !== 'number') return null;
  if (status === 401) {
    return translateUi(
      'errors',
      'http.sessionExpired',
      'Your session has expired. Sign in again to continue.',
    );
  }
  if (status === 403)
    return translateUi('errors', 'http.forbidden', 'You do not have access to this.');
  if (status === 404) return translateUi('errors', 'http.notFound', 'That is no longer available.');
  if (status === 408) {
    return translateUi('errors', 'http.timeout', 'The server took too long to answer. Try again.');
  }
  if (status === 429) {
    return translateUi(
      'errors',
      'http.rateLimited',
      'You are going a little fast. Wait a moment and try again.',
    );
  }
  if (status >= 500) {
    return translateUi(
      'errors',
      'http.server',
      'Something went wrong on our side. Try again shortly.',
    );
  }
  return null;
}

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const candidate =
    (error as { status?: unknown; statusCode?: unknown }).status ??
    (error as { statusCode?: unknown }).statusCode;
  if (typeof candidate === 'number') return candidate;
  const message = error instanceof Error ? error.message : '';
  const parsed =
    /^\s*HTTP\s+(\d{3})\b/.exec(message) ??
    HTTP_STATUS_SUFFIX.exec(message) ??
    REQUEST_STATUS_SENTENCE.exec(message);
  if (parsed) return Number(parsed[1]);
  return SIGNED_OUT_PHRASES.includes(barePhrase(message)) ? 401 : undefined;
}

const SIGNED_OUT_PHRASES = [
  'authentication required',
  'authentication is required',
  'not authenticated',
  'user not authenticated',
];

const REASON_PHRASES = [
  ...SIGNED_OUT_PHRASES,
  'bad request',
  'unauthorized',
  'unauthorised',
  'payment required',
  'forbidden',
  'not found',
  'method not allowed',
  'request timeout',
  'conflict',
  'gone',
  'payload too large',
  'unprocessable entity',
  'too many requests',
  'internal error',
  'internal server error',
  'not implemented',
  'bad gateway',
  'service unavailable',
  'gateway timeout',
  'unknown error',
  'access denied',
  'validation failed',
  'request failed',
  'upstream service error',
  'service temporarily unavailable',
];

const INTERNAL_MARKERS = [
  /0x[0-9a-f]{4,}/i,
  /\b[0-9a-f]{16,}\b/i,
  /\bat\s+\S+\s+\(/,
  /(^|\s)\/(usr|var|home|opt|tmp|Users)\//,
  /\b[A-Za-z]:\\/,
  /\b\w*(Error|Exception)\b\s*:/,
  /\bstack\s*trace\b/i,
  /\b(ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EPIPE)\b/,
  /\bcontract violation\b/i,
  /(^|:\s)(Too big|Too small|Invalid input|Invalid option): expected\b/,
  /(^|:\s)(Invalid key in record|Invalid element in \w+|Unrecognized keys?: ")/,
  /(^|:\s)Invalid string: must\b/,
];

const SQL_VERB = /\b(SELECT|INSERT|UPDATE|DELETE)\s/i;
const SQL_TAIL = /\s(FROM|INTO|SET)\b/i;

function looksInternal(message: string): boolean {
  const verb = SQL_VERB.exec(message);
  if (verb && SQL_TAIL.test(message.slice(verb.index + verb[0].length))) return true;
  return INTERNAL_MARKERS.some((marker) => marker.test(message));
}

function barePhrase(message: string): string {
  const trimmed = message.trim();
  let end = trimmed.length;
  while (end > 0 && (trimmed[end - 1] === '.' || trimmed[end - 1] === '!')) end -= 1;
  return trimmed.slice(0, end).toLowerCase();
}

function isMachineShaped(message: string): boolean {
  if (
    /^\s*HTTP\s+\d{3}\b/.test(message) ||
    HTTP_STATUS_SUFFIX.test(message) ||
    REQUEST_STATUS_SENTENCE.test(message)
  ) {
    return true;
  }
  return REASON_PHRASES.includes(barePhrase(message));
}

function isSchemaValidationError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === 'ZodError' &&
    Array.isArray((error as { issues?: unknown }).issues)
  );
}

export function toUserMessage(error: unknown, fallback: string): string {
  const network = networkErrorMessage(error);
  if (network) return network;

  if (isSchemaValidationError(error)) return fallback;

  const raw = error instanceof Error ? error.message.trim() : '';
  const own = statusOf(error) === 400 ? raw.replace(/^HTTP\s+400:\s*/, '').trim() : raw;
  if (own && !isMachineShaped(own) && !looksInternal(own)) return own;

  return httpStatusMessage(statusOf(error)) ?? fallback;
}

export const toUserMessageWithStatus = toUserMessage;
