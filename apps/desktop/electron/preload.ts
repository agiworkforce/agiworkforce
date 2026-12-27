/**
 * Sandboxed preload exposing `window.agiHost`, the only surface the hosted
 * page has beyond the DOM: the `HostBridge` contract.
 */
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import {
  DESKTOP_RUNTIME_EVENT_CHANNEL,
  DEFAULT_HOST_ZOOM_FACTOR,
  HOST_FULL_SCREEN_CHANNELS,
  HOST_NAVIGATION_CHANNELS,
  HOST_ZOOM_CHANNELS,
  NO_HOST_NAVIGATION,
  isHostCommand,
  isHostNavigationState,
  isHostZoomFactor,
  type DesktopRuntimeEvent,
  type DesktopRuntimeResponse,
  type HostBridge,
  type HostCommand,
  type HostFullScreen,
  type HostNavigation,
  type HostNavigationDirection,
  type HostNavigationState,
  type HostPane,
  type HostPaneState,
  type HostRunningTurns,
  type HostPreferences,
  type HostPreferencesState,
  type HostQuickWritePanel,
  type HostQuickWriteSettings,
  type HostRestartOutcome,
  type HostZoom,
  type QuickWritePanelRequest,
} from '@agiworkforce/local-runtime-contract';
import {
  ELECTRON_HOST_SHELL,
  ELECTRON_IPC_CHANNELS,
  QUICK_WRITE_PANEL_ARGUMENT,
  type ElectronNotifyRequest,
} from '../src/lib/tauri-electron/bridgeContract';

function argValue(prefix: string): string {
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : '';
}

/**
 * A link that opened the app arrives when the page loads, often before the
 * page has hydrated and subscribed. Delivered then, it was dropped and the app
 * opened on its home page instead of the chat or session the link named, so
 * links wait here for the first subscriber.
 */
const MAX_PENDING_DEEP_LINKS = 8;
const pendingDeepLinks: string[] = [];
const deepLinkListeners = new Set<(url: string) => void>();
ipcRenderer.on(ELECTRON_IPC_CHANNELS.deepLink, (_event: unknown, url: unknown) => {
  if (typeof url !== 'string') return;
  if (deepLinkListeners.size === 0) {
    pendingDeepLinks.push(url);
    if (pendingDeepLinks.length > MAX_PENDING_DEEP_LINKS) pendingDeepLinks.shift();
    return;
  }
  for (const listener of deepLinkListeners) listener(url);
});

const navigation: HostNavigation = {
  async read(): Promise<HostNavigationState> {
    const state: unknown = await ipcRenderer.invoke(HOST_NAVIGATION_CHANNELS.read);
    return isHostNavigationState(state) ? state : NO_HOST_NAVIGATION;
  },

  async go(direction: HostNavigationDirection): Promise<void> {
    await ipcRenderer.invoke(HOST_NAVIGATION_CHANNELS.go, direction);
  },

  onChange(callback: (state: HostNavigationState) => void): () => void {
    const listener = (_event: unknown, state: unknown) => {
      if (isHostNavigationState(state)) {
        callback({ canGoBack: state.canGoBack, canGoForward: state.canGoForward });
      }
    };
    ipcRenderer.on(HOST_NAVIGATION_CHANNELS.changed, listener);
    return () => {
      ipcRenderer.removeListener(HOST_NAVIGATION_CHANNELS.changed, listener);
    };
  },
};

const zoom: HostZoom = {
  async read(): Promise<number> {
    const factor: unknown = await ipcRenderer.invoke(HOST_ZOOM_CHANNELS.read);
    return isHostZoomFactor(factor) ? factor : DEFAULT_HOST_ZOOM_FACTOR;
  },

  onChange(callback: (factor: number) => void): () => void {
    const listener = (_event: unknown, factor: unknown) => {
      if (isHostZoomFactor(factor)) callback(factor);
    };
    ipcRenderer.on(HOST_ZOOM_CHANNELS.changed, listener);
    return () => {
      ipcRenderer.removeListener(HOST_ZOOM_CHANNELS.changed, listener);
    };
  },
};

function askQuickWrite<T>(method: string, argument?: unknown): Promise<T> {
  return ipcRenderer.invoke(
    ELECTRON_IPC_CHANNELS.quickWriteSettings,
    method,
    argument,
  ) as Promise<T>;
}

