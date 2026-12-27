import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  MANAGED_CLOUD_ORGANIZATION_HEADER,
  MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
} from '@agiworkforce/cloud-contracts';
import { createError } from '@/lib/errors';
import { recordRejection } from '@/lib/observability/metrics';
import { UNKNOWN_SURFACE } from '@/lib/observability/denials';
import { httpRequestLabels, type HttpRequestLabels } from '@/lib/observability/request-labels';
import {
  getCachedActiveOrganizationId,
  invalidateActiveOrganizationCache,
  setCachedActiveOrganizationId,
} from '@/lib/server/request-context-cache';

export const PERSONAL_WORKSPACE_KEY = MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE;

export const WORKSPACE_SETTINGS_NAMESPACE = 'workspace';

/**
 * True when a generic settings write's top-level delta would replace the
 * `workspace` namespace (and with it `activeOrganizationId`), the row the
 * active-organization cache is keyed on. A caller that persists such a delta
 * outside `persistActiveWorkspaceSelection` must invalidate that user's
 * cached entry itself; nothing here writes the row.
 */
export function touchesActiveOrganizationNamespace(
  delta: Record<string, unknown> | null | undefined,
): boolean {
  return !!delta && Object.prototype.hasOwnProperty.call(delta, WORKSPACE_SETTINGS_NAMESPACE);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface WorkspaceMembershipSummary {
  id: string;
  name: string;
  slug: string;
  role: 'owner' | 'admin' | 'member' | 'viewer';
  joinedAt: string;
}

interface WorkspaceScopedRequest {
  headers: { get(name: string): string | null };
}

// A switch the server would not honour is a disagreement between the client's
// idea of the workspace and the server's, not a failure of the request.
function noteSwitchRejection(reason: string, request?: WorkspaceScopedRequest): void {
  const labels: HttpRequestLabels = request
    ? httpRequestLabels((name) => request.headers.get(name))
    : {};
  recordRejection({
    kind: 'workspace_switch',
    reason,
    surface: labels.surface ?? UNKNOWN_SURFACE,
    clientVersion: labels.clientVersion,
    protocolVersion: labels.protocolVersion,
  });
}

export async function resolveActiveOrganizationId(
  db: DatabaseAdapter,
  userId: string,
  request?: WorkspaceScopedRequest,
): Promise<string | null> {
  const requested = request?.headers.get(MANAGED_CLOUD_ORGANIZATION_HEADER)?.trim();
  if (requested) {
    if (requested === MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE) return null;
    if (!UUID_RE.test(requested)) {
      noteSwitchRejection('malformed_selector', request);
      throw createError.validation('Invalid Managed Cloud workspace selector');
    }
    const membershipId = await resolveOrganizationMembershipId(db, userId, requested);
    if (!membershipId) {
      noteSwitchRejection('not_a_member', request);
      throw createError.forbidden('You are not a member of that workspace');
    }
    return membershipId;
  }

  const cached = await getCachedActiveOrganizationId(userId);
  if (cached !== undefined) {
    if (cached === null) return null;
    const membershipId = await resolveOrganizationMembershipId(db, userId, cached);
    if (!membershipId) await invalidateActiveOrganizationCache(userId);
    return membershipId;
  }

  const [row] = await db.query<{ organization_id: string }>(
    `select m.organization_id
       from public.user_settings s
       join public.organization_members m
         on m.user_id = s.user_id
        and m.organization_id::text = s.settings #>> '{workspace,activeOrganizationId}'
        and m.status = 'active'
      where s.user_id = $1
      limit 1`,
    [userId],
  );
  const organizationId = row?.organization_id ?? null;
  await setCachedActiveOrganizationId(userId, organizationId);
  return organizationId;
}

export async function requireSelectedWorkspace(
  db: DatabaseAdapter,
  userId: string,
  request: WorkspaceScopedRequest,
  organizationId: string | null,
  refusal: string,
): Promise<void> {
  if (!request.headers.get(MANAGED_CLOUD_ORGANIZATION_HEADER)?.trim()) return;
  if ((await resolveActiveOrganizationId(db, userId, request)) === organizationId) return;
  noteSwitchRejection('resource_in_other_workspace', request);
  throw createError.forbidden(refusal).asUserSafe();
}

export async function resolveOrganizationMembershipId(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string,
): Promise<string | null> {
  if (!UUID_RE.test(organizationId)) return null;
  const [membership] = await db.query<{ organization_id: string }>(
    `select organization_id
       from public.organization_members
      where organization_id = $1 and user_id = $2 and status = 'active'
      limit 1`,
    [organizationId, userId],
  );
  return membership?.organization_id ?? null;
}

/**
 * The workspace the member last selected, read from the settings row alone.
 *
 * `resolveActiveOrganizationId` joins `organization_members`, so it answers
 * null the moment a membership is deleted. Offboarding needs the answer AFTER
 * that delete, to tell a member who was working in this workspace from one who
 * was not, so it reads the recorded selection rather than the resolved one.
 */
export async function readRecordedActiveWorkspaceId(
  db: DatabaseAdapter,
  userId: string,
): Promise<string | null> {
  const [row] = await db.query<{ organization_id: string | null }>(
    `select s.settings #>> '{workspace,activeOrganizationId}' as organization_id
       from public.user_settings s
      where s.user_id = $1
      limit 1`,
    [userId],
  );
  const value = row?.organization_id ?? null;
  return value && value !== PERSONAL_WORKSPACE_KEY && UUID_RE.test(value) ? value : null;
}

export async function listWorkspaceMemberships(
  db: DatabaseAdapter,
  userId: string,
): Promise<WorkspaceMembershipSummary[]> {
  const rows = await db.query<{
    id: string;
    name: string;
    slug: string;
    role: WorkspaceMembershipSummary['role'];
    joined_at: string;
  }>(
    `select o.id, o.name, o.slug, m.role, m.joined_at
       from public.organization_members m
       join public.organizations o on o.id = m.organization_id
      where m.user_id = $1 and m.status = 'active'
      order by lower(o.name), m.joined_at asc`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    role: row.role,
    joinedAt: row.joined_at,
  }));
}

