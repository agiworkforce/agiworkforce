import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { canUseBillingPlanCapability, type BillingPlanTier } from '@agiworkforce/types';
import { AppError, createError } from '@/lib/errors';
import type { OrganizationMemberRow } from '@/lib/server/neon-types';
import {
  withSeatAccountingErrors,
  type OrganizationSeatState,
} from '@/lib/services/organization-seat-service';
import { clearRecordedActiveWorkspaceSelection } from '@/lib/services/active-workspace-service';
import { resolveUserPersonalPlanTier } from '@/lib/services/org-entitlements';

export interface LeaveOrganizationResult {
  organizationId: string;
  previousRole: OrganizationMemberRow['role'];
  successorUserId: string | null;
  successorPreviousRole: OrganizationMemberRow['role'] | null;
}

export interface OwnershipSuccessorAccess {
  plan: BillingPlanTier;
  seatSource: OrganizationSeatState['seatSource'] | 'unknown';
}

export interface LeaveOrganizationInput {
  userId: string;
  organizationId: string;
  successor?: { userId: string; organizationAccess: OwnershipSuccessorAccess };
}

export async function requireEligibleOwnershipSuccessor(
  tx: DatabaseAdapter,
  input: { organizationId: string; successorUserId: string; access: OwnershipSuccessorAccess },
): Promise<OrganizationMemberRow> {
  const { organizationId, successorUserId, access } = input;
  const [successor] = await tx.query<OrganizationMemberRow>(
    `select organization_id, user_id, role, provisioning_source, provisioned_at, joined_at
       from public.organization_members
      where organization_id = $1 and user_id = $2 and status = 'active'
      limit 1`,
    [organizationId, successorUserId],
  );

  if (!successor) {
    throw createError.notFound(
      'That person is not an active member of this organization. Add or invite them first.',
    );
  }

  // One owner, one organization, as creation enforces under the same lock: seat
  // billing finds the organization to write through its owner.
  await tx.query(
    `select pg_advisory_xact_lock(hashtextextended('agi:organization-owner:' || $1, 0))`,
    [successorUserId],
  );
  const [ownedElsewhere] = await tx.query<{ organization_id: string }>(
    `select organization_id
       from public.organization_members
      where user_id = $1 and role = 'owner' and organization_id <> $2
      limit 1`,
    [successorUserId, organizationId],
  );
  if (ownedElsewhere) {
    throw createError
      .conflict(
        'That person already owns another workspace, and an account can own only one. They can transfer or delete it first.',
      )
      .asUserSafe();
  }

  if (access.seatSource !== 'billing') {
    const successorPlan = await resolveUserPersonalPlanTier(tx, successorUserId);
    const orgNeedsEnterpriseControls = canUseBillingPlanCapability(
      access.plan,
      'enterprise_controls',
    );
    const successorGrantsTeamAdmin = canUseBillingPlanCapability(successorPlan, 'team_admin');
    const successorGrantsEnterpriseControls = canUseBillingPlanCapability(
      successorPlan,
      'enterprise_controls',
    );

    if (
      !successorGrantsTeamAdmin ||
      (orgNeedsEnterpriseControls && !successorGrantsEnterpriseControls)
    ) {
      throw new AppError(
        'ORG_TRANSFER_ENTITLEMENT_REQUIRED',
        "This organization has no subscription of its own, so team administration follows the owner's personal plan. Give the new owner a Team or Enterprise plan, or attach a subscription to the organization, before transferring ownership.",
        409,
        {
          organizationId,
          toUserId: successorUserId,
          successorPlan,
          requiredCapability: orgNeedsEnterpriseControls ? 'enterprise_controls' : 'team_admin',
          requiredPlans: orgNeedsEnterpriseControls ? ['enterprise'] : ['team', 'enterprise'],
        },
      );
    }
  }

  return successor;
}

export function assertOwnerTurnsOnFastMode(
  role: string,
  wasOn: boolean,
  turnsOn: boolean | undefined,
): void {
  if (turnsOn === true && !wasOn && role !== 'owner') {
    throw createError.forbidden('Only the workspace Owner can turn on fast mode.').asUserSafe();
  }
}

