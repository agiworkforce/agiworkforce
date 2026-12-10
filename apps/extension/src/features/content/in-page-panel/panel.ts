/**
 * In-page chat overlay panel.
 *
 * A 380px right-anchored slide-in panel injected directly into the page DOM
 * (not iframe) using Shadow DOM for style isolation. Contains:
 *   - Header with brand mark, close button, and provider display
 *   - Page-aware quick action chips
 *   - Free-form composer (textarea + submit)
 *   - Streaming response area
 *   - Footer with "Open in side panel" link
 *
 * Streams responses via the background service worker using chrome.runtime
 * messages that delegate to the bridge / provider-stream chain in background.ts.
 *
 * CSP-safe: no inline event handlers in injected HTML; all listeners wired here.
 *
 * @module inPagePanel/panel
 */

import { isImeComposingKey } from '@agiworkforce/unified-chat/ime-composition';
import { sanitizePageText } from '../../../background/policy';
import { generateUuid } from '../../../lib/uuid';
import { trackComposerPointerFocus } from '../../../lib/composer-focus';
import { isDomSmallEnoughToRead } from '../../../dom-helpers';
import type { InPagePromptOutcome, InPagePromptResponse } from '../../../types';
import {
  boundPageText,
  getPageActions,
  MAX_PAGE_TEXT_CHARACTERS,
  truncatePageText,
} from './pageActions';
import type { PageAction } from './pageActions';
import { renderAnswerInto } from './answerMarkdown';
import { IN_PAGE_PROMPT_PORT_PREFIX } from './promptPort';
import { readYouTubeTranscript } from './youtubeTranscript';
import { setImportantStyles } from './launcher';
import { buildPanelStyles, PANEL_SLIDE_MS } from './panelStyles';
import {
  ArrowUp,
  Clock,
  FileEdit,
  FileText,
  Globe,
  MessageSquare,
  Search,
  Settings,
  renderIcon,
  renderPageBrandMark,
} from '../../../assets/icons';

interface PanelElements {
  panel: HTMLElement;
  closeBtn: HTMLButtonElement;
  newBtn: HTMLButtonElement;
  settingsBtn: HTMLButtonElement;
  contextChip: HTMLElement;
  actionsRow: HTMLElement;
  textarea: HTMLTextAreaElement;
  submitBtn: HTMLButtonElement;
  responseArea: HTMLElement;
  disclosure: HTMLElement;
  openSidePanelBtn: HTMLButtonElement;
}

