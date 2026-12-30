import { shortenPageText } from '../content/elementReader';
import { scanForInjection } from '../computer-use/injectionScan';

/**
 * Which tabs a page opened for the agent. Chrome's opener proves nothing: it is the tab in front,
 * whoever opened the new one. Two things do. A tab a page opens is reported with no address, where
 * one the person opens (a Command-click, a new tab) has it from the start. And the page the agent is
 * acting on asked Chrome for a new tab at the address this one is on its way to, while the agent's
 * action ran.
 */
interface PageOpening {
  readonly at: number;
  readonly url: string;
}

interface CreatedTab {
  readonly at: number;
  readonly tabId: number;
  readonly windowId: number;
  /** Where it was on its way to when it was made; null until Chrome has said. */
  url: string | null;
}

export interface OpenedTab {
  readonly tabId: number;
  readonly windowId: number;
  /** Where the page sent it, without credentials. */
  readonly url: string;
}

export interface OpenedTabs {
  readonly opened: OpenedTab[];
  /** Addresses the page asked a new tab for that no tab was seen to go to: a blocked pop-up. */
  readonly missing: string[];
}

const MAX_RECORDS = 16;
const TAB_ARRIVAL_MS = 1_000;
const TAB_ARRIVAL_STEP_MS = 50;
const BLANK = 'about:blank';

const openingsByPage = new Map<number, PageOpening[]>();
let createdTabs: CreatedTab[] = [];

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

const MAX_SHOWN_ADDRESS_CHARS = 120;
export const ADDRESS_WITHHELD = '(address withheld: it reads like instructions)';

/**
 * An address the page chose, as the model may see it: the site and a short path, which is enough to
 * tell tabs apart, or all of it with `whole`. A path can spell out a sentence, so one that reads like
 * instructions is not passed on.
 */
export function addressForModel(url: string, whole = false): string {
  let words = url;
  try {
    words = decodeURIComponent(url);
  } catch {
    // A broken escape is judged as it stands.
  }
  if (scanForInjection(words) || scanForInjection(words.replace(/[^\p{L}\p{N}]+/gu, ' ')))
    return ADDRESS_WITHHELD;
  if (whole) return url;
  const short = url.split(/[?#]/u, 1)[0]!;
  // Half of a key in a path is no longer known as one, so the address ends at a whole part.
  return shortenPageText(short, MAX_SHOWN_ADDRESS_CHARS);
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
  const opening = { at: now, url: addressOf(typeof url === 'string' ? url : '') };
  openingsByPage.set(tabId, [...(openingsByPage.get(tabId) ?? []), opening].slice(-MAX_RECORDS));
}

/** Asks for the address at once: a redirect replaces it as soon as the server answers. */
export async function noteTabCreated(tab: chrome.tabs.Tab, now = Date.now()): Promise<void> {
  if (tab.id === undefined || tab.pendingUrl || tab.url) return;
  const created: CreatedTab = { at: now, tabId: tab.id, windowId: tab.windowId, url: null };
  createdTabs = [...createdTabs, created].slice(-MAX_RECORDS);
  try {
    const current = await chrome.tabs.get(tab.id);
    created.url = addressOf(current.pendingUrl || current.url);
  } catch {
    createdTabs = createdTabs.filter((entry) => entry !== created);
  }
}

/** What the page asked for while it was driven; its addresses are not kept past that. */
export function forgetPageOpenings(tabId: number): void {
  openingsByPage.delete(tabId);
}

/** With no task running, no address of a tab is kept. */
export function forgetCreatedTabs(): void {
  createdTabs = [];
}

export function forgetOpenedTabs(tabId: number): void {
  openingsByPage.delete(tabId);
  createdTabs = createdTabs.filter((tab) => tab.tabId !== tabId);
}

function matched(tabId: number, since: number): OpenedTabs {
  const created = createdTabs.filter((tab) => tab.at >= since);
  const opened: OpenedTab[] = [];
  const missing: string[] = [];
  for (const opening of openingsByPage.get(tabId) ?? []) {
    if (opening.at < since) continue;
    const index = created.findIndex((tab) => tab.url === opening.url);
    const [tab] = index < 0 ? [] : created.splice(index, 1);
    if (tab) opened.push({ tabId: tab.tabId, windowId: tab.windowId, url: opening.url });
    else missing.push(opening.url);
  }
  return { opened, missing };
}

/**
 * The tabs the page in `tabId` opened since `since`, each given once. A tab the page asked for that
 * Chrome has not reported yet is waited for, briefly: a blocked pop-up never comes.
 */
export async function takeOpenedTabs(
  tabId: number,
  since: number,
  signal?: AbortSignal,
): Promise<OpenedTabs> {
  const deadline = Date.now() + TAB_ARRIVAL_MS;
  let found = matched(tabId, since);
  while (found.missing.length > 0 && Date.now() < deadline && !signal?.aborted) {
    await new Promise((resolve) => setTimeout(resolve, TAB_ARRIVAL_STEP_MS));
    found = matched(tabId, since);
  }
  openingsByPage.delete(tabId);
  const taken = new Set(found.opened.map((tab) => tab.tabId));
  createdTabs = createdTabs.filter((tab) => !taken.has(tab.tabId));
  return found;
}
