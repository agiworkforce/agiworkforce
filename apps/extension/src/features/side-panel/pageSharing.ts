import { planSiteAccess, type SiteAccessFacts } from '../computer-use/siteAccess';

/**
 * Whether the page beside the panel goes to the model with each message.
 *
 * Gemini in Chrome and Claude in Chrome treat the open tab as the subject of a
 * side-panel question; this panel does the same on a site the user has let AGI read,
 * shows what is shared as a chip the user can remove, and has one setting that turns
 * the default off. Nothing here reads a page: it only decides whether a read is
 * allowed, and the read itself repeats the checks.
 */
export const PAGE_SHARING_STORAGE_KEY = 'agi_share_current_page';

export interface PageSharingStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

function chromeLocal(): PageSharingStorage {
  return {
    get: (key) => chrome.storage.local.get(key) as Promise<Record<string, unknown>>,
    set: (items) => chrome.storage.local.set(items),
  };
}

/** On unless the user switched it off; an unreadable value keeps the default. */
export async function readPageSharingEnabled(
  storage: PageSharingStorage = chromeLocal(),
): Promise<boolean> {
  try {
    return (await storage.get(PAGE_SHARING_STORAGE_KEY))[PAGE_SHARING_STORAGE_KEY] !== false;
  } catch {
    return true;
  }
}

export async function writePageSharingEnabled(
  enabled: boolean,
  storage: PageSharingStorage = chromeLocal(),
): Promise<void> {
  await storage.set({ [PAGE_SHARING_STORAGE_KEY]: enabled });
}

export type PageSharingState =
  /** The page is read and sent with the next message. */
  | 'sharing'
  /** An ordinary page AGI cannot read yet because the one approval is missing or Chrome limits it. */
  | 'needs-access'
  /** A sensitive-class site: shared only on the user's say-so, once or always on the site. */
  | 'sensitive'
  /** The user turned sharing off, or removed this page from the message. */
  | 'off'
  /** Nothing to share: a browser page, the account site, a blocked or policy-denied site. */
  | 'none';

export interface PageSharingFacts {
  readonly enabled: boolean;
  readonly signedIn: boolean;
  /** The user pressed remove on the chip while on this page. */
  readonly removedForThisPage: boolean;
  /** The user chose to share this one page with the next message. */
  readonly sharedOnce: boolean;
  /** A page, a selection or tabs the user attached by hand already carry the subject. */
  readonly explicitContext: boolean;
  /** An ordinary http(s) page in a tab. */
  readonly readablePage: boolean;
  readonly site: Pick<
    SiteAccessFacts,
    | 'accountOrigin'
    | 'blockedByUser'
    | 'policy'
    | 'hostPermission'
    | 'loopback'
    | 'approvedForControl'
    | 'sensitive'
    | 'allSitesRecorded'
    | 'sensitiveReadApproved'
  >;
}

export function decidePageSharing(facts: PageSharingFacts): PageSharingState {
  if (!facts.signedIn || !facts.readablePage || facts.explicitContext) return 'none';
  const plan = planSiteAccess({ scope: 'read', ...facts.site });
  if (plan.action === 'deny') return 'none';
  if (plan.action === 'ask' && facts.site.sensitive)
    return facts.sharedOnce && facts.site.hostPermission ? 'sharing' : 'sensitive';
  if (!facts.enabled || facts.removedForThisPage) return 'off';
  return plan.action === 'grant' ? 'sharing' : 'needs-access';
}

/**
 * Whether a message is about the page the user has open: "this page", "the current tab", "on the
 * page". A turn like that cannot be answered without the page, so before the user has agreed to
 * AGI working on websites it puts the one Continue card to them and waits.
 */
export function refersToOpenPage(text: string): boolean {
  return (
    /\b(?:this|the current|the open|the active|current|open)\s+(?:(?:web|browser)\s*)?(?:page|tab|site|website|listing|form|article|screen|document)\b/iu.test(
      text,
    ) || /\bon\s+(?:the\s+)?(?:page|screen)\b/iu.test(text)
  );
}

/**
 * Whether a message points at text the user has selected on the page: "the text I selected",
 * "explain the highlighted paragraph", "my selection". The selection is part of the page that the
 * turn already shares, so naming it only tells the model which part the user means.
 */
export function refersToPageSelection(text: string): boolean {
  return (
    /\b(?:selected|highlighted)\b/iu.test(text) ||
    /\b(?:my|the|this|current)\s+(?:selection|highlight)\b/iu.test(text)
  );
}
