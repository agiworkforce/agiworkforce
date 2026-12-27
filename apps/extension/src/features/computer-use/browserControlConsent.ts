import { normalizeApprovedSiteOrigin } from '../options/site-allowlist';
import { taskSiteGrants } from './taskSiteGrants';
import { readUserSiteAllowlist } from '../site-policy/store';
import {
  ACCOUNT_ORIGIN_REFUSAL,
  isExtensionAccountOrigin,
  isLoopbackOrigin,
} from './accountOrigins';
import { classifySensitiveSite } from './approvalPolicy';
import { originBlockedByUser } from '../site-policy/blocklistKey';
import { readOriginAddress } from '../site-policy/servedAddresses';

export const BROWSER_CONTROL_CONSENT_STORAGE_KEY = 'agi_cu_browser_control_consent';

export const BROWSER_CONTROL_CONSENT_HEADLINE = 'AGI will be able to read and control this site';

export const BROWSER_CONTROL_CONSENT_BODY =
  'Approving a site lets AGI click, type, move between pages, read the page and take screenshots ' +
  'in your signed-in session there while a task runs. Chrome shows a banner while AGI is working ' +
  'in the tab. Local addresses such as localhost are already allowed, so this approval is the ' +
  'only check there. Approve only sites you trust with that session, and remove the site to ' +
  'revoke it.';

export interface BrowserControlConsentStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

function chromeStorage(): BrowserControlConsentStorage {
  return {
    get: (key) => chrome.storage.local.get(key) as Promise<Record<string, unknown>>,
    set: (items) => chrome.storage.local.set(items),
  };
}

export function sanitizeBrowserControlConsent(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value.map(normalizeApprovedSiteOrigin).filter((origin): origin is string => origin !== null),
    ),
  ].sort();
}

export async function readBrowserControlConsent(
  storage: BrowserControlConsentStorage = chromeStorage(),
): Promise<string[]> {
  const result = await storage.get(BROWSER_CONTROL_CONSENT_STORAGE_KEY);
  return sanitizeBrowserControlConsent(result?.[BROWSER_CONTROL_CONSENT_STORAGE_KEY]);
}

export function browserControlHostPattern(origin: string): string | null {
  const normalized = normalizeApprovedSiteOrigin(origin);
  return normalized === null ? null : `${normalized}/*`;
}

export interface BrowserControlPermissions {
  contains(permissions: chrome.permissions.Permissions): Promise<boolean>;
  request(permissions: chrome.permissions.Permissions): Promise<boolean>;
  remove(permissions: chrome.permissions.Permissions): Promise<boolean>;
}

function chromePermissions(): BrowserControlPermissions {
  return {
    contains: (permissions) => chrome.permissions.contains(permissions),
    request: (permissions) => chrome.permissions.request(permissions),
    remove: (permissions) => chrome.permissions.remove(permissions),
  };
}

/**
 * Whether Chrome itself has granted this extension host access to `origin`.
 *
 * `chrome.debugger.attach` takes a bare tab id and needs no host permission, so
 * without this check the only thing standing between the DevTools Protocol and
 * an arbitrary origin is a record in the extension's own storage, invisible to
 * Chrome, to chrome://extensions, and to a Web Store reviewer. Fails closed.
 */
export async function hasBrowserControlHostPermission(
  origin: string,
  permissions: BrowserControlPermissions = chromePermissions(),
): Promise<boolean> {
  const pattern = browserControlHostPattern(origin);
  if (!pattern) return false;
  try {
    return await permissions.contains({ origins: [pattern] });
  } catch {
    return false;
  }
}

/**
 * Asks Chrome for host access to `origin`. Must be called from a foreground
 * extension page inside a user gesture, and must be the first await in that
 * handler, an earlier await spends the gesture and Chrome refuses.
 */
export async function requestBrowserControlHostPermission(
  origin: string,
  permissions: BrowserControlPermissions = chromePermissions(),
): Promise<boolean> {
  const pattern = browserControlHostPattern(origin);
  if (!pattern) return false;
  try {
    return await permissions.request({ origins: [pattern] });
  } catch {
    return false;
  }
}

export async function removeBrowserControlHostPermission(
  origin: string,
  permissions: BrowserControlPermissions = chromePermissions(),
): Promise<void> {
  const pattern = browserControlHostPattern(origin);
  if (!pattern) return;
  try {
    await permissions.remove({ origins: [pattern] });
  } catch {
    // A pattern covered by a required host permission cannot be removed; the
    // stored record is revoked regardless, which is what gates the run.
  }
}

