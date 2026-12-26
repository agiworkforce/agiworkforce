import { MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH } from '@agiworkforce/cloud-contracts';
import type { BrowserContextTabReference } from '../../types';
import { pageWindowQuery } from '../surface/assistantPanel';
import { sanitizePageText } from '../../background/policy';
import { boundPageText } from '../content/in-page-panel/pageActions';
import { MAX_TAB_CLEANUP_SELECTION } from '../browser-tools/tabCleanup';
import { isRestrictedPageUrl } from './surface-policy';

export const TAB_CONTEXT_PICKER_CSS = `
  .sp-tab-picker-overlay { position: fixed; inset: 0; z-index: 110; display: flex; align-items: flex-end; justify-content: center; padding: 8px; background: var(--agi-ext-scrim); }
  .sp-tab-picker { display: flex; flex-direction: column; width: 100%; max-width: 480px; max-height: calc(100vh - 56px); min-height: 0; padding: 20px 18px 18px; gap: 12px; background: var(--agi-ext-surface); color: var(--agi-ext-text); border: 1px solid var(--agi-ext-border); border-radius: 16px; box-shadow: var(--agi-ext-elevation-4); }
  .sp-tab-picker h2 { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.028em; line-height: 1.3; }
  .sp-tab-picker p { margin: 0; color: var(--agi-ext-text-muted); font-size: 14px; line-height: 1.5; }
  .sp-tab-picker-list { display: flex; flex-direction: column; overflow: auto; min-height: 0; margin: 0 -10px; }
  .sp-tab-picker-row { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 8px 10px; border-radius: 10px; cursor: pointer; }
  .sp-tab-picker-row:hover { background: var(--agi-ext-hover); }
  .sp-tab-picker-row input { width: 16px; height: 16px; accent-color: var(--agi-ext-accent); flex-shrink: 0; }
  .sp-tab-picker-row-copy { display: flex; flex-direction: column; min-width: 0; }
  .sp-tab-picker-row-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; font-weight: 520; }
  .sp-tab-picker-row-origin { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--agi-ext-text-placeholder); font-size: 14px; }
  .sp-tab-picker-actions { display: flex; justify-content: flex-end; gap: 8px; padding-top: 4px; }
  .sp-tab-picker-actions button { padding: 0 16px; min-height: 36px; border: 1px solid var(--agi-ext-border); border-radius: 10px; background: transparent; color: var(--agi-ext-text); font: inherit; font-weight: 540; cursor: pointer; }
  .sp-tab-picker-actions button:hover:not(:disabled) { background: var(--agi-ext-hover); }
  .sp-tab-picker-actions button[data-primary='true'],
  .sp-tab-picker-actions button[data-primary='true']:hover:not(:disabled) { background: var(--agi-ext-primary); color: var(--agi-ext-on-primary); border-color: transparent; }
  .sp-tab-picker-actions button:disabled,
  .sp-tab-picker-actions button[data-primary='true']:disabled { background: var(--agi-ext-hover); color: var(--agi-ext-text-muted); border-color: transparent; cursor: not-allowed; }
  .sp-tab-picker-actions button:focus-visible, .sp-tab-picker-row input:focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 2px; }
`;

export function toBrowserContextTab(
  tab: chrome.tabs.Tab,
  cleanup = false,
): BrowserContextTabReference | null {
  if (!Number.isSafeInteger(tab.id) || !Number.isSafeInteger(tab.windowId) || !tab.url) return null;
  try {
    const url = new URL(tab.url);
    const ownExtensionPage =
      cleanup && url.href.startsWith(chrome.runtime.getURL('')) && url.href !== location.href;
    if (
      (!['http:', 'https:'].includes(url.protocol) && !ownExtensionPage) ||
      url.username ||
      url.password
    )
      return null;
    return {
      tabId: tab.id!,
      windowId: tab.windowId,
      url: url.href,
      title: tab.title ?? url.hostname,
    };
  } catch {
    return null;
  }
}

export function chooseBrowserContextTabs(
  isCurrent: () => boolean,
  maxTabs: number,
  requestAccess: (urls: readonly string[]) => Promise<boolean>,
  signal?: AbortSignal,
  attachedTabs: readonly BrowserContextTabReference[] = [],
): Promise<readonly BrowserContextTabReference[] | null> {
  return chooseBrowserTabs(isCurrent, maxTabs, requestAccess, signal, false, attachedTabs);
}

