import 'server-only';

import { ImprovementReportChangeSchema } from '@agiworkforce/cloud-contracts/improvement';
import { NextResponse, type NextRequest } from 'next/server';

import { actorHolds, auditStaffChange, field, guardFirst } from '@/app/api/admin/staff-actor';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { changeReport } from '@/lib/improvement/console/report-changes';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';

import { NO_STORE, idFrom, translateImprovementError } from '../../improvement-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ReportContext = { params: Promise<{ reportId: string }> };

async function handleChange(request: NextRequest, context: ReportContext) {
  const auth = await guardFirst(request, () =>
    requireStaffCapability(request, 'improvement.triage'),
  );
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;
  const reportId = idFrom((await context.params).reportId, 'No such report.');
  const change = await readValidatedJsonBody(
    request,
    ImprovementReportChangeSchema,
    'That change is not valid.',
  );

  try {
    const result = await getNeonDb().transaction(async (tx) => {
      const outcome = await changeReport(tx, {
        reportId,
        change,
        actorUserId: auth.userId,
        holds: (capability) => actorHolds(auth, capability),
      });
      await auditStaffChange(
        auth,
        request,
        {
          action: `improvement_report_${change.action}`,
          resourceType: 'improvement_report',
          resourceId: reportId,
          before: Object.entries(outcome.before).map(([name, value]) => field(name, value)),
          after: Object.entries(outcome.after).map(([name, value]) => field(name, value)),
          severity: 'medium',
        },
        { db: tx },
      );
      return outcome.after;
    });
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    translateImprovementError(error);
  }
}

export const PATCH = withErrorHandler(handleChange);
