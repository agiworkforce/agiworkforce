import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import {
  purgeExpiredDownloadRecords,
  type DownloadRecordRetentionRun,
} from '@/lib/server/release-download-retention';
import {
  purgeExpiredSecurityAuditLogs,
  type SecurityLogRetentionRun,
} from '@/lib/server/security-log-retention';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function purgeAuditLogs(): Promise<SecurityLogRetentionRun | null> {
  try {
    const run = await purgeExpiredSecurityAuditLogs('cron');
    if (run.retentionHolds) {
      logger.info(run, 'Security audit log retention purge completed');
    } else {
      logger.error(run, 'Security audit log retention purge left rows past the retention window');
    }
    return run;
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Security audit log retention cron failed',
    );
    return null;
  }
}

async function purgeDownloadRecords(): Promise<DownloadRecordRetentionRun | null> {
  try {
    const run = await purgeExpiredDownloadRecords();
    logger.info(run, 'Download record retention purge completed');
    return run;
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Download record retention purge failed',
    );
    return null;
  }
}

/** Both kinds of record are kept 90 days. Neither purge waits on the other's success. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized security audit log retention cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const auditLogs = await purgeAuditLogs();
  const downloadRecords = await purgeDownloadRecords();
  if (!auditLogs || !downloadRecords) {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
  return NextResponse.json({ ...auditLogs, downloadRecords });
}
