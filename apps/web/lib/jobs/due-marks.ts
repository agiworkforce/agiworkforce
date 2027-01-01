import 'server-only';

import { logger } from '@/lib/logger';
import { dbLowPowerEnabled } from '@/lib/server/cron-low-power';
import { getKeyValueStore } from '@/lib/server/key-value';

/**
 * When each queued job falls due, kept beside the database so the job drain can
 * tell, in database low-power mode, that someone's work is waiting without
 * waking Postgres to ask. Only a hint: a mark that is lost leaves the job to the
 * next hourly run, and one too many costs a run that claims nothing.
 */
export const JOB_DUE_MARKS_KEY = 'agi-background-jobs:due';

export async function markJobDue(jobId: string, dueAtMs: number): Promise<void> {
  if (!dbLowPowerEnabled()) return;
  try {
    await getKeyValueStore()?.sortedAdd(JOB_DUE_MARKS_KEY, { score: dueAtMs, member: jobId });
  } catch (error) {
    logger.warn({ error, jobId }, 'Background job due mark was not recorded');
  }
}

/** Whether a job fell due since the last call. Its mark is spent by the answer. */
export async function takeDueJobMarks(nowMs: number = Date.now()): Promise<boolean> {
  if (!dbLowPowerEnabled()) return false;
  try {
    const store = getKeyValueStore();
    if (!store) return false;
    const [due] = await store
      .batch({ atomic: true })
      .sortedRangeByScore(JOB_DUE_MARKS_KEY, 0, nowMs)
      .sortedRemoveByScore(JOB_DUE_MARKS_KEY, 0, nowMs)
      .exec();
    return Array.isArray(due) && due.length > 0;
  } catch (error) {
    logger.warn({ error }, 'Background job due marks could not be read');
    return false;
  }
}
