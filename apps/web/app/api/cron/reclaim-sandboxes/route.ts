import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { releaseLapsedComputerControl } from '@/lib/e2b/agent-home-lease-sweep';
import { reclaimAbandonedE2BSandboxes } from '@/lib/e2b/reclaim';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // First: an agent waiting on a person who has gone is blocked until this runs,
    // and a failed reclaim below must not delay it.
    const control = await releaseLapsedComputerControl(request).catch((error: unknown) => {
      logger.error({ error }, 'Cloud computer control lease sweep failed');
      return null;
    });
    const report = await reclaimAbandonedE2BSandboxes();
    logger.info({ ...report, control }, 'Sandbox reclaim completed');
    return NextResponse.json({ message: 'Sandbox reclaim completed', ...report, control });
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Sandbox reclaim cron job failed',
    );
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