/**
 * The gate every computer-use entry point consults. Both halves must hold: the
 * in-extension record that the user read the DevTools-Protocol warning, and the
 * host grant. Chrome grants the AGI account, API and sign-in origins and any
 * loopback port at install, so the host half proves nothing there: the account
 * origins are refused outright and loopback rests on the stored record alone.
 */
export async function hasBrowserControlConsent(
  origin: string,
  storage: BrowserControlConsentStorage = chromeStorage(),
  permissions: BrowserControlPermissions = chromePermissions(),
  /** The task that asks, or undefined for none: a site allowed for another task never counts. */
  task: string | undefined,
): Promise<boolean> {
  const normalized = normalizeApprovedSiteOrigin(origin);
  if (!normalized || isExtensionAccountOrigin(normalized)) return false;
  if (!taskSiteGrants.covers(task, normalized)) {
    const granted = await readBrowserControlConsent(storage);
    if (!granted.includes(normalized) && !(await allSitesApprovalCovers(normalized, storage)))
      return false;
  }
  return hasBrowserControlHostPermission(normalized, permissions);
}

/**
 * The one approval a user gives during onboarding: AGI may work on ordinary websites. It is
 * a record in this extension's own storage next to Chrome's own host grant, and it is only
 * worth anything where both hold, which is why `hasBrowserControlConsent` still checks Chrome
 * for the exact origin. It never covers the AGI account origins, a local page, or a site
 * the product classes as sensitive; those keep their own approval.
 */
export const ALL_SITES_APPROVAL_STORAGE_KEY = 'agi_cu_all_sites_approval';
export const ALL_SITES_CARD_DISMISSED_STORAGE_KEY = 'agi_all_sites_card_dismissed';
export const ALL_SITES_ORIGIN_PATTERNS: readonly string[] = ['http://*/*', 'https://*/*'];

export async function readAllSitesApproval(
  storage: BrowserControlConsentStorage = chromeStorage(),
): Promise<boolean> {
  try {
    return (
      (await storage.get(ALL_SITES_APPROVAL_STORAGE_KEY))?.[ALL_SITES_APPROVAL_STORAGE_KEY] === true
    );
  } catch {
    return false;
  }
}

export async function writeAllSitesApproval(
  approved: boolean,
  storage: BrowserControlConsentStorage = chromeStorage(),
): Promise<void> {
  await storage.set({ [ALL_SITES_APPROVAL_STORAGE_KEY]: approved });
}

/** Whether an origin is an ordinary website, the only kind the one approval covers. */
export function isOrdinaryWebsite(origin: string): boolean {
  const normalized = normalizeApprovedSiteOrigin(origin);
  return (
    normalized !== null &&
    !isExtensionAccountOrigin(normalized) &&
    !isLoopbackOrigin(normalized) &&
    classifySensitiveSite(normalized) === null
  );
}

export async function allSitesApprovalCovers(
  origin: string,
  storage: BrowserControlConsentStorage = chromeStorage(),
): Promise<boolean> {
  // The user's blocklist outranks every approval, and is read at the moment of the question.
  if (!isOrdinaryWebsite(origin)) return false;
  // Only an origin seen served from a public address is ordinary; one never seen is not covered.
  if ((await readOriginAddress(origin).catch(() => 'local' as const)) !== 'public') return false;
  if (await originBlockedByUser(origin, storage)) return false;
  return readAllSitesApproval(storage);
}

/**
 * Reading a sensitive-class site (banking, health, sign-in, password manager) is approved on
 * its own, apart from controlling it: this list holds the sites the user let AGI read, and
 * control approval covers reading too, but reading never grants control.
 */
export const SENSITIVE_READ_APPROVALS_STORAGE_KEY = 'agi_sensitive_read_sites';

export async function readSensitiveReadApprovals(
  storage: BrowserControlConsentStorage = chromeStorage(),
): Promise<string[]> {
  try {
    const stored = await storage.get(SENSITIVE_READ_APPROVALS_STORAGE_KEY);
    return sanitizeBrowserControlConsent(stored?.[SENSITIVE_READ_APPROVALS_STORAGE_KEY]);
  } catch {
    return [];
  }
}

