import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { lowPowerCronSkip } from '@/lib/server/cron-low-power';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  compactFinishedRunEvents,
  deleteUnsavedChatRuns,
  reapOrphanedCloudAgentRuns,
} from '@/lib/services/cloud-agent-run-reaper';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const lowPower = lowPowerCronSkip();
  if (lowPower) return lowPower;

  try {
    const db = getNeonDb();
    const report = await reapOrphanedCloudAgentRuns(db);
    if (report.reaped > 0) {
      logger.info({ ...report }, 'Reaped cloud agent runs whose invocation had ended');
    }
    const compaction = await compactFinishedRunEvents(db);
    if (compaction.runsCompacted > 0) {
      logger.info({ ...compaction }, 'Joined the streamed pieces of finished cloud agent runs');
    }
    const unsaved = await deleteUnsavedChatRuns(db);
    if (unsaved.runsDeleted > 0) {
      logger.info({ ...unsaved }, 'Deleted the runs of chats that are not in the account');
    }
    return NextResponse.json({ ...report, compaction, unsaved });
  } catch (error) {
    logger.error({ error }, 'Cloud agent run reaper failed');
    return NextResponse.json({ error: 'Cloud agent run reaper failed' }, { status: 500 });
  }
}
