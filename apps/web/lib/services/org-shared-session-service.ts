import 'server-only';

import { CONVERSATION_SHARE_VISIBILITIES } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { createError } from '@/lib/errors';
import { assertOrganizationSharedViewerAdmission } from '@/lib/services/organization-shared-viewer-admission';
import { shareOwnerMayServe } from '@/lib/services/share-owner-eligibility';
import { resolveOrgMembershipForOrganization } from '@/lib/services/org-sharing-service';
import { stripCitationMarkup } from '@agiworkforce/provider-protocol';
import { withoutStoredCitationMarkupRow } from '@/lib/server/stored-assistant-text';
import {
  UNATTENDED_RUN_DENIED_STATUSES,
  ownerMayRunUnattendedSql,
} from '@/lib/auth/account-lifecycle';

/**
 * Who a conversation share is for (migration 0186). `public` is the 0051 rule,
 * knowledge of the token is the read grant. `organization` closes the anonymous
 * page and leaves the transcript readable only to members holding the grant row
 * in `organization_shared_sessions`. Expiry applies to both.
 */
export const SHARED_SESSION_VISIBILITIES = CONVERSATION_SHARE_VISIBILITIES;

export type SharedSessionVisibility = (typeof SHARED_SESSION_VISIBILITIES)[number];

export const SHARE_TOKEN_REGEX = /^[A-Za-z0-9_-]{24}$/;

export function isSharedSessionVisibility(value: unknown): value is SharedSessionVisibility {
  return (
    typeof value === 'string' && (SHARED_SESSION_VISIBILITIES as readonly string[]).includes(value)
  );
}

export function toSharedSessionVisibility(value: unknown): SharedSessionVisibility {
  return value === 'organization' ? 'organization' : 'public';
}

export interface SharedSessionSummary {
  organizationId: string;
  sharedSessionId: string;
  token: string;
  title: string;
  messageCount: number;
  visibility: SharedSessionVisibility;
  ownerUserId: string;
  sharedByUserId: string;
  expiresAt: string;
  createdAt: string;
}

interface SharedSessionSummaryRow {
  organization_id: string;
  shared_session_id: string;
  token: string;
  title: string | null;
  total_messages: number | string | null;
  visibility: string;
  owner_user_id: string;
  shared_by_user_id: string;
  expires_at: string | Date;
  created_at: string | Date;
}

function toIso(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
}

