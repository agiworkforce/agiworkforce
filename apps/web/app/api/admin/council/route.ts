import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type { AdminCouncilReply } from '@agiworkforce/cloud-contracts/staff-console';

import { readCouncilReport } from '@/features/admin/services/council-metrics';
import { requireStaffCapability } from '@/lib/auth-guards';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { readReportingWindow } from '../reporting-window';
import { actorHolds } from '../staff-actor';

const NO_STORE = 'private, no-store';

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;

  const auth = await requireStaffCapability(request, 'health.read');

  const { from, to } = readReportingWindow(request.nextUrl.searchParams);
  const report = await readCouncilReport({ from, to });
  return NextResponse.json(report.available ? withinCapabilities(report, auth) : report, {
    headers: { 'Cache-Control': NO_STORE },
  });
}

// Provider cost is one capability. What customers were charged is revenue, which only a
// role that reads economics may see, here as on the cost operations route.
function withinCapabilities(
  { cost, charges, ...report }: Extract<AdminCouncilReply, { available: true }>,
  auth: Parameters<typeof actorHolds>[0],
): AdminCouncilReply {
  return {
    ...report,
    ...(cost && actorHolds(auth, 'economics.provider_cost') ? { cost } : {}),
    ...(charges && actorHolds(auth, 'economics.read') ? { charges } : {}),
  };
}

export const GET = withErrorHandler(handleGet);
