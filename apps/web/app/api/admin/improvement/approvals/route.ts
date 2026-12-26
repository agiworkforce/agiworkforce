import 'server-only';

import type { ImprovementApprovalView } from '@agiworkforce/cloud-contracts/improvement';
import { NextResponse, type NextRequest } from 'next/server';

import { guardFirst } from '@/app/api/admin/staff-actor';
import { requireStaffCapability } from '@/lib/auth-guards';
import { withErrorHandler } from '@/lib/error-handler';
import { listApprovals } from '@/lib/improvement/console/approvals';
import { withRateLimit } from '@/lib/rate-limit';
import { getNeonDb } from '@/lib/server/neon-db';

import { NO_STORE, consoleViewerOf } from '../improvement-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleList(request: NextRequest) {
  const auth = await guardFirst(request, () => requireStaffCapability(request, 'improvement.read'));
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;

  const page = await listApprovals(getNeonDb(), consoleViewerOf(auth));
  return NextResponse.json<Record<'pending' | 'decided', ImprovementApprovalView[]>>(page, {
    headers: NO_STORE,
  });
}

export const GET = withErrorHandler(handleList);
