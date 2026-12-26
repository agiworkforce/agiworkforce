const CDP_PROTOCOL_VERSION = '1.3';
const DETACH_REASON_USER_CANCELED = 'canceled_by_user';

export type DebuggerEventHandler = (
  tabId: number,
  method: string,
  params: Record<string, unknown>,
) => void;

export type DebuggerTabHandler = (tabId: number) => void;

interface DebuggerSession {
  identity: symbol;
  holds: number;
  attached: boolean;
  attaching: Promise<void> | null;
}

const sessions = new Map<number, DebuggerSession>();
const sessionOperations = new Map<number, Promise<void>>();
const eventHandlers = new Set<DebuggerEventHandler>();
const detachHandlers = new Set<DebuggerTabHandler>();
const userDetachHandlers = new Set<DebuggerTabHandler>();
const sessionEndedHandlers = new Set<(tabId: number, session: symbol) => void>();
// Tabs whose page is showing a JavaScript dialog (alert, confirm, prompt, leave-page). The page is
// frozen until the dialog is answered, so every other command would wait on it with no end.
const tabsWithOpenDialog = new Set<number>();
const DIALOG_ANSWER_METHOD = 'Page.handleJavaScriptDialog';

/**
 * An out-of-process frame of a tab (a frame from another site that Chrome runs in its own process),
 * reached through a flat child session of the tab's own debugger session. Its events and commands
 * carry the child session id; nothing else in the tab's session sees them.
 */
export interface ChildFrameSession {
  readonly sessionId: string;
  /** The frame's id, which is its target id. */
  readonly frameId: string;
  readonly url: string;
}

const childFrameSessionsByTab = new Map<number, Map<string, ChildFrameSession>>();

/** The out-of-process frames the debugger is attached to in `tabId` now. */
export function childFrameSessions(tabId: number): ChildFrameSession[] {
  return [...(childFrameSessionsByTab.get(tabId)?.values() ?? [])];
}

function noteChildSessionEvent(
  tabId: number,
  method: string,
  params: Record<string, unknown>,
): void {
  if (method === 'Target.attachedToTarget') {
    const info = params['targetInfo'] as
      { type?: unknown; targetId?: unknown; url?: unknown } | undefined;
    const sessionId = params['sessionId'];
    if (
      info?.type !== 'iframe' ||
      typeof sessionId !== 'string' ||
      typeof info.targetId !== 'string'
    )
      return;
    const sessions = childFrameSessionsByTab.get(tabId) ?? new Map<string, ChildFrameSession>();
    sessions.set(sessionId, {
      sessionId,
      frameId: info.targetId,
      url: typeof info.url === 'string' ? info.url : '',
    });
    childFrameSessionsByTab.set(tabId, sessions);
  } else if (method === 'Target.detachedFromTarget') {
    const sessionId = params['sessionId'];
    if (typeof sessionId === 'string') childFrameSessionsByTab.get(tabId)?.delete(sessionId);
  } else if (method === 'Target.targetInfoChanged') {
    const info = params['targetInfo'] as { targetId?: unknown; url?: unknown } | undefined;
    const sessions = childFrameSessionsByTab.get(tabId);
    if (!sessions || typeof info?.targetId !== 'string' || typeof info.url !== 'string') return;
    for (const [sessionId, session] of sessions)
      if (session.frameId === info.targetId) sessions.set(sessionId, { ...session, url: info.url });
  }
}

/** A command was refused because the page is waiting for an answer to its own dialog. */
export class PageDialogOpenError extends Error {
  constructor() {
    super('The page is showing its own dialog and cannot be read or used until it is answered.');
    this.name = 'PageDialogOpenError';
  }
}

/** The page's script does not end, so the page takes no command and runs nothing else. */
export class PageNotRespondingError extends Error {
  constructor() {
    super(
      'The page stopped responding, so the task could not go on. Its last step may have been done: reload the page and check it before you start the task again.',
    );
    this.name = 'PageNotRespondingError';
  }
}

const ANSWER_LIMIT_MS = 30_000;
// Chrome answers these when a server or the page's own asynchronous work is done, not when the page is free.
const SLOW_ANSWER_LIMIT_MS = 2 * 60_000;
const ANSWER_CHECK_MS = 1_000;

