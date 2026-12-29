import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { sweepDisconnectedGoogleResults } from '@/lib/connectors/google-disconnect-results';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { getNeonDb } from '@/lib/server/neon-db';
import { renewGmailWatches } from '@/lib/triggers/gmail-watch';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized Gmail watch renewal cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getNeonDb();
  // Each runs whatever the other does; either failing makes the run fail. The renewal is short and
  // a watch that lapses loses mail, so it goes before the removal, which can use most of the time.
  const watches = await settled('renewing Gmail watches', () => renewGmailWatches(db));
  const removed = await settled('removing results of disconnected connectors', () =>
    sweepDisconnectedGoogleResults(db),
  );
  if (!removed || !watches) {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
  return NextResponse.json({ ...watches, disconnectedResults: removed });
}

async function settled<T extends object>(task: string, run: () => Promise<T>): Promise<T | null> {
  try {
    const summary = await run();
    logger.info({ task, summary }, 'Google connector upkeep done');
    return summary;
  } catch (error) {
    logger.error(
      { task, error: error instanceof Error ? error.message : String(error) },
      'Google connector upkeep failed',
    );
    return null;
  }
}
