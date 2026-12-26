import 'server-only';

import { RunnerFinishRequestSchema } from '@agiworkforce/cloud-contracts/improvement';
import type { NextRequest } from 'next/server';

import { withErrorHandler } from '@/lib/error-handler';
import {
  RUNNER_RESULT_MAX_BYTES,
  assertRunner,
  limitRunner,
  readRunnerBody,
} from '@/lib/improvement/runner-auth';
import { finishTask } from '@/lib/improvement/tasks';
import { getNeonDb } from '@/lib/server/neon-db';

import { runnerAnswer, runnerIdFrom, translateRunnerError } from '../../../runner-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type TaskContext = { params: Promise<{ taskId: string }> };

async function handleFinish(request: NextRequest, context: TaskContext) {
  assertRunner(request);
  const taskId = runnerIdFrom((await context.params).taskId);
  const limited = await limitRunner(request, `task:${taskId}`);
  if (limited) return limited;
  const body = await readRunnerBody(request, RunnerFinishRequestSchema, RUNNER_RESULT_MAX_BYTES);
  try {
    return runnerAnswer(await finishTask(getNeonDb(), taskId, body));
  } catch (error) {
    translateRunnerError(error);
  }
}

export const POST = withErrorHandler(handleFinish);
