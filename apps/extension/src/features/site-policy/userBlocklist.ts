import { withBlocklistLock } from './blocklistLock';
import { SITE_ALLOWLIST_STORAGE_KEY } from '../../background/policy';
import {
  BROWSER_CONTROL_CONSENT_STORAGE_KEY,
  SENSITIVE_READ_APPROVALS_STORAGE_KEY,
  removeBrowserControlHostPermission,
  revokeBrowserControlConsent,
} from '../computer-use/browserControlConsent';
import { sanitizeApprovedSiteOrigins } from '../options/site-allowlist';
import {
  blockRefusal,
  blockedHostOf,
  parseBlocklistStrict,
  hostBlockedBy,
  urlBlockedBy,
} from './blockMatch';

import { USER_SITE_BLOCKLIST_STORAGE_KEY } from './blocklistKey';

export { USER_SITE_BLOCKLIST_STORAGE_KEY };

const CONSENT_KEY = BROWSER_CONTROL_CONSENT_STORAGE_KEY;
const SENSITIVE_READ_KEY = SENSITIVE_READ_APPROVALS_STORAGE_KEY;

export interface BlocklistStorage {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export interface BlockedSiteGrants {
  revokeConsent(origin: string): Promise<void>;
  removeHostPermission(origin: string): Promise<void>;
}

function chromeLocal(): BlocklistStorage {
  return {
    // A context with no storage API at all (a unit test, never the extension) has no list; a read that
    // fails or a value that is malformed is another matter and is never taken for an empty list.
    get: (keys) =>
      typeof chrome === 'undefined' || !chrome.storage?.local
        ? Promise.resolve({})
        : chrome.storage.local.get(keys),
    set: (items) => chrome.storage.local.set(items),
  };
}

const CHROME_GRANTS: BlockedSiteGrants = {
  revokeConsent: (origin) => revokeBrowserControlConsent(origin),
  removeHostPermission: (origin) => removeBrowserControlHostPermission(origin),
};

/** The host to store for a typed address: no scheme, port or path. */
export function blockedSiteHost(value: string): string | null {
  return blockedHostOf(value);
}

/**
 * The list as hosts. A list that cannot be read, or whose stored value is malformed, is not an empty
 * list: with `failClosed` it throws, so no caller treats it as "nothing is blocked" and no write puts
 * an empty list over it.
 */
export async function readUserSiteBlocklist(
  storage: BlocklistStorage = chromeLocal(),
  options: { failClosed?: boolean } = {},
): Promise<string[]> {
  try {
    const stored = await storage.get(USER_SITE_BLOCKLIST_STORAGE_KEY);
    const hosts = parseBlocklistStrict(stored[USER_SITE_BLOCKLIST_STORAGE_KEY]);
    if (hosts === null) throw new Error('Site permissions are unavailable.');
    return hosts;
  } catch {
    if (options.failClosed) throw new Error('Site permissions are unavailable.');
    return [];
  }
}

/** Whether the address is on a blocked host. A list that cannot be read blocks everything. */
export async function isUserBlockedSite(
  url: string,
  storage: BlocklistStorage = chromeLocal(),
): Promise<boolean> {
  if (!blockedHostOf(url)) return false;
  try {
    return urlBlockedBy(url, await readUserSiteBlocklist(storage, { failClosed: true }));
  } catch {
    return true;
  }
}

/**
 * Blocks a host (and every host below it, on every scheme and port) and takes back every approval
 * under it. One read asks for all the keys it needs, so a key not asked for is never written back as
 * empty; a list that cannot be read is never overwritten.
 */
export async function blockSite(
  address: string,
  storage: BlocklistStorage = chromeLocal(),
  grants: BlockedSiteGrants = CHROME_GRANTS,
): Promise<string[]> {
  return withBlocklistLock(() => blockSiteLocked(address, storage, grants));
}

async function blockSiteLocked(
  address: string,
  storage: BlocklistStorage,
  grants: BlockedSiteGrants,
): Promise<string[]> {
  const refusal = blockRefusal(address);
  if (refusal) throw new Error(refusal);
  const host = blockedHostOf(address)!;
  // One read of every key this needs: the list itself is read from the same answer as the approvals,
  // so what is checked and what is written back come from one moment.
  let stored: Record<string, unknown>;
  try {
    stored = await storage.get([
      USER_SITE_BLOCKLIST_STORAGE_KEY,
      SITE_ALLOWLIST_STORAGE_KEY,
      CONSENT_KEY,
      SENSITIVE_READ_KEY,
    ]);
  } catch {
    throw new Error('Site permissions are unavailable.');
  }
  const blocked = parseBlocklistStrict(stored[USER_SITE_BLOCKLIST_STORAGE_KEY]);
  if (blocked === null) throw new Error('Site permissions are unavailable.');
  const allowlist = sanitizeApprovedSiteOrigins(stored[SITE_ALLOWLIST_STORAGE_KEY]);
  const consent = sanitizeApprovedSiteOrigins(stored[CONSENT_KEY]);
  const sensitive = sanitizeApprovedSiteOrigins(stored[SENSITIVE_READ_KEY]);
  const under = (origin: string): boolean => hostBlockedBy(blockedHostOf(origin) ?? '', [host]);
  const next = blocked.includes(host) ? blocked : [...blocked, host];
  await storage.set({
    [USER_SITE_BLOCKLIST_STORAGE_KEY]: next,
    [SITE_ALLOWLIST_STORAGE_KEY]: allowlist.filter((entry) => !under(entry)),
    // An approval recorded before the block does not survive it: consent and the sensitive-read
    // approvals under the host go with the allowlist entries.
    [CONSENT_KEY]: consent.filter((entry) => !under(entry)),
    [SENSITIVE_READ_KEY]: sensitive.filter((entry) => !under(entry)),
  });
  for (const origin of new Set([...allowlist, ...consent].filter(under))) {
    await grants.revokeConsent(origin);
    await grants.removeHostPermission(origin);
  }
  return next;
}

export async function unblockSite(
  address: string,
  storage: BlocklistStorage = chromeLocal(),
): Promise<string[]> {
  return withBlocklistLock(() => unblockSiteLocked(address, storage));
}

async function unblockSiteLocked(address: string, storage: BlocklistStorage): Promise<string[]> {
  const host = blockedHostOf(address);
  const current = await readUserSiteBlocklist(storage, { failClosed: true });
  const next = current.filter((entry) => entry !== host);
  await storage.set({ [USER_SITE_BLOCKLIST_STORAGE_KEY]: next });
  return next;
}

/**
 * Rewrites the blocked-sites list as a clean empty one. It is the way out when the stored value is
 * damaged, which block, unblock and save all refuse to write over. It loses the whole list, including
 * any entry that could not be read, and the caller asks first and says so.
 */
export async function resetUserSiteBlocklist(
  storage: BlocklistStorage = chromeLocal(),
): Promise<string[]> {
  return withBlocklistLock(async () => {
    await storage.set({ [USER_SITE_BLOCKLIST_STORAGE_KEY]: [] });
    return [];
  });
}
