import 'server-only';

import { getNeonDb } from '@/lib/server/neon-db';

/** The window of cleanup_old_download_records (0020), which deletes the rows. */
export const DOWNLOAD_RECORD_RETENTION_DAYS = 90;

export interface DownloadRecordRetentionRun {
  retentionDays: number;
  deleted: number;
}

export async function purgeExpiredDownloadRecords(): Promise<DownloadRecordRetentionRun> {
  const [purged] = await getNeonDb().query<{ deleted: number | string | null }>(
    'select public.cleanup_old_download_records() as deleted',
  );
  return {
    retentionDays: DOWNLOAD_RECORD_RETENTION_DAYS,
    deleted: Number(purged?.deleted ?? 0),
  };
}
