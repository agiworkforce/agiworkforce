import { BrowserWindow, screen, type WebPreferences } from 'electron';
import {
  ACCOUNT_COVERED_ATTRIBUTE,
  type QuickWriteLayout,
  type QuickWriteMode,
  type QuickWritePanelRequest,
} from '@agiworkforce/local-runtime-contract';
import {
  ELECTRON_IPC_CHANNELS,
  QUICK_WRITE_PANEL_ARGUMENT,
} from '../../src/lib/tauri-electron/bridgeContract';
import { CLOUD_APP_ORIGIN, REMOTE_SESSION_PARTITION } from '../config';
import { applyRemoteWindowPolicy } from '../windowPolicy';

export const QUICK_WRITE_PATH = '/quick-ask/write';
const LAYOUTS: Record<QuickWriteLayout, { width: number; height: number }> = {
  bar: { width: 440, height: 72 },
  field: { width: 560, height: 132 },
  card: { width: 560, height: 380 },
};
const BOTTOM_GAP = 96;
const ABORTED_LOAD_ERROR = -3;
const PAGE_LOST = [
  'Quick Write stopped',
  'Its page could not be loaded. Check your connection, then try again.',
] as const;
const SIGN_IN_FIRST = [
  'Sign in to use Quick Write',
  'Open the app and sign in, then try again.',
] as const;
/** How long macOS takes to make the window under a hidden panel the key window again. */
const KEYBOARD_RETURN_MS = 120;
/** A page that failed is tried again at the next press, but not while it is still loading. */
const LOAD_PATIENCE_MS = 15_000;
const COVERED_SCRIPT = `document.documentElement.hasAttribute(${JSON.stringify(ACCOUNT_COVERED_ATTRIBUTE)})`;

export type PanelBridge = Pick<WebPreferences, 'preload' | 'additionalArguments'>;

/**
 * Where the panel sits: low and centred on the display under the pointer,
 * clear of the field the person is writing in, which is usually higher up.
 */
export function panelBounds(
  layout: QuickWriteLayout,
  workArea: { x: number; y: number; width: number; height: number },
): { x: number; y: number; width: number; height: number } {
  const size = LAYOUTS[layout];
  const width = Math.min(size.width, workArea.width);
  const height = Math.min(size.height, workArea.height);
  return {
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + Math.max(0, workArea.height - height - BOTTOM_GAP)),
    width,
    height,
  };
}

export function isQuickWriteUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.origin === new URL(CLOUD_APP_ORIGIN).origin && parsed.pathname === QUICK_WRITE_PATH
    );
  } catch {
    return false;
  }
}

export interface QuickWritePanelDeps {
  bridge: PanelBridge;
  notify(title: string, body: string): void;
  /** The page went away. Answers whether a press was open, which is over now. */
  onLost(): boolean;
}

/**
 * The one window Quick Write shows. It is loaded once and kept hidden, because
 * a page that starts loading when the key goes down misses the first words.
 *
 * It takes the keyboard only for the typing field and the answer card. While a
 * person talks it never does, so the app they are writing in stays the one
 * with the cursor.
 */
