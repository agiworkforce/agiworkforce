import 'server-only';

import { RunnerClaimRequestSchema } from '@agiworkforce/cloud-contracts/improvement';
import type { NextRequest } from 'next/server';

import { withErrorHandler } from '@/lib/error-handler';
import { assertRunner, limitRunner, readRunnerBody } from '@/lib/improvement/runner-auth';
import { claimTask } from '@/lib/improvement/tasks';
import { getNeonDb } from '@/lib/server/neon-db';

import { runnerAnswer } from '../runner-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleClaim(request: NextRequest) {
  assertRunner(request);
  const body = await readRunnerBody(request, RunnerClaimRequestSchema);
  const limited = await limitRunner(request, `runner:${body.runnerId}`);
  if (limited) return limited;
  return runnerAnswer({ task: await claimTask(getNeonDb(), body) });
}

export const POST = withErrorHandler(handleClaim);
