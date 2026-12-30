import 'server-only';

import { randomBytes } from 'node:crypto';

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';

import { getClerkAuthUser } from '@/lib/api-auth';
import { isAuthGateRefusal, unauthorizedResponseFor } from '@/lib/api-auth-response';
import { withPrivateNoStore } from '@/lib/private-cache-policy';
import { withRateLimit } from '@/lib/rate-limit';
import { setHostStateCookie } from '@/lib/security/host-state-cookie';
import {
  SLACK_AUTHORIZE_URL,
  SLACK_BOT_SCOPES,
  SLACK_INSTALL_STATE_COOKIE,
  SLACK_INSTALL_STATE_TTL_SECONDS,
  isSlackAppConfigured,
  slackAppCredentials,
  slackAppOrigin,
  slackOAuthRedirectUri,
  slackSettingsUrl,
} from '@/lib/slack/slack-config';
import { publicOrigin } from '@/lib/server/public-origin';

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'slack-settings');
  if (rateLimitResponse) return rateLimitResponse;

  const origin = slackAppOrigin();
  let userId: string;
  try {
    ({ userId } = await getClerkAuthUser(request));
  } catch (authError) {
    if (isAuthGateRefusal(authError)) {
      return unauthorizedResponseFor(authError);
    }
    const loginUrl = new URL('/login', publicOrigin(request));
    loginUrl.searchParams.set('redirectTo', '/chat?settings=slack');
    return NextResponse.redirect(loginUrl);
  }

  const credentials = slackAppCredentials();
  if (!origin || !credentials || !isSlackAppConfigured()) {
    return NextResponse.redirect(
      origin ? slackSettingsUrl(origin, 'unavailable') : new URL('/chat', publicOrigin(request)),
    );
  }

  const state = randomBytes(32).toString('hex');
  setHostStateCookie(await cookies(), SLACK_INSTALL_STATE_COOKIE, state, userId, {
    maxAgeSeconds: SLACK_INSTALL_STATE_TTL_SECONDS,
  });

  const target = new URL(SLACK_AUTHORIZE_URL);
  target.searchParams.set('client_id', credentials.clientId);
  target.searchParams.set('scope', SLACK_BOT_SCOPES.join(','));
  target.searchParams.set('redirect_uri', slackOAuthRedirectUri(origin));
  target.searchParams.set('state', state);
  return NextResponse.redirect(target);
}

export const GET = withPrivateNoStore(handleGet);
