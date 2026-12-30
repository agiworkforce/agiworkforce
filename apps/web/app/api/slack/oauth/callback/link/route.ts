import 'server-only';

import { timingSafeEqual } from 'node:crypto';

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';

import { isAuthGateRefusal, unauthorizedResponseFor } from '@/lib/api-auth-response';
import { withErrorHandler } from '@/lib/error-handler';
import { logger } from '@/lib/logger';
import { withPrivateNoStore } from '@/lib/private-cache-policy';
import { withRateLimit } from '@/lib/rate-limit';
import { clearHostStateCookie, readHostStateCookie } from '@/lib/security/host-state-cookie';
import { getNeonDb } from '@/lib/server/neon-db';
import { getUserScopedDb, type UserScopedDb } from '@/lib/server/rls-db';
import { resolveOrganizationMembershipId } from '@/lib/services/active-workspace-service';
import { emitIdentitySecurityEvent } from '@/lib/services/identity-events';
import {
  exchangeSlackOpenIdCode,
  postSlackMessage,
  readSlackUser,
  type SlackSignedInUser,
} from '@/lib/slack/slack-api';
import {
  SLACK_LINK_PATH,
  SLACK_LINK_STATE_COOKIE,
  SLACK_OPENID_ISSUER,
  isSlackAppConfigured,
  slackAppCredentials,
  slackAppOrigin,
  slackLinkRedirectUri,
  slackLinkResultUrl,
  slackSettingsUrl,
} from '@/lib/slack/slack-config';
import type { SlackLinkResult } from '@/lib/slack/slack-contract';
import { sanitizeSlackDisplayName } from '@/lib/slack/slack-display-name';
import { findSlackInstallationById } from '@/lib/slack/slack-installations';
import {
  SlackLinkConflictError,
  consumeSlackLinkRequest,
  decodeSlackLinkState,
  linkSlackAccount,
  previewSlackLinkRequest,
} from '@/lib/slack/slack-links';
import { linkedMessage } from '@/lib/slack/slack-messages';
import { slackPlanAllowed } from '@/lib/slack/slack-settings';
import { publicOrigin } from '@/lib/server/public-origin';

function statesMatch(expected: string, received: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function finish(origin: string, result: SlackLinkResult): Promise<NextResponse> {
  clearHostStateCookie(await cookies(), SLACK_LINK_STATE_COOKIE);
  return NextResponse.redirect(slackLinkResultUrl(origin, result));
}

// Sign in with Slack returns here. The link request is used up, and the Slack user linked, only
// when Slack names the same workspace and user the request was issued to: a link token forwarded
// to someone else proves nothing, because that person cannot sign in to Slack as its owner.
async function handleGet(request: NextRequest): Promise<Response> {
  let scope: UserScopedDb;
  try {
    scope = await getUserScopedDb(request, { resolveOrganization: true });
  } catch (authError) {
    if (isAuthGateRefusal(authError)) return unauthorizedResponseFor(authError);
    const loginUrl = new URL('/login', publicOrigin(request));
    loginUrl.searchParams.set('redirectTo', SLACK_LINK_PATH);
    return NextResponse.redirect(loginUrl);
  }
  const { db: requestDb, userId } = scope;
  const rateLimitResponse = await withRateLimit(request, 'slack-link', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;

  const origin = slackAppOrigin();
  const credentials = slackAppCredentials();
  if (!origin) return NextResponse.redirect(new URL('/chat', publicOrigin(request)));
  if (!credentials || !isSlackAppConfigured()) return finish(origin, 'unavailable');

  const params = new URL(request.url).searchParams;
  const stored = decodeSlackLinkState(
    readHostStateCookie(await cookies(), SLACK_LINK_STATE_COOKIE, userId),
  );
  if (params.get('error')) return finish(origin, 'denied');
  const state = params.get('state') ?? '';
  const code = params.get('code') ?? '';
  if (!stored || !code || !statesMatch(stored.state, state)) {
    logger.warn(
      { hasState: Boolean(state), hasStoredState: Boolean(stored) },
      'Slack link callback refused: the state does not match this browser',
    );
    return finish(origin, 'invalid_state');
  }

  let signedIn: SlackSignedInUser;
  try {
    signedIn = await exchangeSlackOpenIdCode({
      credentials,
      code,
      redirectUri: slackLinkRedirectUri(origin),
      nonce: stored.nonce,
      issuer: SLACK_OPENID_ISSUER,
    });
  } catch (error) {
    logger.error({ error, userId }, 'Sign in with Slack could not be completed for a link');
    return finish(origin, 'failed');
  }

  const serviceDb = getNeonDb();
  const pending = await previewSlackLinkRequest(serviceDb, stored.token);
  if (!pending) return finish(origin, 'expired');
  if (pending.teamId !== signedIn.teamId || pending.slackUserId !== signedIn.slackUserId) {
    logger.warn(
      {
        teamMatches: pending.teamId === signedIn.teamId,
        userMatches: pending.slackUserId === signedIn.slackUserId,
      },
      'Slack link refused: the Slack account that signed in is not the one the link was issued to',
    );
    return finish(origin, 'mismatch');
  }

  const organizationId = stored.organizationId;
  if (
    organizationId !== null &&
    !(await resolveOrganizationMembershipId(requestDb, userId, organizationId))
  ) {
    return finish(origin, 'not_allowed');
  }
  const db = requestDb.withOrg(organizationId);
  if (!(await slackPlanAllowed(db, userId, organizationId))) return finish(origin, 'not_allowed');

  const consumed = await consumeSlackLinkRequest(serviceDb, stored.token, signedIn);
  if (!consumed) return finish(origin, 'expired');
  const installation = await findSlackInstallationById(serviceDb, consumed.installationId);
  if (!installation) return finish(origin, 'expired');

  const profile = await readSlackUser(installation.botToken, consumed.slackUserId).catch(
    (error: unknown) => {
      logger.warn({ error, teamId: installation.teamId }, 'Slack profile was unreadable at link');
      return null;
    },
  );
  const slackUserName = profile ? sanitizeSlackDisplayName(profile.displayName) || null : null;
  let linkId: string;
  try {
    linkId = await linkSlackAccount(db, {
      userId,
      organizationId,
      installationId: installation.id,
      slackUserId: consumed.slackUserId,
      slackUserName,
    });
  } catch (error) {
    if (error instanceof SlackLinkConflictError) return finish(origin, 'conflict');
    throw error;
  }

  await emitIdentitySecurityEvent(serviceDb, {
    userId,
    event: 'slack_account_linked',
    subjectRef: linkId,
    noticeRef: linkId,
    request,
    organizationId,
    surface: 'web',
    context: `${slackUserName ?? 'A Slack account'} in ${installation.teamName} can now ask AGI questions as you. Unlink it in Slack settings.`,
    detail: {
      resourceType: 'slack_account',
      resourceId: linkId,
      resourceName: installation.teamName,
      provider: 'slack',
      subjectRef: `${installation.teamId}:${consumed.slackUserId}`,
    },
  });

  const welcome = linkedMessage(slackSettingsUrl(origin));
  await postSlackMessage(installation.botToken, {
    channel: consumed.slackUserId,
    text: welcome.text,
    blocks: welcome.blocks,
  }).catch((error: unknown) => {
    logger.warn({ error, teamId: installation.teamId }, 'Slack link confirmation was not sent');
  });

  return finish(origin, 'linked');
}

export const GET = withPrivateNoStore(withErrorHandler(handleGet));
