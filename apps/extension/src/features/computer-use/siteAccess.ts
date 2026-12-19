import { normalizeApprovedSiteOrigin } from '../options/site-allowlist';

/**
 * What a browser tool needs from a site: `read` is the page text, `act` is
 * clicking, typing and navigating through the debugger.
 */
export type SiteAccessScope = 'read' | 'act';

/**
 * How a request for site access ended. Only `granted` lets work continue and only
 * `declined` means the user said no; the others name why nobody was asked or why
 * the answer never came, so the wording that reaches the user can say what to do.
 */
export type SiteAccessStatus = 'granted' | 'declined' | 'dismissed' | 'unavailable';

export interface CallerSiteAccessAnswer {
  readonly status: SiteAccessStatus;
  readonly reason: string;
}

/** What a read says when the person is no longer on the page the question was about. */
export const PAGE_CHANGED_REASON =
  'The active page changed before it could be read. Go back to the page you asked about and try again.';

const MAX_REASON_CHARS = 600;
const STATUSES: ReadonlySet<string> = new Set(['granted', 'declined', 'dismissed', 'unavailable']);

/** The panel's reply to the worker; anything that is not exactly this shape is a dropped request. */
export function parseCallerSiteAccessAnswer(value: unknown): CallerSiteAccessAnswer | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const status = record['status'];
  const reason = record['reason'];
  if (typeof status !== 'string' || !STATUSES.has(status)) return null;
  if (typeof reason !== 'string') return null;
  return { status: status as SiteAccessStatus, reason: reason.slice(0, MAX_REASON_CHARS) };
}

export type SiteAccessDenial = 'account' | 'blocked-by-user' | 'policy' | 'local-page';

/**
 * Why an ordinary site cannot be used yet. `not-approved`: the user has not given the one
 * approval to work on websites. `chrome-limited`: they did, and Chrome has since turned site
 * access off or limited it to specific sites.
 */
export type SiteAccessGap = 'not-approved' | 'chrome-limited';

export type SiteAccessPlan =
  | { readonly action: 'grant' }
  /** Only for a site that needs its own approval: a sensitive-class site or a local page. */
  | { readonly action: 'ask' }
  | { readonly action: 'needs-approval'; readonly gap: SiteAccessGap }
  | { readonly action: 'deny'; readonly denial: SiteAccessDenial; readonly message?: string };

export interface SiteAccessFacts {
  readonly scope: SiteAccessScope;
  readonly accountOrigin: boolean;
  /** localhost or a loopback address: Chrome grants these at install, so that grant proves nothing. */
  readonly loopback: boolean;
  /** A public name served from a private network address: asked about in place, for reading and acting. */
  readonly servedPrivately?: boolean;
  /** Banking, health, identity and password sites: each needs the user's approval of that site. */
  readonly sensitive: boolean;
  /** The one onboarding approval is on record. */
  readonly allSitesRecorded: boolean;
  /** The user let AGI read this sensitive-class site (control approval covers reading too). */
  readonly sensitiveReadApproved: boolean;
  readonly blockedByUser: boolean;
  /** The organization's site policy for this page; `message` is its own wording on a denial. */
  readonly policy: { readonly allowed: boolean; readonly message?: string };
  /** On the approved-sites list with the browser-control record. */
  readonly approvedForControl: boolean;
  /** Chrome itself has granted this extension site access to the origin. */
  readonly hostPermission: boolean;
}

/**
 * The one decision every mode shares. A mode changes what is asked per action, never
 * whether a site is usable, so Ask first, Auto, Full access and YOLO all end in the same
 * plan: a denial that cannot be overridden, a grant already given, or what is missing. An
 * ordinary site is used under the single approval the user gave during onboarding and
 * never prompts per site; when that approval or Chrome's access is missing the plan says
 * which, so one message with one button can fix it. Only a site that needs its own approval
 * (sensitive class, local page) is asked about, once, and the answer is kept. Nothing here
 * grants a site by itself.
 */
