import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  buildWorkspaceAccessGateResponse,
  buildWorkspaceFeatureGateResponse,
} from '@/lib/managed-compute-gate';
import { refuseBlockedSchedulePrompt } from './prompt-secret-policy';
import { rethrowScheduleError } from './schedule-errors';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { scheduleSweepIntervalMs } from '@/lib/schedules/schedule-sweep-cadence';
import {
  assertScheduleQuota,
  lockScheduleAllowance,
  createSchedule,
  listSchedules,
  type ScheduleInput,
} from '@/lib/services/schedule-service';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import {
  MANAGED_CLOUD_SCHEDULES_DEFAULT_PAGE_SIZE,
  MANAGED_CLOUD_SCHEDULES_MAX_PAGE_SIZE,
  clampSchedulePageOffset,
  clampSchedulePageSize,
} from '@agiworkforce/cloud-contracts';
import { getPlanMaxScheduledTasks } from '@agiworkforce/types';

export const runtime = 'nodejs';

function integerQueryValue(value: string | null, fallback: number): number {
  if (value === null || !/^-?\d+$/.test(value)) return fallback;
  return Number(value);
}

async function requestObject(request: NextRequest): Promise<Record<string, unknown>> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    throw createError.validation('Invalid JSON request body');
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw createError.validation('Request body must be an object');
  }
  return value as Record<string, unknown>;
}

async function handleGetSchedules(request: NextRequest) {
  const { db, userId, surface } = await getUserScopedDb(request);

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;

  const accessGate = await buildWorkspaceAccessGateResponse(userId, request, surface ?? 'unknown');
  if (accessGate) return accessGate;

  const url = new URL(request.url);
  const limit = clampSchedulePageSize(
    integerQueryValue(url.searchParams.get('limit'), MANAGED_CLOUD_SCHEDULES_DEFAULT_PAGE_SIZE),
    MANAGED_CLOUD_SCHEDULES_DEFAULT_PAGE_SIZE,
    MANAGED_CLOUD_SCHEDULES_MAX_PAGE_SIZE,
  );
  const offset = clampSchedulePageOffset(integerQueryValue(url.searchParams.get('offset'), 0));
  const projectId = url.searchParams.get('projectId');
  const agentId = url.searchParams.get('agentId');
  if (agentId !== null && !z.string().uuid().safeParse(agentId).success) {
    throw createError.validation('agentId must be an agent id');
  }
  const schedules = await listSchedules(db, userId, { limit, offset, projectId, agentId });
  return NextResponse.json({
    schedules,
    pagination: { limit, offset },
    sweepIntervalMs: scheduleSweepIntervalMs(),
  });
}

async function handleCreateSchedule(request: NextRequest) {
  const { db, userId, surface } = await getUserScopedDb(request);

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;

  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;

  const planTier = await resolveEntitledPlanTier(db, userId);
  try {
    if (getPlanMaxScheduledTasks(planTier) === 0) {
      await assertScheduleQuota(db, userId, planTier);
    }
  } catch (error) {
    rethrowScheduleError(error);
  }

  const featureGate = await buildWorkspaceFeatureGateResponse(
    userId,
    request,
    'schedules',
    surface ?? 'unknown',
  );
  if (featureGate) return featureGate;
  const body = await requestObject(request);
  await refuseBlockedSchedulePrompt(userId, body);

  try {
    const schedule = await db.transaction(async (tx) => {
      await lockScheduleAllowance(tx, userId);
      await assertScheduleQuota(tx, userId, planTier);
      return createSchedule(tx, userId, body as unknown as ScheduleInput, {
        planTier,
      });
    });
    return NextResponse.json({ schedule }, { status: 201 });
  } catch (error) {
    rethrowScheduleError(error);
  }
}

export const GET = withErrorHandler(handleGetSchedules);
export const POST = withErrorHandler(handleCreateSchedule);
