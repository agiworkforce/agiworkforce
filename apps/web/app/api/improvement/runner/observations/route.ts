import 'server-only';

import { RunnerObservationsRequestSchema } from '@agiworkforce/cloud-contracts/improvement';
import type { NextRequest } from 'next/server';

import { withErrorHandler } from '@/lib/error-handler';
import { applyObservations } from '@/lib/improvement/delivery';
import {
  RUNNER_RESULT_MAX_BYTES,
  assertRunner,
  limitRunner,
  readRunnerBody,
} from '@/lib/improvement/runner-auth';
import { getNeonDb } from '@/lib/server/neon-db';

import { runnerAnswer } from '../runner-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleObservations(request: NextRequest) {
  assertRunner(request);
  const body = await readRunnerBody(
    request,
    RunnerObservationsRequestSchema,
    RUNNER_RESULT_MAX_BYTES,
  );
  const limited = await limitRunner(request, `runner:${body.runnerId}`);
  if (limited) return limited;
  await applyObservations(getNeonDb(), body);
  return runnerAnswer({ accepted: true });
}

export const POST = withErrorHandler(handleObservations);
