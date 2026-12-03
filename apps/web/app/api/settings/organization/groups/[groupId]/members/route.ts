import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { requireStepUp } from '@/lib/server/step-up-auth';
import { permissionsGrantAdministration } from '@/lib/services/organization-member-admin-service';
import {
  readWorkspaceGroupMembers,
  setWorkspaceGroupMembers,
} from '@/lib/services/organization-role-service';
import { requireWorkspaceConsolePermission } from '../../../workspace-access';
import { isUuid } from '@/lib/uuid';

export const runtime = 'nodejs';

const MAX_GROUP_MEMBERS = 5_000;
const DENIED = 'Your workspace role does not allow changing group members.';

const MembersSchema = z
  .object({ userIds: z.array(z.string().trim().min(1).max(255)).max(MAX_GROUP_MEMBERS) })
  .strict();

type RouteContext = { params: Promise<{ groupId: string }> };

async function groupIdFrom(context: RouteContext): Promise<string> {
  const { groupId } = await context.params;
  if (!isUuid(groupId)) throw createError.validation('groupId must be a uuid');
  return groupId;
}

async function handleList(request: NextRequest, context: RouteContext) {
  const rateLimitResponse = await withRateLimit(request, 'settings-org');
  if (rateLimitResponse) return rateLimitResponse;

  const groupId = await groupIdFrom(context);
  const { organizationId } = await requireWorkspaceConsolePermission(
    request,
    'groups.manage',
    DENIED,
  );
  const userIds = await readWorkspaceGroupMembers(getNeonDb(), organizationId, groupId);
  return NextResponse.json({ groupId, userIds });
}

async function handleSet(request: NextRequest, context: RouteContext) {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError;

  const rateLimitResponse = await withRateLimit(request, 'settings-org-patch');
  if (rateLimitResponse) return rateLimitResponse;

  const groupId = await groupIdFrom(context);
  const { userId, organizationId, access } = await requireWorkspaceConsolePermission(
    request,
    'groups.manage',
    DENIED,
  );
  const { userIds } = await readValidatedJsonBody(request, MembersSchema, 'Invalid members');
  const change = await setWorkspaceGroupMembers(getNeonDb(), {
    organizationId,
    groupId,
    userIds,
    actorUserId: userId,
    actorPermissions: access.permissions,
    // Joining or leaving a group gains or loses every role it holds, so a change to a group
    // whose roles carry administration asks for a fresh proof naming the group.
    authorizeChange: async ({ conferredPermissions }) => {
      if (!permissionsGrantAdministration(conferredPermissions)) return;
      await requireStepUp({
        userId,
        action: 'organization.admin_access_change',
        resourceId: groupId,
        organizationId,
        request,
        endpoint: '/api/settings/organization/groups/[groupId]/members',
      });
    },
  });

  if (change.added.length > 0 || change.removed.length > 0) {
    await recordAuditEvent({
      userId,
      eventType: 'workspace_group_changed',
      organizationId,
      request,
      severity: 'warning',
      detail: {
        resourceType: 'workspace_group',
        resourceId: groupId,
        status: 'members_changed',
        reason: `added ${change.added.length}, removed ${change.removed.length}`,
        role: access.role,
      },
    });
  }

  return NextResponse.json({ groupId, userIds, ...change });
}

export const GET = withErrorHandler(handleList);
export const PUT = withErrorHandler(handleSet);
