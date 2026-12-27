import 'server-only';

import type { ImprovementOverview } from '@agiworkforce/cloud-contracts/improvement';
import { NextResponse, type NextRequest } from 'next/server';

import { guardFirst } from '@/app/api/admin/staff-actor';
import { requireStaffCapability } from '@/lib/auth-guards';
import { withErrorHandler } from '@/lib/error-handler';
import { readOverview } from '@/lib/improvement/console/overview';
import { withRateLimit } from '@/lib/rate-limit';
import { getNeonDb } from '@/lib/server/neon-db';

import { NO_STORE, consoleViewerOf } from './improvement-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleRead(request: NextRequest) {
  const auth = await guardFirst(request, () => requireStaffCapability(request, 'improvement.read'));
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;

  return NextResponse.json<ImprovementOverview>(
    await readOverview(getNeonDb(), consoleViewerOf(auth)),
    {
      headers: NO_STORE,
    },
  );
}

export const GET = withErrorHandler(handleRead);
