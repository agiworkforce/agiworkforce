import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { ENGINE_ID } from './limits';

/**
 * Asks every running task to stop, on behalf of the engine. Each runner hears it at its next
 * heartbeat, and the task ends and its problem goes back when the runner answers.
 */
export async function cancelRunningTasks(db: DatabaseAdapter): Promise<{ cancelled: number }> {
  const cancelled = await db.execute(
    `update public.improvement_tasks
        set cancel_requested_at = now(), cancel_requested_by = $1
      where state = 'running' and cancel_requested_at is null`,
    [ENGINE_ID],
  );
  return { cancelled };
}
