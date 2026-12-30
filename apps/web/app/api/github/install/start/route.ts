import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { CLOUD_CODE_PAGE_ROUTE } from '@agiworkforce/types';
import {
  generateGitHubInstallState,
  getGitHubAppInstallUrl,
  getGitHubUserAuthorizationUrl,
  isGitHubInstallationLinkingAvailable,
} from '@/lib/github-app';
import { GITHUB_CONNECT_RETURN_COOKIE, githubConnectReturnPath } from '@/lib/github-connect-return';
import {
  GITHUB_INSTALL_STATE_COOKIE,
  GITHUB_OAUTH_STATE_COOKIE,
  GITHUB_PENDING_INSTALLATION_COOKIE,
  GITHUB_STATE_COOKIE_MAX_AGE_SECONDS,
} from '@/lib/github-install-app-return';
import { setHostStateCookie } from '@/lib/security/host-state-cookie';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { isAuthGateRefusal, unauthorizedResponseFor } from '@/lib/api-auth-response';
import { withPrivateNoStore } from '@/lib/private-cache-policy';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { buildWorkspaceCodeGateResponse } from '@/lib/services/organization-policy-code-gate';
import { publicOrigin } from '@/lib/server/public-origin';

const GITHUB_SCOPE = { resolveOrganization: false } as const;

interface InstallationLinkRow extends Record<string, unknown> {
  installation_id: string | number;
  verified: boolean;
}

function rememberReturnPath(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  request: NextRequest,
): void {
  const returnPath = githubConnectReturnPath(request.nextUrl.searchParams.get('returnPath'));
  if (!returnPath) return;
  cookieStore.set({
    name: GITHUB_CONNECT_RETURN_COOKIE,
    value: returnPath,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 600,
    path: '/',
  });
}

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'default');
  if (rateLimitResponse) return rateLimitResponse;

  let userId: string;
  let db: Awaited<ReturnType<typeof getUserScopedDb>>['db'];
  try {
    ({ userId, db } = await getUserScopedDb(request, GITHUB_SCOPE));
  } catch (authError) {
    if (isAuthGateRefusal(authError)) {
      return unauthorizedResponseFor(authError);
    }
    const loginUrl = new URL('/login', publicOrigin(request));
    loginUrl.searchParams.set('redirectTo', '/connectors');
    return NextResponse.redirect(loginUrl);
  }

  const codeGate = await buildWorkspaceCodeGateResponse(
    db,
    userId,
    { act: 'connect_github' },
    request,
  );
  if (codeGate) return codeGate;

  if (!isGitHubInstallationLinkingAvailable()) {
    return NextResponse.redirect(
      new URL('/connectors?github=ownership_proof_required', publicOrigin(request)),
    );
  }

  const installUrl = getGitHubAppInstallUrl();
  if (!installUrl) {
    return NextResponse.redirect(new URL('/connectors?github=unavailable', publicOrigin(request)));
  }

  let links: InstallationLinkRow[] = [];
  try {
    links = await db.query<InstallationLinkRow>(
      `select installation_id,
              ownership_verified_at is not null as verified
         from github_installations
        where user_id = $1
        order by created_at asc`,
      [userId],
    );
  } catch (error) {
    logger.error({ error, userId }, 'GitHub installation lookup failed before connect');
    return NextResponse.redirect(
      new URL('/connectors?github=install_failed', publicOrigin(request)),
    );
  }

  const verified = links.filter(
    (row) => row.verified === true && Number.isSafeInteger(Number(row.installation_id)),
  );
  const requestedReturn = githubConnectReturnPath(request.nextUrl.searchParams.get('returnPath'));
  if (verified.length > 0 && requestedReturn === CLOUD_CODE_PAGE_ROUTE) {
    return NextResponse.redirect(new URL(requestedReturn, publicOrigin(request)));
  }

  const pending = links.find(
    (row) => row.verified !== true && Number.isSafeInteger(Number(row.installation_id)),
  );
  const cookieStore = await cookies();
  if (pending) {
    const installationId = Number(pending.installation_id);
    const oauthState = generateGitHubInstallState();
    const callbackUrl = new URL('/api/github/oauth/callback', publicOrigin(request)).toString();
    let authorizationUrl: string;
    try {
      authorizationUrl = getGitHubUserAuthorizationUrl(oauthState, callbackUrl);
    } catch (error) {
      logger.error({ error, userId }, 'Failed to resume GitHub ownership proof');
      return NextResponse.redirect(
        new URL('/connectors?github=oauth_failed', publicOrigin(request)),
      );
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
    rememberReturnPath(cookieStore, request);
    return NextResponse.redirect(authorizationUrl);
  }

  const state = generateGitHubInstallState();
  setHostStateCookie(cookieStore, GITHUB_INSTALL_STATE_COOKIE, state, userId, {
    maxAgeSeconds: GITHUB_STATE_COOKIE_MAX_AGE_SECONDS,
  });
  rememberReturnPath(cookieStore, request);

  const target = new URL(installUrl);
  target.searchParams.set('state', state);
  return NextResponse.redirect(target);
}

export const GET = withPrivateNoStore(handleGet);
