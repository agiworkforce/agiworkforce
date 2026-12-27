import {
  CLIENT_CAPABILITIES_REQUEST_HEADER,
  LARGE_CHAT_FILES_CAPABILITY,
} from '@agiworkforce/cloud-contracts';
import {
  clerkSessionSubject,
  hasClerkSessionCookie,
  hasUsableClerkSessionToken,
} from '@/lib/clerk-session';

const TOKEN_WAIT_MS = 4000;
const TOKEN_POLL_MS = 100;
/** A request older than this is taken for stuck: a new caller gets one of its own. */
const SHARED_REQUEST_MAX_AGE_MS = TOKEN_WAIT_MS + 5000;
const REQUEST_LIMIT_MS = 30_000;

interface MeRequest {
  startedAt: number;
  /** The account the request was sent for; unknown until it is sent with the cookie of that moment. */
  sentFor: { subject: string | null } | null;
  response: Promise<Response>;
}

/** Shared only by callers asking for the account it was sent for, so one account's answer never reaches the next. */
let inFlight: MeRequest | null = null;

async function waitForUsableToken(): Promise<void> {
  if (!hasClerkSessionCookie() || hasUsableClerkSessionToken()) return;
  const deadline = Date.now() + TOKEN_WAIT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, TOKEN_POLL_MS));
    if (hasUsableClerkSessionToken()) return;
  }
}

function startRequest(): MeRequest {
  const request: MeRequest = {
    startedAt: Date.now(),
    sentFor: null,
    response: waitForUsableToken()
      .then(() => {
        request.sentFor = { subject: clerkSessionSubject() };
        return fetch('/api/me', {
          credentials: 'include',
          signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
          headers: { [CLIENT_CAPABILITIES_REQUEST_HEADER]: LARGE_CHAT_FILES_CAPABILITY },
        });
      })
      .finally(() => {
        if (inFlight === request) inFlight = null;
      }),
  };
  return request;
}

export function requestMe(): Promise<Response> {
  const current = inFlight;
  const shared =
    current &&
    Date.now() - current.startedAt < SHARED_REQUEST_MAX_AGE_MS &&
    (current.sentFor === null || current.sentFor.subject === clerkSessionSubject())
      ? current
      : null;
  const request = shared ?? startRequest();
  inFlight = request;
  return request.response.then((response) => response.clone());
}
