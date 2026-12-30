import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { logger } from '@/lib/logger';
import { withPrivateNoStore } from '@/lib/private-cache-policy';
import {
  GITHUB_INSTALL_STATE_COOKIE,
  GITHUB_OAUTH_STATE_COOKIE,
  GITHUB_PENDING_INSTALLATION_COOKIE,
  GITHUB_STATE_COOKIE_MAX_AGE_SECONDS,
  appInstallReturnUrl,
  recordAppInstallation,
} from '@/lib/github-install-app-return';
import {
  clearHostStateCookie,
  readHostStateCookie,
  setHostStateCookie,
} from '@/lib/security/host-state-cookie';
import { withRateLimit } from '@/lib/rate-limit';
import { getClerkAuthUser } from '@/lib/api-auth';
import { isAuthGateRefusal, unauthorizedResponseFor } from '@/lib/api-auth-response';
import {
  generateGitHubInstallState,
  getGitHubUserAuthorizationUrl,
  isGitHubInstallationLinkingAvailable,
} from '@/lib/github-app';
import { publicOrigin } from '@/lib/server/public-origin';

const GITHUB_STATE_PATTERN = /^[a-f0-9]{64}$/i;

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'default');
  if (rateLimitResponse) return rateLimitResponse;

  const { searchParams } = new URL(request.url);
  const installationId = Number(searchParams.get('installation_id'));
  const state = searchParams.get('state');

  if (!Number.isSafeInteger(installationId) || installationId <= 0) {
    return NextResponse.redirect(
      new URL('/connectors?github=install_failed', publicOrigin(request)),
    );
  }

  if (state && GITHUB_STATE_PATTERN.test(state)) {
    const appAuthorization = await recordAppInstallation(state, installationId);
    if (appAuthorization) {
      if (!isGitHubInstallationLinkingAvailable()) {
        return NextResponse.redirect(appInstallReturnUrl({ error: 'unavailable' }));
      }
      try {
        const callbackUrl = new URL('/api/github/oauth/callback', publicOrigin(request)).toString();
        return NextResponse.redirect(
          getGitHubUserAuthorizationUrl(
            appAuthorization.oauthState,
            callbackUrl,
            appAuthorization.codeChallenge,
          ),
        );
      } catch (error) {
        logger.error({ error }, 'Failed to start GitHub user authorization for an app install');
        return NextResponse.redirect(appInstallReturnUrl({ error: 'failed' }));
      }
    }
  }

  let userId: string;
  try {
    ({ userId } = await getClerkAuthUser(request));
  } catch (authError) {
    if (isAuthGateRefusal(authError)) {
      return unauthorizedResponseFor(authError);
    }
    const loginUrl = new URL('/login', publicOrigin(request));
    loginUrl.searchParams.set('redirectTo', '/connectors');
    return NextResponse.redirect(loginUrl);
  }

  const cookieStore = await cookies();
  const storedState = readHostStateCookie(cookieStore, GITHUB_INSTALL_STATE_COOKIE, userId);
  if (
    !state ||
    !storedState ||
    !GITHUB_STATE_PATTERN.test(state) ||
    !GITHUB_STATE_PATTERN.test(storedState) ||
    state !== storedState
  ) {
    logger.warn(
      { hasState: !!state, hasStoredState: !!storedState },
      'GitHub install callback: state mismatch',
    );
    return NextResponse.redirect(
      new URL('/connectors?github=invalid_state', publicOrigin(request)),
    );
  }

  clearHostStateCookie(cookieStore, GITHUB_INSTALL_STATE_COOKIE);

  if (!isGitHubInstallationLinkingAvailable()) {
    logger.warn(
      { installationId },
      'GitHub installation callback rejected: user ownership proof is unavailable',
    );
    return NextResponse.redirect(
      new URL('/connectors?github=ownership_proof_required', publicOrigin(request)),
    );
  }

  const oauthState = generateGitHubInstallState();
  const callbackUrl = new URL('/api/github/oauth/callback', publicOrigin(request)).toString();
  let authorizationUrl: string;
  try {
    authorizationUrl = getGitHubUserAuthorizationUrl(oauthState, callbackUrl);
  } catch (error) {
    logger.error({ error }, 'Failed to start GitHub user authorization');
    return NextResponse.redirect(new URL('/connectors?github=oauth_failed', publicOrigin(request)));
  }

  const lifetime = { maxAgeSeconds: GITHUB_STATE_COOKIE_MAX_AGE_SECONDS };
  setHostStateCookie(
    cookieStore,
    GITHUB_PENDING_INSTALLATION_COOKIE,
    String(installationId),
    userId,
    lifetime,
  );
  setHostStateCookie(cookieStore, GITHUB_OAUTH_STATE_COOKIE, oauthState, userId, lifetime);

  return NextResponse.redirect(authorizationUrl);
}

export const GET = withPrivateNoStore(handleGet);
