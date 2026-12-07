import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { canSeeMemberEmails, normalizeTeamSeatType } from '@agiworkforce/types';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getClerkAuthUser } from '@/lib/api-auth';
import { requireCsrfToken } from '@/lib/csrf';
import { getNeonDb } from '@/lib/server/neon-db';
import { visibleAvatarUrl } from '@/lib/server/avatar-url';
import { requireStepUp } from '@/lib/server/step-up-auth';
import { stepUpEmailResource } from '@/lib/server/step-up/actions';
import {
  requireMemberPermission,
  resolveOrganizationPermissions,
} from '@/lib/services/organization-permission-service';
import { resolveOrganizationMembershipId } from '@/lib/services/active-workspace-service';
import { getUserScopedDb } from '@/lib/server/rls-db';
import type { OrganizationMemberRow, ProfileRow } from '@/lib/server/neon-types';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { recordAuditEvent } from '@/lib/security-audit';
import { roleGrantsAdministration } from '@/lib/services/organization-member-admin-service';
import { withSeatAccountingErrors } from '@/lib/services/organization-seat-service';
import { expirePendingInvitations } from '@/lib/services/organization-invitation-service';
import { organizationOwnsEmailDomain } from '@/lib/services/organization-verified-domains';
import { requireTeamAdminAccess } from './team-admin-access';
import { assertMembershipRoleWithinActor } from './membership-role-ceiling';

const OrganizationIdSchema = z.string().uuid('organizationId must be a UUID');

const AddMemberSchema = z.object({
  organizationId: OrganizationIdSchema,
  email: z.string().email('Invalid email address'),
  role: z.enum(['admin', 'member', 'viewer']).default('member'),
});

type MemberWithProfile = OrganizationMemberRow & {
  seat_type?: string | null;
  premium_paid_through_active?: boolean | null;
  premium_paid_through?: string | Date | null;
  email: string | null;
  display_name: string | null;
  avatar_url: string | null;
};

function formatMember(row: MemberWithProfile, currentUserId: string) {
  return {
    id: `${row.organization_id}:${row.user_id}`,
    userId: row.user_id,
    organizationId: row.organization_id,
    email: row.email ?? '',
    name: row.display_name ?? row.email ?? row.user_id,
    avatarUrl: visibleAvatarUrl(row.user_id, row.avatar_url),
    role: row.role,
    seatType: normalizeTeamSeatType(row.seat_type),
    premiumPaidThrough:
      row.premium_paid_through_active === true && row.premium_paid_through
        ? new Date(row.premium_paid_through).toISOString()
        : null,
    status: 'active' as const,
    provisionedAt: row.provisioned_at ?? null,
    joinedAt: row.joined_at,
    lastActiveAt: null,
    permissions: [],
    isCurrentUser: row.user_id === currentUserId,
  };
}

async function handleList(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'settings-team-list');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await getClerkAuthUser(request);
  const { searchParams } = new URL(request.url);
  const rawOrganizationId = searchParams.get('organizationId');

  if (!rawOrganizationId) {
    throw createError.validation('organizationId query parameter is required');
  }

  const parsed = OrganizationIdSchema.safeParse(rawOrganizationId);
  if (!parsed.success) {
    throw createError.validation('organizationId must be a UUID', parsed.error.issues);
  }
  const organizationId = parsed.data;

  const db = getNeonDb();

  const requesterMembership = await resolveOrganizationMembershipId(db, userId, organizationId);

  if (!requesterMembership) {
    throw createError.forbidden('You are not a member of this organization');
  }

  const rosterShowsEmail = canSeeMemberEmails(
    await resolveOrganizationPermissions(organizationId, userId),
  );

  const members = await db.query<MemberWithProfile>(
    `select
       om.organization_id, om.user_id, om.role,
       om.provisioning_source, om.provisioned_at, om.joined_at,
       om.seat_type, om.premium_paid_through,
       (om.premium_paid_through is not null and om.premium_paid_through > now())
         as premium_paid_through_active,
       p.email, p.display_name, p.avatar_url
     from public.organization_members om
     left join public.profiles p on p.id = om.user_id
     where om.organization_id = $1 and om.status = 'active'
     order by om.joined_at asc`,
    [organizationId],
  );

  return NextResponse.json({
    members: members.map((member) =>
      formatMember(
        rosterShowsEmail || member.user_id === userId ? member : { ...member, email: null },
        userId,
      ),
    ),
  });
}

