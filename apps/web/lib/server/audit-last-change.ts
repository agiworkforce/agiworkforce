import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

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
 * The one place an operator's user id becomes something a person can read, for
 * every audit or "last changed" line in the founder console. Ids with no
 * profile map to themselves.
 */
export async function resolveActorLabels(
  actorIds: ReadonlyArray<string | null | undefined>,
  db: DatabaseAdapter = getNeonDb(),
): Promise<Map<string, string>> {
  const ids = [
    ...new Set(actorIds.filter((id): id is string => typeof id === 'string' && id !== '')),
  ];
  const labels = new Map<string, string>(ids.map((id) => [id, id]));
  if (ids.length === 0) return labels;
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
