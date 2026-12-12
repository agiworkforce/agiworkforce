import { normalizeHostname } from './hostClass';
import type { SiteAccessPlan } from './siteAccess';

/**
 * A browser task keeps two separate questions apart. Authority is whether AGI may act on the
 * tab's page at this moment: it is decided per action, from the task's tab set and the
 * origin the browser reports right now, and never from the address the task started on.
 * Freshness is whether the element references the model holds still belong to the page that
 * is open: a page that was replaced is not a refusal and not a failure, it is a reason to
 * look again.
 */

/** Consecutive "the page changed" results, with no action succeeding in between, that end a task. */
export const MAX_STALE_RESULTS = 3;

/**
 * An address change that begins this soon after the agent's last action ended is still the
 * agent's own doing (a redirect, a form that answers late). Later than that, nobody asked for
 * it, so it is treated as the user moving the page.
 */
export const AGENT_NAVIGATION_WINDOW_MS = 4_000;

export type NavigationCause = 'agent' | 'user';

export function navigationCause(
  lease: {
    readonly actionInFlight: boolean;
    readonly lastActionEndedAt: number;
    readonly actionStartedAt: number;
  },
  now: number,
  /** Whether the agent's own call or a request its click or key made explains the move. */
  explainedByAgent: boolean,
): NavigationCause {
  // Inside the window an action is in flight or just ended, and the move is the agent's only if
  // something the agent did explains it. Timing alone does not: a person's move in the address bar
  // lands inside the window too, and must pause the task, not be taken for the agent's own.
  const insideWindow =
    lease.actionInFlight ||
    (lease.lastActionEndedAt > 0 && now - lease.lastActionEndedAt <= AGENT_NAVIGATION_WINDOW_MS);
  return insideWindow && explainedByAgent ? 'agent' : 'user';
}

/**
 * The site an address belongs to, for deciding whether a person who moved a tab stayed on
 * the same site. Without a public-suffix list the safe reading is the whole host, with a
 * leading "www." ignored: a move between two hosts of one company counts as another site and
 * asks once, which errs toward asking, never toward acting.
 */
export function siteOfUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = normalizeHostname(parsed.hostname);
    return host.startsWith('www.') ? host.slice(4) : host;
  } catch {
    return null;
  }
}

export function sameSite(left: string, right: string): boolean {
  const a = siteOfUrl(left);
  const b = siteOfUrl(right);
  return a !== null && a === b;
}

export function hostOfUrl(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export type NavigationStopRule = 'blocked-by-user' | 'policy' | 'local-page' | 'not-approved';

export type NavigationVerdict =
  /** Keep working; nothing to ask. */
  | { readonly kind: 'continue' }
  /** A sensitive-class or local site: its one remembered per-site card. */
  | { readonly kind: 'ask-site' }
  /** A rule says no: stop and name it. */
  | { readonly kind: 'stop'; readonly rule: NavigationStopRule; readonly message?: string }
  /** Our own account origins and sign-in pages are for the user. */
  | { readonly kind: 'hand-to-user' }
  /** The person moved the tab to another site: wait for one confirmation. */
  | { readonly kind: 'pause' };

/**
 * What to do when a task tab is on an address the task did not start on. `plan` is the site
 * access plan for acting on the new address, so every rule that already governs a site (the
 * blocklist, the organization policy, the account origins, sensitive and local classes, the
 * all-sites record) decides here exactly as it does at the start of a task.
 */
export function classifyNavigation(input: {
  readonly from: string;
  readonly to: string;
  readonly cause: NavigationCause;
  readonly plan: SiteAccessPlan;
}): NavigationVerdict {
  const { plan, cause } = input;
  if (plan.action === 'deny') {
    if (plan.denial === 'account') return { kind: 'hand-to-user' };
    return {
      kind: 'stop',
      rule: plan.denial,
      ...(plan.message ? { message: plan.message } : {}),
    };
  }
  if (plan.action === 'needs-approval') return { kind: 'stop', rule: 'not-approved' };
  const movedSites = !sameSite(input.from, input.to);
  if (cause === 'user' && movedSites) return { kind: 'pause' };
  return plan.action === 'ask' ? { kind: 'ask-site' } : { kind: 'continue' };
}

/** A tab is the task's to act on only if the task started on it, the user attached it, or the task opened it. */
export function isTaskTab(
  taskTabIds: ReadonlySet<number> | readonly number[],
  tabId: number,
): boolean {
  return Array.isArray(taskTabIds)
    ? (taskTabIds as readonly number[]).includes(tabId)
    : (taskTabIds as ReadonlySet<number>).has(tabId);
}

/**
 * The model's view of a page that was replaced after it looked. It is a result, not an error:
 * it carries the new address so the model can see where it is, and it tells it to continue.
 */
export function pageChangedResult(
  address: string | null,
  how: { readBelow: boolean } = { readBelow: true },
): string {
  return (
    `The page changed since it was last read${address ? ` and is now ${address}` : ''}. ` +
    'The element numbers you hold belong to the old page and no action was taken. ' +
    (how.readBelow
      ? 'The current page is read below; continue from it.'
      : 'Read the page again with the browser read tool, then continue from what it returns. ' +
        'Do not fetch the page address as a web page: the browser tool is how this page is read.')
  );
}

export function pageKeepsChangingMessage(address: string | null): string {
  const page = address ? hostOfUrl(address) : 'the page';
  return `I stopped because ${page} kept changing before I could act on it. Open the page you want, then ask me again.`;
}

/**
 * Counts "the page changed" results. A batch of actions written against one old page is one
 * change, not several, and any action that succeeds starts the count again.
 */
export class StaleResultCounter {
  private count = 0;
  private lastStep = -1;
  private address: string | null = null;

  recordStale(step: number, address: string | null): void {
    if (step !== this.lastStep) {
      this.count += 1;
      this.lastStep = step;
    }
    this.address = address;
  }

  recordSuccess(): void {
    this.count = 0;
    this.lastStep = -1;
  }

  get exhausted(): boolean {
    return this.count >= MAX_STALE_RESULTS;
  }

  get lastAddress(): string | null {
    return this.address;
  }
}

/** The one place a page's identity is compared: frame and loader are equal, nothing else counts. */
export interface DocumentIdentity {
  readonly frameId: string;
  readonly loaderId: string;
}

export function sameDocument(
  left: DocumentIdentity | null | undefined,
  right: DocumentIdentity | null | undefined,
): boolean {
  return !!left && !!right && left.frameId === right.frameId && left.loaderId === right.loaderId;
}

/** Thrown where an element reference from an older document would have been used. */
export class StalePageError extends Error {
  readonly address: string | null;
  constructor(address: string | null) {
    super(pageChangedResult(address));
    this.name = 'StalePageError';
    this.address = address;
  }
}
