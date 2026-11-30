export type ComputerHolder = 'agent' | 'person';

export interface ComputerStream {
  websocketUrl: string;
  password: string;
  viewOnly: boolean;
}

/**
 * What the server did about the run that waits for control to come back, when
 * a response follows a return. `started` and `resuming` mean the agent is
 * carrying on; `not-started` means it is not and the person must write to it.
 */
export type ServerContinuation = 'none' | 'started' | 'resuming' | 'not-started';

export interface ComputerView {
  control: { holder: ComputerHolder; epoch: number };
  stream: ComputerStream;
  continuation?: ServerContinuation;
}

export interface AgentComputerApi {
  open(): Promise<ComputerView>;
  take(): Promise<ComputerView>;
  giveBack(options?: { keepalive?: boolean }): Promise<ComputerView>;
  wake(): Promise<void>;
}

export interface RfbConnection {
  disconnect(): void;
  focus(): void;
}

export interface RfbConnectOptions {
  url: string;
  password: string;
  viewOnly: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}

export type ConnectRfb = (
  target: HTMLElement,
  options: RfbConnectOptions,
) => Promise<RfbConnection> | RfbConnection;

export type ContinuationState = 'idle' | 'sent' | 'needs-message';

export interface AgentComputerState {
  phase: 'idle' | 'opening' | 'live' | 'error';
  holder: ComputerHolder;
  viewOnly: boolean;
  connected: boolean;
  busy: boolean;
  continuation: ContinuationState;
  error?: string;
  warning?: string;
}

export interface AgentComputerControllerDeps {
  api: AgentComputerApi;
  connect: ConnectRfb;
}

/**
 * The home pauses after five idle minutes, and the request that releases a
 * closing page reuses the headers of the last wake, whose sign-in token is
 * short-lived: every 30 seconds keeps both fresh and survives missed beats.
 */
export const WAKE_INTERVAL_MS = 30_000;

const IDLE_STATE: AgentComputerState = {
  phase: 'idle',
  holder: 'agent',
  viewOnly: true,
  connected: false,
  busy: false,
  continuation: 'idle',
};

export const COMPUTER_MESSAGES = {
  openFailed: 'The cloud computer could not be opened. Try again.',
  takeFailed: 'Could not take over the computer. Try again.',
  returnFailed: 'Could not hand control back. You still have control. Try again.',
  dropped: 'The connection to the computer dropped.',
  wakeFailed: 'Keeping the computer awake failed, so it may pause soon.',
} as const;

function reasonOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * The live view of one agent's cloud computer, without a framework. The VNC
 * password of each stream lives only in the call that connects with it: it is
 * never put in state, storage, the address or a log, and every open, take and
 * return asks the server for a new one.
 *
 * Whoever leaves while the person holds control gives it back. The server then
 * starts the turn that carries on, once, whether control came back by Return,
 * by closing the view or by closing the tab; the page only reports what the
 * server answered. A view the agent holds is left alone: handing back control
 * the person never took would move the epoch and discard the agent's step.
 */
