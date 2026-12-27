import { EventEmitter } from 'node:events';
import type { BrowserWindow } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AGI_CODE_FRAME_CHANNELS } from '@agiworkforce/local-runtime-contract';
import { shellTokens } from '../../__tests__/shellTokenGlobals';
import type { AgiCodeServer } from '../serverProcess';

const ORIGIN = 'http://127.0.0.1:52011';
const BOUNDS = { x: 0, y: 0, width: 1200, height: 800 };
const NO_KEYS = { control: false, meta: false, alt: false, shift: false, code: '' };
const MOD = process.platform === 'darwin' ? 'meta' : 'control';

class Contents extends EventEmitter {
  url = '';
  mainFrame = { url: '' };
  asked = new Map<string, (event: unknown, value?: unknown) => unknown>();
  ipc = {
    handle: (channel: string, answer: (event: unknown) => unknown) =>
      void this.asked.set(channel, answer),
    on: (channel: string, answer: (event: unknown) => unknown) =>
      void this.asked.set(channel, answer),
  };
  send = vi.fn();
  setZoomLevel = vi.fn();
  setIgnoreMenuShortcuts = vi.fn();
  sendInputEvent = vi.fn();
  focus = vi.fn();
  close = vi.fn();
  isFocused = () => false;
  isDestroyed = () => false;
  getURL = () => this.url;
  getZoomFactor = () => 1;
  setWindowOpenHandler = vi.fn();
  loadURL = async (url: string) => {
    this.url = url;
    this.mainFrame.url = url;
    this.emit('did-navigate', {}, url);
  };
}

const electron = vi.hoisted(() => ({
  views: [] as Array<{ webContents: unknown; options: unknown; background: string }>,
}));
vi.mock('electron', () => ({
  WebContentsView: class {
    webContents = new Contents();
    background = '';
    constructor(readonly options: unknown) {
      electron.views.push(this);
    }
    setVisible = vi.fn();
    setBounds = vi.fn();
    setBackgroundColor = (color: string) => void (this.background = color);
  },
  app: {},
  session: {
    fromPartition: () =>
      new Proxy({ webRequest: { onBeforeRequest: () => undefined } } as Record<string, unknown>, {
        get: (target, name) => target[name as string] ?? (async () => undefined),
      }),
  },
}));
const { SETTLE_MS, createCodeViews } = await import('../codeView');

class Window extends EventEmitter {
  id = 1;
  fullScreen = false;
  webContents = Object.assign(new Contents(), { url: 'https://agiworkforce.com/code' });
  contentView = { addChildView: vi.fn(), removeChildView: vi.fn() };
  isDestroyed = () => false;
  isFocused = () => true;
  isFullScreen = () => this.fullScreen;
  getContentBounds = () => BOUNDS;
}

const look = { dark: true, zoomLevel: 0 };
const deps = {
  server: {
    status: () => 'ready',
    failure: () => null,
    origin: () => ORIGIN,
    launchedOrigin: () => ORIGIN,
    signIn: async () => undefined,
    environmentId: async () => 'env-1',
  } as unknown as AgiCodeServer,
  emit: vi.fn(),
  openExternally: vi.fn(),
  look: () => look,
  ask: vi.fn(),
  runShortcut: vi.fn(),
  onFrontChange: vi.fn(),
  now: () => clock,
};
let clock = 0;

async function opened(bounds = BOUNDS) {
  const views = createCodeViews(deps);
  const window = new Window();
  views.show(window as unknown as BrowserWindow, bounds, true);
  await vi.waitFor(() => expect(views.inFront(window as unknown as BrowserWindow)).toBe(true));
  clock += SETTLE_MS;
  const view = electron.views.at(-1)!;
  const contents = view.webContents as Contents;
  const press = (input: object) => {
    const event = { preventDefault: vi.fn() };
    contents.emit('before-input-event', event, { type: 'keyDown', ...NO_KEYS, ...input });
    return event.preventDefault;
  };
  return {
    views,
    window,
    browserWindow: window as unknown as BrowserWindow,
    view,
    contents,
    press,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(look, { dark: true, zoomLevel: 0 });
});

describe('the Code view and its window', () => {
  it('gets one preload of its own, never the one of the app page', async () => {
    const { view } = await opened();
    const { webPreferences } = view.options as {
      webPreferences: { preload: string; sandbox: boolean; contextIsolation: boolean };
    };
    expect(webPreferences.preload).toMatch(/agi-code-preload\.cjs$/);
    expect(webPreferences).toMatchObject({
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    });
  });

  it('has the zoom and the ground of the app from the start, and follows both', async () => {
    Object.assign(look, { zoomLevel: 2 });
    const { views, view, contents } = await opened();
    expect(contents.setZoomLevel).toHaveBeenLastCalledWith(2);
    expect(view.background).toBe(shellTokens.pageBackgroundDark);

    Object.assign(look, { dark: false, zoomLevel: -1 });
    views.followLook();
    expect(contents.setZoomLevel).toHaveBeenLastCalledWith(-1);
    expect(view.background).toBe(shellTokens.pageBackgroundLight);
    expect(contents.send).toHaveBeenLastCalledWith(
      AGI_CODE_FRAME_CHANNELS.changed,
      expect.objectContaining({ theme: 'light', zoom: 0.8333 }),
    );
  });

  it('gives a second window the zoom that was set before it opened', async () => {
    const first = await opened();
    Object.assign(look, { zoomLevel: 1 });
    first.views.followLook();
    const second = Object.assign(new Window(), { id: 2 });
    first.views.show(second as unknown as BrowserWindow, BOUNDS, true);
    await vi.waitFor(() =>
      expect((electron.views.at(-1)!.webContents as Contents).setZoomLevel).toHaveBeenCalledWith(1),
    );
  });

  it('is told when full screen starts and as soon as it ends, once each', async () => {
    const { window, contents } = await opened();
    contents.send.mockClear();
    window.fullScreen = true;
    window.emit('enter-full-screen');
    window.emit('enter-full-screen');
    window.fullScreen = false;
    window.emit('leave-full-screen');
    expect(contents.send.mock.calls.map(([, frame]) => frame.fullScreen)).toEqual([true, false]);
  });

  it('is told nothing while it shows another address', async () => {
    const { views, contents } = await opened();
    contents.send.mockClear();
    contents.url = 'https://example.com/';
    look.dark = false;
    views.followLook();
    expect(contents.send).not.toHaveBeenCalled();
  });
});

