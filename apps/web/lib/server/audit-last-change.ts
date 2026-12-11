import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  PLATFORM_ADMIN_ENV_VAR,
  isPlatformAdmin,
} from '@/features/admin/lib/platform-admin-access';
import { getNeonDb } from '@/lib/server/neon-db';

export interface LastAuditedChange {
  actorId: string | null;
  /** The actor's email or name from profiles; the raw id only when the profile is gone. */
  actorLabel: string | null;
  at: string;
  status: string | null;
  before: string[];
  after: string[];
}

interface LastChangeRow {
  user_id: string | null;
  created_at: string | Date;
  details: Record<string, unknown> | null;
}

/**
 * Who is reading a "last changed by" line. The CEO sees which person it was; anyone else
 * sees the role, or `CEO` for the platform operator, so one staff member never learns
 * another's email address from a settings or flag screen. A caller that does not say gets
 * the narrower view.
 */
export interface AuditViewer {
  readonly ceo: boolean;
}

export const CEO_VIEWER: AuditViewer = { ceo: true };
export const STAFF_VIEWER: AuditViewer = { ceo: false };

/** `staff.kind` of a resolved staff context, as a viewer. */
export function auditViewerOf(staff: { kind: 'platform_admin' } | { kind: 'staff' }): AuditViewer {
  return staff.kind === 'platform_admin' ? CEO_VIEWER : STAFF_VIEWER;
}

const ROLE_WORDS: Record<string, string> = {
  support: 'Support',
  finance: 'Finance',
  operations: 'Operations',
  engineering: 'Engineering',
  analyst: 'Analyst',
};

/**
 * The one place an operator's user id becomes something a person can read, for
 * every audit or "last changed" line in the founder console. For the CEO an id with
 * no profile maps to itself. For anyone else the line names the role the account held
 * (`CEO` for a platform operator, `Staff` when it holds no role now), never an
 * email address, a name or an id.
 */
