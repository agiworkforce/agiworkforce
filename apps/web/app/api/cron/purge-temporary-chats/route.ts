import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { runAdsRetention, type AdsRetentionResult } from '@/lib/ads/retention';
import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { getNeonDb } from '@/lib/server/neon-db';
import { countHeldRows, legalHoldExclusion } from '@/lib/services/legal-hold-gate';
import { purgeTemporaryChatFiles } from '@/lib/server/temporary-files';
import {
  sweepExpiredSharedSessions,
  type ExpiredShareSweepResult,
} from '@/lib/services/shared-session-revocation';

export const runtime = 'nodejs';
export const maxDuration = 300;

/**
 * Batched rather than one unbounded DELETE, and counted rather than returning
 * every id: an unbounded statement that outgrows the function timeout rolls
 * back, deletes nothing, and faces a larger set the next night. Same idiom as
 * the workspace sweep in `retention-service.ts`: small statements that do not
 * hold locks on the table serving live chat, and a loop that stops as soon as
 * a batch comes back short.
 */
const PURGE_BATCH = 500;
const MAX_BATCHES = 200;
const PURGE_BUDGET_MS = 240_000;
const RETENTION_DAYS = 30;
/** The ads sweep has its own small budget, so a chat backlog can never starve it. */
const ADS_RETENTION_BUDGET_MS = 30_000;
/**
 * Expired share links have their own budget too, for the same reason: 15 seconds
 * for each of the sweep's three steps, so no step can spend another's.
 */
const EXPIRED_SHARES_STEP_BUDGET_MS = 15_000;
const EXPIRED_SHARES_MAX_BATCHES = 20;
const SETTLED_IMAGE_JOB = `job.status = any (array['completed', 'failed', 'canceled'])
  and coalesce(job.billing_settlement_status, 'succeeded') <> 'pending'`;
const SETTLED_VIDEO_JOB = `job.status = any (array['completed', 'failed', 'outcome_unknown'])
  and coalesce(job.billing_settlement_status, 'succeeded') <> 'pending'`;

/** The Postgres SQLSTATE of a failed statement, never its message. */
function sqlStateOf(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? code : undefined;
}

type SweepStep = 'ads_retention' | 'expired_share_sweep';
type FailedStep = SweepStep | 'temporary_file_storage';

const FAILED_STEP_MESSAGES: Record<FailedStep, string> = {
  ads_retention: 'The ads retention step failed',
  expired_share_sweep: 'The expired share sweep failed',
  temporary_file_storage: 'Storage kept some temporary chat files past their retention',
};

/**
 * The sweeps that ride this job and failed, in the order they ran. The ads
 * sweep and the share sweep each carry their own failures past each other, so
 * a step either reports as failed fails it as much as a throw does.
 */
function failedSweeps(
  ads: AdsRetentionResult | null,
  expiredShares: ExpiredShareSweepResult | null,
): SweepStep[] {
  const failed: SweepStep[] = [];
  if (ads === null || ads.failures.length > 0) failed.push('ads_retention');
  if (expiredShares === null || expiredShares.failures.length > 0) {
    failed.push('expired_share_sweep');
  }
  return failed;
}

