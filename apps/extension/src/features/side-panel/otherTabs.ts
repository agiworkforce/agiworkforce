import { classifySensitiveSite } from '../computer-use/approvalPolicy';
import { isLoopbackOrigin } from '../computer-use/accountOrigins';
import { isLocalHostName, normalizeHostname } from '../computer-use/hostClass';

/**
 * The user points, the model never browses the tab strip. When the message itself refers to
 * another tab, the panel offers the window's other ordinary tabs in one local row before sending;
 * picking one attaches it. Nothing here is sent anywhere: the list is built and shown in the
 * panel only, and only the tab the user picks becomes part of the task.
 */

export type OtherTabReference = 'other' | 'several';

// People say it in many ways: "my other tab", "my other open tab", "the other tab", "another tab",
// "a different tab", "my second tab", "the tab next to this one", "the one in my other open tab".
const TAB_WORD = String.raw`(?:tab|window)s?`;
const OTHER_TAB = new RegExp(
  [
    String.raw`\b(?:other|another|different|second|2nd|next|neighbou?ring|adjacent)\s+(?:(?:open|browser|chrome)\s+)*${TAB_WORD}\b`,
    String.raw`\b${TAB_WORD}\s+(?:next to|beside|alongside|right of|left of)\s+(?:this|the current|my current)\b`,
    String.raw`\b(?:my|the)\s+other\s+(?:open\s+)?page\b`,
  ].join('|'),
  'iu',
);
const PLAIN_OTHER_TAB = new RegExp(
  [
    String.raw`\b(?:my|the)\s+other\s+(?:(?:open|browser)\s+)*(?:tab|page|window)\b`,
    String.raw`\banother\s+(?:open\s+)?tab\b`,
    String.raw`\b${TAB_WORD}\s+(?:next to|beside)\s+(?:this|the current)\b`,
  ].join('|'),
  'iu',
);
const SEVERAL_TABS = new RegExp(
  [
    String.raw`\bboth\s+(?:of\s+)?(?:the\s+|these\s+|my\s+)?(?:open\s+)?(?:tabs|pages|windows)\b`,
    String.raw`\b(?:compare|contrast|cross-?check)\s+(?:these|those|the|my)\s+(?:open\s+)?(?:tabs|pages|windows)\b`,
    String.raw`\b(?:two|2)\s+(?:open\s+)?(?:tabs|pages)\b`,
    String.raw`\btabs\s+(?:i|I)\s+(?:have|got|opened)\s+open\b`,
    // "Which of the two backpacks I have open is lighter?", "compare both products I've got open":
    // a count or "both", up to three words naming the things, and "I have open".
    String.raw`\b(?:two|2|both|three|3|four|4)\b(?:\s+[\p{L}\p{N}'-]+){0,3}?\s+(?:that\s+)?i(?:'ve|\s+have|\s+got|\s+opened)(?:\s+got)?\s+(?:them\s+)?open(?:ed)?\b`,
    String.raw`\b(?:my|the|these|those)\s+open\s+(?:tabs|pages|windows)\b`,
    String.raw`\b(?:the\s+)?(?:two|both)\s+(?:of\s+)?(?:them|these|those)\s+(?:i|I)\s+(?:have|got)\s+open\b`,
  ].join('|'),
  'iu',
);

/**
 * The answer says the other tab cannot be read: the dead end where the model, which is given no
 * tab list, tells the person to attach it. The person is shown the row of tabs instead.
 */
export function answerSaysOtherTabUnavailable(answer: string): boolean {
  const mentionsTab =
    /\b(?:other|another|second|different|your)\s+(?:open\s+)?(?:tab|window)s?\b/iu.test(answer);
  const cannot =
    /\b(?:cannot|can't|can not|couldn't|could not|unable to|not able to|don't have access|do not have access|no access|not available|isn't available|not accessible|attach)\b/iu.test(
      answer,
    );
  return mentionsTab && cannot;
}

/** What the message says about tabs other than the open one, or null when it says nothing. */
export function otherTabReference(text: string): OtherTabReference | null {
  if (SEVERAL_TABS.test(text)) return 'several';
  if (OTHER_TAB.test(text)) return 'other';
  return null;
}

