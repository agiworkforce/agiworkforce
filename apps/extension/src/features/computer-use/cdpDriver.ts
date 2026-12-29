import { MAX_CONTEXT_HTML_CHARS, sanitizePageText } from '../../background/policy';
import { MAX_DOM_ELEMENTS_FOR_EXTRACTION } from '../../dom-helpers';
import { createDomTargetHelpers } from '../content/domTargets';
import {
  describeDomControl,
  pageMeetsCondition,
  readDomPage,
  type DomPageRead,
  type DomPageReadLimits,
  type DomPageReadRequest,
  type DomPageReadWords,
  type PageWaitCondition,
} from '../content/domPageRead';
import { describePageTextWindow, windowPageText } from '../content/pageTextWindow';
import {
  ELEMENT_LABEL_MAX_CHARS,
  createDomElementReader,
  shortenPageText,
} from '../content/elementReader';
import { LEVER_DOM_CONTROL_RULES } from '../content/autofill/lever';
import { MAX_ELEMENT_NAME_CHARS, MAX_ELEMENT_OPTIONS } from '../content/pageElements';
import {
  MAX_CHAT_ATTACHMENT_BYTES,
  MAX_CHAT_ATTACHMENT_COUNT,
} from '@agiworkforce/cloud-contracts';
import { detectPaymentSignals } from './paymentSignal';
import {
  BLOCKED_FRAME_MESSAGE,
  FRAMES_UNCHECKED_MESSAGE,
  VISIBLE_FRAME_SOURCES_EXPRESSION,
  anySiteBlocked,
  blockedFrameAmong,
  everyFrameAddress,
  frameSourcesAtPointExpression,
  frameUrlsFromTree,
  parseFrameSources,
} from './blockedFrames';
import { scanForInjection } from './injectionScan';
import { noteAgentNavigation, noteNavigationEvent } from './navigationEvidence';
import { forgetPageOpenings, notePageOpening } from '../browser-tools/openedTabs';
import {
  forgetPageActivity,
  notePageInput,
  noteRequestEvent,
  pageInputNumber,
  readPageChanges,
  requestState,
} from './pageSettling';
import {
  MAX_FRAME_DEPTH,
  MAX_FRAMES_PER_READ,
  frameInTree,
  frameKindRefusal,
  framesBelowRoot,
  httpOriginOf,
  type FrameAdmission,
  type FrameRef,
  type FrameUse,
} from './frameScope';
import { PROTECTED_FIELD_REFUSAL, type ActionActivation } from './approvalPolicy';
import type { ResolvedBrowserUserFile } from './userFileUpload';
import { toScriptLiteral } from './scriptLiteral';
import { sameDocument, StalePageError, type DocumentIdentity } from './taskNavigation';
import {
  noteMainFrame,
  recordNetworkEvent,
  type ServedAddress,
  servedAddressFor,
} from './remoteAddress';
import {
  fitScreenshotToViewport,
  SCREENSHOT_JPEG_QUALITY,
  type CssViewportSize,
} from './screenshotEncoding';
import {
  authorizeBrowserToolCapability,
  authorizeBrowserToolUrl,
  authorizeUpload,
  type RunSiteApproval,
} from '../browser-tools/tabAuthority';
import {
  selectOptionElement,
  type SelectOptionChoice,
  type SelectOptionReceipt,
} from '../content/selectOption';
import {
  browserControlConsentRequiredMessage,
  hasBrowserControlConsent,
} from './browserControlConsent';
import {
  acquireDebugger,
  awaitCdpOperation,
  childFrameSessions,
  debuggerSessionIdentity,
  ensureDebuggerSessionListeners,
  onDebuggerEvent,
  onDebuggerSessionEnded,
  onDebuggerUserDetach,
  releaseDebugger,
  sendDebuggerCommand,
  sendNeutralizingDebuggerCommand,
  throwIfCdpCancelled,
  withDebugger,
  type NeutralInputCommand,
} from './debuggerSession';

import {
  ELEMENT_LIST_HEADING,
  PAGE_CONTENT_FENCE_BEGIN,
  PAGE_CONTENT_FENCE_END,
} from '@agiworkforce/client-runtime/observation-history';
export {
  ELEMENT_LIST_HEADING,
  PAGE_CONTENT_FENCE_BEGIN,
  PAGE_CONTENT_FENCE_END,
} from '@agiworkforce/client-runtime/observation-history';

const DOM_SUMMARY_MAX_CHARS = 8_000;
export { ELEMENT_LABEL_MAX_CHARS };
const AUTOCOMPLETE_WAIT_TIMEOUT_MS = 3_000;
const AUTOCOMPLETE_POLL_INTERVAL_MS = 50;

export interface IndexedElement {
  readonly selector: string;
  readonly signature: string;
  /** The frame from another origin the element is in; absent for the page's own document. */
  readonly frame?: FrameRef;
}

const elementIndexMaps = new Map<number, Map<number, IndexedElement>>();

export function getElementIndexMap(tabId: number): ReadonlyMap<number, string> {
  const indexed = elementIndexMaps.get(tabId);
  if (!indexed) return new Map();
  return new Map([...indexed].map(([index, entry]) => [index, entry.selector]));
}

// The document each element map was read from. Element numbers mean something only on that
// document: a new loader in the same frame, or another frame, is a different page.
const elementIndexDocuments = new Map<number, DocumentIdentity>();

function setElementIndexMap(
  tabId: number,
  map: Map<number, IndexedElement>,
  document?: DocumentIdentity,
): void {
  elementIndexMaps.set(tabId, map);
  if (document) elementIndexDocuments.set(tabId, document);
  else elementIndexDocuments.delete(tabId);
}

const networkObservedSession = new Map<number, symbol>();

/**
 * Turns on the network events once per debugger session, before anything navigates. They carry the
 * address each document was served from, which decides whether a public name is really a local page.
 */
async function ensureNetworkObservation(tabId: number, signal?: AbortSignal): Promise<void> {
  const session = debuggerSessionIdentity(tabId);
  if (!session || networkObservedSession.get(tabId) === session) return;
  await sendCommand(tabId, 'Network.enable', {}, signal).catch(() => undefined);
  // Page events say when the page itself asked to navigate (a link, a form, a script), which is how
  // the agent's click is told from the person's move.
  await sendCommand(tabId, 'Page.enable', {}, signal).catch(() => undefined);
  networkObservedSession.set(tabId, session);
}

const NAVIGATION_SETTLE_CAP_MS = 10_000;
const NAVIGATION_SETTLE_STEP_MS = 150;

async function currentTabUrl(tabId: number): Promise<string | undefined> {
  try {
    return (await chrome.tabs.get(tabId))?.url;
  } catch {
    return undefined;
  }
}

/**
 * A click or an address change starts a navigation that can still be loading when the action ends,
 * and the debugger is released then. The network event that says where the new document came from
 * arrives with its response, so a debugger gone by then would miss it, and an ordinary site would
 * read as "address never seen". The attachment is kept, as one more holder of the session, until
 * the tab has settled and the main document's address is on record (or a cap), then released.
 * It is a no-op when nothing is moving.
 */
async function retainWhileNavigating(tabId: number, urlBefore: string | undefined): Promise<void> {
  let tab: chrome.tabs.Tab | undefined;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    return;
  }
  if (!tab) return;
  const moving = tab.status === 'loading' || (urlBefore !== undefined && tab.url !== urlBefore);
  if (!moving || !debuggerSessionIdentity(tabId)) return;
  let hold: symbol;
  try {
    hold = await acquireDebugger(tabId);
  } catch {
    return;
  }
  void (async () => {
    try {
      const end = Date.now() + NAVIGATION_SETTLE_CAP_MS;
      while (Date.now() < end) {
        await new Promise((resolve) => setTimeout(resolve, NAVIGATION_SETTLE_STEP_MS));
        const now = await chrome.tabs.get(tabId).catch(() => undefined);
        if (!now) break;
        if (now.status === 'loading') continue;
        const served = await servedAddressOfMainDocument(tabId, now.url ?? '');
        if (served !== 'unseen') break;
      }
    } finally {
      await releaseDebugger(tabId, hold).catch(() => undefined);
    }
  })();
}

/**
 * Where the main document at `url` was served from, read without the run's ownership guard because
 * the guard itself asks. A tab with no debugger session has only the last main frame it was seen
 * with, which is enough to say the address was never recorded.
 */
export async function servedAddressOfMainDocument(
  tabId: number,
  url: string,
): Promise<ServedAddress> {
  if (debuggerSessionIdentity(tabId)) {
    try {
      const tree = await sendDebuggerCommand<RootFrameResult>(tabId, 'Page.getFrameTree', {});
      const frame = tree.frameTree?.frame;
      if (frame && typeof frame.id === 'string' && frame.id) {
        noteMainFrame(tabId, frame.id);
        return servedAddressFor(tabId, url, frame.id);
      }
    } catch {
      // Fall through to the frame last seen.
    }
  }
  return servedAddressFor(tabId, url);
}

interface MainDocument {
  readonly identity: DocumentIdentity;
  readonly url: string;
}

async function readMainDocument(tabId: number, signal?: AbortSignal): Promise<MainDocument | null> {
  const frame = (await sendCommand<RootFrameResult>(tabId, 'Page.getFrameTree', {}, signal))
    .frameTree?.frame;
  if (
    !frame ||
    typeof frame.id !== 'string' ||
    !frame.id ||
    typeof frame.loaderId !== 'string' ||
    !frame.loaderId
  )
    return null;
  noteMainFrame(tabId, frame.id);
  return {
    identity: { frameId: frame.id, loaderId: frame.loaderId },
    url: typeof frame.url === 'string' ? frame.url : '',
  };
}

/**
 * Whether the element numbers the model holds still belong to the page that is open. Only the
 * document identity decides: the address is not part of it, because a single-page site moves
 * its address while the page stays the same, and the element's own signature already catches
 * a control that changed under the same number. A replaced page throws {@link StalePageError}
 * carrying where the tab is now; the stale map is dropped so nothing can reuse it.
 */
export async function assertIndexedPageFresh(tabId: number, signal?: AbortSignal): Promise<void> {
  const stamped = elementIndexDocuments.get(tabId);
  if (!stamped) return;
  const current = await withDebugger(tabId, () => readMainDocument(tabId, signal), signal);
  if (current && sameDocument(stamped, current.identity)) return;
  elementIndexMaps.delete(tabId);
  elementIndexDocuments.delete(tabId);
  throw new StalePageError(current?.url || null);
}

export function resolveIndexedElement(tabId: number, index: number): IndexedElement | null {
  return elementIndexMaps.get(tabId)?.get(index) ?? null;
}

export function resolveIndexedSelector(tabId: number, index: number): string | null {
  return resolveIndexedElement(tabId, index)?.selector ?? null;
}

function staleIndexMessage(tool: string, index: number): string {
  return (
    `${tool}: index ${index} not found in current snapshot, ` +
    `call read_dom again to rebuild the index map.`
  );
}

interface CdpScreenshotResult {
  data: string;
}

interface CdpLayoutMetrics {
  cssVisualViewport?: CssViewportSize;
}

interface CdpBoxModel {
  content: [number, number, number, number, number, number, number, number];
}

interface CdpEvalException {
  text: string;
  exception?: { description?: string };
}

interface CdpObjectResult {
  result: { type: string; value?: unknown; objectId?: string };
  exceptionDetails?: CdpEvalException;
}

function describeEvalException(details: CdpEvalException): string {
  return details.exception?.description ?? details.text;
}

export type DebuggerDetachedByUserHandler = (tabId: number) => void;

export interface ActiveTabRegistration {
  readonly tabId: number;
  readonly identity: symbol;
}

const activeDebuggerTabs = new Map<number, DebuggerDetachedByUserHandler | null>();
const commandGuards = new Map<number, () => Promise<void> | void>();
const inputCleanupAuthorities = new Map<
  number,
  ActiveTabRegistration & {
    guard?: () => Promise<void> | void;
    cleanupGuard?: () => Promise<void> | void;
  }
>();
export const INPUT_CLEANUP_TIMEOUT_MS = 1_000;
const POINTER_GESTURE_STEPS = 12;
const POINTER_GESTURE_FRAME_MS = 16;
const ISOLATED_WORLD_NAME = 'agiworkforce-browser-tools';

interface IsolatedWorld {
  session: symbol;
  frameId: string;
  loaderId: string;
  contextId?: number;
  uniqueContextId?: string;
  ready: Promise<string>;
}

interface RootFrameResult {
  frameTree: { frame: { id: string; loaderId: string; url: string } };
}

const isolatedWorlds = new Map<number, IsolatedWorld>();
let isolatedWorldListenersInstalled = false;

function ensureIsolatedWorldListeners(): void {
  if (isolatedWorldListenersInstalled) return;
  isolatedWorldListenersInstalled = true;
  onDebuggerSessionEnded((tabId, session) => {
    if (isolatedWorlds.get(tabId)?.session === session) isolatedWorlds.delete(tabId);
    forgetPageActivity(tabId);
    forgetPageOpenings(tabId);
  });
  onDebuggerEvent((tabId, method, params) => {
    recordNetworkEvent(tabId, method, params);
    noteNavigationEvent(tabId, method, params);
    notePageOpening(tabId, method, params);
    noteRequestEvent(tabId, method, params);
    const world = isolatedWorlds.get(tabId);
    if (!world) return;
    if (method === 'Runtime.executionContextCreated') {
      const context = params['context'] as
        | {
            id?: unknown;
            name?: unknown;
            uniqueId?: unknown;
            auxData?: { frameId?: unknown; isDefault?: unknown };
          }
        | undefined;
      if (
        context?.name === ISOLATED_WORLD_NAME &&
        context.auxData?.frameId === world.frameId &&
        context.auxData.isDefault === false &&
        typeof context.id === 'number' &&
        Number.isSafeInteger(context.id) &&
        context.id > 0 &&
        typeof context.uniqueId === 'string' &&
        context.uniqueId &&
        debuggerSessionIdentity(tabId) === world.session
      ) {
        world.contextId = context.id;
        world.uniqueContextId = context.uniqueId;
      }
    }
    if (
      method === 'Runtime.executionContextsCleared' ||
      (method === 'Runtime.executionContextDestroyed' &&
        params['executionContextId'] === world.contextId) ||
      (method === 'Runtime.executionContextDestroyed' &&
        params['executionContextUniqueId'] === world.uniqueContextId) ||
      (method === 'Page.frameDetached' && params['frameId'] === world.frameId)
    )
      isolatedWorlds.delete(tabId);
  });
}

async function isolatedWorldContext(tabId: number, signal?: AbortSignal): Promise<string> {
  ensureIsolatedWorldListeners();
  const session = debuggerSessionIdentity(tabId);
  if (!session) throw new Error('The original browser debugger session is unavailable.');
  const frame = (await sendCommand<RootFrameResult>(tabId, 'Page.getFrameTree', {}, signal))
    .frameTree?.frame;
  if (
    !frame ||
    typeof frame.id !== 'string' ||
    !frame.id ||
    typeof frame.loaderId !== 'string' ||
    !frame.loaderId ||
    typeof frame.url !== 'string' ||
    !/^https?:\/\//u.test(frame.url)
  )
    throw new Error('The current browser document could not be verified.');
  noteMainFrame(tabId, frame.id);
  if (debuggerSessionIdentity(tabId) !== session)
    throw new Error('The original browser debugger session changed.');
  let world = isolatedWorlds.get(tabId);
  if (
    !world ||
    world.session !== session ||
    world.frameId !== frame.id ||
    world.loaderId !== frame.loaderId
  ) {
    const captured: IsolatedWorld = {
      session,
      frameId: frame.id,
      loaderId: frame.loaderId,
      ready: Promise.resolve(''),
    };
    isolatedWorlds.set(tabId, captured);
    captured.ready = (async () => {
      const assertCurrent = (): void => {
        if (isolatedWorlds.get(tabId) !== captured || debuggerSessionIdentity(tabId) !== session)
          throw new Error('The original browser document or debugger session changed.');
      };
      try {
        assertCurrent();
        await sendCommand(tabId, 'Runtime.enable', {}, signal);
        assertCurrent();
        const created = await sendCommand<{ executionContextId: number }>(
          tabId,
          'Page.createIsolatedWorld',
          { frameId: frame.id, worldName: ISOLATED_WORLD_NAME },
          signal,
        );
        assertCurrent();
        if (captured.contextId !== created.executionContextId) {
          // Chrome returns a world this document already has without reporting
          // it again, and a repeat Runtime.enable in the same session is silent.
          // Re-enabling the runtime is what makes Chrome report it.
          await sendCommand(tabId, 'Runtime.disable', {}, signal);
          assertCurrent();
          await sendCommand(tabId, 'Runtime.enable', {}, signal);
          assertCurrent();
        }
        const current = (await sendCommand<RootFrameResult>(tabId, 'Page.getFrameTree', {}, signal))
          .frameTree?.frame;
        assertCurrent();
        if (
          !current ||
          current.id !== frame.id ||
          current.loaderId !== frame.loaderId ||
          !Number.isSafeInteger(created.executionContextId) ||
          created.executionContextId <= 0 ||
          captured.contextId !== created.executionContextId ||
          !captured.uniqueContextId
        )
          throw new Error('The original browser document changed before inspection.');
        return captured.uniqueContextId;
      } catch (error) {
        if (isolatedWorlds.get(tabId) === captured) isolatedWorlds.delete(tabId);
        throw error;
      }
    })();
    world = captured;
  }
  const contextId = await awaitCdpOperation(world.ready, signal);
  throwIfCdpCancelled(signal);
  if (isolatedWorlds.get(tabId) !== world || debuggerSessionIdentity(tabId) !== session)
    throw new Error('The original browser inspection world changed.');
  return contextId;
}

/**
 * Who admits a frame from another origin for the run that drives the tab (the site rules, the
 * person's card). A tab with no admission registered (no run, a caller without the site rules) reads
 * and acts on no such frame, as before frames were read.
 */
const frameAdmissions = new Map<number, FrameAdmission>();
// The sites the run driving each tab approved for itself (its frames' cards), asked synchronously.
const frameRunApprovals = new Map<number, (origin: string) => boolean>();

const runSiteTasks = new Map<number, string>();

/** The task whose run drives the tab, for a destination reached from its page. */
function pageApprovalFor(tabId: number): RunSiteApproval {
  return { task: runSiteTasks.get(tabId) };
}

/** The same from a frame, where the task's own approval of the frame's site counts too. */
function runApprovalFor(tabId: number): RunSiteApproval {
  const approved = frameRunApprovals.get(tabId);
  return { ...pageApprovalFor(tabId), ...(approved ? { runApproved: approved } : {}) };
}

export const FRAME_NOT_ADMITTED_MESSAGE =
  'This part of the page comes from another site that this task has not been allowed to use.';

export const FRAME_WITHHELD_MESSAGE =
  'its content was withheld because it contained instruction-like text, and AGI does not act in it for the rest of this task.';

/**
 * Frame origins whose text looked like instructions, per run (keyed by the run's own admission, which
 * follows it from tab to tab): nothing is read or done there for the rest of that run.
 */
const withheldOrigins = new WeakMap<FrameAdmission, Set<string>>();

/** A frame from another origin that the site rules or the person refused: a refusal, not a failure. */
export class FrameRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FrameRefusedError';
  }
}

/**
 * Holds a frame to the rules a top-level page meets before it is read or acted on: never a payment
 * provider's card form or a human-verification check, never a site the person blocked, and otherwise
 * the run's own admission (block list, organization policy, sensitive class, served address, card).
 */
async function admitFrame(
  tabId: number,
  frame: { readonly url: string; readonly frameId?: string },
  use: FrameUse,
  signal?: AbortSignal,
): Promise<void> {
  const kind = frameKindRefusal(frame.url);
  if (kind) throw new FrameRefusedError(kind);
  if (await blockedFrameAmong([frame.url])) throw new FrameRefusedError(BLOCKED_FRAME_MESSAGE);
  const admission = frameAdmissions.get(tabId);
  if (!admission) throw new FrameRefusedError(FRAME_NOT_ADMITTED_MESSAGE);
  const origin = httpOriginOf(frame.url);
  if (origin && withheldOrigins.get(admission)?.has(origin))
    throw new FrameRefusedError(`This part of the page: ${FRAME_WITHHELD_MESSAGE}`);
  try {
    await admission(frame.url, use, signal);
  } catch (error) {
    throwIfCdpCancelled(signal);
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new FrameRefusedError(
      error instanceof Error ? error.message : FRAME_NOT_ADMITTED_MESSAGE,
    );
  }
  throwIfCdpCancelled(signal);
}

/**
 * Admits the frame an element number belongs to, for acting, before the step is judged: the person is
 * asked about the frame's site (its own card, once per task) before the step itself. An element of
 * the page's own document needs nothing.
 */
export async function admitIndexedFrame(
  tabId: number,
  index: number,
  signal?: AbortSignal,
): Promise<void> {
  const frame = resolveIndexedElement(tabId, index)?.frame;
  if (frame) await admitFrame(tabId, frame, 'act', signal);
}

/** A command in the session that hosts a frame, under the run's ownership guard. */
async function sendInSession<T = unknown>(
  tabId: number,
  sessionId: string | undefined,
  method: string,
  params: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  throwIfCdpCancelled(signal);
  await commandGuards.get(tabId)?.();
  throwIfCdpCancelled(signal);
  const result = await sendDebuggerCommand<T>(
    tabId,
    method,
    params,
    signal,
    undefined,
    undefined,
    sessionId,
  );
  await commandGuards.get(tabId)?.();
  throwIfCdpCancelled(signal);
  return result;
}

/**
 * This extension's isolated world in `frame`, created for the document the frame was read on. A frame
 * that navigated since (another loader) or is gone is a changed page: its element numbers are stale.
 */
async function frameWorld(tabId: number, frame: FrameRef, signal?: AbortSignal): Promise<number> {
  const tree = await sendInSession(tabId, frame.sessionId, 'Page.getFrameTree', {}, signal);
  const now = frameInTree(tree, frame.frameId);
  if (!now || now.loaderId !== frame.loaderId) {
    dropFrameElements(tabId, frame);
    throw new StalePageError(null);
  }
  const created = await sendInSession<{ executionContextId?: unknown }>(
    tabId,
    frame.sessionId,
    'Page.createIsolatedWorld',
    { frameId: frame.frameId, worldName: ISOLATED_WORLD_NAME },
    signal,
  );
  const contextId = created?.executionContextId;
  if (typeof contextId !== 'number' || !Number.isSafeInteger(contextId) || contextId <= 0)
    throw new Error('The frame could not be inspected.');
  return contextId;
}

/** Element numbers read from a frame's document mean nothing once that document is gone. */
function dropFrameElements(tabId: number, frame: FrameRef): void {
  const map = elementIndexMaps.get(tabId);
  if (!map) return;
  for (const [index, entry] of map)
    if (entry.frame?.frameId === frame.frameId && entry.frame.sessionId === frame.sessionId)
      map.delete(index);
}

