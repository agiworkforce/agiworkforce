import { NextRequest, NextResponse } from 'next/server';
import {
  ConversationShareAudienceChangeSchema,
  type ConversationShareAudienceResponse,
  type ConversationShareRevoked,
  type SharedConversation,
} from '@agiworkforce/cloud-contracts';
import { getNeonDb } from '@/lib/server/neon-db';
import { getCurrentCookieUserRlsDb, getUserScopedDb } from '@/lib/server/rls-db';
import {
  requireSelectedWorkspace,
  resolveActiveOrganizationId,
} from '@/lib/services/active-workspace-service';
import {
  requireOrganizationPermission,
  SHARE_INTO_WORKSPACE_DENIED_MESSAGE,
} from '@/lib/services/organization-permission-service';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getClerkAuthUser } from '@/lib/api-auth';
import { recordAuditEvent } from '@/lib/security-audit';
import { isAuthGateRefusal, unauthorizedResponseFor } from '@/lib/api-auth-response';
import { buildExternalSharingGateResponse } from '@/lib/managed-compute-gate';

import { shareRef } from '@/lib/share-ref';
import { SITE_URL } from '@/lib/seo/site';
import { withoutSystemMessages } from '@features/chat/lib/shared-conversation-snapshot';
import {
  getOrgReadableSessionByToken,
  getPublicSharedSessionByToken,
  readSharedSessionScope,
  resolveSessionShareTarget,
  SHARE_IN_OTHER_WORKSPACE_MESSAGE,
  SHARE_TOKEN_REGEX,
  updateSharedSessionAudience,
} from '@/lib/services/org-shared-session-service';
import {
  LEGAL_HOLD_KEPT_COPY,
  revokeShareLink,
  type RevokedShareLink,
} from '@/lib/services/shared-session-revocation';

const SHARE_AUDIT_ENDPOINT = '/api/share/[token]';

type RouteContext = { params: Promise<{ token: string }> };

/** Public rows first; workspace-only rows are left to the RLS-scoped read. */
async function readSessionForCaller(request: NextRequest, token: string) {
  const publiclyVisible = await getPublicSharedSessionByToken(getNeonDb(), token);
  if (publiclyVisible) return publiclyVisible;

  const scoped = await getCurrentCookieUserRlsDb(request);
  if (!scoped) return null;
  return getOrgReadableSessionByToken(scoped.db, token, scoped.userId);
}

async function handleGetShare(request: NextRequest, context: RouteContext) {
  const { token } = await context.params;

  if (!SHARE_TOKEN_REGEX.test(token)) {
    throw createError.notFound('Invalid token');
  }

  const rateLimitResponse = await withRateLimit(request, 'share-view');
  if (rateLimitResponse) return rateLimitResponse;

  const data = await readSessionForCaller(request, token);

  // An expired row answers exactly as a missing one: a revoked link a legal hold
  // keeps would otherwise tell anyone holding it that its owner is under a hold.
  if (!data || new Date(data.expiresAt).getTime() <= Date.now()) {
    throw createError.notFound('Shared session not found');
  }

  const messages = Array.isArray(data.messages) ? withoutSystemMessages(data.messages) : [];
  const shared: SharedConversation = {
    id: data.id,
    token: data.token,
    title: data.title,
    model_id: data.modelId,
    provider: data.provider,
    messages,
    total_messages: messages.length,
    visibility: data.visibility,
    expires_at: data.expiresAt,
    created_at: data.createdAt,
  };
  return NextResponse.json(shared);
}

async function handleDeleteShare(request: NextRequest, context: RouteContext) {
  const { token } = await context.params;

  if (!SHARE_TOKEN_REGEX.test(token)) {
    throw createError.notFound('Invalid token');
  }

  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  let userId: string;
  try {
    const authResult = await getClerkAuthUser(request);
    userId = authResult.userId;
  } catch (authError) {
    if (isAuthGateRefusal(authError)) {
      return unauthorizedResponseFor(authError);
    }
    throw createError.unauthorized();
  }

  const db = getNeonDb();

  let revoked: RevokedShareLink | null;
  try {
    revoked = await revokeShareLink(db, { userId, token });
  } catch (err) {
    logger.error({ err, share: shareRef(token), userId }, 'Failed to revoke shared session');
    throw createError.internal('Failed to revoke share');
  }

  // A caller who merely holds the link must not be told the revocation worked.
  if (!revoked) {
    throw createError.notFound('Shared session not found');
  }

  // A repeat revoke of a link a hold keeps changes nothing, so it records nothing.
  if (revoked.outcome !== 'unchanged') {
    const organizationId =
      revoked.outcome === 'kept' && revoked.legalHoldOrganizationId
        ? revoked.legalHoldOrganizationId
        : await resolveActiveOrganizationId(db, userId, request).catch(() => null);

    await recordAuditEvent({
      userId,
      organizationId,
      eventType: 'share_link_revoked',
      request,
      endpoint: SHARE_AUDIT_ENDPOINT,
      outcome: 'success',
      severity: 'info',
      detail: {
        resourceType: 'share_link',
        resourceId: revoked.id,
        ...(revoked.outcome === 'kept' ? LEGAL_HOLD_KEPT_COPY : {}),
      },
    }).catch((error) => {
      logger.error({ error, userId }, 'Failed to record share-link audit event');
    });
  }

  const answer: ConversationShareRevoked = { success: true };
  return NextResponse.json(answer);
}

