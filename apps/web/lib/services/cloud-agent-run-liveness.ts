import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

export const RECORD_CLOUD_AGENT_RUN_ALIVE_SQL = `update public.cloud_agent_runs
    set updated_at = now()
  where id = $1
    and user_id = $2
    and organization_id is not distinct from $3::uuid
    and completed_at is null`;

export async function recordCloudAgentRunAlive(
  db: DatabaseAdapter,
  run: { userId: string; organizationId: string | null; runId: string },
): Promise<void> {
  await db.execute(RECORD_CLOUD_AGENT_RUN_ALIVE_SQL, [run.runId, run.userId, run.organizationId]);
}
