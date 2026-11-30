import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  WAKE_INTERVAL_MS,
  createAgentComputerController,
  type AgentComputerApi,
  type ComputerView,
  type ConnectRfb,
  type ServerContinuation,
} from '../lib/agent-computer-controller';

const PERSON_PASSWORD_PREFIX = 'FullPw';
const VIEW_PASSWORD_PREFIX = 'ViewPw';

function view(holder: 'agent' | 'person', password: string, epoch = 1): ComputerView {
  return {
    control: { holder, epoch },
    stream: {
      websocketUrl: 'wss://6080-sbx.example.test/websockify',
      password,
      viewOnly: holder !== 'person',
    },
  };
}

// One counter for the whole file, so no two streams in it can share a password by accident.
let serial = 0;

function setup(
  initial: 'agent' | 'person' = 'agent',
  continuation: ServerContinuation = 'started',
) {
  const calls: string[] = [];
  const api: AgentComputerApi = {
    open: vi.fn(async () => {
      serial += 1;
      calls.push('open');
      return view(
        initial,
        `${initial === 'person' ? PERSON_PASSWORD_PREFIX : VIEW_PASSWORD_PREFIX}Open${serial}`,
      );
    }),
    take: vi.fn(async () => {
      serial += 1;
      calls.push('take');
      return view('person', `${PERSON_PASSWORD_PREFIX}Take${serial}`, 2);
    }),
    giveBack: vi.fn(async () => {
      serial += 1;
      calls.push('return');
      return { ...view('agent', `${VIEW_PASSWORD_PREFIX}Return${serial}`, 3), continuation };
    }),
    wake: vi.fn(async () => {
      calls.push('wake');
    }),
  };
  const connections: {
    password: string;
    viewOnly: boolean;
    disconnect: ReturnType<typeof vi.fn>;
  }[] = [];
  const connect: ConnectRfb = vi.fn(async (_target, options) => {
    const disconnect = vi.fn();
    connections.push({ password: options.password, viewOnly: options.viewOnly, disconnect });
    return { disconnect, focus: vi.fn() };
  });
  const controller = createAgentComputerController({ api, connect });
  const target = document.createElement('div');
  return { api, connect, connections, controller, target, calls };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Return control', () => {
  it('releases the lock, and the page reports that the server resumed the run', async () => {
    const { controller, target, calls } = setup();
    await controller.open(target);
    await controller.take();
    await controller.giveBack();
    expect(calls).toEqual(['open', 'take', 'return']);
    expect(controller.getState().holder).toBe('agent');
    expect(controller.getState().continuation).toBe('sent');
  });

  it.each([
    ['resuming', 'sent'],
    ['not-started', 'needs-message'],
    ['none', 'idle'],
  ] as const)('shows what the server did: %s', async (outcome, shown) => {
    const { controller, target } = setup('agent', outcome);
    await controller.open(target);
    await controller.take();
    await controller.giveBack();
    expect(controller.getState().continuation).toBe(shown);
  });

  it('reconnects view-only with the password the return response carries', async () => {
    const { controller, target, connections, api } = setup();
    await controller.open(target);
    await controller.take();
    await controller.giveBack();
    const returned = await vi.mocked(api.giveBack).mock.results[0]!.value;
    expect(connections.at(-1)).toMatchObject({
      password: returned.stream.password,
      viewOnly: true,
    });
    expect(connections[0]?.disconnect).toHaveBeenCalled();
  });

  it('reports no resumed run when the release fails, and says so', async () => {
    const { controller, target, api } = setup();
    await controller.open(target);
    await controller.take();
    vi.mocked(api.giveBack).mockRejectedValueOnce(new Error('offline'));
    await controller.giveBack();
    expect(controller.getState().holder).toBe('person');
    expect(controller.getState().error).toMatch(/could not hand control back/i);
    expect(controller.getState().continuation).toBe('idle');
  });
});

describe('closing the view', () => {
  it('releases control, which is what makes the server resume the run, when the person holds it', async () => {
    const { controller, target, calls } = setup();
    await controller.open(target);
    await controller.take();
    await controller.close();
    expect(calls).toEqual(['open', 'take', 'return']);
    expect(controller.getState().continuation).toBe('sent');
  });

  it('sends nothing when the agent holds control, so no in-flight step is discarded', async () => {
    const { controller, target, api } = setup();
    await controller.open(target);
    await controller.close();
    expect(api.giveBack).not.toHaveBeenCalled();
  });

  it('releases once however many times it is closed', async () => {
    const { controller, target, api } = setup();
    await controller.open(target);
    await controller.take();
    await Promise.all([controller.close(), controller.close()]);
    controller.closeOnPageHide();
    expect(api.giveBack).toHaveBeenCalledTimes(1);
  });

  it('releases from a page hide in the same tick, with a request that outlives the page', async () => {
    const { controller, target, api } = setup();
    await controller.open(target);
    await controller.take();
    controller.closeOnPageHide();
    expect(api.giveBack).toHaveBeenCalledWith({ keepalive: true });
  });

  it('releases a take-over that finished opening after the view was closed', async () => {
    const { controller, target, api } = setup('person');
    const opening = controller.open(target);
    const closing = controller.close();
    await Promise.all([opening, closing]);
    await controller.close();
    expect(api.giveBack).toHaveBeenCalledTimes(1);
  });
});

