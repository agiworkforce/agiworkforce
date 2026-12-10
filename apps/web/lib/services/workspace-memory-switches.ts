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
 * The five memory switches. In a personal account they live in `capabilities`;
 * in a workspace they live per workspace in `workspace_memory[organizationId]`.
 * Every route that reads or writes `capabilities` goes through the helpers
 * below, so a client cannot move consent between the two whatever it sends.
 */
export const MEMORY_SWITCH_KEYS = [
  'memory',
  'generateFromHistory',
  'allowToolAssistedGeneration',
  'searchPastChats',
  'includeSensitiveTopics',
] as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** The memory switches a `capabilities` object carries, booleans only. */
export function memorySwitchesIn(capabilities: unknown): Record<string, boolean> {
  const sent = asRecord(capabilities);
  const switches: Record<string, boolean> = {};
  for (const key of MEMORY_SWITCH_KEYS) {
    if (typeof sent[key] === 'boolean') switches[key] = sent[key];
  }
  return switches;
}

/**
 * The settings as one workspace reads them: the memory switches are that
 * member's switches for the workspace, off until the member turns them on
 * there, and the personal ones in `capabilities` are not shown. All five are
 * always present with the value the server applies, so a client never keeps a
 * personal value the server does not use: memory and the three opt-ins are off
 * unless stored on, and saving memories from chats is on unless stored off.
 */
export function withWorkspaceMemorySwitches(
  settings: Record<string, unknown>,
  organizationId: string | null,
): Record<string, unknown> {
  if (!organizationId) return settings;
  const workspace = asRecord(asRecord(settings[WORKSPACE_MEMORY_SETTINGS_KEY])[organizationId]);
  const capabilities = { ...asRecord(settings['capabilities']) };
  for (const key of MEMORY_SWITCH_KEYS) delete capabilities[key];
  capabilities['memory'] = workspace['memory'] === true;
  capabilities['generateFromHistory'] = workspace['generateFromHistory'] !== false;
  capabilities['allowToolAssistedGeneration'] = workspace['allowToolAssistedGeneration'] === true;
  capabilities['searchPastChats'] = workspace['searchPastChats'] === true;
  capabilities['includeSensitiveTopics'] = workspace['includeSensitiveTopics'] === true;
  return { ...settings, capabilities };
}

/**
 * Splits the memory switches out of an incoming `capabilities` object when a
 * workspace is active, so the sync writes them to that workspace's record and
 * leaves the personal ones as stored. A personal account passes through whole.
 */
export function routeSyncedMemorySwitches(
  incoming: Record<string, unknown>,
  organizationId: string | null,
): { safeIncoming: Record<string, unknown>; workspaceMemorySwitches: Record<string, boolean> } {
  const capabilities = incoming['capabilities'];
  if (!organizationId || !capabilities || typeof capabilities !== 'object') {
    return { safeIncoming: incoming, workspaceMemorySwitches: {} };
  }
  const workspaceMemorySwitches = memorySwitchesIn(capabilities);
  const remaining = { ...(capabilities as Record<string, unknown>) };
  for (const key of MEMORY_SWITCH_KEYS) delete remaining[key];
  const { capabilities: _routed, ...others } = incoming;
  return {
    safeIncoming:
      Object.keys(remaining).length > 0 ? { ...others, capabilities: remaining } : others,
    workspaceMemorySwitches,
  };
}

/**
 * Drops one member's stored switches for a workspace when they leave it or are
 * removed, so a member added again starts with memory off. The membership read
 * already closes the workspace for someone who is not an active member; this
 * removes what the closed read would otherwise let a re-added member resume.
 *
 * Pass the service handle: `user_settings` is row-level secured to its owner, so
 * on an administrator's own handle this statement matches nothing and reports
 * nothing. It reads the row back and throws if the record is still there, so a
 * handle that cannot reach it cannot report success.
 */
export async function clearWorkspaceMemorySwitches(
  db: Pick<DatabaseAdapter, 'query'>,
  userId: string,
  organizationId: string,
): Promise<void> {
  await db.query(
    `update public.user_settings
        set settings = settings #- array['${WORKSPACE_MEMORY_SETTINGS_KEY}', $2::text],
            updated_at = timezone('utc'::text, now())
      where user_id = $1
        and jsonb_exists(settings -> '${WORKSPACE_MEMORY_SETTINGS_KEY}', $2::text)
      returning user_id`,
    [userId, organizationId],
  );
  const remaining = await db.query<{ user_id: string }>(
    `select user_id
       from public.user_settings
      where user_id = $1
        and jsonb_exists(settings -> '${WORKSPACE_MEMORY_SETTINGS_KEY}', $2::text)
      limit 1`,
    [userId, organizationId],
  );
  if (remaining.length > 0) {
    throw new Error('the stored switches for this workspace are still there after the delete');
  }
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