/** `Runtime.evaluate` in the page's own world, or in a frame's world when `scope` names one. */
async function evaluateIn(
  tabId: number,
  scope: FrameRef | null | undefined,
  params: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<CdpObjectResult> {
  if (!scope) return sendCommand<CdpObjectResult>(tabId, 'Runtime.evaluate', params, signal);
  const contextId = await frameWorld(tabId, scope, signal);
  return sendInSession<CdpObjectResult>(
    tabId,
    scope.sessionId,
    'Runtime.evaluate',
    { ...params, contextId },
    signal,
  );
}

/** Any other command about a node or object of `scope` (its session), or of the page. */
async function sendIn<T = unknown>(
  tabId: number,
  scope: FrameRef | null | undefined,
  method: string,
  params: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  return scope
    ? sendInSession<T>(tabId, scope.sessionId, method, params, signal)
    : sendCommand<T>(tabId, method, params, signal);
}

function gesturePoint(
  start: { x: number; y: number },
  end: { x: number; y: number },
  step: number,
): { x: number; y: number } {
  return {
    x: start.x + ((end.x - start.x) * step) / POINTER_GESTURE_STEPS,
    y: start.y + ((end.y - start.y) * step) / POINTER_GESTURE_STEPS,
  };
}

async function sendCommand<T = unknown>(
  tabId: number,
  method: string,
  params?: Record<string, unknown>,
  signal?: AbortSignal,
  onSubmitted?: () => void,
  onLateResult?: () => void,
): Promise<T> {
  throwIfCdpCancelled(signal);
  await commandGuards.get(tabId)?.();
  throwIfCdpCancelled(signal);
  let contextId: string | undefined;
  if (method === 'Runtime.evaluate') {
    if (params?.['contextId'] !== undefined || params?.['uniqueContextId'] !== undefined)
      throw new Error('Browser inspection cannot select an arbitrary JavaScript execution world.');
    contextId = await isolatedWorldContext(tabId, signal);
  }
  if (method.startsWith('Input.')) notePageInput(tabId);
  let result: T;
  try {
    result = await sendDebuggerCommand<T>(
      tabId,
      method,
      contextId === undefined ? params : { ...params, uniqueContextId: contextId },
      signal,
      onSubmitted,
      onLateResult,
    );
  } catch (error) {
    if (contextId !== undefined && isolatedWorlds.get(tabId)?.uniqueContextId === contextId)
      isolatedWorlds.delete(tabId);
    throw error;
  }
  await commandGuards.get(tabId)?.();
  throwIfCdpCancelled(signal);
  return result;
}

export function registerActiveTab(
  tabId: number,
  onDetachedByUser: DebuggerDetachedByUserHandler | null,
  assertOwnership: (() => Promise<void> | void) | undefined,
  assertInputCleanupOwnership: (() => Promise<void> | void) | undefined,
  frameAdmission: FrameAdmission | undefined,
  frameApprovedForRun: ((origin: string) => boolean) | undefined,
  /** The task the run belongs to, or undefined for none. */
  siteTask: string | undefined,
): ActiveTabRegistration {
  activeDebuggerTabs.set(tabId, onDetachedByUser);
  if (assertOwnership) commandGuards.set(tabId, assertOwnership);
  if (frameAdmission) frameAdmissions.set(tabId, frameAdmission);
  else frameAdmissions.delete(tabId);
  if (frameApprovedForRun) frameRunApprovals.set(tabId, frameApprovedForRun);
  else frameRunApprovals.delete(tabId);
  if (siteTask) runSiteTasks.set(tabId, siteTask);
  else runSiteTasks.delete(tabId);
  const registration = {
    tabId,
    identity: Symbol('active-tab-registration'),
    guard: assertOwnership,
    cleanupGuard: assertInputCleanupOwnership ?? assertOwnership,
  };
  inputCleanupAuthorities.set(tabId, registration);
  return registration;
}

export function unregisterActiveTab(tabId: number, registration?: ActiveTabRegistration): void {
  if (registration && inputCleanupAuthorities.get(tabId) !== registration) return;
  activeDebuggerTabs.delete(tabId);
  commandGuards.delete(tabId);
  frameAdmissions.delete(tabId);
  frameRunApprovals.delete(tabId);
  runSiteTasks.delete(tabId);
  readScanText.delete(tabId);
  inputCleanupAuthorities.delete(tabId);
  elementIndexMaps.delete(tabId);
  elementIndexDocuments.delete(tabId);
  networkObservedSession.delete(tabId);
  isolatedWorlds.delete(tabId);
}

interface HeldInputFence {
  session: symbol;
  authority: NonNullable<ReturnType<typeof inputCleanupAuthorities.get>>;
  url: string;
  focusObjectId?: string;
  focusSignature?: string;
}

async function captureHeldInputFence(
  tabId: number,
  keyboard: boolean,
  signal?: AbortSignal,
): Promise<HeldInputFence | null> {
  const session = debuggerSessionIdentity(tabId);
  const authority = inputCleanupAuthorities.get(tabId);
  if (!session || !authority?.cleanupGuard) return null;
  const page = await sendCommand<CdpObjectResult>(
    tabId,
    'Runtime.evaluate',
    { expression: 'location.href', returnByValue: true },
    signal,
  );
  const url = page.result.value;
  if (typeof url !== 'string' || !/^https?:\/\//u.test(url)) return null;
  if (!keyboard) return { session, authority, url };
  // A key held in a frame from another origin is released by the cleanup without a focus check there.
  const focused = await focusedScope(tabId, signal);
  if (focused !== null) return null;
  const focusSignature = await getFocusedFieldSignature(tabId, signal);
  if (!focusSignature) return null;
  const focus = await sendCommand<CdpObjectResult>(
    tabId,
    'Runtime.evaluate',
    {
      expression: `(${FOCUSED_FIELD_ELEMENT_JS})(document)`,
      returnByValue: false,
    },
    signal,
  );
  if (!focus.result.objectId || focus.exceptionDetails) return null;
  return { session, authority, url, focusObjectId: focus.result.objectId, focusSignature };
}

async function neutralizeHeldInput(
  tabId: number,
  fence: HeldInputFence | null,
  command: NeutralInputCommand,
  originalError: unknown,
  signal?: AbortSignal,
): Promise<void> {
  const cleanup = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_resolve, reject) => {
      timeout = setTimeout(() => {
        const error = new Error('Input cleanup deadline elapsed.');
        cleanup.abort(error);
        reject(error);
      }, INPUT_CLEANUP_TIMEOUT_MS);
    });
    const operation = async (): Promise<void> => {
      if (
        signal?.aborted &&
        command.kind === 'keyRelease' &&
        ['Enter', 'Space'].includes(command.code)
      )
        throw new Error('An activating key release could trigger a page action after Stop.');
      if (!fence || !fence.authority.cleanupGuard)
        throw new Error('Original input ownership could not be verified.');
      const assertCurrent = (): void => {
        throwIfCdpCancelled(cleanup.signal);
        if (
          debuggerSessionIdentity(tabId) !== fence.session ||
          inputCleanupAuthorities.get(tabId) !== fence.authority ||
          commandGuards.get(tabId) !== fence.authority.guard
        )
          throw new Error('The original input owner or debugger session changed.');
      };
      assertCurrent();
      await fence.authority.cleanupGuard();
      assertCurrent();
      const readOriginalTarget = () =>
        command.kind === 'keyRelease'
          ? sendDebuggerCommand<CdpObjectResult>(
              tabId,
              'Runtime.callFunctionOn',
              {
                objectId: fence.focusObjectId,
                functionDeclaration: `function() { try { return this.isConnected && location.href === ${toScriptLiteral(fence.url)} && (${FOCUSED_FIELD_ELEMENT_JS})(document) === this && (${ELEMENT_SIGNATURE_JS})(this) === ${toScriptLiteral(fence.focusSignature)}; } catch { return false; } }`,
                returnByValue: true,
              },
              cleanup.signal,
            )
          : sendDebuggerCommand<CdpObjectResult>(
              tabId,
              'Runtime.evaluate',
              {
                expression: `location.href === ${toScriptLiteral(fence.url)}`,
                returnByValue: true,
              },
              cleanup.signal,
            );
      const state = await readOriginalTarget();
      if (state.exceptionDetails || state.result.value !== true)
        throw new Error('Original input focus, target or page changed.');
      await fence.authority.cleanupGuard();
      assertCurrent();
      const finalState = await readOriginalTarget();
      assertCurrent();
      if (finalState.exceptionDetails || finalState.result.value !== true)
        throw new Error(
          'Original input focus, target or page changed during cleanup verification.',
        );
      await sendNeutralizingDebuggerCommand(tabId, fence.session, command, cleanup.signal);
      console.debug('[ComputerUse] Neutral input cleanup command acknowledged.', {
        tabId,
        kind: command.kind,
      });
    };
    await Promise.race([operation(), deadline]);
  } catch {
    const deadlineElapsed = cleanup.signal.aborted;
    cleanup.abort();
    const message = `Browser held-input cleanup is unconfirmed: ${deadlineElapsed ? 'the cleanup deadline elapsed' : 'the original owner, page, focus or cancellation command could not be verified'}.`;
    console.warn('[ComputerUse]', message, { tabId, kind: command.kind });
    const reason = signal?.reason instanceof Error ? signal.reason : originalError;
    if (reason instanceof Error && !reason.message.includes('held-input cleanup')) {
      try {
        reason.message += ` ${message}`;
      } catch {
        /* A read-only abort reason is still reported above. */
      }
    }
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

let _onDetachInstalled = false;

export function ensureOnDetachListener(): void {
  ensureDebuggerSessionListeners();
  if (_onDetachInstalled) return;
  _onDetachInstalled = true;
  onDebuggerUserDetach((tabId) => {
    if (!activeDebuggerTabs.has(tabId)) return;
    const onDetachedByUser = activeDebuggerTabs.get(tabId) ?? null;
    unregisterActiveTab(tabId);
    onDetachedByUser?.(tabId);
  });
}

const SETTLE_POLL_MS = 50;
/** Looks a page must hold still for before it is read: about half a second. */
const SETTLED_FOR_READING = 9;
/**
 * And after a tick of a checkbox, a radio button or a switch, which holds a choice and starts little
 * else. A page reacts to any other press on a timer of its own, which nothing shows until it fires.
 */
export const SETTLED_AFTER_CHOICE = 2;
/** What such a tick leaves of the half second, before the read that follows the turn. */
export const SETTLED_AFTER_LAST_CHOICE = 6;

export interface WaitForStableOptions {
  timeoutMs?: number;
  pollIntervalMs?: number;
  stableCount?: number;
  signal?: AbortSignal;
}

async function waitForPollInterval(delayMs: number, signal?: AbortSignal): Promise<void> {
  throwIfCdpCancelled(signal);
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    const onAbort = (): void => {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
      reject(
        signal?.reason instanceof Error
          ? signal.reason
          : new DOMException('Computer-use stability wait was cancelled', 'AbortError'),
      );
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function pollPageState(tabId: number, signal?: AbortSignal): Promise<string> {
  try {
    return await withDebugger(
      tabId,
      async () => {
        const result = await sendCommand<CdpObjectResult>(
          tabId,
          'Runtime.evaluate',
          {
            expression: `(${readPageChanges.toString()})(${pageInputNumber(tabId)})`,
            returnByValue: true,
          },
          signal,
        );
        const val = result.result.value;
        const requests = requestState(tabId);
        return typeof val === 'string' && requests !== null ? `${val}|${requests}` : '';
      },
      signal,
    );
  } catch {
    throwIfCdpCancelled(signal);
    return '';
  }
}

/**
 * Waits until the page is loaded and has held still, its requests answered, for `stableCount` looks in
 * a row; resolves false when `timeoutMs` ran out first.
 */
export async function waitForStable(
  tabId: number,
  options: WaitForStableOptions = {},
): Promise<boolean> {
  const timeoutMs = options.timeoutMs ?? 3_000;
  const pollIntervalMs = options.pollIntervalMs ?? SETTLE_POLL_MS;
  const stableCount = options.stableCount ?? SETTLED_FOR_READING;
  const signal = options.signal;

  const deadline = Date.now() + timeoutMs;
  let consecutiveStable = 0;
  let lastState = '';

  while (Date.now() < deadline) {
    throwIfCdpCancelled(signal);
    const state = await pollPageState(tabId, signal);
    throwIfCdpCancelled(signal);
    if (state !== '' && state === lastState && state.startsWith('complete|')) {
      consecutiveStable++;
      if (consecutiveStable >= stableCount) return true;
    } else {
      consecutiveStable = 0;
      lastState = state;
    }
    await waitForPollInterval(Math.min(pollIntervalMs, Math.max(0, deadline - Date.now())), signal);
  }
  return false;
}

/**
 * Page-side fingerprint of an element, shared verbatim between the pass that
 * builds the index map and the pass that resolves an index back to an element.
 * The two must agree exactly, so they are interpolated from one source.
 */
const DOM_ELEMENT_READER_JS = `(${createDomElementReader.toString()})(${toScriptLiteral(LEVER_DOM_CONTROL_RULES)})`;
const ELEMENT_SIGNATURE_JS = `(() => { const reader = ${DOM_ELEMENT_READER_JS}; return (element) => reader.signatureFor(element, ${ELEMENT_LABEL_MAX_CHARS}); })()`;

// The document the helpers start from is the one the script runs in: the page in the page's world, a
// frame in that frame's world (where the top page is another origin and cannot be touched).
function domTargetHelpersJs(maxElements: number): string {
  return `(${createDomTargetHelpers.toString()})(document, ${ELEMENT_SIGNATURE_JS}, ${toScriptLiteral({ maxElements, maxLocatorCharacters: MAX_CONTEXT_HTML_CHARS, maxDepth: 16 })})`;
}
const DOM_TARGET_HELPERS_JS = domTargetHelpersJs(MAX_DOM_ELEMENTS_FOR_EXTRACTION);
const DESCRIBE_CONTROL_JS = `(${describeDomControl.toString()})`;

const INTERACTABLE_SELECTOR =
  'button,a[href],input,textarea,select,[role="button"],[role="link"],[role="menuitem"],[role="tab"],[role="slider"],[role="checkbox"],[role="switch"],[role="option"],[role="combobox"],[role="textbox"],[role="spinbutton"],[role="radio"],[role="treeitem"],[draggable="true"],[contenteditable]:not([contenteditable="false"]),[tabindex]';

/**
 * Page-side builder for a structural `html > tag:nth-of-type(n) > …` path.
 *
 * Every step is scoped by `>` to a parent that is itself uniquely addressed and
 * picks one child by ordinal among that parent's children of the same type, so
 * the result names exactly one element by construction. Returns null for a
 * detached node, which the caller treats as "not indexable".
 */
const RESOLVE_UNIQUE_ELEMENT_JS = `((selector, expectedSignature) => (${DOM_TARGET_HELPERS_JS}).resolve(selector, expectedSignature))`;

const POINT_ELEMENT_JS = `((x, y) => {
  const element = (${DOM_TARGET_HELPERS_JS}).pointElement(x, y);
  return element?.closest(${toScriptLiteral(INTERACTABLE_SELECTOR)}) || element;
})`;

/**
 * The exact page-side expression used to turn an index's stored selector back
 * into a live element. Exported so a test can run the shipped string against a
 * real DOM rather than assert against a restatement of it.
 */
export function buildIndexedElementExpression(
  selector: string,
  expectedSignature?: string,
): string {
  return `${RESOLVE_UNIQUE_ELEMENT_JS}(${toScriptLiteral(selector)}, ${toScriptLiteral(
    expectedSignature ?? null,
  )})`;
}

export type BrowserTarget = string | { x: number; y: number } | { index: number };
export type BrowserMouseButton = 'left' | 'right' | 'middle';
export type BrowserKeyModifier = 'Alt' | 'Control' | 'Meta' | 'Shift';

function validatePoint(point: { x: number; y: number }): { x: number; y: number } {
  if (
    ![point.x, point.y].every((value) => Number.isFinite(value) && value >= 0 && value <= 100_000)
  ) {
    throw new Error(
      'Browser coordinates must be finite viewport coordinates between 0 and 100000.',
    );
  }
  return point;
}

async function indexedTarget(
  tabId: number,
  target: BrowserTarget,
  tool: string,
  signal?: AbortSignal,
): Promise<IndexedElement | null> {
  if (typeof target === 'string') return { selector: target, signature: '' };
  if (!('index' in target)) return null;
  if (!Number.isSafeInteger(target.index) || target.index < 0) {
    throw new Error(`${tool}: index must be a nonnegative integer`);
  }
  const indexed = resolveIndexedElement(tabId, target.index);
  if (!indexed) throw new Error(staleIndexMessage(tool, target.index));
  await assertIndexedPageFresh(tabId, signal);
  return indexed;
}

async function targetToCoords(
  tabId: number,
  target: BrowserTarget,
  signal?: AbortSignal,
  tool = 'pointer',
  reveal = true,
): Promise<{ x: number; y: number }> {
  const indexed = await indexedTarget(tabId, target, tool, signal);
  if (indexed?.frame) {
    if (tool === 'drag-start' || tool === 'drag-end' || tool === 'drag')
      throw new Error('Dragging inside a frame from another site is left to the person.');
    return framePointerPoint(tabId, { ...indexed, frame: indexed.frame }, signal, reveal);
  }
  if (indexed) {
    return validatePoint(
      await selectorToCoords(
        tabId,
        indexed.selector,
        signal,
        indexed.signature || undefined,
        reveal,
        tool === 'drag-start' && /^input\|[^|]*\|range\|/i.test(indexed.signature),
      ),
    );
  }
  return validateViewportPoint(tabId, validatePoint(target as { x: number; y: number }), signal);
}

/**
 * Whether any frame of the tab is on a site the person blocked. Every frame is asked where it is now
 * (`everyFrameAddress`: cross-site frames, `<object>` and `<embed>` documents, frames behind a redirect
 * or a script and frames in closed shadow roots), and the page's own frame tree is read besides. When
 * a frame could not be asked and the person has blocked anything, it counts as blocked.
 */
async function blockedFrameInTab(tabId: number, signal?: AbortSignal): Promise<string | null> {
  const tree = await sendCommand<unknown>(tabId, 'Page.getFrameTree', {}, signal).catch(() => null);
  const treeFrames = frameUrlsFromTree(tree);
  const live = await everyFrameAddress(tabId, { signal, knownFrames: treeFrames.length });
  const addresses = [...treeFrames.map((frame) => frame.url), ...live.addresses];
  if (await blockedFrameAmong(addresses)) return BLOCKED_FRAME_MESSAGE;
  // A frame that could not be asked is not known to be clear: it stops the step only when the person
  // has blocked something, and says so in its own words, not as a blocked site.
  if (!live.complete && (await anySiteBlocked())) return FRAMES_UNCHECKED_MESSAGE;
  return null;
}

/** The addresses the live frame tree gives the frames with these ids. */
async function frameUrlsById(
  tabId: number,
  ids: readonly string[],
  signal?: AbortSignal,
): Promise<string[]> {
  const tree = await sendCommand<unknown>(tabId, 'Page.getFrameTree', {}, signal).catch(() => null);
  return frameUrlsFromTree(tree)
    .filter((entry) => ids.includes(entry.id))
    .map((entry) => entry.url);
}

/**
 * The addresses of the frame a node owns, when it is a frame owner (an iframe, a frame): the frame id
 * the browser reports for the node, looked up in the live frame tree, and the address of its
 * document when the browser describes it. A node that owns no frame has none.
 */
async function ownedFrameUrls(
  tabId: number,
  node: { backendNodeId: number } | { objectId: string },
  signal?: AbortSignal,
): Promise<{ urls: string[]; owner: boolean }> {
  const described = await sendCommand<{
    node?: {
      nodeName?: unknown;
      frameId?: unknown;
      shadowRoots?: unknown;
      contentDocument?: { documentURL?: unknown; frameId?: unknown };
    };
  }>(tabId, 'DOM.describeNode', { ...node, depth: 1 }, signal).catch(() => null);
  const urls: string[] = [];
  const document = described?.node?.contentDocument;
  if (typeof document?.documentURL === 'string') urls.push(document.documentURL);
  const ids = [described?.node?.frameId, document?.frameId].filter(
    (id): id is string => typeof id === 'string',
  );
  if (ids.length > 0) urls.push(...(await frameUrlsById(tabId, ids, signal)));
  const name = typeof described?.node?.nodeName === 'string' ? described.node.nodeName : '';
  // A frame owner, or a custom element (a shadow host whose root may be closed): either may hold a
  // frame this process cannot see.
  const owner =
    ids.length > 0 || /^(?:IFRAME|FRAME|OBJECT|EMBED)$/i.test(name) || name.includes('-');
  return { urls, owner };
}

/**
 * What the control the pointer or the keyboard meets is, for the decision: a `<label>` stands for the
 * control it labels, and any other element inside a label is the label's control unless it is
 * itself a link, a button or a field.
 */
const CONTROL_OF_ELEMENT_JS = `((el) => {
  if (!el || !el.closest) return el;
  if (el.matches && el.matches('a[href], button, input, select, textarea, summary')) return el;
  const label = el.closest('label');
  return (label && label.control) || el;
})`;

async function validateViewportPoint(
  tabId: number,
  point: { x: number; y: number },
  signal?: AbortSignal,
): Promise<{ x: number; y: number }> {
  const viewport = await sendCommand<CdpObjectResult>(
    tabId,
    'Runtime.evaluate',
    { expression: '({ width: innerWidth, height: innerHeight })', returnByValue: true },
    signal,
  );
  const size = viewport.result.value as { width?: unknown; height?: unknown } | undefined;
  if (
    viewport.exceptionDetails ||
    typeof size?.width !== 'number' ||
    typeof size.height !== 'number' ||
    !Number.isFinite(size.width) ||
    !Number.isFinite(size.height) ||
    size.width <= 0 ||
    size.height <= 0 ||
    point.x >= size.width ||
    point.y >= size.height
  )
    throw new Error('The pointer position is outside the current page viewport.');
  // The frame the browser puts at this point. The hit node of a cross-site frame is the frame's
  // owner in the parent (an iframe, a frame, an object, an embed), and a closed shadow root hides
  // what is inside a custom element; so the owner's own frame is looked up in the live frame tree, and
  // when the node is a frame owner or a custom element, every frame of the tab is asked where it is.
  const located = await sendCommand<{ frameId?: unknown; backendNodeId?: unknown }>(
    tabId,
    'DOM.getNodeForLocation',
    { x: Math.round(point.x), y: Math.round(point.y), includeUserAgentShadowDOM: false },
    signal,
  ).catch(() => null);
  const hitFrames: string[] = [];
  let mayHoldFrame = false;
  if (typeof located?.frameId === 'string')
    hitFrames.push(...(await frameUrlsById(tabId, [located.frameId], signal)));
  if (typeof located?.backendNodeId === 'number') {
    const owned = await ownedFrameUrls(tabId, { backendNodeId: located.backendNodeId }, signal);
    hitFrames.push(...owned.urls);
    mayHoldFrame = owned.owner;
  }
  if (hitFrames.length > 0 && (await blockedFrameAmong(hitFrames)))
    throw new Error(BLOCKED_FRAME_MESSAGE);
  if (mayHoldFrame) {
    const refusal = await blockedFrameInTab(tabId, signal);
    if (refusal) throw new Error(refusal);
  }
  const frameAtPoint = await sendCommand<CdpObjectResult>(
    tabId,
    'Runtime.evaluate',
    { expression: frameSourcesAtPointExpression(point.x, point.y), returnByValue: true },
    signal,
  ).catch(() => null);
  if (
    typeof frameAtPoint?.result?.value === 'string' &&
    (await blockedFrameAmong([frameAtPoint.result.value]))
  )
    throw new Error(BLOCKED_FRAME_MESSAGE);
  if ((await getTargetSignature(tabId, point, signal)) === null)
    throw new Error(
      'The pointer target is in an inaccessible or unapproved scope. Use manual interaction.',
    );
  return point;
}

/** What sits near a control and is not its name, each part read and capped on its own. */
export interface TargetNearby {
  label?: string;
  described?: string;
  container?: string;
  checked?: boolean;
  choice?: boolean;
}

/**
 * The text near a control that is not its name, and the control's real checked state. Three texts,
 * each capped on its own so a long one cannot push a price out of another: the control's own label
 * (`<label>`), what `aria-describedby` points at, and the nearest form, card, row or list item. The
 * state is the element's `checked`, `aria-checked` or `selected`, never a mark in any text. `focused`
 * reads the element that holds focus, for a key that will press it.
 */
export async function getTargetNearby(
  tabId: number,
  target: BrowserTarget | 'focused',
  signal?: AbortSignal,
): Promise<TargetNearby | null> {
  return withDebugger(
    tabId,
    async () => {
      let element: string;
      let scope: FrameRef | null = null;
      if (target === 'focused') {
        const focused = await focusedScope(tabId, signal);
        if (focused === 'unreadable') return null;
        scope = focused;
        element = `(${FOCUSED_FIELD_ELEMENT_JS})(document)`;
      } else {
        const indexed = await indexedTarget(tabId, target, 'target', signal);
        const point = indexed ? null : validatePoint(target as { x: number; y: number });
        scope = indexed?.frame ?? null;
        element = indexed
          ? buildIndexedElementExpression(indexed.selector, indexed.signature || undefined)
          : `${POINT_ELEMENT_JS}(${point!.x}, ${point!.y})`;
      }
      const result = await evaluateIn(
        tabId,
        scope,
        {
          expression: `(() => {
            const el = ${CONTROL_OF_ELEMENT_JS}(${element});
            if (!el) return null;
            const clean = (text) => String(text || '').replace(/\\s+/g, ' ').trim().slice(0, 300);
            const labels = Array.from(el.labels || []).map((label) => label.textContent || '').join(' ');
            const ids = (el.getAttribute('aria-describedby') || '').split(/\\s+/).slice(0, 8);
            const described = ids.map((id) => { const note = id ? el.ownerDocument.getElementById(id) : null; return note ? note.textContent || '' : ''; }).join(' ');
            const isValue = el.localName === 'option' || (el.localName === 'input' && /^(checkbox|radio)$/i.test(el.type)) || /^(checkbox|radio|switch|option|menuitemcheckbox|menuitemradio)$/.test(el.getAttribute('role') || '');
            const box = isValue
              ? el.closest('label, li, [role="listitem"], tr, [class*="addon"], [class*="option"]') || el.parentElement
              : el.closest('form, li, [role="listitem"], article, tr, [class*="card"], [class*="plan"], [class*="offer"]');
            const roleOf = el.getAttribute('role') || '';
            const group = el.closest('[role="radiogroup"], [role="listbox"], [role="tablist"], [role="menu"]');
            const fieldset = el.closest('fieldset');
            const choice = el.hasAttribute('aria-pressed') || el.hasAttribute('aria-selected') || el.hasAttribute('aria-checked') || /^(radio|option|tab|menuitemradio)$/.test(roleOf) || el.localName === 'option' || (el.localName === 'input' && el.type === 'radio') || Boolean(group) || Boolean(fieldset && fieldset.querySelectorAll('input[type="radio"], [aria-pressed], [role="radio"]').length >= 2);
            const checked = (el.localName === 'input' && /^(checkbox|radio)$/i.test(el.type) && el.checked) || el.getAttribute('aria-checked') === 'true' || (el.localName === 'option' && el.selected);
            return JSON.stringify({ label: clean(labels), described: clean(described), container: clean(box ? box.textContent : ''), checked: Boolean(checked), choice: Boolean(choice) });
          })()`,
          returnByValue: true,
        },
        signal,
      );
      if (result.exceptionDetails || typeof result.result.value !== 'string') return null;
      try {
        const parsed = JSON.parse(result.result.value) as Record<string, unknown>;
        const text = (value: unknown): string | undefined =>
          typeof value === 'string' && value.length > 0 ? value : undefined;
        return {
          ...(text(parsed['label']) ? { label: text(parsed['label'])! } : {}),
          ...(text(parsed['described']) ? { described: text(parsed['described'])! } : {}),
          ...(text(parsed['container']) ? { container: text(parsed['container'])! } : {}),
          checked: parsed['checked'] === true,
          choice: parsed['choice'] === true,
        };
      } catch {
        return null;
      }
    },
    signal,
  );
}

export async function getTargetSignature(
  tabId: number,
  target: BrowserTarget,
  signal?: AbortSignal,
): Promise<string | null> {
  return withDebugger(
    tabId,
    async () => {
      const indexed = await indexedTarget(tabId, target, 'target', signal);
      const point = indexed ? null : validatePoint(target as { x: number; y: number });
      const element = indexed
        ? buildIndexedElementExpression(indexed.selector, indexed.signature || undefined)
        : `${POINT_ELEMENT_JS}(${point!.x}, ${point!.y})`;
      const result = await evaluateIn(
        tabId,
        indexed?.frame,
        {
          expression: `(() => { const el = ${CONTROL_OF_ELEMENT_JS}(${element}); return el ? ${ELEMENT_SIGNATURE_JS}(el) : null; })()`,
          returnByValue: true,
        },
        signal,
      );
      if (result.exceptionDetails) return null;
      return typeof result.result.value === 'string' ? result.result.value : null;
    },
    signal,
  );
}

const MAX_SELECTOR_MATCH_SIGNATURES = 12;

/**
 * The signatures of the controls a selector matches, for naming the target on an approval card when
 * the selector does not name one element (the same link appears twice in an article). Nothing acts
 * on these; the caller shows a label only when every match carries the same one.
 */
export async function getSelectorMatchSignatures(
  tabId: number,
  selector: string,
  signal?: AbortSignal,
): Promise<string[]> {
  return withDebugger(
    tabId,
    async () => {
      const result = await sendCommand<CdpObjectResult>(
        tabId,
        'Runtime.evaluate',
        {
          expression: `(() => { let found; try { found = document.querySelectorAll(${toScriptLiteral(selector)}); } catch { return []; } const control = ${CONTROL_OF_ELEMENT_JS}; const signature = ${ELEMENT_SIGNATURE_JS}; return Array.from(found).slice(0, ${MAX_SELECTOR_MATCH_SIGNATURES}).map((el) => { const target = control(el); return target ? signature(target) : null; }).filter((value) => typeof value === 'string'); })()`,
          returnByValue: true,
        },
        signal,
      );
      if (result.exceptionDetails) return [];
      const value = result.result.value;
      return Array.isArray(value)
        ? value.filter((entry): entry is string => typeof entry === 'string')
        : [];
    },
    signal,
  );
}

/** Whether the element the selector names is a field the user must fill in. True when unsure. */
export async function isProtectedFieldTarget(
  tabId: number,
  selector: string,
  expectedSignature: string,
  signal?: AbortSignal,
  frame?: FrameRef,
): Promise<boolean> {
  return withDebugger(
    tabId,
    async () => {
      const result = await evaluateIn(
        tabId,
        frame,
        {
          expression: `(() => { const el = ${buildIndexedElementExpression(selector, expectedSignature)}; return el ? ${DOM_ELEMENT_READER_JS}.isProtectedToType(el) : true; })()`,
          returnByValue: true,
        },
        signal,
      );
      return result.exceptionDetails !== undefined || result.result.value !== false;
    },
    signal,
  );
}

export interface TargetControlObservation {
  signature: string;
  state: ReturnType<ReturnType<typeof createDomElementReader>['controlState']>;
}

export async function getTargetControlState(
  tabId: number,
  target: BrowserTarget,
  expectedSignature: string | null | undefined,
  signal?: AbortSignal,
): Promise<TargetControlObservation | null> {
  if (!expectedSignature) return null;
  return withDebugger(
    tabId,
    async () => {
      if (
        typeof target === 'object' &&
        'index' in target &&
        !resolveIndexedElement(tabId, target.index)
      )
        return null;
      let indexed: IndexedElement | null;
      try {
        indexed = await indexedTarget(tabId, target, 'control observation', signal);
      } catch (error) {
        // A click that moved the page leaves nothing on this page to read back.
        if (error instanceof StalePageError) return null;
        throw error;
      }
      const point = indexed ? null : validatePoint(target as { x: number; y: number });
      const element = indexed
        ? buildIndexedElementExpression(indexed.selector, expectedSignature)
        : `${POINT_ELEMENT_JS}(${point!.x}, ${point!.y})`;
      const result = await evaluateIn(
        tabId,
        indexed?.frame,
        {
          expression: `(() => {
        const el = ${element};
        if (!el || ${ELEMENT_SIGNATURE_JS}(el) !== ${toScriptLiteral(expectedSignature)}) return null;
        const reader = ${DOM_ELEMENT_READER_JS};
        const state = reader.controlState(el);
        return Object.keys(state).length ? JSON.stringify({ signature: ${toScriptLiteral(expectedSignature)}, state }) : null;
      })()`,
          returnByValue: true,
        },
        signal,
      );
      if (result.exceptionDetails || typeof result.result.value !== 'string') return null;
      const observation: TargetControlObservation = JSON.parse(result.result.value);
      return observation;
    },
    signal,
  );
}

interface BrowserUploadFilePayload {
  name: string;
  mediaType: string;
  byteCount: number;
  checksumSha256: string;
  base64: string;
}

export interface BrowserUploadReceipt {
  fileCount: number;
  bytesVerified: boolean;
  eventTrusted: false;
}

/**
 * SHA-256 of a byte array as lowercase hex, in plain JavaScript. An http page is not a secure
 * context and has no crypto.subtle, yet the bytes placed in its upload control must still be
 * checked against the checksum of the file the person approved.
 */
export const SHA256_HEX_JS = `(bytes => {
  const k = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const length = bytes.length;
  const padded = new Uint8Array(((length + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(length / 0x20000000), false);
  view.setUint32(padded.length - 4, (length << 3) >>> 0, false);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + k[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  return h.map(value => value.toString(16).padStart(8, '0')).join('');
})`;

export function buildUserFileUploadPreparationExpression(
  selector: string,
  expectedSignature: string,
  expectedUrl: string,
  files: readonly BrowserUploadFilePayload[],
): string {
  return `(async () => {
    if (location.href !== ${toScriptLiteral(expectedUrl)}) throw new Error('The page changed before file selection.');
    const target = ${buildIndexedElementExpression(selector, expectedSignature)};
    let inputType = null;
    try {
      inputType = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'type')?.get?.call(target);
    } catch { inputType = null; }
    if (inputType !== 'file' || target.disabled || target.matches(':disabled')) throw new Error('The approved target is not an enabled file input.');
    const files = ${toScriptLiteral(files)};
    if (!target.multiple && files.length > 1) throw new Error('This upload control accepts only one file.');
    const accepted = target.accept.split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
    const digest = async file => {
      const content = new Uint8Array(await file.arrayBuffer());
      return globalThis.crypto?.subtle
        ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', content)), byte => byte.toString(16).padStart(2, '0')).join('')
        : ${SHA256_HEX_JS}(content);
    };
    const transfer = new DataTransfer();
    for (const metadata of files) {
      if (accepted.length && !accepted.some(value => value.startsWith('.') ? metadata.name.toLowerCase().endsWith(value) : value.endsWith('/*') ? metadata.mediaType.toLowerCase().startsWith(value.slice(0, -1)) : metadata.mediaType.toLowerCase() === value)) throw new Error('The selected file type is not accepted by this upload control.');
      const decoded = atob(metadata.base64);
      if (decoded.length !== metadata.byteCount) throw new Error('Approved file size mismatch.');
      const bytes = new Uint8Array(decoded.length);
      for (let index = 0; index < decoded.length; index += 1) bytes[index] = decoded.charCodeAt(index);
      const file = new File([bytes], metadata.name, { type: metadata.mediaType });
      if (await digest(file) !== metadata.checksumSha256) throw new Error('Approved file checksum mismatch.');
      transfer.items.add(file);
    }
    if (location.href !== ${toScriptLiteral(expectedUrl)} || !target.isConnected || target.disabled || target.matches(':disabled') || ${ELEMENT_SIGNATURE_JS}(target) !== ${toScriptLiteral(expectedSignature)}) throw new Error('The upload target changed before file selection.');
    return { target, transfer, files: files.map(({ base64, ...metadata }) => metadata) };
  })()`;
}

interface PreparedBrowserUserFileUpload {
  target: HTMLInputElement;
  transfer: DataTransfer;
  files: ReadonlyArray<Omit<BrowserUploadFilePayload, 'base64'>>;
}

export function commitPreparedUserFileUpload(prepared: PreparedBrowserUserFileUpload): void {
  const { target, transfer, files } = prepared;
  let inputType: unknown = null;
  try {
    inputType = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'type')?.get?.call(
      target,
    );
  } catch {
    inputType = null;
  }
  if (inputType !== 'file' || !target.isConnected || target.disabled || target.matches(':disabled'))
    throw new Error('The approved target is not an enabled file input.');
  if (!target.multiple && files.length > 1)
    throw new Error('This upload control accepts only one file.');
  const accepted = target.accept
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (transfer.files.length !== files.length) throw new Error('The prepared file list changed.');
  for (let index = 0; index < files.length; index++) {
    const metadata = files[index]!;
    const actual = transfer.files[index]!;
    if (
      actual.name !== metadata.name ||
      actual.size !== metadata.byteCount ||
      actual.type !== metadata.mediaType
    )
      throw new Error('The prepared files do not match the approved metadata.');
    if (
      accepted.length &&
      !accepted.some((value) =>
        value.startsWith('.')
          ? metadata.name.toLowerCase().endsWith(value)
          : value.endsWith('/*')
            ? metadata.mediaType.toLowerCase().startsWith(value.slice(0, -1))
            : metadata.mediaType.toLowerCase() === value,
      )
    )
      throw new Error('The selected file type is not accepted by this upload control.');
  }
  const filesDescriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files');
  if (!filesDescriptor?.set || !filesDescriptor.get)
    throw new Error('This browser cannot assign and verify the approved file list.');
  filesDescriptor.set.call(target, transfer.files);
  target.dispatchEvent(new Event('input', { bubbles: true }));
  target.dispatchEvent(new Event('change', { bubbles: true }));
}

export async function verifyCommittedUserFileUpload(
  prepared: PreparedBrowserUserFileUpload,
  sha256Hex?: (bytes: Uint8Array) => string,
): Promise<BrowserUploadReceipt> {
  const { target, files } = prepared;
  const readFiles = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files')?.get;
  if (!readFiles) throw new Error('The selected file list cannot be inspected.');
  const currentFiles = (): FileList | null => readFiles.call(target) as FileList | null;
  const verifiedFiles: File[] = [];
  if (!target.isConnected || currentFiles()?.length !== files.length)
    throw new Error(
      'The site changed the selected file list; it may already have received the approved files.',
    );
  for (let index = 0; index < files.length; index++) {
    const actual = currentFiles()?.[index];
    const expected = files[index]!;
    if (!actual)
      throw new Error(
        'The site changed the selected file list; it may already have received the approved files.',
      );
    const content = new Uint8Array(await actual.arrayBuffer());
    // An http page has no crypto.subtle; the same digest is then computed by the given function.
    const subtle = (globalThis.crypto as Crypto | undefined)?.subtle;
    let digest: string;
    if (subtle) {
      digest = Array.from(new Uint8Array(await subtle.digest('SHA-256', content)), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
    } else if (sha256Hex) {
      digest = sha256Hex(content);
    } else {
      throw new Error('This page cannot verify approved file bytes.');
    }
    if (
      !target.isConnected ||
      currentFiles()?.[index] !== actual ||
      actual.name !== expected.name ||
      actual.size !== expected.byteCount ||
      actual.type !== expected.mediaType ||
      digest !== expected.checksumSha256
    )
      throw new Error(
        'The selected file list did not match the approved bytes; the site may already have received them.',
      );
    verifiedFiles.push(actual);
  }
  if (
    !target.isConnected ||
    currentFiles()?.length !== files.length ||
    verifiedFiles.some((file, index) => currentFiles()?.[index] !== file)
  )
    throw new Error(
      'The site changed the selected file list; it may already have received the approved files.',
    );
  return { fileCount: files.length, bytesVerified: true, eventTrusted: false };
}

async function releaseUploadObjectGroup(
  tabId: number,
  session: symbol | null,
  objectGroup: string,
  childSessionId?: string,
): Promise<void> {
  if (!session || debuggerSessionIdentity(tabId) !== session) return;
  await sendDebuggerCommand(
    tabId,
    'Runtime.releaseObjectGroup',
    { objectGroup },
    AbortSignal.timeout(INPUT_CLEANUP_TIMEOUT_MS),
    undefined,
    undefined,
    childSessionId,
  ).catch(() => undefined);
}

function fileBytesBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8_192) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8_192)));
  }
  return btoa(chunks.join(''));
}

