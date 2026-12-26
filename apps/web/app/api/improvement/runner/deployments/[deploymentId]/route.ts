import 'server-only';

import { RunnerDeploymentResultSchema } from '@agiworkforce/cloud-contracts/improvement';
import type { NextRequest } from 'next/server';

import { withErrorHandler } from '@/lib/error-handler';
import { finishDeployment } from '@/lib/improvement/delivery';
import { assertRunner, limitRunner, readRunnerBody } from '@/lib/improvement/runner-auth';
import { getNeonDb } from '@/lib/server/neon-db';

import { runnerAnswer, runnerIdFrom, translateRunnerError } from '../../runner-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type DeploymentContext = { params: Promise<{ deploymentId: string }> };

async function handleResult(request: NextRequest, context: DeploymentContext) {
  assertRunner(request);
  const deploymentId = runnerIdFrom((await context.params).deploymentId);
  const limited = await limitRunner(request, `deployment:${deploymentId}`);
  if (limited) return limited;
  const body = await readRunnerBody(request, RunnerDeploymentResultSchema);
  try {
    return runnerAnswer(await finishDeployment(getNeonDb(), deploymentId, body));
  } catch (error) {
    translateRunnerError(error);
  }
}

export const POST = withErrorHandler(handleResult);