/** A quoted tab title the user typed ("the Pricing tab") counts as referring to that tab. */
export function quotesTabTitle(text: string, titles: readonly string[]): boolean {
  const quoted = [...text.matchAll(/["“”']([^"“”']{3,80})["“”']/gu)].map((match) =>
    match[1]!.trim().toLowerCase(),
  );
  if (!quoted.length) return false;
  return titles.some((title) => {
    const lower = title.trim().toLowerCase();
    return lower.length > 0 && quoted.some((phrase) => lower.includes(phrase));
  });
}

export interface OtherTabCandidate {
  readonly tabId: number;
  readonly windowId: number;
  readonly url: string;
  readonly title: string;
  readonly host: string;
  /** The site keeps its own approval: a sensitive one's card, a local one's settings entry. */
  readonly keepsCard: 'sensitive' | 'local' | null;
}

export interface OtherTabChecks {
  /** The browser's own answer for the tab's address; never a title or a model's say-so. */
  readonly isAccountOrigin: (origin: string) => boolean;
  readonly isBlocked: (url: string) => Promise<boolean>;
  readonly policyAllows: (url: string) => Promise<boolean>;
}

/**
 * The window's other ordinary tabs. Left out: the open tab and any already attached, other
 * windows, private windows, pages that are not plain http(s), this product's own account pages,
 * sites the user blocked, and sites the organization's policy denies. Sensitive and local sites
 * stay in the list: a sensitive one asks when it is picked, a local one is approved in settings.
 */
/**
 * Whether one tab may be offered or attached, decided from the address the tab has now. The row and
 * the click both ask this, so a tab that moved to a bank or an account page after the row was drawn
 * is judged as what it is at the click, not as what it was listed as.
 */
export async function judgeOtherTab(
  tab: { url?: string; incognito?: boolean },
  checks: OtherTabChecks,
): Promise<
  | {
      readonly allowed: true;
      readonly keepsCard: 'sensitive' | 'local' | null;
      readonly url: string;
      readonly host: string;
    }
  | { readonly allowed: false }
> {
  if (!tab.url || tab.incognito) return { allowed: false };
  let parsed: URL;
  try {
    parsed = new URL(tab.url);
  } catch {
    return { allowed: false };
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password)
    return { allowed: false };
  if (checks.isAccountOrigin(parsed.origin)) return { allowed: false };
  if (await checks.isBlocked(tab.url)) return { allowed: false };
  if (!(await checks.policyAllows(tab.url))) return { allowed: false };
  const host = normalizeHostname(parsed.hostname);
  const local = isLoopbackOrigin(parsed.origin) || isLocalHostName(host);
  return {
    allowed: true,
    keepsCard: classifySensitiveSite(tab.url) !== null ? 'sensitive' : local ? 'local' : null,
    url: parsed.href,
    host: parsed.host,
  };
}

export async function otherTabCandidates(
  tabs: readonly chrome.tabs.Tab[],
  input: { activeTabId?: number; windowId?: number; attachedTabIds: readonly number[] },
  checks: OtherTabChecks,
): Promise<OtherTabCandidate[]> {
  const found: OtherTabCandidate[] = [];
  for (const tab of tabs) {
    if (typeof tab.id !== 'number' || typeof tab.windowId !== 'number' || !tab.url) continue;
    if (tab.id === input.activeTabId || input.attachedTabIds.includes(tab.id)) continue;
    if (input.windowId !== undefined && tab.windowId !== input.windowId) continue;
    const judged = await judgeOtherTab(tab, checks);
    if (!judged.allowed) continue;
    found.push({
      tabId: tab.id,
      windowId: tab.windowId,
      url: judged.url,
      title: (tab.title ?? '').trim() || judged.host,
      host: judged.host,
      keepsCard: judged.keepsCard,
    });
  }
  return found;
}

/**
 * Whether to show the row before this message is sent: the message points at another tab and
 * none is attached yet. A tab the user already attached answers the reference.
 */