function buildPanelDOM(shadow: ShadowRoot): PanelElements {
  const style = document.createElement('style');
  style.textContent = buildPanelStyles();
  shadow.appendChild(style);

  const panel = document.createElement('div');
  panel.className = 'agi-panel';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', 'AGI page assistant');

  const header = document.createElement('div');
  header.className = 'agi-header';

  const logo = document.createElement('span');
  logo.className = 'agi-logo';
  logo.appendChild(renderPageBrandMark());

  const providerLabel = document.createElement('span');
  providerLabel.className = 'agi-provider-pill';
  providerLabel.textContent = 'Managed Cloud · Auto';
  providerLabel.setAttribute('aria-label', 'Provider: Managed Cloud, automatic model selection');

  const newBtn = document.createElement('button');
  newBtn.className = 'agi-icon-btn';
  newBtn.setAttribute('aria-label', 'New question');
  newBtn.setAttribute('title', 'New question');
  newBtn.setAttribute('type', 'button');
  newBtn.textContent = '+';

  const settingsBtn = document.createElement('button');
  settingsBtn.className = 'agi-icon-btn';
  settingsBtn.setAttribute('aria-label', 'Settings');
  settingsBtn.setAttribute('title', 'Settings');
  settingsBtn.setAttribute('type', 'button');
  settingsBtn.appendChild(renderIcon(Settings, 16));

  const closeBtn = document.createElement('button');
  closeBtn.className = 'agi-close-btn';
  closeBtn.setAttribute('aria-label', 'Close panel');
  closeBtn.setAttribute('type', 'button');
  closeBtn.textContent = '×';

  header.appendChild(logo);
  header.appendChild(providerLabel);
  header.appendChild(newBtn);
  header.appendChild(settingsBtn);
  header.appendChild(closeBtn);

  const actionsRow = document.createElement('div');
  actionsRow.className = 'agi-actions-row';
  actionsRow.setAttribute('aria-describedby', 'agi-page-context-disclosure');

  const responseArea = document.createElement('div');
  responseArea.className = 'agi-response-area';
  responseArea.setAttribute('role', 'status');
  responseArea.setAttribute('aria-live', 'polite');
  responseArea.setAttribute('aria-label', 'Latest page assistant response');

  const disclosure = document.createElement('div');
  disclosure.id = 'agi-page-context-disclosure';
  disclosure.className = 'agi-disclosure';
  disclosure.setAttribute('role', 'note');
  disclosure.setAttribute('aria-label', 'Page context privacy notice');

  const contextChip = document.createElement('div');
  contextChip.className = 'agi-context-chip';
  contextChip.setAttribute('aria-label', 'Current page');

  const composer = document.createElement('div');
  composer.className = 'agi-composer';

  const textarea = document.createElement('textarea');
  textarea.className = 'agi-textarea';
  textarea.rows = 1;
  textarea.setAttribute('placeholder', 'Ask one question about this page…');
  textarea.setAttribute('aria-label', 'Page assistant prompt');
  textarea.setAttribute('aria-describedby', disclosure.id);
  trackComposerPointerFocus(textarea);

  const submitBtn = document.createElement('button');
  submitBtn.className = 'agi-submit-btn';
  submitBtn.setAttribute('type', 'button');
  submitBtn.setAttribute('aria-label', 'Send message');
  submitBtn.disabled = true;
  submitBtn.appendChild(renderIcon(ArrowUp, 16));

  composer.appendChild(textarea);
  composer.appendChild(submitBtn);

  const footer = document.createElement('div');
  footer.className = 'agi-footer';

  const openSidePanelBtn = document.createElement('button');
  openSidePanelBtn.className = 'agi-open-side-panel';
  openSidePanelBtn.setAttribute('type', 'button');
  openSidePanelBtn.textContent = 'Open in side panel';

  footer.appendChild(openSidePanelBtn);

  panel.appendChild(header);
  panel.appendChild(actionsRow);
  panel.appendChild(responseArea);
  panel.appendChild(disclosure);
  panel.appendChild(contextChip);
  panel.appendChild(composer);
  panel.appendChild(footer);
  shadow.appendChild(panel);

  return {
    panel,
    closeBtn,
    newBtn,
    settingsBtn,
    contextChip,
    actionsRow,
    textarea,
    submitBtn,
    responseArea,
    disclosure,
    openSidePanelBtn,
  };
}

let activePromptPort: chrome.runtime.Port | null = null;

function openPromptPort(requestId: string): chrome.runtime.Port | null {
  try {
    return chrome.runtime.connect({ name: `${IN_PAGE_PROMPT_PORT_PREFIX}${requestId}` });
  } catch {
    return null;
  }
}

async function streamPrompt(
  prompt: string,
  pageContext: string,
  responseArea: HTMLElement,
  setBusy: (busy: boolean) => void,
  retry: () => void,
  openSidePanel: () => void,
): Promise<void> {
  setBusy(true);
  responseArea.textContent = '';

  const cursor = document.createElement('span');
  cursor.className = 'agi-thinking';
  responseArea.appendChild(cursor);

  const requestId = generateUuid();
  const port = openPromptPort(requestId);
  activePromptPort = port;

  try {
    const response = await new Promise<InPagePromptResponse>((resolve, reject) => {
      chrome.runtime.sendMessage(
        { type: 'IN_PAGE_PROMPT', prompt, pageContext, requestId },
        (result: unknown) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve(normalizeInPagePromptResponse(result));
        },
      );
    });

    cursor.remove();

    if (!response.success) {
      showPromptOutcome(responseArea, response, retry, openSidePanel);
      return;
    }

    renderAnswerInto(responseArea, response.text ?? '');
  } catch (err) {
    cursor.remove();
    showPromptOutcome(
      responseArea,
      {
        success: false,
        outcome: 'retryable_error',
        message: err instanceof Error ? err.message : 'Unknown extension error.',
        retryable: true,
      },
      retry,
      openSidePanel,
    );
  } finally {
    if (activePromptPort === port) activePromptPort = null;
    port?.disconnect();
    setBusy(false);
  }
}

function normalizeInPagePromptResponse(result: unknown): InPagePromptResponse {
  if (!result || typeof result !== 'object') {
    return {
      success: false,
      outcome: 'retryable_error',
      message: 'No response from the extension background service.',
      retryable: true,
    };
  }
  const value = result as Record<string, unknown>;
  if (
    value['success'] === true &&
    typeof value['text'] === 'string' &&
    value['provider'] === 'managed_cloud' &&
    value['modelSelection'] === 'auto'
  ) {
    return value as InPagePromptResponse;
  }
  const outcome = value['outcome'];
  if (
    value['success'] === false &&
    typeof outcome === 'string' &&
    outcome in IN_PAGE_OUTCOME_TITLES &&
    typeof value['message'] === 'string' &&
    typeof value['retryable'] === 'boolean'
  ) {
    return value as InPagePromptResponse;
  }
  return {
    success: false,
    outcome: 'retryable_error',
    message:
      typeof value['error'] === 'string'
        ? value['error']
        : 'The extension returned an invalid response.',
    retryable: true,
  };
}