export async function resolveActorLabels(
  actorIds: ReadonlyArray<string | null | undefined>,
  db: DatabaseAdapter = getNeonDb(),
  viewer: AuditViewer = STAFF_VIEWER,
): Promise<Map<string, string>> {
  const ids = [
    ...new Set(actorIds.filter((id): id is string => typeof id === 'string' && id !== '')),
  ];
  if (ids.length === 0) return new Map();
  if (!viewer.ceo) {
    // A role that cannot be read leaves the line at `Staff`: it never falls back to an email.
    const roles = await db
      .query<{ user_id: string; role: string }>(
        `select distinct on (user_id) user_id, role
           from public.staff_roles
          where user_id = any($1::text[])
          order by user_id, granted_at desc`,
        [ids],
      )
      .catch(() => []);
    const roleOf = new Map(roles.map((row) => [row.user_id, row.role]));
    return new Map(
      ids.map((id) => [
        id,
        isPlatformAdmin(id, process.env[PLATFORM_ADMIN_ENV_VAR])
          ? 'CEO'
          : (ROLE_WORDS[roleOf.get(id) ?? ''] ?? 'Staff'),
      ]),
    );
  }
  const labels = new Map<string, string>(ids.map((id) => [id, id]));
  const rows = await db.query<{ id: string; email: string | null; display_name: string | null }>(
    `select id, email, display_name from public.profiles where id = any($1::text[])`,
    [ids],
  );
  for (const row of rows) {
    const label = row.email?.trim() || row.display_name?.trim();
    if (label) labels.set(row.id, label);
  }
  return labels;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/**
 * The newest audit record for each platform resource, so a control can show who
 * changed it last, when, and from what. Operator records carry no user's data;
 * the query is scoped to one event type and the given resource ids.
 */
export async function readLastAuditedChanges(
  eventType: string,
  resourceIds: readonly string[],
  db: DatabaseAdapter = getNeonDb(),
  viewer: AuditViewer = STAFF_VIEWER,
): Promise<Map<string, LastAuditedChange>> {
  const changes = new Map<string, LastAuditedChange>();
  if (resourceIds.length === 0) return changes;
  const rows = await db.query<LastChangeRow & { resource_id: string }>(
    `select distinct on (details->>'resource_id')
            details->>'resource_id' as resource_id, user_id, created_at, details
       from public.security_audit_logs
      where event_type = $1
        and details->>'resource_id' = any($2::text[])
      order by details->>'resource_id', created_at desc`,
    [eventType, [...resourceIds]],
  );
  const labels = await resolveActorLabels(
    rows.map((row) => row.user_id),
    db,
    viewer,
  );
  for (const row of rows) changes.set(row.resource_id, toChange(row, labels));
  return changes;
}

function toChange(row: LastChangeRow, labels: ReadonlyMap<string, string>): LastAuditedChange {
  const details = row.details ?? {};
  return {
    actorId: row.user_id,
    actorLabel: row.user_id === null ? null : (labels.get(row.user_id) ?? row.user_id),
    at: new Date(row.created_at).toISOString(),
    status: typeof details['status'] === 'string' ? details['status'] : null,
    before: strings(details['changesBefore']),
    after: strings(details['changesAfter']),
  };
}

/**
 * The resources most recently changed with one of the given statuses, newest
 * first, each with its own latest such change: what a control lists so a
 * change that left the active list (a released kill switch) can still be
 * rolled back.
 */
export async function readRecentAuditedChanges(
  eventType: string,
  statuses: readonly string[],
  limit: number,
  db: DatabaseAdapter = getNeonDb(),
  viewer: AuditViewer = STAFF_VIEWER,
): Promise<Array<{ resourceId: string; change: LastAuditedChange }>> {
  const rows = await db.query<LastChangeRow & { resource_id: string }>(
    `select resource_id, user_id, created_at, details
       from (
         select distinct on (details->>'resource_id')
                details->>'resource_id' as resource_id, user_id, created_at, details
           from public.security_audit_logs
          where event_type = $1
            and details->>'status' = any($2::text[])
          order by details->>'resource_id', created_at desc
       ) latest
      order by created_at desc
      limit $3`,
    [eventType, [...statuses], limit],
  );
  const labels = await resolveActorLabels(
    rows.map((row) => row.user_id),
    db,
    viewer,
  );
  return rows.map((row) => ({ resourceId: row.resource_id, change: toChange(row, labels) }));
}

export interface NewestAuditRecord {
  userId: string | null;
  details: Record<string, unknown>;
}

/**
 * The newest audit record of one event type for one resource, whoever wrote it,
 * as the database holds it. The caller decides whether to trust it: this does not
 * look at the actor or the shape, so a record that came from anywhere else is
 * returned like any other.
 */
export async function readNewestAuditRecord(
  eventType: string,
  resourceType: string,
  resourceId: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<NewestAuditRecord | null> {
  const [row] = await db.query<{
    user_id: string | null;
    details: Record<string, unknown> | null;
  }>(
    `select user_id, details
       from public.security_audit_logs
      where event_type = $1
        and details->>'resource_type' = $2
        and details->>'resource_id' = $3
      order by created_at desc
      limit 1`,
    [eventType, resourceType, resourceId],
  );
  return row?.details ? { userId: row.user_id, details: row.details } : null;
}

/**
 * For one resource whose records change several keys at once (the staff limits),
 * the newest record that changed each of the given keys, with that key's own
 * before and after entries (`key=value`) kept and the other keys' left out.
 */
export async function readLastAuditedChangesByChangedKey(
  eventType: string,
  resourceId: string,
  keys: readonly string[],
  db: DatabaseAdapter = getNeonDb(),
  viewer: AuditViewer = STAFF_VIEWER,
): Promise<Map<string, LastAuditedChange>> {
  const changes = new Map<string, LastAuditedChange>();
  if (keys.length === 0) return changes;
  const rows = await db.query<LastChangeRow & { changed_key: string }>(
    `select distinct on (changed.key)
            changed.key as changed_key, log.user_id, log.created_at, log.details
       from public.security_audit_logs log
       cross join lateral jsonb_array_elements_text(
         case when jsonb_typeof(log.details->'changedKeys') = 'array'
              then log.details->'changedKeys' else '[]'::jsonb end
       ) as changed(key)
      where log.event_type = $1
        and log.details->>'resource_id' = $2
        and changed.key = any($3::text[])
      order by changed.key, log.created_at desc`,
    [eventType, resourceId, [...keys]],
  );
  const labels = await resolveActorLabels(
    rows.map((row) => row.user_id),
    db,
    viewer,
  );
  for (const row of rows) {
    const change = toChange(row, labels);
    const own = `${row.changed_key}=`;
    changes.set(row.changed_key, {
      ...change,
      before: change.before.filter((entry) => entry.startsWith(own)),
      after: change.after.filter((entry) => entry.startsWith(own)),
    });
  }
  return changes;
}
