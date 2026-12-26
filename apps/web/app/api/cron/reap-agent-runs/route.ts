import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { closeEndedCouncils } from '@/lib/council/sweep';
import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { lowPowerCronSkip } from '@/lib/server/cron-low-power';
import { getNeonDb } from '@/lib/server/neon-db';
import { reapOrphanedCloudAgentRuns } from '@/lib/services/cloud-agent-run-reaper';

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
    const councilsClosed = await closeEndedCouncils(db);
    if (report.reaped > 0) {
      logger.info({ ...report }, 'Reaped cloud agent runs whose invocation had ended');
    }
    if (councilsClosed > 0) logger.info({ councilsClosed }, 'Closed councils nobody had told');
    return NextResponse.json({ ...report, councilsClosed });
  } catch (error) {
    logger.error({ error }, 'Cloud agent run reaper failed');
    return NextResponse.json({ error: 'Cloud agent run reaper failed' }, { status: 500 });
  }
}
