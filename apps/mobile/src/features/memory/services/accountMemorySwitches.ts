import { useCloudSettingsStore } from '@/stores/settings/cloudSettingsStore';

/**
 * Puts the memory switches the account endpoint returns into the cloud settings store, for
 * whichever scope the server resolves (the personal account or the active workspace). A switch
 * the server leaves out is off, except saving memories from chats, which is on: the server
 * applies the same defaults, so a value kept from the scope viewed before is never shown.
 * The settings sync does not carry these, so this is the only way they reach the store.
 */
export function applyAccountMemorySwitches(settings: unknown): void {
  const stored =
    settings && typeof settings === 'object' && !Array.isArray(settings)
      ? (settings as Record<string, unknown>)
      : {};
  const cloud = useCloudSettingsStore.getState();
  cloud.setMemoryEnabled(stored['memory'] === true);
  cloud.setReferencePastChats(stored['searchPastChats'] === true);
  cloud.setGenerateMemoryFromHistory(stored['generateFromHistory'] !== false);
  cloud.setIncludeSensitiveTopics(stored['includeSensitiveTopics'] === true);
}
