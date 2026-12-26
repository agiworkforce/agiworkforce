import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  ENTERPRISE_SSO_COMING_SOON_CODE,
  ENTERPRISE_SSO_COMING_SOON_MESSAGE,
  enterpriseSsoReleased,
  type BillingPlanTier,
} from '@agiworkforce/types';
import { getClerkAuthUser } from '@/lib/api-auth';
import { getNeonDb } from '@/lib/server/neon-db';
import { logger } from '@/lib/logger';
import { logSecurityEvent } from '@/lib/security-audit';
import type { OrganizationMemberRow } from '@/lib/server/neon-types';
import { resolveOrganizationEntitlementPlan } from '@/lib/services/org-entitlements';
import { resolveOrganizationPermissions } from '@/lib/services/organization-permission-service';
import {
  canManageSSOOnPlan,
  requireSSOAdminAccess,
  ssoEntitlementDenial,
  type SSOAdminAccess,
} from './sso-access';

export type OrgRole = 'owner' | 'admin' | 'member' | 'viewer';

export interface SSOPrincipal {
  userId: string;
  access: SSOAdminAccess;
  db: DatabaseAdapter;
}

/**
 * Enterprise single sign-on is Coming soon (decision D-2026-12-01-12): until the
 * release state in @agiworkforce/types is turned on, no SSO admin route may read
 * or change a connection, whatever the caller's plan or role.
 */
export function ssoComingSoonRefusal(): Response | null {
  if (enterpriseSsoReleased()) return null;
  return NextResponse.json(
    { error: ENTERPRISE_SSO_COMING_SOON_MESSAGE, code: ENTERPRISE_SSO_COMING_SOON_CODE },
    { status: 403 },
  );
}

async function identifySSOCaller(
  request: NextRequest,
  endpoint: string,
): Promise<{ userId: string; response: null } | { userId: null; response: Response }> {
  const comingSoon = ssoComingSoonRefusal();
  if (comingSoon) return { userId: null, response: comingSoon };

  try {
    const { userId } = await getClerkAuthUser(request);
    return { userId, response: null };
  } catch (error) {
    logger.warn({ error, endpoint }, 'Unauthorized SSO request');
    return {
      userId: null,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }
}

/**
 * Admits anyone whose role in this workspace includes seeing its single sign-on settings, a
 * custom role too. It reads one workspace only; changing a connection asks for the owner role.
 */
export async function authorizeSSORead(
  request: NextRequest,
  endpoint: string,
  organizationId: string,
): Promise<{ principal: SSOPrincipal; response: null } | { principal: null; response: Response }> {
  const { userId, response } = await identifySSOCaller(request, endpoint);
  if (response) return { principal: null, response };

  try {
    const permissions = await resolveOrganizationPermissions(organizationId, userId);
    if (!permissions.has('identity.read')) {
      await logSecurityEvent({
        userId,
        eventType: 'authorization_failed',
        severity: 'medium',
        endpoint,
        details: { action: 'list-sso-connections', organization_id: organizationId },
      });
      return {
        principal: null,
        response: NextResponse.json(
          { error: 'Your workspace role does not allow viewing single sign-on settings.' },
          { status: 403 },
        ),
      };
    }
    const { plan, denial } = await requireSSOPlan(userId, organizationId, endpoint);
    if (denial) return { principal: null, response: denial };
    return {
      principal: { userId, access: { plan, canManageSSO: true }, db: getNeonDb() },
      response: null,
    };
  } catch (error) {
    return { principal: null, response: ssoErrorResponse(error, { userId, endpoint }) };
  }
}

export async function authorizeSSORequest(
  request: NextRequest,
  endpoint: string,
): Promise<{ principal: SSOPrincipal; response: null } | { principal: null; response: Response }> {
  const { userId, response } = await identifySSOCaller(request, endpoint);
  if (response) return { principal: null, response };

  const db = getNeonDb();
  let gate: Awaited<ReturnType<typeof requireSSOAdminAccess>>;
  try {
    gate = await requireSSOAdminAccess(db, userId);
  } catch (error) {
    return { principal: null, response: ssoErrorResponse(error, { userId, endpoint }) };
  }
  const { access, denial } = gate;

  if (denial) {
    await logSecurityEvent({
      userId,
      eventType: 'authorization_failed',
      severity: 'low',
      endpoint,
      details: { action: 'sso-entitlement-denied', plan: access.plan },
    });
    return {
      principal: null,
      response: NextResponse.json(denial.body, { status: denial.status }),
    };
  }

  return { principal: { userId, access, db }, response: null };
}

export async function getOrgRole(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string,
): Promise<OrgRole | null> {
  const rows = await db.query<Pick<OrganizationMemberRow, 'role'>>(
    "select role from organization_members where organization_id = $1 and user_id = $2 and status = 'active' limit 1",
    [organizationId, userId],
  );

  if (rows.length === 0) {
    return null;
  }

  return (rows[0]!.role as OrgRole) ?? null;
}

export async function requireOrgRole(
  principal: SSOPrincipal,
  organizationId: string,
  allowed: readonly OrgRole[],
  endpoint: string,
  action: string,
): Promise<Response | null> {
  const role = await getOrgRole(principal.db, principal.userId, organizationId);

  if (!role || !allowed.includes(role)) {
    logger.warn(
      { userId: principal.userId, organizationId, required: allowed },
      'Caller lacks the required organization role for SSO',
    );
    await logSecurityEvent({
      userId: principal.userId,
      eventType: 'authorization_failed',
      severity: 'medium',
      endpoint,
      details: { action, organization_id: organizationId, required_roles: allowed },
    });
    return NextResponse.json(
      {
        error: allowed.includes('admin')
          ? 'Forbidden: organization owner or admin role required'
          : 'Forbidden: only organization owners can change SSO connections',
      },
      { status: 403 },
    );
  }

  return (await requireSSOPlan(principal.userId, organizationId, endpoint)).denial;
}

async function requireSSOPlan(
  userId: string,
  organizationId: string,
  endpoint: string,
): Promise<{ plan: BillingPlanTier; denial: Response | null }> {
  const plan = await resolveOrganizationEntitlementPlan(organizationId);
  if (canManageSSOOnPlan(plan)) return { plan, denial: null };
  await logSecurityEvent({
    userId,
    eventType: 'authorization_failed',
    severity: 'low',
    endpoint,
    details: { action: 'sso-entitlement-denied', organization_id: organizationId, plan },
  });
  const denial = ssoEntitlementDenial(plan);
  return { plan, denial: NextResponse.json(denial.body, { status: denial.status }) };
}

export function ssoErrorResponse(error: unknown, context: Record<string, unknown>): Response {
  logger.error({ error, ...context }, 'Unexpected error in SSO route');
  if (error instanceof Error && error.message.includes('fetch failed')) {
    return NextResponse.json({ error: 'Database temporarily unavailable' }, { status: 503 });
  }
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}
