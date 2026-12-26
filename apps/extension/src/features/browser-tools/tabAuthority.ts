import { t } from '../../i18n';
import { classifySensitiveSite } from '../computer-use/approvalPolicy';
import {
  browserControlConsentRequiredMessage,
  hasBrowserControlConsent,
  allSitesApprovalCovers,
  hasBrowserControlHostPermission,
  originApprovedForBrowserControl,
  originApprovedForSensitiveRead,
  readAllSitesApproval,
} from '../computer-use/browserControlConsent';
import { normalizeApprovedSiteOrigin } from '../options/site-allowlist';
import {
  assertSiteAccess,
  BrowserSitePermissionRequired,
  readAdminSitePolicy,
} from '../site-policy/store';
import { taskSiteGrants } from '../computer-use/taskSiteGrants';
import { isUserBlockedSite } from '../site-policy/userBlocklist';
import {
  ACCOUNT_ORIGIN_REFUSAL,
  isExtensionAccountOrigin,
  isLoopbackOrigin,
} from '../computer-use/accountOrigins';
import { evaluateSitePolicy, sitePolicyDenialMessage } from '@agiworkforce/types';
import type { BrowserProfileCapability } from '@agiworkforce/types';

export const SITE_NOT_APPROVED_FOR_BROWSER_TOOLS =
  'is not on your AGI approved-sites list. Open the extension options, ' +
  'add this origin under "Approved sites", then try again.';

export interface AuthorizedTab {
  readonly tabId: number;
  readonly origin: string;
  readonly url: string;
}

export interface AuthorizedTabSnapshot {
  readonly authorized: AuthorizedTab;
  readonly tab: chrome.tabs.Tab;
}

export async function readAuthorizedBrowserTab(
  tabId: number,
  options: {
    assertCurrent: () => void | Promise<void>;
    reauthorizeNavigation: (snapshot: AuthorizedTabSnapshot) => boolean | Promise<boolean>;
    run: RunSiteApproval;
  },
): Promise<AuthorizedTabSnapshot> {
  const read = async (): Promise<AuthorizedTabSnapshot> => {
    await options.assertCurrent();
    const authorized = await authorizeBrowserToolTab(tabId, options.run);
    await options.assertCurrent();
    const tab = await chrome.tabs.get(tabId);
    await options.assertCurrent();
    return { authorized, tab };
  };
  let snapshot = await read();
  if (
    snapshot.tab.url !== snapshot.authorized.url &&
    (await options.reauthorizeNavigation(snapshot))
  )
    snapshot = await read();
  if (snapshot.tab.url !== snapshot.authorized.url)
    throw new Error('The browser tab changed while its access was being verified.');
  return snapshot;
}

/**
 * The gate every download, console and network capability passes before it
 * touches a tab, held to the same bar as click and type: the tab's live origin
 * must be admitted by the site policy AND carry the separate browser-control
 * grant.
 *
 * It reads the tab's URL at call time rather than trusting a caller-supplied
 * origin, so a tab that navigated off an approved origin after the panel
 * rendered fails here instead of leaking the new origin's page data.
 */
export async function authorizeBrowserToolTab(
  tabId: number,
  run: RunSiteApproval,
): Promise<AuthorizedTab> {
  let tab: chrome.tabs.Tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    throw new Error('Tab not found.');
  }
  const url = typeof tab.url === 'string' ? tab.url : '';
  if (!url) throw new Error('Tab has no URL.');
  const { origin } = await authorizeBrowserToolUrl(url, run);
  return { tabId, origin, url };
}

/**
 * The same bar for an address a command is about to open: navigating is how a
 * page's injected text would carry data off to a site nobody approved, so the
 * destination must be admitted exactly as the tab it leaves.
 */
export async function authorizeBrowserToolUrl(
  url: string,
  run: RunSiteApproval,
): Promise<Omit<AuthorizedTab, 'tabId'>> {
  const authorized = await authorizeBrowserToolCapability(url, 'automation', run);

  let granted = false;
  try {
    // A site the running task itself approved (a frame's card) counts for that task only; Chrome's own
    // site access must still hold for it.
    granted = approvedByRun(run, authorized.origin)
      ? await hasBrowserControlHostPermission(authorized.origin)
      : await hasBrowserControlConsent(authorized.origin, undefined, undefined, run.task);
  } catch {
    granted = false;
  }
  if (!granted)
    throw new BrowserSitePermissionRequired(
      browserControlConsentRequiredMessage(authorized.origin),
    );

  return authorized;
}

/**
 * What the running task itself approved: the sites its own cards admitted (a frame inside its page),
 * which count for that task alone and never enter the shared grants other tasks and the in-page
 * assistant read. Absent, throwing or answering anything but true, it adds nothing.
 */
export interface RunSiteApproval {
  readonly runApproved?: (origin: string) => boolean;
  /**
   * The task that asks. Only a site allowed for this task counts. A caller that works for no task
   * writes `task: undefined` and counts none, so leaving the task out by mistake does not compile.
   */
  readonly task: string | undefined;
}

function approvedByRun(run: RunSiteApproval, origin: string): boolean {
  try {
    return run.runApproved?.(origin) === true;
  } catch {
    return false;
  }
}

