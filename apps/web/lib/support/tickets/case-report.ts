import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { SupportDeskCaseReport } from '@agiworkforce/cloud-contracts/support';

import {
  feedbackPagePath,
  feedbackReportContext,
  feedbackScreenshotKey,
  feedbackWrittenAt,
  type ReportMetadata,
} from '@/lib/support/feedback-report';

/** The report a case was opened from, or null when it started any other way. */
export async function readCaseReport(
  db: Pick<DatabaseAdapter, 'query'>,
  ticketId: string,
): Promise<SupportDeskCaseReport | null> {
  const [row] = await db.query<{
    id: string;
    created_at: string | Date;
    written_at: string | Date | null;
    metadata: ReportMetadata;
  }>(
    `select f.id, f.created_at, f.written_at, f.metadata
       from public.feedback f
      where f.support_ticket_id = $1::uuid
      order by f.created_at, f.id
      limit 1`,
    [ticketId],
  );
  if (!row) return null;
  return {
    feedbackId: row.id,
    sentAt: new Date(row.created_at).toISOString(),
    writtenAt: feedbackWrittenAt(row),
    pagePath: feedbackPagePath(row.metadata),
    screenshotKey: feedbackScreenshotKey(row.metadata),
    context: feedbackReportContext(row.metadata),
  };
}
