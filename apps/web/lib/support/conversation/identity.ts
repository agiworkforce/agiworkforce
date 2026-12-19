import 'server-only';

import type { NextRequest } from 'next/server';
import { SUPPORT_CONVERSATION_ACCESS_HEADER } from '@agiworkforce/cloud-contracts/support';

import { resolveAnonymousSession } from '@/lib/anonymous-session';
import { getOptionalAuthUser } from '@/lib/api-auth';
import { getNeonDb } from '@/lib/server/neon-db';

import { ownerKeyFromAccessToken } from './access-token';

export interface ConversationRequester {
  /** The account id when signed in, else the anonymous session id; never client-supplied. */
  ownerSessionKey: string;
  userId: string | null;
  /** The request reached this conversation through an emailed access link. */
  viaAccessLink: boolean;
  /** Set-Cookie values the response must carry. */
  setCookies: string[];
}

/**
 * The anonymous cookie's name, read from a freshly minted cookie so it stays
 * owned by lib/anonymous-session.ts.
 */
function anonymousCookieName(): string {
  const minted = resolveAnonymousSession(new Request('https://support.invalid/')).newCookie ?? '';
  return minted.slice(0, minted.indexOf('='));
}

/** Expires the anonymous cookie, so the next signed-out visitor on this browser starts fresh. */
export function retireAnonymousCookie(): string {
  return `${anonymousCookieName()}=; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=0`;
}

/**
 * The anonymous session behind this browser, when it already has one; never
 * mints a new one.
 */
export function existingAnonymousSession(request: NextRequest): string | null {
  const anonymous = resolveAnonymousSession(request);
  return anonymous.newCookie ? null : anonymous.id;
}

/** The token of an emailed link. Header only: the link carries it in the URL fragment. */
export function accessTokenFrom(request: NextRequest): string | null {
  const token = request.headers.get(SUPPORT_CONVERSATION_ACCESS_HEADER);
  return token && token.length <= 1_000 ? token : null;
}

/**
 * Who is asking about support conversations: the signed-in account, else the
 * anonymous session. A signed-in request is never matched by the anonymous
 * cookie; conversations that cookie started are added to the account only by
 * the customer's explicit claim (claim route).
 *
 * `allowAccessLink` is set only by the routes a link may use (reading the
 * thread, sending a message): with a valid link for `conversationId` the
 * caller acts as that conversation's owner, for that conversation only.
 */
export async function resolveConversationRequester(
  request: NextRequest,
  options: { conversationId?: string; allowAccessLink?: boolean } = {},
): Promise<ConversationRequester> {
  const userId = (await getOptionalAuthUser(request))?.userId ?? null;

  if (options.allowAccessLink && options.conversationId) {
    const token = accessTokenFrom(request);
    if (token) {
      const owner = await ownerKeyFromAccessToken(getNeonDb(), options.conversationId, token);
      if (owner && owner !== userId) {
        return { ownerSessionKey: owner, userId, viaAccessLink: true, setCookies: [] };
      }
    }
  }

  if (userId) {
    return { ownerSessionKey: userId, userId, viaAccessLink: false, setCookies: [] };
  }

  const anonymous = resolveAnonymousSession(request);
  return {
    ownerSessionKey: anonymous.id,
    userId: null,
    viaAccessLink: false,
    setCookies: anonymous.newCookie ? [anonymous.newCookie] : [],
  };
}