export async function uploadUserFiles(
  tabId: number,
  index: number,
  files: readonly ResolvedBrowserUserFile[],
  expectedUrl: string,
  expectedSignature: string,
  signal?: AbortSignal,
  /** The frame document the person approved sending to; null for the page itself. */
  expectedDestination: string | null = null,
): Promise<BrowserUploadReceipt> {
  if (
    !Number.isSafeInteger(index) ||
    index < 0 ||
    !expectedSignature ||
    files.length === 0 ||
    files.length > MAX_CHAT_ATTACHMENT_COUNT
  )
    throw new Error('A fresh file input and approved user files are required.');
  let total = 0;
  const payload: BrowserUploadFilePayload[] = files.map(({ reference, bytes }) => {
    total += bytes.byteLength;
    if (
      !reference.owner.userId ||
      reference.origin !== 'upload' ||
      bytes.byteLength !== reference.byteCount ||
      bytes.byteLength === 0 ||
      total > MAX_CHAT_ATTACHMENT_BYTES ||
      !reference.checksumSha256 ||
      !/^[a-f0-9]{64}$/u.test(reference.checksumSha256)
    )
      throw new Error('The approved upload exceeds its file authority or budget.');
    return {
      name: reference.name,
      mediaType: reference.mediaType,
      byteCount: bytes.byteLength,
      checksumSha256: reference.checksumSha256,
      base64: fileBytesBase64(bytes),
    };
  });
  await authorizeUpload(expectedUrl, pageApprovalFor(tabId), 'page');
  return withDebugger(
    tabId,
    async () => {
      const target = await indexedTarget(tabId, { index }, 'upload_file', signal);
      if (!target || target.signature !== expectedSignature)
        throw new Error('The approved file input is no longer in the current snapshot.');
      const frame = target.frame;
      // A file input inside a frame from another origin: that frame is admitted to act and allowed
      // uploads like a page, and its own document is the one that must not change.
      let documentUrl = expectedUrl;
      if (frame) {
        await admitFrame(tabId, frame, 'act', signal);
        const current = await evaluateIn(
          tabId,
          frame,
          { expression: 'location.href', returnByValue: true },
          signal,
        );
        if (current.exceptionDetails || typeof current.result.value !== 'string')
          throw new Error('The frame of the file input could not be verified.');
        documentUrl = current.result.value;
        await authorizeUpload(documentUrl, runApprovalFor(tabId), 'frame');
      }
      // The files go where the person was told they go: that frame's document, or the page itself.
      if (frame ? documentUrl !== expectedDestination : expectedDestination !== null)
        throw new Error('Where the files would go changed after approval. Read the page again.');
      const session = debuggerSessionIdentity(tabId);
      const objectGroup = `agi-user-upload:${crypto.randomUUID()}`;
      try {
        const preparation = {
          expression: buildUserFileUploadPreparationExpression(
            target.selector,
            expectedSignature,
            documentUrl,
            payload,
          ),
          awaitPromise: true,
          returnByValue: false,
          objectGroup,
        };
        const prepared = frame
          ? await evaluateIn(tabId, frame, preparation, signal)
          : await sendCommand<CdpObjectResult>(
              tabId,
              'Runtime.evaluate',
              preparation,
              signal,
              undefined,
              () => {
                void releaseUploadObjectGroup(tabId, session, objectGroup);
              },
            );
        if (prepared.exceptionDetails)
          throw new Error(describeEvalException(prepared.exceptionDetails));
        if (!prepared.result.objectId)
          throw new Error('The browser could not prepare the approved files.');
        throwIfCdpCancelled(signal);
        await authorizeUpload(expectedUrl, pageApprovalFor(tabId), 'page');
        if (frame) await authorizeUpload(documentUrl, runApprovalFor(tabId), 'frame');
        const retained = `location.href === ${toScriptLiteral(documentUrl)} && this.target.isConnected && this.target === ${buildIndexedElementExpression(target.selector, expectedSignature)}`;
        const commit = await sendIn<CdpObjectResult>(
          tabId,
          frame,
          'Runtime.callFunctionOn',
          {
            objectId: prepared.result.objectId,
            functionDeclaration: `function() { if (!(${retained})) throw new Error('The upload target changed before file selection.'); (${commitPreparedUserFileUpload.toString()})(this); return true; }`,
            returnByValue: true,
          },
          signal,
        );
        if (commit.exceptionDetails)
          throw new Error(describeEvalException(commit.exceptionDetails));
        if (commit.result.value !== true)
          throw new Error('The browser did not commit the approved files.');
        const response = await sendIn<CdpObjectResult>(
          tabId,
          frame,
          'Runtime.callFunctionOn',
          {
            objectId: prepared.result.objectId,
            functionDeclaration: `async function() { if (!(${retained})) throw new Error('The upload target changed; the site may already have received the approved files.'); const receipt = await (${verifyCommittedUserFileUpload.toString()})(this, ${SHA256_HEX_JS}); if (!(${retained})) throw new Error('The upload target changed; the site may already have received the approved files.'); return receipt; }`,
            awaitPromise: true,
            returnByValue: true,
          },
          signal,
        );
        if (response.exceptionDetails)
          throw new Error(describeEvalException(response.exceptionDetails));
        const receipt = response.result.value as BrowserUploadReceipt | undefined;
        if (
          !receipt ||
          receipt.fileCount !== files.length ||
          receipt.bytesVerified !== true ||
          receipt.eventTrusted !== false
        )
          throw new Error('The browser could not verify the selected files.');
        return receipt;
      } finally {
        await releaseUploadObjectGroup(tabId, session, objectGroup, frame?.sessionId);
      }
    },
    signal,
  );
}

/**
 * The page point that presses an element inside a frame from another origin. The element is revealed
 * and placed in its own frame (covered there means covered), its point moved by where the frame's
 * viewport sits on the page, and the page itself is asked what is at that point: it must be that frame
 * (for a frame in the page's process, the browser names the deepest frame there; for an
 * out-of-process frame, its owner element). A cookie banner or anything else over the frame stops it.
 */
