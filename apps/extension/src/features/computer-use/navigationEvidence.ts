import { mainFrameOf } from './remoteAddress';

/**
 * What the agent just did that moves a tab. Timing alone cannot tell the agent's move from the
 * person's while the agent acts continuously, so a navigation is attributed to the agent only when it
 * follows from something the agent did: its `navigate` (or history, or reload) call, or a request the
 * page itself made for the tab's main frame (a link followed, a form sent, a script's redirect) while
 * the agent's click or key press was in flight or just ended, and only when the address the tab
 * committed to is that destination or its redirect chain. A move the person makes in the address bar
 * is made by the browser, not requested by the page, and a self-reloading ad in a subframe asks for a
 * different address: neither explains it.
 */
export interface NavigationEvidence {
  readonly at: number;
  readonly kind: 'agent-call' | 'page-request';
  readonly url: string;
}

const MAX_EVIDENCE = 32;
const MAX_REDIRECTS = 16;
const evidenceByTab = new Map<number, NavigationEvidence[]>();
const redirectsByTab = new Map<number, Map<string, string>>();

/**
 * One spelling of an address, for comparing what was asked for with what the tab committed to:
 * `https://x.com` and `https://x.com/` are the same address, as is the same one with a different
 * case of the host, and the fragment is not part of what a navigation asks for.
 */
function withoutFragment(url: string): string {
  let normalized = url;
  try {
    normalized = new URL(url).href;
  } catch {
    // An address that is not a URL is kept as written.
  }
  const index = normalized.indexOf('#');
  return index < 0 ? normalized : normalized.slice(0, index);
}

function push(tabId: number, entry: NavigationEvidence): void {
  const list = evidenceByTab.get(tabId) ?? [];
  list.push(entry);
  while (list.length > MAX_EVIDENCE) list.shift();
  evidenceByTab.set(tabId, list);
}

/** The agent's own call that moves the tab to `url` (navigate, history, reload). */
export function noteAgentNavigation(tabId: number, url: string, now = Date.now()): void {
  push(tabId, { at: now, kind: 'agent-call', url: withoutFragment(url) });
}

/**
 * A debugger event of the tab. Kept: a navigation the page requested for the main frame in the
 * current tab, and the redirects of a main-frame document (so the destination can be followed).
 */
export function noteNavigationEvent(
  tabId: number,
  method: string,
  params: Record<string, unknown>,
  now = Date.now(),
): void {
  const main = mainFrameOf(tabId);
  if (method === 'Page.frameRequestedNavigation') {
    const url = params['url'];
    // A subframe (an ad that reloads itself), a new tab and a download are not the tab moving.
    if (!main || params['frameId'] !== main) return;
    if (params['disposition'] !== 'currentTab') return;
    if (typeof url !== 'string' || !url) return;
    push(tabId, { at: now, kind: 'page-request', url: withoutFragment(url) });
    return;
  }
  if (method === 'Network.requestWillBeSent') {
    const redirect = params['redirectResponse'] as { url?: unknown } | undefined;
    const request = params['request'] as { url?: unknown } | undefined;
    if (
      !main ||
      params['frameId'] !== main ||
      params['type'] !== 'Document' ||
      typeof redirect?.url !== 'string' ||
      typeof request?.url !== 'string'
    )
      return;
    const chain = redirectsByTab.get(tabId) ?? new Map<string, string>();
    chain.set(withoutFragment(redirect.url), withoutFragment(request.url));
    while (chain.size > MAX_REDIRECTS) chain.delete(chain.keys().next().value as string);
    redirectsByTab.set(tabId, chain);
  }
}

/**
 * Whether the agent's own doing explains a move seen since `since` (when its action began): something
 * it did asked for `committedUrl`, or for an address that redirects to it.
 */
export function agentCausedNavigation(tabId: number, since: number, committedUrl: string): boolean {
  const target = withoutFragment(committedUrl);
  const chain = redirectsByTab.get(tabId);
  return (evidenceByTab.get(tabId) ?? []).some((entry) => {
    if (entry.at < since) return false;
    let url = entry.url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (url === target) return true;
      const next = chain?.get(url);
      if (!next) return false;
      url = next;
    }
    return false;
  });
}

export function forgetNavigationEvidence(tabId: number): void {
  evidenceByTab.delete(tabId);
  redirectsByTab.delete(tabId);
}
