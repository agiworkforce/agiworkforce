import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import type { ReportedProblem } from '@agiworkforce/cloud-contracts/improvement';
import { z } from 'zod';

import { getClerkAuthUser } from '@/lib/api-auth';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import {
  FixNotReleasedError,
  listReportedProblems,
  ReportedProblemMovedError,
  reportStillHappens,
  ReportedProblemNotFoundError,
} from '@/lib/improvement/reporter';
import { withRateLimit } from '@/lib/rate-limit';
import { getNeonDb } from '@/lib/server/neon-db';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ reportId: string }> };

const ReportIdSchema = z.string().uuid();

/** The person who reported a problem says the released fix did not help them. Answers its new status. */
async function handleStillHappens(request: NextRequest, context: RouteContext) {
  const { userId } = await getClerkAuthUser(request);
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  const limited = await withRateLimit(request, 'support-tickets-write', `user:${userId}`);
  if (limited) return limited;

  const reportId = ReportIdSchema.safeParse((await context.params).reportId);
  if (!reportId.success) throw createError.notFound('No such report');
  try {
    await getNeonDb().transaction((tx) =>
      reportStillHappens(tx, { reportId: reportId.data, userId }),
    );
  } catch (error) {
    if (error instanceof ReportedProblemNotFoundError) throw createError.notFound('No such report');
    if (error instanceof FixNotReleasedError) {
      throw createError
        .conflict('No fix for this has been released yet, so it is still being worked on.')
        .asUserSafe();
    }
    if (error instanceof ReportedProblemMovedError) {
      throw createError
        .conflict('This report changed while you were sending. Try again.')
        .asUserSafe();
    }
    throw error;
  }
  const problem: ReportedProblem | null =
    (await listReportedProblems(getNeonDb(), userId)).find(
      (reported) => reported.reportId === reportId.data,
    ) ?? null;
  return NextResponse.json({ problem }, { headers: { 'cache-control': 'no-store' } });
}

export const POST = withErrorHandler(handleStillHappens);