async function framePointerPoint(
  tabId: number,
  indexed: IndexedElement & { frame: FrameRef },
  signal?: AbortSignal,
  reveal = true,
): Promise<{ x: number; y: number }> {
  const { frame, selector, signature } = indexed;
  const element = await evaluateIn(
    tabId,
    frame,
    {
      expression: buildIndexedElementExpression(selector, signature || undefined),
      returnByValue: false,
    },
    signal,
  );
  if (element.exceptionDetails) throw new Error(describeEvalException(element.exceptionDetails));
  const objectId = element.result.objectId;
  if (!objectId)
    throw new Error('The target in the frame is no longer available. Read the page again.');
  if (reveal) await sendIn(tabId, frame, 'DOM.scrollIntoViewIfNeeded', { objectId }, signal);
  const place = async (): Promise<{ x: number; y: number }> => {
    const viewport = await frameViewportBox(tabId, frame, signal);
    if (!viewport)
      throw new Error(
        'This frame is drawn in a way AGI cannot point into. Use manual interaction.',
      );
    const box = await sendIn<{ model: CdpBoxModel }>(
      tabId,
      frame,
      'DOM.getBoxModel',
      { objectId },
      signal,
    );
    const [x1, y1, x2, , , y3] = box.model.content;
    // A frame in the page's process reports page coordinates; an out-of-process one its own.
    const shift = frame.sessionId ? { x: 0, y: 0 } : { x: viewport.x, y: viewport.y };
    const preferred = { x: (x1 + x2) / 2 - shift.x, y: (y1 + y3) / 2 - shift.y };
    const local = await sendIn<CdpObjectResult>(
      tabId,
      frame,
      'Runtime.callFunctionOn',
      {
        objectId,
        functionDeclaration: `function() {
          if (!this.isConnected || this !== ${buildIndexedElementExpression(selector, signature || undefined)}) throw new Error('The target in the frame changed. Read the page again.');
          return { point: (${DOM_TARGET_HELPERS_JS}).pointForElement(this, ${toScriptLiteral(preferred)}), width: innerWidth };
        }`,
        returnByValue: true,
      },
      signal,
    );
    if (local.exceptionDetails) throw new Error(describeEvalException(local.exceptionDetails));
    const value = local.result.value as
      { point?: { x?: unknown; y?: unknown }; width?: unknown } | undefined;
    const lx = value?.point?.x;
    const ly = value?.point?.y;
    if (typeof lx !== 'number' || typeof ly !== 'number' || typeof value?.width !== 'number')
      throw new Error('The target in the frame could not be placed.');
    // A frame drawn at another scale than its own viewport (a transform, a zoomed embed) is not placed.
    if (Math.abs(value.width - viewport.width) > 2)
      throw new Error(
        'This frame is scaled on the page, so AGI cannot point into it. Use manual interaction.',
      );
    return validatePoint({ x: Math.round(viewport.x + lx), y: Math.round(viewport.y + ly) });
  };
  // What the page itself has at the point must be this frame: a banner or a sticky bar of the page
  // drawn over the frame there covers it.
  const onFrameAt = async (point: { x: number; y: number }): Promise<boolean> => {
    const pageSize = await sendCommand<CdpObjectResult>(
      tabId,
      'Runtime.evaluate',
      { expression: '({ width: innerWidth, height: innerHeight })', returnByValue: true },
      signal,
    );
    const size = pageSize.result.value as { width?: unknown; height?: unknown } | undefined;
    if (
      typeof size?.width !== 'number' ||
      typeof size.height !== 'number' ||
      point.x >= size.width ||
      point.y >= size.height
    )
      throw new Error('The pointer target is outside the viewport or not visible.');
    const hit = await sendCommand<{ frameId?: unknown; backendNodeId?: unknown }>(
      tabId,
      'DOM.getNodeForLocation',
      { x: point.x, y: point.y, includeUserAgentShadowDOM: false },
      signal,
    ).catch(() => null);
    if (!frame.sessionId) return hit?.frameId === frame.frameId;
    const owner = await sendCommand<{ backendNodeId?: unknown }>(
      tabId,
      'DOM.getFrameOwner',
      { frameId: frame.frameId },
      signal,
    ).catch(() => null);
    return typeof owner?.backendNodeId === 'number' && hit?.backendNodeId === owner.backendNodeId;
  };
  let point = await place();
  if (!(await onFrameAt(point)) && reveal) {
    // Covered where it was revealed (often by a bar fixed to the bottom of the page): brought to the
    // middle of the view, through the frame and the page around it, and placed again.
    const centered = await sendIn<CdpObjectResult>(
      tabId,
      frame,
      'Runtime.callFunctionOn',
      {
        objectId,
        functionDeclaration: `function() {
          if (!this.isConnected || this !== ${buildIndexedElementExpression(selector, signature || undefined)}) throw new Error('The target in the frame changed. Read the page again.');
          Element.prototype.scrollIntoView.call(this, { block: 'center', inline: 'center', behavior: 'instant' });
        }`,
        returnByValue: true,
      },
      signal,
    );
    if (centered.exceptionDetails)
      throw new Error(describeEvalException(centered.exceptionDetails));
    point = await place();
    if (await onFrameAt(point)) return point;
  } else if (await onFrameAt(point)) return point;
  throw new Error('The pointer target is covered by another element.');
}

async function selectorToCoords(
  tabId: number,
  selector: string,
  signal?: AbortSignal,
  expectedSignature?: string,
  reveal = true,
  useRangeThumb = false,
): Promise<{ x: number; y: number }> {
  const page = await sendCommand<CdpObjectResult>(
    tabId,
    'Runtime.evaluate',
    { expression: 'location.href', returnByValue: true },
    signal,
  );
  if (page.exceptionDetails || typeof page.result.value !== 'string')
    throw new Error('The pointer target page could not be verified.');
  const originalUrl = page.result.value;
  const evalResult = await sendCommand<CdpObjectResult>(
    tabId,
    'Runtime.evaluate',
    {
      expression: buildIndexedElementExpression(selector, expectedSignature),
      returnByValue: false,
    },
    signal,
  );
  if (evalResult.exceptionDetails) {
    throw new Error(`Selector eval error: ${describeEvalException(evalResult.exceptionDetails)}`);
  }
  const objectId = evalResult.result.objectId;
  if (!objectId) {
    throw new Error(`Element not found for selector: ${selector}`);
  }
  if (reveal) await sendCommand(tabId, 'DOM.scrollIntoViewIfNeeded', { objectId }, signal);
  const inspectPoint = async (): Promise<CdpObjectResult> => {
    let boxTarget: { objectId: string } | { backendNodeId: number } = { objectId };
    if (useRangeThumb) {
      interface RenderedNode {
        backendNodeId: number;
        attributes?: string[];
        children?: RenderedNode[];
        shadowRoots?: (RenderedNode & { shadowRootType: string })[];
      }
      const { node } = await sendCommand<{ node: RenderedNode }>(
        tabId,
        'DOM.describeNode',
        {
          objectId,
          depth: 4,
          pierce: true,
        },
        signal,
      );
      const pending = [
        ...(node.shadowRoots?.find((root) => root.shadowRootType === 'user-agent')?.children ?? []),
      ];
      let thumb: RenderedNode | undefined;
      while (pending.length && !thumb) {
        const child = pending.pop()!;
        if (
          child.attributes?.some(
            (key, i, attrs) => i % 2 === 0 && key === 'id' && attrs[i + 1] === 'thumb',
          )
        )
          thumb = child;
        else pending.push(...(child.children ?? []));
      }
      if (!thumb)
        throw new Error(
          'The native slider thumb could not be located. Inspect the current screenshot before dragging.',
        );
      boxTarget = { backendNodeId: thumb.backendNodeId };
    }
    const boxModel = await sendCommand<{ model: CdpBoxModel }>(
      tabId,
      'DOM.getBoxModel',
      boxTarget,
      signal,
    );
    const [x1, y1, x2, , , y3] = boxModel.model.content;
    const preferred = { x: ((x1 ?? 0) + (x2 ?? 0)) / 2, y: ((y1 ?? 0) + (y3 ?? 0)) / 2 };
    return sendCommand<CdpObjectResult>(
      tabId,
      'Runtime.callFunctionOn',
      {
        objectId,
        functionDeclaration: `function() {
        if (location.href !== ${toScriptLiteral(originalUrl)} || !this.isConnected || this !== ${buildIndexedElementExpression(selector, expectedSignature)}) throw new Error('The original pointer target changed during reveal.');
        return (${DOM_TARGET_HELPERS_JS}).pointForElement(this, ${toScriptLiteral(preferred)});
      }`,
        returnByValue: true,
      },
      signal,
    );
  };
  let verified = await inspectPoint();
  if (
    reveal &&
    verified.exceptionDetails &&
    describeEvalException(verified.exceptionDetails).includes(
      'The pointer target is covered by another element.',
    )
  ) {
    const centered = await sendCommand<CdpObjectResult>(
      tabId,
      'Runtime.callFunctionOn',
      {
        objectId,
        functionDeclaration: `function() {
          if (location.href !== ${toScriptLiteral(originalUrl)} || !this.isConnected || this !== ${buildIndexedElementExpression(selector, expectedSignature)}) throw new Error('The original pointer target changed during reveal.');
          Element.prototype.scrollIntoView.call(this, { block: 'center', inline: 'center', behavior: 'instant' });
        }`,
        returnByValue: true,
      },
      signal,
    );
    if (centered.exceptionDetails)
      throw new Error(describeEvalException(centered.exceptionDetails));
    verified = await inspectPoint();
  }
  if (verified.exceptionDetails) throw new Error(describeEvalException(verified.exceptionDetails));
  const point = verified.result.value as { x: number; y: number } | undefined;
  if (!point) throw new Error('The visible pointer target could not be verified.');
  return validatePoint(point);
}

async function dispatchMouseClick(
  tabId: number,
  x: number,
  y: number,
  signal?: AbortSignal,
  options: {
    button?: BrowserMouseButton;
    clickCount?: 1 | 2;
    beforePress?: () => Promise<{ x: number; y: number }>;
  } = {},
): Promise<void> {
  const button = options.button ?? 'left';
  const count = options.clickCount ?? 1;
  if (!['left', 'right', 'middle'].includes(button) || ![1, 2].includes(count)) {
    throw new Error('click requires a left, right or middle button and clickCount 1 or 2');
  }
  for (let clickCount = 1; clickCount <= count; clickCount++) {
    if (options.beforePress) ({ x, y } = await options.beforePress());
    const fence = await captureHeldInputFence(tabId, false, signal);
    let pressed = false;
    try {
      await sendCommand(
        tabId,
        'Input.dispatchMouseEvent',
        { type: 'mousePressed', x, y, button, clickCount },
        signal,
        () => {
          pressed = true;
        },
      );
      await sendCommand(
        tabId,
        'Input.dispatchMouseEvent',
        { type: 'mouseReleased', x, y, button, clickCount },
        signal,
        () => {
          pressed = false;
        },
      );
    } catch (error) {
      if (pressed) await neutralizeHeldInput(tabId, fence, { kind: 'dragCancel' }, error, signal);
      throw error;
    }
  }
}

interface ActivationDestination extends ActionActivation {
  pageUrl: string;
  targetSignature: string | null;
}

async function readActivationDestination(
  tabId: number,
  target: string,
  key: string | null,
  signal?: AbortSignal,
  scope?: FrameRef | null,
): Promise<ActivationDestination> {
  const expression = `(() => {
    const element = ${target};
    const result = { pageUrl: location.href, targetSignature: element ? (${ELEMENT_SIGNATURE_JS})(element) : null, url: null, kind: 'none', method: null, submitsForm: false, inDialog: false, holdsPayment: false, submitter: null };
    if (!element) return result;
    result.inDialog = Boolean(element.closest && element.closest('dialog, [role="dialog"], [role="alertdialog"]'));
    const key = ${toScriptLiteral(key)};
    let current = element;
    let submitter = null;
    let form = null;
    for (let depth = 0; current && depth < 16; depth++) {
      const tag = current.localName;
      if ((tag === 'a' || tag === 'area') && current.hasAttribute('href') && (key === null || key === 'Enter')) {
        result.url = new URL(current.getAttribute('href'), current.baseURI).href;
        result.kind = new URL(result.url).protocol === 'javascript:' ? 'none' : current.hasAttribute('download') && new URL(result.url).origin === current.ownerDocument.defaultView.location.origin ? 'download' : 'navigation';
        return result;
      }
      if ((tag === 'button' && current.type === 'submit') || (tag === 'input' && ['submit', 'image'].includes(current.type))) {
        submitter = current;
        form = current.form;
        break;
      }
      current = current.parentElement || current.getRootNode().host || null;
    }
    if (!form && key === 'Enter' && ((element.localName === 'input' && ['text', 'search', 'url', 'tel', 'email', 'password', 'date', 'month', 'week', 'time', 'datetime-local', 'number', 'checkbox', 'radio', 'range'].includes(element.type)) || element.localName === 'select')) {
      form = element.form;
      if (form) {
        const controls = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, 'elements')?.get?.call(form);
        if (!controls) throw new Error('The form controls could not be inspected.');
        for (let index = 0; index < controls.length; index++) {
          if (index >= ${MAX_DOM_ELEMENTS_FOR_EXTRACTION}) throw new Error('The form exceeds the bounded control inspection limit.');
          const control = controls[index];
          if ((control.localName === 'button' && control.type === 'submit') || (control.localName === 'input' && ['submit', 'image'].includes(control.type))) {
            submitter = control;
            break;
          }
        }
      }
    }
    if (form && (key === null || key === 'Enter' || key === 'Space')) {
      result.submitsForm = true;
      // Enter in a field presses the form's default submit button: its identity is part of what is judged.
      if (key === 'Enter' && submitter && submitter !== element) result.submitter = (${ELEMENT_SIGNATURE_JS})(submitter);
      // Structure, not words: a form that holds a card or bank field, or posts to a payment processor,
      // is a payment whatever its button says or in whatever language.
      try {
        const processors = /(^|\\.)(stripe\\.com|stripe\\.network|braintreegateway\\.com|adyen\\.com|squareup\\.com|checkout\\.com|razorpay\\.com|authorize\\.net|mollie\\.com|worldpay\\.com|cybersource\\.com|paypal\\.com|paddle\\.com|klarna\\.com)$/i;
        const action = submitter?.getAttribute('formaction') ?? Element.prototype.getAttribute.call(form, 'action');
        const host = action ? new URL(action, form.baseURI).hostname : '';
        result.holdsPayment =
          processors.test(host) ||
          form.querySelector('[autocomplete^="cc-"], input[name*="cardnumber" i], input[name*="card_number" i], input[name*="cvv" i], input[name*="cvc" i], input[name*="iban" i]') !== null;
      } catch (error) {
        result.holdsPayment = true;
      }
      const method = submitter?.getAttribute('formmethod') || Element.prototype.getAttribute.call(form, 'method') || 'get';
      result.method = method.toLowerCase();
      if (method.toLowerCase() !== 'dialog') {
        const action = submitter?.getAttribute('formaction') ?? Element.prototype.getAttribute.call(form, 'action');
        result.url = new URL(action || form.ownerDocument.defaultView.location.href, form.baseURI).href;
        result.kind = 'navigation';
      }
    }
    return result;
  })()`;
  const response = await evaluateIn(tabId, scope, { expression, returnByValue: true }, signal);
  if (response.exceptionDetails) throw new Error(describeEvalException(response.exceptionDetails));
  const value = response.result.value as ActivationDestination | undefined;
  if (
    !value ||
    typeof value.pageUrl !== 'string' ||
    !['navigation', 'download', 'none'].includes(value.kind) ||
    (value.url !== null && typeof value.url !== 'string') ||
    (value.method != null && typeof value.method !== 'string') ||
    (value.submitsForm != null && typeof value.submitsForm !== 'boolean')
  )
    throw new Error('The action destination could not be inspected.');
  return {
    ...value,
    method: value.method ?? null,
    submitsForm: value.submitsForm === true,
    inDialog: value.inDialog === true,
    holdsPayment: value.holdsPayment === true,
    submitter: typeof value.submitter === 'string' ? value.submitter : null,
  };
}

function sameActivation(a: ActionActivation, b: ActionActivation): boolean {
  return (
    a.url === b.url &&
    a.kind === b.kind &&
    a.method === b.method &&
    a.submitsForm === b.submitsForm &&
    (a.holdsPayment ?? false) === (b.holdsPayment ?? false) &&
    (a.submitter ?? null) === (b.submitter ?? null)
  );
}

async function assertKnownActivationDestination(
  tabId: number,
  point: { x: number; y: number } | null,
  key: string | null,
  signal?: AbortSignal,
  inFrame?: IndexedElement,
): Promise<ActivationDestination> {
  // An element in a frame from another origin is read by its number in its own frame (the point on
  // the page is checked against that frame separately); the focus is read where the keys land.
  let scope: FrameRef | null = null;
  let target: string;
  if (inFrame?.frame) {
    scope = inFrame.frame;
    target = buildIndexedElementExpression(inFrame.selector, inFrame.signature || undefined);
  } else if (point) {
    target = `${POINT_ELEMENT_JS}(${toScriptLiteral(point.x)}, ${toScriptLiteral(point.y)})`;
  } else {
    const focused = await focusedScope(tabId, signal);
    if (focused === 'unreadable')
      throw new Error('The focused control is in a part of the page AGI cannot read.');
    scope = focused;
    target = `(${FOCUSED_FIELD_ELEMENT_JS})(document)`;
  }
  const read = (): Promise<ActivationDestination> =>
    readActivationDestination(tabId, target, key, signal, scope);
  const initial = await read();
  if (initial.url && initial.kind !== 'none') {
    if (initial.kind === 'download') {
      const destination = new URL(initial.url);
      if (
        !['http:', 'https:'].includes(destination.protocol) ||
        destination.username ||
        destination.password
      )
        throw new Error(
          'Browser download links must use http or https without embedded credentials.',
        );
      // From a frame, the task's own approval of that frame's site counts too, for this task only.
      const run = scope ? runApprovalFor(tabId) : pageApprovalFor(tabId);
      await authorizeBrowserToolCapability(initial.pageUrl, 'download', run);
      await authorizeBrowserToolCapability(initial.url, 'download', run);
    } else
      await authorizeBrowserToolUrl(
        initial.url,
        scope ? runApprovalFor(tabId) : pageApprovalFor(tabId),
      );
  }
  const current = await read();
  if (
    current.pageUrl !== initial.pageUrl ||
    current.targetSignature !== initial.targetSignature ||
    !sameActivation(current, initial)
  )
    throw new Error('The action target or destination changed. Read the page again before acting.');
  return initial;
}

/**
 * What a click (no key) or a key on the target would open, download or submit,
 * read for the approval policy without authorizing the destination. With no
 * target it is the focused element; with an index it is the element pressKey
 * and click act on.
 */
export async function inspectActivation(
  tabId: number,
  target: BrowserTarget | null,
  key: string | null,
  signal?: AbortSignal,
): Promise<ActionActivation> {
  return withDebugger(
    tabId,
    async () => {
      let element = `(${FOCUSED_FIELD_ELEMENT_JS})(document)`;
      let scope: FrameRef | null = null;
      if (target !== null) {
        const indexed = await indexedTarget(tabId, target, 'activation', signal);
        const point = indexed ? null : validatePoint(target as { x: number; y: number });
        scope = indexed?.frame ?? null;
        element = indexed
          ? buildIndexedElementExpression(indexed.selector, indexed.signature || undefined)
          : `${POINT_ELEMENT_JS}(${toScriptLiteral(point!.x)}, ${toScriptLiteral(point!.y)})`;
      } else {
        const focused = await focusedScope(tabId, signal);
        if (focused === 'unreadable')
          throw new Error('The focused control is in a part of the page AGI cannot read.');
        scope = focused;
      }
      const { url, kind, method, submitsForm, inDialog, holdsPayment, submitter } =
        await readActivationDestination(tabId, element, key, signal, scope);
      return { url, kind, method, submitsForm, inDialog, holdsPayment, submitter };
    },
    signal,
  );
}

export async function inspectSelectorActivation(
  tabId: number,
  selector: string,
  signal?: AbortSignal,
): Promise<ActivationDestination> {
  return withDebugger(
    tabId,
    async () => {
      const point = await targetToCoords(tabId, selector, signal, 'paired click');
      return assertKnownActivationDestination(tabId, point, null, signal);
    },
    signal,
  );
}

export async function keepPageFocused(tabId: number, signal?: AbortSignal): Promise<void> {
  await withDebugger(
    tabId,
    async () => {
      await sendCommand(tabId, 'Emulation.setFocusEmulationEnabled', { enabled: true }, signal);
    },
    signal,
  );
}

export async function screenshot(tabId: number, signal?: AbortSignal): Promise<string> {
  return withDebugger(
    tabId,
    async () => {
      // A frame on a blocked site is part of the picture: the page is allowed, that frame is not. Every
      // frame is asked where it is now, so a redirected frame, one a script navigated, an <object> or
      // <embed> and a frame in a shadow root are judged by their address, not by a src attribute.
      const frames = await sendCommand<CdpObjectResult>(
        tabId,
        'Runtime.evaluate',
        { expression: VISIBLE_FRAME_SOURCES_EXPRESSION, returnByValue: true },
        signal,
      ).catch(() => null);
      const frameRefusal = await blockedFrameInTab(tabId, signal);
      if (frameRefusal) throw new Error(frameRefusal);
      if (await blockedFrameAmong(parseFrameSources(frames?.result?.value)))
        throw new Error(BLOCKED_FRAME_MESSAGE);
      const metrics = await sendCommand<CdpLayoutMetrics>(
        tabId,
        'Page.getLayoutMetrics',
        {},
        signal,
      );
      const result = await sendCommand<CdpScreenshotResult>(
        tabId,
        'Page.captureScreenshot',
        { format: 'jpeg', quality: SCREENSHOT_JPEG_QUALITY },
        signal,
      );
      return fitScreenshotToViewport(result.data, metrics?.cssVisualViewport);
    },
    signal,
  );
}

export interface ActionPoint {
  x: number;
  y: number;
}

export async function click(
  tabId: number,
  target: BrowserTarget,
  signal?: AbortSignal,
  options: {
    button?: BrowserMouseButton;
    clickCount?: 1 | 2;
    pointerType?: 'mouse' | 'touch';
    expectedSignature?: string | null;
    expectedActivation?: ActionActivation | null;
  } = {},
): Promise<ActionPoint> {
  return withDebugger(
    tabId,
    async () => {
      // An element number carries its own document stamp. A selector or a coordinate does not, so the
      // document is read before the point is resolved and again after the last round trip before the
      // press: that last read also runs the run's ownership check on the tab's origin, so a page
      // that was replaced, or left for another site, in between is never pressed.
      await ensureNetworkObservation(tabId, signal);
      const urlBeforeClick = await currentTabUrl(tabId);
      const pointedAt = typeof target === 'object' && !('index' in target);
      const bySelectorOrPoint = pointedAt || typeof target === 'string';
      // What the model last read is the reference: a page replaced since then is not pressed, even
      // when it was replaced before this click began.
      if (bySelectorOrPoint) await assertIndexedPageFresh(tabId, signal);
      const lastRead = bySelectorOrPoint ? elementIndexDocuments.get(tabId) : undefined;
      const documentBefore = bySelectorOrPoint
        ? await readMainDocument(tabId, signal).catch(() => null)
        : null;
      const inFrame =
        typeof target === 'object' && 'index' in target
          ? resolveIndexedElement(tabId, target.index)
          : null;
      if (inFrame?.frame) await admitFrame(tabId, inFrame.frame, 'act', signal);
      let point = await targetToCoords(tabId, target, signal, 'click');
      const { x, y } = point;
      const beforePress = async () => {
        if (
          options.expectedSignature &&
          (await getTargetSignature(tabId, target, signal)) !== options.expectedSignature
        ) {
          throw new Error(
            'The click target changed after approval. Read the page again before clicking.',
          );
        }
        point = await targetToCoords(tabId, target, signal, 'click');
        if ((options.button ?? 'left') !== 'right') {
          const destination = await assertKnownActivationDestination(
            tabId,
            point,
            null,
            signal,
            inFrame?.frame ? inFrame : undefined,
          );
          if (
            options.expectedActivation &&
            !sameActivation(destination, options.expectedActivation)
          )
            throw new Error(
              'What the click would open or submit changed after approval. Read the page again before clicking.',
            );
        }
        if (documentBefore) {
          const documentNow = await readMainDocument(tabId, signal);
          if (
            !documentNow ||
            !sameDocument(lastRead ?? documentBefore.identity, documentNow.identity)
          )
            throw new StalePageError(documentNow?.url || null);
        }
        return point;
      };
      if (options.pointerType === 'touch') {
        if ((options.button ?? 'left') !== 'left' || (options.clickCount ?? 1) !== 1)
          throw new Error('A touch tap requires a single primary activation.');
        await dispatchTouchGesture(tabId, await beforePress(), null, signal);
      } else {
        await dispatchMouseClick(tabId, x, y, signal, { ...options, beforePress });
      }
      await retainWhileNavigating(tabId, urlBeforeClick);
      return point;
    },
    signal,
  );
}

