import 'server-only';

import { RunnerStepRequestSchema } from '@agiworkforce/cloud-contracts/improvement';
import type { NextRequest } from 'next/server';

import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { assertRunner, limitRunner, readRunnerBody } from '@/lib/improvement/runner-auth';
import { recordTaskStep } from '@/lib/improvement/tasks';
import { getNeonDb } from '@/lib/server/neon-db';

import { runnerAnswer, runnerIdFrom, translateRunnerError } from '../../../runner-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type TaskContext = { params: Promise<{ taskId: string }> };

async function handleStep(request: NextRequest, context: TaskContext) {
  assertRunner(request);
  const taskId = runnerIdFrom((await context.params).taskId);
  const limited = await limitRunner(request, `task:${taskId}`);
  if (limited) return limited;
  const body = await readRunnerBody(request, RunnerStepRequestSchema);
  try {
    const answer = await recordTaskStep(getNeonDb(), taskId, body);
    // A step is only stored for the runner that holds the task; a refusal says to stop.
    if (!answer.recorded) throw createError.conflict('This task is no longer yours');
    return runnerAnswer({ stop: answer.stop, reason: answer.reason });
  } catch (error) {
    translateRunnerError(error);
  }
}

export const POST = withErrorHandler(handleStep);