export function chooseTabsToClose(
  isCurrent: () => boolean,
  signal?: AbortSignal,
): Promise<readonly BrowserContextTabReference[] | null> {
  return chooseBrowserTabs(isCurrent, MAX_TAB_CLEANUP_SELECTION, async () => true, signal, true);
}

async function chooseBrowserTabs(
  isCurrent: () => boolean,
  maxTabs: number,
  requestAccess: (urls: readonly string[]) => Promise<boolean>,
  signal: AbortSignal | undefined,
  cleanup: boolean,
  attachedTabs: readonly BrowserContextTabReference[] = [],
): Promise<readonly BrowserContextTabReference[] | null> {
  if (signal?.aborted || !isCurrent() || !Number.isSafeInteger(maxTabs) || maxTabs <= 0)
    return null;
  const initialFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const overlay = document.createElement('div');
  overlay.className = 'sp-tab-picker-overlay';
  const dialog = document.createElement('section');
  dialog.className = 'sp-tab-picker';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'sp-tab-picker-title');
  const heading = document.createElement('h2');
  heading.id = 'sp-tab-picker-title';
  heading.textContent = cleanup ? 'Close tabs' : 'Attach tabs';
  const description = document.createElement('p');
  description.textContent = cleanup
    ? `Choose up to ${maxTabs} unused tabs to close. Closing can discard unsaved edits. Active and pinned tabs are kept. Page contents stay in Chrome.`
    : `Choose up to ${maxTabs} ${attachedTabs.length ? 'more tabs' : 'tabs'} from this window. Only the selected pages are sent as context when you send your message. Browser actions still require site permissions.`;
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.textContent = 'Loading open tabs…';
  const list = document.createElement('div');
  list.className = 'sp-tab-picker-list';
  const actions = document.createElement('div');
  actions.className = 'sp-tab-picker-actions';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  const attach = document.createElement('button');
  attach.type = 'button';
  attach.textContent = cleanup ? 'Close selected tabs' : 'Attach selected tabs';
  attach.dataset['primary'] = 'true';
  attach.disabled = true;
  actions.append(cancel, attach);
  dialog.append(heading, description, status, list, actions);
  overlay.append(dialog);
  document.body.append(overlay);
  cancel.focus();
  const selected = new Map<number, BrowserContextTabReference>();
  const attachedTabIds = new Set(attachedTabs.map(({ tabId }) => tabId));
  let closed = false;
  let pendingAccess: Promise<boolean> | undefined;
  const result = new Promise<readonly BrowserContextTabReference[] | null>((resolve) => {
    const finish = (value: readonly BrowserContextTabReference[] | null): void => {
      if (closed) return;
      closed = true;
      signal?.removeEventListener('abort', onAbort);
      document.removeEventListener('keydown', onKeyDown, true);
      overlay.remove();
      if (initialFocus?.isConnected) initialFocus.focus();
      const settle = () => resolve(value);
      if (pendingAccess) void pendingAccess.then(settle, settle);
      else settle();
    };
    const onAbort = (): void => finish(null);
    signal?.addEventListener('abort', onAbort, { once: true });
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish(null);
      } else if (event.key === 'Tab') {
        const focusable = Array.from(
          dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'),
        );
        const first = focusable[0],
          last = focusable[focusable.length - 1];
        if (
          (event.shiftKey && document.activeElement === first) ||
          (!event.shiftKey && document.activeElement === last)
        ) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    cancel.addEventListener('click', () => finish(null));
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) finish(null);
    });
    attach.addEventListener('click', async () => {
      if (pendingAccess) return;
      if (!isCurrent() || selected.size === 0 || selected.size > maxTabs) {
        finish(null);
        return;
      }
      const tabs = [...selected.values()];
      if (
        !cleanup &&
        JSON.stringify([...attachedTabs, ...tabs]).length > MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH
      ) {
        status.textContent = 'These tab details exceed the context budget. Choose fewer tabs.';
        return;
      }
      const checkboxes = list.querySelectorAll<HTMLInputElement>('input:not(:disabled)');
      if (document.activeElement === attach) cancel.focus();
      attach.disabled = true;
      for (const checkbox of checkboxes) checkbox.disabled = true;
      if (!cleanup) status.textContent = 'Waiting for page access…';
      try {
        pendingAccess = requestAccess(tabs.map((tab) => tab.url));
        const granted = await pendingAccess;
        if (closed) return;
        if (!isCurrent()) {
          finish(null);
          return;
        }
        if (granted) finish(tabs);
        else {
          status.textContent = 'Page access was declined. You can choose other tabs or cancel.';
        }
      } catch {
        if (closed) return;
        status.textContent = 'Page access could not be granted. Try again or cancel.';
      } finally {
        pendingAccess = undefined;
        if (!closed) {
          attach.disabled = false;
          for (const checkbox of checkboxes) checkbox.disabled = false;
        }
      }
    });
  });
  const load = async (): Promise<void> => {
    try {
      const tabs = await chrome.tabs.query(await pageWindowQuery());
      if (closed) return;
      if (!isCurrent()) {
        cancel.click();
        return;
      }
      const candidates = tabs
        .filter((tab) => !cleanup || (!tab.active && !tab.pinned && !tab.pendingUrl))
        .map((tab) => toBrowserContextTab(tab, cleanup))
        .filter((tab): tab is BrowserContextTabReference => tab !== null);
      status.textContent = candidates.length
        ? cleanup
          ? 'Select the tabs you have finished using.'
          : candidates.some(({ tabId }) => !attachedTabIds.has(tabId))
            ? 'Choose the pages to include.'
            : 'All readable tabs in this window are already attached.'
        : cleanup
          ? 'No inactive, unpinned tabs are available to close.'
          : 'No readable website tabs are open in this window.';
      for (const tab of cleanup ? candidates.slice(0, maxTabs) : candidates) {
        const row = document.createElement('label');
        row.className = 'sp-tab-picker-row';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        const alreadyAttached = attachedTabIds.has(tab.tabId);
        checkbox.checked = alreadyAttached;
        checkbox.disabled = alreadyAttached;
        const copy = document.createElement('span');
        copy.className = 'sp-tab-picker-row-copy';
        const title = document.createElement('span');
        title.className = 'sp-tab-picker-row-title';
        title.textContent = tab.title;
        const origin = document.createElement('span');
        origin.className = 'sp-tab-picker-row-origin';
        const url = new URL(tab.url);
        origin.textContent = url.protocol === 'chrome-extension:' ? 'Extension page' : url.origin;
        copy.append(title, origin);
        if (alreadyAttached) {
          const attached = document.createElement('span');
          attached.className = 'sp-tab-picker-row-origin';
          attached.textContent = 'Already attached';
          copy.append(attached);
        }
        row.append(checkbox, copy);
        list.append(row);
        checkbox.addEventListener('change', () => {
          if (checkbox.checked && selected.size >= maxTabs) {
            checkbox.checked = false;
            status.textContent = `Choose at most ${maxTabs} tabs.`;
          } else {
            if (checkbox.checked) selected.set(tab.tabId, tab);
            else selected.delete(tab.tabId);
            status.textContent = `${selected.size} ${selected.size === 1 ? 'tab' : 'tabs'} selected.`;
          }
          attach.disabled = selected.size === 0;
        });
      }
    } catch {
      if (!closed) status.textContent = 'Open tabs could not be listed. Cancel and try again.';
    }
  };
  void load();
  return result;
}

