import type { HostNotifyRequest, HostShell } from '@agiworkforce/local-runtime-contract';

export type {
  DesktopDeepLink,
  DesktopDeepLinkTarget,
  HostBridge,
  HostNotifyRequest,
  HostShell,
} from '@agiworkforce/local-runtime-contract';
export {
  DESKTOP_DEEP_LINK_SCHEME,
  DESKTOP_DEEP_LINK_TARGETS,
  desktopDeepLink,
  getHostBridge,
  parseDesktopDeepLink,
} from '@agiworkforce/local-runtime-contract';

export type ElectronNotifyRequest = HostNotifyRequest;

/**
 * What the preload answers `shell` with. A hosted page reads it to decide
 * whether this shell has a Local mode; AGI Cloud is Electron and has none.
 */
export const ELECTRON_HOST_SHELL: HostShell = 'electron';

/** Passed only to the Quick Write window, whose bridge alone can hand back text. */
export const QUICK_WRITE_PANEL_ARGUMENT = '--agi-quick-write-panel';

export const ELECTRON_IPC_CHANNELS = {
  invokeRuntime: 'agi:desktop-runtime',
  openExternal: 'agi:open-external',
  notify: 'agi:notify',
  deepLink: 'agi:deep-link',
  voiceHotkey: 'agi:voice-hotkey',
  voiceHeard: 'agi:voice-heard',
  hostCommand: 'agi:host-command',
  terminalState: 'agi:terminal-state',
  sideChatState: 'agi:side-chat-state',
  paneState: 'agi:pane-state',
  runningTurns: 'agi:running-turns',
  hostPreferences: 'agi:host-preferences',
  checkUpdate: 'agi:check-update',
  pendingUpdate: 'agi:pending-update',
  workspaceDrop: 'agi:workspace-drop',
  rendererTheme: 'agi:renderer-theme',
  openUpdateInstaller: 'agi:open-update-installer',
  restartToUpdate: 'agi:restart-to-update',
  quickWriteSettings: 'agi:quick-write-settings',
  quickWritePanel: 'agi:quick-write-panel',
  quickWriteSignal: 'agi:quick-write-signal',
  quickWriteRequest: 'agi:quick-write-request',
} as const;
