import {
  BROWSER_COMMAND_PROTOCOL_VERSION,
  isBrowserCommandRequest,
  type BrowserCommandRequest,
  type BrowserCommandResult,
  type BrowserTabSummary,
} from '@agiworkforce/types';
import { webDomainAllowed, type WebDomainRules } from '@agiworkforce/cloud-contracts';
import { sanitizePageText } from '../../background/policy';
import { authorizeBrowserToolTab, authorizeBrowserToolUrl } from '../browser-tools/tabAuthority';
import { watchDownloadsStartedBy } from '../browser-tools/downloads';
import { pairedDestinationRefusal } from '../computer-use/approvalPolicy';
import type { NativeTypingReceipt } from '../computer-use/cdpDriver';
import { SCREENSHOT_MIME_TYPE } from '../computer-use/screenshotEncoding';

export const MAX_DESKTOP_PAGE_TEXT_CHARS = 20_000;
export const MAX_DESKTOP_FILL_FIELDS = 50;
const MAX_DESKTOP_FILL_VALUE_CHARS = 10_000;
const MAX_DESKTOP_FIND_QUERY_CHARS = 200;

/**
 * A desktop-issued page action, carried out here.
 *
 * The paired desktop has already asked its user about the action; this side
 * still holds every action to the extension's own bar, the approved-sites list
 * plus the browser-control grant, because a paired desktop is a caller, not an
 * authority over what Chrome may do.
 */
export interface DesktopCommandContext {
  resolveTabId: (explicitTabId?: number) => Promise<number | null>;
  listTabs: () => Promise<BrowserTabSummary[]>;
  openTab?: (url: string) => Promise<unknown>;
  send: (tabId: number, message: Record<string, unknown>) => Promise<Record<string, unknown>>;
  navigate: (tabId: number, url: string) => Promise<void>;
  stop?: (tabId: number) => Promise<void>;
  history: (tabId: number, direction: 'back' | 'forward') => Promise<void>;
  tabUrl: (tabId: number) => Promise<string>;
  capture: (tabId: number) => Promise<string>;
  click?: (
    tabId: number,
    selector: string,
  ) => Promise<{ inputSource: 'cdp'; nativeInputAcknowledged: true; targetVerified: true }>;
  type?: (
    tabId: number,
    selector: string,
    text: string,
    clear: boolean,
  ) => Promise<NativeTypingReceipt>;
}

function failed(id: string, error: string): BrowserCommandResult {
  return { version: BROWSER_COMMAND_PROTOCOL_VERSION, id, ok: false, error };
}

function succeeded(id: string, value: unknown): BrowserCommandResult {
  return { version: BROWSER_COMMAND_PROTOCOL_VERSION, id, ok: true, value };
}

function requireSuccess(response: Record<string, unknown>): Record<string, unknown> {
  if (response['success'] !== true) {
    throw new Error(
      typeof response['error'] === 'string' ? response['error'] : 'The page refused that action.',
    );
  }
  return response;
}

function httpUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error('A URL is required.');
  const parsed = new URL(value);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https addresses are supported.');
  }
  return parsed.toString();
}

function fillFields(value: unknown): Array<{ selector: string; value: string }> {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('List the fields to fill, each with a CSS selector and a value.');
  }
  if (value.length > MAX_DESKTOP_FILL_FIELDS) {
    throw new Error(`Fill at most ${MAX_DESKTOP_FILL_FIELDS} fields in one call.`);
  }
  return value.map((field) => {
    const record = field && typeof field === 'object' ? (field as Record<string, unknown>) : {};
    const selector = record['selector'];
    const text = record['value'];
    if (typeof selector !== 'string' || selector.trim().length === 0) {
      throw new Error('Each field needs a CSS selector.');
    }
    if (typeof text !== 'string' || text.length > MAX_DESKTOP_FILL_VALUE_CHARS) {
      throw new Error(
        `Each field needs a text value of at most ${MAX_DESKTOP_FILL_VALUE_CHARS} characters.`,
      );
    }
    return { selector, value: text };
  });
}

function requireSelector(args: Record<string, unknown>): string {
  const selector = args['selector'];
  if (typeof selector !== 'string' || selector.trim().length === 0) {
    throw new Error('A CSS selector is required.');
  }
  return selector;
}

