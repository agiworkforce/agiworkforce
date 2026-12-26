import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { z } from 'zod';

import { checkTermsStanding } from '@/app/api/llm/v1/chat/completions/lib/auth-gate';
import { getCorsHeaders, getSecurityHeaders, handleCorsPreflightRequest } from '@/lib/cors';
import { createError } from '@/lib/errors';
import { buildFlagSubject } from '@/lib/feature-flags/flag-evaluation-service';
import { buildAdultEligibilityGateResponse } from '@/lib/server/adult-eligibility-gate';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { resolveProductAnalyticsSurface } from '@/lib/server/product-analytics';

import { readCouncilAccess, type CouncilAccess } from './access';
import type { CouncilState } from './state';
import { loadCouncil, type CouncilKey } from './store';

/** What the council’s routes share: who is asking, whether they may, and which council. */

export interface CouncilCaller {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  access: () => Promise<CouncilAccess>;
}

export async function councilCaller(request: NextRequest): Promise<CouncilCaller> {
  const { db, userId, organizationId, surface } = await getUserScopedDb(request);
  return {
    db,
    userId,
    organizationId: organizationId ?? null,
    access: () =>
      readCouncilAccess({
        db,
        userId,
        organizationId: organizationId ?? null,
        asked: {
          request,
          surface: surface ?? 'unknown',
          subject: (plan) =>
            buildFlagSubject(request, {
              userId,
              workspaceId: organizationId ?? null,
              role: null,
              plan,
              surface: resolveProductAnalyticsSurface(request),
            }),
        },
      }),
  };
}

/** What every route that starts work in the cloud asks of the account first: its age and the terms. */
export async function refuseUnconfirmedAccount(
  request: NextRequest,
  userId: string,
): Promise<NextResponse | null> {
  const headers = { ...getCorsHeaders(request), ...getSecurityHeaders() };
  const age = await buildAdultEligibilityGateResponse({
    userId,
    request,
    headers,
    gate: 'council',
  });
  if (age) return age;
  const terms = await checkTermsStanding(request, userId);
  return 'refusal' in terms ? terms.refusal : null;
}

/** Before migration 0489 there is no table to read or write. Null once there is. */
export async function refuseUnreleased(
  request: NextRequest,
  caller: CouncilCaller,
): Promise<NextResponse | null> {
  const access = await caller.access();
  return !access.allowed && access.reason === 'not_released'
    ? councilRefusal(request, access)
    : null;
}

export function councilRefusal(
  request: NextRequest,
  access: Extract<CouncilAccess, { allowed: false }>,
): NextResponse {
  return councilJson(
    request,
    {
      error: {
        message: access.message,
        type: 'invalid_request_error',
        code: access.code,
        ...(access.requiredPlans
          ? { current_plan: access.planTier, required_plans: access.requiredPlans }
          : {}),
      },
    },
    access.status,
  );
}

export function councilJson(request: NextRequest, body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      ...getCorsHeaders(request),
      ...getSecurityHeaders(),
    },
  });
}

export function councilPreflight(request: NextRequest): NextResponse {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: getSecurityHeaders() })
  );
}

const IdSchema = z.string().uuid();

export function councilId(value: string, message = 'Council not found'): string {
  const parsed = IdSchema.safeParse(value);
  if (!parsed.success) throw createError.notFound(message);
  return parsed.data;
}

export async function requireCouncil(
  caller: Pick<CouncilCaller, 'db' | 'userId' | 'organizationId'>,
  runId: string,
): Promise<{ key: CouncilKey; state: CouncilState }> {
  const key = {
    runId: councilId(runId),
    userId: caller.userId,
    organizationId: caller.organizationId,
  };
  const state = await loadCouncil(caller.db, key);
  if (!state) throw createError.notFound('Council not found');
  return { key, state };
}