// Pages and frames that let a command run out of time and have answered nothing since. Asking again
// would wait the whole limit again, so it is refused at once.
const notResponding = new Map<number, Set<string>>();

/** Whether the page in `tabId`, or the frame of `childSessionId`, let a command run out of time. */
export function pageNotResponding(tabId: number, childSessionId = ''): boolean {
  return notResponding.get(tabId)?.has(childSessionId) === true;
}

function noteResponding(tabId: number, childSessionId: string, responds: boolean): void {
  const stuck = notResponding.get(tabId) ?? new Set<string>();
  if (responds) stuck.delete(childSessionId);
  else stuck.add(childSessionId);
  if (stuck.size > 0) notResponding.set(tabId, stuck);
  else notResponding.delete(tabId);
}

function answerLimit(method: string, params: Record<string, unknown> | undefined): number {
  return method === 'Page.navigate' || params?.['awaitPromise'] === true
    ? SLOW_ANSWER_LIMIT_MS
    : ANSWER_LIMIT_MS;
}

// Input events (a press, a key) sent to a tab and not yet acknowledged. A dialog that opens while one is
// outstanding was raised by that input itself, synchronously, not by a timer that fired later.
const inputCommandsInFlight = new Map<number, number>();

/** How many input events sent to `tabId` are still waiting for the page to take them. */
export function inputInFlight(tabId: number): number {
  return inputCommandsInFlight.get(tabId) ?? 0;
}

/**
 * Resolves once the page in `tabId` is no longer frozen behind a dialog (answered, closed, or the
 * debugger gone), or after `timeoutMs`; rejects only when `signal` aborts. A step that reads the page
 * after its press waits here, so a question still being put to the person is not read as a failure.
 */
export async function waitForPageDialogToClose(
  tabId: number,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (tabsWithOpenDialog.has(tabId) && Date.now() < deadline) {
    throwIfCdpCancelled(signal);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throwIfCdpCancelled(signal);
}

/** Whether the page in `tabId` is frozen behind a JavaScript dialog the debugger saw open. */
export function pageDialogOpen(tabId: number): boolean {
  return tabsWithOpenDialog.has(tabId);
}

let listenersInstalled = false;

function debuggee(tabId: number, sessionId?: string): chrome.debugger.DebuggerSession {
  return sessionId ? { tabId, sessionId } : { tabId };
}

export function throwIfCdpCancelled(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw new DOMException('Computer-use CDP operation was cancelled', 'AbortError');
}

export function awaitCdpOperation<T>(operation: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return operation;
  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      signal.removeEventListener('abort', onAbort);
      reject(
        signal.reason instanceof Error
          ? signal.reason
          : new DOMException('Computer-use CDP operation was cancelled', 'AbortError'),
      );
    };
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) onAbort();
    void (async () => {
      try {
        resolve(await operation);
      } catch (error) {
        reject(error);
      } finally {
        signal.removeEventListener('abort', onAbort);
      }
    })();
  });
}

function attachDebuggee(tabId: number): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.debugger.attach(debuggee(tabId), CDP_PROTOCOL_VERSION, () => {
      const message = chrome.runtime.lastError?.message ?? '';
      if (message) {
        reject(new Error(`CDP attach failed: ${message}`));
        return;
      }
      resolve();
    });
  });
}

/**
 * A task drives its tab in the background, so the tab the person is looking at stays in front. A
 * page in a background tab believes it is unfocused and may be frozen; these tell it otherwise for
 * as long as the debugger is attached, so typing, focus and screenshots work there. Best effort: a
 * page that refuses still gets the actions, and nothing here moves or focuses a tab or window.
 */
const BACKGROUND_PREPARE_TIMEOUT_MS = 2_000;

function sendBestEffort(
  tabId: number,
  method: string,
  params: Record<string, unknown>,
): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, BACKGROUND_PREPARE_TIMEOUT_MS);
    const done = (): void => {
      clearTimeout(timer);
      resolve();
    };
    try {
      chrome.debugger.sendCommand(debuggee(tabId), method, params, () => {
        void chrome.runtime.lastError;
        done();
      });
    } catch {
      done();
    }
  });
}

