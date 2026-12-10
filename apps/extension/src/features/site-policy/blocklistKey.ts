import { parseBlocklistStrict, urlBlockedBy } from './blockMatch';

/** Where the user's blocked sites are kept. Defined here so the consent layer can read it. */
export const USER_SITE_BLOCKLIST_STORAGE_KEY = 'agi_site_blocklist';

export interface BlockedOriginsStorage {
  get(key: string): Promise<Record<string, unknown>>;
}

/**
 * Whether the user blocked this address: its host, on any scheme or port, or a host above it. An
 * unreadable list blocks everything here, since this guards approvals.
 */
export async function originBlockedByUser(
  origin: string,
  storage: BlockedOriginsStorage = {
    get: (key) =>
      typeof chrome === 'undefined' || !chrome.storage?.local
        ? Promise.resolve({})
        : chrome.storage.local.get(key),
  },
): Promise<boolean> {
  try {
    const stored = await storage.get(USER_SITE_BLOCKLIST_STORAGE_KEY);
    const hosts = parseBlocklistStrict(stored[USER_SITE_BLOCKLIST_STORAGE_KEY]);
    // A list that is damaged is not an empty one: this question guards approvals, so it blocks.
    return hosts === null ? true : urlBlockedBy(origin, hosts);
  } catch {
    return true;
  }
}