/**
 * Move a conversation share between audiences.
 *
 * `organization` mints the grant row and closes the anonymous token page;
 * `public` drops the grant row and reopens it. Both writes run through the
 * RLS-scoped adapter, so 0186's policies, not this handler, decide whether the
 * caller may touch the row at all. The token and the expiry are untouched, so
 * switching back restores the same URL on the same clock.
 */
async function handleSetVisibility(request: NextRequest, context: RouteContext) {
  const { token } = await context.params;

  if (!SHARE_TOKEN_REGEX.test(token)) {
    throw createError.notFound('Shared session not found');
  }

  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const rateLimitResponse = await withRateLimit(request, 'share-create');
  if (rateLimitResponse) return rateLimitResponse;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw createError.validation('Request body must be JSON');
  }

  const parsed = ConversationShareAudienceChangeSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw createError.validation('Invalid share visibility request', parsed.error.flatten());
  }

  const { db, userId, organizationId } = await getUserScopedDb(request);
  const visibility = parsed.data.visibility;

  const ownerDb = getNeonDb();
  const stored = await readSharedSessionScope(ownerDb, { userId, token });
  if (!stored) {
    throw createError.notFound('Shared session not found');
  }
  const conversationOrganizationId = stored.conversation?.organizationId ?? null;
  if (stored.conversation) {
    await requireSelectedWorkspace(
      ownerDb,
      userId,
      request,
      conversationOrganizationId,
      SHARE_IN_OTHER_WORKSPACE_MESSAGE,
    );
  }

  const target = await resolveSessionShareTarget(db, { userId, token, organizationId });
  if (conversationOrganizationId && conversationOrganizationId !== target.organizationId) {
    throw createError.forbidden(SHARE_IN_OTHER_WORKSPACE_MESSAGE).asUserSafe();
  }

  if (visibility === 'organization') {
    await requireOrganizationPermission(
      userId,
      target.organizationId,
      'content.share',
      SHARE_INTO_WORKSPACE_DENIED_MESSAGE,
    );
  } else {
    const sharingGateResponse = await buildExternalSharingGateResponse(userId, request, [
      conversationOrganizationId,
      stored.grantOrganizationId,
    ]);
    if (sharingGateResponse) return sharingGateResponse;
  }

  const { updated, revokedOrganizationId } = await updateSharedSessionAudience(db, {
    userId,
    token,
    sharedSessionId: target.sharedSessionId,
    organizationId: target.organizationId,
    visibility,
    grantOrganizationId: stored.grantOrganizationId,
  });

  if (visibility === 'organization' || revokedOrganizationId) {
    await recordAuditEvent({
      userId,
      organizationId: visibility === 'organization' ? target.organizationId : revokedOrganizationId,
      eventType:
        visibility === 'organization' ? 'organization_share_granted' : 'organization_share_revoked',
      request,
      endpoint: SHARE_AUDIT_ENDPOINT,
      detail: { resourceType: 'conversation', resourceId: target.sharedSessionId },
    });
  }

  const changed: ConversationShareAudienceResponse = {
    token: updated.token,
    shareUrl: `${SITE_URL}/share/${updated.token}`,
    visibility: updated.visibility,
    organizationId: visibility === 'organization' ? target.organizationId : null,
    expiresAt: updated.expiresAt,
  };
  return NextResponse.json(changed);
}

export const GET = withErrorHandler(handleGetShare);
export const DELETE = withErrorHandler(handleDeleteShare);
export const PATCH = withErrorHandler(handleSetVisibility);