async function execute(
  request: BrowserCommandRequest,
  tabId: number,
  context: DesktopCommandContext,
  sourceUrl: string,
): Promise<unknown> {
  const { args } = request;

  switch (request.command) {
    case 'browser_open_tab':
      throw new Error('Opening a tab requires the owned browser driver.');
    case 'browser_list_tabs':
      return context.listTabs();
    case 'browser_read_page': {
      const info = requireSuccess(await context.send(tabId, { type: 'GET_PAGE_INFO' }));
      if (info['url'] !== sourceUrl || typeof info['title'] !== 'string')
        throw new Error('The paired page metadata changed before it could be read.');
      const text = requireSuccess(
        await context.send(tabId, { type: 'GET_TEXT', selector: 'body' }),
      );
      const current = await authorizeBrowserToolTab(tabId, { task: undefined });
      if (current.url !== sourceUrl || typeof text['text'] !== 'string')
        throw new Error('The paired page changed while its text was being read.');
      return {
        url: typeof info['url'] === 'string' ? info['url'] : '',
        title: typeof info['title'] === 'string' ? info['title'] : '',
        text:
          typeof text['text'] === 'string'
            ? sanitizePageText(text['text']).slice(0, MAX_DESKTOP_PAGE_TEXT_CHARS)
            : '',
      };
    }
    case 'browser_click':
      if (!context.click) throw new Error('The paired native browser driver is unavailable.');
      return context.click(tabId, requireSelector(args));
    case 'browser_type': {
      const text = args['text'];
      if (typeof text !== 'string') throw new Error('Text is required.');
      if (!context.type) throw new Error('The paired native browser driver is unavailable.');
      return context.type(tabId, requireSelector(args), text, args['clear'] === true);
    }
    case 'browser_navigate': {
      const url = httpUrl(args['url']);
      const refusal = pairedDestinationRefusal(url);
      if (refusal) throw new Error(refusal);
      await authorizeBrowserToolUrl(url, { task: undefined });
      const current = await authorizeBrowserToolTab(tabId, { task: undefined });
      if (current.url !== sourceUrl)
        throw new Error(
          'The paired browser tab changed before navigation. Ask again for the current page.',
        );
      await context.navigate(tabId, url);
      return { url };
    }
    case 'browser_screenshot':
      return { dataUrl: `data:${SCREENSHOT_MIME_TYPE};base64,${await context.capture(tabId)}` };
    case 'browser_console': {
      const response = requireSuccess(
        await context.send(tabId, { ...args, type: 'READ_PAGE_CONSOLE' }),
      );
      return { origin: response['origin'], console: response['console'] };
    }
    case 'browser_network': {
      const response = requireSuccess(
        await context.send(tabId, { ...args, type: 'READ_PAGE_NETWORK' }),
      );
      return { origin: response['origin'], network: response['network'] };
    }
    case 'browser_find': {
      const query = args['query'];
      if (
        query !== undefined &&
        (typeof query !== 'string' || query.length > MAX_DESKTOP_FIND_QUERY_CHARS)
      ) {
        throw new Error(
          `A search term is text of at most ${MAX_DESKTOP_FIND_QUERY_CHARS} characters.`,
        );
      }
      const response = requireSuccess(
        await context.send(tabId, {
          type: 'FIND_ELEMENTS',
          ...(query === undefined ? {} : { query }),
        }),
      );
      return { elements: response['elements'] };
    }
    case 'browser_fill_form': {
      const response = requireSuccess(
        await context.send(tabId, { type: 'FILL_FIELDS', fields: fillFields(args['fields']) }),
      );
      return { filled: response['filled'], failed: response['failed'] };
    }
    case 'browser_stop': {
      if (!context.stop) throw new Error('The paired native browser driver is unavailable.');
      await context.stop(tabId);
      return { stopped: true };
    }
    case 'browser_history': {
      const direction = args['direction'];
      if (direction !== 'back' && direction !== 'forward') {
        throw new Error('Say whether to go back or forward.');
      }
      await context.history(tabId, direction);
      const url = await context.tabUrl(tabId);
      try {
        const refusal = pairedDestinationRefusal(url);
        if (refusal) throw new Error(`${refusal} The tab went back.`);
        await authorizeBrowserToolUrl(url, { task: undefined });
      } catch (error) {
        await context.history(tabId, direction === 'back' ? 'forward' : 'back');
        throw error;
      }
      return { direction, url };
    }
    case 'browser_download': {
      const response = requireSuccess(
        await context.send(tabId, {
          type: 'START_DOWNLOAD',
          url: httpUrl(args['url']),
          ...(request.siteRules ? { siteRules: request.siteRules } : {}),
        }),
      );
      return { download: response['download'] };
    }
  }
}

const OFF_LIMITS =
  'is a site your workspace administrator does not allow the assistant to use, so nothing from it was read.';

/** Commands that can leave the tab on a page the command did not name. */
const MOVES_THE_TAB: ReadonlySet<string> = new Set([
  'browser_navigate',
  'browser_click',
  'browser_type',
  'browser_fill_form',
  'browser_history',
]);

async function readTabUrl(tabId: number, context: DesktopCommandContext): Promise<string | null> {
  try {
    const url = await context.tabUrl(tabId);
    return typeof url === 'string' && url.length > 0 ? url : null;
  } catch {
    return null;
  }
}

function siteRulesOf(value: unknown): WebDomainRules | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const list = (entry: unknown) =>
    Array.isArray(entry) ? entry.filter((item): item is string => typeof item === 'string') : [];
  const rules = { allow: list(record['allow']), deny: list(record['deny']) };
  return rules.allow.length > 0 || rules.deny.length > 0 ? rules : null;
}

/**
 * Before acting: the tab the command reads or acts on must be on an allowed
 * site, and so must any address it opens or downloads. Opening or going back
 * from a blocked page is how the user leaves it, so those are judged by where
 * they land instead.
 */
