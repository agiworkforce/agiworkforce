import 'server-only';

import { MAX_CHAT_ATTACHMENT_BYTES } from '@agiworkforce/cloud-contracts';
import {
  resolveObjectStorageConfig,
  resolveObjectStorageRuntime,
  OBJECT_STORAGE_ACCESS_KEY_ID_ENV,
  OBJECT_STORAGE_BUCKET_ENV,
  OBJECT_STORAGE_ENDPOINT_ENV,
  OBJECT_STORAGE_FORCE_PATH_STYLE_ENV,
  OBJECT_STORAGE_PROVIDER_ENV,
  OBJECT_STORAGE_REGION_ENV,
  OBJECT_STORAGE_SECRET_ACCESS_KEY_ENV,
  type ObjectStore,
} from '@agiworkforce/object-storage';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { legalHoldPredicate } from '@/lib/services/legal-hold-gate';

import { getObjectStore, objectStorageConfig } from './object-storage-runtime';
import {
  OBJECT_STORAGE_CONNECTION_TIMEOUT_MS,
  OBJECT_STORAGE_REQUEST_TIMEOUT_MS,
} from './object-storage-timeouts';

export const BACKUP_ENV_PREFIX = 'AGI_STORAGE_BACKUP_';

export const BACKUP_ENDPOINT_ENV = `${BACKUP_ENV_PREFIX}ENDPOINT`;
export const BACKUP_REGION_ENV = `${BACKUP_ENV_PREFIX}REGION`;
export const BACKUP_BUCKET_ENV = `${BACKUP_ENV_PREFIX}BUCKET`;
export const BACKUP_ACCESS_KEY_ID_ENV = `${BACKUP_ENV_PREFIX}ACCESS_KEY_ID`;
export const BACKUP_SECRET_ACCESS_KEY_ENV = `${BACKUP_ENV_PREFIX}SECRET_ACCESS_KEY`;
export const BACKUP_FORCE_PATH_STYLE_ENV = `${BACKUP_ENV_PREFIX}FORCE_PATH_STYLE`;

export const OBJECT_BACKUP_MAX_BYTES = 256 * 1024 * 1024;

const CHAT_ATTACHMENT_KEY_PREFIX = 'chat-attachments/';

function backupCopyLimit(key: string): number {
  return key.startsWith(CHAT_ATTACHMENT_KEY_PREFIX)
    ? MAX_CHAT_ATTACHMENT_BYTES
    : OBJECT_BACKUP_MAX_BYTES;
}

export type ReplicationOutcome =
  'unconfigured' | 'replicated' | 'already-present' | 'missing-source' | 'too-large';

export interface BackupTarget {
  store: ObjectStore;
  bucket: string;
  region: string;
  endpoint: string | undefined;
}

type Environment = Record<string, string | undefined>;

function environment(): Environment {
  return typeof process === 'undefined' ? {} : process.env;
}

/**
 * The backup target is the same resolver fed its own variables, so a copy in
 * another region is an endpoint and a bucket rather than a second storage
 * client with its own opinions. Cross-region is therefore configuration: point
 * the backup endpoint and region somewhere the primary is not.
 */
function backupEnvironment(env: Environment): Environment {
  return {
    [OBJECT_STORAGE_PROVIDER_ENV]: 's3',
    [OBJECT_STORAGE_ENDPOINT_ENV]: env[BACKUP_ENDPOINT_ENV],
    [OBJECT_STORAGE_REGION_ENV]: env[BACKUP_REGION_ENV],
    [OBJECT_STORAGE_BUCKET_ENV]: env[BACKUP_BUCKET_ENV],
    [OBJECT_STORAGE_ACCESS_KEY_ID_ENV]: env[BACKUP_ACCESS_KEY_ID_ENV],
    [OBJECT_STORAGE_SECRET_ACCESS_KEY_ENV]: env[BACKUP_SECRET_ACCESS_KEY_ENV],
    [OBJECT_STORAGE_FORCE_PATH_STYLE_ENV]: env[BACKUP_FORCE_PATH_STYLE_ENV],
  };
}

