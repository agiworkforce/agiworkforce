import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { BillingPlanTier } from '@agiworkforce/types';
import { MAX_CHAT_ATTACHMENT_BYTES } from '@/lib/chat-attachment-policy';
import { createError } from '@/lib/errors';
import { pagePreviewBytesSql } from '@/lib/server/page-preview-limits';
import { logger } from '@/lib/logger';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import {
  getFileStorageLimitBytes,
  getFileStorageLimitErrorMessage,
} from '@/lib/services/free-plan-entitlements';

export interface FileStorageScope {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
}

export interface FileStorageAllowance {
  planTier: BillingPlanTier;
  limitBytes: number | null;
}

export interface FileStorageMeter {
  usedBytes: number | null;
  limitBytes: number | null;
}

/**
 * Which live media rows count toward file storage: every file except one in a
 * temporary chat, unless that file came in as a large upload. `limitParam` is
 * the placeholder bound to `MAX_CHAT_ATTACHMENT_BYTES`.
 */
export function countedMediaAssetSql(alias: string, limitParam: string): string {
  return `(not ${alias}.temporary_chat
             or (${alias}.byte_size > ${limitParam}
               and (${alias}.metadata ->> 'source' = 'chat-attachment'
                 or ${alias}.storage_pathname like 'chat-attachments/%')))`;
}

export async function sumFileStorageBytes(scope: FileStorageScope): Promise<number> {
  const [row] = await scope.db.query<{ total: string | number | null }>(
    `select
       (select coalesce(sum(m.byte_size + ${pagePreviewBytesSql('m')}), 0)
          from public.media_assets m
         where m.user_id = $1
           and m.organization_id is not distinct from $2::uuid
           and ${countedMediaAssetSql('m', '$3')}
           and m.deleted_at is null)
     + (select coalesce(sum(k.byte_count), 0)
          from public.project_knowledge_files k
          join public.user_projects p on p.id = k.project_id
           and p.deleted_at is null
         where p.user_id = $1
           and p.organization_id is not distinct from $2::uuid
           and k.deleted_at is null
           and k.superseded_at is null) as total`,
    [scope.userId, scope.organizationId, MAX_CHAT_ATTACHMENT_BYTES],
  );
  return Number(row?.total ?? 0);
}

export async function resolveFileStorageAllowance(
  scope: FileStorageScope,
): Promise<FileStorageAllowance> {
  const planTier = await resolveEntitledPlanTier(scope.db, scope.userId, {
    workspaceOrganizationId: scope.organizationId,
  });
  return { planTier, limitBytes: getFileStorageLimitBytes(planTier) };
}

export async function assertFileStorageAvailable(
  scope: FileStorageScope,
  incomingBytes: number,
  allowance?: FileStorageAllowance,
): Promise<void> {
  const { planTier, limitBytes } = allowance ?? (await resolveFileStorageAllowance(scope));
  if (limitBytes === null) return;
  const usedBytes = await sumFileStorageBytes(scope);
  if (usedBytes + incomingBytes > limitBytes) {
    throw createError.validation(getFileStorageLimitErrorMessage(planTier, limitBytes));
  }
}

function fileStorageLockKey(scope: Omit<FileStorageScope, 'db'>): string {
  return `agi:file-storage:${scope.userId}:${scope.organizationId ?? 'personal'}`;
}

/**
 * Holders run only the usage read and the row insert, so a wait this long
 * means a burst from one account; the waiter gives its pooled connection back
 * and the client retries, instead of waiting for the pool's statement timeout.
 */
const FILE_STORAGE_LOCK_WAIT_MS = 5_000;
const PG_LOCK_NOT_AVAILABLE = '55P03';

/**
 * One statement, so the timeout covers only this wait: each level is fenced
 * with `offset 0` and runs before the one around it, reading the caller's
 * lock timeout, setting the bound, waiting for the lock, then restoring the
 * caller's value for the rest of the transaction.
 */
const FILE_STORAGE_LOCK_SQL = `select set_config('lock_timeout', waited.prior, true)
  from (select bounded.prior, pg_advisory_xact_lock(hashtextextended($1, 0)) as locked
          from (select caller.prior, set_config('lock_timeout', '${FILE_STORAGE_LOCK_WAIT_MS}', true) as bound
                  from (select current_setting('lock_timeout') as prior offset 0) as caller
                offset 0) as bounded
        offset 0) as waited`;

function isLockWaitTimeout(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === PG_LOCK_NOT_AVAILABLE
  );
}

