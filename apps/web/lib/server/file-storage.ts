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

export async function sumFileStorageBytes(scope: FileStorageScope): Promise<number> {
  const [row] = await scope.db.query<{ total: string | number | null }>(
    `select
       (select coalesce(sum(m.byte_size + ${pagePreviewBytesSql('m')}), 0)
          from public.media_assets m
         where m.user_id = $1
           and m.organization_id is not distinct from $2::uuid
           and (not m.temporary_chat
             or (m.byte_size > $3
               and (m.metadata ->> 'source' = 'chat-attachment'
                 or m.storage_pathname like 'chat-attachments/%')))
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

/**
 * Admits a copy of a project's sources against the file storage cap inside the
 * transaction that inserts it. The lock is per account and workspace and taken
 * before anything is inserted, so two copies running at once take turns and the
 * second one, reading at read committed after the wait, counts the first one's
 * rows. Only copies take this lock: an upload checks the cap through
 * `assertFileStorageAvailable` without it, so an upload and a copy admitted at
 * the same moment can together still pass the cap.
 */
export async function assertProjectCopyFitsFileStorage(
  tx: DatabaseAdapter,
  scope: Omit<FileStorageScope, 'db'>,
  sourceProjectId: string,
  allowance: FileStorageAllowance,
): Promise<void> {
  if (allowance.limitBytes === null) return;
  await tx.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [
    `agi:file-storage:${scope.userId}:${scope.organizationId ?? 'personal'}`,
  ]);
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
