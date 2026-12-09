import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * Where a member's memory switches for one workspace live in their settings:
 * `settings.workspace_memory[organizationId]`, the same five switches as
 * `capabilities`. Consent given in a personal account does not carry into a
 * workspace, so a workspace starts every member with memory off until that
 * member turns it on there. See docs/decisions/2026-12-09-workspace-memory-per-member.md.
 */
export const WORKSPACE_MEMORY_SETTINGS_KEY = 'workspace_memory';

/**
 * Drops one member's stored switches for a workspace when they leave it or are
 * removed, so a member added again starts with memory off. The membership read
 * already closes the workspace for someone who is not an active member; this
 * removes what the closed read would otherwise let a re-added member resume.
 */
export async function clearWorkspaceMemorySwitches(
  db: Pick<DatabaseAdapter, 'execute'>,
  userId: string,
  organizationId: string,
): Promise<void> {
  await db.execute(
    `update public.user_settings
        set settings = settings #- array['${WORKSPACE_MEMORY_SETTINGS_KEY}', $2::text],
            updated_at = timezone('utc'::text, now())
      where user_id = $1
        and jsonb_exists(settings -> '${WORKSPACE_MEMORY_SETTINGS_KEY}', $2::text)`,
    [userId, organizationId],
  );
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
