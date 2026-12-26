import 'server-only';

import {
  RunnerWatchRequestSchema,
  type RunnerWatchResponse,
} from '@agiworkforce/cloud-contracts/improvement';
import type { NextRequest } from 'next/server';

import { withErrorHandler } from '@/lib/error-handler';
import {
  claimDeployment,
  improvementRepository,
  listWaitingForWeb,
  listWatchedFixes,
} from '@/lib/improvement/delivery';
import { assertRunner, limitRunner, readRunnerBody } from '@/lib/improvement/runner-auth';
import { recordRunnerSeen } from '@/lib/improvement/tasks';
import { getNeonDb } from '@/lib/server/neon-db';

import { runnerAnswer } from '../runner-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleWatch(request: NextRequest) {
  assertRunner(request);
  const body = await readRunnerBody(request, RunnerWatchRequestSchema);
  const limited = await limitRunner(request, `runner:${body.runnerId}`);
  if (limited) return limited;
  const db = getNeonDb();
  await recordRunnerSeen(db, body);
  const repository = improvementRepository();
  const answer: RunnerWatchResponse =
    body.deployLease === null
      ? {
          repository,
          fixes: await listWatchedFixes(db),
          waitingForWeb: await listWaitingForWeb(db),
          deployment: null,
        }
      : {
          repository,
          fixes: [],
          waitingForWeb: [],
          deployment: await claimDeployment(db, body.runnerId, body.deployLease),
        };
  return runnerAnswer(answer);
}

export const POST = withErrorHandler(handleWatch);
