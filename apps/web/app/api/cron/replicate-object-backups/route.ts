import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { getKeyValueStore } from '@/lib/server/key-value';
import { getNeonDb } from '@/lib/server/neon-db';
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
} from '@/lib/server/object-backup';

export const runtime = 'nodejs';

export const maxDuration = 300;

const CURSOR_TTL_SECONDS = 30 * 24 * 60 * 60;
const MAX_ASSETS_PER_RUN = 200;
const MAX_RECONCILED_PER_RUN = 200;
const LOOKBACK_HOURS = 48;
const HOUR_MS = 60 * 60 * 1_000;

interface StoredObjectRow {
  object_reference: string | null;
  row_id: string;
  cursor_at: string;
}

const CURSOR_SEPARATOR = '|';
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const CURSOR_AT_FORMAT = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;

interface ScanPosition {
  at: string;
  id: string;
}

function parseCursor(value: string): ScanPosition {
  const separator = value.indexOf(CURSOR_SEPARATOR);
  if (separator === -1) return { at: value, id: NIL_UUID };
  return { at: value.slice(0, separator), id: value.slice(separator + 1) };
}

function formatCursor(position: ScanPosition): string {
  return `${position.at}${CURSOR_SEPARATOR}${position.id}`;
}

interface BackupSource {
  id: string;
  cursorKey: string;
  sql: string;
  toKey: (reference: string) => string | null;
  readsLegacyPublicBucket: boolean;
}

/**
 * Every table that holds a key into object storage. A class of object missing
 * from this list has no second copy at all, which is indistinguishable from a
 * working backup until a restore is attempted. `keysStillListed` in object-backup.ts reads the
 * same tables before it deletes a copy, so a new one belongs there too.
 */
const BACKUP_SOURCES: readonly BackupSource[] = [
  {
    id: 'media',
    cursorKey: 'agi-object-backup:cursor',
    sql: `select storage_pathname as object_reference, id::text as row_id,
                 to_char(created_at at time zone 'utc', ${CURSOR_AT_FORMAT}) as cursor_at
            from public.media_assets
           where (created_at, id) > ($1::timestamptz, $2::uuid)
             and deleted_at is null
             and storage_pathname is not null
           order by created_at asc, id asc
           limit ${MAX_ASSETS_PER_RUN}`,
    toKey: (reference) => reference,
    readsLegacyPublicBucket: false,
  },
  {
    id: 'project-knowledge',
    cursorKey: 'agi-object-backup:knowledge-cursor',
    sql: `select storage_uri as object_reference, id::text as row_id,
                 to_char(created_at at time zone 'utc', ${CURSOR_AT_FORMAT}) as cursor_at
            from public.project_knowledge_files
           where (created_at, id) > ($1::timestamptz, $2::uuid)
             and storage_uri is not null
           order by created_at asc, id asc
           limit ${MAX_ASSETS_PER_RUN}`,
    toKey: objectKeyFromStorageUri,
    readsLegacyPublicBucket: true,
  },
];

type CursorRead =
  { status: 'found'; value: string } | { status: 'absent' } | { status: 'unreadable' };

async function readCursor(key: string): Promise<CursorRead> {
  const store = getKeyValueStore();
  if (!store) return { status: 'absent' };
  try {
    const value = await store.get<string>(key);
    return value ? { status: 'found', value } : { status: 'absent' };
  } catch (error) {
    logger.warn({ error }, '[object-backup] cursor could not be read');
    return { status: 'unreadable' };
  }
}

async function writeCursor(key: string, value: string): Promise<void> {
  const store = getKeyValueStore();
  if (!store) return;
  try {
    await store.set(key, value, { ttlSeconds: CURSOR_TTL_SECONDS });
  } catch (error) {
    logger.warn({ error }, '[object-backup] cursor could not be written');
  }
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

  const counts: Record<ReplicationOutcome, number> = {
    unconfigured: 0,
    replicated: 0,
    'already-present': 0,
    'missing-source': 0,
    'too-large': 0,
  };

  try {
    const target = resolveObjectBackupTarget();
    const fallbackSince: ScanPosition = {
      at: new Date(Date.now() - LOOKBACK_HOURS * HOUR_MS).toISOString(),
      id: NIL_UUID,
    };
    const cursors: Record<string, string> = {};
    let scanned = 0;
    let unreadable = 0;
    let cursorUnreadable = 0;
    let bytes = 0;
    let failed = 0;

    for (const source of BACKUP_SOURCES) {
      const stored = await readCursor(source.cursorKey);
      if (stored.status === 'unreadable') {
        cursorUnreadable += 1;
        continue;
      }
      const since = stored.status === 'found' ? parseCursor(stored.value) : fallbackSince;
      let cursor = since;
      let completed = 0;
      const rows = await getNeonDb().query<StoredObjectRow>(source.sql, [since.at, since.id]);
      scanned += rows.length;

      for (const row of rows) {
        const key = row.object_reference ? source.toKey(row.object_reference) : null;
        if (!key) {
          unreadable += 1;
        } else {
          try {
            const result = source.readsLegacyPublicBucket
              ? await replicateObjectWithLegacyFallback(key)
              : await replicateObject(key);
            counts[result.outcome] += 1;
            bytes += result.bytes;
            if (
              target &&
              (result.outcome === 'replicated' || result.outcome === 'already-present')
            ) {
              await recordBackupReplica(key, result.bytes, target.bucket);
            }
          } catch (error) {
            failed += 1;
            logger.error(
              {
                source: source.id,
                objectKey: key,
                error: error instanceof Error ? error.message : String(error),
              },
              'Object backup failed for one object; its source stops here and retries it next run',
            );
            break;
          }
        }
        cursor = { at: row.cursor_at, id: row.row_id };
        completed += 1;
      }

      if (completed > 0) await writeCursor(source.cursorKey, formatCursor(cursor));
      cursors[source.id] = formatCursor(cursor);
    }

    const reconciled = await reconcileBackupDeletions(MAX_RECONCILED_PER_RUN, { target });
    const summary = await backupReplicaSummary();

    logger.info(
      {
        scanned,
        unreadable,
        cursorUnreadable,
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
        cursorUnreadable,
        failed,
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
        cursors,
      },
      {
        status:
          failed > 0 ||
          reconciled.failed > 0 ||
          reconciled.missingPrimary > 0 ||
          cursorUnreadable > 0
            ? 500
            : 200,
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
