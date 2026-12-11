import 'server-only';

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
 * Only the preferences route changes them, and it knows which scope a write is
 * for. The settings sync carries a whole settings object that a client built in
 * whichever scope it last pulled, so it never reads or writes them: a client in
 * the field cannot move consent between the two whatever it sends.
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
 * The settings as the memory switches are applied. All five are always present
 * with the value the server uses, so a client never keeps a value from the other
 * scope: memory and the three opt-ins are off unless stored on, and saving
 * memories from chats is on unless stored off. In a workspace they are that
 * member's switches for the workspace, off until the member turns them on there,
 * and the personal ones in `capabilities` are not shown. A personal account
 * shows its own `capabilities`, with the same defaults filled in.
 */
export function withAppliedMemorySwitches(
  settings: Record<string, unknown>,
  organizationId: string | null,
): Record<string, unknown> {
  const source = organizationId
    ? asRecord(asRecord(settings[WORKSPACE_MEMORY_SETTINGS_KEY])[organizationId])
    : asRecord(settings['capabilities']);
  const capabilities = { ...asRecord(settings['capabilities']) };
  for (const key of MEMORY_SWITCH_KEYS) delete capabilities[key];
  capabilities['memory'] = source['memory'] === true;
  capabilities['generateFromHistory'] = source['generateFromHistory'] !== false;
  capabilities['allowToolAssistedGeneration'] = source['allowToolAssistedGeneration'] === true;
  capabilities['searchPastChats'] = source['searchPastChats'] === true;
  capabilities['includeSensitiveTopics'] = source['includeSensitiveTopics'] === true;
  return { ...settings, capabilities };
}

/**
 * A `capabilities` object without the five memory switches, or null when
 * nothing else is left. The settings sync uses it in both directions.
 */
export function capabilitiesWithoutMemorySwitches(
  capabilities: Record<string, unknown>,
): Record<string, unknown> | null {
  const remaining = { ...capabilities };
  let removed = false;
  for (const key of MEMORY_SWITCH_KEYS) {
    if (key in remaining) {
      delete remaining[key];
      removed = true;
    }
  }
  if (removed && Object.keys(remaining).length === 0) return null;
  return remaining;
}