const quickWrite: HostQuickWriteSettings = {
  status: (language) => askQuickWrite('status', language),
  applications: () => askQuickWrite('applications'),
  builtInExclusions: () => askQuickWrite('builtInExclusions'),
  history: () => askQuickWrite('history'),
  deleteRecord: (id) => askQuickWrite('deleteRecord', id),
  clearHistory: () => askQuickWrite('clearHistory'),
  exportHistory: () => askQuickWrite('exportHistory'),
  installDeviceSpeech: (language) => askQuickWrite('installDeviceSpeech', language),
};

function askPanel<T>(method: string, id: number, argument?: unknown): Promise<T> {
  return ipcRenderer.invoke(
    ELECTRON_IPC_CHANNELS.quickWritePanel,
    method,
    id,
    argument,
  ) as Promise<T>;
}

function signalPanel(signal: string, id?: number, argument?: unknown): void {
  ipcRenderer.send(ELECTRON_IPC_CHANNELS.quickWriteSignal, signal, id, argument);
}

const quickWritePanel: HostQuickWritePanel = {
  onRequest(callback: (request: QuickWritePanelRequest) => void): () => void {
    const listener = (_event: unknown, request: unknown) =>
      callback(request as QuickWritePanelRequest);
    ipcRenderer.on(ELECTRON_IPC_CHANNELS.quickWriteRequest, listener);
    return () => {
      ipcRenderer.removeListener(ELECTRON_IPC_CHANNELS.quickWriteRequest, listener);
    };
  },
  ready: () => signalPanel('ready'),
  setLayout: (id, layout) => signalPanel('layout', id, layout),
  setPhase: (id, phase) => signalPanel('phase', id, phase),
  close: (id) => signalPanel('close', id),
  sendAudio: (id, samples) => signalPanel('audio', id, samples),
  deviceSpeech: (language) => askPanel('deviceSpeech', 0, language),
  startSpeech: (id, language) => askPanel('startSpeech', id, language),
  finishSpeech: (id) => askPanel('finishSpeech', id),
  context: (id) => askPanel('context', id),
  readWindow: (id) => askPanel('readWindow', id),
  insert: (id, result) => askPanel('insert', id, result),
  copy: (id, result) => askPanel('copy', id, result),
};

const fullScreen: HostFullScreen = {
  async read(): Promise<boolean> {
    return (await ipcRenderer.invoke(HOST_FULL_SCREEN_CHANNELS.read)) === true;
  },

  onChange(callback: (fullScreen: boolean) => void): () => void {
    const listener = (_event: unknown, next: unknown) => {
      if (typeof next === 'boolean') callback(next);
    };
    ipcRenderer.on(HOST_FULL_SCREEN_CHANNELS.changed, listener);
    return () => {
      ipcRenderer.removeListener(HOST_FULL_SCREEN_CHANNELS.changed, listener);
    };
  },
};