const IN_PAGE_OUTCOME_TITLES: Record<InPagePromptOutcome, string> = {
  signed_out: 'Sign in to continue',
  plan_required: 'Managed Cloud is unavailable',
  quota_exceeded: 'Usage limit reached',
  account_unavailable: 'Account status unavailable',
  terms_required: 'Accept the updated terms',
  rate_limited: 'Too many requests',
  cancelled: 'Request cancelled',
  request_rejected: 'Request not sent',
  retryable_error: 'Managed Cloud request failed',
};

function showPromptOutcome(
  responseArea: HTMLElement,
  response: Extract<InPagePromptResponse, { success: false }>,
  retry: () => void,
  openSidePanel: () => void,
): void {
  responseArea.textContent = '';
  const errEl = document.createElement('div');
  errEl.className = `agi-access-state agi-access-state--${response.outcome}`;
  const titleEl = document.createElement('div');
  titleEl.className = 'agi-access-state-title';
  titleEl.textContent = IN_PAGE_OUTCOME_TITLES[response.outcome];
  const messageEl = document.createElement('div');
  messageEl.className = 'agi-access-state-message';
  messageEl.textContent = response.message;
  errEl.appendChild(titleEl);
  errEl.appendChild(messageEl);

  if (response.retryable) {
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'agi-state-action';
    retryBtn.textContent = 'Retry';
    retryBtn.addEventListener('click', retry);
    errEl.appendChild(retryBtn);
  } else if (
    response.outcome === 'signed_out' ||
    response.outcome === 'plan_required' ||
    response.outcome === 'quota_exceeded' ||
    response.outcome === 'terms_required'
  ) {
    const accountBtn = document.createElement('button');
    accountBtn.type = 'button';
    accountBtn.className = 'agi-state-action';
    accountBtn.textContent =
      response.outcome === 'signed_out' ? 'Open side panel to sign in' : 'Open side panel';
    accountBtn.addEventListener('click', openSidePanel);
    errEl.appendChild(accountBtn);
  }
  responseArea.appendChild(errEl);
}

function buildActionChips(
  actions: PageAction[],
  actionsRow: HTMLElement,
  onChipClick: (action: PageAction) => void,
): void {
  actionsRow.textContent = '';
  for (const action of actions) {
    const chip = document.createElement('button');
    chip.className = 'agi-action-chip';
    chip.setAttribute('type', 'button');
    chip.setAttribute('aria-label', action.label);
    chip.setAttribute('aria-describedby', 'agi-page-context-disclosure');
    chip.appendChild(renderIcon(getActionIcon(action.id), 14));
    chip.appendChild(document.createTextNode(action.label));
    chip.dataset['actionId'] = action.id;
    chip.addEventListener('click', () => onChipClick(action));
    actionsRow.appendChild(chip);
  }
}

function getActionIcon(actionId: string): string {
  if (actionId.includes('timestamps')) return Clock;
  if (actionId.includes('review')) return FileEdit;
  if (actionId.includes('translate')) return Globe;
  if (actionId.includes('qa')) return MessageSquare;
  if (actionId.includes('explain')) return Search;
  return FileText;
}

function autoResizeTextarea(textarea: HTMLTextAreaElement): void {
  textarea.style.height = 'auto';
  textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
}

interface PageContext {
  url: string;
  title: string;
  pageText: string;
}

const MAX_PAGE_TITLE_CHARS = 300;
const MIN_MAIN_REGION_CHARS = 200;

function readVisiblePageText(): string {
  if (!isDomSmallEnoughToRead()) return '';
  const main = document.querySelector<HTMLElement>('main, article, [role="main"]');
  const mainText = main?.innerText.trim() ?? '';
  const raw =
    mainText.length >= MIN_MAIN_REGION_CHARS ? mainText : (document.body?.innerText ?? '');
  return boundPageText(sanitizePageText(raw)).text;
}

function capturePageContext(): PageContext {
  return {
    url: window.location.href,
    title: sanitizePageText(truncatePageText(document.title || 'Untitled', MAX_PAGE_TITLE_CHARS)),
    pageText: readVisiblePageText(),
  };
}

