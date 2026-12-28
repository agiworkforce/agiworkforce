import { NextResponse, type NextRequest } from 'next/server';
import { OperatorSupportAccessBodySchema } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { requirePlatformAdmin } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { isDbUnavailableError } from '@/lib/db-error';
import { createError, isAppError, type AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { PRIVATE_NO_STORE } from '@/lib/private-cache-policy';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { recordAuditEvent } from '@/lib/security-audit';
import { requireStepUp } from '@/lib/server/step-up-auth';
import {
  supportAccessApproveResource,
  supportAccessRequestResource,
} from '@/features/admin/lib/step-up-resources';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  DEFAULT_SUPPORT_ACCESS_TTL_MS,
  SupportAccessRequestError,
  approveSupportAccess,
  denySupportAccess,
  listSupportAccessGrants,
  readOperatorNames,
  requestSupportAccess,
  revokeSupportAccess,
  verifySupportAccessTrail,
  type SupportAccessGrant,
  type SupportAccessStatus,
} from '@/lib/server/support-access-service';

// Approving is a separate call from requesting: the second operator is the
// control, so a client cannot collapse both into one request.

const GRANT_STATUSES = ['pending', 'approved', 'denied', 'revoked', 'expired'] as const;

const bodySchema = OperatorSupportAccessBodySchema;

function errorResponse(err: AppError): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    },
    { status: err.statusCode },
  );
}

async function present(
  db: DatabaseAdapter,
  grants: readonly SupportAccessGrant[],
  viewerUserId: string,
) {
  const names =
    grants.length === 0
      ? new Map<string, string>()
      : await readOperatorNames(
          db,
          grants.map((grant) => grant.requestedByUserId),
        ).catch((error: unknown) => {
          logger.warn({ error }, 'Names of the operators who asked for support access unreadable');
          return new Map<string, string>();
        });
  return grants.map((grant) => ({
    ...presentGrant(grant),
    requested_by_name: names.get(grant.requestedByUserId) ?? null,
    requested_by_viewer: grant.requestedByUserId === viewerUserId,
  }));
}

function presentGrant(grant: SupportAccessGrant) {
  return {
    id: grant.id,
    organization_id: grant.organizationId,
    requested_by: grant.requestedByUserId,
    approved_by: grant.approvedByUserId,
    revoked_by: grant.revokedByUserId,
    reason: grant.reason,
    ticket_ref: grant.ticketRef,
    purpose: grant.purpose,
    scopes: grant.scopes,
    status: grant.status,
    requested_at: grant.requestedAt,
    decided_at: grant.decidedAt,
    expires_at: grant.expiresAt,
    revoked_at: grant.revokedAt,
  };
}

function failure(error: unknown, context: string): NextResponse {
  if (error instanceof SupportAccessRequestError) {
    return errorResponse(createError.badRequest(error.message));
  }
  if (isAppError(error)) {
    logger.warn({ code: error.code }, `${context} denied`);
    return errorResponse(error);
  }
  if (isDbUnavailableError(error)) {
    return errorResponse(createError.serviceUnavailable('Database temporarily unavailable'));
  }
  logger.error({ error }, `${context} failed`);
  return errorResponse(createError.internal());
}

export async function GET(request: NextRequest) {
  try {
    const rateLimitResponse = await withRateLimit(request, 'admin-security');
    if (rateLimitResponse) return rateLimitResponse;
    const { userId } = await requirePlatformAdmin(request);

    const { searchParams } = new URL(request.url);
    const organizationId = searchParams.get('organizationId');
    const db = getNeonDb();

    if (searchParams.get('action') === 'verify') {
      if (!organizationId) {
        return errorResponse(
          createError.badRequest('organizationId is required to verify a trail'),
        );
      }
      return NextResponse.json(await verifySupportAccessTrail(db, organizationId));
    }

    const rawStatus = searchParams.get('status');
    if (rawStatus && !(GRANT_STATUSES as readonly string[]).includes(rawStatus)) {
      return errorResponse(
        createError.badRequest(`Invalid status. Must be one of: ${GRANT_STATUSES.join(', ')}`),
      );
    }
    const rawLimit = searchParams.get('limit');
    const limit = rawLimit === null ? 50 : Number(rawLimit);
    if (!Number.isInteger(limit)) {
      return errorResponse(createError.badRequest('limit must be a whole number'));
    }
    const grants = await listSupportAccessGrants({
      db,
      organizationId,
      status: (rawStatus as SupportAccessStatus | null) ?? null,
      limit,
    });
    return NextResponse.json(
      { grants: await present(db, grants, userId), count: grants.length },
      { headers: { 'Cache-Control': PRIVATE_NO_STORE } },
    );
  } catch (error) {
    return failure(error, 'Support-access listing');
  }
}

export async function POST(request: NextRequest) {
  try {
    const rateLimitResponse = await withRateLimit(request, 'admin-security');
    if (rateLimitResponse) return rateLimitResponse;

    const csrfError = await requireCsrfToken(request);
    if (csrfError) return csrfError;

    const { userId } = await requirePlatformAdmin(request);
    const body = await readValidatedJsonBody(
      request,
      bodySchema,
      'Invalid request for support access',
    );
    const db = getNeonDb();

    // Opening a workspace's data needs a fresh confirmation bound to what it opens; deny and
    // revoke only close access, so they need none.
    if (body.action === 'request' || body.action === 'approve') {
      await requireStepUp({
        userId,
        action: 'admin.support_access',
        resourceId:
          body.action === 'request'
            ? supportAccessRequestResource(body.organizationId)
            : supportAccessApproveResource(body.grantId),
        request,
        endpoint: request.nextUrl.pathname,
      });
    }

    if (body.action === 'request') {
      const grant = await requestSupportAccess({
        db,
        organizationId: body.organizationId,
        requestedByUserId: userId,
        reason: body.reason,
        ticketRef: body.ticketRef,
        purpose: body.purpose,
        scopes: body.scopes,
      });
      await recordAuditEvent({
        userId,
        organizationId: grant.organizationId,
        eventType: 'admin_policy_changed',
        severity: 'warning',
        request,
        detail: {
          resourceType: 'support_access_grant',
          resourceId: grant.id,
          status: grant.status,
          purpose: grant.purpose,
          scopes: grant.scopes,
          reason: grant.reason,
        },
      });
      const [presented] = await present(db, [grant], userId);
      return NextResponse.json({ grant: presented }, { status: 201 });
    }

    const decide =
      body.action === 'approve'
        ? approveSupportAccess
        : body.action === 'deny'
          ? denySupportAccess
          : revokeSupportAccess;
    const grant = await decide({
      db,
      grantId: body.grantId,
      actorUserId: userId,
      ...(body.action === 'approve' ? { ttlMs: body.ttlMs ?? DEFAULT_SUPPORT_ACCESS_TTL_MS } : {}),
    });
    await recordAuditEvent({
      userId,
      organizationId: grant.organizationId,
      eventType: 'admin_policy_changed',
      severity: 'warning',
      request,
      detail: {
        resourceType: 'support_access_grant',
        resourceId: grant.id,
        status: grant.status,
        purpose: grant.purpose,
        scopes: grant.scopes,
      },
    });
    const [presented] = await present(db, [grant], userId);
    return NextResponse.json({ grant: presented });
  } catch (error) {
    return failure(error, 'Support-access decision');
  }
}
