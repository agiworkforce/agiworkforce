import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { getNeonDb } from '@/lib/server/neon-db';
import { WORKSPACE_MEMORY_SETTINGS_KEY } from './workspace-memory-switches';

/**
 * The service-handle half of the workspace memory switches: clearing a member's
 * stored switches when they leave a workspace, and reading back that the clear
 * landed. Only the membership-removal, directory-sync and erasure paths import
 * it; the routes a person calls read and write their own switches on their own
 * handle through `workspace-memory-switches.ts`, which reaches no service handle.
 */

/** Members cleared per statement, so a very large directory is a few statements, not one per member. */
export const MEMORY_SWITCH_CLEAR_CHUNK = 500;

/**
 * Reads back, on the service handle, whether any of these members still hold a stored record for
 * the workspace. The service handle sees every `user_settings` row, whatever handle did the
 * delete: the table is row-level secured to its owner, so a read on an administrator's own handle
 * would match nothing for another member and report a clean state that is not true.
 */
async function stillStoredFor(
  userIds: readonly string[],
  organizationId: string,
): Promise<boolean> {
  const single = userIds.length === 1;
  const remaining = await getNeonDb().query<{ user_id: string }>(
    `select user_id
       from public.user_settings
      where ${single ? 'user_id = $1' : 'user_id = any($1::text[])'}
        and jsonb_exists(settings -> '${WORKSPACE_MEMORY_SETTINGS_KEY}', $2::text)
      limit 1`,
    [single ? userIds[0] : userIds, organizationId],
  );
  return remaining.length > 0;
}

const STILL_THERE = 'the stored switches for this workspace are still there after the delete';

/**
 * Drops one member's stored switches for a workspace when they leave it or are
 * removed, so a member added again starts with memory off. The membership read
 * already closes the workspace for someone who is not an active member; this
 * removes what the closed read would otherwise let a re-added member resume.
 *
 * It takes no handle: `user_settings` is row-level secured to its owner, so on
 * an administrator's own handle the delete would match nothing and report
 * nothing. Both the delete and the read-back run on the service handle, so a
 * delete that reached nothing throws instead of reporting success.
 */
export async function clearWorkspaceMemorySwitches(
  userId: string,
  organizationId: string,
): Promise<void> {
  await getNeonDb().query(
    `update public.user_settings
        set settings = settings #- array['${WORKSPACE_MEMORY_SETTINGS_KEY}', $2::text],
            updated_at = timezone('utc'::text, now())
      where user_id = $1
        and jsonb_exists(settings -> '${WORKSPACE_MEMORY_SETTINGS_KEY}', $2::text)
      returning user_id`,
    [userId, organizationId],
  );
  if (await stillStoredFor([userId], organizationId)) throw new Error(STILL_THERE);
}

/**
 * Drops many members' stored switches for a workspace, a few set-based statements
 * for a whole directory instead of two per member. It takes no handle: both the
 * delete and the read-back run on the service handle, so the read-back is a real
 * check. Every chunk is tried before it throws. Call it after the members'
 * credentials are revoked, never before.
 */
export async function clearWorkspaceMemorySwitchesForMembers(
  userIds: readonly string[],
  organizationId: string,
): Promise<void> {
  const db = getNeonDb();
  const failures: string[] = [];
  for (let start = 0; start < userIds.length; start += MEMORY_SWITCH_CLEAR_CHUNK) {
    const chunk = userIds.slice(start, start + MEMORY_SWITCH_CLEAR_CHUNK);
    try {
      await db.query(
        `update public.user_settings
            set settings = settings #- array['${WORKSPACE_MEMORY_SETTINGS_KEY}', $2::text],
                updated_at = timezone('utc'::text, now())
          where user_id = any($1::text[])
            and jsonb_exists(settings -> '${WORKSPACE_MEMORY_SETTINGS_KEY}', $2::text)`,
        [chunk, organizationId],
      );
      if (await stillStoredFor(chunk, organizationId)) failures.push(STILL_THERE);
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (failures.length > 0) throw new Error(failures[0]);
}

/**
 * Drops every member's stored switches for a workspace that is being erased.
 * Runs while the membership rows still exist, so a retry after a partial purge
 * finds the same members.
 */
export async function clearWorkspaceMemorySwitchesForOrganization(
  db: Pick<DatabaseAdapter, 'execute'>,
  organizationId: string,
): Promise<void> {
  await db.execute(
    `update public.user_settings
        set settings = settings #- array['${WORKSPACE_MEMORY_SETTINGS_KEY}', $1::text],
            updated_at = timezone('utc'::text, now())
      where user_id in (
              select user_id from public.organization_members where organization_id = $1
            )
        and jsonb_exists(settings -> '${WORKSPACE_MEMORY_SETTINGS_KEY}', $1::text)`,
    [organizationId],
  );
}