describe('closing while a take over or a return is on the wire', () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  it('gives back a take over that finished after the view closed, and never keeps the home awake', async () => {
    const { controller, target, api } = setup();
    await controller.open(target);
    const taking = deferred<ComputerView>();
    vi.mocked(api.take).mockReturnValueOnce(taking.promise);
    const take = controller.take();
    const closing = controller.close();
    await vi.advanceTimersByTimeAsync(0);
    taking.resolve(view('person', 'LatePw23', 2));
    await Promise.all([take, closing]);
    expect(api.giveBack).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(WAKE_INTERVAL_MS * 2);
    expect(api.wake).not.toHaveBeenCalled();
  });

  it('does not return or resume twice when closed during a return', async () => {
    const { controller, target, api } = setup();
    await controller.open(target);
    await controller.take();
    const returning = deferred<ComputerView>();
    vi.mocked(api.giveBack).mockReturnValueOnce(returning.promise);
    const giveBack = controller.giveBack();
    const closing = controller.close();
    await vi.advanceTimersByTimeAsync(0);
    returning.resolve(view('agent', 'LateView23', 3));
    await Promise.all([giveBack, closing]);
    expect(api.giveBack).toHaveBeenCalledTimes(1);
  });
});

describe('view passwords', () => {
  it('make a new password for every open and use none from an earlier one', async () => {
    const first = setup();
    await first.controller.open(first.target);
    await first.controller.close();
    const second = setup();
    await second.controller.open(second.target);
    await second.controller.open(second.target);
    const passwords = [...first.connections, ...second.connections].map((c) => c.password);
    expect(new Set(passwords).size).toBe(3);
    expect(second.api.open).toHaveBeenCalledTimes(2);
  });

  it('is never persisted: not in storage, the address, the log or the state', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const logs = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'info'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'debug'),
    ];
    const pushState = vi.spyOn(window.history, 'pushState');
    const replaceState = vi.spyOn(window.history, 'replaceState');
    const { controller, target, connections } = setup();
    await controller.open(target);
    await controller.take();
    vi.advanceTimersByTime(WAKE_INTERVAL_MS * 2);
    await controller.giveBack();
    await controller.close();

    const passwords = connections.map((c) => c.password);
    expect(passwords.length).toBeGreaterThanOrEqual(3);
    expect(setItem).not.toHaveBeenCalled();
    expect(pushState).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
    const everything = JSON.stringify([
      controller.getState(),
      window.location.href,
      window.localStorage.length,
      window.sessionStorage.length,
      logs.map((log) => log.mock.calls),
    ]);
    for (const password of passwords) expect(everything).not.toContain(password);
  });
});

describe('keeping the home awake while the person holds control', () => {
  it('sends wake on a timer while the person holds control and stops on return', async () => {
    const { controller, target, api } = setup();
    await controller.open(target);
    await vi.advanceTimersByTimeAsync(WAKE_INTERVAL_MS * 3);
    expect(api.wake).not.toHaveBeenCalled();

    await controller.take();
    await vi.advanceTimersByTimeAsync(WAKE_INTERVAL_MS * 2);
    expect(api.wake).toHaveBeenCalledTimes(2);

    await controller.giveBack();
    await vi.advanceTimersByTimeAsync(WAKE_INTERVAL_MS * 3);
    expect(api.wake).toHaveBeenCalledTimes(2);
  });

  it('wakes inside the five idle minutes that pause the home', () => {
    expect(WAKE_INTERVAL_MS).toBeLessThan(5 * 60_000);
  });

  it('keeps waking after a failed wake and tells the person', async () => {
    const { controller, target, api } = setup();
    await controller.open(target);
    await controller.take();
    vi.mocked(api.wake).mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(WAKE_INTERVAL_MS);
    expect(controller.getState().warning).toMatch(/may pause/i);
    await vi.advanceTimersByTimeAsync(WAKE_INTERVAL_MS);
    expect(api.wake).toHaveBeenCalledTimes(2);
    expect(controller.getState().warning).toBeUndefined();
  });

  it('wakes when the person already held control as the view opened', async () => {
    const { controller, target, api } = setup('person');
    await controller.open(target);
    await vi.advanceTimersByTimeAsync(WAKE_INTERVAL_MS);
    expect(api.wake).toHaveBeenCalledTimes(1);
  });
});

describe('dropped connections', () => {
  it('shows a dropped connection and reconnects with a new password on request', async () => {
    const { controller, target, api, connect } = setup();
    await controller.open(target);
    const options = vi.mocked(connect).mock.calls[0]![1];
    options.onDisconnect();
    expect(controller.getState().connected).toBe(false);
    expect(controller.getState().error).toMatch(/connection/i);
    await controller.open(target);
    expect(api.open).toHaveBeenCalledTimes(2);
    expect(controller.getState().connected).toBe(true);
  });

  it('ignores the disconnect of a connection it replaced itself', async () => {
    const { controller, target, connect } = setup();
    await controller.open(target);
    const first = vi.mocked(connect).mock.calls[0]![1];
    await controller.take();
    first.onDisconnect();
    expect(controller.getState().error).toBeUndefined();
    expect(controller.getState().connected).toBe(true);
  });
});