/**
 * Serialises the admissions that check one account and workspace's file
 * storage cap. Transaction-scoped: the caller holds it from here until its
 * transaction ends, so it must be taken inside the transaction that writes the
 * row counted for the bytes, after any network call, and only usage read after
 * it is trusted.
 *
 * Takers, all on the same key and each before its usage read: a project copy
 * (`assertProjectCopyFitsFileStorage`), a project source
 * (`registerProjectKnowledgeFile`) and an inline chat attachment
 * (`completeChatAttachmentUpload`), both through `admitUnderFileStorageLock`,
 * the seal of a large chat file (`defaultSealDeps().commit`) and the create of
 * a large chat file's intake (`confirmChatLargeFileAdmission`). A wait longer
 * than `FILE_STORAGE_LOCK_WAIT_MS` fails as a retryable service-unavailable
 * error and ends the caller's transaction.
 *
 * Not serialised by it: writes that add counted bytes with no cap check at all
 * (generated files, images and video, Keep on a temporary chat, saving a
 * temporary file to the Library, restoring a file from the trash), and a
 * project source an editor adds, which is locked and checked on the editor's
 * key while `sumFileStorageBytes` counts it toward the project owner.
 *
 * Lock order: a lock a path holds for its own resource (`agi:knowledge-file:*`,
 * `agi:chat-file-intake:*`) is taken before this one; the only advisory lock
 * taken after it is `agi:user-resource:projects:*`, inside the project copy's
 * `assert_user_resource_limit`, and no path takes that one first and this one
 * second. Row locks taken after it (the conversation share lock in the seal,
 * the project share lock in the knowledge trigger) are held by transactions
 * that never wait on this lock.
 */
export async function lockFileStorage(
  tx: Pick<DatabaseAdapter, 'query'>,
  scope: Omit<FileStorageScope, 'db'>,
): Promise<void> {
  try {
    await tx.query(FILE_STORAGE_LOCK_SQL, [fileStorageLockKey(scope)]);
  } catch (error) {
    if (!isLockWaitTimeout(error)) throw error;
    logger.warn(
      { userId: scope.userId, organizationId: scope.organizationId },
      'File storage lock: the wait passed its limit; answered as retryable',
    );
    throw createError.serviceUnavailable();
  }
}

/**
 * The deciding step for one upload's row: takes the storage lock, then asks
 * `findCommitted` for the row this same upload already committed, and only
 * when there is none counts usage against the cap. Returns that committed row,
 * or null when the caller may insert its own. The lookup runs after the lock
 * statement returns, so at read committed it sees a row the previous holder
 * committed. The lock is taken on every plan, an unlimited one included, so
 * two completions of one upload never both insert.
 */
export async function admitUnderFileStorageLock<T>(
  tx: DatabaseAdapter,
  scope: Omit<FileStorageScope, 'db'>,
  incomingBytes: number,
  allowance: FileStorageAllowance,
  findCommitted: () => Promise<T | null>,
): Promise<T | null> {
  await lockFileStorage(tx, scope);
  const committed = await findCommitted();
  if (committed) return committed;
  await assertFileStorageAvailable({ ...scope, db: tx }, incomingBytes, allowance);
  return null;
}

/**
 * The deciding check for bytes entering storage: takes the storage lock on the
 * caller's transaction, then reads usage on it, so two admissions for one
 * account and workspace take turns and the second, at read committed after the
 * wait, counts the first one's committed row. The allowance is resolved by the
 * caller before its transaction opens, so nothing else runs under the lock. An
 * unlocked `assertFileStorageAvailable` before the expensive work is only an
 * early refusal; this one decides.
 */
export async function assertFileStorageFitsUnderLock(
  tx: DatabaseAdapter,
  scope: Omit<FileStorageScope, 'db'>,
  incomingBytes: number,
  allowance: FileStorageAllowance,
): Promise<void> {
  if (allowance.limitBytes === null) return;
  await lockFileStorage(tx, scope);
  await assertFileStorageAvailable({ ...scope, db: tx }, incomingBytes, allowance);
}

/**
 * Admits a copy of a project's sources against the file storage cap inside the
 * transaction that inserts it, under `lockFileStorage`, taken before anything
 * is inserted and before the source's bytes or the usage are read.
 */
export async function assertProjectCopyFitsFileStorage(
  tx: DatabaseAdapter,
  scope: Omit<FileStorageScope, 'db'>,
  sourceProjectId: string,
  allowance: FileStorageAllowance,
): Promise<void> {
  if (allowance.limitBytes === null) return;
  await lockFileStorage(tx, scope);
  const [row] = await tx.query<{ total: string | number | null }>(
    `select coalesce(sum(k.byte_count), 0) as total
       from public.project_knowledge_files k
       join public.user_projects p on p.id = k.project_id
        and p.deleted_at is null
      where k.project_id = $1
        and p.user_id = $2
        and p.organization_id is not distinct from $3::uuid
        and k.deleted_at is null
        and k.superseded_at is null`,
    [sourceProjectId, scope.userId, scope.organizationId],
  );
  const sourceBytes = Number(row?.total ?? 0);
  if (sourceBytes <= 0) return;
  await assertFileStorageAvailable({ ...scope, db: tx }, sourceBytes, allowance);
}

export async function readFileStorageMeter(scope: FileStorageScope): Promise<FileStorageMeter> {
  let limitBytes: number | null = null;
  try {
    limitBytes = (await resolveFileStorageAllowance(scope)).limitBytes;
  } catch (error) {
    logger.warn({ error, userId: scope.userId }, 'File storage meter: plan read failed');
  }
  let usedBytes: number | null = null;
  try {
    usedBytes = await sumFileStorageBytes(scope);
  } catch (error) {
    logger.warn({ error, userId: scope.userId }, 'File storage meter: usage read failed');
  }
  return { usedBytes, limitBytes };
}
