import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { objectKeyFromStorageUri } from '@/lib/server/object-storage';
import {
  backupReplicaSummary,
  isCrossRegionBackup,
  objectBackupReadiness,
  recordBackupReplica,
  reconcileBackupDeletions,
  replicateObject,
  replicateObjectWithLegacyFallback,
  resolveObjectBackupTarget,
  type ReplicationOutcome,
  type ReplicationResult,
} from '@/lib/server/object-backup';
import {
  countUnreplicatedObjects,
  dueObjectBackups,
  postponeObjectBackup,
  queueFilesStoredBefore,
  settleObjectBackup,
  type ObjectBackupSource,
  type QueuedObjectBackup,
} from '@/lib/server/object-backup-queue';

export const runtime = 'nodejs';

export const maxDuration = 300;

const COPY_BUDGET_MS = 200_000;
const RECONCILE_BUDGET_MS = 270_000;
const OBJECTS_PER_CLAIM = 50;
const MAX_FAILURES_IN_A_ROW = 5;
const BACKFILL_PAGES_PER_RUN = 5;
const RECONCILED_PER_PAGE = 200;

interface BackupSource {
  toKey: (reference: string) => string | null;
  replicate: (key: string) => Promise<ReplicationResult>;
}

const BACKUP_SOURCES: Readonly<Record<ObjectBackupSource, BackupSource>> = {
  media: { toKey: (reference) => reference, replicate: (key) => replicateObject(key) },
  'project-knowledge': {
    toKey: objectKeyFromStorageUri,
    replicate: (key) => replicateObjectWithLegacyFallback(key),
  },
};

interface CopyTally {
  scanned: number;
  unreadable: number;
  failed: number;
  bytes: number;
  counts: Record<ReplicationOutcome, number>;
}

async function queueOlderFiles(): Promise<boolean> {
  let finished = true;
  for (const source of Object.keys(BACKUP_SOURCES) as ObjectBackupSource[]) {
    let done = false;
    for (let page = 0; page < BACKFILL_PAGES_PER_RUN && !done; page += 1) {
      done = await queueFilesStoredBefore(source);
    }
    finished &&= done;
  }
  return finished;
}

async function copyOne(item: QueuedObjectBackup, tally: CopyTally): Promise<void> {
  const source = BACKUP_SOURCES[item.source];
  const key = source.toKey(item.reference);
  if (!key) {
    tally.unreadable += 1;
    await settleObjectBackup(item);
    return;
  }
  const result = await source.replicate(key);
  tally.counts[result.outcome] += 1;
  tally.bytes += result.bytes;
  if (result.outcome === 'replicated' || result.outcome === 'already-present') {
    const target = resolveObjectBackupTarget();
    if (target) await recordBackupReplica(key, result.bytes, target.bucket);
    await settleObjectBackup(item);
  } else if (result.outcome === 'unconfigured') {
    throw new Error('Object storage is not configured');
  } else {
    await postponeObjectBackup(item, result.outcome);
  }
}

/** Copies what is due until the queue, the time or the backup store gives out. */
async function copyDueObjects(deadline: number): Promise<CopyTally> {
  const tally: CopyTally = {
    scanned: 0,
    unreadable: 0,
    failed: 0,
    bytes: 0,
    counts: {
      unconfigured: 0,
      replicated: 0,
      'already-present': 0,
      'missing-source': 0,
      'too-large': 0,
    },
  };
  let failuresInARow = 0;

  while (Date.now() < deadline) {
    const due = await dueObjectBackups(OBJECTS_PER_CLAIM);
    for (const item of due) {
      if (Date.now() >= deadline) return tally;
      tally.scanned += 1;
      try {
        await copyOne(item, tally);
        failuresInARow = 0;
      } catch (error) {
        tally.failed += 1;
        failuresInARow += 1;
        logger.error(
          {
            source: item.source,
            objectKey: item.reference,
            error: error instanceof Error ? error.message : String(error),
          },
          'Object backup failed for one object; it stays queued for a later run',
        );
        await postponeObjectBackup(item, 'failed');
        if (failuresInARow >= MAX_FAILURES_IN_A_ROW) return tally;
      }
    }
    if (due.length < OBJECTS_PER_CLAIM) return tally;
  }
  return tally;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized object backup cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const readiness = objectBackupReadiness();
  if (!readiness.configured) {
    logger.error(
      { missing: readiness.missing },
      'Object backup replication is unconfigured; no copy of stored objects exists',
    );
    return NextResponse.json(
      { replicated: 0, reason: 'unconfigured', missing: readiness.missing },
      { status: 503 },
    );
  }

  if (!readiness.independentCredential) {
    logger.error(
      'Object backup is written under the primary storage credential; one leaked key deletes both copies',
    );
  }

  const startedAt = Date.now();
  try {
    const target = resolveObjectBackupTarget();
    const backfillFinished = await queueOlderFiles();
    const { scanned, unreadable, failed, bytes, counts } = await copyDueObjects(
      startedAt + COPY_BUDGET_MS,
    );

    const reconciled = await reconcileBackupDeletions(RECONCILED_PER_PAGE, {
      target,
      until: startedAt + RECONCILE_BUDGET_MS,
    });
    const summary = await backupReplicaSummary();
    const unreplicated = await countUnreplicatedObjects();

    logger.info(
      {
        scanned,
        unreadable,
        unreplicated,
        backfillFinished,
        counts,
        bytes,
        failed,
        reconciled,
        tracked: summary.tracked,
        crossRegion: isCrossRegionBackup(),
      },
      'Object backups replicated',
    );

    return NextResponse.json(
      {
        scanned,
        unreadable,
        failed,
        unreplicated,
        backfillFinished,
        replicated: counts.replicated,
        alreadyPresent: counts['already-present'],
        missingSource: counts['missing-source'],
        tooLarge: counts['too-large'],
        reconciled: reconciled.checked,
        backupDeletesPropagated: reconciled.deleted,
        missingPrimary: reconciled.missingPrimary,
        reconcileFailed: reconciled.failed,
        tracked: summary.tracked,
        newestReplicatedAt: summary.newestReplicatedAt,
        oldestVerifiedAt: summary.oldestVerifiedAt,
        crossRegion: isCrossRegionBackup(),
        independentCredential: readiness.independentCredential,
      },
      {
        status: failed > 0 || reconciled.failed > 0 || reconciled.missingPrimary > 0 ? 500 : 200,
      },
    );
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Object backup replication failed',
    );
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
