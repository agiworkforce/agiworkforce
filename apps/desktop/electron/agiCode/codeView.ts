import { WebContentsView, session, type BrowserWindow, type Session } from 'electron';
import {
  AGI_CODE_MIN_SIZE,
  AGI_CODE_SWITCH_KEY,
  type AgiCodeBounds,
  type AgiCodeFailure,
  type AgiCodeState,
} from '@agiworkforce/local-runtime-contract';
import { clampBounds, viewIsGone } from '../browserPane';
import { CHECKS_SPELLING, attachContextMenu } from '../contextMenu';
import { browserAddress } from '../windowPolicy';
import { isPrivatePort } from './privatePort';
import type { AgiCodeServer } from './serverProcess';

export const AGI_CODE_PARTITION = 'persist:agi-code';

/** The page decides when and where the view appears, so a press this soon after may be meant for the page. */
export const SETTLE_MS = 500;
const SIGN_IN_AGAIN_MS = 30_000;

export class AgiCodeRefused extends Error {}

/**
 * What the view may use. Everything else a page can ask for is refused:
 * camera, microphone, notifications, location, devices and screen capture.
 * Copying is the one exception, because the Copy buttons on messages and code
 * need it, and it can only write.
 */
export function mayUseInCodeView(permission: string): boolean {
  return permission === 'clipboard-sanitized-write';
}

export function mayRequestFromCodeView(url: string, origin: string | null): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol === 'data:' || parsed.protocol === 'blob:') return true;
  if (origin === null) return false;
  const allowed = new URL(origin);
  return (
    (parsed.protocol === 'http:' || parsed.protocol === 'ws:') &&
    parsed.host === allowed.host &&
    parsed.username === '' &&
    parsed.password === ''
  );
}

export interface CodeViewDeps {
  server: AgiCodeServer;
  emit: (window: BrowserWindow, state: AgiCodeState) => void;
  openExternally: (url: string) => void;
  now?: () => number;
}

interface CodePane {
  view: WebContentsView;
  window: BrowserWindow;
  /** The page wants it on screen. It is there only once `loaded`. */
  wanted: boolean;
  visible: boolean;
  focusNext: boolean;
  settledAt: number;
  bounds: string;
  app: 'none' | 'opening' | 'loaded';
  /** Counts the attempts to open the app, so an overtaken one changes nothing. */
  opening: number;
  /** False once the server is up but would not take this window. */
  accepted: boolean;
  signedInAt: number;
  thread: string | null;
}

export interface CodeViews {
  show: (window: BrowserWindow, bounds: AgiCodeBounds, focus: boolean) => AgiCodeState;
  hide: (window: BrowserWindow) => AgiCodeState;
  openThread: (window: BrowserWindow, bounds: AgiCodeBounds, threadId: string) => AgiCodeState;
  state: (window: BrowserWindow) => AgiCodeState;
  retry: (window: BrowserWindow) => void;
  refresh: () => void;
  closeAll: () => void;
}

let partition: Session | null = null;

/** The partition the view and the shell's own requests to the server share. */
export function codeSession({
  origin,
  launchedOrigin,
}: Pick<AgiCodeServer, 'origin' | 'launchedOrigin'>): Session {
  if (partition) return partition;
  const created = session.fromPartition(AGI_CODE_PARTITION);
  created.setPermissionRequestHandler((_contents, permission, callback) =>
    callback(mayUseInCodeView(permission)),
  );
  created.setPermissionCheckHandler((_contents, permission) => mayUseInCodeView(permission));
  created.setDevicePermissionHandler(() => false);
  created.setDisplayMediaRequestHandler((_request, callback) => callback({}));
  created.on('will-download', (event) => event.preventDefault());
  created.webRequest.onBeforeRequest((details, callback) => {
    // The shell asks the server it just started for proof of whose it is before that server counts
    // as ready, and names no page. A worker of the view names none either, so neither may go
    // further than that one port.
    const allowed = mayRequestFromCodeView(
      details.url,
      details.webContentsId === undefined ? launchedOrigin() : origin(),
    );
    callback({ cancel: !allowed });
  });
  void created.setProxy({ mode: 'direct' });
  created.setSpellCheckerEnabled(CHECKS_SPELLING);
  partition = created;
  return created;
}