export const BACKUP_REQUIRED_ENV: ReadonlyArray<string> = [
  BACKUP_ENDPOINT_ENV,
  BACKUP_BUCKET_ENV,
  BACKUP_ACCESS_KEY_ID_ENV,
  BACKUP_SECRET_ACCESS_KEY_ENV,
];

export function missingBackupEnv(env: Environment = environment()): string[] {
  return BACKUP_REQUIRED_ENV.filter((name) => !env[name]);
}

export function isObjectBackupConfigured(env: Environment = environment()): boolean {
  return missingBackupEnv(env).length === 0;
}

export interface ObjectBackupReadiness {
  configured: boolean;
  missing: string[];
  crossRegion: boolean;
  independentCredential: boolean;
}

/**
 * A backup the primary's own key can delete is lost with that key, so the
 * copy is only independent when it is written under a credential of its own.
 */
export function backupSharesPrimaryCredential(env: Environment = environment()): boolean {
  const backupKeyId = env[BACKUP_ACCESS_KEY_ID_ENV]?.trim();
  if (!backupKeyId) return false;
  return resolveObjectStorageConfig(env).accessKeyId?.trim() === backupKeyId;
}

/**
 * What a production host can answer about its own backup without holding a
 * credential: which variables are unset by name, whether the copy leaves the
 * primary's failure domain, and whether the primary's key can reach it. Names
 * only, never values.
 */
export function objectBackupReadiness(env: Environment = environment()): ObjectBackupReadiness {
  const missing = missingBackupEnv(env);
  const configured = missing.length === 0;
  return {
    configured,
    missing,
    crossRegion: configured && isCrossRegionBackup(env),
    independentCredential: configured && !backupSharesPrimaryCredential(env),
  };
}

let cached: { identity: string; target: BackupTarget } | null = null;

export function resolveObjectBackupTarget(env: Environment = environment()): BackupTarget | null {
  if (!isObjectBackupConfigured(env)) return null;

  const backupEnv = backupEnvironment(env);
  const config = resolveObjectStorageConfig(backupEnv);
  const identity = [config.endpoint ?? '', config.region, config.publicBucket ?? ''].join('|');
  if (cached?.identity === identity) return cached.target;

  const runtime = resolveObjectStorageRuntime({
    env: backupEnv,
    timeouts: {
      connectionTimeoutMs: OBJECT_STORAGE_CONNECTION_TIMEOUT_MS,
      requestTimeoutMs: OBJECT_STORAGE_REQUEST_TIMEOUT_MS,
    },
  });
  if (!runtime.store || !config.publicBucket) return null;

  const target: BackupTarget = {
    store: runtime.store,
    bucket: config.publicBucket,
    region: config.region,
    endpoint: config.endpoint,
  };
  cached = { identity, target };
  return target;
}

/**
 * True when the backup lands somewhere the primary's failure cannot reach.
 * A second bucket behind the same endpoint and region is a copy, not a
 * disaster-recovery copy, and the difference is worth reporting rather than
 * assuming.
 */
export function isCrossRegionBackup(env: Environment = environment()): boolean {
  const target = resolveObjectBackupTarget(env);
  if (!target) return false;
  const primary = objectStorageConfig();
  return target.endpoint !== primary.endpoint || target.region !== primary.region;
}

export interface ReplicationResult {
  outcome: ReplicationOutcome;
  bytes: number;
}

