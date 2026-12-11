import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import { requireStaffCapability } from '@/lib/auth-guards';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { readReportingWindow } from '../reporting-window';
import { actorHolds } from '../staff-actor';
import {
  isCostRollupDimension,
  readCostOperations,
  type CostOperationsReport,
  type CostRollupDimension,
  type CostRollupRow,
} from '@/lib/services/cost-rollups';

const NO_STORE = 'private, no-store';
const DEFAULT_DIMENSION: CostRollupDimension = 'capability';

function parseCount(value: string | null): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : undefined;
}

type CostRowWithoutRevenue = Omit<CostRollupRow, 'customerValueMicrousd'>;

function withoutRevenue(report: CostOperationsReport) {
  const strip = ({
    customerValueMicrousd: _revenue,
    ...row
  }: CostRollupRow): CostRowWithoutRevenue => row;
  return {
    ...report,
    rollup: {
      ...report.rollup,
      rows: report.rollup.rows.map(strip),
      totals: strip(report.rollup.totals),
    },
  };
}

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;

  const auth = await requireStaffCapability(request, 'economics.provider_cost');

  const params = request.nextUrl.searchParams;
  const { from, to } = readReportingWindow(params);
  const requested = params.get('group_by');
  const windowMinutes = parseCount(params.get('loop_window_minutes'));
  const eventThreshold = parseCount(params.get('loop_event_threshold'));

  const report = await readCostOperations({
    from,
    to,
    dimension: requested && isCostRollupDimension(requested) ? requested : DEFAULT_DIMENSION,
    ...(windowMinutes === undefined ? {} : { windowMinutes }),
    ...(eventThreshold === undefined ? {} : { eventThreshold }),
  });

  // Provider cost is this route's capability. What customers were charged is
  // revenue, which only a role that reads economics may see.
  return NextResponse.json(actorHolds(auth, 'economics.read') ? report : withoutRevenue(report), {
    headers: { 'Cache-Control': NO_STORE },
  });
}

export const GET = withErrorHandler(handleGet);