export function createCodeViews(deps: CodeViewDeps): CodeViews {
  const panes = new Map<number, CodePane>();
  const now = deps.now ?? Date.now;
  const { server } = deps;

  const failureOf = (pane: CodePane | undefined): AgiCodeFailure | null =>
    pane && !pane.accepted && server.status() === 'ready' ? 'not-accepted' : server.failure();

  const stateOf = (pane: CodePane | undefined): AgiCodeState => {
    const failure = failureOf(pane);
    return {
      visible: pane?.visible === true,
      status: failure === null ? server.status() : 'failed',
      failure,
    };
  };

  const paneFor = (window: BrowserWindow): CodePane | undefined => {
    const pane = panes.get(window.id);
    if (pane && viewIsGone(pane.view)) {
      panes.delete(window.id);
      return undefined;
    }
    return pane;
  };

  const report = (pane: CodePane): void => {
    if (!pane.window.isDestroyed()) deps.emit(pane.window, stateOf(pane));
  };

  /** Puts the view on screen when the page wants it and there is an app in it, else takes it off. */
  const settle = (pane: CodePane): void => {
    if (viewIsGone(pane.view) || pane.window.isDestroyed()) return;
    const visible = pane.wanted && pane.app === 'loaded';
    if (visible === pane.visible) return;
    pane.visible = visible;
    const contents = pane.view.webContents;
    if (visible) {
      pane.settledAt = now() + SETTLE_MS;
      pane.window.contentView.addChildView(pane.view);
      pane.view.setVisible(true);
      if (pane.focusNext && pane.window.isFocused()) contents.focus();
      pane.focusNext = false;
      return;
    }
    const hadFocus = contents.isFocused();
    pane.view.setVisible(false);
    if (hadFocus) pane.window.webContents.focus();
  };

  const openApp = async (pane: CodePane): Promise<void> => {
    const { thread } = pane;
    pane.thread = null;
    pane.opening += 1;
    const attempt = pane.opening;
    // An app that is already there stays on screen while it moves to another thread.
    if (pane.app === 'none') pane.app = 'opening';
    pane.signedInAt = now();
    settle(pane);
    let loaded = false;
    try {
      await server.signIn();
      const origin = server.origin();
      if (origin === null) return;
      const path =
        thread === null
          ? '/'
          : `/threads/${encodeURIComponent(await server.environmentId())}/${encodeURIComponent(thread)}`;
      if (viewIsGone(pane.view)) return;
      const contents = pane.view.webContents;
      await contents.loadURL(`${origin}${path}`).catch((error: unknown) => {
        // The app moving on by itself while it loads also ends the first load early.
        if (viewIsGone(pane.view) || !contents.getURL().startsWith(`${origin}/`)) throw error;
      });
      loaded = true;
    } catch {
      // The page is told below. What the server printed is kept for "Copy details".
    }
    if (attempt !== pane.opening || server.status() !== 'ready') return;
    pane.accepted = loaded;
    pane.app = loaded ? 'loaded' : 'none';
    settle(pane);
    report(pane);
  };

  const follow = (pane: CodePane): void => {
    if (viewIsGone(pane.view)) return;
    if (server.status() === 'ready') {
      if (pane.app === 'none') void openApp(pane);
    } else {
      pane.app = 'none';
      pane.accepted = true;
    }
    settle(pane);
    report(pane);
  };

  const watch = (pane: CodePane): void => {
    const contents = pane.view.webContents;
    contents.setWindowOpenHandler(({ url }) => {
      if (!mayRequestFromCodeView(url, server.origin())) deps.openExternally(url);
      return { action: 'deny' };
    });
    attachContextMenu(contents, {
      window: pane.window,
      linkAddress: (url) => (isPrivatePort(url) ? null : browserAddress(url)),
      openLink: deps.openExternally,
      origin: () => pane.view.getBounds(),
    });
    const gate = (event: Electron.Event, url: string, isMainFrame: boolean): void => {
      if (url.startsWith(`${server.origin()}/`)) return;
      event.preventDefault();
      if (isMainFrame) deps.openExternally(url);
    };
    contents.on('will-navigate', (event) => gate(event, event.url, event.isMainFrame));
    contents.on('will-frame-navigate', (event) => {
      if (!event.isMainFrame) gate(event, event.url, false);
    });
    contents.on('will-redirect', (event) => gate(event, event.url, event.isMainFrame));
    contents.on('will-attach-webview', (event) => event.preventDefault());
    // The app asks a browser that lost its session to pair. This window can sign in again itself.
    const signInAgain = (url: string): void => {
      if (new URL(url).pathname !== '/pair' || now() - pane.signedInAt < SIGN_IN_AGAIN_MS) return;
      void openApp(pane);
    };
    contents.on('did-navigate', (_event, url) => signInAgain(url));
    contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame) signInAgain(url);
    });
    contents.on('before-mouse-event', (event, mouse) => {
      if (mouse.type !== 'mouseMove' && now() < pane.settledAt) event.preventDefault();
    });
    contents.on('before-input-event', (event, input) => {
      if (input.key === AGI_CODE_SWITCH_KEY) {
        event.preventDefault();
        if (input.type === 'keyDown') pane.window.webContents.focus();
      } else if (now() < pane.settledAt) event.preventDefault();
    });
    contents.on('render-process-gone', (_event, details) => {
      if (details.reason === 'clean-exit') return;
      pane.app = 'none';
      follow(pane);
    });
  };

  const createPane = (window: BrowserWindow): CodePane => {
    const view = new WebContentsView({
      webPreferences: {
        session: codeSession(server),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        spellcheck: CHECKS_SPELLING,
      },
    });
    view.setVisible(false);
    const pane: CodePane = {
      view,
      window,
      wanted: false,
      visible: false,
      focusNext: false,
      settledAt: 0,
      bounds: '',
      app: 'none',
      opening: 0,
      accepted: true,
      signedInAt: 0,
      thread: null,
    };
    panes.set(window.id, pane);
    watch(pane);
    // The page underneath owns the tab. When it goes, the view would cover what replaces it.
    const leave = (): void => {
      pane.wanted = false;
      settle(pane);
    };
    window.webContents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) leave();
    });
    window.webContents.on('render-process-gone', leave);
    window.webContents.on('before-input-event', (event, input) => {
      if (input.key !== AGI_CODE_SWITCH_KEY || !pane.visible || viewIsGone(pane.view)) return;
      event.preventDefault();
      if (input.type === 'keyDown') pane.view.webContents.focus();
    });
    window.once('closed', () => {
      panes.delete(window.id);
      if (!viewIsGone(view)) view.webContents.close();
    });
    return pane;
  };

  const place = (window: BrowserWindow, bounds: AgiCodeBounds, focus: boolean): CodePane => {
    const rectangle = clampBounds(window, bounds);
    if (Math.min(rectangle.width, rectangle.height) < AGI_CODE_MIN_SIZE) {
      const shown = paneFor(window);
      if (shown) {
        shown.wanted = false;
        settle(shown);
      }
      throw new AgiCodeRefused('There is not enough room here to show AGI Code.');
    }
    const pane = paneFor(window) ?? createPane(window);
    const key = JSON.stringify(rectangle);
    if (pane.bounds !== key) {
      pane.settledAt = now() + SETTLE_MS;
      pane.bounds = key;
      pane.view.setBounds(rectangle);
    }
    pane.wanted = true;
    pane.focusNext = focus;
    if (server.status() === 'stopped') void server.start();
    return pane;
  };

  return {
    show(window, bounds, focus) {
      const pane = place(window, bounds, focus);
      if (server.status() === 'ready' && pane.app === 'none' && pane.accepted) void openApp(pane);
      settle(pane);
      return stateOf(pane);
    },

    hide(window) {
      const pane = paneFor(window);
      if (pane) {
        pane.wanted = false;
        settle(pane);
      }
      return stateOf(pane);
    },

    openThread(window, bounds, threadId) {
      const pane = place(window, bounds, true);
      pane.thread = threadId;
      if (server.status() === 'ready') void openApp(pane);
      return stateOf(pane);
    },

    state: (window) => stateOf(paneFor(window)),

    retry(window) {
      const pane = paneFor(window);
      if (server.status() !== 'ready') void server.start();
      else if (pane) {
        pane.accepted = true;
        void openApp(pane);
      }
    },

    refresh() {
      for (const pane of panes.values()) follow(pane);
    },

    closeAll() {
      for (const pane of panes.values()) {
        pane.wanted = false;
        settle(pane);
        if (!pane.window.isDestroyed()) pane.window.contentView.removeChildView(pane.view);
        if (!viewIsGone(pane.view)) pane.view.webContents.close();
        pane.accepted = true;
        report(pane);
      }
      panes.clear();
    },
  };
}
