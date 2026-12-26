import 'server-only';

import type { ImprovementIssueRow } from '@agiworkforce/cloud-contracts/improvement';
import { NextResponse, type NextRequest } from 'next/server';

import { guardFirst } from '@/app/api/admin/staff-actor';
import { requireStaffCapability } from '@/lib/auth-guards';
import { withErrorHandler } from '@/lib/error-handler';
import { IssueListQuerySchema } from '@/lib/improvement/console/contract';
import { listIssues } from '@/lib/improvement/console/issues';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedSearchParams } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';

import { NO_STORE, consoleViewerOf, translateImprovementError } from '../improvement-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleList(request: NextRequest) {
  const auth = await guardFirst(request, () => requireStaffCapability(request, 'improvement.read'));
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;
  const query = readValidatedSearchParams(
    request,
    IssueListQuerySchema,
    'That filter is not valid.',
  );

  try {
    const page = await listIssues(getNeonDb(), query, consoleViewerOf(auth));
    return NextResponse.json<{ issues: ImprovementIssueRow[] }>(page, { headers: NO_STORE });
  } catch (error) {
    translateImprovementError(error);
  }
}

export const GET = withErrorHandler(handleList);
