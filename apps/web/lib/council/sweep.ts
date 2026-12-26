import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { councilTablesReady } from '@/lib/feature-flags/council-gate';
import { logger } from '@/lib/logger';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';

import { reconcileCouncil } from './advance';

const MOST_AT_ONCE = 200;

/**
 * Closes the councils whose run is over and that nobody told: their worker went
 * away, and no app has read them since. Done within the hour a hold on usage
 * lasts, so a call that gave nothing is released and not charged when it lapses. The newest
 * come first: one that cannot be closed never stands in the way of the others.
 */
export async function closeEndedCouncils(service: DatabaseAdapter): Promise<number> {
  if (!(await councilTablesReady())) return 0;
  const ended = await service.query<{
    run_id: string;
    user_id: string;
    organization_id: string | null;
  }>(
    `select council.run_id, council.user_id, run.organization_id
       from public.councils council
       join public.cloud_agent_runs run
         on run.id = council.run_id and run.user_id = council.user_id
      where council.closed_at is null and run.completed_at is not null
      order by run.completed_at desc
      limit $1`,
    [MOST_AT_ONCE],
  );
  let closed = 0;
  for (const { run_id: runId, user_id: userId, organization_id: organizationId } of ended) {
    try {
      const db = createClaimedUserScopedDb(service, { userId, organizationId });
      if (await reconcileCouncil(db, { runId, userId, organizationId })) closed += 1;
    } catch (error) {
      logger.error({ error, runId }, '[council] an ended council could not be closed');
    }
  }
  return closed;
}