export async function replicateObject(
  key: string,
  options: { source?: ObjectStore; target?: BackupTarget | null; sourceBucket?: string } = {},
): Promise<ReplicationResult> {
  const target = options.target === undefined ? resolveObjectBackupTarget() : options.target;
  if (!target) return { outcome: 'unconfigured', bytes: 0 };

  const source = options.source ?? getObjectStore();
  const sourceBucket = options.sourceBucket ?? objectStorageConfig().privateBucket;
  if (!sourceBucket) return { outcome: 'unconfigured', bytes: 0 };

  const head = await source.head(sourceBucket, key);
  if (!head) return { outcome: 'missing-source', bytes: 0 };
  const lengthUnknownOnChatKey =
    head.contentLength === undefined && key.startsWith(CHAT_ATTACHMENT_KEY_PREFIX);
  if (lengthUnknownOnChatKey || (head.contentLength ?? 0) > backupCopyLimit(key)) {
    logger.warn(
      { key, bytes: head.contentLength },
      '[object-backup] object exceeds the copy limit',
    );
    return { outcome: 'too-large', bytes: head.contentLength ?? 0 };
  }

  const existing = await target.store.head(target.bucket, key);
  if (existing && existing.contentLength === head.contentLength) {
    return { outcome: 'already-present', bytes: existing.contentLength ?? 0 };
  }

  const stored = await source.get(sourceBucket, key);
  if (!stored) return { outcome: 'missing-source', bytes: 0 };

  await target.store.put({
    bucket: target.bucket,
    key,
    body: stored.data,
    contentType: stored.contentType ?? head.contentType ?? 'application/octet-stream',
    contentLength: stored.data.byteLength,
  });

  return { outcome: 'replicated', bytes: stored.data.byteLength };
}

export async function replicateObjectWithLegacyFallback(
  key: string,
  options: { source?: ObjectStore; target?: BackupTarget | null } = {},
): Promise<ReplicationResult> {
  const result = await replicateObject(key, options);
  if (result.outcome !== 'missing-source') return result;
  const { publicBucket } = objectStorageConfig();
  if (!publicBucket) return result;
  return replicateObject(key, { ...options, sourceBucket: publicBucket });
}

export type BackupDeletionOutcome = 'unconfigured' | 'deleted' | 'absent';

export async function deleteBackupObject(
  key: string,
  options: { target?: BackupTarget | null } = {},
): Promise<BackupDeletionOutcome> {
  const target = options.target === undefined ? resolveObjectBackupTarget() : options.target;
  if (!target) return 'unconfigured';

  const existing = await target.store.head(target.bucket, key);
  if (!existing) return 'absent';

  await target.store.delete(target.bucket, key);
  return 'deleted';
}

const REPLICA_TABLE = 'object_backup_replicas';

/** A copy is compared with the main bucket about once a day, however often the cron runs. */
const RECHECK_AFTER_MS = 20 * 60 * 60 * 1000;

const RECONCILE_CONCURRENCY = 10;

export interface BackupReplicaSummary {
  tracked: number;
  newestReplicatedAt: string | null;
  oldestVerifiedAt: string | null;
}

export async function recordBackupReplica(
  key: string,
  bytes: number,
  backupBucket: string,
): Promise<void> {
  await getNeonDb().execute(
    `insert into public.${REPLICA_TABLE} (object_key, backup_bucket, bytes)
     values ($1, $2, $3)
     on conflict (object_key) do update
        set backup_bucket = excluded.backup_bucket,
            bytes = excluded.bytes,
            replicated_at = now(),
            verified_at = now()`,
    [key, backupBucket, bytes],
  );
}

interface TrackedReplica {
  object_key: string;
  /** As text: a JavaScript date drops the microseconds the next page starts from. */
  verified_at: string;
}

async function replicasDueForReconciliation(
  limit: number,
  verifiedBefore: string,
  after: TrackedReplica | null,
): Promise<TrackedReplica[]> {
  return getNeonDb().query<TrackedReplica>(
    `select object_key, verified_at::text as verified_at
       from public.${REPLICA_TABLE}
      where verified_at < $2::timestamptz
        and ($3::timestamptz is null or (verified_at, object_key) > ($3::timestamptz, $4::text))
      order by verified_at, object_key
      limit $1`,
    [limit, verifiedBefore, after?.verified_at ?? null, after?.object_key ?? null],
  );
}

/**
 * Puts copies that could not be deleted at the head of the next sweep. A copy whose own record was
 * never written gets one here, because nothing else would know that it exists.
 */
