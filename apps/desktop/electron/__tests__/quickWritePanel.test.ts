import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCOUNT_COVERED_ATTRIBUTE,
  type QuickWritePanelRequest,
} from '@agiworkforce/local-runtime-contract';
import { ELECTRON_IPC_CHANNELS } from '../../src/lib/tauri-electron/bridgeContract';
import { CLOUD_APP_ORIGIN } from '../config';

type Listener = (...args: unknown[]) => void;

const shell = vi.hoisted(() => ({
  windows: [] as unknown[],
  signInRequired: null as null | (() => void),
}));

class FakeWindow {
  visible = false;
  focusable = false;
  destroyed = false;
  bounds: unknown = null;
  readonly loaded: string[] = [];
  readonly sent: unknown[] = [];
  private readonly own = new Map<string, Listener>();
  private readonly page = new Map<string, Listener>();
  readonly webContents = {
    id: 11,
    on: (event: string, listener: Listener) => this.page.set(event, listener),
    send: (channel: string, request: unknown) => {
      if (channel === ELECTRON_IPC_CHANNELS.quickWriteRequest) this.sent.push(request);
    },
    focus: vi.fn(),
    executeJavaScript: vi.fn(async (_script: string): Promise<unknown> => undefined),
  };
  constructor(readonly options: { webPreferences: { additionalArguments: string[] } }) {
    shell.windows.push(this);
  }
  on = (event: string, listener: Listener) => this.own.set(event, listener);
  loadURL = async (url: string) => void this.loaded.push(url);
  setAlwaysOnTop = vi.fn();
  setVisibleOnAllWorkspaces = vi.fn();
  setBounds = (bounds: unknown) => (this.bounds = bounds);
  setFocusable = (value: boolean) => (this.focusable = value);
  show = () => (this.visible = true);
  showInactive = () => (this.visible = true);
  hide = vi.fn(() => (this.visible = false));
  focus = vi.fn();
  isVisible = () => this.visible;
  isDestroyed = () => this.destroyed;
  destroy = () => {
    this.destroyed = true;
    this.own.get('closed')?.();
  };
  /** Something happened to the page the window shows. */
  happens(event: string, ...args: unknown[]): void {
    this.page.get(event)?.({ preventDefault: vi.fn() }, ...args);
  }
}

vi.mock('electron', () => ({
  BrowserWindow: class {
    constructor(options: ConstructorParameters<typeof FakeWindow>[0]) {
      return new FakeWindow(options);
    }
  },
  screen: {
    getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    getDisplayNearestPoint: () => ({ workArea: { x: 100, y: 50, width: 1000, height: 800 } }),
  },
}));
vi.mock('../windowPolicy', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  applyRemoteWindowPolicy: (_window: unknown, handlers: { onSignInRequired: () => void }) => {
    shell.signInRequired = handlers.onSignInRequired;
  },
}));

const { QUICK_WRITE_PATH, createQuickWritePanel, isQuickWriteUrl, panelBounds } =
  await import('../quickWrite/panel');

const deps = {
  bridge: { additionalArguments: ['--agi-app'] },
  notify: vi.fn(),
  onLost: vi.fn(() => true),
};
const SIGN_IN = CLOUD_APP_ORIGIN + '/sign-in';
const begin: QuickWritePanelRequest = {
  kind: 'begin',
  id: 1,
  mode: 'dictate',
  handsFree: false,
  appName: 'Notes',
  cleanUp: true,
  showWords: true,
  words: [],
  engine: 'auto',
};
const finish: QuickWritePanelRequest = { kind: 'finish', id: 1 };

function warm() {
  const panel = createQuickWritePanel(deps);
  panel.warmUp();
  return { panel, window: shell.windows.at(-1) as FakeWindow };
}

