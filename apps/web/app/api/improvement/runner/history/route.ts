import 'server-only';

import { RunnerHistoryRequestSchema } from '@agiworkforce/cloud-contracts/improvement';
import type { NextRequest } from 'next/server';

import { withErrorHandler } from '@/lib/error-handler';
import { storeHistory } from '@/lib/improvement/delivery';
import {
  RUNNER_HISTORY_MAX_BYTES,
  assertRunner,
  limitRunner,
  readRunnerBody,
} from '@/lib/improvement/runner-auth';
import { getNeonDb } from '@/lib/server/neon-db';

import { runnerAnswer } from '../runner-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleHistory(request: NextRequest) {
  assertRunner(request);
  const body = await readRunnerBody(request, RunnerHistoryRequestSchema, RUNNER_HISTORY_MAX_BYTES);
  const limited = await limitRunner(request, `runner:${body.runnerId}`);
  if (limited) return limited;
  return runnerAnswer(await storeHistory(getNeonDb(), body.entries));
}

export const POST = withErrorHandler(handleHistory);
