import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import {
  persistGeneratedFileBytes,
  type PersistGeneratedFileOutcome,
} from '@/lib/server/generated-file-persist';
import type { PersistedResearchReport } from '@/lib/services/research-report-service';

const RESEARCH_REPORT_ID_METADATA_KEY = 'researchReportId';

interface LibraryOwner {
  userId: string;
  organizationId: string | null;
}

/** The library files made from these reports, by report id. A deleted file is not one. */
async function libraryFilesOfReports(
  db: DatabaseAdapter,
  owner: LibraryOwner,
  reportIds: readonly string[],
): Promise<Map<string, string>> {
  if (reportIds.length === 0) return new Map();
  const rows = await db.query<{ id: string; report_id: string }>(
    `select id, metadata ->> '${RESEARCH_REPORT_ID_METADATA_KEY}' as report_id
       from public.media_assets
      where user_id = $1
        and organization_id is not distinct from $2::uuid
        and deleted_at is null
        and metadata ->> '${RESEARCH_REPORT_ID_METADATA_KEY}' = any($3::text[])`,
    [owner.userId, owner.organizationId, [...reportIds]],
  );
  return new Map(rows.map((row) => [row.report_id, row.id]));
}

/** The reports with the ones the library already holds marked. */
export async function withLibraryState(
  db: DatabaseAdapter,
  owner: LibraryOwner,
  reports: readonly PersistedResearchReport[],
): Promise<PersistedResearchReport[]> {
  const filed = await libraryFilesOfReports(
    db,
    owner,
    reports.map((report) => report.id),
  ).catch((error: unknown) => {
    logger.warn({ error, userId: owner.userId }, 'The library files of the reports were not read');
    return new Map<string, string>();
  });
  return reports.map((report) => (filed.has(report.id) ? { ...report, inLibrary: true } : report));
}

export type FiledReport =
  { ok: true; fileId: string } | Extract<PersistGeneratedFileOutcome, { ok: false }>;

/** Files a report in the library once: a report that is already there keeps the file it has. */
export async function fileResearchReport(
  db: DatabaseAdapter,
  reportId: string,
  file: Omit<Parameters<typeof persistGeneratedFileBytes>[0], 'extraMetadata'>,
): Promise<FiledReport> {
  const existing = (await libraryFilesOfReports(db, file, [reportId])).get(reportId);
  if (existing) return { ok: true, fileId: existing };
  const outcome = await persistGeneratedFileBytes(
    { ...file, extraMetadata: { [RESEARCH_REPORT_ID_METADATA_KEY]: reportId } },
    db,
  );
  return outcome.ok ? { ok: true, fileId: outcome.file.id } : outcome;
}