export interface PageSelection {
  text: string;
  truncated: boolean;
}

/**
 * Runs inside the page through chrome.scripting, so it may reference nothing
 * outside its own body.
 */
export function readVisibleSelection(maxCharacters: number): PageSelection | 'form-field' | null {
  const focused = document.activeElement;
  if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) {
    let start: number | null = null;
    let end: number | null = null;
    try {
      start = focused.selectionStart;
      end = focused.selectionEnd;
    } catch {
      return null;
    }
    return start !== null && end !== null && start !== end ? 'form-field' : null;
  }
  if (focused instanceof HTMLSelectElement) return null;
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const excluded =
    'input, textarea, select, script, style, noscript, template, [hidden], [aria-hidden="true"]';
  const blockOf = (element: Element): Element => {
    for (let current: Element | null = element; current; current = current.parentElement) {
      const display = getComputedStyle(current).display;
      if (display && !display.startsWith('inline') && display !== 'contents') return current;
    }
    return element;
  };
  let text = '';
  let previousBlock: Element | null = null;
  for (let index = 0; index < selection.rangeCount; index += 1) {
    const range = selection.getRangeAt(index);
    const root = range.commonAncestorContainer;
    const walker = document.createTreeWalker(
      root.nodeType === Node.TEXT_NODE && root.parentNode ? root.parentNode : root,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!range.intersectsNode(node)) continue;
      const parent = node.parentElement;
      if (!parent || parent.closest(excluded)) continue;
      if (
        typeof parent.checkVisibility === 'function' &&
        !parent.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      ) {
        continue;
      }
      const value = node.nodeValue ?? '';
      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : value.length;
      const piece = value.slice(start, end);
      if (!piece.trim()) continue;
      const block = blockOf(parent);
      if (previousBlock && block !== previousBlock && !text.endsWith('\n')) text += '\n';
      previousBlock = block;
      text += piece;
    }
  }
  const collapsed = text
    .replace(/[ \t\u00A0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
  if (!collapsed) return null;
  return {
    text: collapsed.slice(0, maxCharacters),
    truncated: collapsed.length > maxCharacters,
  };
}

/**
 * What the model is told when the user's open tab is one Chrome never lets an extension read, so an
 * answer gives the real reason instead of guessing at the page or blaming sharing settings. Null for
 * a page that can be read. A local file is named only as one, never by its path.
 */
export function unreadablePageNote(url: string | undefined): string | null {
  if (!url || !isRestrictedPageUrl(url)) return null;
  let what: string;
  if (/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/.test(url))
    what = 'a Chrome Web Store page';
  else if (url.startsWith('file:')) what = 'a file on this computer';
  else {
    const scheme = url.slice(0, url.indexOf(':') + 1);
    const page = url.split(/[?#]/)[0]!.slice(0, 80);
    what =
      scheme === 'about:' || scheme === 'data:'
        ? 'a blank or built-in page'
        : `the browser page ${page}`;
  }
  return `The user's open tab is ${what}, which Chrome does not let extensions read, so you have not seen it. If they ask about it, say so in one sentence and do not guess what it shows.`;
}

const MAX_HISTORY_PAGE_TITLE_CHARACTERS = 120;
const MAX_HISTORY_PAGES = 5;

/**
 * The one line a past turn keeps in the model's history about the pages it read: each page's cleaned
 * title and its address (origin and path only), never the page's text. A later answer can then say
 * which page an earlier one came from without anything stale being presented as current. Null when
 * the turn read no ordinary web page.
 */
export function pageReferencesLine(
  pages: readonly { url: string; title?: string }[] | undefined,
): string | null {
  const references: string[] = [];
  for (const page of pages ?? []) {
    let url: URL;
    try {
      url = new URL(page.url);
    } catch {
      continue;
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
    const address = `${url.origin}${url.pathname}`;
    const title = sanitizePageText(page.title ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_HISTORY_PAGE_TITLE_CHARACTERS);
    references.push(title ? `"${title.replace(/"/g, "'")}" <${address}>` : `<${address}>`);
    if (references.length === MAX_HISTORY_PAGES) break;
  }
  return references.length > 0 ? `(Pages read for this turn: ${references.join('; ')})` : null;
}

const MAX_PAGE_LABEL_TITLE_CHARACTERS = 200;

/**
 * Names the page a turn's page text came from, so an answer can say which page it read and a later
 * turn on another tab is not taken for the same page. The address is the tab's own (origin and path,
 * never the query or fragment); the title is the page's, so it is cleaned and bounded. A page cannot
 * remove this first line, and the whole text is still fenced as untrusted when it is sent.
 */
export function labelPageContext(
  text: string,
  source: { url: string; title?: string },
  kind: 'page' | 'selection' = 'page',
): string {
  let address: string;
  try {
    const url = new URL(source.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return text;
    address = `${url.origin}${url.pathname}`;
  } catch {
    return text;
  }
  if (kind === 'selection') return `Text the user selected on <${address}>:\n\n${text}`;
  const title = sanitizePageText(source.title ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_PAGE_LABEL_TITLE_CHARACTERS);
  return `Page open in the user's tab <${address}>${title ? `\nTitle: ${title}` : ''}\n\n${text}`;
}

export function prepareSelectionContext(
  selection: PageSelection,
  pageUrl: string,
): PageSelection | null {
  try {
    const url = new URL(pageUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
  } catch {
    return null;
  }
  const bounded = boundPageText(sanitizePageText(selection.text), selection.truncated);
  return bounded.text.trim() ? bounded : null;
}