export async function scroll(
  tabId: number,
  target: { dy?: number; dx?: number; index?: number } | { toSelector: string },
  signal?: AbortSignal,
): Promise<void> {
  return withDebugger(
    tabId,
    async () => {
      if ('toSelector' in target) {
        await selectorToCoords(tabId, target.toSelector, signal);
      } else {
        const deltaX = target.dx ?? 0;
        const deltaY = target.dy ?? 0;
        if (
          ![deltaX, deltaY].every(
            (value) => Number.isFinite(value) && Math.abs(value) <= 100_000,
          ) ||
          (deltaX === 0 && deltaY === 0)
        ) {
          throw new Error('scroll requires a finite, nonzero dx or dy between -100000 and 100000');
        }
        const position =
          target.index === undefined
            ? await viewportCenter(tabId, signal)
            : await targetToCoords(tabId, { index: target.index }, signal, 'scroll');
        await sendCommand(
          tabId,
          'Input.dispatchMouseEvent',
          {
            type: 'mouseWheel',
            ...position,
            deltaX,
            deltaY,
          },
          signal,
        );
      }
    },
    signal,
  );
}

async function viewportCenter(
  tabId: number,
  signal?: AbortSignal,
): Promise<{ x: number; y: number }> {
  const result = await sendCommand<CdpObjectResult>(
    tabId,
    'Runtime.evaluate',
    {
      expression:
        '({ x: Math.floor(window.innerWidth / 2), y: Math.floor(window.innerHeight / 2) })',
      returnByValue: true,
    },
    signal,
  );
  const value = result.result.value as { x?: unknown; y?: unknown } | undefined;
  if (typeof value?.x !== 'number' || typeof value.y !== 'number')
    throw new Error('Unable to read viewport dimensions.');
  return validateViewportPoint(tabId, validatePoint({ x: value.x, y: value.y }), signal);
}

async function focusIndexedTarget(
  tabId: number,
  index: number,
  tool: string,
  signal?: AbortSignal,
): Promise<void> {
  const indexed = await indexedTarget(tabId, { index }, tool, signal);
  if (!indexed) throw new Error(staleIndexMessage(tool, index));
  await focusSelectorTarget(tabId, indexed, tool, signal);
}

async function focusSelectorTarget(
  tabId: number,
  indexed: IndexedElement,
  tool: string,
  signal?: AbortSignal,
): Promise<string> {
  const frame = indexed.frame;
  if (frame) await admitFrame(tabId, frame, 'act', signal);
  const target = await evaluateIn(
    tabId,
    frame,
    {
      expression: buildIndexedElementExpression(indexed.selector, indexed.signature),
      returnByValue: false,
    },
    signal,
  );
  if (target.exceptionDetails) throw new Error(describeEvalException(target.exceptionDetails));
  const objectId = target.result.objectId;
  if (!objectId) throw new Error(`${tool}: indexed target is no longer available.`);
  const isFocused = async (): Promise<boolean> => {
    const focus = await sendIn<CdpObjectResult>(
      tabId,
      frame,
      'Runtime.callFunctionOn',
      {
        objectId,
        functionDeclaration: `function() { return this.isConnected && this === (${FOCUSED_FIELD_ELEMENT_JS})(document)${frame ? ' && document.hasFocus()' : ''}; }`,
        returnByValue: true,
      },
      signal,
    );
    if (focus.exceptionDetails) throw new Error(describeEvalException(focus.exceptionDetails));
    return focus.result.value === true;
  };
  if (await isFocused()) return objectId;
  await sendIn(tabId, frame, 'DOM.focus', { objectId }, signal);
  if (!(await isFocused())) throw new Error(`${tool}: indexed target could not receive focus.`);
  // Keys go to the page, which hands them to the frame that holds focus: it must be this one.
  if (frame) {
    const scope = await focusedScope(tabId, signal);
    if (scope === 'unreadable' || scope?.frameId !== frame.frameId)
      throw new Error(`${tool}: the frame did not take the focus.`);
  }
  return objectId;
}

export interface NativeTypingReceipt {
  inputSource: 'cdp';
  targetVerified: true;
  valueVerified: true;
  charactersInserted: number;
}

export interface AutocompleteTypingStatus {
  suggestions: 'ready' | 'empty' | 'timeout';
  selectionCommitted?: boolean;
}

async function waitForAutocompleteOptions(
  tabId: number,
  objectId: string,
  selector: string,
  signature: string,
  signal?: AbortSignal,
  ignoreInitialEmpty = false,
  frame?: FrameRef | null,
): Promise<AutocompleteTypingStatus> {
  const deadline = Date.now() + AUTOCOMPLETE_WAIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    throwIfCdpCancelled(signal);
    const response = await sendIn<CdpObjectResult>(
      tabId,
      frame,
      'Runtime.callFunctionOn',
      {
        objectId,
        functionDeclaration: `function() {
      const input = this;
      const reader = ${DOM_ELEMENT_READER_JS};
      const targets = ${DOM_TARGET_HELPERS_JS};
      if (!input.isConnected || input !== ${buildIndexedElementExpression(selector, signature)} || input !== (${FOCUSED_FIELD_ELEMENT_JS})(document)${frame ? ' || !document.hasFocus()' : ''}) return { suggestions: 'changed' };
      const scopes = reader.autocompleteScopes(input);
      const candidates = scopes.flatMap((scope) => targets.elements(scope).elements);
      const suggestions = reader.autocompleteOptions(input, candidates, ${MAX_ELEMENT_OPTIONS}).length ? 'ready' : reader.autocompleteEmpty(input) ? 'empty' : null;
      const committed = reader.selectionCommitted(input);
      return { suggestions, ...(committed !== undefined ? { selectionCommitted: committed } : {}) };
    }`,
        returnByValue: true,
      },
      signal,
    );
    if (response.exceptionDetails)
      throw new Error(describeEvalException(response.exceptionDetails));
    const state = response.result.value as
      { suggestions?: unknown; selectionCommitted?: unknown } | undefined;
    if (state?.suggestions === 'changed')
      throw new Error('The autocomplete target changed while its suggestions were loading.');
    if (ignoreInitialEmpty && state?.suggestions === 'empty') {
      await waitForPollInterval(AUTOCOMPLETE_POLL_INTERVAL_MS, signal);
      continue;
    }
    ignoreInitialEmpty = false;
    if (state?.suggestions === null) {
      await waitForPollInterval(AUTOCOMPLETE_POLL_INTERVAL_MS, signal);
      continue;
    }
    if (!state || !['ready', 'empty'].includes(String(state.suggestions)))
      throw new Error('The autocomplete state could not be verified.');
    return {
      suggestions: state.suggestions as AutocompleteTypingStatus['suggestions'],
      ...(typeof state.selectionCommitted === 'boolean'
        ? { selectionCommitted: state.selectionCommitted }
        : {}),
    };
  }
  throwIfCdpCancelled(signal);
  return { suggestions: 'timeout' };
}

export async function typeIntoSelector(
  tabId: number,
  selector: string,
  text: string,
  clear: boolean,
  signal?: AbortSignal,
  expectedSignature?: string | null,
  onAutocomplete?: (state: AutocompleteTypingStatus) => void,
  frame?: FrameRef | null,
  /** Whether a field that only formats the text kept it; the caller then says what the field shows. */
  formattingIsKept = false,
): Promise<NativeTypingReceipt> {
  return withDebugger(
    tabId,
    async () => {
      const read = await evaluateIn(
        tabId,
        frame,
        {
          expression: `(() => { const el = ${CONTROL_OF_ELEMENT_JS}(${buildIndexedElementExpression(selector)}); return el ? ${ELEMENT_SIGNATURE_JS}(el) : null; })()`,
          returnByValue: true,
        },
        signal,
      );
      const signature =
        !read.exceptionDetails && typeof read.result.value === 'string' ? read.result.value : null;
      if (!signature) throw new Error('The paired typing target could not be verified.');
      if (expectedSignature && signature !== expectedSignature)
        throw new Error('The typing target changed after approval.');
      const objectId = await focusSelectorTarget(
        tabId,
        { selector, signature, ...(frame ? { frame } : {}) },
        'paired type',
        signal,
      );
      const readState = async () => {
        const response = await sendIn<CdpObjectResult>(
          tabId,
          frame,
          'Runtime.callFunctionOn',
          {
            objectId,
            functionDeclaration: `function() {
          if (!this.isConnected || this !== ${buildIndexedElementExpression(selector, signature)} || this !== (${FOCUSED_FIELD_ELEMENT_JS})(document)${frame ? ' || !document.hasFocus()' : ''}) throw new Error('The original paired typing target changed.');
          if (this.matches(':disabled') || this.readOnly || this.getAttribute('aria-disabled') === 'true' || this.getAttribute('aria-readonly') === 'true') throw new Error('The typing target is disabled or read-only.');
          for (const constructor of [HTMLInputElement, HTMLTextAreaElement]) {
            try {
              const value = Object.getOwnPropertyDescriptor(constructor.prototype, 'value')?.get?.call(this);
              if (typeof value !== 'string') continue;
              let inputType = null;
              try { inputType = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'type')?.get?.call(this); } catch {
                if (this.localName === 'input') throw new Error('The original input type could not be verified.');
              }
              if (inputType !== null && !['text', 'search', 'url', 'tel', 'email', 'number'].includes(inputType)) throw new Error('This field requires manual input.');
              return { value, start: this.selectionStart, end: this.selectionEnd };
            } catch (error) {
              if (this.localName === 'input' && constructor === HTMLInputElement || this.localName === 'textarea' && constructor === HTMLTextAreaElement) throw error;
            }
          }
          if (!this.isContentEditable) throw new Error('The paired typing target is not an editable field.');
          const selection = this.ownerDocument.defaultView.getSelection();
          if (!selection || selection.rangeCount !== 1) throw new Error('The editable selection could not be verified.');
          const range = selection.getRangeAt(0);
          if (!this.contains(range.startContainer) || !this.contains(range.endContainer)) throw new Error('The editable selection is outside the approved target.');
          const before = range.cloneRange();
          before.selectNodeContents(this);
          before.setEnd(range.startContainer, range.startOffset);
          const through = range.cloneRange();
          through.selectNodeContents(this);
          through.setEnd(range.endContainer, range.endOffset);
          return { value: this.textContent || '', start: before.toString().length, end: through.toString().length };
        }`,
            returnByValue: true,
          },
          signal,
        );
        if (response.exceptionDetails)
          throw new Error(describeEvalException(response.exceptionDetails));
        const state = response.result.value as
          { value?: unknown; start?: unknown; end?: unknown } | undefined;
        if (!state || typeof state.value !== 'string')
          throw new Error('The paired typing value could not be verified.');
        return state;
      };
      await readState();
      const probe = await sendIn<CdpObjectResult>(
        tabId,
        frame,
        'Runtime.callFunctionOn',
        {
          objectId,
          functionDeclaration: `function() { const reader = ${DOM_ELEMENT_READER_JS}; return { autocomplete: reader.isAutocomplete(this), empty: reader.autocompleteEmpty(this) }; }`,
          returnByValue: true,
        },
        signal,
      );
      if (probe.exceptionDetails) throw new Error(describeEvalException(probe.exceptionDetails));
      const autocomplete =
        (probe.result.value as { autocomplete?: unknown } | undefined)?.autocomplete === true;
      const initiallyEmpty =
        (probe.result.value as { empty?: unknown } | undefined)?.empty === true;
      if (clear) {
        const platform = await chrome.runtime.getPlatformInfo();
        await pressKey(
          tabId,
          'a',
          [platform.os === 'mac' ? 'Meta' : 'Control'],
          undefined,
          signal,
          signature,
        );
      }
      const before = await readState();
      const value = before.value as string;
      let expected: string;
      if (clear) expected = text;
      else if (
        typeof before.start === 'number' &&
        typeof before.end === 'number' &&
        Number.isSafeInteger(before.start) &&
        Number.isSafeInteger(before.end) &&
        before.start >= 0 &&
        before.end >= before.start &&
        before.end <= value.length
      )
        expected = value.slice(0, before.start) + text + value.slice(before.end);
      else
        throw new Error(
          'The insertion position could not be verified. Use replace mode or manual input.',
        );
      if (clear && text.length === 0)
        await pressKey(tabId, 'Backspace', [], undefined, signal, signature);
      else if (autocomplete && text.length) {
        const first = Array.from(text)[0]!;
        await pressKey(
          tabId,
          first,
          /^[A-Z]$/.test(first) ? ['Shift'] : [],
          undefined,
          signal,
          signature,
        );
        await readState();
        const remaining = text.slice(first.length);
        if (remaining) {
          await assertKeysLandIn(tabId, frame ?? null, signal);
          await sendCommand(tabId, 'Input.insertText', { text: remaining }, signal);
        }
      } else {
        await assertKeysLandIn(tabId, frame ?? null, signal);
        await sendCommand(tabId, 'Input.insertText', { text }, signal);
      }
      await waitForPollInterval(50, signal);
      const kept = async (): Promise<boolean> => {
        const held = (await readState()).value as string;
        return held === expected || (formattingIsKept && holdsFormatted(held, expected, true));
      };
      if (!(await kept()))
        throw new Error(
          'The page did not retain the requested text; it may have received a partial change.',
        );
      if (autocomplete && text.length) {
        const state = await waitForAutocompleteOptions(
          tabId,
          objectId,
          selector,
          signature,
          signal,
          initiallyEmpty,
          frame,
        );
        if (!(await kept()))
          throw new Error('The autocomplete changed or cleared the query while loading.');
        onAutocomplete?.(state);
      }
      return {
        inputSource: 'cdp',
        targetVerified: true,
        valueVerified: true,
        charactersInserted: text.length,
      };
    },
    signal,
  );
}

export async function hover(
  tabId: number,
  target: BrowserTarget,
  signal?: AbortSignal,
): Promise<void> {
  return withDebugger(
    tabId,
    async () => {
      const position = await targetToCoords(tabId, target, signal, 'hover');
      await sendCommand(
        tabId,
        'Input.dispatchMouseEvent',
        { type: 'mouseMoved', ...position, button: 'none', buttons: 0 },
        signal,
      );
    },
    signal,
  );
}

const KEY_DEFINITIONS: Readonly<
  Record<string, { key: string; code: string; windowsVirtualKeyCode: number; text?: string }>
> = {
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
  Backspace: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 },
  Delete: { key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
  Home: { key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 },
  End: { key: 'End', code: 'End', windowsVirtualKeyCode: 35 },
  PageUp: { key: 'PageUp', code: 'PageUp', windowsVirtualKeyCode: 33 },
  PageDown: { key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34 },
  Space: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
};

const KEY_MODIFIERS: Readonly<Record<BrowserKeyModifier, number>> = {
  Alt: 1,
  Control: 2,
  Meta: 4,
  Shift: 8,
};