export async function requireOrganizationOwner(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string,
  action: string,
): Promise<OrganizationMemberRow> {
  const [membership] = await db.query<OrganizationMemberRow>(
    `select organization_id, user_id, role, provisioning_source, provisioned_at, joined_at
       from public.organization_members
      where organization_id = $1 and user_id = $2 and status = 'active'
      limit 1`,
    [organizationId, userId],
  );
  if (!membership) {
    throw createError.forbidden('You are not a member of this organization');
  }
  if (membership.role !== 'owner') {
    throw createError.forbidden(`Only the Primary Owner can ${action}`).asUserSafe();
  }
  return membership;
}

export async function leaveOrganization(
  db: DatabaseAdapter,
  input: LeaveOrganizationInput,
): Promise<LeaveOrganizationResult> {
  const { userId, organizationId } = input;
  return withSeatAccountingErrors(() =>
    db.transaction(async (tx) => {
      await tx.query(
        `select pg_advisory_xact_lock(hashtextextended('agi:organization-owner:' || $1, 0))`,
        [userId],
      );

      const [membership] = await tx.query<OrganizationMemberRow>(
        `select organization_id, user_id, role, provisioning_source, provisioned_at, joined_at
           from public.organization_members
          where organization_id = $1 and user_id = $2
          limit 1`,
        [organizationId, userId],
      );

      if (!membership) {
        throw createError.notFound('You do not belong to a workspace');
      }

      await tx.query(
        `select pg_advisory_xact_lock(hashtextextended('agi:organization-members:' || $1, 0))`,
        [membership.organization_id],
      );

      const [currentMembership] = await tx.query<OrganizationMemberRow & { status: string }>(
        `select organization_id, user_id, role, status, provisioning_source, provisioned_at, joined_at
           from public.organization_members
          where organization_id = $1 and user_id = $2
          limit 1`,
        [membership.organization_id, userId],
      );

      if (!currentMembership) {
        throw createError.conflict('Your workspace membership changed. Refresh and try again.');
      }
      let successorPreviousRole: OrganizationMemberRow['role'] | null = null;
      if (currentMembership.role === 'owner') {
        if (!input.successor || input.successor.userId === userId) {
          const [memberCount] = await tx.query<{ count: string }>(
            `select count(*)::text as count
               from public.organization_members
              where organization_id = $1`,
            [currentMembership.organization_id],
          );
          if (Number(memberCount?.count ?? 0) <= 1) {
            throw createError.conflict(
              'You are the sole member of this workspace. Leaving is not available for a sole owner; delete the workspace from Settings, Account, Workspace instead.',
            );
          }
          throw createError.conflict(
            'Choose another member to become owner before leaving this workspace.',
          );
        }

        if (currentMembership.status !== 'active') {
          throw createError
            .forbidden('Only an active owner can hand this workspace to a successor.')
            .asUserSafe();
        }
        const successor = await requireEligibleOwnershipSuccessor(tx, {
          organizationId: currentMembership.organization_id,
          successorUserId: input.successor.userId,
          access: input.successor.organizationAccess,
        });
        successorPreviousRole = successor.role;

        await tx.execute(
          `update public.organization_members
              set role = 'admin'
            where organization_id = $1 and user_id = $2`,
          [currentMembership.organization_id, userId],
        );
        await tx.execute(
          `update public.organization_members
              set role = 'owner'
            where organization_id = $1 and user_id = $2`,
          [currentMembership.organization_id, successor.user_id],
        );
      } else if (input.successor) {
        throw createError.validation('Only the current owner can choose a successor.');
      }

      const [removed] = await tx.query<Pick<OrganizationMemberRow, 'organization_id' | 'role'>>(
        `delete from public.organization_members
          where organization_id = $1 and user_id = $2
          returning organization_id, role`,
        [currentMembership.organization_id, userId],
      );

      if (!removed) {
        throw createError.conflict('Your workspace membership changed. Refresh and try again.');
      }

      await clearRecordedActiveWorkspaceSelection(tx, userId, removed.organization_id);

      return {
        organizationId: removed.organization_id,
        previousRole: currentMembership.role,
        successorUserId:
          currentMembership.role === 'owner' ? (input.successor?.userId ?? null) : null,
        successorPreviousRole,
      };
    }),
  );
}