export function createAgentComputerController(deps: AgentComputerControllerDeps) {
  const { api, connect } = deps;
  let state: AgentComputerState = IDLE_STATE;
  const listeners = new Set<() => void>();
  let target: HTMLElement | null = null;
  let connection: RfbConnection | null = null;
  let connectionId = 0;
  let wakeTimer: ReturnType<typeof setInterval> | null = null;
  let opening: Promise<void> | null = null;
  let pending: Promise<void> | null = null;
  let closed = false;
  let closing: Promise<void> | null = null;
  let released = false;

  const set = (patch: Partial<AgentComputerState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const clear = (key: 'error' | 'warning') => {
    if (state[key] === undefined) return;
    const { [key]: _dropped, ...rest } = state;
    state = rest;
    for (const listener of listeners) listener();
  };

  const stopWaking = () => {
    if (wakeTimer !== null) clearInterval(wakeTimer);
    wakeTimer = null;
  };

  const startWaking = () => {
    if (wakeTimer !== null) return;
    wakeTimer = setInterval(() => {
      api.wake().then(
        () => clear('warning'),
        () => set({ warning: COMPUTER_MESSAGES.wakeFailed }),
      );
    }, WAKE_INTERVAL_MS);
  };

  const dropConnection = () => {
    connectionId += 1;
    const old = connection;
    connection = null;
    old?.disconnect();
  };

  const attach = async (next: ComputerView): Promise<void> => {
    if (!target) return;
    dropConnection();
    const id = connectionId;
    const { stream } = next;
    const opened = await connect(target, {
      url: stream.websocketUrl,
      password: stream.password,
      viewOnly: stream.viewOnly,
      onConnect: () => {
        if (id === connectionId) set({ connected: true });
      },
      onDisconnect: () => {
        if (id !== connectionId) return;
        set({ connected: false, error: COMPUTER_MESSAGES.dropped });
      },
    });
    if (id !== connectionId || closed) {
      opened.disconnect();
      return;
    }
    connection = opened;
    if (!stream.viewOnly) opened.focus();
    clear('error');
    set({ connected: true });
  };

  const adopt = async (next: ComputerView): Promise<void> => {
    set({ holder: next.control.holder, viewOnly: next.stream.viewOnly, phase: 'live' });
    if (closed) return;
    if (next.control.holder === 'person') startWaking();
    else stopWaking();
    await attach(next);
  };

  const report = (outcome: ServerContinuation | undefined): void => {
    if (outcome === 'started' || outcome === 'resuming') set({ continuation: 'sent' });
    else if (outcome === 'not-started') set({ continuation: 'needs-message' });
  };

  const open = (element: HTMLElement): Promise<void> => {
    target = element;
    const run = (async () => {
      set({ phase: 'opening', busy: true });
      clear('error');
      try {
        const next = await api.open();
        if (closed) {
          set({ holder: next.control.holder });
          return;
        }
        await adopt(next);
      } catch (error) {
        if (!closed) {
          set({
            phase: 'error',
            connected: false,
            error: reasonOf(error, COMPUTER_MESSAGES.openFailed),
          });
        }
      } finally {
        set({ busy: false });
      }
    })();
    opening = run;
    return run;
  };

  const takeNow = async (): Promise<void> => {
    set({ busy: true });
    clear('error');
    try {
      await adopt(await api.take());
      set({ continuation: 'idle' });
    } catch (error) {
      set({ error: reasonOf(error, COMPUTER_MESSAGES.takeFailed) });
    } finally {
      set({ busy: false });
    }
  };

  const giveBackNow = async (): Promise<void> => {
    set({ busy: true });
    clear('error');
    let next: ComputerView;
    try {
      next = await api.giveBack();
    } catch {
      set({ busy: false, error: COMPUTER_MESSAGES.returnFailed });
      return;
    }
    report(next.continuation);
    try {
      await adopt(next);
    } catch (error) {
      set({ error: reasonOf(error, COMPUTER_MESSAGES.openFailed) });
    } finally {
      set({ busy: false });
    }
  };

  const track = (run: () => Promise<void>): Promise<void> => {
    const started = run();
    pending = started;
    return started;
  };

  const take = (): Promise<void> => {
    if (state.busy || state.holder === 'person') return Promise.resolve();
    return track(takeNow);
  };

  const giveBack = (): Promise<void> => {
    if (state.busy || state.holder !== 'person') return Promise.resolve();
    return track(giveBackNow);
  };

  /**
   * Leaving waits for an open, a take or a return that is still on the wire:
   * what it decides is who holds control, and so whether to give it back.
   */
  const leave = async (): Promise<void> => {
    dropConnection();
    await Promise.all([opening, pending].map((work) => work?.catch(() => undefined)));
    stopWaking();
    if (state.holder !== 'person' || released) return;
    released = true;
    try {
      report((await api.giveBack()).continuation);
    } catch {
      set({ error: COMPUTER_MESSAGES.returnFailed });
      return;
    }
    set({ holder: 'agent', viewOnly: true });
  };

  return {
    getState: (): AgentComputerState => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open,
    take,
    giveBack,
    /** The view is going away (the component unmounted): give control back. */
    close(): Promise<void> {
      closed = true;
      closing ??= leave();
      return closing;
    },
    /**
     * The page is going away: nothing awaited here can finish, so the release
     * is sent in this tick and survives the page. The server starts the
     * continuation when it receives it.
     */
    closeOnPageHide(): void {
      if (released || closing) return;
      closed = true;
      stopWaking();
      dropConnection();
      if (state.holder !== 'person') return;
      released = true;
      closing = api.giveBack({ keepalive: true }).then(
        () => undefined,
        () => undefined,
      );
    },
  };
}

export type AgentComputerController = ReturnType<typeof createAgentComputerController>;