export function planSiteAccess(facts: SiteAccessFacts): SiteAccessPlan {
  if (facts.accountOrigin) return { action: 'deny', denial: 'account' };
  if (facts.blockedByUser) return { action: 'deny', denial: 'blocked-by-user' };
  if (!facts.policy.allowed)
    return {
      action: 'deny',
      denial: 'policy',
      ...(facts.policy.message ? { message: facts.policy.message } : {}),
    };
  // A public name served from a private address asks in place, for a read as for an action; only
  // true localhost keeps the approved-sites list as its one way in.
  if (facts.servedPrivately && !facts.approvedForControl) return { action: 'ask' };
  // A local page can serve the user's private tools, and Chrome grants loopback at install,
  // so that grant is not consent to read it: only the approved-sites list admits it.
  if (facts.scope === 'read' && facts.loopback && !facts.approvedForControl)
    return { action: 'deny', denial: 'local-page' };
  // Reading a sensitive site and controlling it are approved separately; control covers reading.
  if (
    facts.sensitive &&
    !(facts.scope === 'read'
      ? facts.sensitiveReadApproved || facts.approvedForControl
      : facts.approvedForControl)
  )
    return { action: 'ask' };
  // Chrome's grant is held from install, so on its own it is not the user's agreement: a page is read
  // or acted on once the user gave the one approval (or approved this site), not before.
  if (
    facts.hostPermission &&
    (facts.scope === 'read'
      ? facts.allSitesRecorded || facts.approvedForControl
      : facts.approvedForControl)
  )
    return { action: 'grant' };
  if (facts.loopback) return { action: 'ask' };
  return {
    action: 'needs-approval',
    gap: facts.allSitesRecorded && !facts.hostPermission ? 'chrome-limited' : 'not-approved',
  };
}

export type TurnPageSource = {
  readonly tabId?: number;
  readonly windowId?: number;
  readonly url: string;
};

export type TurnPageTab = {
  readonly id?: number;
  readonly windowId?: number;
  readonly url?: string;
};

/**
 * Whether a tab is still the page a turn was asked about: the same tab in the same
 * window on the same origin. The address may differ, because a single-page site
 * rewrites its path, query or hash while it loads and on every click, and a person
 * who stayed on the page has not left it. A different origin or another tab is a
 * different page and is never read on the strength of an earlier request.
 */
export function sameTurnPage(
  source: TurnPageSource | null | undefined,
  tab: TurnPageTab | undefined,
): boolean {
  if (!source) return true;
  if (typeof source.tabId !== 'number' || typeof tab?.id !== 'number' || source.tabId !== tab.id)
    return false;
  if (source.windowId !== undefined && source.windowId !== tab.windowId) return false;
  if (!tab.url) return false;
  if (source.url === tab.url) return true;
  const was = normalizeApprovedSiteOrigin(source.url);
  const now = normalizeApprovedSiteOrigin(tab.url);
  return was !== null && was === now;
}

export type CallerSiteAccessOutcome =
  | { readonly proceed: true }
  | { readonly proceed: false; readonly message: string; readonly declinedByUser: boolean };

/**
 * What the worker does with the panel's reply. Only an explicit `granted` lets the
 * action go on, and only an explicit `declined` is reported as the user's refusal.
 * No reply, a malformed one, a boolean from an older panel: all of them are a dropped
 * request, which says nothing about what the user wanted.
 */
export function callerSiteAccessOutcome(
  reply: unknown,
  droppedMessage: string,
): CallerSiteAccessOutcome {
  const answer = parseCallerSiteAccessAnswer(reply);
  if (!answer) return { proceed: false, message: droppedMessage, declinedByUser: false };
  if (answer.status === 'granted') return { proceed: true };
  return {
    proceed: false,
    message: answer.reason || droppedMessage,
    declinedByUser: answer.status === 'declined',
  };
}