async function prepareBackgroundTab(tabId: number): Promise<void> {
  await sendBestEffort(tabId, 'Emulation.setFocusEmulationEnabled', { enabled: true });
  await sendBestEffort(tabId, 'Page.setWebLifecycleState', { state: 'active' });
  // A page's own dialog is reported (and can be answered) only while the Page domain is on when it
  // opens: one that opened before would freeze the page with no way to answer it.
  await sendBestEffort(tabId, 'Page.enable', {});
  // Frames from other sites that Chrome runs in their own process are reached through flat child
  // sessions: only frames are attached, and nothing waits for the debugger to start.
  await sendBestEffort(tabId, 'Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: false,
    flatten: true,
    filter: [{ type: 'iframe', exclude: false }],
  });
}

function detachDebuggee(tabId: number): Promise<void> {
  return new Promise((resolve) => {
    chrome.debugger.detach(debuggee(tabId), () => {
      void chrome.runtime.lastError;
      resolve();
    });
  });
}

export function debuggerHoldCount(tabId: number): number {
  return sessions.get(tabId)?.holds ?? 0;
}

export function dropDebuggerHolds(tabId: number): void {
  tabsWithOpenDialog.delete(tabId);
  childFrameSessionsByTab.delete(tabId);
  inputCommandsInFlight.delete(tabId);
  notResponding.delete(tabId);
  const session = sessions.get(tabId);
  if (session) {
    session.holds = 0;
    session.attached = false;
    sessions.delete(tabId);
    for (const handler of sessionEndedHandlers) handler(tabId, session.identity);
  }
}

export function debuggerSessionIdentity(tabId: number): symbol | null {
  const session = sessions.get(tabId);
  return session?.attached ? session.identity : null;
}

function enqueueSessionOperation(tabId: number, operation: () => Promise<void>): Promise<void> {
  const previous = sessionOperations.get(tabId);
  const pending = (async () => {
    if (previous) await previous.catch(() => undefined);
    await operation();
  })();
  sessionOperations.set(tabId, pending);
  void (async () => {
    try {
      await pending;
    } catch {
      return;
    } finally {
      if (sessionOperations.get(tabId) === pending) sessionOperations.delete(tabId);
    }
  })();
  return pending;
}

export function onDebuggerEvent(handler: DebuggerEventHandler): () => void {
  ensureDebuggerSessionListeners();
  eventHandlers.add(handler);
  return () => eventHandlers.delete(handler);
}

export function onDebuggerDetached(handler: DebuggerTabHandler): () => void {
  ensureDebuggerSessionListeners();
  detachHandlers.add(handler);
  return () => detachHandlers.delete(handler);
}

export function onDebuggerSessionEnded(
  handler: (tabId: number, session: symbol) => void,
): () => void {
  sessionEndedHandlers.add(handler);
  return () => sessionEndedHandlers.delete(handler);
}

export function onDebuggerUserDetach(handler: DebuggerTabHandler): () => void {
  ensureDebuggerSessionListeners();
  userDetachHandlers.add(handler);
  return () => userDetachHandlers.delete(handler);
}

export function ensureDebuggerSessionListeners(): void {
  if (listenersInstalled) return;
  listenersInstalled = true;
  try {
    if (typeof chrome === 'undefined' || !chrome.debugger?.onDetach) return;
    chrome.debugger.onDetach.addListener((source, reason) => {
      const tabId = source.tabId;
      if (tabId === undefined) return;
      dropDebuggerHolds(tabId);
      for (const handler of detachHandlers) handler(tabId);
      if (reason === DETACH_REASON_USER_CANCELED)
        for (const handler of userDetachHandlers) handler(tabId);
    });
    chrome.debugger.onEvent?.addListener((source, method, params) => {
      const tabId = source.tabId;
      if (tabId === undefined) return;
      const payload = (params ?? {}) as Record<string, unknown>;
      // An event from a child session (an out-of-process frame) is that frame's own: it never reaches
      // the handlers of the tab's page (its worlds, its navigation, its network record, its dialogs).
      if ((source as chrome.debugger.DebuggerSession).sessionId) return;
      noteChildSessionEvent(tabId, method, payload);
      if (method === 'Page.javascriptDialogOpening') tabsWithOpenDialog.add(tabId);
      else if (method === 'Page.javascriptDialogClosed') tabsWithOpenDialog.delete(tabId);
      for (const handler of eventHandlers) handler(tabId, method, payload);
    });
  } catch {
    // chrome.debugger is absent outside an extension worker.
  }
}

