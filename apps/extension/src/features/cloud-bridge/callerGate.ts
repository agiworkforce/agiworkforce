import { t } from '../../i18n';
import { readPageDocument } from '../browser-tools/documentBridge';
import { pageChangedResult } from '../computer-use/taskNavigation';
import { CHAT_READ_PAGE_TOOL } from '../computer-use/chatBrowserTools';
import {
  PAGE_CHANGED_REASON,
  sameTurnPage,
  type SiteAccessScope,
} from '../computer-use/siteAccess';
import type { ToolCall } from '../computer-use/toolHandoff';
import { CallerToolCustodyError } from './callerToolCustody';
import type { CallerBrowserContext } from './callerBrowserContext';

/**
 * Whether a caller call only reads the page. Reading is held to the lower bar of
 * `authorizeBrowserReadTab`; every other call, including the ones this does not
 * recognise, keeps the full browser-control bar.
 */
export function callerCallScope(call: Pick<ToolCall, 'function'> | undefined): SiteAccessScope {
  return call?.function.name === CHAT_READ_PAGE_TOOL ? 'read' : 'act';
}

/**
 * A reading call needs the same tab on the same origin, not the same address: a
 * single-page site rewrites its address while it loads and on every click. A
 * different tab, window or origin is another page and stops the call.
 */
export async function assertCallerReadPage(
  context: Pick<CallerBrowserContext, 'tabId' | 'windowId' | 'url'>,
  assertCurrent: () => void,
): Promise<void> {
  assertCurrent();
  const tab = await chrome.tabs.get(context.tabId).catch(() => undefined);
  assertCurrent();
  if (!sameTurnPage({ tabId: context.tabId, windowId: context.windowId, url: context.url }, tab))
    throw new Error(PAGE_CHANGED_REASON);
}

/**
 * The gate never reports a failure as something else: a refusal reaches the user with
 * its own words, not as "browser recovery state could not be saved".
 */
export function callerGateFailure(error: unknown): unknown {
  if (error instanceof CallerToolCustodyError) return error;
  if (error instanceof CallerPageChangedError) return error;
  if (error instanceof DOMException && error.name === 'AbortError') return error;
  return new CallerToolCustodyError(
    error instanceof Error && error.message ? error.message : t('spSiteAccessGateFallback'),
  );
}

/**
 * The page the task read has been replaced by another one in the same tab. It is a result for
 * the model, not a failure of the task: nothing ran, and the new address is in the message.
 */
export class CallerPageChangedError extends Error {
  readonly address: string | null;
  constructor(address: string | null) {
    super(pageChangedResult(address, { readBelow: false }));
    this.name = 'CallerPageChangedError';
    this.address = address;
  }
}

/**
 * Whether an action may go to a tab, in two separate checks.
 *
 * Authority: the tab is one the task owns (the one it started on, one the user attached, one it
 * opened) and sits in the task's window. Which site it is on is not decided here: the caller
 * authorizes the tab's address as the browser reports it at this moment, never the address the
 * task began on.
 *
 * Freshness: the document in the tab is the one the model last read. A different document is
 * not refused, it is reported as {@link CallerPageChangedError} so the model reads again.
 */
export async function assertCallerActionPage(
  context: Pick<CallerBrowserContext, 'tabId' | 'windowId' | 'documentId'>,
  taskTabIds: readonly number[],
  assertCurrent: () => void,
): Promise<{ readonly url: string }> {
  assertCurrent();
  if (!taskTabIds.includes(context.tabId)) throw new Error(t('spTaskTabNotOwned'));
  const tab = await chrome.tabs.get(context.tabId).catch(() => undefined);
  assertCurrent();
  if (!tab || typeof tab.url !== 'string' || !tab.url || tab.windowId !== context.windowId)
    throw new Error(PAGE_CHANGED_REASON);
  if (context.documentId === undefined) return { url: tab.url };
  let current: string | undefined;
  try {
    current = (await readPageDocument(context.tabId, tab.url)).documentId;
  } catch {
    // The tab was still loading or moved while it was read: the next look settles it.
    throw new CallerPageChangedError(tab.url);
  }
  assertCurrent();
  if (current !== context.documentId) throw new CallerPageChangedError(tab.url);
  return { url: tab.url };
}

/** Three stale results in a row, with no action completing between them, end the turn. */
export class CallerStaleStreak {
  private count = 0;
  private address: string | null = null;
  hit(address: string | null): number {
    this.count += 1;
    this.address = address;
    return this.count;
  }
  reset(): void {
    this.count = 0;
  }
  get lastAddress(): string | null {
    return this.address;
  }
}