function updateDisclosure(
  disclosure: HTMLElement,
  url: string,
  capturedChars: number | null,
  content: 'visible text' | 'captions' = 'visible text',
): void {
  let source = 'this approved page';
  try {
    source = new URL(url).hostname || source;
  } catch {
    // The page URL is only a label; an unparsable URL must not hide the notice.
  }
  const volume =
    capturedChars === null
      ? `up to ${MAX_PAGE_TEXT_CHARACTERS.toLocaleString()} characters of ${content}`
      : `${capturedChars.toLocaleString()} characters of ${content} (${MAX_PAGE_TEXT_CHARACTERS.toLocaleString()} maximum)`;
  disclosure.textContent =
    `This panel can send ${volume} from ${source} to ` +
    'AGI Managed Cloud with your requests. The extension redacts patterns that resemble ' +
    'secrets; review page content before sending. Each response replaces the previous one here; ' +
    'open the side panel for a saved conversation.';
}

const SIDE_PANEL_OPEN_FAILED =
  'The side panel could not be opened. Use the AGI icon in the Chrome toolbar.';

export function createPanel(): {
  host: HTMLElement;
  open: () => void;
  close: () => void;
  toggle: (pointer?: boolean) => void;
  destroy: () => void;
  setReturnFocus: (element: HTMLElement | null) => void;
} {
  const host = document.createElement('div');
  host.setAttribute('data-agi-panel', 'true');
  setImportantStyles(host, {
    all: 'initial',
    display: 'block',
    position: 'fixed',
    top: '0',
    left: '0',
    width: '0',
    height: '0',
    overflow: 'visible',
    'z-index': '2147483647',
  });

  const shadow = host.attachShadow({ mode: 'closed' });
  const els = buildPanelDOM(shadow);

  let requestInFlight = false;
  let returnFocus: HTMLElement | null = null;

  function syncComposerState(): void {
    els.submitBtn.disabled = requestInFlight || els.textarea.value.trim().length === 0;
  }

  function setBusy(busy: boolean): void {
    requestInFlight = busy;
    for (const chip of els.actionsRow.querySelectorAll<HTMLButtonElement>('.agi-action-chip')) {
      chip.disabled = busy;
    }
    els.textarea.disabled = busy;
    syncComposerState();
  }

  function runPrompt(prompt: string, pageContext: string): void {
    if (requestInFlight) return;
    void streamPrompt(
      prompt,
      pageContext,
      els.responseArea,
      setBusy,
      () => runPrompt(prompt, pageContext),
      openSidePanel,
    );
  }

  function showContextTitle(): void {
    const title = sanitizePageText(
      truncatePageText(document.title || 'Untitled', MAX_PAGE_TITLE_CHARS),
    );
    els.contextChip.textContent = title;
    els.contextChip.title = title;
  }

  function refreshContext(): PageContext {
    const fresh = capturePageContext();
    showContextTitle();
    updateDisclosure(els.disclosure, fresh.url, fresh.pageText.length);
    return fresh;
  }

  async function runCaptionAction(action: PageAction): Promise<void> {
    if (requestInFlight) return;
    const url = window.location.href;
    const title = sanitizePageText(
      truncatePageText(document.title || 'Untitled', MAX_PAGE_TITLE_CHARS),
    );
    setBusy(true);
    els.responseArea.textContent = 'Reading the video captions…';
    const transcript = await readYouTubeTranscript(url);
    setBusy(false);
    if (transcript.status !== 'ok') {
      els.responseArea.textContent =
        transcript.status === 'none'
          ? 'This video has no captions, so there is no transcript to read. Ask about the page instead.'
          : `The video captions could not be read. ${transcript.message}`;
      return;
    }
    const text = sanitizePageText(truncatePageText(transcript.text));
    updateDisclosure(els.disclosure, url, text.length, 'captions');
    const kind = transcript.autoGenerated ? 'auto-generated captions' : 'captions';
    const cut = text.length < transcript.text.length ? ', first 30,000 characters' : '';
    runPrompt(
      action.buildPrompt(title, ''),
      `Page title: ${title}\n\nVideo transcript (${kind}, language ${transcript.languageCode}${cut}):\n${text}`,
    );
  }

  function rebuildChips(): void {
    const url = window.location.href;
    updateDisclosure(els.disclosure, url, null);
    showContextTitle();
    buildActionChips(getPageActions(url), els.actionsRow, (action) => {
      if (action.readsVideoCaptions) {
        void runCaptionAction(action);
        return;
      }
      const fresh = refreshContext();
      runPrompt(
        action.buildPrompt(fresh.title, ''),
        `Page title: ${fresh.title}\n\nVisible page text:\n${fresh.pageText}`,
      );
    });
  }

  rebuildChips();
  showContextTitle();

  window.addEventListener('popstate', rebuildChips);
  (window as Window & { navigation?: EventTarget }).navigation?.addEventListener(
    'currententrychange',
    rebuildChips,
  );

  function submitComposer(): void {
    const text = els.textarea.value.trim();
    if (!text || requestInFlight) return;
    const fresh = refreshContext();
    els.textarea.value = '';
    autoResizeTextarea(els.textarea);
    syncComposerState();
    runPrompt(text, `Page title: ${fresh.title}\n\nVisible page text:\n${fresh.pageText}`);
  }

  els.submitBtn.addEventListener('click', submitComposer);
  els.textarea.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !isImeComposingKey(e)) {
      e.preventDefault();
      submitComposer();
    }
  });
  els.textarea.addEventListener('input', () => {
    autoResizeTextarea(els.textarea);
    syncComposerState();
  });

  let isOpen = false;
  let hideTimer: ReturnType<typeof setTimeout> | null = null;

  function withdrawFromPage(afterSlide: boolean): void {
    els.panel.setAttribute('inert', '');
    els.panel.setAttribute('aria-hidden', 'true');
    if (hideTimer !== null) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (!afterSlide) {
      els.panel.classList.add('agi-panel--hidden');
      return;
    }
    hideTimer = setTimeout(() => {
      hideTimer = null;
      els.panel.classList.add('agi-panel--hidden');
    }, PANEL_SLIDE_MS);
  }

  withdrawFromPage(false);

  function focusComposer(pointer: boolean): void {
    if (pointer) els.textarea.setAttribute('data-pointer-focus', '');
    els.textarea.focus();
  }

  function open(pointer = false): void {
    if (isOpen) return;
    isOpen = true;
    if (hideTimer !== null) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    els.panel.classList.remove('agi-panel--hidden');
    els.panel.removeAttribute('inert');
    els.panel.removeAttribute('aria-hidden');
    els.panel.classList.add('open');
    refreshContext();
    focusComposer(pointer);
  }

  function closePanel(restoreFocus = true): void {
    if (!isOpen) return;
    isOpen = false;
    if (requestInFlight) {
      chrome.runtime.sendMessage({ type: 'CANCEL_IN_PAGE_PROMPT' }).catch(() => {});
    }
    els.panel.classList.remove('open');
    withdrawFromPage(true);
    if (restoreFocus && returnFocus?.isConnected) returnFocus.focus();
  }

  function close(): void {
    closePanel(true);
  }

  function toggle(pointer = false): void {
    if (isOpen) close();
    else open(pointer);
  }

  els.closeBtn.addEventListener('click', close);

  els.newBtn.addEventListener('click', (event) => {
    if (requestInFlight) return;
    els.responseArea.textContent = '';
    els.textarea.value = '';
    autoResizeTextarea(els.textarea);
    syncComposerState();
    rebuildChips();
    focusComposer(event.detail > 0);
  });

  function openSidePanel(): void {
    const failed = (reason?: string): void => {
      els.responseArea.textContent = reason || SIDE_PANEL_OPEN_FAILED;
    };
    void chrome.runtime
      .sendMessage({ type: 'OPEN_SIDE_PANEL' })
      .then((response: { success?: boolean; error?: string } | undefined) => {
        if (response?.success === true) closePanel(false);
        else failed(response?.error);
      })
      .catch(() => failed());
  }

  els.openSidePanelBtn.addEventListener('click', openSidePanel);

  els.settingsBtn.addEventListener('click', () => {
    void chrome.runtime
      .sendMessage({ type: 'OPEN_EXTENSION_SETTINGS' })
      .then((response: { success?: boolean; error?: string } | undefined) => {
        if (response?.success === true) {
          closePanel(false);
          return;
        }
        els.responseArea.textContent =
          response?.error ?? 'Settings could not be opened. Open them from the extension menu.';
      })
      .catch(() => {
        els.responseArea.textContent =
          'Settings could not be opened. Open them from the extension menu.';
      });
  });

  host.addEventListener('keydown', (e: Event) => {
    if ((e as KeyboardEvent).key === 'Escape') close();
  });

  function destroy(): void {
    window.removeEventListener('popstate', rebuildChips);
    (window as Window & { navigation?: EventTarget }).navigation?.removeEventListener(
      'currententrychange',
      rebuildChips,
    );
    if (hideTimer !== null) clearTimeout(hideTimer);
    activePromptPort?.disconnect();
    host.remove();
  }

  return {
    host,
    open,
    close,
    toggle,
    destroy,
    setReturnFocus: (element: HTMLElement | null) => {
      returnFocus = element;
    },
  };
}
