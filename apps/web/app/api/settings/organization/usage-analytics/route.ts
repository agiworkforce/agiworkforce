import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type { OrganizationActivitySection } from '@agiworkforce/types';

import { withErrorHandler } from '@/lib/error-handler';
import { SETTINGS_API_ROUTE_DEADLINE_MS } from '@/lib/deadline-policy';
import { withRateLimit } from '@/lib/rate-limit';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { logAdminDataAccess } from '@/lib/server/admin-data-access';
import {
  requireOrgMember,
  resolveOrgMembershipForOrganization,
} from '@/lib/services/org-sharing-service';
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
import { requireTeamAdminAccess } from '@/app/api/settings/team/team-admin-access';
import {
  readOrganizationUsage,
  type OrganizationUsage,
} from '@/lib/services/organization-usage-service';
import { readOrganizationActivityDays } from '@/lib/services/organization-activity-service';
import { resolveUsageWindow } from '@/lib/services/usage-aggregation';

export const runtime = 'nodejs';

export interface OrganizationUsageResponse {
  currentUserRole: 'owner' | 'admin' | 'member' | 'viewer';
  usage: OrganizationUsage;
  activity: OrganizationActivitySection;
}

const ACTIVITY_UNAVAILABLE_MESSAGE = 'Daily code activity could not be loaded. Try again later.';

async function readActivitySection(
  db: Parameters<typeof readOrganizationActivityDays>[0],
  organizationId: string,
  window: { from: string; to: string },
): Promise<OrganizationActivitySection> {
  try {
    return { status: 'ok', days: await readOrganizationActivityDays(db, organizationId, window) };
  } catch (error) {
    logger.warn({ error, organizationId }, 'Workspace code activity could not be read');
    return { status: 'unavailable', message: ACTIVITY_UNAVAILABLE_MESSAGE };
  }
}

/**
 * Admin-only. Per-member spend is operational insight an administrator needs to
 * run a budget, and it is also a record of what each named person did, so it
 * is gated on the role that is accountable for the workspace rather than served
 * to everyone in it.
 */
async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'settings-org');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId } = await getUserScopedDb(request);
  const membership = requireOrgMember(
    await resolveOrgMembershipForOrganization(db, userId, organizationId),
  );
  await requireTeamAdminAccess(db, userId, membership.organizationId);

  await requireMemberPermission(
    membership.organizationId,
    userId,
    'billing.read',
    'Your workspace role does not allow viewing workspace usage and spend.',
  );

  const params = new URL(request.url).searchParams;
  const window = resolveUsageWindow(params.get('from'), params.get('to'));

  const [usage, activity] = await Promise.all([
    // Row security shows other members' requests only to who may read their content, so a
    // billing reader's own handle would total their own requests as the workspace's.
    readOrganizationUsage(getNeonDb(), membership.organizationId, window),
    readActivitySection(db, membership.organizationId, window),
  ]);

  await logAdminDataAccess(request, {
    userId,
    organizationId: membership.organizationId,
    role: membership.role,
    resourceType: 'organization_usage',
  });
  const payload: OrganizationUsageResponse = {
    currentUserRole: membership.role,
    usage,
    activity,
  };
  return NextResponse.json(payload);
}

export const GET = withErrorHandler(handleGet, {
  deadlineMs: SETTINGS_API_ROUTE_DEADLINE_MS,
  circuit: 'settings.organization.usage-analytics',
});

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
