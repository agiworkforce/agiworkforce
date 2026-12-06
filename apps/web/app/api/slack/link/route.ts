import 'server-only';

import { randomBytes } from 'node:crypto';

import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

import {
  ManagedCloudSlackLinkConfirmSchema,
  ManagedCloudSlackLinkPreviewSchema,
  ManagedCloudSlackLinkSignInSchema,
} from '@agiworkforce/cloud-contracts';

import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { setHostStateCookie } from '@/lib/security/host-state-cookie';
import { getNeonDb } from '@/lib/server/neon-db';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { readSlackUser } from '@/lib/slack/slack-api';
import {
  SLACK_LINK_STATE_COOKIE,
  SLACK_LINK_STATE_TTL_SECONDS,
  SLACK_OPENID_AUTHORIZE_URL,
  SLACK_OPENID_SCOPES,
  isSlackAppConfigured,
  slackAppCredentials,
  slackAppOrigin,
  slackLinkRedirectUri,
} from '@/lib/slack/slack-config';
import { sanitizeSlackDisplayName } from '@/lib/slack/slack-display-name';
import { findSlackInstallationById } from '@/lib/slack/slack-installations';
import {
  encodeSlackLinkState,
  isSlackLinkToken,
  previewSlackLinkRequest,
} from '@/lib/slack/slack-links';
import { resolveOrganizationMembershipId } from '@/lib/services/active-workspace-service';
import {
  listSlackLinkWorkspaces,
  slackPlanAllowed,
  slackRequiredPlans,
} from '@/lib/slack/slack-settings';

const EXPIRED_LINK =
  'This link has expired or was already used. Send AGI a message in Slack to get a new one.';

async function handlePreview(request: NextRequest): Promise<NextResponse> {
  const { db, userId, organizationId } = await getUserScopedDb(request, {
    resolveOrganization: true,
  });
  const rateLimitResponse = await withRateLimit(request, 'slack-link', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;
  if (!isSlackAppConfigured()) {
    throw createError.serviceUnavailable('AGI in Slack is not available right now');
  }

  const token = new URL(request.url).searchParams.get('token');
  if (!isSlackLinkToken(token)) throw createError.validation('This link is not valid');
  const pending = await previewSlackLinkRequest(getNeonDb(), token);
  if (!pending) throw createError.notFound(EXPIRED_LINK);

  const installation = await findSlackInstallationById(getNeonDb(), pending.installationId);
  if (!installation) throw createError.notFound(EXPIRED_LINK);
  const profile = await readSlackUser(installation.botToken, pending.slackUserId).catch(
    (error: unknown) => {
      logger.warn(
        { error, teamId: installation.teamId },
        'Slack profile was unreadable at link preview',
      );
      return null;
    },
  );
  const slackUserName = profile ? sanitizeSlackDisplayName(profile.displayName) : '';

  const workspaces = await listSlackLinkWorkspaces(db, userId);
  return NextResponse.json(
    ManagedCloudSlackLinkPreviewSchema.parse({
      teamName: pending.teamName,
      slackUserName: slackUserName || null,
      expiresAt: pending.expiresAt,
      workspaces,
      selectedWorkspaceId: workspaces.some((workspace) => workspace.id === organizationId)
        ? organizationId
        : null,
      requiredPlans: slackRequiredPlans(),
    }),
  );
}

async function handleConfirm(request: NextRequest): Promise<NextResponse> {
  const { db: requestDb, userId } = await getUserScopedDb(request, {
    resolveOrganization: true,
  });
  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'slack-link', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;

  const origin = slackAppOrigin();
  const credentials = slackAppCredentials();
  if (!origin || !credentials || !isSlackAppConfigured()) {
    throw createError.serviceUnavailable('AGI in Slack is not available right now');
  }
  const parsed = ManagedCloudSlackLinkConfirmSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success || !isSlackLinkToken(parsed.data.token)) {
    throw createError.validation('This link is not valid');
  }
  const organizationId = parsed.data.organizationId;
  if (
    organizationId !== null &&
    !(await resolveOrganizationMembershipId(requestDb, userId, organizationId))
  ) {
    throw createError.forbidden('You are not a member of that workspace');
  }
  if (!(await slackPlanAllowed(requestDb.withOrg(organizationId), userId, organizationId))) {
    throw createError.forbidden(`AGI in Slack is available on ${slackRequiredPlans()} plans.`);
  }

  const pending = await previewSlackLinkRequest(getNeonDb(), parsed.data.token);
  if (!pending) throw createError.notFound(EXPIRED_LINK);

  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  setHostStateCookie(
    await cookies(),
    SLACK_LINK_STATE_COOKIE,
    encodeSlackLinkState({ state, nonce, token: parsed.data.token, organizationId }),
    userId,
    { maxAgeSeconds: SLACK_LINK_STATE_TTL_SECONDS },
  );

  const authorizeUrl = new URL(SLACK_OPENID_AUTHORIZE_URL);
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('client_id', credentials.clientId);
  authorizeUrl.searchParams.set('scope', SLACK_OPENID_SCOPES.join(' '));
  authorizeUrl.searchParams.set('redirect_uri', slackLinkRedirectUri(origin));
  authorizeUrl.searchParams.set('state', state);
  authorizeUrl.searchParams.set('nonce', nonce);
  authorizeUrl.searchParams.set('team', pending.teamId);

  return NextResponse.json(
    ManagedCloudSlackLinkSignInSchema.parse({ authorizeUrl: authorizeUrl.toString() }),
  );
}

export const GET = withErrorHandler(handlePreview);
export const POST = withErrorHandler(handleConfirm);
