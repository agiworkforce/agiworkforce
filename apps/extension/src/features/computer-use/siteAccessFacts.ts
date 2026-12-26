import { evaluateSitePolicy, sitePolicyDenialMessage } from '@agiworkforce/types';
import { normalizeApprovedSiteOrigin } from '../options/site-allowlist';
import { loadSitePolicyInput } from '../site-policy/store';
import { isUserBlockedSite } from '../site-policy/userBlocklist';
import { readOriginServedLocally } from '../site-policy/servedAddresses';
import { classifySensitiveSite } from './approvalPolicy';
import { isExtensionAccountOrigin, isLoopbackOrigin } from './accountOrigins';
import {
  hasBrowserControlHostPermission,
  originApprovedForTask,
  originApprovedForSensitiveRead,
  readAllSitesApproval,
} from './browserControlConsent';
import { hasOneTimeSiteGrant } from './oneTimeSiteGrants';
import { planSiteAccess, type SiteAccessPlan, type SiteAccessScope } from './siteAccess';

/**
 * The site access plan for an address, read from the stores at the moment of the call. The
 * address is whatever the browser reports for the tab right now; nothing the model wrote and
 * nothing recorded when the task began is consulted for which site this is.
 */
export async function planSiteAccessForUrl(
  url: string,
  scope: SiteAccessScope = 'act',
  options: {
    servedFromLocalAddress?: boolean;
    /** The one-time grants of the task that asks; another task's never answer for it. */
    heldGrants?: readonly string[] | undefined;
  } = {},
): Promise<SiteAccessPlan> {
  let origin: string | null;
  try {
    origin = normalizeApprovedSiteOrigin(new URL(url).origin);
  } catch {
    origin = null;
  }
  if (!origin) return { action: 'deny', denial: 'policy' };
  const sensitive = classifySensitiveSite(url) !== null;
  // Seen by the debugger for this document, or by the worker's response record for any open tab or
  // frame of this origin. An unreadable record fails closed.
  const servedLocally =
    options.servedFromLocalAddress === true ||
    (await readOriginServedLocally(origin).catch(() => true));
  const siteRules = await loadSitePolicyInput();
  const policy = evaluateSitePolicy(
    { ...siteRules, userAllowlist: [...siteRules.userAllowlist, origin] },
    url,
    'automation',
  );
  return planSiteAccess({
    scope,
    accountOrigin: isExtensionAccountOrigin(origin),
    // A name the rules call ordinary is local all the same when its document came from a private,
    // loopback or link-local address.
    loopback: isLoopbackOrigin(origin) || servedLocally,
    sensitive,
    allSitesRecorded: await readAllSitesApproval().catch(() => false),
    sensitiveReadApproved: sensitive && (await originApprovedForSensitiveRead(origin)),
    blockedByUser: await isUserBlockedSite(origin),
    policy: policy.allowed
      ? { allowed: true }
      : { allowed: false, message: sitePolicyDenialMessage(policy, '') },
    // The one approval to work on websites covers ordinary sites by their names. A page whose document
    // came from a private address is a local page: only this site's own approval covers it.
    // A site the person allowed for this task is approved for it, wherever its pages are served from.
    approvedForControl:
      (options.heldGrants !== undefined &&
        hasOneTimeSiteGrant(origin, Date.now(), options.heldGrants)) ||
      (await originApprovedForTask(
        origin,
        options.heldGrants,
        servedLocally ? async () => false : undefined,
      )),
    hostPermission: await hasBrowserControlHostPermission(origin).catch(() => false),
  });
}
