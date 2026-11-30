import 'server-only';

import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import {
  canUseBillingPlanCapability,
  isUnrecognizedBillingPlanError,
  type BillingPlanTier,
} from '@agiworkforce/types';
import { unrecognizedPlanAppError } from '@/lib/billing/unrecognized-plan';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isAuthGateRefusal, unauthorizedResponseFor } from '@/lib/api-auth-response';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { resolveOrganizationEntitlementPlan } from '@/lib/services/org-entitlements';
import type { OrganizationMemberRow } from '@/lib/server/neon-types';
import { isUuid } from '@/lib/uuid';

export type DirectorySyncAccessFailure = { response: NextResponse };

export interface DirectorySyncAccess {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string;
  role: 'owner' | 'admin';
  plan: BillingPlanTier;
}

function failure(status: number, error: string, extra?: Record<string, unknown>) {
  return { response: NextResponse.json({ error, ...extra }, { status }) };
}

function isFailure(
  value: DirectorySyncAccess | DirectorySyncAccessFailure,
): value is DirectorySyncAccessFailure {
  return 'response' in value;
}

export { isFailure as isDirectorySyncAccessFailure };

/**
 * Resolve and authorize the caller.
 *
 * @param requestedOrganizationId - the organization the caller named, if any.
 *   Required whenever the caller administers more than one organization.
 */
export async function requireDirectorySyncAdmin(
  request: NextRequest,
  requestedOrganizationId: string | null,
): Promise<DirectorySyncAccess | DirectorySyncAccessFailure> {
  let db: DatabaseAdapter;
  let userId: string;
  try {
    ({ db, userId } = await getUserScopedDb(request, { resolveOrganization: false }));
  } catch (authError) {
    if (isAuthGateRefusal(authError)) {
      return { response: unauthorizedResponseFor(authError) };
    }
    return failure(401, 'Unauthorized');
  }

  if (requestedOrganizationId !== null && !isUuid(requestedOrganizationId)) {
    return failure(400, 'organizationId must be a UUID');
  }

  let memberships: Array<Pick<OrganizationMemberRow, 'organization_id' | 'role'>>;
  try {
    memberships = await db.query<Pick<OrganizationMemberRow, 'organization_id' | 'role'>>(
      `select organization_id, role
         from organization_members
        where user_id = $1 and role in ('owner', 'admin') and status = 'active'
        order by joined_at asc`,
      [userId],
    );
  } catch {
    return failure(503, 'Database temporarily unavailable');
  }

  if (memberships.length === 0) {
    return failure(403, 'Organization owner or admin role is required');
  }

  let membership: Pick<OrganizationMemberRow, 'organization_id' | 'role'> | undefined;

  if (requestedOrganizationId !== null) {
    membership = memberships.find((row) => row.organization_id === requestedOrganizationId);
    if (!membership) {
      return failure(403, 'Organization owner or admin role is required');
    }
  } else if (memberships.length === 1) {
    membership = memberships[0];
  } else {
    return failure(
      400,
      'organizationId is required: this account administers several organizations',
      {
        organizationIds: memberships.map((row) => row.organization_id),
      },
    );
  }

  if (!membership) {
    return failure(403, 'Organization owner or admin role is required');
  }

  let plan: BillingPlanTier;
  try {
    plan = await resolveOrganizationEntitlementPlan(membership.organization_id);
  } catch (error) {
    if (isUnrecognizedBillingPlanError(error)) {
      const refusal = unrecognizedPlanAppError(error, { userId });
      return failure(refusal.statusCode, refusal.message, { code: refusal.code });
    }
    return failure(503, 'Database temporarily unavailable');
  }

  if (!canUseBillingPlanCapability(plan, 'enterprise_controls')) {
    return failure(403, 'Directory sync requires an active Enterprise subscription', {
      code: 'SUBSCRIPTION_REQUIRED',
      currentPlan: plan,
      requiredPlans: ['enterprise'],
    });
  }

  return {
    db,
    userId,
    organizationId: membership.organization_id,
    role: membership.role as 'owner' | 'admin',
    plan,
  };
}