export async function queueBackupDeletions(
  keys: ReadonlyArray<string>,
  backupBucket: string,
): Promise<void> {
  if (keys.length === 0) return;
  await getNeonDb().execute(
    `insert into public.${REPLICA_TABLE} (object_key, backup_bucket, bytes, verified_at)
     select distinct unnest($1::text[]), $2, 0, 'epoch'::timestamptz
     on conflict (object_key) do update set verified_at = excluded.verified_at`,
    [keys, backupBucket],
  );
}

/**
 * Marks every tracked replica due again. A point-in-time restore rolls this
 * table back to a moment when deleted objects were still tracked as verified,
 * so without this the next sweeps re-check the wrong keys for weeks and erased
 * objects keep sitting in the backup bucket.
 */
export async function requeueReplicasAfterRestore(): Promise<number> {
  // Counted in SQL: the table holds every backed up object, too many to return.
  const rows = await getNeonDb().query<{ requeued: string | number }>(
    `with requeued as (
       update public.${REPLICA_TABLE}
          set verified_at = 'epoch'::timestamptz
        returning 1
     )
     select count(*) as requeued from requeued`,
  );
  return Number(rows[0]?.requeued ?? 0);
}

export async function markReplicaVerified(key: string): Promise<void> {
  await getNeonDb().execute(
    `update public.${REPLICA_TABLE} set verified_at = now() where object_key = $1`,
    [key],
  );
}

export async function forgetBackupReplicas(keys: ReadonlyArray<string>): Promise<number> {
  if (keys.length === 0) return 0;
  const rows = await getNeonDb().query<{ object_key: string }>(
    `delete from public.${REPLICA_TABLE} where object_key = any($1::text[]) returning object_key`,
    [keys],
  );
  return rows.length;
}

export async function backupReplicaSummary(): Promise<BackupReplicaSummary> {
  const rows = await getNeonDb().query<{
    tracked: string | number;
    newest_replicated_at: string | null;
    oldest_verified_at: string | null;
  }>(
    `select count(*) as tracked,
            max(replicated_at) as newest_replicated_at,
            min(verified_at) as oldest_verified_at
       from public.${REPLICA_TABLE}`,
  );
  const row = rows[0];
  return {
    tracked: Number(row?.tracked ?? 0),
    newestReplicatedAt: row?.newest_replicated_at ?? null,
    oldestVerifiedAt: row?.oldest_verified_at ?? null,
  };
}

/**
 * Which of these keys the product still lists. A media row outlives its object only when a delete
 * is about to be tried again, so every one counts. A deleted project file loses its object at once
 * and its row weeks later, so there only rows nobody deleted count, unless a legal hold keeps an
 * object whose cleanup has not finished. The oldest hold a full address.
 */
async function keysStillListed(keys: ReadonlyArray<string>): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const held = legalHoldPredicate('project_file', {
    alias: 'object',
    owner: 'object.user_id',
    organization: 'object.organization_id',
    nextParamIndex: 3,
  });
  const rows = await getNeonDb().query<{ object_key: string }>(
    `select storage_pathname as object_key
       from public.media_assets
      where storage_pathname = any($1::text[])
      union
     select storage_uri
       from public.project_knowledge_files
      where deleted_at is null
        and (storage_uri = any($1::text[]) or storage_uri like any($2::text[]))
      union
     select object.object_key
       from public.project_knowledge_objects object
      where object.state in ('queued', 'deleting')
        and (object.object_key = any($1::text[]) or object.object_key like any($2::text[]))
        and ${held.sql}`,
    [keys, keys.map((key) => `%/${key}`), ...held.params],
  );
  const listed = rows.map((row) => row.object_key);
  return new Set(
    keys.filter((key) => listed.some((stored) => stored === key || stored.endsWith(`/${key}`))),
  );
}

export interface BackupReconciliation {
  checked: number;
  deleted: number;
  retained: number;
  /** Files the product still lists whose only copy is now the backup: data loss to repair. */
  missingPrimary: number;
  failed: number;
}