async function refusalBeforeActing(
  request: BrowserCommandRequest,
  tabId: number,
  rules: WebDomainRules,
  context: DesktopCommandContext,
): Promise<string | null> {
  const target = request.args['url'];
  if (typeof target === 'string' && !webDomainAllowed(rules, target)) {
    return `${target} ${OFF_LIMITS}`;
  }
  if (request.command === 'browser_navigate' || request.command === 'browser_history') return null;
  const current = await readTabUrl(tabId, context);
  if (current === null) {
    return rules.allow.length > 0
      ? 'The address of the tab could not be read, so it could not be checked against your workspace website rules.'
      : null;
  }
  return webDomainAllowed(rules, current) ? null : `The open tab, ${current}, ${OFF_LIMITS}`;
}

/**
 * After acting: a redirect or a click can land somewhere nobody named. A tab
 * that moved onto a blocked site goes back, and the result is withheld; an
 * address that cannot be read counts as blocked under an allow list.
 */
async function refusalAfterActing(
  command: string,
  tabId: number,
  landed: string | null,
  rules: WebDomainRules,
  context: DesktopCommandContext,
): Promise<string | null> {
  const allowed = landed === null ? rules.allow.length === 0 : webDomainAllowed(rules, landed);
  if (allowed) return null;
  if (MOVES_THE_TAB.has(command) && command !== 'browser_history') {
    await context.history(tabId, 'back').catch(() => undefined);
  }
  return landed === null
    ? 'The page the tab moved to could not be read, so its content was withheld under your workspace website rules.'
    : `The tab moved to ${landed}, which ${OFF_LIMITS} It went back.`;
}

/** Every result names the page the tab is on, for the desktop to check again. */
function withTabUrl(value: unknown, tabUrl: string | null): unknown {
  if (tabUrl === null || !value || typeof value !== 'object' || Array.isArray(value)) return value;
  return { ...(value as Record<string, unknown>), tabUrl };
}

export async function runDesktopBrowserCommand(
  raw: unknown,
  context: DesktopCommandContext,
): Promise<BrowserCommandResult> {
  if (!isBrowserCommandRequest(raw)) {
    const id =
      raw && typeof raw === 'object' && typeof (raw as { id?: unknown }).id === 'string'
        ? (raw as { id: string }).id
        : '';
    return failed(id, 'AGI Desktop asked for an action this extension does not support.');
  }

  try {
    if (raw.command === 'browser_open_tab') {
      const url = raw.args['url'];
      if (typeof url !== 'string' || !context.openTab)
        return failed(raw.id, 'Opening a new tab is unavailable.');
      const parsed = new URL(url);
      if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password)
        return failed(raw.id, 'Only HTTP addresses without credentials can be opened.');
      const rules = siteRulesOf(raw.siteRules);
      if (rules && !webDomainAllowed(rules, url))
        return failed(raw.id, 'The workspace website rules refuse this address.');
      const refusal = pairedDestinationRefusal(url);
      if (refusal) return failed(raw.id, refusal);
      await authorizeBrowserToolUrl(url, { task: undefined });
      return succeeded(raw.id, await context.openTab(url));
    }
    if (raw.command === 'browser_list_tabs') {
      return succeeded(raw.id, await context.listTabs());
    }
    const requestedTabId = raw.args['tabId'];
    const explicitTabId =
      typeof requestedTabId === 'number' && Number.isInteger(requestedTabId)
        ? requestedTabId
        : undefined;
    const tabId = await context.resolveTabId(explicitTabId);
    if (explicitTabId !== undefined && tabId !== explicitTabId) {
      return failed(raw.id, 'That tab is no longer open in Chrome.');
    }
    if (tabId === null) {
      return failed(raw.id, 'No web page is open in Chrome for that action.');
    }
    const authorized = await authorizeBrowserToolTab(tabId, { task: undefined });
    const onSensitiveSite = pairedDestinationRefusal(authorized.url);
    if (onSensitiveSite) return failed(raw.id, onSensitiveSite);
    const rules = siteRulesOf(raw.siteRules);
    const refusal = rules ? await refusalBeforeActing(raw, tabId, rules, context) : null;
    if (refusal) return failed(raw.id, refusal);
    if (rules && MOVES_THE_TAB.has(raw.command)) {
      watchDownloadsStartedBy(rules, async () => [
        authorized.url,
        await readTabUrl(tabId, context),
      ]);
    }
    const value = await execute(raw, tabId, context, authorized.url);
    const landed = await readTabUrl(tabId, context);
    const landedSensitive = MOVES_THE_TAB.has(raw.command)
      ? pairedDestinationRefusal(landed)
      : null;
    if (landedSensitive) {
      if (raw.command !== 'browser_history')
        await context.history(tabId, 'back').catch(() => undefined);
      return failed(raw.id, `${landedSensitive} The tab went back.`);
    }
    if (rules) {
      const blocked = await refusalAfterActing(raw.command, tabId, landed, rules, context);
      if (blocked) return failed(raw.id, blocked);
    }
    return succeeded(raw.id, withTabUrl(value, landed));
  } catch (error) {
    return failed(raw.id, error instanceof Error ? error.message : 'That action failed.');
  }
}
