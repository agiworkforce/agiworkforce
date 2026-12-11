import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { isDbUnavailableError } from '@/lib/db-error';
import { createError, isAppError, type AppError } from '@/lib/errors';
import { requireStaffCapability } from '@/lib/auth-guards';
import { actorHolds } from '../staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import {
  getObservabilityBreakdown,
  resolveObservabilityWindow,
  type ObservabilityDimension,
} from '@/lib/services/route-cache-observability-service';

const DIMENSIONS: ObservabilityDimension[] = ['route', 'model', 'user', 'tenant'];
const DEFAULT_DIMENSION: ObservabilityDimension = 'route';

function errorResponse(err: AppError): NextResponse {
  return NextResponse.json(
    { error: { code: err.code, message: err.message } },
    { status: err.statusCode },
  );
}

function parseDimension(value: string | null): ObservabilityDimension {
  return DIMENSIONS.includes(value as ObservabilityDimension)
    ? (value as ObservabilityDimension)
    : DEFAULT_DIMENSION;
}

function withoutRetailValue<T extends { retailCostCents: number }>(
  row: T,
): Omit<T, 'retailCostCents' | 'retailCoverage' | 'valueMultiplier'> {
  const {
    retailCostCents: _retail,
    retailCoverage: _coverage,
    valueMultiplier: _value,
    ...rest
  } = row as T & { retailCoverage?: unknown; valueMultiplier?: unknown };
  return rest as Omit<T, 'retailCostCents' | 'retailCoverage' | 'valueMultiplier'>;
}

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const limited = await withRateLimit(request, 'admin-operator');
  if (limited) return limited;

  try {
    const auth = await requireStaffCapability(request, 'health.read');

    const { searchParams } = new URL(request.url);
    const dimension = parseDimension(searchParams.get('dimension'));
    // A row per account or per tenant names customers next to their provider cost.
    // No staff role holds a capability that covers both, so those rows are the CEO's.
    if ((dimension === 'user' || dimension === 'tenant') && auth.staff.kind !== 'platform_admin') {
      throw createError.forbidden('Rows for one account or tenant are for the CEO.').asUserSafe();
    }
    const { from, to } = resolveObservabilityWindow(
      searchParams.get('from'),
      searchParams.get('to'),
    );

    const rows = await getObservabilityBreakdown(dimension, from, to);

    return NextResponse.json({
      dimension,
      from: from.toISOString(),
      to: to.toISOString(),
      // Retail value and its multiple are revenue, which only a role that reads economics may see.
      rows: actorHolds(auth, 'economics.read') ? rows : rows.map(withoutRetailValue),
    });
  } catch (error) {
    if (isAppError(error)) return errorResponse(error);
    logger.error({ error }, 'Route and cache observability read failed');
    if (isDbUnavailableError(error)) {
      return errorResponse(createError.serviceUnavailable('Database temporarily unavailable'));
    }
    return errorResponse(createError.internal());
  }
}

export const GET = withErrorHandler(handleGet);
