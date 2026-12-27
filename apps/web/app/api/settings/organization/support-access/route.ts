import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { WorkspaceSupportAccessPage } from '@agiworkforce/cloud-contracts';

import { handleCorsPreflightRequest } from '@/lib/cors';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { PRIVATE_NO_STORE } from '@/lib/private-cache-policy';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedSearchParams } from '@/lib/read-json-body';
import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  SupportAccessCursorError,
  listWorkspaceSupportAccess,
} from '@/lib/server/support-access-service';
import {
  isOrgAdminRole,
  requireOrgMember,
  resolveOrgMembershipForOrganization,
} from '@/lib/services/org-sharing-service';

export const runtime = 'nodejs';

const QuerySchema = z.object({ cursor: z.string().max(200).optional() });

/**
 * What staff asked for, were given and read in this workspace, for its owners and admins. A
 * custom role that reads the audit trail does not open it, and it asks for no plan: a workspace
 * that stopped paying keeps its right to know who read its data.
 */
async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'settings-org');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId } = await getUserScopedDb(request);
  const membership = requireOrgMember(
    await resolveOrgMembershipForOrganization(db, userId, organizationId),
  );
  if (!isOrgAdminRole(membership.role)) {
    throw createError.forbidden(
      'Only the owners and admins of this workspace can read its support access.',
    );
  }

  const { cursor } = readValidatedSearchParams(request, QuerySchema, 'Invalid page');
  let page: WorkspaceSupportAccessPage;
  try {
    page = await listWorkspaceSupportAccess(db, membership.organizationId, cursor ?? null);
  } catch (error) {
    if (error instanceof SupportAccessCursorError) throw createError.validation(error.message);
    throw error;
  }
  return NextResponse.json(page, { headers: { 'Cache-Control': PRIVATE_NO_STORE } });
}

export const GET = withErrorHandler(handleGet);

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
