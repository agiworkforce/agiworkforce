import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  ScheduleConflictError,
  ScheduleNotFoundError,
  ScheduleValidationError,
  createManualScheduleRun,
  listScheduleRuns,
  processClaimedScheduleRun,
} from '@/lib/services/schedule-service';
import { SCHEDULED_RUN_BUDGET_MS, SCHEDULED_RUN_LEASE_SECONDS } from '@/lib/deadline-policy';
import { executeScheduledAgent } from '@/lib/services/scheduled-agent-executor';
import {
  MANAGED_CLOUD_SCHEDULE_RUNS_DEFAULT_PAGE_SIZE,
  MANAGED_CLOUD_SCHEDULE_RUNS_MAX_PAGE_SIZE,
  clampSchedulePageOffset,
  clampSchedulePageSize,
} from '@agiworkforce/cloud-contracts';

export const runtime = 'nodejs';
export const maxDuration = 300;

type RouteContext = { params: Promise<{ id: string }> };

function integerQueryValue(value: string | null, fallback: number): number {
  if (value === null || !/^-?\d+$/.test(value)) return fallback;
  return Number(value);
}

function rethrowScheduleError(error: unknown): never {
  if (error instanceof ScheduleValidationError) throw createError.validation(error.message);
  if (error instanceof ScheduleNotFoundError) throw createError.notFound('Schedule not found');
  if (error instanceof ScheduleConflictError) throw createError.conflict(error.message);
  throw error;
}

async function handleGetRuns(request: NextRequest, context: RouteContext) {
  const { db, userId } = await getUserScopedDb(request);

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;

  const { id: taskId } = await context.params;
  const url = new URL(request.url);
  const limit = clampSchedulePageSize(
    integerQueryValue(url.searchParams.get('limit'), MANAGED_CLOUD_SCHEDULE_RUNS_DEFAULT_PAGE_SIZE),
    MANAGED_CLOUD_SCHEDULE_RUNS_DEFAULT_PAGE_SIZE,
    MANAGED_CLOUD_SCHEDULE_RUNS_MAX_PAGE_SIZE,
  );
  const offset = clampSchedulePageOffset(integerQueryValue(url.searchParams.get('offset'), 0));

  try {
    const runs = await listScheduleRuns(db, userId, taskId, { limit, offset });
    return NextResponse.json({ runs, pagination: { limit, offset } });
  } catch (error) {
    rethrowScheduleError(error);
  }
}

async function handleTriggerRun(request: NextRequest, context: RouteContext) {
  const { db, userId } = await getUserScopedDb(request);

  const rateLimitResponse = await withRateLimit(request, 'llm-completion', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;

  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;

  const idempotencyKey = request.headers.get('idempotency-key')?.trim() ?? '';
  if (!idempotencyKey) {
    throw createError.validation('Idempotency-Key header is required');
  }
  const { id: taskId } = await context.params;

  try {
    const manual = await createManualScheduleRun(db, {
      userId,
      taskId,
      idempotencyKey,
      leaseSeconds: SCHEDULED_RUN_LEASE_SECONDS,
    });
    if (manual.replay) {
      if (manual.run.status === 'running') {
        throw new ScheduleConflictError('This manual run is already in progress');
      }
      return NextResponse.json({ run: manual.run, replay: true });
    }

    // The request's signal stays out: closing the page must not stop a run that may have acted.
    const run = await processClaimedScheduleRun(db, manual.claim, executeScheduledAgent, {
      timeoutMs: SCHEDULED_RUN_BUDGET_MS,
    });
    return NextResponse.json({ run, replay: false }, { status: 201 });
  } catch (error) {
    rethrowScheduleError(error);
  }
}

export const GET = withErrorHandler(handleGetRuns);
export const POST = withErrorHandler(handleTriggerRun);