export async function writeSensitiveReadApproval(
  origin: string,
  storage: BrowserControlConsentStorage = chromeStorage(),
): Promise<void> {
  const normalized = normalizeApprovedSiteOrigin(origin);
  if (!normalized || isExtensionAccountOrigin(normalized)) return;
  const current = await readSensitiveReadApprovals(storage);
  if (current.includes(normalized)) return;
  await storage.set({
    [SENSITIVE_READ_APPROVALS_STORAGE_KEY]: sanitizeBrowserControlConsent([...current, normalized]),
  });
}

export async function originApprovedForSensitiveRead(
  origin: string,
  storage: BrowserControlConsentStorage = chromeStorage(),
): Promise<boolean> {
  const normalized = normalizeApprovedSiteOrigin(origin);
  if (!normalized) return false;
  if ((await readSensitiveReadApprovals(storage)).includes(normalized)) return true;
  return originApprovedForBrowserControl(normalized).catch(() => false);
}

/**
 * Asks Chrome for every http and https site at once. Call it first in a click handler:
 * an earlier await spends the gesture and Chrome refuses.
 */
export function requestAllSitesPermission(
  permissions: BrowserControlPermissions = chromePermissions(),
): Promise<boolean> {
  return permissions.request({ origins: [...ALL_SITES_ORIGIN_PATTERNS] }).catch(() => false);
}

export async function hasAllSitesPermission(
  permissions: BrowserControlPermissions = chromePermissions(),
): Promise<boolean> {
  try {
    return await permissions.contains({ origins: [...ALL_SITES_ORIGIN_PATTERNS] });
  } catch {
    return false;
  }
}

export async function removeAllSitesPermission(
  permissions: BrowserControlPermissions = chromePermissions(),
): Promise<void> {
  try {
    await permissions.remove({ origins: [...ALL_SITES_ORIGIN_PATTERNS] });
  } catch {
    // A pattern Chrome will not remove stays; the record is what gates the run.
  }
}

export async function originApprovedForBrowserControl(
  origin: string,
  readAllowlist: () => Promise<string[]> = readUserSiteAllowlist,
  consent: (origin: string) => Promise<boolean> = (value) =>
    hasBrowserControlConsent(value, undefined, undefined, undefined),
  allSites: (origin: string) => Promise<boolean> = (value) =>
    allSitesApprovalCovers(value).catch(() => false),
): Promise<boolean> {
  const [allowlist, controlled, everywhere] = await Promise.all([
    readAllowlist(),
    consent(origin).catch(() => false),
    allSites(origin),
  ]);
  return (allowlist.includes(origin) || everywhere) && controlled;
}

/**
 * The same question for one task: a grant for it stands in for the browser-control record, never for
 * the approved-sites list.
 */
export function originApprovedForTask(
  origin: string,
  task: string | undefined,
  allSites?: (origin: string) => Promise<boolean>,
): Promise<boolean> {
  return originApprovedForBrowserControl(
    origin,
    readUserSiteAllowlist,
    (site) => hasBrowserControlConsent(site, undefined, undefined, task),
    allSites,
  );
}

export async function grantBrowserControlConsent(
  origin: string,
  storage: BrowserControlConsentStorage = chromeStorage(),
): Promise<void> {
  const normalized = normalizeApprovedSiteOrigin(origin);
  if (!normalized) throw new Error('Browser control can only be granted to an http(s) origin.');
  if (isExtensionAccountOrigin(normalized)) throw new Error(ACCOUNT_ORIGIN_REFUSAL);
  const granted = await readBrowserControlConsent(storage);
  if (granted.includes(normalized)) return;
  await storage.set({
    [BROWSER_CONTROL_CONSENT_STORAGE_KEY]: sanitizeBrowserControlConsent([...granted, normalized]),
  });
}

export async function revokeBrowserControlConsent(
  origin: string,
  storage: BrowserControlConsentStorage = chromeStorage(),
): Promise<void> {
  const normalized = normalizeApprovedSiteOrigin(origin);
  if (!normalized) return;
  const granted = await readBrowserControlConsent(storage);
  if (!granted.includes(normalized)) return;
  await storage.set({
    [BROWSER_CONTROL_CONSENT_STORAGE_KEY]: granted.filter((entry) => entry !== normalized),
  });
}

export function browserControlConsentRequiredMessage(origin: string): string {
  return (
    `${origin} has not been granted full Chrome DevTools Protocol control. ` +
    'Open the AGI extension options, add the site, confirm "Grant full browser control", and ' +
    'accept the site-access prompt Chrome shows, before starting computer use.'
  );
}
