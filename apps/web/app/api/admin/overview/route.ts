import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import {
  OVERVIEW_DAYS_PARAM,
  OVERVIEW_SECTION_PARAM,
} from '@agiworkforce/cloud-contracts/staff-console';

import { requireStaffCapability } from '@/lib/auth-guards';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { readOverviewStats } from '@/features/admin/services/overview-stats';
import {
  isOverviewSection,
  planOverview,
  sectionsOf,
} from '@/features/admin/services/overview-stats-plan';

import { actorHolds, actorRoleOf, guardFirst } from '../staff-actor';

const NO_STORE = 'private, no-store';

function requestedDays(value: string | null): number | null {
  if (value === null || !/^\d{1,3}$/.test(value)) return null;
  return Number(value);
}

/**
 * Aggregate statistics for the staff overview: who uses the product, what they use,
 * what it earns and costs, and what is broken. The route admits every role that has an
 * overview and narrows the answer to the slices the role holds, so what a role may not
 * read is never queried. A section named in the request that the role holds nothing
 * for answers 404, as a route that is not there does. Nothing here names an account.
 */
async function handleGet(request: NextRequest): Promise<NextResponse> {
  const auth = await guardFirst(request, () => requireStaffCapability(request, 'overview.view'));
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited as NextResponse;

  const params = request.nextUrl.searchParams;
  const plan = planOverview(
    (capability) => actorHolds(auth, capability),
    auth.staff.kind === 'platform_admin',
  );
  const opened = sectionsOf(plan);

  const named = params.get(OVERVIEW_SECTION_PARAM);
  if (named !== null && (!isOverviewSection(named) || !opened.includes(named))) {
    throw createError.notFound('Not found.');
  }
  const sections = named === null ? opened : opened.filter((section) => section === named);

  const stats = await readOverviewStats(
    plan,
    sections,
    requestedDays(params.get(OVERVIEW_DAYS_PARAM)),
  );
  return NextResponse.json(
    { viewer: { role: actorRoleOf(auth) }, ...stats },
    { headers: { 'Cache-Control': NO_STORE } },
  );
}

export const GET = withErrorHandler(handleGet);
