import { NextRequest, NextResponse } from 'next/server';

import {
  AGENT_SHARE_PEOPLE_MAX,
  AgentShareRequestSchema,
  AgentShareResponseSchema,
  type AgentShareResponse,
} from '@agiworkforce/cloud-contracts';

import { withErrorHandler } from '@/lib/error-handler';
import {
  openAgentRead,
  openAgentWrite,
  readAgentBody,
  readAgentId,
  serviceDb,
  type AgentRouteContext,
} from '@/lib/agents/agent-route';
import {
  readAgentAccess,
  requireOwnedAgent,
  shareAgent,
  type AgentRow,
} from '@/lib/services/custom-agent-service';
import {
  listWorkspaceMembers,
  readWorkspaceMember,
} from '@/lib/services/organization-member-admin-service';
import { recordWorkspaceAuditEvent } from '@/lib/workspace-audit';

export const runtime = 'nodejs';

/**
 * The panel lists one page of the workspace plus everyone who already holds the agent, so a save
 * of exactly the checked people never drops a grant the owner was not shown: a grantee beyond the
 * page, or one who has since left the workspace, stays listed (and checked) until it is unchecked.
 */
async function shareState(
  db: Parameters<typeof readAgentAccess>[0],
  userId: string,
  row: AgentRow,
): Promise<AgentShareResponse> {
  const none = { visibility: row.visibility, workspaceName: null, members: [] };
  if (!row.organization_id) return none;
  const membership = await readWorkspaceMember(serviceDb(), row.organization_id, userId);
  if (membership?.status !== 'active') return none;
  const [access, page, organizations] = await Promise.all([
    readAgentAccess(db, row.id),
    listWorkspaceMembers(serviceDb(), row.organization_id, {
      limit: AGENT_SHARE_PEOPLE_MAX,
      afterId: null,
      email: null,
    }),
    serviceDb().query<{ name: string | null }>(
      `select name from public.organizations where id = $1 limit 1`,
      [row.organization_id],
    ),
  ]);
  const listed = page.data.filter((member) => member.userId !== userId);
  const shown = new Set(page.data.map((member) => member.userId));
  const offPage = [...access].filter((id) => id !== userId && !shown.has(id));
  const profiles = offPage.length
    ? await serviceDb().query<{ id: string; email: string | null; display_name: string | null }>(
        `select id, email, display_name from public.profiles where id = any($1::text[])`,
        [offPage],
      )
    : [];
  const profileOf = new Map(profiles.map((profile) => [profile.id, profile]));
  return {
    visibility: row.visibility,
    workspaceName: organizations[0]?.name ?? null,
    members: [
      ...listed.map((member) => ({
        userId: member.userId,
        name: member.name ?? member.email ?? member.userId,
        email: member.email,
        hasAccess: access.has(member.userId),
      })),
      ...offPage.map((id) => {
        const profile = profileOf.get(id);
        return {
          userId: id,
          name: profile?.display_name ?? profile?.email ?? id,
          email: profile?.email ?? null,
          hasAccess: true,
        };
      }),
    ],
  };
}

async function handleGet(request: NextRequest, context: AgentRouteContext) {
  const agentId = await readAgentId(context);
  const opened = await openAgentRead(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId } = opened.scope;
  const row = await requireOwnedAgent(db, userId, agentId);
  return NextResponse.json(AgentShareResponseSchema.parse(await shareState(db, userId, row)), {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

async function handlePut(request: NextRequest, context: AgentRouteContext) {
  const agentId = await readAgentId(context);
  const opened = await openAgentWrite(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId } = opened.scope;
  const input = await readAgentBody(request, AgentShareRequestSchema);
  const row = await shareAgent(db, userId, agentId, input);
  await recordWorkspaceAuditEvent(db, request, {
    userId,
    eventType: 'agent_shared',
    detail: {
      resourceType: 'agent',
      resourceId: agentId,
      status: input.visibility,
      count: input.visibility === 'people' ? input.userIds.length : 0,
    },
  });
  return NextResponse.json(AgentShareResponseSchema.parse(await shareState(db, userId, row)));
}

export const GET = withErrorHandler(handleGet);
export const PUT = withErrorHandler(handlePut);
