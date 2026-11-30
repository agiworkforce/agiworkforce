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
  for (const row of rows) {
    const details = row.details ?? {};
    changes.set(row.resource_id, {
      actorId: row.user_id,
      at: new Date(row.created_at).toISOString(),
      status: typeof details['status'] === 'string' ? details['status'] : null,
      before: strings(details['changesBefore']),
      after: strings(details['changesAfter']),
    });
  }
  return changes;
}