describe('what the Code view asks', () => {
  const ask = (contents: Contents, place: unknown, senderFrame: unknown = contents.mainFrame) =>
    contents.asked.get(AGI_CODE_FRAME_CHANNELS.ask)!({ senderFrame }, place);

  it('reaches the app for its home and the settings', async () => {
    const { contents, window } = await opened();
    ask(contents, 'home');
    ask(contents, 'settings');
    expect(deps.ask.mock.calls).toEqual([
      [window, 'home'],
      [window, 'settings'],
    ]);
  });

  it('is dropped for anything else, from a frame inside it, from another address, and while hidden', async () => {
    const { contents, views, browserWindow } = await opened();
    for (const place of ['quit', '/chat', null, { place: 'home' }]) ask(contents, place);
    ask(contents, 'home', { url: `${ORIGIN}/frame` });
    ask(contents, 'home', null);
    contents.mainFrame.url = `${ORIGIN}0/`;
    ask(contents, 'home');
    contents.mainFrame.url = `${ORIGIN}/`;
    views.hide(browserWindow);
    ask(contents, 'home');
    expect(deps.ask).not.toHaveBeenCalled();
  });

  it('gets the frame only on its own page', async () => {
    const { contents } = await opened();
    const read = contents.asked.get(AGI_CODE_FRAME_CHANNELS.read)!;
    expect(read({ senderFrame: contents.mainFrame })).toMatchObject({ theme: 'dark', zoom: 1 });
    expect(() => read({ senderFrame: { url: `${ORIGIN}/` } })).toThrow();
    contents.mainFrame.url = 'https://example.com/';
    expect(() => read({ senderFrame: contents.mainFrame })).toThrow();
  });
});

describe('the chords while the Code view is in front', () => {
  it('keeps the menu away from a chord that is AGI Code’s, and lets the page have it', async () => {
    const { contents, press } = await opened();
    expect(press({ key: 't', [MOD]: true })).not.toHaveBeenCalled();
    expect(contents.setIgnoreMenuShortcuts).toHaveBeenLastCalledWith(true);
    press({ key: 'w', [MOD]: true });
    expect(contents.setIgnoreMenuShortcuts).toHaveBeenLastCalledWith(false);
    press({ key: 'c', [MOD]: true });
    expect(contents.setIgnoreMenuShortcuts).toHaveBeenLastCalledWith(false);
    expect(deps.runShortcut).not.toHaveBeenCalled();
  });

  it('runs a chord that is the app’s once, and hides it from the page', async () => {
    const { press, window } = await opened();
    const chord = { key: 'N', shift: true, [MOD]: true };
    expect(press(chord)).toHaveBeenCalledOnce();
    press({ ...chord, type: 'keyUp' });
    expect(deps.runShortcut.mock.calls).toEqual([[window, 'host-new-window']]);
  });

  it('presses a chord in the view for a menu item, and leaves the item to the app when hidden', async () => {
    const { views, contents, browserWindow } = await opened();
    expect(views.press(browserWindow, 'CommandOrControl+N')).toBe(true);
    expect(contents.focus).toHaveBeenCalled();
    expect(contents.sendInputEvent.mock.calls.map(([event]) => event.type)).toEqual([
      'keyDown',
      'keyUp',
    ]);
    views.hide(browserWindow);
    expect(views.press(browserWindow, 'CommandOrControl+N')).toBe(false);
  });

  it('gives F6 to AGI Code when the view is the whole window, else to the app around it', async () => {
    const whole = await opened();
    expect(whole.press({ key: 'F6' })).not.toHaveBeenCalled();
    expect(whole.window.webContents.focus).not.toHaveBeenCalled();
    const part = await opened({ ...BOUNDS, y: 60, height: 740 });
    expect(part.press({ key: 'F6' })).toHaveBeenCalled();
    expect(part.window.webContents.focus).toHaveBeenCalled();
  });
});

describe('where the Code view opens', () => {
  it('goes to the settings of AGI Code when the app asks for them', async () => {
    const { views, contents, browserWindow } = await opened();
    views.open(browserWindow, BOUNDS, { kind: 'settings' });
    await vi.waitFor(() => expect(contents.url).toBe(`${ORIGIN}/settings`));
    views.open(browserWindow, BOUNDS, { kind: 'thread', id: 'thread:1' });
    await vi.waitFor(() => expect(contents.url).toBe(`${ORIGIN}/threads/env-1/thread%3A1`));
  });
});
