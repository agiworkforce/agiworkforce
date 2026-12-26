import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { z } from 'zod';

import { getCorsHeaders, getSecurityHeaders, handleCorsPreflightRequest } from '@/lib/cors';
import { createError } from '@/lib/errors';
import { buildFlagSubject } from '@/lib/feature-flags/flag-evaluation-service';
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
  const { db, userId, organizationId } = await getUserScopedDb(request);
  return {
    db,
    userId,
    organizationId: organizationId ?? null,
    access: () =>
      readCouncilAccess({
        db,
        userId,
        organizationId: organizationId ?? null,
        subject: (plan) =>
          buildFlagSubject(request, {
            userId,
            workspaceId: organizationId ?? null,
            role: null,
            plan,
            surface: resolveProductAnalyticsSurface(request),
          }),
      }),
  };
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
