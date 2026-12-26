import 'server-only';

import type { ImprovementReportView } from '@agiworkforce/cloud-contracts/improvement';
import { NextResponse, type NextRequest } from 'next/server';

import { actorRoleOf, guardFirst } from '@/app/api/admin/staff-actor';
import { requireStaffCapability } from '@/lib/auth-guards';
import { withErrorHandler } from '@/lib/error-handler';
import { ReportListQuerySchema } from '@/lib/improvement/console/contract';
import { listReports } from '@/lib/improvement/console/reports';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedSearchParams } from '@/lib/read-json-body';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { recordListRead } from '@/lib/support/tickets/read-audit';

import { NO_STORE, consoleViewerOf, translateImprovementError } from '../improvement-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleList(request: NextRequest) {
  const auth = await guardFirst(request, () => requireStaffCapability(request, 'feedback.read'));
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;
  const query = readValidatedSearchParams(
    request,
    ReportListQuerySchema,
    'That filter is not valid.',
  );

  try {
    const page = await listReports(getNeonDb(), query, consoleViewerOf(auth));
    // The list quotes what people wrote, so opening each page of it is staff access to user
    // data. The page is polled; the same page is recorded once in a while, not every time.
    // No quoted text goes out unless its reading is on the audit trail.
    const quoted = page.reports.filter((report) => report.source !== null).length;
    if (quoted > 0) {
      await recordListRead({ userId: auth.userId, list: 'improvement', query }, () =>
        recordAuditEvent({
          userId: auth.userId,
          eventType: 'data_accessed',
          required: true,
          request,
          surface: 'operator',
          detail: {
            resourceType: 'feedback',
            resourceId: query.issueId ?? `improvement:${query.group}`,
            count: quoted,
            status: 'listed',
            actorRole: actorRoleOf(auth),
          },
        }),
      );
    }
    return NextResponse.json<{ reports: ImprovementReportView[] }>(page, { headers: NO_STORE });
  } catch (error) {
    translateImprovementError(error);
  }
}

export const GET = withErrorHandler(handleList);
