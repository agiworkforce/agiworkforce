'use client';

import { clerkSessionEnded, hasUsableClerkSessionToken } from '@/lib/clerk-session';
import { refreshIdentitySession, renewIdentitySession, type SessionRenewal } from './token';

/** A cookie-authenticated fetch that refreshes the session once on a 401 before giving up. */
export async function fetchRefreshingSession(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status !== 401 || !(await refreshIdentitySession())) return response;
  return fetch(input, init);
}

/** Long enough for the request to arrive while its token is alive. */
const REQUEST_MARGIN_MS = 5_000;
/** A token lives for a minute, so one renewed this recently was alive for the request. */
const RENEWED_JUST_NOW_MS = 30_000;
let renewedAt: number | null = null;

async function renew(): Promise<SessionRenewal> {
  const renewal = await renewIdentitySession();
  if (renewal === 'renewed') renewedAt = Date.now();
  return renewal;
}

function renewedJustNow(): boolean {
  return renewedAt !== null && Date.now() - renewedAt < RENEWED_JUST_NOW_MS;
}

export interface AnswerForSession {
  response: Response;
  /**
   * False when the answer reads as "not signed in" while this browser holds a session that could
   * not be asked about: it then says nothing of what the account may see.
   */
  settled: boolean;
}

/**
 * For an endpoint that serves visitors as well as accounts. With an expired session it answers as
 * to a visitor, with an empty list or a "not found", so an expired token is renewed first, and
 * an answer that `readsAsSignedOut` is believed only after the session was renewed once. A visitor
 * waits for nothing.
 */
export async function sendForSession(
  send: () => Promise<Response>,
  readsAsSignedOut: (response: Response) => boolean,
): Promise<AnswerForSession> {
  if (clerkSessionEnded()) return { response: await send(), settled: true };
  let renewal = hasUsableClerkSessionToken(REQUEST_MARGIN_MS) ? null : await renew();
  const response = await send();
  if (!readsAsSignedOut(response) || renewedJustNow()) return { response, settled: true };
  renewal ??= await renew();
  return renewal === 'renewed'
    ? { response: await send(), settled: true }
    : { response, settled: renewal === 'ended' };
}
