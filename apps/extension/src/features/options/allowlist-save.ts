import { SITE_ALLOWLIST_STORAGE_KEY } from '../../background/policy';
import { blockedHostOf, urlBlockedBy } from '../site-policy/blockMatch';
import { withBlocklistLock } from '../site-policy/blocklistLock';
import {
  USER_SITE_BLOCKLIST_STORAGE_KEY,
  readUserSiteBlocklist,
  type BlocklistStorage,
} from '../site-policy/userBlocklist';
import { sanitizeApprovedSiteOrigins } from './site-allowlist';

/**
 * Saves the approved sites. A block outranks an approval, so approving a site never leaves it blocked
 * by a side door: approving a host that is itself on the blocked list takes it off that list, and the
 * hint says so first; approving a site that sits under a block on another name (`sub.example.com`
 * while `example.com` is blocked) is refused, in words, until that block is removed.
 *
 * A save that only removes approvals needs nothing from the block list: withdrawing an approval works
 * even when that list is damaged. Failing closed is for approving, not for revoking. A block is lifted
 * only for a host this save adds, never for one that is merely still on the list.
 */
export async function saveApprovedSites(
  list: readonly string[],
  storage: BlocklistStorage & {
    get(keys: string | string[]): Promise<Record<string, unknown>>;
  } = chrome.storage.local,
): Promise<void> {
  // Read, change, write under the lock every writer of the block list takes.
  await withBlocklistLock(() => saveLocked(list, storage));
}

async function saveLocked(
  list: readonly string[],
  storage: BlocklistStorage & { get(keys: string | string[]): Promise<Record<string, unknown>> },
): Promise<void> {
  const approved = sanitizeApprovedSiteOrigins([...list]);
  const stored = await storage.get(SITE_ALLOWLIST_STORAGE_KEY);
  const current = sanitizeApprovedSiteOrigins(stored[SITE_ALLOWLIST_STORAGE_KEY]);
  const added = approved.filter((entry) => !current.includes(entry));
  if (added.length === 0) {
    await storage.set({ [SITE_ALLOWLIST_STORAGE_KEY]: approved });
    return;
  }
  let blocked: string[];
  try {
    blocked = await readUserSiteBlocklist(storage, { failClosed: true });
  } catch {
    throw new Error(
      'Your blocked-sites list is damaged, so nothing can be approved. Use "Reset blocked sites" under Blocked sites, then try again.',
    );
  }
  for (const origin of added) {
    const host = blockedHostOf(origin);
    const covering = blocked.find((entry) => urlBlockedBy(origin, [entry]));
    if (covering !== undefined && covering !== host)
      throw new Error(
        `${origin} is blocked because you blocked ${covering}. Remove that block first, then approve it.`,
      );
  }
  await storage.set({
    [SITE_ALLOWLIST_STORAGE_KEY]: approved,
    // Approving a site's own host takes that host off the blocked list; a block above it stands.
    [USER_SITE_BLOCKLIST_STORAGE_KEY]: blocked.filter(
      (host) => !added.some((origin) => blockedHostOf(origin) === host),
    ),
  });
}