export function createQuickWritePanel(deps: QuickWritePanelDeps) {
  let win: BrowserWindow | null = null;
  let ready = false;
  let loadingSince = 0;
  let signedOut = false;
  let layout: QuickWriteLayout = 'bar';
  let waiting: QuickWritePanelRequest[] = [];

  const load = (target: BrowserWindow) => {
    ready = false;
    signedOut = false;
    loadingSince = Date.now();
    void target.loadURL(`${CLOUD_APP_ORIGIN}${QUICK_WRITE_PATH}`).catch(() => undefined);
  };

  const lost = () => {
    ready = false;
    loadingSince = 0;
    waiting = [];
    if (!deps.onLost()) return;
    const [title, body] = signedOut ? SIGN_IN_FIRST : PAGE_LOST;
    deps.notify(title, body);
  };

  const needsSignIn = () => {
    signedOut = true;
    lost();
  };

  const create = (): BrowserWindow => {
    const made = new BrowserWindow({
      ...LAYOUTS.bar,
      show: false,
      frame: false,
      focusable: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: true,
      ...(process.platform === 'darwin'
        ? { type: 'panel' as const, vibrancy: 'hud' as const, roundedCorners: true }
        : {}),
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        partition: REMOTE_SESSION_PARTITION,
        // It works while hidden behind nothing: a press can come at any time.
        backgroundThrottling: false,
        ...deps.bridge,
        additionalArguments: [
          ...(deps.bridge.additionalArguments ?? []),
          QUICK_WRITE_PANEL_ARGUMENT,
        ],
      },
    });
    made.setAlwaysOnTop(true, 'floating');
    made.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    applyRemoteWindowPolicy(made, {
      onSignInRequired: () => {
        needsSignIn();
        return true;
      },
      // Nothing in the panel leads to another page.
      onProductPage: () => undefined,
    });
    made.webContents.on('will-navigate', (event, url) => {
      if (!isQuickWriteUrl(url)) event.preventDefault();
    });
    // The server sends a signed-out person to the sign-in page, which has no
    // place in a panel this size.
    made.webContents.on('did-navigate', (_event, url) => {
      if (!isQuickWriteUrl(url)) needsSignIn();
    });
    made.webContents.on('did-fail-load', (_event, code, _description, _url, isMainFrame) => {
      if (isMainFrame && code !== ABORTED_LOAD_ERROR) lost();
    });
    made.webContents.on('render-process-gone', lost);
    made.on('closed', () => {
      if (win !== made) return;
      win = null;
      lost();
    });
    load(made);
    return made;
  };

  const place = (target: BrowserWindow) => {
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    target.setBounds(panelBounds(layout, display.workArea));
  };

  const setLayout = (next: QuickWriteLayout) => {
    if (!win) return;
    const hadKeys = layout !== 'bar';
    const takesKeys = next !== 'bar';
    layout = next;
    // Only hiding it makes macOS give the keyboard back to the window beneath.
    if (hadKeys && !takesKeys) win.hide();
    win.setFocusable(takesKeys);
    place(win);
    if (takesKeys) {
      win.show();
      win.focus();
      win.webContents.focus();
    } else win.showInactive();
  };

  return {
    contentsId(): number | null {
      return win?.webContents.id ?? null;
    },

    warmUp(): void {
      win ??= create();
    },

    open(mode: QuickWriteMode): boolean {
      win ??= create();
      if (signedOut) {
        deps.notify(...SIGN_IN_FIRST);
        load(win);
        return false;
      }
      if (!ready && Date.now() - loadingSince > LOAD_PATIENCE_MS) load(win);
      waiting = [];
      setLayout(mode === 'type' ? 'field' : 'bar');
      return true;
    },

    /** Requests made while the page is still loading reach it when it is ready. */
    ask(request: QuickWritePanelRequest): void {
      if (!win) return;
      if (ready) win.webContents.send(ELECTRON_IPC_CHANNELS.quickWriteRequest, request);
      else waiting.push(request);
    },

    setReady(): void {
      if (!win) return;
      ready = true;
      signedOut = false;
      for (const request of waiting.splice(0)) {
        win.webContents.send(ELECTRON_IPC_CHANNELS.quickWriteRequest, request);
      }
    },

    setLayout,

    hasKeyboard(): boolean {
      return win !== null && layout !== 'bar' && win.isVisible();
    },

    async release(): Promise<void> {
      if (!win || layout === 'bar') return;
      win.hide();
      layout = 'bar';
      win.setFocusable(false);
      await new Promise((resolve) => setTimeout(resolve, KEYBOARD_RETURN_MS));
    },

    hide(): void {
      waiting = [];
      if (win && !win.isDestroyed() && win.isVisible()) win.hide();
    },

    /** Whether the inactivity limit hides the account. A page that cannot answer shows no cover. */
    async accountIsCovered(): Promise<boolean> {
      if (!win || !ready) return false;
      const covered: unknown = await win.webContents
        .executeJavaScript(COVERED_SCRIPT, true)
        .catch(() => false);
      return covered === true;
    },

    /** Whether the page has a signed-in person behind it, or is still finding out. */
    belongsToSomeone(): boolean {
      return !signedOut;
    },

    /** After the account changed, the page belongs to someone else. */
    reload(): void {
      if (win) load(win);
    },

    destroy(): void {
      const closing = win;
      win = null;
      ready = false;
      waiting = [];
      if (closing && !closing.isDestroyed()) closing.destroy();
    },
  };
}

export type QuickWritePanel = ReturnType<typeof createQuickWritePanel>;