beforeEach(() => {
  deps.onLost.mockReturnValue(true);
  vi.useFakeTimers();
  vi.clearAllMocks();
  shell.windows.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('requests for the page', () => {
  it('wait in order until it is ready, then go straight through', () => {
    const { panel, window } = warm();
    expect(panel.open('dictate')).toBe(true);
    panel.ask(begin);
    panel.ask(finish);
    expect(window.sent).toEqual([]);
    panel.setReady();
    expect(window.sent).toEqual([begin, finish]);
    panel.setReady();
    expect(window.sent).toHaveLength(2);
    panel.ask({ kind: 'cancel', id: 1 });
    expect(window.sent).toHaveLength(3);
  });

  it('are dropped with the press they belong to', () => {
    const { panel, window } = warm();
    panel.open('dictate');
    panel.ask(begin);
    panel.hide();
    panel.setReady();
    expect(window.sent).toEqual([]);
  });

  it('wait again while a page that went away is loaded again', () => {
    const { panel, window } = warm();
    panel.setReady();
    window.happens('render-process-gone');
    expect(deps.onLost).toHaveBeenCalledOnce();
    expect(window.loaded).toHaveLength(1);
    panel.open('dictate');
    expect(window.loaded).toHaveLength(2);
    panel.ask(begin);
    expect(window.sent).toEqual([]);
  });

  it('do not restart a page that is still loading, until it took too long', () => {
    const { panel, window } = warm();
    panel.open('dictate');
    expect(window.loaded).toHaveLength(1);
    vi.advanceTimersByTime(15_001);
    panel.open('dictate');
    expect(window.loaded).toHaveLength(2);
  });

  it('are given up when the page fails to load, but not when a load is replaced', () => {
    const { window } = warm();
    window.happens('did-fail-load', -3, 'aborted', '', true);
    window.happens('did-fail-load', -105, 'a frame', '', false);
    expect(deps.onLost).not.toHaveBeenCalled();
    window.happens('did-fail-load', -105, 'offline', '', true);
    expect(deps.onLost).toHaveBeenCalledOnce();
  });
});

describe('an account the inactivity limit hides', () => {
  it('is known from the mark on the page', async () => {
    const { panel, window } = warm();
    panel.setReady();
    window.webContents.executeJavaScript.mockImplementation(async (script) =>
      script.includes(ACCOUNT_COVERED_ATTRIBUTE),
    );
    expect(await panel.accountIsCovered()).toBe(true);
  });

  it('counts as shown when no page is there to ask, or it cannot answer', async () => {
    const { panel, window } = warm();
    expect(await panel.accountIsCovered()).toBe(false);
    expect(window.webContents.executeJavaScript).not.toHaveBeenCalled();
    panel.setReady();
    window.webContents.executeJavaScript.mockRejectedValue(new Error('gone'));
    expect(await panel.accountIsCovered()).toBe(false);
  });
});

describe('a person who is signed out', () => {
  it('is told so when the sign-in page answers a press, which ends', () => {
    const { panel, window } = warm();
    panel.open('dictate');
    panel.ask(begin);
    window.happens('did-navigate', SIGN_IN);
    expect(deps.onLost).toHaveBeenCalledOnce();
    expect(deps.notify).toHaveBeenCalledExactlyOnceWith(
      'Sign in to use Quick Write',
      expect.any(String),
    );
    panel.setReady();
    expect(window.sent).toEqual([]);
  });

  it('is told so when a press is sent to sign in before its page could load', () => {
    const { panel, window } = warm();
    panel.open('dictate');
    panel.ask(begin);
    shell.signInRequired?.();
    // The redirect is stopped, so the page only reports a load that was given up.
    window.happens('did-fail-load', -3, 'aborted', '', true);
    expect(deps.onLost).toHaveBeenCalledOnce();
    expect(deps.notify).toHaveBeenCalledExactlyOnceWith(
      'Sign in to use Quick Write',
      expect.any(String),
    );
    panel.setReady();
    expect(window.sent).toEqual([]);
  });

  it('is told so when a page that was ready loses its sign-in during a press', () => {
    const { panel, window } = warm();
    panel.setReady();
    panel.open('dictate');
    panel.ask(begin);
    expect(window.sent).toEqual([begin]);
    window.happens('did-navigate', SIGN_IN);
    expect(deps.notify).toHaveBeenCalledExactlyOnceWith(
      'Sign in to use Quick Write',
      expect.any(String),
    );
  });

  it('is not bothered when nobody pressed anything', () => {
    deps.onLost.mockReturnValue(false);
    const { panel, window } = warm();
    window.happens('did-navigate', SIGN_IN);
    expect(deps.notify).not.toHaveBeenCalled();
    expect(panel.belongsToSomeone()).toBe(false);
  });

  it('starts nothing at the next press, which tries the page again', () => {
    deps.onLost.mockReturnValue(false);
    const { panel, window } = warm();
    shell.signInRequired?.();
    expect(panel.open('dictate')).toBe(false);
    expect(deps.notify).toHaveBeenCalledOnce();
    expect(window.visible).toBe(false);
    expect(window.loaded).toHaveLength(2);
    window.happens('did-navigate', CLOUD_APP_ORIGIN + QUICK_WRITE_PATH);
    panel.setReady();
    expect(panel.open('dictate')).toBe(true);
    expect(panel.belongsToSomeone()).toBe(true);
  });
});

describe('the keyboard', () => {
  it('stays with the app under it while a person talks', () => {
    const { panel, window } = warm();
    expect(panel.hasKeyboard()).toBe(false);
    panel.open('dictate');
    expect(window.visible).toBe(true);
    expect(window.focusable).toBe(false);
    expect(window.focus).not.toHaveBeenCalled();
    expect(panel.hasKeyboard()).toBe(false);
  });

  it('is with the typing field and the card only while they show', () => {
    const { panel, window } = warm();
    panel.open('type');
    expect(window.focus).toHaveBeenCalledOnce();
    expect(panel.hasKeyboard()).toBe(true);
    panel.hide();
    expect(panel.hasKeyboard()).toBe(false);
    panel.open('dictate');
    expect(panel.hasKeyboard()).toBe(false);
    panel.setLayout('card');
    expect(panel.hasKeyboard()).toBe(true);
    window.hide.mockClear();
    panel.setLayout('bar');
    expect(panel.hasKeyboard()).toBe(false);
    // Hiding it is what makes macOS give the keyboard back.
    expect(window.hide).toHaveBeenCalledOnce();
    expect(window.visible).toBe(true);
  });

  it('is given back before text is typed, and at once when the panel never had it', async () => {
    const { panel, window } = warm();
    panel.open('type');
    let back = false;
    const released = panel.release().then(() => (back = true));
    expect(window.visible).toBe(false);
    expect(window.focusable).toBe(false);
    await vi.advanceTimersByTimeAsync(119);
    expect(back).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await released;

    panel.open('dictate');
    await panel.release();
    expect(window.visible).toBe(true);
  });
});

describe('the window', () => {
  it('is made once, marked as the panel, and gone when it is turned off', () => {
    const { panel, window } = warm();
    panel.warmUp();
    panel.open('dictate');
    expect(shell.windows).toHaveLength(1);
    expect(window.options.webPreferences.additionalArguments).toEqual([
      '--agi-app',
      '--agi-quick-write-panel',
    ]);
    expect(panel.contentsId()).toBe(11);
    panel.destroy();
    expect(window.destroyed).toBe(true);
    expect(deps.onLost).not.toHaveBeenCalled();
    expect(panel.contentsId()).toBeNull();
    expect(panel.hasKeyboard()).toBe(false);
  });

  it('sits low in the middle of the display and never outside it', () => {
    const area = { x: 100, y: 50, width: 1000, height: 800 };
    expect(panelBounds('bar', area)).toEqual({ x: 380, y: 682, width: 440, height: 72 });
    const small = { x: 0, y: 0, width: 300, height: 200 };
    expect(panelBounds('card', small)).toEqual({ x: 0, y: 0, width: 300, height: 200 });
  });

  it('shows its own page and nothing else', () => {
    expect(isQuickWriteUrl(CLOUD_APP_ORIGIN + QUICK_WRITE_PATH + '?a=1')).toBe(true);
    expect(isQuickWriteUrl(SIGN_IN)).toBe(false);
    expect(isQuickWriteUrl('https://evil.example' + QUICK_WRITE_PATH)).toBe(false);
    expect(isQuickWriteUrl('nonsense')).toBe(false);
  });
});
