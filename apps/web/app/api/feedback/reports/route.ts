import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import type { ReportedProblem } from '@agiworkforce/cloud-contracts/improvement';

import { getClerkAuthUser } from '@/lib/api-auth';
import { withErrorHandler } from '@/lib/error-handler';
import { listReportedProblems } from '@/lib/improvement/reporter';
import { withRateLimit } from '@/lib/rate-limit';
import { getNeonDb } from '@/lib/server/neon-db';

export const runtime = 'nodejs';

/** What the signed-in person reported and where each stands: their own reports, nobody else's. */
async function handleList(request: NextRequest) {
  const { userId } = await getClerkAuthUser(request);
  const limited = await withRateLimit(request, 'support-tickets-read', `user:${userId}`);
  if (limited) return limited;

  const problems: ReportedProblem[] = await listReportedProblems(getNeonDb(), userId);
  return NextResponse.json({ problems }, { headers: { 'cache-control': 'no-store' } });
}

export const GET = withErrorHandler(handleList);
