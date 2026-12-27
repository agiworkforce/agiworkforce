import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { lowPowerCronSkip } from '@/lib/server/cron-low-power';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  RETRIEVAL_DISPATCH_BATCH,
  reserveDueRetrievalDocuments,
} from '@/lib/services/retrieval-index-service';
import { dispatchRetrievalIndexWorkflows } from '@/lib/workflows/start-retrieval-index-workflow';

export const runtime = 'nodejs';
export const maxDuration = 300;

const MAX_BATCHES_PER_RUN = 10;
const SWEEP_BUDGET_MS = 240_000;
/** A started run works on after this route answers, on the pool the other jobs use too. */
const BATCH_PAUSE_MS = 20_000;

export async function GET(request: NextRequest) {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const lowPower = lowPowerCronSkip();
  if (lowPower) return lowPower;

  try {
    const deadline = Date.now() + SWEEP_BUDGET_MS;
    const report = { due: 0, started: 0, failed: 0 };
    for (let batch = 1; ; batch += 1) {
      const due = await reserveDueRetrievalDocuments(getNeonDb());
      const { started, failed } = await dispatchRetrievalIndexWorkflows(
        due.map((document) => ({
          documentId: document.id,
          userId: document.user_id,
          organizationId: document.organization_id,
        })),
      );
      report.due += due.length;
      report.started += started;
      report.failed += failed;
      if (due.length < RETRIEVAL_DISPATCH_BATCH) break;
      if (batch === MAX_BATCHES_PER_RUN || Date.now() + BATCH_PAUSE_MS >= deadline) {
        logger.warn(report, 'Retrieval index sweep stopped with documents still waiting');
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, BATCH_PAUSE_MS));
    }
    return NextResponse.json(report);
  } catch (error) {
    logger.error({ error }, 'Retrieval index sweep failed');
    return NextResponse.json({ error: 'Retrieval index sweep failed' }, { status: 500 });
  }
}