// Callers must publish the selection (`publishActiveOrganizationId`) after their transaction commits.
async function writeActiveWorkspaceSelection(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
): Promise<void> {
  const value = organizationId ?? PERSONAL_WORKSPACE_KEY;
  if (organizationId && !UUID_RE.test(organizationId)) {
    throw createError.validation('organizationId must be a UUID or null');
  }

  await db.execute(
    `insert into public.user_settings (user_id, settings, updated_at)
     values (
       $1,
       jsonb_build_object('workspace', jsonb_build_object('activeOrganizationId', $2::text)),
       timezone('utc'::text, now())
     )
     on conflict (user_id) do update
       set settings = coalesce(public.user_settings.settings, '{}'::jsonb)
         || jsonb_build_object(
           'workspace',
           coalesce(public.user_settings.settings -> 'workspace', '{}'::jsonb)
             || jsonb_build_object('activeOrganizationId', $2::text)
         ),
       updated_at = timezone('utc'::text, now())`,
    [userId, value],
  );
}

export async function persistActiveWorkspaceSelection(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
): Promise<void> {
  if (organizationId) {
    const membershipId = await resolveOrganizationMembershipId(db, userId, organizationId);
    if (!membershipId) {
      noteSwitchRejection('not_a_member');
      throw createError.forbidden('You are not a member of that workspace');
    }
  }
  await writeActiveWorkspaceSelection(db, userId, organizationId);
}

export async function persistProvenActiveWorkspaceSelection(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string,
): Promise<void> {
  await writeActiveWorkspaceSelection(db, userId, organizationId);
}

// Callers must invalidate the active-organization cache after their transaction commits.
export async function clearRecordedActiveWorkspaceSelection(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string,
): Promise<void> {
  if (!UUID_RE.test(organizationId)) {
    throw createError.validation('organizationId must be a UUID');
  }

  await db.execute(
    `update public.user_settings
        set settings = jsonb_set(
          settings,
          '{workspace,activeOrganizationId}',
          to_jsonb($2::text),
          false
        ),
        updated_at = timezone('utc'::text, now())
      where user_id = $1
        and settings #>> '{workspace,activeOrganizationId}' = $3`,
    [userId, PERSONAL_WORKSPACE_KEY, organizationId],
  );
}
