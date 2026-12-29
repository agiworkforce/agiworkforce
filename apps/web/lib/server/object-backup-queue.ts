import 'server-only';

import { getNeonDb } from '@/lib/server/neon-db';

/**
 * Stored files that still need their copy in the backup bucket (migration 0512). A trigger adds
 * the row in the transaction that stores the file, so a file that commits late, is restored from
 * the trash or waits out a broken run is in the queue whatever was copied before it.
 */
export type ObjectBackupSource = 'media' | 'project-knowledge';

export interface QueuedObjectBackup {
  source: ObjectBackupSource;
  reference: string;
  revision: string;
}

const BACKFILL_PAGE = 1_000;
const MISSING_SOURCE_ATTEMPTS = 5;

/**
 * Every table that holds a key into object storage. A class of object missing from this list, or
 * from the triggers of 0512, has no second copy at all, which is indistinguishable from a working
 * backup until a restore is attempted. `keysStillListed` in object-backup.ts reads the same tables
 * before it deletes a copy, so a new one belongs there too.
 *
 * A media row keeps its object while it is in the trash, so it is copied like any other. A deleted
 * project file loses its object at once, so there is nothing left to copy.
 */
function storedBeforeTheQueueSql(source: ObjectBackupSource): string {
  return source === 'media'
    ? `select id, storage_pathname as object_reference
         from public.media_assets
        where id > (select after_id from progress)
        order by id
        limit $2`
    : `select id, case when deleted_at is null then storage_uri end as object_reference
         from public.project_knowledge_files
        where id > (select after_id from progress)
        order by id
        limit $2`;
}

/**
 * Queues one page of files stored before the triggers existed, and records how far it came in the
 * same statement. The page goes by primary key: a file stored meanwhile is queued by its trigger
 * wherever its id falls. Returns whether this source has no page left.
 */
export async function queueFilesStoredBefore(source: ObjectBackupSource): Promise<boolean> {
  const [row] = await getNeonDb().query<{ finished: boolean }>(
    `with progress as materialized (
       select after_id from public.object_backup_backfills
        where source = $1 and finished_at is null
          for update
     ), page as materialized (
       ${storedBeforeTheQueueSql(source)}
     ), queued as (
       insert into public.object_backup_queue (source, object_reference)
       select distinct $1, page.object_reference
         from page
        where char_length(page.object_reference) between 1 and 4096
          and not exists (
            select 1 from public.object_backup_replicas copied
             where copied.object_key = page.object_reference
          )
       on conflict (source, object_reference) do nothing
     ), advanced as (
       update public.object_backup_backfills
          set after_id = coalesce((select id from page order by id desc limit 1), after_id),
              finished_at = case when (select count(*) from page) < $2 then now() end
        where source = $1 and finished_at is null
       returning finished_at
     )
     select coalesce((select finished_at is not null from advanced), true) as finished`,
    [source, BACKFILL_PAGE],
  );
  return row?.finished ?? true;
}

/** A file that failed before comes after every file that did not, so it cannot delay them. */
export async function dueObjectBackups(limit: number): Promise<QueuedObjectBackup[]> {
  return getNeonDb().query<QueuedObjectBackup>(
    `select source, object_reference as reference, revision::text as revision
       from public.object_backup_queue
      where next_attempt_at <= now()
      order by attempts, next_attempt_at
      limit $1`,
    [limit],
  );
}

/** The copy exists. A file that changed while it was copied has a new revision and stays. */
export async function settleObjectBackup(item: QueuedObjectBackup): Promise<void> {
  await getNeonDb().execute(
    `delete from public.object_backup_queue
      where source = $1 and object_reference = $2 and revision = $3::bigint`,
    [item.source, item.reference, item.revision],
  );
}

/**
 * The copy could not be made: it is tried again later, so one file that never succeeds cannot
 * hold up the rest. A file above the copy limit is asked about once a month and stays counted. A
 * file the main bucket does not hold leaves the queue after five tries.
 */
export async function postponeObjectBackup(
  item: QueuedObjectBackup,
  outcome: 'failed' | 'too-large' | 'missing-source',
): Promise<void> {
  const params = [item.source, item.reference, item.revision];
  if (outcome === 'missing-source') {
    await getNeonDb().execute(
      `delete from public.object_backup_queue
        where source = $1 and object_reference = $2 and revision = $3::bigint
          and attempts + 1 >= $4`,
      [...params, MISSING_SOURCE_ATTEMPTS],
    );
  }
  await getNeonDb().execute(
    `update public.object_backup_queue
        set attempts = attempts + 1,
            last_outcome = $4,
            next_attempt_at = now() + $5::interval
      where source = $1 and object_reference = $2 and revision = $3::bigint`,
    [...params, outcome, outcome === 'too-large' ? '30 days' : '1 hour'],
  );
}

/** An erased file needs no copy, and its key names the person it belonged to. */
export async function forgetQueuedBackups(keys: ReadonlyArray<string>): Promise<void> {
  if (keys.length === 0) return;
  await getNeonDb().execute(
    'delete from public.object_backup_queue where object_reference = any($1::text[])',
    [keys],
  );
}

export async function countUnreplicatedObjects(): Promise<number> {
  const [row] = await getNeonDb().query<{ waiting: string | number }>(
    'select count(*) as waiting from public.object_backup_queue',
  );
  return Number(row?.waiting ?? 0);
}