/**
 * Attaches the DevTools Protocol to `tabId` and counts the caller as a holder.
 *
 * The per-action driver and a long-lived console or network watch both need the
 * same single Chrome-enforced attachment. Without the count the driver's detach
 * at the end of one click silently tore down a running watch, and the watch's
 * detach ended a run mid-action. Every acquire must be paired with a release.
 */
export async function acquireDebugger(tabId: number, signal?: AbortSignal): Promise<symbol> {
  throwIfCdpCancelled(signal);
  ensureDebuggerSessionListeners();
  let session = sessions.get(tabId);
  if (!session) {
    session = { identity: Symbol('debugger-session'), holds: 0, attached: false, attaching: null };
    sessions.set(tabId, session);
  }
  const captured = session;
  captured.holds++;
  try {
    if (!captured.attached && !captured.attaching) {
      captured.attaching = enqueueSessionOperation(tabId, async () => {
        if (sessions.get(tabId) !== captured || captured.holds === 0)
          throw new Error('The original debugger acquisition was cancelled.');
        await attachDebuggee(tabId);
        if (sessions.get(tabId) !== captured || captured.holds === 0) {
          await detachDebuggee(tabId);
          throw new Error('The original debugger acquisition was cancelled.');
        }
        await prepareBackgroundTab(tabId);
        captured.attached = true;
      });
    }
    if (captured.attaching) await awaitCdpOperation(captured.attaching, signal);
    throwIfCdpCancelled(signal);
    if (sessions.get(tabId) !== captured || !captured.attached)
      throw new Error('The original debugger session is no longer attached.');
    return captured.identity;
  } catch (error) {
    const release = releaseDebugger(tabId, captured.identity);
    if (signal?.aborted) void release.catch(() => undefined);
    else await release;
    throw error;
  }
}

export async function releaseDebugger(tabId: number, identity?: symbol): Promise<void> {
  const session = sessions.get(tabId);
  if (!session || (identity && session.identity !== identity)) return;
  if (--session.holds > 0) return;
  sessions.delete(tabId);
  tabsWithOpenDialog.delete(tabId);
  childFrameSessionsByTab.delete(tabId);
  notResponding.delete(tabId);
  for (const handler of sessionEndedHandlers) handler(tabId, session.identity);
  await enqueueSessionOperation(tabId, async () => {
    if (!session.attached) return;
    session.attached = false;
    await detachDebuggee(tabId);
  });
}