async function handleAddMember(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'settings-team-invite');
  if (rateLimitResponse) return rateLimitResponse;

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const { db, userId } = await getUserScopedDb(request);

  const body = await request.json().catch(() => ({}));
  const parsed = AddMemberSchema.safeParse(body);
  if (!parsed.success) {
    throw createError.validation('Invalid request body', parsed.error.issues);
  }
  const { organizationId, email, role } = parsed.data;

  await requireTeamAdminAccess(db, userId, organizationId);

  const member = await withSeatAccountingErrors(() =>
    db.transaction(async (tx) => {
      await tx.query(
        `select pg_advisory_xact_lock(hashtextextended('agi:organization-members:' || $1, 0))`,
        [organizationId],
      );

      const [requesterMembership] = await tx.query<OrganizationMemberRow>(
        `select organization_id, user_id, role, provisioning_source, provisioned_at, joined_at
       from public.organization_members
       where organization_id = $1 and user_id = $2 and status = 'active'
       limit 1`,
        [organizationId, userId],
      );

      if (!requesterMembership) {
        throw createError.forbidden('You are not a member of this organization');
      }
      const actorPermissions = await requireMemberPermission(
        organizationId,
        userId,
        'members.manage',
        'Your workspace role does not allow adding team members.',
      );
      await assertMembershipRoleWithinActor({
        organizationId,
        actorUserId: userId,
        subject: email,
        actorPermissions,
        role,
        request,
      });

      // The new member is an administrator from the first request, so this asks for the same
      // fresh proof as promoting an existing member, before anything is written.
      if (roleGrantsAdministration(role)) {
        await requireStepUp({
          userId,
          action: 'organization.member_role_change',
          resourceId: stepUpEmailResource(email),
          organizationId,
          request,
          endpoint: '/api/settings/team',
        });
      }

      await expirePendingInvitations(tx, organizationId);

      // Nothing here authorizes the TARGET account. The caller's org-admin role
      // says they may add members; it does not say this person agreed to join.
      // A verified domain is the one case where the organization already owns
      // the address, matching what SCIM provisioning requires. Every other add
      // goes through the invitation the invitee redeems, because otherwise
      // knowing an email is enough to bind that account into your tenant. The
      // check runs before the lookup so the refusal cannot say whether an account exists.
      if (!(await organizationOwnsEmailDomain(tx, organizationId, email))) {
        throw createError.validation(
          'That address is not on a domain this organization has verified, so it cannot be added directly. Send an invitation instead: POST /api/settings/team/invitations returns a link you deliver yourself. No email was sent.',
        );
      }

      const [targetProfile] = await getNeonDb().query<
        Pick<ProfileRow, 'id' | 'email' | 'display_name' | 'avatar_url'>
      >(
        `select id, email, display_name, avatar_url
       from public.profiles
       where lower(email) = lower($1)
       limit 1`,
        [email],
      );

      if (!targetProfile) {
        throw createError.validation(
          'No AGI account uses that email. Send an invitation instead: POST /api/settings/team/invitations returns a link you deliver yourself. No email was sent.',
        );
      }

      const [existing] = await tx.query<OrganizationMemberRow>(
        `select organization_id, user_id, role, provisioning_source, provisioned_at, joined_at
       from public.organization_members
       where organization_id = $1 and user_id = $2
       limit 1`,
        [organizationId, targetProfile.id],
      );

      if (existing) {
        throw createError.conflict('This user is already a member of the organization');
      }

      const [created] = await tx.query<MemberWithProfile>(
        `insert into public.organization_members
         (organization_id, user_id, role, provisioning_source, provisioned_at, joined_at)
       values ($1, $2, $3, 'manual', now(), now())
       returning
         organization_id, user_id, role, provisioning_source, provisioned_at, joined_at,
         $4::text as email, $5::text as display_name, $6::text as avatar_url`,
        [
          organizationId,
          targetProfile.id,
          role,
          targetProfile.email ?? email,
          targetProfile.display_name ?? targetProfile.email ?? email,
          targetProfile.avatar_url,
        ],
      );

      if (!created) {
        throw createError.conflict('The team member could not be added');
      }
      return created;
    }),
  );

  logger.info({ userId, organizationId, targetUserId: member.user_id }, 'Team member added');

  await recordAuditEvent({
    userId,
    eventType: 'member_invited',
    request,
    organizationId,
    detail: {
      resourceType: 'organization_member',
      resourceId: member.user_id,
      organizationId,
      targetUserId: member.user_id,
      role: member.role,
    },
  });

  return NextResponse.json({ member: formatMember(member, userId) }, { status: 201 });
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleAddMember);

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