export function shouldOfferOtherTabs(
  text: string,
  input: { attachedCount: number; titles?: readonly string[] },
): boolean {
  if (input.attachedCount > 0) return false;
  return otherTabReference(text) !== null || quotesTabTitle(text, input.titles ?? []);
}

/**
 * With exactly one other ordinary tab and a message that plainly means "the other tab", that tab
 * is preselected so the user confirms with Enter.
 */
export function preselectedOtherTab(
  text: string,
  candidates: readonly OtherTabCandidate[],
): OtherTabCandidate | null {
  return candidates.length === 1 && PLAIN_OTHER_TAB.test(text) && !SEVERAL_TABS.test(text)
    ? candidates[0]!
    : null;
}

export interface OtherTabsRowHandlers {
  readonly onPick: (candidates: readonly OtherTabCandidate[]) => void;
  readonly onSkip: () => void;
}

/**
 * One inline row: the question, a button per tab (initial, title, site) and a way to send without
 * one. One click picks a tab, unless `sendPicked` is given: the message means several tabs, so each
 * button is switched on or off and that button sends with the ones switched on.
 */
export function buildOtherTabsRow(
  candidates: readonly OtherTabCandidate[],
  preselected: OtherTabCandidate | null,
  labels: {
    group: string;
    skip: string;
    sensitive: string;
    local: string;
    sendPicked?: string;
  },
  handlers: OtherTabsRowHandlers,
): HTMLElement {
  const row = document.createElement('div');
  row.id = 'sp-other-tabs';
  row.className = 'sp-other-tabs';
  row.setAttribute('role', 'group');
  const question = document.createElement('div');
  question.id = 'sp-other-tabs-question';
  question.className = 'sp-other-tabs__question';
  question.textContent = labels.group;
  row.setAttribute('aria-labelledby', question.id);
  row.append(question);
  const picked = new Set<OtherTabCandidate>();
  const send = labels.sendPicked === undefined ? null : document.createElement('button');
  let focusTarget: HTMLButtonElement | null = null;
  for (const candidate of candidates) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sp-other-tab';
    button.dataset['tabId'] = String(candidate.tabId);
    const icon = document.createElement('span');
    icon.className = 'sp-other-tab__icon';
    // The host's initial, drawn here. The tab's own icon is a URL the page chose: loading it from
    // this page would tell that site the row was opened.
    icon.textContent = candidate.host.slice(0, 1).toUpperCase();
    const text = document.createElement('span');
    text.className = 'sp-other-tab__text';
    // Titles come from other sites: rendered as text only.
    const title = document.createElement('span');
    title.className = 'sp-other-tab__title';
    title.textContent = candidate.title;
    const site = document.createElement('span');
    site.className = 'sp-other-tab__site';
    site.textContent =
      candidate.keepsCard === 'sensitive'
        ? `${candidate.host} · ${labels.sensitive}`
        : candidate.keepsCard === 'local'
          ? `${candidate.host} · ${labels.local}`
          : candidate.host;
    text.append(title, site);
    button.append(icon, text);
    if (send) button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      if (!send) {
        handlers.onPick([candidate]);
        return;
      }
      if (!picked.delete(candidate)) picked.add(candidate);
      button.setAttribute('aria-pressed', String(picked.has(candidate)));
      send.disabled = picked.size === 0;
    });
    row.append(button);
    if (preselected && preselected.tabId === candidate.tabId) focusTarget = button;
  }
  if (send) {
    send.type = 'button';
    send.className =
      'sp-agent-approval__button sp-agent-approval__button--approve sp-other-tabs__send';
    send.textContent = labels.sendPicked!;
    send.disabled = true;
    send.addEventListener('click', () =>
      handlers.onPick(candidates.filter((candidate) => picked.has(candidate))),
    );
    row.append(send);
  }
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'sp-other-tabs__skip';
  skip.textContent = labels.skip;
  skip.addEventListener('click', () => handlers.onSkip());
  row.append(skip);
  if (focusTarget) queueMicrotask(() => focusTarget!.focus());
  return row;
}