export async function sendDebuggerCommand<T = unknown>(
  tabId: number,
  method: string,
  params?: Record<string, unknown>,
  signal?: AbortSignal,
  onSubmitted?: () => void,
  onLateResult?: () => void,
  /** A flat child session (an out-of-process frame) inside the tab's root session. */
  childSessionId?: string,
): Promise<T> {
  throwIfCdpCancelled(signal);
  const session = debuggerSessionIdentity(tabId);
  if (!session) throw new Error('The original debugger session is no longer attached.');
  if (method !== DIALOG_ANSWER_METHOD && tabsWithOpenDialog.has(tabId))
    throw new PageDialogOpenError();
  const frame = childSessionId ?? '';
  if (method !== DIALOG_ANSWER_METHOD && pageNotResponding(tabId, frame))
    throw new PageNotRespondingError();
  const input = method.startsWith('Input.');
  let inputCounted = false;
  const uncountInput = (): void => {
    if (!inputCounted) return;
    inputCounted = false;
    const left = (inputCommandsInFlight.get(tabId) ?? 1) - 1;
    if (left > 0) inputCommandsInFlight.set(tabId, left);
    else inputCommandsInFlight.delete(tabId);
  };
  return new Promise((resolve, reject) => {
    let refused = false;
    let settled = false;
    let ranOut = false;
    let limit: ReturnType<typeof setInterval> | undefined;
    const finish = (complete: () => void): void => {
      if (settled) return;
      settled = true;
      clearInterval(limit);
      signal?.removeEventListener('abort', onAbort);
      uncountInput();
      complete();
    };
    const onAbort = (): void => {
      finish(() =>
        reject(
          signal?.reason instanceof Error
            ? signal.reason
            : new DOMException('Computer-use CDP operation was cancelled', 'AbortError'),
        ),
      );
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) {
      onAbort();
      return;
    }
    try {
      if (input) {
        inputCounted = true;
        inputCommandsInFlight.set(tabId, (inputCommandsInFlight.get(tabId) ?? 0) + 1);
      }
      chrome.debugger.sendCommand(
        debuggee(tabId, childSessionId),
        method,
        params ?? {},
        (result) => {
          uncountInput();
          const error = chrome.runtime.lastError;
          if (ranOut && debuggerSessionIdentity(tabId) === session)
            noteResponding(tabId, frame, true);
          if (settled) {
            if (!error && signal?.aborted) onLateResult?.();
            return;
          }
          if (debuggerSessionIdentity(tabId) !== session) {
            finish(() =>
              reject(new Error('The original debugger session changed during the command.')),
            );
          } else if (error) {
            refused = true;
            finish(() => reject(new Error(`CDP ${method} failed: ${error.message ?? 'unknown'}`)));
          } else if (signal?.aborted) onAbort();
          else finish(() => resolve(result as T));
        },
      );
      if (!refused) onSubmitted?.();
      if (settled) return;
      // A page behind its own dialog is waiting for an answer, often the person's: that time is not its own.
      let left = answerLimit(method, params);
      limit = setInterval(() => {
        if (tabsWithOpenDialog.has(tabId)) return;
        left -= ANSWER_CHECK_MS;
        if (left > 0) return;
        ranOut = true;
        if (debuggerSessionIdentity(tabId) === session) noteResponding(tabId, frame, false);
        finish(() => reject(new PageNotRespondingError()));
      }, ANSWER_CHECK_MS);
    } catch (error) {
      finish(() => reject(error));
    }
  });
}

export type NeutralInputCommand =
  | { kind: 'dragCancel' }
  | { kind: 'touchCancel' }
  | { kind: 'keyRelease'; key: string; code: string; windowsVirtualKeyCode: number };

export async function sendNeutralizingDebuggerCommand(
  tabId: number,
  session: symbol,
  command: NeutralInputCommand,
  signal: AbortSignal,
): Promise<void> {
  throwIfCdpCancelled(signal);
  if (debuggerSessionIdentity(tabId) !== session)
    throw new Error('The original debugger session is no longer attached.');
  if (command.kind === 'dragCancel') {
    await sendDebuggerCommand(tabId, 'Input.cancelDragging', {}, signal);
  } else if (command.kind === 'touchCancel') {
    await sendDebuggerCommand(
      tabId,
      'Input.dispatchTouchEvent',
      { type: 'touchCancel', touchPoints: [] },
      signal,
    );
  } else if (command.kind === 'keyRelease') {
    if (
      !command.key ||
      !command.code ||
      command.key.length > 64 ||
      command.code.length > 64 ||
      !Number.isInteger(command.windowsVirtualKeyCode) ||
      command.windowsVirtualKeyCode < 0 ||
      command.windowsVirtualKeyCode > 255
    )
      throw new Error('Invalid key release metadata.');
    await sendDebuggerCommand(
      tabId,
      'Input.dispatchKeyEvent',
      {
        type: 'keyUp',
        key: command.key,
        code: command.code,
        windowsVirtualKeyCode: command.windowsVirtualKeyCode,
        modifiers: 0,
      },
      signal,
    );
  } else {
    throw new Error('Unsupported input neutralization command.');
  }
}

export async function withDebugger<T>(
  tabId: number,
  fn: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const session = await acquireDebugger(tabId, signal);
  try {
    throwIfCdpCancelled(signal);
    if (debuggerSessionIdentity(tabId) !== session)
      throw new Error('The original debugger session is no longer attached.');
    const result = await fn();
    throwIfCdpCancelled(signal);
    if (debuggerSessionIdentity(tabId) !== session)
      throw new Error('The original debugger session changed during the operation.');
    return result;
  } finally {
    await releaseDebugger(tabId, session);
  }
}
