import 'server-only';

import { logger } from '@/lib/logger';
import {
  deleteBackupObject,
  forgetBackupReplicas,
  queueBackupDeletions,
  resolveObjectBackupTarget,
} from '@/lib/server/object-backup';
import { forgetQueuedBackups } from '@/lib/server/object-backup-queue';

/**
 * The backup bucket is a copy of what existed, and an erasure that stops at the
 * primary leaves the subject's objects restorable from it. An erasure is finished only
 * when the copies are gone too, so the caller receives the keys that are left.
 */
export async function eraseBackupCopies(
  keys: ReadonlyArray<string>,
): Promise<{ deleted: number; failedKeys: string[] }> {
  if (keys.length === 0) return { deleted: 0, failedKeys: [] };
  const target = resolveObjectBackupTarget();
  // Before the copies go: a queued key would be copied again, and names the person.
  try {
    await forgetQueuedBackups(keys);
  } catch (error) {
    logger.warn({ error }, 'Erased objects stayed queued for backup; the next run drops them');
  }
  if (!target) return { deleted: 0, failedKeys: [] };

  const removed: string[] = [];
  const failedKeys: string[] = [];
  for (const key of keys) {
    try {
      const outcome = await deleteBackupObject(key, { target });
      if (outcome === 'deleted') removed.push(key);
      else if (outcome === 'absent') removed.push(key);
    } catch (error) {
      failedKeys.push(key);
      logger.warn(
        { error, failedSoFar: failedKeys.length },
        'Failed to delete the backup copy of an erased object; the caller receives its key',
      );
    }
  }

  try {
    await forgetBackupReplicas(removed);
  } catch (error) {
    logger.warn({ error }, 'Backup replica records outlived the objects they tracked');
  }

  return { deleted: removed.length, failedKeys };
}

/**
 * For a purge that has just deleted these files: their copies go in the same run. A copy the store
 * would not delete is put at the head of the next sweep, so the purge itself need not fail. It
 * fails only when that cannot be written down either, and then the caller tries the file again.
 */
export async function deleteBackupCopies(keys: ReadonlyArray<string>): Promise<void> {
  const { failedKeys } = await eraseBackupCopies(keys);
  const target = failedKeys.length > 0 ? resolveObjectBackupTarget() : null;
  if (target) await queueBackupDeletions(failedKeys, target.bucket);
}