export async function GET(request: NextRequest) {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startedAtMs = Date.now();
  const db = getNeonDb();

  // Per-user ads rows age out at the same 30 days as temporary chats, so the
  // sweep rides this job instead of adding a cron. It runs first, in its own
  // failure handling, and no ads switch gates it: data still ages out after a
  // kill. A failure here never stops the chat purge below, and the reverse.
  // A failed sweep still fails the run once the purge below has finished.
  const ads = await runAdsRetention(db, { budgetMs: ADS_RETENTION_BUDGET_MS }).catch(
    (error: unknown): AdsRetentionResult | null => {
      logger.error(
        {
          event: 'ads_retention_failed',
          errorKind: error instanceof Error ? error.name : 'unknown',
          sqlState: sqlStateOf(error),
        },
        '[ads] the ads retention step failed',
      );
      return null;
    },
  );

  // An expired share link keeps the copy of the chat it was shared with until
  // this empties it. Same isolation as the ads sweep: its own budget and its
  // own failure handling, so neither it nor the chat purge can stop the other.
  // A failed sweep still fails the run once the purge below has finished.
  const expiredShares = await sweepExpiredSharedSessions(db, {
    maxBatches: EXPIRED_SHARES_MAX_BATCHES,
    stepBudgetMs: EXPIRED_SHARES_STEP_BUDGET_MS,
  }).catch((error: unknown): ExpiredShareSweepResult | null => {
    logger.error(
      {
        event: 'expired_share_sweep_failed',
        errorKind: error instanceof Error ? error.name : 'unknown',
        sqlState: sqlStateOf(error),
      },
      '[share] the expired share sweep failed',
    );
    return null;
  });
  if (expiredShares?.remaining) {
    logger.warn(
      { event: 'expired_share_sweep_backlog', ...expiredShares },
      '[share] the expired share sweep hit its per-run ceiling; the next run continues',
    );
  }

  let purged = 0;
  let remaining = false;
  let attachmentObjectsFailed = 0;

  // A legal hold beats the temporary-chat promise: a held chat survives its
  // window and goes on the first run after the hold is released.
  // Ending one makes it due at once: it is never listed again, so nothing waits
  // for the rest of the window.
  const chatDue = `candidate.is_temporary = true
          and (candidate.created_at < now() - make_interval(days => $1)
               or candidate.deleted_at is not null)`;

  try {
    // The files go first: one finds its ended chat by the link that goes with the chat.
    let attachmentsRetired = 0;
    let heldAttachments = 0;
    for (let batch = 0; batch < MAX_BATCHES; batch++) {
      if (Date.now() - startedAtMs > PURGE_BUDGET_MS) {
        remaining = true;
        break;
      }
      const attachments = await purgeTemporaryChatFiles(db, { batchSize: PURGE_BATCH });
      attachmentsRetired += attachments.purged;
      heldAttachments = attachments.heldFromPurge;
      attachmentObjectsFailed += attachments.objectsFailed;
      if (attachments.objectsFailed > 0) {
        logger.warn(
          { objectsFailed: attachments.objectsFailed },
          'Temporary chat attachments kept their rows because storage still holds the bytes',
        );
      }
      if (!attachments.remaining) break;
      if (attachments.purged === 0) {
        remaining = true;
        break;
      }
      if (batch === MAX_BATCHES - 1) remaining = true;
    }

    const heldChats = await countHeldRows(db, 'conversation', {
      table: 'web_conversations',
      alias: 'candidate',
      where: chatDue,
      params: [RETENTION_DAYS],
    });
    const chatExclusion = legalHoldExclusion('conversation', {
      alias: 'candidate',
      nextParamIndex: 3,
    });
    const fileExclusion = legalHoldExclusion('file', {
      alias: 'file',
      nextParamIndex: 3 + chatExclusion.params.length,
    });
    // Deleting the chat clears the link its files are found by, so an ended chat stays while one
    // is left to delete. The 30 days still win, and a file only a hold keeps is not waited for.
    const filesLeft = `candidate.created_at >= now() - make_interval(days => $1)
              and exists (select 1 from public.media_assets file
                           where file.conversation_id = candidate.id
                             and file.temporary_chat
                             and ${fileExclusion.sql})`;
    for (let batch = 0; batch < MAX_BATCHES; batch++) {
      if (Date.now() - startedAtMs > PURGE_BUDGET_MS) {
        remaining = true;
        break;
      }
      const deleted = await db.query<{ count: number }>(
        `with due as (
           select candidate.id from web_conversations candidate
            where ${chatDue}
              and ${chatExclusion.sql}
              and not (${filesLeft})
            limit $2
         ), image_jobs as (
           delete from public.image_generation_jobs job
            where job.conversation_id in (select id from due)
              and ${SETTLED_IMAGE_JOB}
         ), video_jobs as (
           delete from public.video_generation_jobs job
            where job.conversation_id in (select id from due)
              and ${SETTLED_VIDEO_JOB}
         ), expired as (
           delete from web_conversations
            where id in (select id from due)
            returning id
         )
         select count(*)::int as count from expired`,
        [RETENTION_DAYS, PURGE_BATCH, ...chatExclusion.params, ...fileExclusion.params],
      );
      const count = deleted[0]?.count ?? 0;
      purged += count;
      if (count < PURGE_BATCH) break;
      if (batch === MAX_BATCHES - 1) remaining = true;
    }

    // A job still settling when its chat went loses the conversation link, so
    // it is found by its own mark and clock once it has settled.
    const orphanedJobs = await db.query<{ count: number }>(
      `with image_jobs as (
         delete from public.image_generation_jobs job
          where job.conversation_id is null
            and job.temporary_chat
            and job.created_at < now() - make_interval(days => $1)
            and ${SETTLED_IMAGE_JOB}
          returning 1
       ), video_jobs as (
         delete from public.video_generation_jobs job
          where job.conversation_id is null
            and job.temporary_chat
            and job.created_at < now() - make_interval(days => $1)
            and ${SETTLED_VIDEO_JOB}
          returning 1
       )
       select ((select count(*) from image_jobs) + (select count(*) from video_jobs))::int as count`,
      [RETENTION_DAYS],
    );
    const jobsPurged = orphanedJobs[0]?.count ?? 0;

    if (remaining) {
      logger.warn(
        { purged },
        'Temporary chat purge hit its per-run ceiling · a backlog remains past the retention cutoff',
      );
    }
    // Counted, never named: whose chats they are is not for a log.
    logger.info(
      {
        purged,
        jobsPurged,
        attachmentsRetired,
        attachmentObjectsFailed,
        remaining,
        heldChats,
        heldAttachments,
      },
      heldChats + heldAttachments > 0
        ? 'Purged expired temporary chats; some were preserved by an active legal hold and will be purged once it is released'
        : 'Purged expired temporary chat conversations',
    );

    const summary = {
      purged,
      jobsPurged,
      attachmentsRetired,
      attachmentObjectsFailed,
      heldChats,
      heldAttachments,
      remaining,
      ads,
      expiredShares,
    };
    // The chat purge ran, but a step of it or a sweep that rides this job did
    // not: the run answers as failed so the scheduler records it, and says
    // what did happen.
    const failedSteps: FailedStep[] = [
      ...(attachmentObjectsFailed > 0 ? (['temporary_file_storage'] as const) : []),
      ...failedSweeps(ads, expiredShares),
    ];
    if (failedSteps.length > 0) {
      return NextResponse.json(
        {
          error: failedSteps.map((step) => FAILED_STEP_MESSAGES[step]).join('; '),
          failedSteps,
          ...summary,
        },
        { status: 500 },
      );
    }
    return NextResponse.json({ message: 'Temporary chat purge completed', ...summary });
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error), purged },
      'Temporary chat purge cron job failed; held rows were never candidates',
    );
    const failedSteps = [
      'temporary_chat_purge',
      ...(attachmentObjectsFailed > 0 ? ['temporary_file_storage'] : []),
      ...failedSweeps(ads, expiredShares),
    ];
    return NextResponse.json(
      { error: 'Internal server error', failedSteps, attachmentObjectsFailed, ads, expiredShares },
      { status: 500 },
    );
  }
}
