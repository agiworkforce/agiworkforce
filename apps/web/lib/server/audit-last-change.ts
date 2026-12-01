import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { getNeonDb } from '@/lib/server/neon-db';

export interface LastAuditedChange {
  actorId: string | null;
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
  for (const row of rows) changes.set(row.resource_id, toChange(row));
  return changes;
}

function toChange(row: LastChangeRow): LastAuditedChange {
  const details = row.details ?? {};
  return {
    actorId: row.user_id,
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
  return rows.map((row) => ({ resourceId: row.resource_id, change: toChange(row) }));
}