async function inParallel<T>(items: readonly T[], each: (item: T) => Promise<void>): Promise<void> {
  for (let start = 0; start < items.length; start += RECONCILE_CONCURRENCY) {
    await Promise.all(items.slice(start, start + RECONCILE_CONCURRENCY).map(each));
  }
}

interface ReconciliationStores {
  source: ObjectStore;
  sourceBucket: string;
  publicBucket: string | undefined;
  target: BackupTarget;
}

async function reconcilePage(
  keys: readonly string[],
  { source, sourceBucket, publicBucket, target }: ReconciliationStores,
  result: BackupReconciliation,
): Promise<void> {
  const attempt = async (key: string, check: () => Promise<void>): Promise<void> => {
    try {
      await check();
    } catch (error) {
      result.failed += 1;
      logger.error(
        { key, error: error instanceof Error ? error.message : String(error) },
        'Backup deletion reconciliation failed for one key; it stays tracked for the next run',
      );
    }
  };

  const gone: string[] = [];
  await inParallel(keys, (key) =>
    attempt(key, async () => {
      if (!(await source.head(sourceBucket, key))) {
        gone.push(key);
        return;
      }
      await markReplicaVerified(key);
      result.retained += 1;
    }),
  );

  const listed = await keysStillListed(gone);
  const orphaned: string[] = [];
  await inParallel(gone, (key) =>
    attempt(key, async () => {
      if (!listed.has(key)) {
        await deleteBackupObject(key, { target });
        orphaned.push(key);
        return;
      }
      const inPublicBucket = publicBucket ? await source.head(publicBucket, key) : null;
      await markReplicaVerified(key);
      if (inPublicBucket) {
        result.retained += 1;
        return;
      }
      result.missingPrimary += 1;
      logger.error(
        { key },
        'A stored file is gone from the main bucket while the product still lists it; its backup copy is kept. After a database restore its owner may have deleted it, so check that before copying it back',
      );
    }),
  );

  await forgetBackupReplicas(orphaned);
  result.deleted += orphaned.length;
}

/**
 * The backup is a copy of what exists. A purge deletes the copy with the file; this sweep is the
 * net under it, for a copy that could not be deleted then or was written a moment after. It asks
 * the primary about each tracked key, page after page until `until`, and always finishes one page.
 * An object that is gone while the product still lists its file was lost, not deleted, and its
 * copy is what a repair needs.
 */
export async function reconcileBackupDeletions(
  pageSize: number,
  options: {
    source?: ObjectStore;
    target?: BackupTarget | null;
    sourceBucket?: string;
    /** Epoch milliseconds after which no further page is started. */
    until?: number;
  } = {},
): Promise<BackupReconciliation> {
  const result: BackupReconciliation = {
    checked: 0,
    deleted: 0,
    retained: 0,
    missingPrimary: 0,
    failed: 0,
  };
  const target = options.target === undefined ? resolveObjectBackupTarget() : options.target;
  if (!target) return result;

  const { privateBucket, publicBucket } = objectStorageConfig();
  const sourceBucket = options.sourceBucket ?? privateBucket;
  if (!sourceBucket) return result;
  const stores = {
    source: options.source ?? getObjectStore(),
    sourceBucket,
    publicBucket,
    target,
  };

  const verifiedBefore = new Date(Date.now() - RECHECK_AFTER_MS).toISOString();
  let after: TrackedReplica | null = null;
  do {
    const page = await replicasDueForReconciliation(pageSize, verifiedBefore, after);
    const failedBefore = result.failed;
    result.checked += page.length;
    await reconcilePage(
      page.map((replica) => replica.object_key),
      stores,
      result,
    );
    if (page.length < pageSize) break;
    // Nothing answered: the store is down, and every further key would only wait for its timeout.
    if (result.failed - failedBefore === page.length) break;
    after = page[page.length - 1] ?? null;
  } while (Date.now() < (options.until ?? 0));
  return result;
}
