/**
 * Which tabs a page opened for the agent. Chrome names an opener for a tab the person opens from a
 * link as well (a Command-click), so the opener alone proves nothing: a tab counts only when the page
 * the agent was acting on asked Chrome for a new tab at that address while the agent's action ran.
 */
interface PageOpening {
  readonly at: number;
  readonly url: string;
}

interface CreatedTab extends PageOpening {
  readonly tabId: number;
  readonly windowId: number;
}

export interface OpenedTab {
  readonly tabId: number;
  readonly windowId: number;
  /** Where the page sent it, without credentials. */
  readonly url: string;
}

const MAX_RECORDS = 16;
const TAB_ARRIVAL_MS = 1_000;
const TAB_ARRIVAL_STEP_MS = 50;
const BLANK = 'about:blank';

const openingsByPage = new Map<number, PageOpening[]>();
const createdByOpener = new Map<number, CreatedTab[]>();

function push<T>(records: Map<number, T[]>, tabId: number, record: T): void {
  records.set(tabId, [...(records.get(tabId) ?? []), record].slice(-MAX_RECORDS));
}

/** One spelling of an address; a window opened with none starts blank. */
function addressOf(url: string | undefined): string {
  if (!url) return BLANK;
  try {
    const parsed = new URL(url);
    parsed.username = '';
    parsed.password = '';
    return parsed.href;
  } catch {
    return BLANK;
  }
}

/** A debugger event of a page the agent drives; only the page's own request for a new tab is kept. */
export function notePageOpening(
  tabId: number,
  method: string,
  params: Record<string, unknown>,
  now = Date.now(),
): void {
  if (method !== 'Page.windowOpen') return;
  const url = params['url'];
  push(openingsByPage, tabId, { at: now, url: addressOf(typeof url === 'string' ? url : '') });
}

export function noteTabCreated(tab: chrome.tabs.Tab, now = Date.now()): void {
  if (tab.id === undefined || tab.openerTabId === undefined) return;
  push(createdByOpener, tab.openerTabId, {
    at: now,
    tabId: tab.id,
    windowId: tab.windowId,
    url: addressOf(tab.pendingUrl || tab.url),
  });
}

export function forgetOpenedTabs(tabId: number): void {
  openingsByPage.delete(tabId);
  createdByOpener.delete(tabId);
}

function matched(tabId: number, since: number): { opened: OpenedTab[]; missing: number } {
  const created = (createdByOpener.get(tabId) ?? []).filter((tab) => tab.at >= since);
  const openings = (openingsByPage.get(tabId) ?? []).filter((opening) => opening.at >= since);
  const opened: OpenedTab[] = [];
  for (const opening of openings) {
    const index = created.findIndex((tab) => tab.url === opening.url);
    if (index < 0) continue;
    const [tab] = created.splice(index, 1);
    opened.push({ tabId: tab!.tabId, windowId: tab!.windowId, url: opening.url });
  }
  return { opened, missing: openings.length - opened.length };
}

/**
 * The tabs the page in `tabId` opened since `since`, each given once. A tab the page asked for that
 * Chrome has not reported yet is waited for, briefly: a blocked pop-up never comes.
 */
export async function takeOpenedTabs(
  tabId: number,
  since: number,
  signal?: AbortSignal,
): Promise<OpenedTab[]> {
  const deadline = Date.now() + TAB_ARRIVAL_MS;
  let found = matched(tabId, since);
  while (found.missing > 0 && Date.now() < deadline && !signal?.aborted) {
    await new Promise((resolve) => setTimeout(resolve, TAB_ARRIVAL_STEP_MS));
    found = matched(tabId, since);
  }
  forgetOpenedTabs(tabId);
  return found.opened;
}