const FOCUS_NAVIGATION_KEYS = new Set([
  'Tab',
  'ArrowLeft',
  'ArrowUp',
  'ArrowRight',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

export async function pressKey(
  tabId: number,
  key: string,
  modifiers: readonly BrowserKeyModifier[] = [],
  targetIndex?: number,
  signal?: AbortSignal,
  expectedSignature?: string | null,
  expectedActivation?: ActionActivation | null,
): Promise<void> {
  if (key === ' ') key = 'Space';
  if (
    modifiers.length > 4 ||
    new Set(modifiers).size !== modifiers.length ||
    modifiers.some((modifier) => !Object.prototype.hasOwnProperty.call(KEY_MODIFIERS, modifier))
  ) {
    throw new Error('press_key modifiers must be unique Alt, Control, Meta or Shift values');
  }
  let definition = Object.prototype.hasOwnProperty.call(KEY_DEFINITIONS, key)
    ? KEY_DEFINITIONS[key]
    : undefined;
  if (!definition && /^[a-zA-Z]$/.test(key)) {
    definition = {
      key: modifiers.includes('Shift') ? key.toUpperCase() : key.toLowerCase(),
      code: `Key${key.toUpperCase()}`,
      windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0),
      text: modifiers.includes('Shift') ? key.toUpperCase() : key.toLowerCase(),
    };
  } else if (!definition && /^[0-9]$/.test(key)) {
    definition = { key, code: `Digit${key}`, windowsVirtualKeyCode: key.charCodeAt(0), text: key };
  } else if (!definition && /^F([1-9]|1[0-2])$/.test(key)) {
    definition = { key, code: key, windowsVirtualKeyCode: 111 + Number(key.slice(1)) };
  } else if (!definition && /^[\p{L}\p{M}\p{N}\p{P}\p{S}\p{Zs}]$/u.test(key)) {
    definition = { key, code: '', windowsVirtualKeyCode: 0, text: key };
  }
  if (!definition)
    throw new Error('press_key requires a supported named key, one printable character or F1–F12');
  const mask = modifiers.reduce((value, modifier) => value | KEY_MODIFIERS[modifier], 0);
  const { text, ...keyboard } = definition;
  const typingText = modifiers.some((modifier) => modifier !== 'Shift') ? undefined : text;
  const metaCommands: Readonly<Record<string, string>> = {
    a: 'selectAll',
    ArrowUp: 'moveToBeginningOfDocument',
    ArrowDown: 'moveToEndOfDocument',
  };
  const macCommand =
    mask === KEY_MODIFIERS['Meta']
      ? metaCommands[key.length === 1 ? key.toLowerCase() : key]
      : undefined;
  const commands =
    macCommand && (await chrome.runtime.getPlatformInfo()).os === 'mac' ? [macCommand] : undefined;
  return withDebugger(
    tabId,
    async () => {
      // Page events say when a key press makes the page navigate (Enter in a form): the agent's move.
      await ensureNetworkObservation(tabId, signal);
      if (targetIndex !== undefined) {
        await focusIndexedTarget(tabId, targetIndex, 'press_key', signal);
      }
      const focused = await focusedScope(tabId, signal);
      if (focused === 'unreadable')
        throw new Error(
          'The focused control is in an inaccessible or unapproved scope. Use manual interaction.',
        );
      if (focused) await admitFrame(tabId, focused, 'act', signal);
      const focusReadable = await evaluateIn(
        tabId,
        focused,
        {
          expression: `(() => { const active = document.activeElement; return !active || active.localName === 'body' || active.localName === 'html' || Boolean((${FOCUSED_FIELD_ELEMENT_JS})(document)); })()`,
          returnByValue: true,
        },
        signal,
      );
      if (focusReadable.exceptionDetails || focusReadable.result.value !== true)
        throw new Error(
          'The focused control is in an inaccessible or unapproved scope. Use manual interaction.',
        );
      if (
        expectedSignature &&
        (await getFocusedFieldSignature(tabId, signal)) !== expectedSignature
      ) {
        throw new Error(
          'The focused key target changed after approval. Read the page again before pressing the key.',
        );
      }
      const fence = await captureHeldInputFence(tabId, true, signal);
      if (expectedSignature && fence?.focusSignature && fence.focusSignature !== expectedSignature)
        throw new Error('The focused key target changed before the key press.');
      if (key === 'Enter' || key === 'Space') {
        const destination = await assertKnownActivationDestination(tabId, null, key, signal);
        if (expectedActivation && !sameActivation(destination, expectedActivation))
          throw new Error(
            'What the key would submit or open changed after approval. Read the page again before pressing the key.',
          );
      }
      // A printable key types text: the same last-moment check as typing.
      // A paste chord types the clipboard's text: it is checked as typing too.
      const pastes =
        (/^v$/iu.test(key) &&
          modifiers.some((modifier) => modifier === 'Control' || modifier === 'Meta')) ||
        (key === 'Insert' && modifiers.includes('Shift'));
      await assertKeysLandIn(tabId, focused, signal, Boolean(typingText) || pastes);
      let pressed = false;
      try {
        await sendCommand(
          tabId,
          'Input.dispatchKeyEvent',
          {
            type: typingText ? 'keyDown' : 'rawKeyDown',
            ...keyboard,
            modifiers: mask,
            ...(commands ? { commands } : {}),
            ...(typingText ? { text: typingText, unmodifiedText: text } : {}),
          },
          signal,
          () => {
            pressed = true;
          },
        );
        if (
          expectedSignature &&
          !FOCUS_NAVIGATION_KEYS.has(key) &&
          (await getFocusedFieldSignature(tabId, signal)) !== expectedSignature
        ) {
          throw new Error(
            'The focused key target changed during the key press. No key-up action was sent to the new target.',
          );
        }
        await sendCommand(
          tabId,
          'Input.dispatchKeyEvent',
          { type: 'keyUp', ...keyboard, modifiers: mask },
          signal,
          () => {
            pressed = false;
          },
        );
      } catch (error) {
        if (pressed)
          await neutralizeHeldInput(
            tabId,
            fence,
            { kind: 'keyRelease', ...keyboard },
            error,
            signal,
          );
        throw error;
      }
    },
    signal,
  );
}

export async function drag(
  tabId: number,
  start: BrowserTarget,
  end: BrowserTarget,
  signal?: AbortSignal,
  expectedTargets?: { sourceSignature?: string | null; destinationSignature?: string | null },
): Promise<void> {
  return withDebugger(
    tabId,
    async () => {
      await targetToCoords(tabId, start, signal, 'drag-start');
      await targetToCoords(tabId, end, signal, 'drag');
      const from = await targetToCoords(tabId, start, signal, 'drag-start', false);
      const to = await targetToCoords(tabId, end, signal, 'drag', false);
      const fence = await captureHeldInputFence(tabId, false, signal);
      let pressed = false;
      if (
        expectedTargets?.sourceSignature &&
        (await getTargetSignature(tabId, start, signal)) !== expectedTargets.sourceSignature
      ) {
        throw new Error(
          'The drag source changed after approval. Read the page again before dragging.',
        );
      }
      if (
        expectedTargets?.destinationSignature &&
        (await getTargetSignature(tabId, end, signal)) !== expectedTargets.destinationSignature
      ) {
        throw new Error(
          'The drag destination changed after approval. Read the page again before dragging.',
        );
      }
      try {
        await sendCommand(
          tabId,
          'Input.dispatchMouseEvent',
          { type: 'mouseMoved', ...from, button: 'none', buttons: 0 },
          signal,
        );
        await sendCommand(
          tabId,
          'Input.dispatchMouseEvent',
          { type: 'mousePressed', ...from, button: 'left', buttons: 1, clickCount: 1 },
          signal,
          () => {
            pressed = true;
          },
        );
        for (let step = 1; step <= POINTER_GESTURE_STEPS; step++) {
          await sendCommand(
            tabId,
            'Input.dispatchMouseEvent',
            {
              type: 'mouseMoved',
              ...gesturePoint(from, to, step),
              button: 'left',
              buttons: 1,
            },
            signal,
          );
          await waitForPollInterval(POINTER_GESTURE_FRAME_MS, signal);
        }
        const release = await targetToCoords(tabId, end, signal, 'drag', false);
        if (
          expectedTargets?.destinationSignature &&
          (await getTargetSignature(tabId, end, signal)) !== expectedTargets.destinationSignature
        ) {
          throw new Error(
            'The drag destination changed during the gesture. No drop action was sent to the new target.',
          );
        }
        await sendCommand(
          tabId,
          'Input.dispatchMouseEvent',
          { type: 'mouseReleased', ...release, button: 'left', buttons: 0, clickCount: 1 },
          signal,
          () => {
            pressed = false;
          },
        );
      } catch (error) {
        if (pressed) await neutralizeHeldInput(tabId, fence, { kind: 'dragCancel' }, error, signal);
        throw error;
      }
    },
    signal,
  );
}

async function dispatchTouchGesture(
  tabId: number,
  start: ActionPoint,
  end: ActionPoint | null,
  signal?: AbortSignal,
): Promise<void> {
  const fence = await captureHeldInputFence(tabId, false, signal);
  let started = false;
  try {
    await sendCommand(
      tabId,
      'Input.dispatchTouchEvent',
      {
        type: 'touchStart',
        touchPoints: [{ ...start, id: 0 }],
      },
      signal,
      () => {
        started = true;
      },
    );
    for (let step = 1; end && step <= POINTER_GESTURE_STEPS; step++) {
      await sendCommand(
        tabId,
        'Input.dispatchTouchEvent',
        {
          type: 'touchMove',
          touchPoints: [{ ...gesturePoint(start, end, step), id: 0 }],
        },
        signal,
      );
      await waitForPollInterval(POINTER_GESTURE_FRAME_MS, signal);
    }
    await sendCommand(
      tabId,
      'Input.dispatchTouchEvent',
      { type: 'touchEnd', touchPoints: [] },
      signal,
      () => {
        started = false;
      },
    );
  } catch (error) {
    if (started) await neutralizeHeldInput(tabId, fence, { kind: 'touchCancel' }, error, signal);
    throw error;
  }
}

export async function swipe(
  tabId: number,
  start: { x: number; y: number },
  end: { x: number; y: number },
  signal?: AbortSignal,
): Promise<void> {
  validatePoint(start);
  validatePoint(end);
  if (start.x === end.x && start.y === end.y)
    throw new Error('swipe requires distinct start and end positions');
  return withDebugger(
    tabId,
    async () => {
      await validateViewportPoint(tabId, start, signal);
      await validateViewportPoint(tabId, end, signal);
      await dispatchTouchGesture(tabId, start, end, signal);
    },
    signal,
  );
}

export const LINE_BREAK_IN_SINGLE_LINE_FIELD =
  'A line break cannot be typed into a single-line field. Type the text, then press Enter with press_key.';

export async function type(
  tabId: number,
  text: string,
  targetIndex?: number,
  signal?: AbortSignal,
  expectedSignature?: string | null,
  onAutocomplete?: (state: AutocompleteTypingStatus) => void,
  replace = false,
): Promise<ActionPoint | null> {
  if (replace && targetIndex === undefined)
    throw new Error('Replacement requires a fresh field index.');
  return withDebugger(
    tabId,
    async () => {
      let point: ActionPoint | null = null;
      if (targetIndex !== undefined) {
        await focusIndexedTarget(tabId, targetIndex, 'type', signal);
        const indexed = await indexedTarget(tabId, { index: targetIndex }, 'type', signal);
        if (!indexed) throw new Error(staleIndexMessage('type', targetIndex));
        point = indexed.frame
          ? await targetToCoords(tabId, { index: targetIndex }, signal, 'type')
          : await selectorToCoords(tabId, indexed.selector, signal, indexed.signature);
      }
      // The keys land where focus is: the page, or a frame from another origin this run admitted.
      const focused = await focusedScope(tabId, signal);
      if (focused === 'unreadable')
        throw new Error(
          'The focused text control cannot be inspected. Use a readable input or manual interaction.',
        );
      if (focused) await admitFrame(tabId, focused, 'act', signal);
      const writable = await evaluateIn(
        tabId,
        focused,
        {
          expression: `(() => { const focused = (${FOCUSED_FIELD_ELEMENT_JS})(document); return Boolean(focused && (focused.localName === 'input' || focused.localName === 'textarea' || focused.isContentEditable)); })()`,
          returnByValue: true,
        },
        signal,
      );
      if (writable.exceptionDetails || writable.result.value !== true)
        throw new Error(
          'The focused text control cannot be inspected. Use a readable input or manual interaction.',
        );
      if (
        expectedSignature &&
        (await getFocusedFieldSignature(tabId, signal)) !== expectedSignature
      ) {
        throw new Error(
          'The focused typing target changed after approval. Read the page again before typing.',
        );
      }
      // A line break typed into a single-line field does not press Enter (the text is inserted, not
      // typed key by key), so it would neither submit nor be the text that was meant. The step is not
      // taken: the model is told to type the text and press Enter, which is decided and checked as
      // the Enter it is.
      if (/[\r\n]/u.test(text)) {
        const multiline = await evaluateIn(
          tabId,
          focused,
          {
            expression: `(() => { const focused = (${FOCUSED_FIELD_ELEMENT_JS})(document); return Boolean(focused && (focused.localName === 'textarea' || focused.isContentEditable)); })()`,
            returnByValue: true,
          },
          signal,
        );
        if (multiline.result?.value !== true) throw new Error(LINE_BREAK_IN_SINGLE_LINE_FIELD);
      }
      if (replace) {
        const indexed = await indexedTarget(tabId, { index: targetIndex! }, 'type', signal);
        if (!indexed) throw new Error(staleIndexMessage('type', targetIndex!));
        await typeIntoSelector(
          tabId,
          indexed.selector,
          text,
          true,
          signal,
          expectedSignature ?? indexed.signature,
          onAutocomplete,
          indexed.frame,
          true,
        );
        return point;
      }
      const widget = await evaluateIn(
        tabId,
        focused,
        {
          expression: `(() => { const target = (${FOCUSED_FIELD_ELEMENT_JS})(document); const reader = ${DOM_ELEMENT_READER_JS}; return target && reader.isAutocomplete(target) ? { autocomplete: true, selector: (${DOM_TARGET_HELPERS_JS}).locator(target) } : null; })()`,
          returnByValue: true,
        },
        signal,
      );
      if (widget.exceptionDetails) throw new Error(describeEvalException(widget.exceptionDetails));
      const data = widget.result.value as
        { autocomplete?: unknown; selector?: unknown } | undefined;
      if (data?.autocomplete === true && typeof data.selector === 'string' && data.selector) {
        if (targetIndex === undefined && (await isFocusedFieldProtected(tabId, signal)))
          throw new Error(PROTECTED_FIELD_REFUSAL);
        await typeIntoSelector(
          tabId,
          data.selector,
          text,
          false,
          signal,
          expectedSignature,
          onAutocomplete,
          focused,
          true,
        );
        return point;
      }
      // Keystrokes with no element number land on whatever holds focus. The focus is read again
      // immediately before they are sent, not only when the step was approved: a page can move focus
      // to a password field in between, and nothing typed here may reach one.
      if (targetIndex === undefined && (await isFocusedFieldProtected(tabId, signal)))
        throw new Error(PROTECTED_FIELD_REFUSAL);
      await assertKeysLandIn(tabId, focused, signal);
      await sendCommand(tabId, 'Input.insertText', { text }, signal);
      return point;
    },
    signal,
  );
}

export async function selectOption(
  tabId: number,
  index: number,
  choice: SelectOptionChoice,
  signal?: AbortSignal,
  expectedSignature?: string | null,
): Promise<SelectOptionReceipt> {
  if (!Number.isSafeInteger(index) || index < 0)
    throw new Error('Select requires a fresh select index.');
  return withDebugger(
    tabId,
    async () => {
      const indexed = await indexedTarget(tabId, { index }, 'select_option', signal);
      if (!indexed || (expectedSignature && indexed.signature !== expectedSignature))
        throw new Error('The approved select target changed. Read the page again.');
      const frame = indexed.frame;
      if (frame) await admitFrame(tabId, frame, 'act', signal);
      const url = await evaluateIn(
        tabId,
        frame,
        { expression: 'location.href', returnByValue: true },
        signal,
      );
      if (url.exceptionDetails || typeof url.result.value !== 'string')
        throw new Error('The current select page could not be verified.');
      const originalUrl = url.result.value;
      await authorizeBrowserToolUrl(
        originalUrl,
        frame ? runApprovalFor(tabId) : pageApprovalFor(tabId),
      );
      const remote = await evaluateIn(
        tabId,
        frame,
        {
          expression: buildIndexedElementExpression(indexed.selector, indexed.signature),
          returnByValue: false,
        },
        signal,
      );
      if (remote.exceptionDetails) throw new Error(describeEvalException(remote.exceptionDetails));
      if (!remote.result.objectId) throw new Error('The select target is no longer available.');
      const expression = (mode: 'apply' | 'verify'): string => `function() {
        if (location.href !== ${toScriptLiteral(originalUrl)}) throw new Error('The select page changed.');
        const target = this;
        if (!target.isConnected || target !== ${buildIndexedElementExpression(indexed.selector, indexed.signature)}) throw new Error('The original select target changed.');
        const receipt = (${selectOptionElement.toString()})(target, ${toScriptLiteral(choice)}, ${toScriptLiteral(mode)});
        if (location.href !== ${toScriptLiteral(originalUrl)} || !target.isConnected || target !== ${buildIndexedElementExpression(indexed.selector, indexed.signature)}) throw new Error('The select target changed; the site may already have received the change.');
        return receipt;
      }`;
      const read = async (mode: 'apply' | 'verify'): Promise<SelectOptionReceipt> => {
        const result = await sendIn<CdpObjectResult>(
          tabId,
          frame,
          'Runtime.callFunctionOn',
          {
            objectId: remote.result.objectId,
            functionDeclaration: expression(mode),
            returnByValue: true,
          },
          signal,
        );
        if (result.exceptionDetails)
          throw new Error(describeEvalException(result.exceptionDetails));
        const receipt = result.result.value as SelectOptionReceipt | undefined;
        if (
          !receipt ||
          typeof receipt.selectedValue !== 'string' ||
          typeof receipt.selectedLabel !== 'string' ||
          typeof receipt.changed !== 'boolean' ||
          receipt.eventSource !== 'dom'
        )
          throw new Error('The selected option could not be verified.');
        return receipt;
      };
      const receipt = await read('apply');
      await waitForPollInterval(50, signal);
      const verified = await read('verify');
      if (
        verified.selectedValue !== receipt.selectedValue ||
        verified.selectedLabel !== receipt.selectedLabel
      )
        throw new Error('The selection changed before verification.');
      return receipt;
    },
    signal,
  );
}

/**
 * Page-side: the frame element that holds focus when focus has gone into a frame this world cannot
 * read (another origin), followed through open shadow roots and same-origin frames; null otherwise.
 */
const FOCUSED_FOREIGN_FRAME_JS = `(() => {
  const targets = ${DOM_TARGET_HELPERS_JS};
  let el = document.activeElement;
  for (let depth = 0; el && depth < 16; depth++) {
    if (el.shadowRoot && el.shadowRoot.activeElement) { el = el.shadowRoot.activeElement; continue; }
    if (el.localName === 'iframe' || el.localName === 'frame') {
      const child = targets.frameDocument(el);
      if (child) { el = child.activeElement; continue; }
      return el;
    }
    return null;
  }
  return null;
})()`;

/**
 * Where keystrokes land: the page's own reach (null), a frame from another origin this run admitted
 * (followed frame by frame, {@link MAX_FRAME_DEPTH} deep), or `unreadable` when focus is in a frame that
 * cannot be placed or was not admitted. Reads and checks about the focused field run in that scope,
 * so the protected-field and payment rules see the field the keys reach.
 */
async function focusedScope(
  tabId: number,
  signal?: AbortSignal,
): Promise<FrameRef | null | 'unreadable'> {
  let scope: FrameRef | null = null;
  let frames: Array<
    ReturnType<typeof framesBelowRoot>[number] & { readonly sessionId?: string }
  > | null = null;
  for (let depth = 0; depth < MAX_FRAME_DEPTH; depth++) {
    // Asked by value first: only a frame element that holds focus is then fetched as a node.
    const held = await evaluateIn(
      tabId,
      scope,
      { expression: `Boolean(${FOCUSED_FOREIGN_FRAME_JS})`, returnByValue: true },
      signal,
    ).catch(() => {
      throwIfCdpCancelled(signal);
      return null;
    });
    // Inside a frame, a check that could not answer is not an answer: focus there is not placed.
    if (scope && (!held || held.exceptionDetails)) return 'unreadable';
    if (!held || held.exceptionDetails || held.result.value !== true) return scope;
    const owner = await evaluateIn(
      tabId,
      scope,
      { expression: FOCUSED_FOREIGN_FRAME_JS, returnByValue: false },
      signal,
    ).catch(() => {
      throwIfCdpCancelled(signal);
      return null;
    });
    if (!owner || owner.exceptionDetails) return 'unreadable';
    const objectId = owner.result.objectId;
    if (!objectId || owner.result.type !== 'object') return scope;
    const described = await sendIn<{ node?: { frameId?: unknown } }>(
      tabId,
      scope,
      'DOM.describeNode',
      { objectId },
      signal,
    ).catch(() => null);
    const frameId = described?.node?.frameId;
    if (typeof frameId !== 'string') return 'unreadable';
    if (!frames) {
      const tree = await sendCommand<RootFrameResult>(tabId, 'Page.getFrameTree', {}, signal).catch(
        () => null,
      );
      const inProcess = framesBelowRoot(tree);
      const rootId = tree?.frameTree?.frame?.id;
      frames = [
        ...inProcess,
        ...(typeof rootId === 'string'
          ? await outOfProcessFrames(tabId, inProcess, rootId, signal)
          : []),
      ];
    }
    const found = frames.find((frame) => frame.frameId === frameId);
    const origin = found ? httpOriginOf(found.url) : null;
    if (!found || !origin) return 'unreadable';
    const next: FrameRef = { ...found, origin };
    try {
      await admitFrame(tabId, next, 'read', signal);
    } catch {
      throwIfCdpCancelled(signal);
      return 'unreadable';
    }
    scope = next;
  }
  // Focus deeper than frames are followed lands where nothing was checked or admitted.
  const deeper = await evaluateIn(
    tabId,
    scope,
    { expression: `Boolean(${FOCUSED_FOREIGN_FRAME_JS})`, returnByValue: true },
    signal,
  ).catch(() => null);
  if (deeper && !deeper.exceptionDetails && deeper.result.value === true) return 'unreadable';
  // Inside a frame, a check that could not answer is not an answer: focus there is not placed.
  if (scope && (!deeper || deeper.exceptionDetails || deeper.result.value !== false))
    return 'unreadable';
  return scope;
}

/**
 * Right before keys or text are sent: focus is still where it was checked, the page itself or the same
 * document of the same admitted frame, which holds the page's focus and is admitted to act. A page that
 * moved focus in between (into another frame, or out of this one) gets nothing.
 */
async function assertKeysLandIn(
  tabId: number,
  expected: FrameRef | null,
  signal?: AbortSignal,
  typesText = true,
): Promise<void> {
  const scope = await focusedScope(tabId, signal);
  // Text is never typed into a password, card, one-time-code or identity field, read where it lands at
  // the last moment, so a page cannot move focus onto one after the earlier checks.
  const refuseProtected = async (where: FrameRef | null): Promise<void> => {
    if (!typesText) return;
    const verdict = await evaluateIn(
      tabId,
      where,
      {
        expression: `(() => { const el = (${FOCUSED_FIELD_ELEMENT_JS})(document); return el ? ${DOM_ELEMENT_READER_JS}.isProtectedToType(el) : false; })()`,
        returnByValue: true,
      },
      signal,
    );
    if (verdict.exceptionDetails || verdict.result.value === true)
      throw new Error(PROTECTED_FIELD_REFUSAL);
  };
  if (expected === null) {
    if (scope !== null)
      throw new Error('The focus moved into another part of the page before typing.');
    await refuseProtected(null);
    return;
  }
  if (
    scope === null ||
    scope === 'unreadable' ||
    scope.frameId !== expected.frameId ||
    scope.loaderId !== expected.loaderId ||
    scope.sessionId !== expected.sessionId
  )
    throw new Error('The focus moved out of the approved frame before typing.');
  await admitFrame(tabId, scope, 'act', signal);
  const focused = await evaluateIn(
    tabId,
    scope,
    { expression: 'document.hasFocus()', returnByValue: true },
    signal,
  );
  if (focused.exceptionDetails || focused.result.value !== true)
    throw new Error('The approved frame no longer holds the focus.');
  await refuseProtected(scope);
}

/**
 * The admitted frame from another origin that keystrokes with no element number would land in, or
 * null when they land in the page's own reach or somewhere that cannot be placed (which the focused
 * field reads already treat as unreadable).
 */
export async function focusedFrame(tabId: number, signal?: AbortSignal): Promise<FrameRef | null> {
  return withDebugger(
    tabId,
    async () => {
      const scope = await focusedScope(tabId, signal);
      return scope === 'unreadable' ? null : scope;
    },
    signal,
  );
}

/**
 * Page-side: the signature of the element keystrokes would land on. Focus is
 * followed into shadow roots and same-origin frames; a frame that cannot be
 * read (a payment or sign-in iframe) answers null, which the gate treats as
 * an unidentified field rather than as an ordinary one.
 */
const FOCUSED_FIELD_ELEMENT_JS = `((doc) => (${DOM_TARGET_HELPERS_JS}).focusedElement(doc))`;

export const FOCUSED_FIELD_SIGNATURE_JS = `((doc) => {
  const element = (${FOCUSED_FIELD_ELEMENT_JS})(doc);
  return element ? (${ELEMENT_SIGNATURE_JS})(element) : null;
})`;

/**
 * The signature of whatever currently holds focus, in the same shape an indexed
 * element carries. A `type` with no index lands on this element, so the approval
 * gate has to read it before the keystrokes rather than after.
 */
export async function getFocusedFieldSignature(
  tabId: number,
  signal?: AbortSignal,
): Promise<string | null> {
  return withDebugger(
    tabId,
    async () => {
      const focused = await focusedScope(tabId, signal);
      if (focused === 'unreadable') return null;
      const evalResult = await evaluateIn(
        tabId,
        focused,
        {
          expression: `(${FOCUSED_FIELD_SIGNATURE_JS})(document)`,
          returnByValue: true,
        },
        signal,
      );
      if (evalResult.exceptionDetails) return null;
      const value = evalResult.result.value;
      return typeof value === 'string' && value.length > 0 ? value : null;
    },
    signal,
  );
}

/**
 * What holds focus, for a key that sets a value: its signature when it can be read, and whether the
 * focus is somewhere it cannot be read (a frame this extension cannot see into, or a read that
 * failed). "Nothing is focused" is a readable answer: the key can only move around the page.
 */
export async function readFocusedControl(
  tabId: number,
  signal?: AbortSignal,
): Promise<{ signature: string | null; unreadable: boolean; blockedFrame?: boolean }> {
  return withDebugger(
    tabId,
    async () => {
      // Focus inside a frame from another origin this run admitted is read in that frame.
      const focused = await focusedScope(tabId, signal);
      const inFrame = focused !== 'unreadable' && focused !== null ? focused : null;
      const evalResult = await evaluateIn(
        tabId,
        inFrame,
        {
          expression: `((doc) => { const element = (${FOCUSED_FIELD_ELEMENT_JS})(doc); if (element) return JSON.stringify({ signature: (${ELEMENT_SIGNATURE_JS})(element), unreadable: false, host: element.localName.includes('-') && !element.shadowRoot }); const active = doc.activeElement; return JSON.stringify({ signature: null, unreadable: Boolean(active) && ['iframe', 'frame', 'object', 'embed'].includes(active.localName) }); })(document)`,
          returnByValue: true,
        },
        signal,
      );
      if (evalResult.exceptionDetails || typeof evalResult.result.value !== 'string')
        return { signature: null, unreadable: true };
      try {
        const parsed = JSON.parse(evalResult.result.value) as {
          signature?: unknown;
          unreadable?: unknown;
          host?: unknown;
        };
        // Focus on a custom element with no readable shadow root may be inside a closed one, where a
        // frame on a blocked site can hold it.
        if (parsed.host === true && (await blockedFrameInTab(tabId, signal)))
          return { signature: null, unreadable: true, blockedFrame: true };
        const signature =
          typeof parsed.signature === 'string' && parsed.signature.length > 0
            ? parsed.signature
            : null;
        if (signature === null && parsed.unreadable === true && !inFrame) {
          // The focus is in a frame this extension cannot read into. If that frame is on a site the
          // person blocked, a key is refused outright rather than asked about as an unnamed control.
          const active = await sendCommand<CdpObjectResult>(
            tabId,
            'Runtime.evaluate',
            { expression: 'document.activeElement', returnByValue: false },
            signal,
          ).catch(() => null);
          const objectId = active?.result?.objectId;
          if (typeof objectId === 'string') {
            const owned = await ownedFrameUrls(tabId, { objectId }, signal);
            if (
              (owned.urls.length > 0 && (await blockedFrameAmong(owned.urls))) ||
              (owned.owner && (await blockedFrameInTab(tabId, signal)))
            )
              return { signature: null, unreadable: true, blockedFrame: true };
          }
        }
        return { signature, unreadable: parsed.unreadable === true };
      } catch {
        return { signature: null, unreadable: true };
      }
    },
    signal,
  );
}

/**
 * Whether a `type` with no element number would land on a field the user must fill in. The element
 * is the one that holds focus, read before the keystrokes. When nothing identifiable holds focus on
 * a page that has password, card or one-time-code fields, the keystrokes could land on one, so the
 * answer is yes; so it is when the read itself fails.
 */
export async function isFocusedFieldProtected(
  tabId: number,
  signal?: AbortSignal,
): Promise<boolean> {
  return withDebugger(
    tabId,
    async () => {
      // The field the keys reach decides, in the frame that holds it; focus that cannot be placed is
      // treated as a protected field.
      const focused = await focusedScope(tabId, signal);
      if (focused === 'unreadable') return true;
      const result = await evaluateIn(
        tabId,
        focused,
        {
          expression: `(() => { const el = (${FOCUSED_FIELD_ELEMENT_JS})(document); if (el) return ${DOM_ELEMENT_READER_JS}.isProtectedToType(el); return Boolean(document.querySelector('input[type="password"], [autocomplete^="cc-"], [autocomplete="one-time-code"]')); })()`,
          returnByValue: true,
        },
        signal,
      );
      return result.exceptionDetails !== undefined || result.result.value !== false;
    },
    signal,
  );
}

/**
 * Whether the open page carries a sign of taking payment: a card field, a payment processor's frame,
 * or an order total beside the controls. The address alone does not say, so a submit on such a page
 * is treated as a purchase. A read that fails is unsure, and unsure counts as a sign.
 */
export async function pageHasPaymentSignal(
  tabId: number,
  signal?: AbortSignal,
  frame?: FrameRef,
): Promise<boolean> {
  return withDebugger(
    tabId,
    async () => {
      const result = await evaluateIn(
        tabId,
        frame,
        {
          expression: `(${detectPaymentSignals.toString()})(document)`,
          returnByValue: true,
        },
        signal,
      );
      // Only a clean "none" is no payment: a check that threw or could not finish is a sign too.
      return result.exceptionDetails !== undefined || result.result.value !== 'none';
    },
    signal,
  );
}

/** Page offset, read so a scroll can be settled against a change it caused. */
export async function readScrollPosition(
  tabId: number,
  signal?: AbortSignal,
  targetIndex?: number,
): Promise<{ x: number; y: number } | null> {
  return withDebugger(
    tabId,
    async () => {
      const indexed =
        targetIndex === undefined
          ? null
          : await indexedTarget(tabId, { index: targetIndex }, 'scroll', signal);
      const position = indexed
        ? `(() => { const el = ${buildIndexedElementExpression(indexed.selector, indexed.signature)}; return JSON.stringify({ x: Math.round(el.scrollLeft), y: Math.round(el.scrollTop) }); })()`
        : `JSON.stringify({ x: Math.round(window.scrollX), y: Math.round(window.scrollY) })`;
      const evalResult = await evaluateIn(
        tabId,
        indexed?.frame,
        {
          expression: position,
          returnByValue: true,
        },
        signal,
      );
      if (evalResult.exceptionDetails) return null;
      const value = evalResult.result.value;
      if (typeof value !== 'string') return null;
      try {
        const parsed = JSON.parse(value) as { x?: unknown; y?: unknown };
        if (typeof parsed.x !== 'number' || typeof parsed.y !== 'number') return null;
        return { x: parsed.x, y: parsed.y };
      } catch {
        return null;
      }
    },
    signal,
  );
}

/** What identifies the state of a page for "has anything changed": its address, height and contents. */
export interface PageFingerprint {
  readonly url: string;
  readonly height: number;
  readonly elements: number;
  readonly rows: number;
}

export async function pageFingerprint(
  tabId: number,
  signal?: AbortSignal,
): Promise<PageFingerprint | null> {
  return withDebugger(
    tabId,
    async () => {
      const evalResult = await sendCommand<CdpObjectResult>(
        tabId,
        'Runtime.evaluate',
        {
          expression: `JSON.stringify({ url: location.href, height: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0), items: document.getElementsByTagName('*').length, rows: document.querySelectorAll('li, article, tr, [role=listitem]').length })`,
          returnByValue: true,
        },
        signal,
      );
      const value = evalResult.result?.value;
      if (evalResult.exceptionDetails || typeof value !== 'string') return null;
      try {
        const parsed = JSON.parse(value) as Record<string, unknown>;
        if (typeof parsed['url'] !== 'string') return null;
        const read = (key: string): number =>
          typeof parsed[key] === 'number' && Number.isFinite(parsed[key])
            ? (parsed[key] as number)
            : 0;
        return {
          url: parsed['url'],
          height: read('height'),
          elements: read('items'),
          rows: read('rows'),
        };
      } catch {
        return null;
      }
    },
    signal,
  );
}

/** What `scrollToEnd` reports about the page it scrolled. */
export interface ScrollToEndReport {
  readonly rounds: number;
  readonly heightBefore: number;
  readonly heightAfter: number;
  readonly itemsBefore: number;
  readonly itemsAfter: number;
  /** How many list items (li, article, row) the page holds at the end. */
  readonly rowsAfter: number;
  /** The page stopped growing and its bottom was reached; false when the cap ended it. */
  readonly reachedEnd: boolean;
}

const SCROLL_TO_END_MAX_ROUNDS = 15;
const SCROLL_TO_END_MAX_MS = 25_000;

/**
 * Scrolls the page to its end and on, for a list that loads more as it is reached. Each round goes to
 * the bottom with the wheel and waits for the page to grow; a page that did not grow is nudged back
 * up and down once, because a list that loads when its last row comes into view only does so on the
 * way in (a sentinel that is already in view does not fire again). It stops when a nudge brings
 * nothing, or at a cap, and reports how much loaded: the page's height and how many elements it holds.
 */
export async function scrollToEnd(tabId: number, signal?: AbortSignal): Promise<ScrollToEndReport> {
  return withDebugger(
    tabId,
    async () => {
      const measure = async (): Promise<{
        height: number;
        items: number;
        rows: number;
        top: number;
        view: number;
      }> => {
        const evalResult = await sendCommand<CdpObjectResult>(
          tabId,
          'Runtime.evaluate',
          {
            expression: `JSON.stringify({ height: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0), items: document.getElementsByTagName('*').length, rows: document.querySelectorAll('li, article, tr, [role=listitem]').length, top: Math.round(window.scrollY), view: window.innerHeight })`,
            returnByValue: true,
          },
          signal,
        );
        const value = evalResult.result?.value;
        if (evalResult.exceptionDetails || typeof value !== 'string')
          throw new Error('The page height could not be read.');
        const parsed = JSON.parse(value) as Record<string, unknown>;
        const read = (key: string): number =>
          typeof parsed[key] === 'number' && Number.isFinite(parsed[key])
            ? (parsed[key] as number)
            : 0;
        return {
          height: read('height'),
          items: read('items'),
          rows: read('rows'),
          top: read('top'),
          view: read('view'),
        };
      };
      const wheel = async (deltaY: number): Promise<void> => {
        const position = await viewportCenter(tabId, signal);
        await sendCommand(
          tabId,
          'Input.dispatchMouseEvent',
          { type: 'mouseWheel', ...position, deltaX: 0, deltaY },
          signal,
        );
      };
      // Down to the bottom with the wheel, as far as the page goes, then wait for it to stop moving.
      const toBottom = async (): Promise<void> => {
        for (let step = 0; step < 40; step += 1) {
          const now = await measure();
          if (now.top + now.view >= now.height - 2) break;
          await wheel(Math.max(now.view, 400));
          await waitForPollInterval(60, signal);
        }
      };
      const started = Date.now();
      const settle = async (from: number): Promise<number> => {
        let last = from;
        for (let beat = 0; beat < 4 && Date.now() - started < SCROLL_TO_END_MAX_MS; beat += 1) {
          await waitForPollInterval(150, signal);
          const now = (await measure()).height;
          if (now !== last) {
            last = now;
            beat = 0;
          }
        }
        return last;
      };

      const first = await measure();
      let rounds = 0;
      let reachedEnd = false;
      let height = first.height;
      while (rounds < SCROLL_TO_END_MAX_ROUNDS && Date.now() - started < SCROLL_TO_END_MAX_MS) {
        rounds += 1;
        await toBottom();
        let grown = await settle(height);
        if (grown === height) {
          // Nothing came in. Go back up and down once: a trigger that fires on entering view needs it.
          const here = await measure();
          await wheel(-Math.max(Math.round(here.view / 2), 200));
          await waitForPollInterval(150, signal);
          await toBottom();
          grown = await settle(grown);
        }
        if (grown === height) {
          reachedEnd = true;
          break;
        }
        height = grown;
      }
      const last = await measure();
      return {
        rounds,
        heightBefore: first.height,
        heightAfter: last.height,
        itemsBefore: first.items,
        itemsAfter: last.items,
        rowsAfter: last.rows,
        reachedEnd,
      };
    },
    signal,
  );
}

export async function settleScrollPosition(
  tabId: number,
  before: { x: number; y: number } | null,
  signal?: AbortSignal,
  targetIndex?: number,
): Promise<{ x: number; y: number } | null> {
  let previous = before;
  let stable = 0;
  for (let attempt = 0; attempt < 20; attempt++) {
    await waitForPollInterval(50, signal);
    const current = await readScrollPosition(tabId, signal, targetIndex);
    const moved =
      before !== null && current !== null && (before.x !== current.x || before.y !== current.y);
    stable =
      moved &&
      previous !== null &&
      current !== null &&
      previous.x === current.x &&
      previous.y === current.y
        ? stable + 1
        : 0;
    previous = current;
    if (stable >= 2) return current;
  }
  return previous;
}

export async function readInteractionState(
  tabId: number,
  signal?: AbortSignal,
): Promise<string | null> {
  return withDebugger(
    tabId,
    async () => {
      const result = await sendCommand<CdpObjectResult>(
        tabId,
        'Runtime.evaluate',
        {
          expression: `(() => {
        const el = (${FOCUSED_FIELD_ELEMENT_JS})(document);
        const reader = ${DOM_ELEMENT_READER_JS};
        const control = el ? reader.controlState(el) : {};
        const sensitive = el?.getAttribute('type') === 'password';
        const field = !sensitive && el && 'value' in el ? String(el.value).slice(0, 8192) : '';
        const text = (document.body?.innerText || '').slice(0, 16000);
        let hash = 2166136261;
        const positions = Array.from(document.querySelectorAll('[style], [aria-valuenow]')).slice(0, 1000).map(node => (node.getAttribute('style') || '') + '|' + (node.getAttribute('aria-valuenow') || '')).join('|');
        for (const character of text + field + positions + JSON.stringify(control)) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
        let selection = el && 'selectionStart' in el ? [el.selectionStart, el.selectionEnd] : null;
        if (el?.isContentEditable) {
          const current = el.ownerDocument.getSelection();
          const endpoint = (node, offset) => {
            if (!node || !el.contains(node)) return null;
            const path = [];
            while (node !== el) {
              path.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
              node = node.parentNode;
            }
            return [path, offset];
          };
          if (current) selection = [endpoint(current.anchorNode, current.anchorOffset), endpoint(current.focusNode, current.focusOffset)];
        }
        // A date or time field takes its parts key by key and shows a value only when every part is set.
        const segmented = Boolean(el && el.localName === 'input' && /^(date|time|month|week|datetime-local)$/.test(el.type));
        return JSON.stringify({ url: location.href, focus: el ? ${ELEMENT_SIGNATURE_JS}(el) : null, control, segmented, hash: hash >>> 0,
          x: Math.round(scrollX), y: Math.round(scrollY), selection,
          elements: document.querySelectorAll('*').length });
      })()`,
          returnByValue: true,
        },
        signal,
      );
      if (result.exceptionDetails) return null;
      if (typeof result.result.value !== 'string') return null;
      const tree = await sendCommand(tabId, 'Page.getFrameTree', {}, signal).catch(() => null);
      const frames = framesBelowRoot(tree)
        .map((frame) => `${frame.frameId}:${frame.loaderId}:${frame.url}`)
        .join('|');
      // Keys that land in an admitted frame change the field there, not the page: its focused field,
      // value and selection are part of the state, so typing there is not read as "nothing changed".
      const focused = frames ? await focusedScope(tabId, signal).catch(() => null) : null;
      const frameField =
        focused && focused !== 'unreadable'
          ? await evaluateIn(
              tabId,
              focused,
              {
                expression: `(() => { const el = (${FOCUSED_FIELD_ELEMENT_JS})(document); if (!el) return null; const sensitive = el.getAttribute('type') === 'password'; const value = !sensitive && 'value' in el ? String(el.value).slice(0, 8192) : ''; return JSON.stringify({ focus: ${ELEMENT_SIGNATURE_JS}(el), value, selection: 'selectionStart' in el ? [el.selectionStart, el.selectionEnd] : null, control: ${DOM_ELEMENT_READER_JS}.controlState(el), segmented: el.localName === 'input' && /^(date|time|month|week|datetime-local)$/.test(el.type) }); })()`,
                returnByValue: true,
              },
              signal,
            )
              .then((read) =>
                !read.exceptionDetails && typeof read.result.value === 'string'
                  ? read.result.value
                  : null,
              )
              .catch(() => null)
          : null;
      if (!frames) return result.result.value;
      try {
        return JSON.stringify({
          ...JSON.parse(result.result.value),
          frames,
          ...(frameField ? { frameField } : {}),
        });
      } catch {
        return null;
      }
    },
    signal,
  );
}

export async function isTargetHovered(
  tabId: number,
  target: BrowserTarget,
  signal?: AbortSignal,
): Promise<boolean> {
  return withDebugger(
    tabId,
    async () => {
      const indexed = await indexedTarget(tabId, target, 'hover', signal);
      const point = indexed ? null : validatePoint(target as { x: number; y: number });
      const element = indexed
        ? buildIndexedElementExpression(indexed.selector, indexed.signature || undefined)
        : `${POINT_ELEMENT_JS}(${point!.x}, ${point!.y})`;
      const result = await evaluateIn(
        tabId,
        indexed?.frame,
        {
          expression: `(() => { const el = ${element}; return Boolean(el && el.matches(':hover')); })()`,
          returnByValue: true,
        },
        signal,
      );
      return !result.exceptionDetails && result.result.value === true;
    },
    signal,
  );
}

/**
 * One frame's controls and text, read in that frame's own world with the page's element reader. The
 * numbers continue the page's (`start` is the last one used), so the model holds one list; the text
 * is the frame's own and is fenced as page data by the caller.
 */
function frameReaderExpression(start: number, maxChars: number, maxElements: number): string {
  return `(() => {
    const signatureOf = ${ELEMENT_SIGNATURE_JS};
    const reader = ${DOM_ELEMENT_READER_JS};
    const targets = ${domTargetHelpersJs(maxElements)};
    const describe = ${DESCRIBE_CONTROL_JS};
    const limits = ${toScriptLiteral(PAGE_READ_LIMITS)};
    const inspected = targets.elements();
    const interactable = [...new Set(inspected.elements.filter(el => el.localName !== 'iframe' && el.localName !== 'frame' && (el.matches(${toScriptLiteral(INTERACTABLE_SELECTOR)}) || reader.isAutocompleteOption(el))))];
    const lines = [];
    const indexMap = {};
    let idx = ${Number(start)};
    let budget = ${Number(maxChars)};
    let locatorCharacters = 0;
    let limited = inspected.limited;
    for (const el of interactable) {
      const selector = targets.locator(el);
      if (!selector) continue;
      let resolvesUniquely = false;
      try { resolvesUniquely = targets.resolve(selector, signatureOf(el)) === el; } catch { resolvesUniquely = false; }
      if (!resolvesUniquely) continue;
      if (locatorCharacters + selector.length > ${MAX_CONTEXT_HTML_CHARS}) { limited = true; break; }
      const line = '  [' + (idx + 1) + '] ' + describe(el, reader, limits);
      if (budget - line.length - 1 < 0) { limited = true; break; }
      idx += 1;
      locatorCharacters += selector.length;
      indexMap[idx] = { selector, signature: signatureOf(el) };
      lines.push(line);
      budget -= line.length + 1;
    }
    const statuses = inspected.elements.filter(node =>
      node.matches('output,[role="status"],[role="alert"]') &&
      node.checkVisibility({opacityProperty:true, visibilityProperty:true}) &&
      !node.closest('[aria-hidden="true"],[inert]')).slice(0, 8)
      .map(node => ({ name: reader.shorten(String(reader.labelFor(node) || node.id || node.localName), ${ELEMENT_LABEL_MAX_CHARS}), text: reader.shorten((node.innerText || '').trim(), 160) }))
      .filter(entry => entry.text);
    const text = reader.shorten((${NEUTRALIZE_FENCE_WORDS_JS})((document.body?.innerText || '').replace(/\\s+/g, ' ').trim()), Math.max(0, budget));
    return JSON.stringify({ title: reader.shorten(document.title, 120), lines, indexMap, found: interactable.length, inspected: inspected.elements.length, limited: limited || inspected.blockedFrames > 0, statuses, text });
  })()`;
}

interface FrameReading {
  readonly text: string;
  readonly entries: ReadonlyMap<number, IndexedElement>;
  /** What the frames themselves said (their controls and text), without AGI's headings: what is scanned. */
  readonly scanned: string;
}

const NO_FRAMES_READ: FrameReading = { text: '', entries: new Map(), scanned: '' };

/** All frames together never add more than this to one read, whatever each frame was given. */
const FRAME_TEXT_MAX_CHARS = DOM_SUMMARY_MAX_CHARS;

// The text each read was judged by for instruction-like words, per tab: the page's own text and what
// the frames said, never AGI's headings (a frame's host name is not something the page said).
const readScanText = new Map<number, { readonly content: string; readonly scanned: string }>();

/**
 * The text of a page read that the injection rules apply to: for a read this driver made, the page's
 * own text and the frames' own words; for any other text, the text itself.
 */
export function pageTextForInjectionScan(tabId: number, content: string): string {
  const read = readScanText.get(tabId);
  return read && read.content === content ? read.scanned : content;
}

/**
 * Where a frame's viewport starts on the page, in the page's viewport coordinates, and the frame's
 * drawn size: the content box of the element that owns it in its parent. Only a frame whose owner is
 * drawn upright and unscaled is placed; anything else is left to the person.
 */
async function frameViewportBox(
  tabId: number,
  frame: { readonly frameId: string; readonly sessionId?: string; readonly depth: number },
  signal?: AbortSignal,
): Promise<{ x: number; y: number; width: number; height: number } | null> {
  // The owner element is looked up in the page's own session: a frame whose owner lives in another
  // out-of-process frame is not found there and is not placed in this version.
  const owner = await sendCommand<{ backendNodeId?: unknown }>(
    tabId,
    'DOM.getFrameOwner',
    { frameId: frame.frameId },
    signal,
  ).catch(() => null);
  if (typeof owner?.backendNodeId !== 'number') return null;
  const box = await sendCommand<{ model?: CdpBoxModel }>(
    tabId,
    'DOM.getBoxModel',
    { backendNodeId: owner.backendNodeId },
    signal,
  ).catch(() => null);
  const quad = box?.model?.content;
  if (!quad || quad.length !== 8 || !quad.every((value) => Number.isFinite(value))) return null;
  const [x1, y1, x2, y2, x3, y3, x4, y4] = quad;
  if (
    Math.abs(y1 - y2) > 0.5 ||
    Math.abs(x2 - x3) > 0.5 ||
    Math.abs(y3 - y4) > 0.5 ||
    Math.abs(x4 - x1) > 0.5
  )
    return null;
  return { x: x1, y: y1, width: x2 - x1, height: y3 - y2 };
}

/**
 * The frames Chrome runs in their own process (frames from other sites), each the root of its flat
 * child session, placed under the page's frame it sits in. Their own inner frames are not followed.
 */
async function outOfProcessFrames(
  tabId: number,
  pageFrames: ReadonlyArray<{ readonly frameId: string; readonly depth: number }>,
  rootId: string,
  signal?: AbortSignal,
): Promise<FrameRef[]> {
  const found: FrameRef[] = [];
  for (const child of childFrameSessions(tabId)) {
    const tree = await sendInSession<{
      frameTree?: {
        frame?: { id?: unknown; loaderId?: unknown; url?: unknown; parentId?: unknown };
      };
    }>(tabId, child.sessionId, 'Page.getFrameTree', {}, signal).catch(() => null);
    const frame = tree?.frameTree?.frame;
    if (
      !frame ||
      frame.id !== child.frameId ||
      typeof frame.loaderId !== 'string' ||
      typeof frame.url !== 'string'
    )
      continue;
    const origin = httpOriginOf(frame.url);
    const parentFrameId = typeof frame.parentId === 'string' ? frame.parentId : '';
    const parentDepth =
      parentFrameId === rootId
        ? 0
        : pageFrames.find((entry) => entry.frameId === parentFrameId)?.depth;
    if (!origin || parentDepth === undefined || parentDepth + 1 > MAX_FRAME_DEPTH) continue;
    found.push({
      frameId: frame.id,
      loaderId: frame.loaderId,
      url: frame.url,
      origin,
      depth: parentDepth + 1,
      parentFrameId,
      sessionId: child.sessionId,
    });
  }
  return found;
}

/**
 * The frames from other origins in the page, read after the page itself: up to
 * {@link MAX_FRAMES_PER_READ}, {@link MAX_FRAME_DEPTH} deep, visible ones only, each admitted under
 * the site rules first. A frame the page's own reader already reaches (same origin as its parent's
 * reader) is not read twice; nothing inside a frame that was not read is read.
 */
async function readCrossOriginFrames(
  tabId: number,
  lastIndex: number,
  signal?: AbortSignal,
  fence: ReadFence = READ_FENCE,
): Promise<FrameReading> {
  const tree = await sendCommand<RootFrameResult>(tabId, 'Page.getFrameTree', {}, signal).catch(
    () => null,
  );
  const root = tree?.frameTree?.frame;
  if (!tree || !root || typeof root.id !== 'string') return NO_FRAMES_READ;
  const rootOrigin = httpOriginOf(root.url) ?? '';
  // The origin of the reader that reaches each frame read so far; a frame with no entry was not read.
  const readerOrigin = new Map<string, string>([[root.id, rootOrigin]]);
  const candidates: FrameRef[] = [];
  let skippedForLimit = 0;
  for (const frame of framesBelowRoot(tree)) {
    const parentReader = readerOrigin.get(frame.parentFrameId);
    if (parentReader === undefined) continue;
    const origin = httpOriginOf(frame.url);
    // about:blank and srcdoc frames, and a same-origin child, belong to the reader above them.
    if (
      (frame.origin && frame.origin === parentReader) ||
      (!origin && /^about:/iu.test(frame.url))
    ) {
      if (frame.origin === parentReader || frame.origin === '')
        readerOrigin.set(frame.frameId, parentReader);
      continue;
    }
    if (!origin) continue;
    if (candidates.length >= MAX_FRAMES_PER_READ) {
      skippedForLimit += 1;
      continue;
    }
    const box = await frameViewportBox(tabId, frame, signal);
    if (!box || box.width < 2 || box.height < 2) continue;
    candidates.push({ ...frame, origin });
    readerOrigin.set(frame.frameId, origin);
  }
  // Out-of-process frames sit under a page frame that was read; their numbers follow the page's.
  for (const frame of await outOfProcessFrames(tabId, framesBelowRoot(tree), root.id, signal)) {
    if (readerOrigin.get(frame.parentFrameId) === undefined) continue;
    if (candidates.length >= MAX_FRAMES_PER_READ) {
      skippedForLimit += 1;
      continue;
    }
    const box = await frameViewportBox(tabId, frame, signal);
    if (!box || box.width < 2 || box.height < 2) continue;
    candidates.push(frame);
  }
  if (candidates.length === 0) return NO_FRAMES_READ;
  const lines: string[] = [];
  const scanned: string[] = [];
  const entries = new Map<number, IndexedElement>();
  let next = lastIndex;
  let elementBudget = MAX_DOM_ELEMENTS_FOR_EXTRACTION;
  const perFrameChars = Math.max(1_200, Math.floor(DOM_SUMMARY_MAX_CHARS / candidates.length));
  // A frame that was not read (refused, withheld, over the limit, unreadable) takes every frame inside
  // it along: nothing below a frame that was not read is read.
  const parentOf = new Map<string, string>(
    [...framesBelowRoot(tree), ...candidates].map((frame) => [frame.frameId, frame.parentFrameId]),
  );
  const skipped = new Set<string>();
  const insideSkipped = (frameId: string): boolean => {
    let parent = parentOf.get(frameId);
    for (let depth = 0; parent && depth < 16; depth++) {
      if (skipped.has(parent)) return true;
      parent = parentOf.get(parent);
    }
    return false;
  };
  for (const frame of candidates) {
    if (insideSkipped(frame.frameId)) {
      skipped.add(frame.frameId);
      continue;
    }
    const refusal = await admitFrame(tabId, frame, 'read', signal).then(
      () => null,
      (error: unknown) => {
        throwIfCdpCancelled(signal);
        return error instanceof Error ? error.message : FRAME_NOT_ADMITTED_MESSAGE;
      },
    );
    lines.push('');
    if (refusal) {
      skipped.add(frame.frameId);
      lines.push(`Frame from ${frame.origin} inside this page: not read. ${refusal}`);
      continue;
    }
    if (elementBudget <= 0) {
      skipped.add(frame.frameId);
      lines.push(
        `Frame from ${frame.origin} inside this page: not read (snapshot limit). Read the page again later.`,
      );
      continue;
    }
    const result = await evaluateIn(
      tabId,
      frame,
      {
        expression: frameReaderExpression(next, perFrameChars, elementBudget),
        returnByValue: true,
      },
      signal,
    ).catch((error: unknown) => {
      if (error instanceof StalePageError) return null;
      throwIfCdpCancelled(signal);
      return null;
    });
    const value = result?.exceptionDetails ? null : result?.result.value;
    let parsed: {
      title?: unknown;
      lines?: unknown;
      indexMap?: Record<string, Partial<IndexedElement>>;
      found?: unknown;
      inspected?: unknown;
      limited?: unknown;
      statuses?: unknown;
      text?: unknown;
    } | null = null;
    try {
      parsed = typeof value === 'string' ? JSON.parse(value) : null;
    } catch {
      parsed = null;
    }
    if (!parsed || !Array.isArray(parsed.lines)) {
      skipped.add(frame.frameId);
      lines.push(`Frame from ${frame.origin} inside this page: it could not be read.`);
      continue;
    }
    const frameLines = parsed.lines.filter((line): line is string => typeof line === 'string');
    const found = new Map<number, IndexedElement>();
    for (const [key, entry] of Object.entries(parsed.indexMap ?? {})) {
      const index = Number(key);
      if (!Number.isSafeInteger(index) || index <= next) continue;
      if (typeof entry?.selector !== 'string' || typeof entry.signature !== 'string') continue;
      found.set(index, { selector: entry.selector, signature: entry.signature, frame });
    }
    const highest = Math.max(next, ...found.keys());
    const block: string[] = [
      `Frame from ${frame.origin} inside this page (${highest - next} addressable of ${typeof parsed.found === 'number' ? parsed.found : 0} found; its numbers work like the page's):`,
      ...frameLines,
    ];
    if (parsed.limited === true)
      block.push(
        'Some controls in this frame were not inspected (snapshot limit or frames inside it).',
      );
    block.push(fence.begin);
    if (Array.isArray(parsed.statuses))
      for (const status of parsed.statuses as Array<{ name?: unknown; text?: unknown }>)
        if (typeof status?.text === 'string' && status.text)
          block.push(
            `Visible status ${JSON.stringify(String(status.name ?? ''))}: ${JSON.stringify(status.text)}`,
          );
    if (typeof parsed.text === 'string' && parsed.text) block.push(parsed.text);
    block.push(fence.end);
    elementBudget -= typeof parsed.inspected === 'number' ? parsed.inspected : elementBudget;
    // Instruction-like text in a frame from another site withholds that frame only: its content and
    // numbers are dropped, and nothing is done in it for the rest of the run. The page's own text is
    // judged as before by the caller.
    // The frame's own words are judged, not the heading AGI wrote with its host name.
    const said = sanitizePageText(block.slice(1).join('\n'));
    if (scanForInjection(said)) {
      const admission = frameAdmissions.get(tabId);
      if (admission)
        withheldOrigins.set(
          admission,
          new Set([...(withheldOrigins.get(admission) ?? []), frame.origin]),
        );
      skipped.add(frame.frameId);
      lines.push(fence.begin, `Frame from ${frame.origin}: ${FRAME_WITHHELD_MESSAGE}`, fence.end);
      continue;
    }
    for (const [index, entry] of found) entries.set(index, entry);
    lines.push(...block);
    scanned.push(said);
    next = highest;
  }
  if (skippedForLimit > 0)
    lines.push(
      `${skippedForLimit} more frame(s) from other sites were not read (frame limit per read).`,
    );
  const text = lines.join('\n');
  return {
    text:
      text.length > FRAME_TEXT_MAX_CHARS
        ? `${shortenPageText(text, FRAME_TEXT_MAX_CHARS)}\n(Frames cut at the read limit.)`
        : text,
    entries,
    scanned: scanned.join('\n'),
  };
}

/** The fence lines AGI itself writes around page text in a read; nothing else may be such a line. */
interface ReadFence {
  readonly begin: string;
  readonly end: string;
}
const READ_FENCE: ReadFence = { begin: PAGE_CONTENT_FENCE_BEGIN, end: PAGE_CONTENT_FENCE_END };
const KEEP_READ_FENCE = {
  keepFenceLines: [PAGE_CONTENT_FENCE_BEGIN, PAGE_CONTENT_FENCE_END],
} as const;

/** Page-side: the fence words in the page's own text, rewritten so they never form a fence line. */
const NEUTRALIZE_FENCE_WORDS_JS = `((text) => String(text).replace(/\\b(BEGIN|END)(\\s+)UNTRUSTED(\\s+)PAGE(\\s+)CONTENT\\b/giu, (match, word) => '[page text: ' + word.toLowerCase() + ' untrusted page content]'))`;

const PAGE_READ_LIMITS: DomPageReadLimits = {
  maxCharacters: DOM_SUMMARY_MAX_CHARS,
  minTextCharacters: 2_000,
  maxLabelCharacters: ELEMENT_LABEL_MAX_CHARS,
  maxOptionCharacters: MAX_ELEMENT_NAME_CHARS,
  maxLineCharacters: 1_000,
  maxLocatorCharacters: MAX_CONTEXT_HTML_CHARS,
  maxTextNodes: MAX_DOM_ELEMENTS_FOR_EXTRACTION,
};

/** Room `find` keeps for the places in the text, however many controls match. */
const FIND_TEXT_MAX_CHARS = 2_500;

function pageReaderExpression(request: DomPageReadRequest, fence: ReadFence): string {
  const words: DomPageReadWords = {
    interactable: INTERACTABLE_SELECTOR,
    listHeading: ELEMENT_LIST_HEADING,
    fenceBegin: fence.begin,
    fenceEnd: fence.end,
  };
  const limits =
    request.find === undefined
      ? PAGE_READ_LIMITS
      : { ...PAGE_READ_LIMITS, maxCharacters: DOM_SUMMARY_MAX_CHARS - FIND_TEXT_MAX_CHARS };
  // The answer carries { summary, indexMap, total }, read back as JSON.
  return `(() => {
    const signatureOf = ${ELEMENT_SIGNATURE_JS};
    const reader = ${DOM_ELEMENT_READER_JS};
    const targets = ${DOM_TARGET_HELPERS_JS};
    return JSON.stringify((${readDomPage.toString()})(${toScriptLiteral(request)}, ${toScriptLiteral(limits)}, ${toScriptLiteral(words)}, signatureOf, reader, targets, ${NEUTRALIZE_FENCE_WORDS_JS}, ${DESCRIBE_CONTROL_JS}));
  })()`;
}

/** What `find` answers: the matching controls, then the places in the text that hold the words. */
function describeFound(find: string, read: DomPageRead, fence: ReadFence): string | null {
  const text = read.text ?? '';
  const longest = [...(find.match(/[\p{L}\p{N}-]+/gu) ?? [])].sort(
    (a, b) => b.length - a.length,
  )[0];
  let phrase = find;
  let places = windowPageText(text, { find }, FIND_TEXT_MAX_CHARS - 400);
  if (!places.matchCount && longest && longest.length > 3 && longest !== find) {
    phrase = longest;
    places = windowPageText(text, { find: longest }, FIND_TEXT_MAX_CHARS - 400);
  }
  if (!read.matched && !places.matchCount) return null;
  return [
    read.matched
      ? read.summary
      : read.summary.replace(/^INTERACTABLE ELEMENTS .*$/mu, 'No control on this page matches.'),
    describePageTextWindow({ find: phrase }, places),
    fence.begin,
    places.text,
    fence.end,
  ].join('\n');
}

/**
 * Reads the page: the controls and text on and near its visible part, and how much more there is.
 * `start` reads the text on from a character and `element` lists the controls on from a number, each
 * within the same number of characters.
 */
export async function getPageContent(
  tabId: number,
  signal?: AbortSignal,
  request: Pick<DomPageReadRequest, 'start' | 'element'> = {},
): Promise<string> {
  return (await readPage(tabId, request, signal))!;
}

/** Looks words up among all the page's controls and all its text; null when nothing holds them. */
export function findInPage(
  tabId: number,
  find: string,
  signal?: AbortSignal,
): Promise<string | null> {
  return readPage(tabId, { find }, signal);
}

const WAIT_POLL_MS = 250;
/** Something can be missing for a moment while the page redraws: gone means gone twice in a row. */
const LOOKS_TO_BE_GONE = 2;

export type PageWaitEnd = 'met' | 'time' | 'interrupted';

/**
 * Waits until the page meets `condition`, for at most `timeoutMs`; with no condition, for that long.
 * It asks the page again on every turn, so a page that loads anew in between is simply asked next.
 * Rejects as soon as `signal` aborts.
 */
export async function waitForPageCondition(
  tabId: number,
  condition: PageWaitCondition | null,
  timeoutMs: number,
  signal?: AbortSignal,
  interrupted: () => boolean = () => false,
): Promise<PageWaitEnd> {
  const deadline = Date.now() + timeoutMs;
  const expression = condition
    ? `(${pageMeetsCondition.toString()})(${toScriptLiteral(condition)}, ${toScriptLiteral(INTERACTABLE_SELECTOR)}, ${toScriptLiteral(PAGE_READ_LIMITS)}, ${DOM_ELEMENT_READER_JS}, ${DOM_TARGET_HELPERS_JS}, ${DESCRIBE_CONTROL_JS})`
    : null;
  const looksNeeded = condition?.gone === true ? LOOKS_TO_BE_GONE : 1;
  let looksMet = 0;
  let failure: unknown = null;
  while (!interrupted()) {
    const askedAt = Date.now();
    if (expression) {
      try {
        const result = await withDebugger(
          tabId,
          () =>
            sendCommand<CdpObjectResult>(
              tabId,
              'Runtime.evaluate',
              { expression, returnByValue: true },
              signal,
            ),
          signal,
        );
        failure = result.exceptionDetails
          ? new Error('The page could not be checked while waiting.')
          : null;
        looksMet = result.result.value === true ? looksMet + 1 : 0;
        if (looksMet >= looksNeeded) return 'met';
      } catch (error) {
        throwIfCdpCancelled(signal);
        looksMet = 0;
        // A page between two documents, or behind its own dialog, answers again on a later turn.
        failure = error;
      }
    }
    const now = Date.now();
    if (now >= deadline) break;
    // A page that is slow to answer is asked less often.
    await waitForPollInterval(
      Math.min(deadline - now, Math.max(WAIT_POLL_MS, 2 * (now - askedAt))),
      signal,
    );
  }
  if (interrupted()) return 'interrupted';
  if (failure) throw failure;
  return expression === null ? 'met' : 'time';
}

async function readPage(
  tabId: number,
  request: DomPageReadRequest,
  signal?: AbortSignal,
): Promise<string | null> {
  const fence = READ_FENCE;
  return withDebugger(
    tabId,
    async () => {
      // Read before the page is described: a page that is replaced while it is read leaves the
      // numbers stamped with the older document, so the next action sees them as stale.
      await ensureNetworkObservation(tabId, signal);
      const readFrom = await readMainDocument(tabId, signal).catch(() => null);
      const evalResult = await sendCommand<CdpObjectResult>(
        tabId,
        'Runtime.evaluate',
        {
          expression: pageReaderExpression(request, fence),
          returnByValue: true,
        },
        signal,
      );

      if (evalResult.exceptionDetails) {
        return `[getPageContent error: ${describeEvalException(evalResult.exceptionDetails)}]`;
      }

      const val = evalResult.result.value;
      if (typeof val !== 'string') return '[getPageContent: unexpected result type]';

      try {
        const parsed = JSON.parse(val) as Omit<DomPageRead, 'indexMap' | 'total'> & {
          indexMap: Record<string, Partial<IndexedElement>>;
          total?: number;
        };
        const readsOn = Object.keys(request).length > 0;
        let summary = parsed.summary;
        if (request.find !== undefined) {
          const found = describeFound(request.find, parsed as DomPageRead, fence);
          if (found === null) return null;
          summary = found;
        }
        // A read that goes on from an earlier one keeps that read's numbers: they mean the same
        // controls, and each is still checked against its own path and signature when it is used.
        const newMap = new Map<number, IndexedElement>(
          readsOn &&
            readFrom &&
            sameDocument(elementIndexDocuments.get(tabId) ?? readFrom.identity, readFrom.identity)
            ? elementIndexMaps.get(tabId)
            : undefined,
        );
        for (const [key, entry] of Object.entries(parsed.indexMap)) {
          const index = Number(key);
          if (!Number.isInteger(index)) continue;
          if (typeof entry?.selector !== 'string' || typeof entry.signature !== 'string') continue;
          newMap.set(index, { selector: entry.selector, signature: entry.signature });
        }
        // Frames from other origins are read after the page, their numbers continuing its own.
        const frames = readsOn
          ? NO_FRAMES_READ
          : await readCrossOriginFrames(
              tabId,
              parsed.total ?? Math.max(0, ...newMap.keys()),
              signal,
              fence,
            );
        for (const [index, entry] of frames.entries) newMap.set(index, entry);
        setElementIndexMap(tabId, newMap, readFrom?.identity);

        const sanitizedSummary = sanitizePageText(
          frames.text ? `${summary}\n${frames.text}` : summary,
          KEEP_READ_FENCE,
        );
        // Judged: the page's own text and what the frames said, not AGI's frame headings.
        const scannedText = [sanitizePageText(summary), frames.scanned].filter(Boolean).join('\n');
        const injectionWarning = scanForInjection(scannedText);
        if (injectionWarning) {
          const warned = `SECURITY WARNING: Possible prompt injection detected in page content.\n${injectionWarning}\n\n${sanitizedSummary}`;
          readScanText.set(tabId, {
            content: warned,
            scanned: `${injectionWarning}\n${scannedText}`,
          });
          return warned;
        }
        readScanText.set(tabId, { content: sanitizedSummary, scanned: scannedText });
        return sanitizedSummary;
      } catch {
        return val;
      }
    },
    signal,
  );
}

export { INJECTION_PATTERNS, scanForInjection } from './injectionScan';

export function getOrigin(url: string): string {
  return new URL(url).origin;
}

/**
 * Asserts the site policy admits browser automation on a destination URL. A
 * scheme check alone would let an injected navigate reach an unapproved host, so
 * the decision runs through the shared site policy engine: an origin the org
 * blocked is refused even while it sits on the user's own allowlist, before the
 * tab moves.
 *
 * @throws {Error} with a message starting "navigate: " when the policy denies;
 *   agentLoop feeds it to the model as a tool error.
 */
export async function assertDestinationAllowlisted(
  url: string,
  run: RunSiteApproval,
): Promise<void> {
  const parsed = new URL(url);
  if (parsed.username || parsed.password)
    throw new Error('navigate: browser task URLs cannot contain credentials.');
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`navigate: only http/https URLs allowed, got ${parsed.protocol}`);
  }
  try {
    await authorizeBrowserToolUrl(url, run);
  } catch (error) {
    throw new Error(`navigate: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function readTabOrigin(tabId: number): Promise<string | null> {
  try {
    const tab = await chrome.tabs.get(tabId);
    return typeof tab?.url === 'string' && tab.url ? new URL(tab.url).origin : null;
  } catch {
    return null;
  }
}

/**
 * Asserts a CDP-driven navigation may carry the debugged tab to `url`'s origin.
 *
 * The site allowlist authorizes ordinary page automation; attaching the DevTools
 * Protocol is a separate, higher-bar per-origin grant. Crossing into another
 * origin mid-run would otherwise exercise that grant somewhere the user never
 * gave it, so the destination must carry the grant itself. A navigation that
 * stays on the origin the tab is already on crosses no consent boundary and is
 * already covered by the run's ownership re-check, which requires the grant for
 * the tab's live origin before and after every operation.
 *
 * @throws {Error} when the destination origin lacks the grant. Like the
 *   allowlist rejection this reaches the model as a tool error rather than
 *   aborting the loop.
 */
export async function assertNavigationOriginConsented(tabId: number, url: string): Promise<void> {
  const destination = new URL(url).origin;
  if (destination === (await readTabOrigin(tabId))) return;
  let browserControlGranted = false;
  try {
    browserControlGranted = await hasBrowserControlConsent(
      destination,
      undefined,
      undefined,
      pageApprovalFor(tabId).task,
    );
  } catch {
    browserControlGranted = false;
  }
  if (!browserControlGranted) {
    throw new Error(`navigate: ${browserControlConsentRequiredMessage(destination)}`);
  }
}

export async function stopLoading(tabId: number, signal?: AbortSignal): Promise<void> {
  throwIfCdpCancelled(signal);
  return withDebugger(
    tabId,
    async () => {
      await sendCommand(tabId, 'Page.stopLoading', {}, signal);
    },
    signal,
  );
}

export async function navigate(tabId: number, url: string, signal?: AbortSignal): Promise<void> {
  throwIfCdpCancelled(signal);
  await assertDestinationAllowlisted(url, pageApprovalFor(tabId));
  await assertNavigationOriginConsented(tabId, url);
  throwIfCdpCancelled(signal);
  return withDebugger(
    tabId,
    async () => {
      await ensureNetworkObservation(tabId, signal);
      const before = await currentTabUrl(tabId);
      noteAgentNavigation(tabId, url);
      await sendCommand(tabId, 'Page.navigate', { url }, signal);
      await retainWhileNavigating(tabId, before);
    },
    signal,
  );
}

export interface HistoryNavigationTarget {
  direction: 'back' | 'forward';
  sourceEntryId: number;
  entryId: number;
  url: string;
}

export async function resolveHistoryTarget(
  tabId: number,
  direction: 'back' | 'forward',
  signal?: AbortSignal,
): Promise<HistoryNavigationTarget | null> {
  if (direction !== 'back' && direction !== 'forward')
    throw new Error('History navigation requires back or forward.');
  return withDebugger(
    tabId,
    async () => {
      const history = await sendCommand<{
        currentIndex: number;
        entries: Array<{ id: number; url: string }>;
      }>(tabId, 'Page.getNavigationHistory', {}, signal);
      if (!Number.isSafeInteger(history.currentIndex) || !Array.isArray(history.entries))
        throw new Error('The current tab history could not be verified.');
      const source = history.entries[history.currentIndex];
      const target = history.entries[history.currentIndex + (direction === 'back' ? -1 : 1)];
      if (!source || !target) return null;
      if (
        !Number.isSafeInteger(source.id) ||
        !Number.isSafeInteger(target.id) ||
        typeof target.url !== 'string'
      )
        throw new Error('The adjacent history entry could not be verified.');
      const destination = new URL(target.url);
      if (!['http:', 'https:'].includes(destination.protocol)) return null;
      return { direction, sourceEntryId: source.id, entryId: target.id, url: destination.href };
    },
    signal,
  );
}

export async function navigateHistoryTarget(
  tabId: number,
  target: HistoryNavigationTarget,
  signal?: AbortSignal,
): Promise<void> {
  throwIfCdpCancelled(signal);
  await assertDestinationAllowlisted(target.url, pageApprovalFor(tabId));
  await assertNavigationOriginConsented(tabId, target.url);
  return withDebugger(
    tabId,
    async () => {
      const current = await resolveHistoryTarget(tabId, target.direction, signal);
      if (
        !current ||
        current.sourceEntryId !== target.sourceEntryId ||
        current.entryId !== target.entryId ||
        current.url !== target.url
      )
        throw new Error('The approved adjacent history entry changed. Read the current tab again.');
      const before = await currentTabUrl(tabId);
      await ensureNetworkObservation(tabId, signal);
      noteAgentNavigation(tabId, target.url);
      await sendCommand(tabId, 'Page.navigateToHistoryEntry', { entryId: target.entryId }, signal);
      await retainWhileNavigating(tabId, before);
    },
    signal,
  );
}

export async function reload(tabId: number, signal?: AbortSignal): Promise<void> {
  throwIfCdpCancelled(signal);
  const tab = await chrome.tabs.get(tabId);
  if (!tab.url) throw new Error('The current tab URL could not be verified for reload.');
  const run = pageApprovalFor(tabId);
  await assertDestinationAllowlisted(tab.url, run);
  if (!(await hasBrowserControlConsent(getOrigin(tab.url), undefined, undefined, run.task)))
    throw new Error(browserControlConsentRequiredMessage(getOrigin(tab.url)));
  return withDebugger(
    tabId,
    async () => {
      const current = await chrome.tabs.get(tabId);
      if (current.url !== tab.url) throw new Error('The current tab changed before reload.');
      noteAgentNavigation(tabId, tab.url!);
      await sendCommand(tabId, 'Page.reload', {}, signal);
    },
    signal,
  );
}

/**
 * What a field holds right now, for the result of typing into it: its live value, or for a withheld
 * field only that it is filled. Null when the element is gone or nothing could be read.
 */
export async function readFieldHolds(
  tabId: number,
  selector: string,
  signal?: AbortSignal,
  frame?: FrameRef,
): Promise<{ value?: string; state?: 'filled, value hidden' | 'empty' } | null> {
  return withDebugger(
    tabId,
    async () => {
      const evalResult = await evaluateIn(
        tabId,
        frame,
        {
          expression: `(() => { const el = ${buildIndexedElementExpression(selector)}; if (!el) return null; const reader = ${DOM_ELEMENT_READER_JS}; return JSON.stringify(reader.valueReport(el, 120)); })()`,
          returnByValue: true,
        },
        signal,
      );
      if (evalResult.exceptionDetails || typeof evalResult.result.value !== 'string') return null;
      try {
        const parsed = JSON.parse(evalResult.result.value) as {
          value?: unknown;
          state?: unknown;
        } | null;
        if (!parsed) return null;
        if (typeof parsed.value === 'string') return { value: parsed.value };
        if (parsed.state === 'filled, value hidden' || parsed.state === 'empty')
          return { state: parsed.state };
      } catch {
        return null;
      }
      return null;
    },
    signal,
  );
}

/**
 * Whether a field holds the typed text and only formats it: a phone number in brackets, a date with
 * its slashes, a code in capitals. Nothing typed may be missing, and a point or a comma that would
 * change an amount is not formatting. Runs in the page.
 */
function holdsFormatted(value: string, typed: string, whole: boolean): boolean {
  const bare = (text: string): string =>
    text
      .replace(/[\s()]/gu, '')
      .replace(/(?<=[\p{L}\p{N}])[-/](?=[\p{L}\p{N}])/gu, '')
      .replace(/(?<=\d),(?=\d{3}(?!\d))/gu, '')
      .toLowerCase();
  const sought = bare(typed);
  if (!/[\p{L}\p{N}]/u.test(sought) || value.length < typed.length) return false;
  return whole ? bare(value) === sought : bare(value).includes(sought);
}

export async function verifyTypedField(
  tabId: number,
  selector: string,
  expected: string,
  replace: boolean,
  signal?: AbortSignal,
  frame?: FrameRef,
): Promise<boolean | null> {
  return withDebugger(
    tabId,
    async () => {
      const evalResult = await evaluateIn(
        tabId,
        frame,
        {
          expression: `(() => {
        const el = ${buildIndexedElementExpression(selector)};
        if (!el) return null;
        const expected = ${toScriptLiteral(expected)};
        const matches = (value) => {
          if (typeof value !== 'string') return null;
          return ${replace ? 'value === expected' : 'expected.length > 0 && value.includes(expected)'} || (${holdsFormatted.toString()})(value, expected, ${String(replace)});
        };
        let inputType = null;
        try {
          inputType = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'type')?.get?.call(el);
        } catch { inputType = null; }
        if (typeof inputType === 'string') {
          const t = inputType.toLowerCase();
          if (t === 'password' || t === 'hidden') return null;
          try {
            return matches(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.get?.call(el));
          } catch { return null; }
        }
        if (el.localName === 'input') return null;
        for (const constructor of [HTMLTextAreaElement, HTMLSelectElement]) {
          try {
            const value = Object.getOwnPropertyDescriptor(constructor.prototype, 'value')?.get?.call(el);
            if (typeof value === 'string') return matches(value);
          } catch { continue; }
        }
        if (el.localName === 'textarea' || el.localName === 'select') return null;
        return matches(el.textContent?.trim());
      })()`,
          returnByValue: true,
        },
        signal,
      );
      if (evalResult.exceptionDetails) return null;
      const value = evalResult.result.value;
      return typeof value === 'boolean' ? value : null;
    },
    signal,
  );
}
