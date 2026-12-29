import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { enqueueJob } from '@/lib/jobs/job-service';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { ErasureLedgerMissingError, syncErasureLedger } from '@/lib/server/erasure-tombstones';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  sweepExpiredMcpDiscoveryCache,
  sweepExpiredMcpResponseCache,
} from '@/lib/connectors/mcp-runtime-cache';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_ACCOUNTS_PER_RUN = 100;

const MAX_TOMBSTONE_SWEEPS_PER_RUN = 5;

const TOMBSTONE_RESWEEP_INTERVAL = '30 days';

/**
 * Least-recently-attempted account first.
 *
 * A failed erasure leaves `deletion_scheduled_for` where it was, deliberately,
 * because moving it would re-open the user's cancellation window on an account
 * whose data is already partly gone. Ordered by that column alone, a few
 * accounts that cannot be erased (a legal hold, an identity that will not
 * delete) would hold the head of the queue for good. `erasure_tombstones.last_swept_at` is stamped by
 * `openErasureTombstone` on every attempt, succeeded or not, its own schema
 * calls it "the round-robin cursor", so it rotates the queue without touching
 * the user-facing schedule. Never-attempted accounts have no tombstone and sort
 * first.
 *
 * An account whose erasure job for the current schedule already exists, in any
 * state, is left out: the queue returns that job instead of a new one, so
 * listing the account again would only spend the batch on work that cannot
 * progress. A dead job re-qualifies the account once the queue prunes it. The
 * tombstone is created only after billing cleanup, so a failing billing stage
 * never advances the cursor above.
 */
const DUE_ACCOUNTS = `
  select profile.id, profile.deletion_scheduled_for
    from public.profiles as profile
    left join public.erasure_tombstones as tombstone on tombstone.user_id = profile.id
   where profile.deletion_scheduled_for is not null
     and profile.deletion_scheduled_for <= now()
     and not exists (
       select 1
         from public.background_jobs as erasure_job
        where erasure_job.kind = 'data-deletion.scheduled-account-erasure'
          and erasure_job.payload->>'mode' = 'scheduled'
          and erasure_job.payload->>'subjectUserId' = profile.id
          and erasure_job.created_at >= profile.deletion_scheduled_for
     )
   order by tombstone.last_swept_at asc nulls first, profile.deletion_scheduled_for asc
   limit ${MAX_ACCOUNTS_PER_RUN}
`;

interface DueAccount {
  id: string;
  deletion_scheduled_for: string | Date | null;
}

function scheduleStamp(value: string | Date | null): string {
  if (!value) return 'unscheduled';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : 'unscheduled';
}

/**
 * Queues the erasure of every account whose deletion is due, and the re-erasure
 * of every tombstoned subject whose rows came back.
 *
 * The sweep only decides what is due; the erasure itself runs as a background
 * job so a subject whose deletion fails is retried with backoff and ends
 * up in the dead-letter list with the stage that refused, instead of silently
 * holding the head of a fixed per-run budget.
 */
export async function GET(request: NextRequest) {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getNeonDb();
  const connectorCacheRowsExpired =
    (await sweepExpiredMcpResponseCache()) + (await sweepExpiredMcpDiscoveryCache());

  let due: DueAccount[];
  try {
    due = await db.query<DueAccount>(DUE_ACCOUNTS, []);
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Deleted account purge cron job failed to list due accounts',
    );
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }

  let queued = 0;
  let alreadyQueued = 0;
  let failed = 0;
  const handled = new Set<string>();

  for (const account of due.slice(0, MAX_ACCOUNTS_PER_RUN)) {
    handled.add(account.id);
    try {
      const job = await enqueueJob(db, {
        kind: 'data-deletion.scheduled-account-erasure',
        idempotencyKey: `account-erasure:${account.id}:${scheduleStamp(account.deletion_scheduled_for)}`,
        payload: { subjectUserId: account.id, mode: 'scheduled' },
      });
      if (job.created) queued += 1;
      else alreadyQueued += 1;
    } catch (error) {
      failed += 1;
      logger.error(
        { userId: account.id, error: error instanceof Error ? error.message : String(error) },
        'Scheduled account erasure could not be queued',
      );
    }
  }

  let tombstones: Array<{ user_id: string; profile_present: boolean }>;
  try {
    tombstones = await db.query<{ user_id: string; profile_present: boolean }>(
      `
        select tombstone.user_id,
               (profile.id is not null) as profile_present
          from public.erasure_tombstones as tombstone
          left join public.profiles as profile on profile.id = tombstone.user_id
         where profile.id is not null
            or tombstone.erased_at is null
            or tombstone.last_swept_at < now() - interval '${TOMBSTONE_RESWEEP_INTERVAL}'
         order by (profile.id is not null) desc,
                  (tombstone.erased_at is null) desc,
                  tombstone.last_swept_at asc
         limit ${MAX_TOMBSTONE_SWEEPS_PER_RUN}
      `,
      [],
    );
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Deleted account purge cron job failed to list erasure tombstones',
    );
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }

  const resweepBucket = new Date().toISOString().slice(0, 10);
  let resweepsQueued = 0;
  let resurrected = 0;

  for (const { user_id: userId, profile_present: profilePresent } of tombstones) {
    if (handled.has(userId)) continue;
    if (profilePresent) resurrected += 1;
    try {
      const job = await enqueueJob(db, {
        kind: 'data-deletion.scheduled-account-erasure',
        idempotencyKey: `account-reerasure:${userId}:${resweepBucket}`,
        payload: { subjectUserId: userId, mode: 'resweep' },
      });
      if (job.created) resweepsQueued += 1;
    } catch (error) {
      failed += 1;
      logger.error(
        { userId, error: error instanceof Error ? error.message : String(error) },
        'Tombstoned account re-erasure could not be queued',
      );
    }
  }

  let erasureListMissing = false;
  let erasureLedger: Awaited<ReturnType<typeof syncErasureLedger>> | null = null;
  try {
    erasureLedger = await syncErasureLedger(db);
  } catch (error) {
    failed += 1;
    erasureListMissing = error instanceof ErasureLedgerMissingError;
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Erasure ledger could not be synced after the purge sweep',
    );
  }

  return NextResponse.json(
    {
      message: 'Deleted account erasures queued',
      candidates: due.length,
      queued,
      alreadyQueued,
      failed,
      deferred: Math.max(0, due.length - MAX_ACCOUNTS_PER_RUN),
      tombstoneCandidates: tombstones.length,
      resurrected,
      resweepsQueued,
      connectorCacheRowsExpired,
      erasureLedger,
      erasureListMissing,
    },
    // Accounts erased before a restore may be back, and this run could not look for them.
    { status: erasureListMissing ? 500 : 200 },
  );
}
