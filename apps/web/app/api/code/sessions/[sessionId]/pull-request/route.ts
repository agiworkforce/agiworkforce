import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type { CloudCodePullRequestReply } from '@agiworkforce/cloud-contracts';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { e2bProvisioningReady } from '@/lib/e2b/gate';
import { withRateLimit } from '@/lib/rate-limit';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { openCloudCodeSessionPullRequest } from '@/lib/services/cloud-code-session-service';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { isManagedComputePrivateBetaEnabled } from '@/lib/managed-compute-gate';
import { MANAGED_COMPUTE_UNAVAILABLE_MESSAGE } from '@/lib/managed-compute-unavailable';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import {
  buildManagedComputeAccessGateResponse,
  evaluateManagedComputeAccess,
} from '@/lib/services/managed-compute-access';
import { rethrowCloudCodeError } from '@/lib/services/cloud-code-session-errors';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ sessionId: string }> };

async function handlePullRequest(request: NextRequest, context: RouteContext) {
  const { db, userId, organizationId } = await getUserScopedDb(request);
  const limited = await withRateLimit(request, 'chat-conversation', `user:${userId}`);
  if (limited) return limited;
  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;
  if (!e2bProvisioningReady()) {
    throw createError.capabilityUnavailable(
      'Managed Code is not enabled for this deployment, so a pull request cannot be opened.',
    );
  }
  if (!isManagedComputePrivateBetaEnabled()) {
    throw createError.capabilityUnavailable(MANAGED_COMPUTE_UNAVAILABLE_MESSAGE);
  }

  const { sessionId } = await context.params;
  // Opening a pull request pushes from the session's sandbox, so it answers to
  // the same subscription and workspace Code gate as commit and agent turns.
  const entitlement = await resolveEntitlementBundle(db, userId);
  const accessGateResponse = buildManagedComputeAccessGateResponse(
    await evaluateManagedComputeAccess(
      db,
      userId,
      entitlement.subscription,
      authenticatedRequestSurface(request),
      { request },
      'code',
    ),
  );
  if (accessGateResponse) return accessGateResponse;

  try {
    const opened: CloudCodePullRequestReply = await openCloudCodeSessionPullRequest(
      db,
      { userId, organizationId },
      sessionId,
    );
    return NextResponse.json(opened);
  } catch (error) {
    rethrowCloudCodeError(error);
  }
}

export const POST = withErrorHandler(handlePullRequest);