function toCount(value: number | string | null): number {
  const count = Number(value ?? 0);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

function rowToSummary(row: SharedSessionSummaryRow): SharedSessionSummary {
  return {
    organizationId: row.organization_id,
    sharedSessionId: row.shared_session_id,
    token: row.token,
    title: row.title ?? 'Shared conversation',
    messageCount: toCount(row.total_messages),
    visibility: toSharedSessionVisibility(row.visibility),
    ownerUserId: row.owner_user_id,
    sharedByUserId: row.shared_by_user_id,
    expiresAt: toIso(row.expires_at),
    createdAt: toIso(row.created_at),
  };
}

const SUMMARY_COLUMNS = `share.organization_id,
            share.shared_session_id,
            share.shared_by_user_id,
            share.created_at,
            session.token,
            session.title,
            session.total_messages,
            session.visibility,
            session.expires_at,
            session.owner_id as owner_user_id`;

/**
 * Live links only, by the database clock. A revoked link a legal hold keeps stays
 * as an expired row with its grant, while an unheld one is deleted with it, so
 * listing expired rows would tell every member which colleague is under a hold.
 */
export async function listSharedSessions(
  db: DatabaseAdapter,
  organizationId: string,
): Promise<SharedSessionSummary[]> {
  const rows = await db.query<SharedSessionSummaryRow>(
    `select ${SUMMARY_COLUMNS}
       from public.organization_shared_sessions share
       join public.shared_sessions session
         on session.id = share.shared_session_id
      where share.organization_id = $1
        and session.expires_at > now()
      order by share.created_at desc`,
    [organizationId],
  );
  return rows.map(rowToSummary);
}

export interface ShareSessionInput {
  organizationId: string;
  sharedSessionId: string;
  actorUserId: string;
}

export async function shareSessionWithOrganization(
  db: DatabaseAdapter,
  input: ShareSessionInput,
): Promise<SharedSessionSummary> {
  const rows = await db.query<SharedSessionSummaryRow>(
    `with grant_row as materialized (
       insert into public.organization_shared_sessions
         (organization_id, shared_session_id, shared_by_user_id)
       select $1, session.id, $3
         from public.shared_sessions session
        where session.id = $2
       on conflict (organization_id, shared_session_id) do update
          set shared_by_user_id = excluded.shared_by_user_id,
              updated_at = now()
       returning organization_id, shared_session_id, shared_by_user_id, created_at
     )
     select ${SUMMARY_COLUMNS}
       from grant_row share
       join public.shared_sessions session
         on session.id = share.shared_session_id`,
    [input.organizationId, input.sharedSessionId, input.actorUserId],
  );

  const row = rows[0];
  if (!row) {
    throw createError.notFound('Shared conversation not found');
  }
  if (
    rows.length !== 1 ||
    row.organization_id !== input.organizationId ||
    row.shared_session_id !== input.sharedSessionId ||
    row.shared_by_user_id !== input.actorUserId ||
    row.owner_user_id !== input.actorUserId
  ) {
    throw createError.conflict('Shared conversation workspace access could not be verified');
  }
  return rowToSummary(row);
}

export async function unshareSessionFromOrganization(
  db: DatabaseAdapter,
  organizationId: string,
  sharedSessionId: string,
): Promise<boolean> {
  const rows = await db.query<{ shared_session_id: string }>(
    `delete from public.organization_shared_sessions
      where organization_id = $1
        and shared_session_id = $2
      returning shared_session_id`,
    [organizationId, sharedSessionId],
  );
  return rows.length === 1 && rows[0]?.shared_session_id === sharedSessionId;
}

export interface OrgReadableSession {
  id: string;
  token: string;
  ownerUserId: string;
  title: string;
  modelId: string | null;
  provider: string | null;
  messages: unknown;
  messageCount: number;
  visibility: SharedSessionVisibility;
  expiresAt: string;
  createdAt: string;
}

function withoutArtifactCitationMarkup(message: Record<string, unknown>): Record<string, unknown> {
  const artifacts = message['artifacts'];
  if (message['role'] !== 'assistant' || !Array.isArray(artifacts)) return message;
  return {
    ...message,
    artifacts: artifacts.map((artifact: unknown) => {
      if (artifact === null || typeof artifact !== 'object') return artifact;
      const content = (artifact as Record<string, unknown>)['content'];
      return typeof content === 'string'
        ? { ...artifact, content: stripCitationMarkup(content) }
        : artifact;
    }),
  };
}

function withoutSharedCitationMarkup(messages: unknown): unknown {
  if (!Array.isArray(messages)) return messages;
  return messages.map((message: unknown) =>
    message !== null && typeof message === 'object'
      ? withoutArtifactCitationMarkup(
          withoutStoredCitationMarkupRow(
            message as { role?: unknown; content?: unknown },
          ) as Record<string, unknown>,
        )
      : message,
  );
}

function rowToSession(row: OrgReadableSessionRow): OrgReadableSession {
  return {
    id: row.id,
    token: row.token,
    ownerUserId: row.owner_id,
    title: row.title ?? 'Shared conversation',
    modelId: row.model_id,
    provider: row.provider,
    messages: withoutSharedCitationMarkup(row.messages),
    messageCount: toCount(row.total_messages),
    visibility: toSharedSessionVisibility(row.visibility),
    expiresAt: toIso(row.expires_at),
    createdAt: toIso(row.created_at),
  };
}

interface OrgReadableSessionRow {
  id: string;
  token: string;
  owner_id: string;
  title: string | null;
  model_id: string | null;
  provider: string | null;
  messages: unknown;
  total_messages: number | string | null;
  visibility?: string;
  expires_at: string | Date;
  created_at: string | Date;
}

const SESSION_COLUMNS = `id, token, owner_id, title, model_id, provider, messages,
              total_messages, visibility, expires_at, created_at`;

/**
 * The anonymous read: knowledge of the token is the read grant, and only for a
 * row whose audience is still `public`. A share aimed at a workspace never
 * serves here, even to somebody holding its link.
 */
export async function getPublicSharedSessionByToken(
  db: DatabaseAdapter,
  token: string,
): Promise<OrgReadableSession | null> {
  if (!token || !SHARE_TOKEN_REGEX.test(token)) return null;
  const rows = await db.query<OrgReadableSessionRow>(
    `select ${SESSION_COLUMNS}
       from public.shared_sessions
      where token = $1
        and visibility = 'public'
        and expires_at > now()
        and ${ownerMayRunUnattendedSql('shared_sessions.owner_id', 2)}
      limit 1`,
    [token, UNATTENDED_RUN_DENIED_STATUSES],
  );
  return rows[0] ? rowToSession(rows[0]) : null;
}

/**
 * The workspace-only read. The adapter is RLS-scoped, so the row comes back
 * only when the caller owns it or holds a grant through
 * `shared_sessions_org_shared_read` (0186). The statement adds no ownership
 * predicate of its own on purpose: repeating one here would hide whether the
 * database is actually enforcing the share.
 */
export async function getOrgReadableSessionByToken(
  db: DatabaseAdapter,
  token: string,
  viewerUserId: string,
): Promise<OrgReadableSession | null> {
  if (!token || !SHARE_TOKEN_REGEX.test(token)) return null;
  const rows = await db.query<OrgReadableSessionRow>(
    `select ${SESSION_COLUMNS}
       from public.shared_sessions
      where token = $1
        and expires_at > now()
      limit 1`,
    [token],
  );
  if (!rows[0] || !(await shareOwnerMayServe(rows[0].owner_id))) return null;
  const session = rowToSession(rows[0]);
  await assertOrganizationSharedViewerAdmission(db, viewerUserId, {
    type: 'session',
    id: session.id,
    ownerUserId: session.ownerUserId,
    visibility: session.visibility,
  });
  return session;
}

export async function readSharedSessionSharerName(
  db: DatabaseAdapter,
  ownerUserId: string,
): Promise<string | null> {
  const [row] = await db.query<{ display_name: string | null; email: string | null }>(
    `select display_name, email
       from public.profiles
      where id = $1
      limit 1`,
    [ownerUserId],
  );
  return row?.display_name?.trim() || row?.email?.trim() || null;
}

export const NO_WORKSPACE_AUDIENCE_MESSAGE =
  'You are not a member of a workspace yet, so there is nobody to share this with.';

export const SHARE_IN_OTHER_WORKSPACE_MESSAGE =
  'This chat belongs to another workspace. Switch to that workspace, then try again.';

export interface SharedSessionScope {
  conversation: { organizationId: string | null } | null;
  grantOrganizationId: string | null;
}

export async function readSharedSessionScope(
  db: DatabaseAdapter,
  input: { userId: string; token: string },
): Promise<SharedSessionScope | null> {
  const [row] = await db.query<{
    conversation_id: string | null;
    conversation_organization_id: string | null;
    grant_organization_id: string | null;
  }>(
    `select conversation.id as conversation_id,
            conversation.organization_id as conversation_organization_id,
            share.organization_id as grant_organization_id
       from public.shared_sessions session
       left join public.web_conversations conversation
         on conversation.id = session.conversation_id
        and conversation.user_id = session.owner_id
       left join public.organization_shared_sessions share
         on share.shared_session_id = session.id
      where session.token = $1 and session.owner_id = $2
      limit 1`,
    [input.token, input.userId],
  );
  if (!row) return null;
  return {
    conversation: row.conversation_id
      ? { organizationId: row.conversation_organization_id ?? null }
      : null,
    grantOrganizationId: row.grant_organization_id ?? null,
  };
}

export interface SessionShareTarget {
  organizationId: string;
  sharedSessionId: string;
}

/**
 * Resolve the organization a conversation would be shared into: the caller's
 * captured request organization, and the share row they own under that token.
 */
export async function resolveSessionShareTarget(
  db: DatabaseAdapter,
  input: { userId: string; token: string; organizationId: string | null },
): Promise<SessionShareTarget> {
  const membership = await resolveOrgMembershipForOrganization(
    db,
    input.userId,
    input.organizationId,
  );
  if (!membership) {
    throw createError.forbidden(NO_WORKSPACE_AUDIENCE_MESSAGE);
  }
  const [row] = await db.query<{ id: string }>(
    `select id from public.shared_sessions
      where token = $1 and owner_id = $2
      limit 1`,
    [input.token, input.userId],
  );
  if (!row) {
    throw createError.notFound('Shared conversation not found');
  }
  return { organizationId: membership.organizationId, sharedSessionId: row.id };
}

/**
 * Move one of the caller's own conversation shares between audiences.
 *
 * Only the audience changes: the token, the transcript and the expiry are
 * untouched, so switching back restores the same URL on the same clock.
 */
export async function setSharedSessionVisibility(
  db: DatabaseAdapter,
  input: {
    userId: string;
    token: string;
    sharedSessionId: string;
    visibility: SharedSessionVisibility;
  },
): Promise<{ token: string; visibility: SharedSessionVisibility; expiresAt: string } | null> {
  const userId = input.userId?.trim();
  const token = input.token?.trim();
  if (!userId || !token || !input.sharedSessionId || !SHARE_TOKEN_REGEX.test(token)) return null;

  const rows = await db.query<{
    id: string;
    token: string;
    owner_id: string;
    visibility: string;
    expires_at: string | Date;
  }>(
    `update public.shared_sessions
        set visibility = $3
      where token = $1 and owner_id = $2 and id = $4
      returning id, token, owner_id, visibility, expires_at`,
    [token, userId, input.visibility, input.sharedSessionId],
  );
  if (rows.length === 0) return null;
  const row = rows[0];
  if (
    rows.length !== 1 ||
    !row ||
    row.id !== input.sharedSessionId ||
    row.token !== token ||
    row.owner_id !== userId ||
    row.visibility !== input.visibility
  ) {
    throw createError.conflict('Shared conversation audience update could not be verified');
  }
  return {
    token: row.token,
    visibility: toSharedSessionVisibility(row.visibility),
    expiresAt: toIso(row.expires_at),
  };
}

export interface UpdateSharedSessionAudienceInput {
  userId: string;
  token: string;
  sharedSessionId: string;
  organizationId: string;
  visibility: SharedSessionVisibility;
  grantOrganizationId: string | null;
}

export async function updateSharedSessionAudience(
  db: DatabaseAdapter,
  input: UpdateSharedSessionAudienceInput,
): Promise<{
  updated: { token: string; visibility: SharedSessionVisibility; expiresAt: string };
  revokedOrganizationId: string | null;
}> {
  return db.transaction(async (tx) => {
    let revokedOrganizationId: string | null = null;
    if (input.visibility === 'organization') {
      await shareSessionWithOrganization(tx, {
        organizationId: input.organizationId,
        sharedSessionId: input.sharedSessionId,
        actorUserId: input.userId,
      });
    } else if (input.grantOrganizationId) {
      const revoked = await unshareSessionFromOrganization(
        tx,
        input.grantOrganizationId,
        input.sharedSessionId,
      );
      if (!revoked) {
        throw createError.conflict('Shared conversation workspace access could not be removed');
      }
      revokedOrganizationId = input.grantOrganizationId;
    }

    const updated = await setSharedSessionVisibility(tx, input);
    if (!updated) {
      throw createError.notFound('Shared session not found');
    }
    return { updated, revokedOrganizationId };
  });
}