export async function authorizeBrowserToolCapability(
  url: string,
  capability: BrowserProfileCapability,
  run: RunSiteApproval,
): Promise<Omit<AuthorizedTab, 'tabId'>> {
  const parsed = new URL(url);
  if (parsed.username || parsed.password)
    throw new Error('Browser task URLs cannot contain credentials.');
  const origin = normalizeApprovedSiteOrigin(parsed.origin);
  if (!origin) throw new Error('Only http and https tabs are supported.');
  if (isExtensionAccountOrigin(origin)) throw new Error(ACCOUNT_ORIGIN_REFUSAL);
  // The user's blocklist stops reading, acting and navigating for every capability, whatever
  // approval would otherwise cover the site.
  if (await isUserBlockedSite(origin)) throw new Error(t('spSiteBlockedByYou', [parsed.host]));
  const notApproved = `"${origin}" ${SITE_NOT_APPROVED_FOR_BROWSER_TOOLS}`;
  // Acting runs on every ordinary site the person gave AGI; a download the task starts and a file the
  // person chooses for it are part of acting there, so the same approvals cover them (the
  // organisation's policy still decides). Uploads never take a frame card's approval.
  if (
    taskSiteGrants.covers(run.task, origin) ||
    (capability !== 'upload' && approvedByRun(run, origin)) ||
    (await allSitesApprovalCovers(origin))
  ) {
    const evaluation = evaluateSitePolicy(
      { admin: await readAdminSitePolicy(), userAllowlist: [origin] },
      url,
      capability,
    );
    if (!evaluation.allowed) throw new Error(sitePolicyDenialMessage(evaluation, notApproved));
  } else {
    await assertSiteAccess(url, capability, notApproved);
  }

  return { origin, url };
}

/**
 * Whether a file may go to this address; the person still chooses every file on its own card, which
 * names who gets it. A page the task may act on is enough. A frame from another site inside the page
 * must have its own site on the approved-sites list (D-2026-12-13-10): a card for the frame, or the
 * one approval for websites, does not send it files.
 */
export async function authorizeUpload(
  url: string,
  run: RunSiteApproval,
  recipient: 'page' | 'frame',
): Promise<void> {
  const { origin } = await authorizeBrowserToolCapability(url, 'upload', run);
  if (recipient === 'frame')
    await assertSiteAccess(url, 'upload', `"${origin}" ${SITE_NOT_APPROVED_FOR_BROWSER_TOOLS}`);
}

/**
 * The bar for reading a tab's text, which is lower than the bar for acting on it.
 * Reading needs no browser-control record, only what Chrome itself enforces (site
 * access for the origin) plus the refusals that apply to every capability: the
 * account and sign-in origins, a site the user blocked, and the organization's
 * site policy. A missing site access grant throws {@link BrowserSitePermissionRequired}
 * so the caller can ask for it; every other refusal is final.
 */
export async function authorizeBrowserReadTab(tabId: number): Promise<AuthorizedTab> {
  let tab: chrome.tabs.Tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    throw new Error('Tab not found.');
  }
  const url = typeof tab.url === 'string' ? tab.url : '';
  if (!url) throw new Error('Tab has no URL.');
  const parsed = new URL(url);
  if (parsed.username || parsed.password)
    throw new Error('Browser task URLs cannot contain credentials.');
  const origin = normalizeApprovedSiteOrigin(parsed.origin);
  if (!origin) throw new Error('Only http and https tabs are supported.');
  if (isExtensionAccountOrigin(origin)) throw new Error(ACCOUNT_ORIGIN_REFUSAL);
  // Chrome grants loopback at install, which is not consent to read a local page.
  if (isLoopbackOrigin(origin) && !(await originApprovedForBrowserControl(origin)))
    throw new Error(t('spSiteAccessLocalPageNext', [parsed.host]));
  if (await isUserBlockedSite(origin)) throw new Error(t('spSiteBlockedByYou', [parsed.host]));
  // The user list is not what is asked here, so the origin stands in as listed: only an
  // organization decision can still deny.
  const evaluation = evaluateSitePolicy(
    { admin: await readAdminSitePolicy(), userAllowlist: [origin] },
    url,
    'automation',
  );
  if (!evaluation.allowed) throw new Error(sitePolicyDenialMessage(evaluation, ''));
  // A sensitive-class site is read only once the user has approved that site.
  if (classifySensitiveSite(url) !== null && !(await originApprovedForSensitiveRead(origin)))
    throw new BrowserSitePermissionRequired(t('spSiteAccessSensitiveNext', [parsed.host]));
  if (!(await hasBrowserControlHostPermission(origin)))
    throw new BrowserSitePermissionRequired(t('spSiteAccessChromeMissingNext', [parsed.host]));
  // Chrome's grant is held from install, so it is not the user's agreement to a read: that is the
  // one approval to work on websites, or this site's own approval.
  if (
    !(await readAllSitesApproval().catch(() => false)) &&
    !(await originApprovedForBrowserControl(origin))
  )
    throw new BrowserSitePermissionRequired(t('spAllSitesNeededNext'));
  return { tabId, origin, url };
}