const hostBridge: HostBridge = {
  platform: `electron-${process.platform}`,
  shell: ELECTRON_HOST_SHELL,
  appVersion: argValue('--agi-app-version='),
  browserSignIn: { cancellation: true },
  deviceSteps: { rejoin: true },
  navigation,
  zoom,
  fullScreen,

  async invokeRuntime<T>(command: string, args?: Record<string, unknown>) {
    return (await ipcRenderer.invoke(
      ELECTRON_IPC_CHANNELS.invokeRuntime,
      command,
      args,
    )) as DesktopRuntimeResponse<T>;
  },

  onDeepLink(callback: (url: string) => void): () => void {
    deepLinkListeners.add(callback);
    for (const url of pendingDeepLinks.splice(0)) callback(url);
    return () => {
      deepLinkListeners.delete(callback);
    };
  },

  onVoiceHotkey(callback: () => void): () => void {
    const listener = () => {
      ipcRenderer.send(ELECTRON_IPC_CHANNELS.voiceHeard);
      callback();
    };
    ipcRenderer.on(ELECTRON_IPC_CHANNELS.voiceHotkey, listener);
    return () => {
      ipcRenderer.removeListener(ELECTRON_IPC_CHANNELS.voiceHotkey, listener);
    };
  },

  setTerminalState(state: { available: boolean; open: boolean }): void {
    ipcRenderer.send(ELECTRON_IPC_CHANNELS.terminalState, state);
  },

  setSideChatState(state: { available: boolean; open: boolean }): void {
    ipcRenderer.send(ELECTRON_IPC_CHANNELS.sideChatState, state);
  },

  setPaneState(pane: HostPane, state: HostPaneState): void {
    ipcRenderer.send(ELECTRON_IPC_CHANNELS.paneState, pane, state);
  },

  setRunningTurns(turns: HostRunningTurns): void {
    ipcRenderer.send(ELECTRON_IPC_CHANNELS.runningTurns, turns);
  },

  onHostCommand(callback: (command: HostCommand) => void): () => void {
    const listener = (_event: unknown, command: unknown) => {
      if (isHostCommand(command)) callback(command);
    };
    ipcRenderer.on(ELECTRON_IPC_CHANNELS.hostCommand, listener);
    return () => {
      ipcRenderer.removeListener(ELECTRON_IPC_CHANNELS.hostCommand, listener);
    };
  },

  onRuntimeEvent(callback: (event: DesktopRuntimeEvent) => void): () => void {
    const listener = (_event: unknown, payload: unknown) => {
      if (payload && typeof payload === 'object' && 'kind' in payload) {
        callback(payload as DesktopRuntimeEvent);
      }
    };
    ipcRenderer.on(DESKTOP_RUNTIME_EVENT_CHANNEL, listener);
    let subscribed = true;
    void Promise.resolve(ipcRenderer.invoke(ELECTRON_IPC_CHANNELS.pendingUpdate))
      .then((pending: unknown) => {
        if (!subscribed || !pending || typeof pending !== 'object') return;
        const version = (pending as { version?: unknown }).version;
        if (typeof version === 'string') callback({ kind: 'update-ready', version });
      })
      .catch(() => undefined);
    return () => {
      subscribed = false;
      ipcRenderer.removeListener(DESKTOP_RUNTIME_EVENT_CHANNEL, listener);
    };
  },

  async readPreferences(): Promise<HostPreferencesState> {
    return (await ipcRenderer.invoke(
      ELECTRON_IPC_CHANNELS.hostPreferences,
      null,
    )) as HostPreferencesState;
  },

  async writePreferences(patch: Partial<HostPreferences>): Promise<HostPreferencesState> {
    return (await ipcRenderer.invoke(
      ELECTRON_IPC_CHANNELS.hostPreferences,
      patch,
    )) as HostPreferencesState;
  },

  async openExternal(url: string): Promise<void> {
    await ipcRenderer.invoke(ELECTRON_IPC_CHANNELS.openExternal, url);
  },

  async notify(request: ElectronNotifyRequest): Promise<void> {
    await ipcRenderer.invoke(ELECTRON_IPC_CHANNELS.notify, request);
  },

  async checkForUpdate() {
    return ipcRenderer.invoke(ELECTRON_IPC_CHANNELS.checkUpdate);
  },

  async openUpdateInstaller(): Promise<void> {
    await ipcRenderer.invoke(ELECTRON_IPC_CHANNELS.openUpdateInstaller);
  },

  async restartToUpdate(): Promise<HostRestartOutcome> {
    return (await ipcRenderer.invoke(ELECTRON_IPC_CHANNELS.restartToUpdate)) as HostRestartOutcome;
  },

  ...(process.platform === 'darwin' ? { quickWrite } : {}),
  ...(process.argv.includes(QUICK_WRITE_PANEL_ARGUMENT) ? { quickWritePanel } : {}),
};

/**
 * Exposed on every document. A sandboxed preload runs before the document, so
 * there is no origin to read here; `isTrustedSender` in `main.ts` is the gate.
 */
contextBridge.exposeInMainWorld('agiHost', hostBridge);

/**
 * A directory has no bytes for the DOM to hand over, so its path goes to the
 * main process for a workspace grant. Files fall through to the page. Only a
 * drop the person made counts: one a page's script dispatched is not a choice
 * of folder by anyone.
 */
window.addEventListener('drop', (event) => {
  if (!event.isTrusted) return;
  const dropped = Array.from((event as DragEvent).dataTransfer?.files ?? []);
  if (dropped.length === 0) return;
  const paths = dropped.map((file) => webUtils.getPathForFile(file)).filter((path) => path !== '');
  if (paths.length === 0) return;
  void ipcRenderer.invoke(ELECTRON_IPC_CHANNELS.workspaceDrop, paths);
});

function watchThemePreference(): void {
  if (window.top !== window || location.origin !== argValue('--agi-app-origin=')) return;
  const root = document.documentElement;
  let reported: string | undefined;
  const report = () => {
    const preference =
      root.getAttribute('data-theme-preference') ?? root.getAttribute('data-theme');
    if (preference !== 'system' && preference !== 'light' && preference !== 'dark') return;
    if (preference === reported) return;
    reported = preference;
    void ipcRenderer.invoke(ELECTRON_IPC_CHANNELS.rendererTheme, preference).catch(() => undefined);
  };
  report();
  new MutationObserver(report).observe(root, {
    attributes: true,
    attributeFilter: ['data-theme-preference', 'data-theme'],
  });
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', watchThemePreference, { once: true });
} else {
  watchThemePreference();
}
