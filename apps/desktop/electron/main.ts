import {
  noteLocalRoutineEvent,
  startLocalRoutines,
  stopLocalRoutines,
} from './runtime/localRoutineService';
import {
  BrowserWindow,
  Menu,
  Notification,
  app,
  clipboard,
  desktopCapturer,
  dialog,
  ipcMain,
  nativeImage,
  nativeTheme,
  net,
  powerMonitor,
  powerSaveBlocker,
  screen,
  session,
  shell,
  systemPreferences,
  type WebContents,
} from 'electron';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  LOCAL_CODE_SESSION_ACTIVITY_PATH,
  type LocalCodeSessionActivity,
} from '@agiworkforce/cloud-contracts';
import { CLOUD_CODE_PAGE_ROUTE, REMOTE_CODE_LIMITS, PRODUCT_NAMES } from '@agiworkforce/types';
import {
  checkDesktopCloudUpdate,
  desktopCloudInstallerDownloadUrl,
  desktopUpdatePrompt,
  type DesktopCloudMacArchitecture,
  type DesktopCloudUpdateAvailability,
  type DesktopUpdatePrompt,
} from './desktopCloudUpdate';
import { planOpenConversationInNewWindow, publicConversationUrl } from './conversationWindow';
import {
  autoUpdateDownloadFailed,
  autoUpdateState,
  autoUpdateSupported,
  autoUpdateWaiting,
  checkForAutoUpdate,
  downloadedUpdate,
  installDownloadedUpdate,
  startAutoUpdate,
} from './desktopAutoUpdate';
import {
  ELECTRON_IPC_CHANNELS,
  type ElectronNotifyRequest,
} from '../src/lib/tauri-electron/bridgeContract';
import {
  NO_HOST_SHORTCUT,
  DESKTOP_RUNTIME_CHANNEL,
  DESKTOP_RUNTIME_EVENT_CHANNEL,
  HOST_NAVIGATION_CHANNELS,
  AGI_CODE_COMMAND_CHORDS,
  HOST_FULL_SCREEN_CHANNELS,
  HOST_MENU_SHORTCUTS,
  HOST_ZOOM_CHANNELS,
  isHostNavigationDirection,
  type BrowserPairRequestPrompt,
  effectiveAgentNotifications,
  type HostAgentNotificationPreferences,
  localSessionPath,
  type AgiCodeAsk,
  type BrowserPairingState,
  type HostCommand,
  type HostPane,
  isHostPane,
  readHostRunningTurns,
  type HostPreferences,
  type HostPreferencesState,
  type HostRestartOutcome,
  type HostUpdateAvailability,
  MAX_WORKTREE_BRANCH_PREFIX_LENGTH,
  isAutoArchiveIdleDays,
  normalizeTerminalPreferences,
  clashingQuickWriteModes,
  normalizeQuickWritePreferences,
  isWorktreeBranchPrefix,
} from '@agiworkforce/local-runtime-contract';
import {
  BrowserBridgeError,
  pairingState,
  startBrowserBridge,
  stopBrowserBridge,
} from './browser/bridgeServer';
import {
  dispatch as dispatchDesktopRuntime,
  noteDeveloperSessionEvent as noteDispatcherSessionEvent,
  runBrowserCommand,
  windowAnswersUserInput,
} from './runtime/dispatcher';
import { endAllDeviceSteps } from './runtime/deviceStepRuns';
import {
  activeShellRunCount,
  cancelAllShellRuns,
  configureShellRuns,
  endShellRunsOfAccount,
} from './runtime/shellService';
import {
  answerDeveloperApproval,
  applyWorktreesRootChange,
  configureDeveloperSessions,
  interruptDeveloperTurn,
  agentProgramEnvironment,
  killAllDeveloperRuntimes,
  readDeveloperSession,
  readPendingApproval,
  resolveBinaryPath,
  syncMachineAccount,
} from './runtime/developerSessionService';
import {
  configureRemoteControl,
  phoneWatchesSession,
  relayDeveloperSessionEvent,
  remoteControlActive,
  remoteControlState,
  stopRemoteControl,
} from './remote/remoteControlService';
import { getRoot, listRoots } from './runtime/workspaceStore';
import { configureCommandVersions } from './runtime/commandVersions';
import { configurePreviousVersions } from './runtime/filesystemService';
import { configureBrowserPane } from './browserPane';
import {
  agiCodeAvailable,
  agiCodeIsInFront,
  agiCodeIsRunning,
  agiCodeRunningTurns,
  configureAgiCode,
  followLookInAgiCode,
  haltAgiCode,
  killAgiCodeNow,
  pressInAgiCode,
  stopAgiCode,
} from './agiCode';
import { agentAllowedIn, agentConsentAt } from './runtime/agentAccess';
import { openOpenSourceNotices, openSourceNoticesPath } from './openSourceNoticesFile';
import { NOT_THIS_APP, shownValue, visibleInDialog } from './runtime/dialogText';
import {
  createNativeNotification,
  showNativeMessage,
  showNativeMessageSync,
} from './runtime/nativeSurface';
import { askNativeQuestion, NOT_ASKED_MESSAGES } from './runtime/nativeQuestions';
import { getPermissionState } from './runtime/permissionManager';
import {
  approveDeviceCode,
  onShellIdentityReported,
  postAsShellAccount,
  readShellIdentity,
} from './shellIdentity';
import { createCodeSessionActivity } from '@agiworkforce/utils/remote-control';
import {
  noteDeveloperSessionEvent as noteBackgroundSessionEvent,
  spawnTrackedDeveloperRuntime,
} from './runtime/backgroundActivity';
import {
  computerUsePhase,
  computerUseStatus,
  configureComputerUse,
  handBackComputerUse,
  closeScreenToAgents,
  holdScreenWhileAsking,
  lendScreen,
  shutDownComputerUse,
  stopComputerUse,
  takeOverComputerUse,
} from './runtime/computerUseSession';
import {
  createAgentNotifier,
  type AgentActivity,
  type NotificationLike,
  type NotificationOptionsLike,
} from './agentNotifications';
import {
  deliverableDeepLinks,
  enqueueDeepLink,
  freshDeepLinks,
  loadDeepLinkQueue,
  mergeDeepLinkQueues,
  saveDeepLinkQueue,
  type DeepLinkReceiver,
  type QueuedDeepLink,
} from './deepLinkQueue';
import {
  GUARD_CONFIRM_INDEX,
  quitPrompt,
  revokeComputerUsePrompt,
  stopAgentsPrompt,
  type GuardPrompt,
  type LiveWork,
} from './quitGuard';
import { followDownloadChoice } from './appDownloads';
import { HOSTED_STOP_WAIT_MS, createHostedTurns } from './hostedTurns';
import { stopReport, type StopOutcome } from './stopReport';
import { installAppMenu, installDockMenu } from './appMenu';
import {
  browserSignInState,
  cancelBrowserSignIn,
  readBrowserSignInLink,
  startBrowserSignIn,
} from './browserSignIn';
import { createSignInScreens } from './signInScreen';
import { approvedRootFor, readLocalThreadLink, type LocalThreadLink } from './localThreadLink';
import { configureDevicePrompts } from './runtime/devicePrompts';
import { watchLeftCommands } from './runtime/leftCommands';
import { closeWorkRecord, openWorkRecord } from './runtime/workRecord';
import { desktopDiagnostics, recordDesktopEvent } from './runtime/desktopTelemetryService';
import {
  planRendererRecovery,
  RENDERER_UNRESPONSIVE_GRACE_MS,
  resumeUrlAfterFault,
  type RendererFault,
  type RendererGoneReason,
} from './runtime/rendererRecovery';
import {
  LOAD_TIMED_OUT_ERROR,
  crashScreen,
  offlineScreen,
  retryUrlAfterFailedLoad,
  serviceUnavailableScreen,
  shellScreenUrl,
  type ShellScreen,
} from './shellScreens';
import { installAboutPanel } from './aboutPanel';
import { applicationsFolderStore, offerMoveToApplications } from './applicationsFolder';
import { guardFirstLoad } from './firstLoadGuard';
import { showLoadingOverlay } from './loadingOverlay';
import { createScreenRetry } from './screenRetry';
import { networkIsLowData } from './networkCost';
import { hideWindow, shouldHideOnClose } from './windowLifecycle';
import { isLaunchAtLoginEnabled, setLaunchAtLogin, syncLaunchAtLogin } from './launchAtLogin';
import { CLOUD_APP_ORIGIN, DEEP_LINK_SCHEME, REMOTE_SESSION_PARTITION } from './config';
import {
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  SHORTCUT_LABELS,
  SHORTCUT_KEYS,
  ZOOM_LEVEL_STEP,
  clampZoomLevel,
  fillsWorkArea,
  frameFillingWorkArea,
  centeredFrame,
  tiledFrame,
  frameSavedBeforeTile,
  frameToRestore,
  arrangedFrames,
  cascadedFrames,
  windowSetAfterJoin,
  windowSetWithout,
  type RectLike,
  type WindowTile,
  type WindowArrangement,
  followNavigationState,
  frameIsOnScreen,
  hostShortcutKeyFor,
  navigationStateOf,
  isAppearance,
  isSessionCompletionAlerts,
  normalizeAgentNotifications,
  pickableCaptureSources,
  pageMayWriteShortcut,
  type ShortcutKey,
  type WindowFrame,
} from './garnishCore';
import {
  configureQuickAskBridge,
  configureQuickAskHandoff,
  destroyQuickAsk,
  quickAskPanel,
  toggleQuickAsk,
  warmUpQuickAsk,
} from './quickAsk';
import { deliverBrowserHandoff } from './browserHandoff';
import { focusComposerWhenReady } from './composerFocus';
import { loadNewChatOver } from './pageLeaving';
import { openSettingsOverPage, settingsAddress, settingsAreOverPage } from './pageSettings';
import { captureToChat, captureWindowToChat } from './screenshot';
import { frontWindowIdOutside } from './runtime/computerUseService';
import { registerQuickWriteIpc } from './quickWrite/ipc';
import {
  createQuickWriteService,
  pageMayWriteQuickWrite,
  quickWriteLoosening,
  type QuickWriteService,
} from './quickWrite/service';
import { closeLocalPreview } from './previewWindow';
import { configureSimulator, shutDownSimulator } from './runtime/simulatorService';
import { getPreferences, getShortcuts, saveSettings, saveSettingsDurably } from './settingsStore';
import {
  changeGarnishShortcuts,
  registerGarnishShortcuts,
  retryTakenShortcuts,
  shortcutRegistrations,
  shortcutsInForce,
  unregisterGarnishShortcuts,
  type GarnishShortcutHandlers,
} from './shortcuts';
import { createTray, destroyTray, hasTray, refreshTrayMenu, type TrayActivity } from './tray';
import { dictateNewChat, toggleGlobalDictation } from './voiceDictation';
import {
  NO_PUBLIC_PAGE_BOUNCE,
  applyRemoteWindowPolicy,
  attachAppContextMenu,
  decideCommittedPage,
  deepLinkReceiverFor,
  isSignedInProductPage,
  openExternally,
  planPublicPageReturn,
  type PublicPageBounce,
} from './windowPolicy';
import {
  altKeyWatcher,
  pageBackgroundColor,
  paintWindowButtons,
  paintWindows,
  titleBarChrome,
  titleStripHeight,
} from './windowChrome';
import {
  NEW_CHAT_ROUTE,
  accountFingerprint,
  adoptAccount,
  frameWorthRemembering,
  isRestorableRoute,
  rememberFrame,
  rememberRoute,
  resolveWindowRestore,
  routeFromUrl,
  shouldFallBackToRoot,
  type ShellWindowState,
  type WindowRestore,
} from './windowState';
import { patchShellWindowState, readShellWindowState } from './shellWindowStore';
import {
  broadcastRuntimeEvent,
  cascadeBounds,
  conversationIdFromRoute,
  frontShellEntry,
  newChatRouteFrom,
  planSignOut,
  resolveNavigationConflict,
  routeAfterConflict,
  type OpenWindow,
} from './windowRegistry';
import { handleWorkspaceDrop } from './workspaceDrop';
import { createWorkKeeper, needsWakeHold } from './workKeeper';
import { createAgiCodeWork } from './agiCodeWork';
import { SettingRefused } from './settingRefused';
import { runsBesideInstalledCopy, settleAppIdentity } from './userDataLocation';
import {
  isTrustedCloudRendererOrigin,
  isTrustedPageUrl,
  showsTrustedPage,
  shouldGrantCloudPermissionCheck,
  shouldGrantCloudPermissionRequest,
} from './permissionPolicy';
import { followFullScreen } from './windowFullScreen';
import { applyZoomLevelToPage } from './windowZoom';

interface ShellWindowEntry {
  win: BrowserWindow;
  primary: boolean;
  route: string;
  /** Set while the shell is putting a window back after a conversation clash. */
  returningTo: string | null;
  /** The last public page the window was carried to, so a bouncing page cannot loop. */
  bounce: PublicPageBounce;
  /** The address the screen in the window tries again, or null when it shows none of ours. */
  retryUrl: string | null;
}

const shellWindows = new Map<number, ShellWindowEntry>();

let mainWindow: BrowserWindow | null = null;
const coldStartDeepLinks: string[] = [];
let deepLinkQueue: QueuedDeepLink[] = [];
let appReady = false;
let quitConfirmed = false;
let appQuitting = false;
let restartAfterQuit = false;

const REACHABILITY_TIMEOUT_MS = 8_000;

const screenRetry = createScreenRetry({
  isOnline: () => net.isOnline(),
  onResume: (listener) => {
    powerMonitor.on('resume', listener);
    return () => powerMonitor.removeListener('resume', listener);
  },
});

async function appReachable(): Promise<boolean> {
  try {
    const response = await net.fetch(CLOUD_APP_ORIGIN, {
      method: 'HEAD',
      signal: AbortSignal.timeout(REACHABILITY_TIMEOUT_MS),
    });
    return response.status < 500;
  } catch {
    return false;
  }
}

async function reloadOnceReachable(
  win: BrowserWindow,
  url: string,
  isCurrent: () => boolean,
): Promise<void> {
  if (win.isDestroyed() || !isCurrent() || !(await appReachable())) return;
  if (win.isDestroyed() || !isCurrent()) return;
  await win.loadURL(url).catch(() => undefined);
}

const signInScreens = createSignInScreens({
  appOrigin: CLOUD_APP_ORIGIN,
  startBrowserSignIn,
  cancelBrowserSignIn,
  browserSignInPending: () => browserSignInState().kind === 'waiting',
});

/**
 * The product page to reopen once a browser sign-in finishes. The web page the
 * sign-in completes on always lands on a new chat, so the shell carries the
 * window on to where it was, and only for the account that left it there.
 */
let resumeAfterSignIn: {
  route: string;
  account: string;
  landed: boolean;
  reported: string | null | undefined;
} | null = null;

const windowsInSet = new Set<number>();
const previousWindowFrames = new Map<number, RectLike>();
const terminalPanes = new Map<number, { open: boolean }>();
const sideChatPanes = new Map<number, { open: boolean }>();
const codePanes: Record<HostPane, Map<number, { open: boolean }>> = {
  changes: new Map(),
  files: new Map(),
};

function rememberJoined(ids: readonly number[]): void {
  for (const id of windowSetAfterJoin([...windowsInSet], ids)) windowsInSet.add(id);
}

function liveWindows(): ShellWindowEntry[] {
  return [...shellWindows.values()].filter((entry) => !entry.win.isDestroyed());
}

function openWindows(): OpenWindow[] {
  return liveWindows().map((entry) => ({
    id: entry.win.id,
    primary: entry.primary,
    route: entry.route,
    bounds: entry.win.getBounds(),
  }));
}

function focusWindow(id: number): void {
  const entry = shellWindows.get(id);
  if (!entry || entry.win.isDestroyed()) return;
  if (entry.win.isMinimized()) entry.win.restore();
  entry.win.show();
  entry.win.focus();
}

function installedMacArchitecture(): DesktopCloudMacArchitecture {
  if (process.arch === 'arm64' || process.arch === 'x64') return process.arch;
  throw new Error(`Unsupported ${PRODUCT_NAMES.desktop} macOS architecture: ${process.arch}`);
}

const QUICK_ASK_WARMUP_MS = 5000;
const QUIT_TIMEOUT_MS = 60_000;

const HELP_PATH = '/help';
const WHATS_NEW_PATH = '/changelog';
const SUPPORT_PATH = '/support';

/**
 * Which document may call the bridge.
 *
 * Main-frame only, so an embedded iframe never reaches it, and then the origin
 * must be the cloud app the window wraps.
 *
 * `windowPolicy.ts` deliberately allows top-level navigation to the sign-in
 * providers, Google, Microsoft, Apple and Clerk, because that is how OAuth
 * completes. The preload is attached to the webContents rather than to a page,
 * so it runs on those documents too. This is what stops them calling in: a
 * script on an identity provider's page is not the audience for the account
 * bridge, and the check lives here rather than in the preload because the main
 * process is the side that cannot be lied to about who is calling.
 */
function isTrustedSender(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): boolean {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) return false;
  return isTrustedPageUrl(frame.url);
}

/**
 * A window can be showing a sign-in provider's page, where the preload still
 * runs. What main sends is for the app's own page, so a window showing
 * anything else is skipped, by the check `isTrustedSender` makes of a caller.
 */
function sendRuntimeEvent(event: unknown): void {
  broadcastRuntimeEvent(
    liveWindows()
      .map((entry) => entry.win.webContents)
      .filter(showsTrustedPage),
    DESKTOP_RUNTIME_EVENT_CHANNEL,
    event,
  );
}

/**
 * The pairing code never crosses the loopback bridge: the extension asks, and
 * the code is shown here, so only someone looking at this Mac can finish the
 * handshake.
 */
async function startPairingBridge(): Promise<void> {
  const extraDirectories = (process.env['AGI_CLOUD_EXTRA_NATIVE_HOST_DIRS'] ?? '')
    .split(':')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  try {
    await startBrowserBridge({
      ...(!app.isPackaged && process.argv.includes('--agi-browser-bridge-ephemeral')
        ? { port: 0 }
        : {}),
      onStateChanged: (state: BrowserPairingState) =>
        sendRuntimeEvent({ kind: 'browser-pairing-changed', state }),
      onPairRequest: (prompt: BrowserPairRequestPrompt) => {
        showMainWindow();
        // The code is shown here and nowhere a page can read it: typing it
        // into the extension is what says a person at this computer agreed.
        void showNativeMessage(mainWindow, {
          type: 'info',
          buttons: ['OK'],
          title: `Pair Chrome with ${PRODUCT_NAMES.desktop}`,
          message: `Pairing code ${shownValue(prompt.code, PAIRING_CODE_SHOWN)}`,
          detail: `Type this code in ${PRODUCT_NAMES.extension} in Chrome within two minutes. It pairs the extension with the ID below with this app, so the agent can use that browser when you allow it.\n\nExtension ID: ${shownValue(prompt.extensionId, PAIRING_CODE_SHOWN)}`,
          noLink: true,
        }).catch(() => undefined);
      },
      appVersion: app.getVersion(),
      refreshInstalledHost: app.isPackaged,
      // The bridge holds the routes; the gate lives with the renderer's own
      // dispatch. Injected here so neither module has to import the other.
      runBrowserCommand: async (command, args, caller, signal) => {
        try {
          const outcome = await runBrowserCommand(mainWindow, command, args, caller, signal);
          return outcome.ok
            ? { ok: true, value: outcome.value }
            : { ok: false, error: outcome.error.message, code: outcome.error.code };
        } catch (error) {
          // The bridge rejects when the extension never answered, when the
          // page refused, and when the bridge closed under a waiting command.
          // It says which; reporting all three as a timeout told the user to
          // check that Chrome was running when the real answer was that the
          // site was not approved.
          return {
            ok: false,
            error: error instanceof Error ? error.message : 'The browser did not answer.',
            code:
              error instanceof BrowserBridgeError && typeof error.code === 'string'
                ? error.code
                : 'timeout',
          };
        }
      },
      deliverToChat: (handoff) => {
        showMainWindow();
        return deliverBrowserHandoff(mainWindow, handoff);
      },
      ...(extraDirectories.length > 0 ? { extraManifestDirectories: extraDirectories } : {}),
    });
    recordDesktopEvent({ domain: 'local_daemon', outcome: 'ok' });
  } catch (error) {
    // The bridge is the one part of the shell another app on this machine can
    // take from it, so the refusal names that rather than reading as a fault
    // here. The pairing state carries the reason to the Capabilities panel,
    // which would otherwise show a bridge that is simply not listening, with
    // nothing anywhere saying why.
    console.warn('[browser-bridge] could not start the pairing bridge:', error);
    recordDesktopEvent({
      domain: 'local_daemon',
      outcome: 'failed',
      cause: error instanceof BrowserBridgeError ? 'not_configured' : 'unknown',
    });
    sendRuntimeEvent({ kind: 'browser-pairing-changed', state: pairingState() });
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle(DESKTOP_RUNTIME_CHANNEL, async (event, command, args) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    if (typeof command !== 'string') throw new Error('Unknown runtime command.');
    const safeArgs =
      args && typeof args === 'object' && !Array.isArray(args)
        ? (args as Record<string, unknown>)
        : undefined;
    // The window that asked, so an approval sheet opens on the window the user
    // is looking at rather than on whichever one was created first.
    const caller = BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
    try {
      return await dispatchDesktopRuntime(caller, command, safeArgs);
    } finally {
      if (command.startsWith(COMPUTER_COMMAND_PREFIX)) refreshTrayForComputerUse();
    }
  });

  ipcMain.handle(ELECTRON_IPC_CHANNELS.openExternal, async (event, url) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    if (typeof url !== 'string') return;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return;
    }
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    ) {
      await shell.openExternal(parsed.toString());
    }
  });

  // The page cannot tell whether its window is in front: Chromium keeps a
  // hidden or minimized shell window "visible" to it, so the page asks and the
  // shell, which knows the window's real state, stays quiet while the user is
  // looking at the window that asked.
  ipcMain.handle(ELECTRON_IPC_CHANNELS.notify, async (event, request) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    const req = (request ?? {}) as ElectronNotifyRequest;
    if (typeof req.title !== 'string' || req.title === '') return;
    if (!Notification.isSupported()) return;
    const asking = BrowserWindow.fromWebContents(event.sender);
    if (asking && !asking.isDestroyed() && asking.isVisible() && asking.isFocused()) return;
    const notification = createNativeNotification({
      title: req.title,
      ...(typeof req.body === 'string' ? { body: req.body } : {}),
    });
    const target =
      typeof req.deepLink === 'string' && req.deepLink.startsWith(`${DEEP_LINK_SCHEME}://`)
        ? req.deepLink
        : null;
    notification.on('click', () => {
      focusMainWindow();
      if (target) deliverDeepLink(target);
    });
    notification.show();
  });

  registerQuickWriteIpc(ipcMain, () => quickWrite, isTrustedSender);

  ipcMain.handle(ELECTRON_IPC_CHANNELS.workspaceDrop, async (event, paths) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    if (!Array.isArray(paths)) return;
    const candidates = paths.filter((path): path is string => typeof path === 'string');
    await handleWorkspaceDrop(BrowserWindow.fromWebContents(event.sender), candidates, (rootId) =>
      sendRuntimeEvent({ kind: 'workspace-changed', rootId }),
    );
  });

  /**
   * The page's theme decides the appearance of this process's own dialogs.
   *
   * macOS draws a message box from the process appearance, not from the page's
   * stylesheet, so a user on the light theme was getting a dark permission
   * prompt and the Settings theme control could not reach it. "system" hands
   * the decision back to macOS, which is what the user asked for there.
   */
  ipcMain.handle(ELECTRON_IPC_CHANNELS.rendererTheme, async (event, theme) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    if (!isAppearance(theme)) return;
    nativeTheme.themeSource = theme;
    paintWindowsForTheme();
    if (getPreferences().appearance !== theme) saveSettings({ appearance: theme });
  });

  ipcMain.handle(ELECTRON_IPC_CHANNELS.checkUpdate, async (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    try {
      return await cloudUpdateAvailability();
    } catch (error) {
      return {
        available: false,
        currentVersion: app.getVersion(),
        version: app.getVersion(),
        downloadUrl: '',
        failure: updateFailureOf(error),
      } satisfies HostUpdateAvailability;
    }
  });

  ipcMain.handle(ELECTRON_IPC_CHANNELS.pendingUpdate, async (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    const version = downloadedUpdate();
    return version === null ? null : { version };
  });

  ipcMain.handle(ELECTRON_IPC_CHANNELS.openUpdateInstaller, async (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    await shell.openExternal(desktopCloudInstallerDownloadUrl(installedMacArchitecture()));
  });

  ipcMain.handle(ELECTRON_IPC_CHANNELS.restartToUpdate, async (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    return restartToUpdate();
  });

  ipcMain.handle(HOST_NAVIGATION_CHANNELS.read, async (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    return navigationStateOf(event.sender.navigationHistory);
  });

  ipcMain.handle(HOST_NAVIGATION_CHANNELS.go, async (event, direction) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    if (!isHostNavigationDirection(direction)) throw new Error('Unknown navigation direction.');
    const history = event.sender.navigationHistory;
    if (direction === 'back' && history.canGoBack()) history.goBack();
    if (direction === 'forward' && history.canGoForward()) history.goForward();
  });

  ipcMain.handle(HOST_ZOOM_CHANNELS.read, async (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    return event.sender.getZoomFactor();
  });

  ipcMain.handle(HOST_FULL_SCREEN_CHANNELS.read, async (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    return BrowserWindow.fromWebContents(event.sender)?.isFullScreen() ?? false;
  });

  ipcMain.on(ELECTRON_IPC_CHANNELS.terminalState, (event, state: unknown) => {
    if (!isTrustedSender(event)) return;
    const reported = terminalStateFrom(state);
    if (!reported) return;
    if (reported.available) terminalPanes.set(event.sender.id, { open: reported.open });
    else terminalPanes.delete(event.sender.id);
    installMenu();
  });

  ipcMain.on(ELECTRON_IPC_CHANNELS.sideChatState, (event, state: unknown) => {
    if (!isTrustedSender(event)) return;
    const reported = terminalStateFrom(state);
    if (!reported) return;
    if (reported.available) sideChatPanes.set(event.sender.id, { open: reported.open });
    else sideChatPanes.delete(event.sender.id);
    installMenu();
  });

  ipcMain.on(ELECTRON_IPC_CHANNELS.paneState, (event, pane: unknown, state: unknown) => {
    if (!isTrustedSender(event)) return;
    const reported = terminalStateFrom(state);
    if (!reported || !isHostPane(pane)) return;
    if (reported.available) codePanes[pane].set(event.sender.id, { open: reported.open });
    else codePanes[pane].delete(event.sender.id);
    installMenu();
  });

  ipcMain.on(ELECTRON_IPC_CHANNELS.runningTurns, (event, turns: unknown) => {
    if (!isTrustedSender(event)) return;
    const reported = readHostRunningTurns(turns);
    if (!reported) return;
    const { sender } = event;
    if (!hostedTurns.heardFrom(sender.id)) forgetTurnsWhenPageGoes(sender);
    hostedTurns.report(sender.id, reported);
  });

  ipcMain.handle(ELECTRON_IPC_CHANNELS.hostPreferences, async (event, patch) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    if (patch === null || patch === undefined) return hostPreferencesState();
    if (typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('A preferences write takes an object.');
    }
    const caller = BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
    try {
      return await writeHostPreferences(caller, patch as Partial<HostPreferences>);
    } catch (error) {
      if (!(error instanceof SettingRefused)) throw error;
      return { ...hostPreferencesState(), refusal: error.message };
    }
  });
}

function focusMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function deliverDeepLink(url: string): void {
  if (!url.startsWith(`${DEEP_LINK_SCHEME}://`)) return;
  if (!app.isReady()) {
    coldStartDeepLinks.push(url);
    return;
  }

  const signIn = readBrowserSignInLink(url);
  if (signIn.kind !== 'not-sign-in') {
    const pageCanHear = rendererReady();
    showMainWindow();
    if (signIn.kind === 'complete') {
      completeBrowserSignIn(signIn.url);
      return;
    }
    // A window that has not reached the app's page yet, as on the launch this
    // link caused, may be about to show the sign-in screen, so the notice
    // waits for that screen rather than being sent to no page at all.
    if (!signInScreens.linkExpired(!pageCanHear)) {
      sendRuntimeEvent({ kind: 'browser-sign-in-expired' });
    }
    return;
  }

  const localThread = readLocalThreadLink(url);
  if (localThread.kind !== 'not-local') {
    if (localThread.kind === 'open') openLocalThreadFromLink(localThread);
    return;
  }

  deepLinkQueue = enqueueDeepLink(deepLinkQueue, url, Date.now());
  if (deepLinkReceiverReady()) {
    focusMainWindow();
    flushDeepLinks();
    return;
  }
  saveDeepLinkQueue(deepLinkQueuePath(), deepLinkQueue);
  if (appReady) showMainWindow();
}

function completeBrowserSignIn(url: string): void {
  const state = readShellWindowState();
  resumeAfterSignIn =
    state.lastRoute !== null &&
    state.lastRouteAccount !== null &&
    state.lastRoute !== NEW_CHAT_ROUTE
      ? {
          route: state.lastRoute,
          account: state.lastRouteAccount,
          landed: false,
          reported: undefined,
        }
      : null;
  signInScreens.linkCompleted();
  void mainWindow?.loadURL(url).catch(() => undefined);
}

/**
 * Reopens the page the window held before signing in, once the window has
 * reached the new chat the sign-in lands on and the page has named the account
 * that signed in. A different account starts on the new chat.
 */
function resumeAfterBrowserSignIn(): void {
  const resume = resumeAfterSignIn;
  if (!resume || !resume.landed || resume.reported === undefined) return;
  resumeAfterSignIn = null;
  const main = mainWindow ? shellWindows.get(mainWindow.id) : undefined;
  if (resume.reported === resume.account && main?.route === NEW_CHAT_ROUTE) {
    openRoute(resume.route);
  }
}

/**
 * A command kept running outlives the step that started it, so it is ended here
 * with the steps: it would go on, unseen, in a folder the next account may open.
 */
function endWorkOfAccount(): void {
  endAllDeviceSteps();
  endShellRunsOfAccount();
}

/**
 * The page names its account whenever it settles, including after a sign-out
 * and on a guest chat. A window still showing the signed-in product for an
 * account that is gone is switched to the sign-in screen.
 */
function followSignedInState(signedIn: boolean, account: string | null): void {
  if (!signedIn) {
    // An account without an email has no fingerprint, so its sign-out is no change of account.
    endWorkOfAccount();
    for (const entry of liveWindows()) {
      if (isSignedInProductPage(entry.win.webContents.getURL(), CLOUD_APP_ORIGIN)) {
        signInScreens.show(entry.win);
      }
    }
    return;
  }
  // The page names no other sign of an account than its email, so without one this may be another.
  if (account === null) endWorkOfAccount();
  signInScreens.reset();
  if (resumeAfterSignIn) {
    resumeAfterSignIn.reported = account;
    resumeAfterBrowserSignIn();
  }
}

const FOLDER_SHOWN = { head: 200, tail: 120 };

function openLocalThreadFromLink(link: Extract<LocalThreadLink, { kind: 'open' }>): void {
  const rootId = approvedRootFor(link.folder, listRoots());
  if (rootId !== null) {
    openLocalSession(rootId, link.threadId);
    return;
  }
  openRoute(CLOUD_CODE_PAGE_ROUTE);
  void showNativeMessage(mainWindow, {
    type: 'info',
    buttons: ['OK'],
    title: 'Folder not added',
    message: 'Add this folder in AGI Code first, then open the session again.',
    detail: `The session runs in ${shownValue(link.folder, FOLDER_SHOWN)}, which this app has not been allowed to open. Choose Add a folder in AGI Code.`,
    noLink: true,
  }).catch(() => undefined);
}

function deepLinkQueuePath(): string {
  return path.join(app.getPath('userData'), 'deep-link-queue.json');
}

/**
 * The offline and crash screens are `data:` pages with no deep-link receiver,
 * and a sign-in provider's page is not the app's, so a link waits for ours.
 */
function rendererReady(): boolean {
  return Boolean(
    mainWindow &&
    !mainWindow.isDestroyed() &&
    !mainWindow.webContents.isLoading() &&
    showsTrustedPage(mainWindow.webContents),
  );
}

/**
 * The sign-in completion page is trusted but has no receiver and is replaced
 * by a full navigation once it finishes, so a link sent to it is lost. The
 * signed-in product holds a receiver, and so does the account-security check,
 * for the one link that answers it.
 */
function deepLinkReceiver(): DeepLinkReceiver {
  if (!mainWindow || !rendererReady()) return 'none';
  return deepLinkReceiverFor(mainWindow.webContents.getURL(), CLOUD_APP_ORIGIN);
}

function deepLinkReceiverReady(): boolean {
  return deepLinkReceiver() !== 'none';
}

/**
 * Hands the page every link that arrived while it could not take one, oldest
 * first. A link held across a relaunch is only replayed while it is still
 * recent: an approval link from yesterday is not something to act on now.
 */
function flushDeepLinks(): void {
  const receiver = deepLinkReceiver();
  if (!mainWindow || receiver === 'none') return;
  const { send, keep } = deliverableDeepLinks(freshDeepLinks(deepLinkQueue, Date.now()), receiver);
  deepLinkQueue = keep;
  saveDeepLinkQueue(deepLinkQueuePath(), deepLinkQueue);
  for (const entry of send) mainWindow.webContents.send(ELECTRON_IPC_CHANNELS.deepLink, entry.url);
}

function configureSession(targetSession: Electron.Session): void {
  targetSession.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    callback(shouldGrantCloudPermissionRequest(permission, details));
  });
  targetSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin, details) =>
    shouldGrantCloudPermissionCheck(permission, requestingOrigin, details),
  );

  targetSession.setDisplayMediaRequestHandler(
    (request, callback) => {
      if (
        !request.userGesture ||
        !request.videoRequested ||
        !isTrustedCloudRendererOrigin(request.securityOrigin)
      ) {
        callback({});
        return;
      }
      desktopCapturer
        .getSources({ types: ['screen', 'window'] })
        .then(async (sources) => {
          const offered = pickableCaptureSources(sources);
          if (offered.length === 0) {
            callback({});
            return;
          }
          const cancelId = offered.length;
          const selection = await showNativeMessage(null, {
            type: 'question',
            title: 'Share a screen or window',
            message: `Choose what to share with ${PRODUCT_NAMES.desktop}`,
            detail:
              'A window shares only that window, even when something else is in front of it. Sharing stops when you end screen capture in the chat.',
            buttons: [...offered.map((source) => visibleInDialog(source.name)), 'Cancel'],
            defaultId: cancelId,
            cancelId,
            noLink: true,
          });
          const source = offered[selection.response];
          callback(source ? { video: source } : {});
        })
        .catch(() => callback({}));
    },
    { useSystemPicker: true },
  );

  followDownloadChoice(targetSession, () => {
    const { askWhereToSave, downloadFolder } = getPreferences();
    return { ask: askWhereToSave, folder: downloadFolder };
  });
}

/**
 * A renderer that dies or stops answering left a blank window behind and no
 * record of it. It now reloads once, explains itself if it dies again straight
 * away, and is counted either way.
 */
function installRendererRecovery(win: BrowserWindow, entryUrl: string): void {
  let previousFaultAt: number | null = null;

  const handle = (fault: RendererFault): void => {
    const plan = planRendererRecovery(fault, previousFaultAt, Date.now());
    if (plan.action === 'ignore') return;
    previousFaultAt = Date.now();
    recordDesktopEvent({ domain: 'crash', outcome: 'failed', cause: plan.cause });
    if (win.isDestroyed()) return;
    if (plan.action === 'reload') {
      void win.loadURL(resumeUrlAfterFault(win.webContents.getURL() || null, entryUrl));
      return;
    }
    // The page that failed twice may be the cause, so the way out is the entry.
    screenRetry.release(win.id);
    const entry = shellWindows.get(win.id);
    if (entry) entry.retryUrl = entryUrl;
    void win.loadURL(shellScreenUrl(crashScreen(plan.reference), entryUrl));
  };

  win.webContents.on('render-process-gone', (_event, details) => {
    handle({ kind: 'gone', reason: details.reason as RendererGoneReason });
  });

  // A busy page reports unresponsive and then answers; only one that stays
  // silent past the grace is reloaded, so a slow moment never costs the page.
  let unresponsiveTimer: NodeJS.Timeout | null = null;
  const clearUnresponsiveTimer = (): void => {
    if (unresponsiveTimer) clearTimeout(unresponsiveTimer);
    unresponsiveTimer = null;
  };
  win.on('unresponsive', () => {
    if (unresponsiveTimer) return;
    unresponsiveTimer = setTimeout(() => {
      unresponsiveTimer = null;
      handle({ kind: 'unresponsive' });
    }, RENDERER_UNRESPONSIVE_GRACE_MS);
  });
  win.on('responsive', clearUnresponsiveTimer);
  win.on('closed', clearUnresponsiveTimer);
}

function paintWindowsForTheme(): void {
  paintWindows(BrowserWindow.getAllWindows(), nativeTheme.shouldUseDarkColors);
  if (process.platform === 'win32') {
    paintWindowButtons(
      [...shellWindows.values()].map(({ win }) => win),
      nativeTheme.shouldUseDarkColors,
    );
  }
  followLookInAgiCode();
}

/**
 * Reads the shell's window state, seeding it once from the single frame the
 * preferences file used to hold so an upgrade does not lose the user's window.
 */
function loadWindowState(): ShellWindowState {
  const state = readShellWindowState();
  if (Object.keys(state.frames).length > 0) return state;
  const legacy: WindowFrame | null = getPreferences().windowFrame;
  if (!legacy) return state;
  const workAreas = screen.getAllDisplays().map((display) => display.workArea);
  if (!frameIsOnScreen(legacy, workAreas)) {
    recordDesktopEvent({
      domain: 'local_store_migration',
      outcome: 'refused',
      cause: 'unsupported',
    });
    return state;
  }
  recordDesktopEvent({ domain: 'local_store_migration', outcome: 'ok' });
  return rememberFrame(
    state,
    screen.getDisplayMatching(legacy),
    { ...legacy, maximized: legacy.maximized === true },
    Date.now(),
  );
}

function windowRestore(): WindowRestore {
  return resolveWindowRestore(loadWindowState(), screen.getAllDisplays());
}

let signedInAccount: string | null = null;

/**
 * The account switch that must not reopen the previous account's chat. The
 * route is dropped the moment a different account names itself.
 *
 * The session, the tokens and this fingerprint are all app-level, so an account
 * change in one window is an account change for the app. Every other window is
 * left showing a page the account behind it no longer owns, so they close and
 * the one that is kept returns to the root rather than to a stale conversation.
 */
function adoptReportedAccount(account: string | null): void {
  const changed = account !== signedInAccount;
  signedInAccount = account;
  patchShellWindowState(adoptAccount(readShellWindowState(), account));
  if (!changed) return;
  endWorkOfAccount();
  if (remoteControlActive()) stopRemoteControl();

  const plan = planSignOut(openWindows());
  for (const id of plan.close) {
    const entry = shellWindows.get(id);
    if (entry && !entry.win.isDestroyed()) entry.win.close();
  }
  const kept = plan.keep === null ? null : shellWindows.get(plan.keep);
  if (kept && !kept.win.isDestroyed() && conversationIdFromRoute(kept.route) !== null) {
    kept.route = NEW_CHAT_ROUTE;
    void kept.win.loadURL(windowUrlFor(null));
  }
}

/**
 * Follows the window's frame so a launch can put it back where it was, per
 * display: a frame is filed under the arrangement it was chosen on, so moving
 * between a laptop screen and a monitor stops overwriting one with the other.
 *
 * The restore size is only ever taken from a frame the user chose: a zoomed
 * window reports its own bounds as normal on macOS while it settles, and
 * writing that down is what makes a remembered window creep outwards a little
 * on every launch until it fills the screen.
 */
function followWindowFrame(win: BrowserWindow, restored: WindowRestore): () => void {
  let bounds = { ...restored.bounds };
  let maximized = restored.maximized;
  let pending: ReturnType<typeof setTimeout> | null = null;

  const persist = () => {
    const display = screen.getDisplayMatching(bounds);
    patchShellWindowState(
      rememberFrame(readShellWindowState(), display, { ...bounds, maximized }, Date.now()),
    );
    saveSettings({ windowFrame: { ...bounds, maximized } });
  };

  const readSettled = () => {
    const current = win.isDestroyed() ? bounds : win.getBounds();
    const settled = frameWorthRemembering(
      { bounds, maximized },
      {
        destroyed: win.isDestroyed(),
        minimized: !win.isDestroyed() && win.isMinimized(),
        fullScreen: !win.isDestroyed() && win.isFullScreen(),
        maximized: !win.isDestroyed() && win.isMaximized(),
        bounds: current,
        workArea: screen.getDisplayMatching(current).workArea,
      },
      fillsWorkArea,
    );
    bounds = settled.bounds;
    maximized = settled.maximized;
  };

  const schedule = () => {
    if (pending) clearTimeout(pending);
    pending = setTimeout(() => {
      pending = null;
      readSettled();
      persist();
    }, 400);
    pending.unref?.();
  };

  win.on('resize', schedule);
  win.on('move', schedule);
  win.on('maximize', schedule);
  win.on('unmaximize', schedule);

  // Closing never reads the window. A zoom is still animating when the frame is
  // torn down, and the size it reports mid-animation is the one that would be
  // written down as the size to restore to.
  return () => {
    if (pending) clearTimeout(pending);
    persist();
  };
}

function windowUrlFor(route: string | null): string {
  return `${CLOUD_APP_ORIGIN}${route ?? NEW_CHAT_ROUTE}`;
}

/**
 * Where a second window opens: stepped off the window that asked for it, on
 * that window's own display.
 */
function secondaryWindowBounds(): WindowFrame {
  const windows = openWindows();
  const anchor =
    windows.find((window) => window.id === BrowserWindow.getFocusedWindow()?.id) ??
    windows.find((window) => window.primary) ??
    windows[0];
  const base = anchor?.bounds ?? windowRestore().bounds;
  const display = screen.getDisplayMatching(base);
  const bounds = cascadeBounds(
    base,
    windows.map((window) => window.bounds),
    display.workArea,
  );
  return { ...bounds, maximized: false };
}

/** Chromium drops a load or a close without a word when the page has unsaved changes. */
function leavesUnsavedPage(win: BrowserWindow): boolean {
  focusWindow(win.id);
  const choice = showNativeMessageSync(win, {
    type: 'question',
    title: 'Unsaved changes',
    message: 'Discard unsaved changes?',
    detail: 'Your changes have not been saved. If you leave now, they will be lost.',
    buttons: ['Keep editing', 'Discard'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return choice === 1;
}

const UNSAVED_ANSWER_MS = 1_000;
const HOLDS_UNSAVED_SCRIPT =
  "!window.dispatchEvent(new Event('beforeunload', { cancelable: true }))";

/** Asks the page what it would answer to a close, without closing it. */
async function holdsUnsavedChanges(win: BrowserWindow): Promise<boolean> {
  if (win.isDestroyed() || !showsTrustedPage(win.webContents)) return false;
  const silence = new Promise<false>((resolve) => {
    setTimeout(() => resolve(false), UNSAVED_ANSWER_MS).unref?.();
  });
  try {
    return (
      (await Promise.race([win.webContents.executeJavaScript(HOLDS_UNSAVED_SCRIPT), silence])) ===
      true
    );
  } catch {
    return false;
  }
}

const discardAgreed = new Set<number>();

/** Asks for every window before anything is stopped or closed, so one refusal keeps them all. */
async function maySettleEveryPage(): Promise<boolean> {
  discardAgreed.clear();
  for (const { win } of liveWindows()) {
    if (!(await holdsUnsavedChanges(win))) continue;
    if (!leavesUnsavedPage(win)) {
      discardAgreed.clear();
      return false;
    }
    discardAgreed.add(win.id);
  }
  return true;
}

/** Whether everything open may end: unsaved text first, then running work. */
async function mayEndEverything(): Promise<boolean> {
  if (!(await maySettleEveryPage())) return false;
  const prompt = quitPrompt(await liveWork());
  if (!prompt || (await askGuardPrompt(prompt))) return true;
  discardAgreed.clear();
  return false;
}

function createShellWindow(options: { primary: boolean; route?: string | null }): BrowserWindow {
  const restore = windowRestore();
  const startBounds = options.primary ? restore.bounds : secondaryWindowBounds();

  const win = new BrowserWindow({
    width: startBounds.width,
    height: startBounds.height,
    x: startBounds.x,
    y: startBounds.y,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    show: false,
    backgroundColor: pageBackgroundColor(nativeTheme.shouldUseDarkColors),
    ...titleBarChrome(process.platform, nativeTheme.shouldUseDarkColors),
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // `preload.ts` exposes the bridge on every document, including the
      // sign-in providers `windowPolicy.ts` allows; `isTrustedSender` is what
      // refuses their calls.
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: [
        `--agi-app-version=${app.getVersion()}`,
        `--agi-app-origin=${CLOUD_APP_ORIGIN}`,
      ],
      // A persistent partition so the site's session survives a restart.
      partition: REMOTE_SESSION_PARTITION,
    },
  });

  // The policy calls back from inside a navigation it is cancelling, so the
  // screen is drawn once that navigation has unwound.
  applyRemoteWindowPolicy(win, {
    onSignInRequired: (url) => {
      setImmediate(() => {
        if (!win.isDestroyed()) signInScreens.request(win, url);
      });
    },
    onProductPage: (route) => {
      setImmediate(() => createShellWindow({ primary: false, route }));
    },
  });

  attachAppContextMenu(win);

  const entryRoute = options.primary ? restore.route : (options.route ?? null);
  const entry: ShellWindowEntry = {
    win,
    primary: options.primary,
    route: entryRoute ?? NEW_CHAT_ROUTE,
    returningTo: null,
    bounce: NO_PUBLIC_PAGE_BOUNCE,
    retryUrl: null,
  };
  shellWindows.set(win.id, entry);
  followFullScreen(win);
  if (process.platform === 'win32') {
    const watchAlt = altKeyWatcher(() =>
      Menu.getApplicationMenu()?.popup({ window: win, x: 0, y: titleStripHeight() }),
    );
    win.webContents.on('before-input-event', (_event, input) => watchAlt(input));
  }

  // `windowState.ts` keeps one frame per display arrangement, so the primary is
  // the only window that writes it. Letting every window write would leave the
  // remembered position belonging to whichever one happened to move last.
  if (options.primary) {
    mainWindow = win;
    if (restore.maximized) win.maximize();
    const flushWindowFrame = followWindowFrame(win, restore);
    win.on('close', flushWindowFrame);
  }

  if (options.primary) {
    win.on('close', (event) => {
      if (
        !shouldHideOnClose({ platform: process.platform, quitting: quitConfirmed || appQuitting })
      ) {
        return;
      }
      event.preventDefault();
      hideWindow(win);
    });
  }

  // Not `did-finish-load`: the app's page still reports loading then, while its
  // sign-in frames finish, so a link held for the first load waited for a load
  // that never came and the app opened on its home page instead.
  if (options.primary) {
    win.webContents.on('did-stop-loading', flushDeepLinks);
  }

  win.webContents.on('will-prevent-unload', (event) => {
    if (discardAgreed.delete(win.id) || leavesUnsavedPage(win)) {
      event.preventDefault();
      return;
    }
    closingNow?.giveUp();
    quitConfirmed = false;
    appQuitting = false;
    restartAfterQuit = false;
    entry.route = routeFromUrl(win.webContents.getURL(), CLOUD_APP_ORIGIN) ?? NEW_CHAT_ROUTE;
    entry.returningTo = null;
  });

  // Chromium's zoom is per origin and per session, so it survives a navigation
  // but not a relaunch. Reapplying it on every load is what makes View > Zoom
  // In outlive quitting the app.
  win.webContents.on('did-finish-load', () => {
    if (!win.isDestroyed()) applyZoomLevelToPage(win.webContents, getPreferences().zoomLevel);
  });

  win.on('focus', () => {
    lastUsedWindowId = win.id;
  });

  win.on('closed', () => {
    screenRetry.release(win.id);
    shellWindows.delete(win.id);
    signInScreens.forget(win);
    if (!options.primary) return;
    mainWindow = null;
    if (process.platform !== 'darwin') destroyQuickAsk();
  });

  paintWindowsForTheme();

  const rootUrl = windowUrlFor(null);
  const entryUrl = windowUrlFor(entryRoute);

  const showRecovery = (screen: ShellScreen, failedUrl: string): void => {
    const retryUrl = retryUrlAfterFailedLoad(failedUrl, entryUrl);
    entry.retryUrl = retryUrl;
    void win.loadURL(shellScreenUrl(screen, retryUrl)).catch(() => undefined);
    screenRetry.watch(win.id, (isCurrent) => reloadOnceReachable(win, retryUrl, isCurrent));
  };

  let removeLoadingOverlay: (() => void) | null = null;
  const firstLoad = guardFirstLoad({
    showWindow: () => {
      if (!win.isDestroyed()) win.show();
    },
    showLoading: () => {
      if (win.isDestroyed()) return;
      win.show();
      removeLoadingOverlay = showLoadingOverlay(win);
    },
    hideLoading: () => {
      removeLoadingOverlay?.();
      removeLoadingOverlay = null;
    },
    giveUp: () => showRecovery(offlineScreen(LOAD_TIMED_OUT_ERROR), entryUrl),
  });
  const settleFirstPage = () => {
    const url = win.webContents.getURL();
    // Showing the loading overlay can make Chromium paint its empty window first.
    if (url && url !== 'about:blank') firstLoad.settled();
  };
  win.on('ready-to-show', settleFirstPage);
  win.webContents.on('did-finish-load', settleFirstPage);
  win.on('page-title-updated', () => installMenu());
  win.on('closed', firstLoad.cancel);

  const followRoute = (_event: unknown, url: string, httpStatusCode?: number) => {
    // A restored conversation deleted elsewhere must not become the page the
    // app opens on, so a not-found answer sends the window to the root. The
    // root answering the same way is not something a second load can fix.
    if (shouldFallBackToRoot(httpStatusCode) && url !== rootUrl) {
      entry.route = NEW_CHAT_ROUTE;
      if (options.primary) {
        patchShellWindowState(rememberRoute(readShellWindowState(), null, signedInAccount));
      }
      void win.loadURL(rootUrl);
      return;
    }
    const route = routeFromUrl(url, CLOUD_APP_ORIGIN);
    if (!route) return;

    // The window the shell is putting back after a clash has already been
    // decided; re-judging that navigation would send it back again forever.
    if (entry.returningTo === route) {
      entry.returningTo = null;
      entry.route = route;
      return;
    }

    const clash = resolveNavigationConflict(openWindows(), win.id, route);
    if (clash) {
      const previous = entry.route;
      const returnTo = routeAfterConflict(previous, route);
      entry.returningTo = returnTo;
      entry.route = returnTo;
      focusWindow(clash.focus);
      void win.loadURL(windowUrlFor(returnTo));
      return;
    }

    entry.route = route;
    installMenu();
    if (options.primary) {
      patchShellWindowState(rememberRoute(readShellWindowState(), route, signedInAccount));
      if (resumeAfterSignIn && route === NEW_CHAT_ROUTE) {
        resumeAfterSignIn.landed = true;
        resumeAfterBrowserSignIn();
      }
    }
  };

  // The page's own router moves between paths without a navigation the policy
  // sees, so where it lands is judged here: a sign-in page becomes the shell's
  // sign-in screen, and a public page goes to the browser while the window
  // returns to the product page it left.
  const leaveDisallowedPage = (url: string): boolean => {
    const decision = decideCommittedPage(url, CLOUD_APP_ORIGIN);
    if (decision === 'allow') return false;
    if (decision === 'sign-in') {
      signInScreens.show(win);
      return true;
    }
    const plan = planPublicPageReturn(entry.bounce, url, entry.route, Date.now());
    entry.bounce = plan.bounce;
    if (plan.openExternally) openExternally(url);
    if (plan.returnTo !== null) {
      entry.route = plan.returnTo;
      void win.loadURL(windowUrlFor(plan.returnTo)).catch(() => undefined);
    }
    return true;
  };

  win.webContents.on('did-navigate', (event, url, httpStatusCode) => {
    if (!url.startsWith('data:')) signInScreens.forget(win);
    if (
      httpStatusCode >= 500 &&
      httpStatusCode < 600 &&
      isSignedInProductPage(url, CLOUD_APP_ORIGIN)
    ) {
      recordDesktopEvent({ domain: 'cloud_request', outcome: 'failed' });
      showRecovery(serviceUnavailableScreen(httpStatusCode), url);
      return;
    }
    if (/^https?:/u.test(url) || signInScreens.isShowing(win)) {
      screenRetry.release(win.id);
      entry.retryUrl = null;
    }
    if (leaveDisallowedPage(url)) return;
    followRoute(event, url, httpStatusCode);
  });
  followNavigationState(win.webContents, (state) => {
    if (showsTrustedPage(win.webContents)) {
      win.webContents.send(HOST_NAVIGATION_CHANNELS.changed, state);
    }
  });
  win.webContents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (!isMainFrame || leaveDisallowedPage(url)) return;
    followRoute(_event, url);
  });

  win.webContents.on(
    'did-fail-load',
    (_event, errorCode, _description, validatedURL, isMainFrame) => {
      if (!isMainFrame) return;
      if (errorCode === -3) return;
      if (validatedURL.startsWith('data:')) return;
      recordDesktopEvent({ domain: 'cloud_request', outcome: 'failed', cause: 'network' });
      showRecovery(offlineScreen(errorCode), validatedURL);
    },
  );

  installRendererRecovery(win, entryUrl);

  // Signed out, this load is redirected to sign in and the policy cancels it
  // for the sign-in screen, which rejects the load.
  void win.loadURL(entryUrl).catch(() => undefined);
  return win;
}

function createMainWindow(): void {
  createShellWindow({ primary: true });
}

async function reportCodeSessionActivity(activity: LocalCodeSessionActivity): Promise<void> {
  try {
    const response = await postAsShellAccount(LOCAL_CODE_SESSION_ACTIVITY_PATH, activity);
    recordDesktopEvent(
      response?.ok
        ? { domain: 'cloud_request', outcome: 'ok' }
        : { domain: 'cloud_request', outcome: 'failed', cause: 'unknown' },
    );
  } catch {
    recordDesktopEvent({ domain: 'cloud_request', outcome: 'failed', cause: 'network' });
  }
}

function offerAppsFolderMove(): Promise<unknown> {
  return offerMoveToApplications(
    {
      platform: process.platform,
      isPackaged: () => app.isPackaged,
      isInApplicationsFolder: () => app.isInApplicationsFolder(),
      moveToApplicationsFolder: () => app.moveToApplicationsFolder(),
    },
    applicationsFolderStore(path.join(app.getPath('userData'), 'applications-folder.json')),
    async (prompt) => {
      const result = await showNativeMessage(null, {
        type: 'question',
        message: prompt.message,
        detail: prompt.detail,
        buttons: [prompt.move, prompt.decline],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      return result.response === 0;
    },
  );
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  focusMainWindow();
}

/** The conversation the front window is on, or null when it is not on one. */
function focusedConversationEntry(): ShellWindowEntry | null {
  const entry = frontShellEntry(
    shellWindows,
    BrowserWindow.getFocusedWindow()?.id ?? null,
    mainWindow?.id ?? null,
  );
  return entry && conversationIdFromRoute(entry.route) !== null ? entry : null;
}

function focusedConversationRoute(): string | null {
  return focusedConversationEntry()?.route ?? null;
}

/**
 * The window a menu command acts on: the shell window in front, or the main
 * window brought forward when the command came from the tray, the Dock or a
 * shortcut pressed in another app.
 */
function commandWindow(): BrowserWindow | null {
  const front = frontShellWindow();
  if (front) return front;
  showMainWindow();
  return mainWindow;
}

function openNewChat(): void {
  const win = commandWindow();
  if (win) void loadNewChatOver(win, () => windowUrlFor(null));
}

function openNewChatInFront(): void {
  const win = commandWindow();
  if (!win) return;
  void loadNewChatOver(win, () =>
    windowUrlFor(newChatRouteFrom(shellWindows.get(win.id)?.route ?? null)),
  );
}

const NEW_CHAT_COMPOSER_WAIT_MS = 5000;

/**
 * The main window, in front, on a new chat. A window already on an untouched
 * new chat is only raised, so a draft typed there survives a second press. With
 * Settings over that chat it is loaded again, which closes Settings.
 */
async function showNewChat(): Promise<BrowserWindow | null> {
  showMainWindow();
  const win = mainWindow;
  if (!win || win.isDestroyed()) return null;
  const entry = shellWindows.get(win.id);
  const onNewChat =
    entry?.route === NEW_CHAT_ROUTE &&
    showsTrustedPage(win.webContents) &&
    !win.webContents.isLoading() &&
    !(await settingsAreOverPage(win));
  if (win.isDestroyed()) return null;
  if (!onNewChat) {
    await loadNewChatOver(win, () => {
      if (entry) entry.route = NEW_CHAT_ROUTE;
      return windowUrlFor(null);
    });
  }
  if (win.isDestroyed()) return null;
  win.webContents.focus();
  return win;
}

/** The global New Chat Window shortcut: a new chat with the cursor in the composer. */
async function newChatFromShortcut(): Promise<void> {
  const win = await showNewChat();
  if (win) await focusComposerWhenReady(win, NEW_CHAT_COMPOSER_WAIT_MS);
}

function closeAllShellWindows(): void {
  for (const entry of liveWindows()) {
    if (!entry.win.isDestroyed()) entry.win.close();
  }
}

function minimizeAllShellWindows(): void {
  for (const entry of liveWindows()) {
    if (!entry.win.isDestroyed()) entry.win.minimize();
  }
}

function zoomAllShellWindows(): void {
  for (const entry of liveWindows()) {
    const win = entry.win;
    if (win.isDestroyed()) continue;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  }
}

function openNewWindow(): void {
  createShellWindow({ primary: false, route: null });
}

function copyCurrentConversationUrl(): void {
  const url = publicConversationUrl(CLOUD_APP_ORIGIN, focusedConversationRoute());
  if (!url) return;
  clipboard.writeText(url);
}

function openCurrentChatInNewWindow(): void {
  const plan = planOpenConversationInNewWindow(focusedConversationRoute());
  if (plan.openInNewWindow === null) return;
  createShellWindow({ primary: false, route: plan.openInNewWindow });
}

function openFocusedConversationInNewWindow(): void {
  const entry = focusedConversationEntry();
  if (!entry) return;
  const route = entry.route;
  entry.route = NEW_CHAT_ROUTE;
  void entry.win.loadURL(windowUrlFor(null));
  createShellWindow({ primary: false, route });
}

function frontShellWindow(): BrowserWindow | null {
  const focused = BrowserWindow.getFocusedWindow();
  return focused && shellWindows.has(focused.id) ? focused : null;
}

let lastUsedWindowId: number | null = null;

/**
 * The window whose chat a capture belongs to: the one in front, and with
 * another app in front the one the person was in last.
 */
function windowInUse(): BrowserWindow | null {
  const front = frontShellWindow();
  if (front) return front;
  const last = lastUsedWindowId === null ? undefined : shellWindows.get(lastUsedWindowId)?.win;
  return last && !last.isDestroyed() && last.isVisible() ? last : mainWindow;
}

function setFrontWindowOnTop(onTop: boolean): void {
  frontShellWindow()?.setAlwaysOnTop(onTop, 'floating');
  installMenu();
}

function fillFrontWindow(): void {
  const win = frontShellWindow();
  if (!win || win.isDestroyed()) return;
  win.setBounds(frameFillingWorkArea(screen.getDisplayMatching(win.getBounds()).workArea));
  rememberJoined([win.id]);
}

function centerFrontWindow(): void {
  const win = frontShellWindow();
  if (!win || win.isDestroyed()) return;
  const bounds = win.getBounds();
  win.setBounds(centeredFrame(bounds, screen.getDisplayMatching(bounds).workArea));
  rememberJoined([win.id]);
}

function placeTiledWindow(win: BrowserWindow, next: RectLike): void {
  if (win.isDestroyed()) return;
  const saved = frameSavedBeforeTile(
    win.getBounds(),
    next,
    previousWindowFrames.get(win.id) ?? null,
  );
  if (saved) previousWindowFrames.set(win.id, saved);
  win.setBounds(next);
}

function moveFrontWindow(tile: WindowTile): void {
  const win = frontShellWindow();
  if (!win || win.isDestroyed()) return;
  const bounds = win.getBounds();
  placeTiledWindow(win, tiledFrame(screen.getDisplayMatching(bounds).workArea, tile));
  rememberJoined([win.id]);
  installMenu();
}

function returnFrontWindowToPreviousSize(): void {
  const win = frontShellWindow();
  if (!win || win.isDestroyed()) return;
  const saved = frameToRestore(previousWindowFrames.get(win.id) ?? null);
  if (!saved) return;
  previousWindowFrames.delete(win.id);
  win.setBounds(saved);
  installMenu();
}

function terminalStateFrom(state: unknown): { available: boolean; open: boolean } | null {
  if (!state || typeof state !== 'object') return null;
  const reported = state as { available?: unknown; open?: unknown };
  if (typeof reported.available !== 'boolean' || typeof reported.open !== 'boolean') return null;
  return { available: reported.available, open: reported.open };
}

function frontPane(panes: ReadonlyMap<number, { open: boolean }>): {
  available: boolean;
  open: boolean;
} {
  const win = frontShellWindow();
  if (!win) return { available: false, open: false };
  const pane = panes.get(win.webContents.id);
  return pane ? { available: true, open: pane.open } : { available: false, open: false };
}

function frontTerminalPane(): { available: boolean; open: boolean } {
  return frontPane(terminalPanes);
}

function frontWindowHasPreviousSize(): boolean {
  const win = frontShellWindow();
  return win !== null && frameToRestore(previousWindowFrames.get(win.id) ?? null) !== null;
}

function arrangeWindowsInFront(): void {
  const front = frontShellWindow();
  const windows = liveWindows()
    .map((entry) => entry.win)
    .filter((win) => !win.isDestroyed());
  const ordered = front ? [front, ...windows.filter((win) => win.id !== front.id)] : windows;
  const anchor = ordered[0];
  if (!anchor) return;
  const workArea = screen.getDisplayMatching(anchor.getBounds()).workArea;
  const frames = cascadedFrames(
    ordered.map((win) => {
      const bounds = win.getBounds();
      return { width: bounds.width, height: bounds.height };
    }),
    workArea,
  );
  ordered.forEach((win, index) => {
    const frame = frames[index];
    if (!frame || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.setBounds(frame);
  });
  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const win = ordered[index];
    if (win && !win.isDestroyed()) win.moveTop();
  }
  anchor.focus();
  rememberJoined(ordered.map((win) => win.id));
}

function arrangeFrontWindows(arrangement: WindowArrangement): void {
  const front = frontShellWindow();
  if (!front || front.isDestroyed()) return;
  const bounds = front.getBounds();
  const frames = arrangedFrames(screen.getDisplayMatching(bounds).workArea, arrangement);
  const others = liveWindows()
    .map((entry) => entry.win)
    .filter((win) => win.id !== front.id && !win.isDestroyed());
  const placed = [front, ...others];
  placed.forEach((win, index) => {
    const frame = frames[index];
    if (frame) placeTiledWindow(win, frame);
  });
  rememberJoined(placed.slice(0, frames.length).map((win) => win.id));
  installMenu();
}

function removeFrontWindowFromSet(): void {
  const win = frontShellWindow();
  if (!win) return;
  const remaining = windowSetWithout([...windowsInSet], win.id);
  windowsInSet.clear();
  for (const id of remaining) windowsInSet.add(id);
  installMenu();
}

async function openSettings(): Promise<void> {
  const win = commandWindow();
  if (!win) return;
  const onProductPage = isSignedInProductPage(win.webContents.getURL(), CLOUD_APP_ORIGIN);
  if (onProductPage && (await openSettingsOverPage(win))) return;
  if (win.isDestroyed()) return;
  const address = settingsAddress(shellWindows.get(win.id)?.retryUrl ?? null, CLOUD_APP_ORIGIN);
  await win.loadURL(address).catch(() => undefined);
}

function openLogsFolder(): void {
  void shell.openPath(app.getPath('logs'));
}

/**
 * What a support report needs and nothing else: the build, and how each part of
 * the shell has behaved this run. No route, account, workspace or file name.
 */
function copyDiagnostics(): void {
  clipboard.writeText(JSON.stringify(desktopDiagnostics(), null, 2));
  if (!Notification.isSupported()) return;
  createNativeNotification({
    title: 'Diagnostics copied',
    body: 'A summary of this session is on your clipboard. Paste it into your support message.',
  }).show();
}

/**
 * Raises the window already showing this session, or opens it in the main
 * window. A window already on it is not reloaded, so a draft in its composer
 * survives the click.
 */
function openLocalSession(rootId: string, threadId: string): void {
  openRoute(localSessionPath(rootId, threadId));
}

/**
 * A sign-in or other one-shot flow the panel was sent to is not replayed in the
 * main window, which already shows its own sign-in when the account is gone.
 */
function openRouteFromQuickAsk(route: string): void {
  if (isRestorableRoute(route)) {
    openRoute(route);
    return;
  }
  showMainWindow();
  if (mainWindow && decideCommittedPage(windowUrlFor(route), CLOUD_APP_ORIGIN) === 'sign-in') {
    signInScreens.show(mainWindow);
  }
}

function openRoute(route: string): void {
  const showing = liveWindows().find((entry) => entry.route === route);
  if (showing) {
    focusWindow(showing.win.id);
    return;
  }
  showMainWindow();
  const entry = mainWindow ? shellWindows.get(mainWindow.id) : undefined;
  if (!entry) return;
  entry.route = route;
  void entry.win.loadURL(windowUrlFor(route));
}

function sessionFolderName(rootId: string): string {
  return getRoot(rootId)?.name ?? 'a coding session';
}

function nativeNotification(options: NotificationOptionsLike): NotificationLike {
  const notification = createNativeNotification(options);
  return {
    onClick: (listener) => notification.on('click', listener),
    onAction: (listener) => notification.on('action', (details) => listener(details.actionIndex)),
    onClose: (listener) => notification.on('close', listener),
    show: () => notification.show(),
    close: () => notification.close(),
  };
}

function agentNotificationPreferences(): HostAgentNotificationPreferences {
  return effectiveAgentNotifications(getPreferences());
}

const workKeeper = createWorkKeeper({
  hold: () => {
    const id = powerSaveBlocker.start('prevent-app-suspension');
    return () => {
      if (powerSaveBlocker.isStarted(id)) powerSaveBlocker.stop(id);
    };
  },
});

const agiCodeWork = createAgiCodeWork({
  isRunning: agiCodeIsRunning,
  runningTurns: agiCodeRunningTurns,
  onChange: () => {
    syncTray();
    syncWorkKeeper();
  },
});

function syncWorkKeeper(): void {
  workKeeper.update(
    needsWakeHold({
      preventSleepWhileRunning: getPreferences().preventSleepWhileRunning,
      runningTurns: agentNotifier.activity().runningTurns.length + agiCodeWork.lastKnownTurns(),
      phoneConnected: remoteControlState().status === 'connected',
    }),
  );
}

/**
 * macOS bounces the Dock icon once; elsewhere the taskbar button flashes until
 * the window is brought forward, so the flash is stopped on that focus.
 */
function drawAttention(): void {
  if (process.platform === 'darwin') {
    app.dock?.bounce('informational');
    return;
  }
  const target = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  if (!target) return;
  target.flashFrame(true);
  target.once('focus', () => {
    if (!target.isDestroyed()) target.flashFrame(false);
  });
}

const agentNotifier = createAgentNotifier({
  preferences: agentNotificationPreferences,
  appFocused: () => BrowserWindow.getFocusedWindow() !== null,
  supported: () => Notification.isSupported(),
  supportsActions: process.platform === 'darwin' || process.platform === 'win32',
  create: nativeNotification,
  answerApproval: answerDeveloperApproval,
  reviewApproval: readPendingApproval,
  openSession: openLocalSession,
  openSchedules: () => openRoute('/chat/schedules'),
  sessionLabel: sessionFolderName,
  drawAttention,
  onActivityChanged: (activity: AgentActivity) => {
    app.setBadgeCount(activity.pendingApprovals.length);
    syncTray();
    syncWorkKeeper();
  },
  onAnswerFailed: (error) => {
    console.warn('[agent-notifications] the approval answer did not reach the agent:', error);
  },
});

const STOP_RUNNING_TURNS: HostCommand = 'stop-running-turns';

const hostedTurns = createHostedTurns({
  onChanged: () => syncTray(),
  stopPage: (pageId) => {
    const page = hostedPages().find(({ id }) => id === pageId);
    page?.send(ELECTRON_IPC_CHANNELS.hostCommand, STOP_RUNNING_TURNS);
  },
});

/** What a page said it has working is true only while that page is there. */
function forgetTurnsWhenPageGoes(page: WebContents): void {
  const pageId = page.id;
  const forget = (): void => {
    page.off('did-navigate', forget);
    page.off('render-process-gone', forget);
    page.off('destroyed', forget);
    hostedTurns.forget(pageId);
  };
  page.on('did-navigate', forget);
  page.on('render-process-gone', forget);
  page.on('destroyed', forget);
}

function trayActivity(): TrayActivity {
  const activity = agentNotifier.activity();
  return {
    pendingApprovals: activity.pendingApprovals.map((approval) => ({
      rootId: approval.rootId,
      threadId: approval.threadId,
      label: `${approval.summary} (${sessionFolderName(approval.rootId)})`,
    })),
    runningTurns: activity.runningTurns.map((turn) => ({
      rootId: turn.rootId,
      threadId: turn.threadId,
      label: `Coding in ${sessionFolderName(turn.rootId)}`,
    })),
    agiCodeTurns: agiCodeWork.turns(),
    hostedTurns: hostedTurns.running().length,
    screenTakenOver: computerUsePhase() === 'paused',
    computerUseGranted: computerUseGranted(),
  };
}

function liveWorkWith(agiCodeTurns: number | null): LiveWork {
  const remote = remoteControlState();
  return {
    agiCodeTurns,
    shellRuns: activeShellRunCount(),
    agentTurns: agentNotifier.activity().runningTurns.length,
    screenControl: computerUsePhase(),
    hostedTurns: hostedTurns.running().length,
    hostedOnThisComputer: hostedTurns.onThisComputer().length,
    remoteControl: { status: remote.status, phoneName: remote.phoneName },
  };
}

async function liveWork(): Promise<LiveWork> {
  return liveWorkWith(await agiCodeRunningTurns());
}

/** Computer use takes no step while the question is open, and none after a yes. */
async function askGuardPrompt(prompt: GuardPrompt): Promise<boolean> {
  const parent = frontWindow();
  return holdScreenWhileAsking(parent, async () => {
    const { response } = await showNativeMessage(parent, prompt);
    if (response !== GUARD_CONFIRM_INDEX) return false;
    takeOverComputerUse();
    return true;
  });
}

interface Closing {
  /**
   * The app quits next, so its windows may close. Still here after a minute, it
   * did not. False when it was given up before, and then nothing may close.
   */
  quit: () => boolean;
  giveUp: () => void;
  givenUp: Promise<void>;
}

let closingNow: Closing | null = null;
/** The closing that ends in the install of an update, from which an updater error calls the app back. */
let closingToInstall: Closing | null = null;

/** Starts the way from a yes to the end of the app, on which no agent takes the screen again. */
function beginClosing(): Closing {
  const openScreen = closeScreenToAgents();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  let markGivenUp: () => void = () => undefined;
  const closing: Closing = {
    givenUp: new Promise((resolve) => {
      markGivenUp = resolve;
    }),
    quit: () => {
      if (over) return false;
      quitConfirmed = true;
      timeout = setTimeout(() => stayOpen(closing), QUIT_TIMEOUT_MS);
      timeout.unref?.();
      return true;
    },
    giveUp: () => {
      over = true;
      markGivenUp();
      clearTimeout(timeout);
      if (closingNow === closing) closingNow = null;
      quitConfirmed = false;
      restartAfterQuit = false;
      discardAgreed.clear();
      openScreen();
    },
  };
  closingNow = closing;
  return closing;
}

/** Gives a closing up. Its windows may have closed by then, and one that hangs may not be a page. */
function stayOpen(closing: Closing): void {
  closing.giveUp();
  appQuitting = false;
  if (liveWindows().length === 0) showMainWindow();
  // Its hidden panel closed with the other windows, and loading it at a key press loses the first words.
  void quickWrite?.apply();
}

/** Electron tells of an install that failed only after it was asked for, with no window left. */
function stayOpenAfterFailedInstall(): void {
  if (closingToInstall && closingToInstall === closingNow) stayOpen(closingToInstall);
}

/**
 * Whether every window has closed. Electron's own restart into an update closes
 * them too, but from then on it waits for the last one: when a page refused to
 * close, a later ordinary quit would still install the update and open the app
 * again. So it is asked for only once no window is left to refuse.
 */
async function closeEveryWindow(closing: Closing): Promise<boolean> {
  const closed = BrowserWindow.getAllWindows().map(
    (win) =>
      new Promise<void>((resolve) => {
        win.once('closed', () => resolve());
        win.close();
      }),
  );
  if (closed.length === 0) return true;
  const allClosed = Promise.all(closed).then(() => true);
  if (!(await Promise.race([allClosed, closing.givenUp.then(() => false)]))) return false;
  // Electron takes a window off its own list only after telling that it has closed.
  await new Promise((resolve) => setImmediate(resolve));
  return closeEveryWindow(closing);
}

/**
 * Takes the screen back from computer use and interrupts every running agent
 * turn. Interrupting keeps what a turn already did, and the session can be
 * asked again, which is why the shortcut acts without asking first: it exists
 * for the moment an agent is doing something the user wants stopped now.
 */
function stopAgents(): number {
  const turns = agentNotifier.activity().runningTurns;
  takeOverComputerUse();
  for (const turn of turns) {
    void interruptDeveloperTurn(turn.rootId, turn.threadId, turn.turnId).catch((error: unknown) => {
      console.warn('[stop-agents] a turn did not stop:', error);
    });
  }
  refreshTrayMenu(garnishHandlers);
  return turns.length;
}

/** Every page of the app that can hold a working chat, in front or not. */
function hostedPages(): WebContents[] {
  return [...liveWindows().map((entry) => entry.win), quickAskPanel()]
    .filter((win): win is BrowserWindow => win !== null)
    .map((win) => win.webContents)
    .filter(showsTrustedPage);
}

/**
 * Asks each page to press its own Stop, which ends the work on our servers too,
 * and says what became of it. The command goes to pages that report nothing as
 * well: a turn may have started since. A page that is being replaced cannot act
 * on it any more, so the page that takes its turns over is told again.
 */
async function stopHostedTurns(): Promise<
  Pick<StopOutcome, 'hostedTurns' | 'unconfirmedTurns' | 'uncheckedWindows'>
> {
  const pages = hostedPages();
  const running = hostedTurns.beginStop();
  for (const page of pages) page.send(ELECTRON_IPC_CHANNELS.hostCommand, STOP_RUNNING_TURNS);
  const silent = pages
    .filter(
      (page) =>
        !hostedTurns.heardFrom(page.id) && isSignedInProductPage(page.getURL(), CLOUD_APP_ORIGIN),
    )
    .map((page) => page.id);
  const left = await hostedTurns.settled(running, HOSTED_STOP_WAIT_MS);
  // A page that was still loading has often reported by now.
  const uncheckedWindows = silent.filter((pageId) => !hostedTurns.heardFrom(pageId)).length;
  return {
    hostedTurns: running.length - left.length,
    unconfirmedTurns: left.length,
    uncheckedWindows,
  };
}

async function stopEverything(): Promise<StopOutcome> {
  const turns = stopAgents();
  const [hosted, agiCode] = await Promise.all([stopHostedTurns(), stopAgiCodeTurns()]);
  return { ...hosted, turns: turns + agiCode, screenHeld: computerUsePhase() === 'paused' };
}

async function stopAgentsFromShortcut(): Promise<void> {
  const outcome = await stopEverything();
  if (Notification.isSupported()) createNativeNotification(stopReport(outcome)).show();
}

/** Returns how many turns AGI Code had running; an unknown number counts as one. */
async function stopAgiCodeTurns(): Promise<number> {
  const turns = (await agiCodeRunningTurns()) ?? 1;
  if (turns > 0) await haltAgiCode();
  agiCodeWork.watch();
  return turns;
}

async function confirmStopAll(): Promise<void> {
  const prompt = stopAgentsPrompt(await liveWork());
  if (!prompt || !(await askGuardPrompt(prompt))) return;
  const outcome = await stopEverything();
  if (outcome.unconfirmedTurns + outcome.uncheckedWindows === 0) return;
  if (Notification.isSupported()) createNativeNotification(stopReport(outcome)).show();
}

const COMPUTER_COMMAND_PREFIX = 'computer_';
let trayComputerUseState = '';

function computerUseGranted(): boolean {
  return getPermissionState('computer.use', { kind: 'global' }) === 'granted';
}

function computerUseTrayState(): string {
  return `${computerUseGranted()}:${computerUsePhase()}`;
}

/**
 * A grant is given or withdrawn, and the screen taken over, by a computer-use
 * command, so the tray is rebuilt after one of those when the answer changed
 * rather than after every runtime call.
 */
function refreshTrayForComputerUse(): void {
  const state = computerUseTrayState();
  if (state === trayComputerUseState) return;
  trayComputerUseState = state;
  syncTray();
}

/**
 * The menu bar item is one of the two ways to stop an agent from outside its
 * own window, the Stop Agents shortcut being the other. The preference that
 * hides it is set from the settings page, which is a website, so it is
 * honoured only while there is nothing to stop: with an agent turn running,
 * here or in AGI Code, a chat or task working in a window, or the agent allowed
 * to use the screen, the item stays.
 */
function trayNeeded(): boolean {
  return (
    getPreferences().showInMenuBar ||
    computerUseGranted() ||
    agentNotifier.activity().runningTurns.length > 0 ||
    hostedTurns.running().length > 0 ||
    agiCodeWork.turns() !== 0
  );
}

function syncTray(): void {
  if (!trayNeeded()) {
    destroyTray();
    return;
  }
  if (hasTray()) refreshTrayMenu(garnishHandlers);
  else createTray(garnishHandlers);
}

/**
 * The same `computer_stop` the page sends: the helper is killed and the grant
 * withdrawn, so the agent has to be allowed again before it touches the screen.
 */
async function confirmRevokeComputerUse(): Promise<void> {
  const prompt = revokeComputerUsePrompt();
  if (!(await askGuardPrompt(prompt))) return;
  await dispatchDesktopRuntime(frontWindow(), 'computer_stop', undefined);
  refreshTrayForComputerUse();
}

function handBackScreen(): void {
  handBackComputerUse();
  refreshTrayMenu(garnishHandlers);
}

function takeOverScreen(): void {
  takeOverComputerUse();
  refreshTrayMenu(garnishHandlers);
}

/** Null where the shell has no Quick Write, which today is everywhere but macOS. */
let quickWrite: QuickWriteService | null = null;

function startQuickWrite(): void {
  if (process.platform !== 'darwin') return;
  quickWrite = createQuickWriteService({
    bridge: {
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: [
        `--agi-app-version=${app.getVersion()}`,
        `--agi-app-origin=${CLOUD_APP_ORIGIN}`,
      ],
    },
    enabled: () => getPreferences().quickWriteEnabled,
    preferences: () => getPreferences().quickWrite,
    savePreferences: (next) => saveSettingsDurably({ quickWrite: next }),
    notify: (title, body) => createNativeNotification({ title, body }).show(),
    ownWindowInFront: () => {
      const focused = BrowserWindow.getFocusedWindow();
      return focused !== null && focused.webContents.id !== quickWrite?.panel.contentsId();
    },
    dictateInOwnApp: () => toggleGlobalDictation(mainWindow, showMainWindow),
    neverRead: (host) => host === new URL(CLOUD_APP_ORIGIN).hostname,
  });
  void quickWrite.apply();
}

/**
 * With Quick Write on, a press over another app starts a dictation there and
 * the next press ends it; over AGI Desktop it dictates into this app.
 */
async function dictateFromShortcut(): Promise<void> {
  if (quickWrite?.toggle()) return;
  await toggleGlobalDictation(mainWindow, showMainWindow);
}

const garnishHandlers = {
  onOpen: showMainWindow,
  onNewChat: openNewChat,
  onNewChatWindow: () => void newChatFromShortcut(),
  onQuickAsk: () => toggleQuickAsk(),
  onScreenshot: () => {
    const chat = windowInUse();
    void lendScreen(() => captureToChat(chat));
  },
  onWindowShot: () =>
    void captureWindowToChat(windowInUse(), () => frontWindowIdOutside(process.pid)),
  onVoice: () => void dictateFromShortcut(),
  onVoiceNewChat: () => void dictateNewChat(mainWindow, showNewChat),
  onPasteLast: () => void quickWrite?.pasteLast(),
  quickWriteOn: () => quickWrite !== null && getPreferences().quickWriteEnabled,
  onStopAgents: () => void stopAgentsFromShortcut(),
  onStopAll: () => void confirmStopAll(),
  onHandBackScreen: handBackScreen,
  onRevokeComputerUse: () => void confirmRevokeComputerUse(),
  onOpenSession: openLocalSession,
  onOpenAgiCode: () => openRoute(CLOUD_CODE_PAGE_ROUTE),
  onCheckForUpdates: () => void checkForCloudUpdate(),
  activity: trayActivity,
};

const garnishShortcutHandlers: GarnishShortcutHandlers = {
  onQuickAsk: garnishHandlers.onQuickAsk,
  onNewChat: garnishHandlers.onNewChatWindow,
  onScreenshot: garnishHandlers.onScreenshot,
  onWindowShot: garnishHandlers.onWindowShot,
  onVoice: garnishHandlers.onVoice,
  onVoiceNewChat: garnishHandlers.onVoiceNewChat,
  onPasteLast: garnishHandlers.onPasteLast,
  onStop: garnishHandlers.onStopAgents,
};

function applyGarnishShortcuts(): void {
  unregisterGarnishShortcuts();
  registerGarnishShortcuts(garnishShortcutHandlers);
}

function retryHeldShortcuts(): void {
  if (retryTakenShortcuts()) refreshTrayMenu(garnishHandlers);
}

/**
 * What the hosted settings panel sees.
 *
 * The status is read back from the registration rather than assumed from the
 * write: a chord the OS refused is a preference that saved and a shortcut that
 * does not work, and the panel has to be able to say which.
 */
function hostPreferencesState(): HostPreferencesState {
  const preferences = getPreferences();
  const shortcuts = shortcutsInForce();
  const registrations = shortcutRegistrations();

  return {
    preferences: {
      launchAtLogin: isLaunchAtLoginEnabled(),
      showInMenuBar: preferences.showInMenuBar,
      cliPath: preferences.cliPath,
      sessionCompletionAlerts: preferences.sessionCompletionAlerts,
      sessionApprovalAlerts: preferences.sessionApprovalAlerts,
      quickAskShortcut: shortcuts.quickAskShortcut,
      newChatShortcut: shortcuts.newChatShortcut,
      screenshotShortcut: shortcuts.screenshotShortcut,
      windowShotShortcut: shortcuts.windowShotShortcut,
      voiceShortcut: shortcuts.voiceShortcut,
      voiceNewChatShortcut: shortcuts.voiceNewChatShortcut,
      stopShortcut: shortcuts.stopShortcut,
      agentNotifications: preferences.agentNotifications,
      ...(process.platform === 'darwin'
        ? {
            quickWriteEnabled: preferences.quickWriteEnabled,
            quickWrite: preferences.quickWrite,
            pasteLastShortcut: shortcuts.pasteLastShortcut,
          }
        : {}),
      preventSleepWhileRunning: preferences.preventSleepWhileRunning,
      worktreeBranchPrefix: preferences.worktreeBranchPrefix,
      worktreeLocation: preferences.worktreeLocation,
      askWhereToSave: preferences.askWhereToSave,
      downloadFolder: preferences.downloadFolder,
      ...(autoUpdateSupported()
        ? { pauseUpdatesOnLowData: preferences.pauseUpdatesOnLowData }
        : {}),
      autoArchiveIdleDays: preferences.autoArchiveIdleDays,
      terminal: preferences.terminal,
      ...(agiCodeAvailable() ? { agiCode: preferences.agiCode } : {}),
    },
    shortcutStatus: Object.fromEntries(
      SHORTCUT_KEYS.map((key) => [
        hostShortcutKeyFor(key),
        shortcuts[key] === ''
          ? 'off'
          : (registrations.find((registration) => registration.key === key)?.status ?? 'off'),
      ]),
    ) as HostPreferencesState['shortcutStatus'],
  };
}

/**
 * The program named here is started with the user's account on every coding
 * session and every status check, and the page asking to change it is a
 * website. So a new path is resolved and shown to the user in main, and only
 * the path they confirmed is saved.
 */
const PROGRAM_PATH_SHOWN = { head: 400, tail: 200 };
const PAIRING_CODE_SHOWN = { head: 40, tail: 0 };

/**
 * A yes or no this window asks because a page changed a preference. The
 * subject keeps a page from raising the same question again the moment it is
 * cancelled, or several at once (`nativeQuestions.ts`).
 */
async function confirmPreference(
  window: BrowserWindow | null,
  key: string,
  options: Electron.MessageBoxOptions,
): Promise<boolean> {
  const subject = { group: 'host-preference', key, quietAfterCancel: true };
  const result = await askNativeQuestion(window, subject, options);
  if (result.notAsked !== undefined) throw new SettingRefused(NOT_ASKED_MESSAGES[result.notAsked]);
  return result.response === 1;
}

/**
 * Clearing the path changes which program runs every coding session just as
 * naming one does: from the one the user confirmed to the one that comes with
 * this app, or to whatever is called `agi` on this app's PATH when none does.
 * So it is asked too, saying which program is being given up.
 */
async function confirmBuiltInCli(window: BrowserWindow | null, current: string): Promise<boolean> {
  return confirmPreference(window, 'cli-path built-in', {
    type: 'question',
    buttons: ['Cancel', 'Use the built-in CLI'],
    defaultId: 0,
    cancelId: 0,
    title: 'Go back to the built-in AGI CLI?',
    message: 'Stop using the program you chose for coding sessions?',
    detail: [
      `${PRODUCT_NAMES.desktop} will run the AGI CLI that comes with this app for every coding session, or the program named agi on this app's PATH when this build carries none.`,
      `Program in use now: ${shownValue(current, PROGRAM_PATH_SHOWN)}`,
    ].join('\n\n'),
    noLink: true,
  });
}

/**
 * Opening at login keeps this app, and the page it loads, running from every
 * login on. Turning it on is asked here; turning it off is not.
 */
async function confirmLaunchAtLogin(window: BrowserWindow | null): Promise<boolean> {
  return confirmPreference(window, 'launch-at-login', {
    type: 'question',
    buttons: ['Cancel', 'Open at login'],
    defaultId: 0,
    cancelId: 0,
    title: `Open ${PRODUCT_NAMES.desktop} at login?`,
    message: `Open ${PRODUCT_NAMES.desktop} each time you log in to this computer?`,
    detail:
      "It starts when you log in and keeps running until you quit it. You can turn this off in Settings, or in your system's login items.",
    noLink: true,
  });
}

/**
 * Turning this on lets a held key write into whatever app is in front, so it
 * is asked here, where a page cannot answer.
 */
async function confirmQuickWrite(window: BrowserWindow | null): Promise<boolean> {
  return confirmPreference(window, 'quick-write', {
    type: 'question',
    buttons: ['Cancel', 'Turn On Quick Write'],
    defaultId: 0,
    cancelId: 0,
    title: 'Turn on Quick Write?',
    message: 'Write into other apps with a held key?',
    detail: [
      `While Quick Write is on, ${PRODUCT_NAMES.desktop} notices when you hold its keys. It does not keep what you type.`,
      'When you ask it to clean up or write, your words, the text you selected and the kind of app are sent to AGI and the model that answers. It asks before it reads a window. It never types into password fields, password managers or terminals.',
      `macOS asks you to allow Accessibility and Microphone for ${PRODUCT_NAMES.desktop}.`,
    ].join('\n\n'),
    noLink: true,
  });
}

/** A page may add protection by itself; taking some away is the person's to say. */
async function confirmLooserQuickWrite(
  window: BrowserWindow | null,
  opens: string,
): Promise<boolean> {
  return confirmPreference(window, `quick-write: ${opens}`, {
    type: 'question',
    buttons: ['Cancel', 'Allow'],
    defaultId: 0,
    cancelId: 0,
    title: 'Change what Quick Write may do?',
    message: 'Allow this again?',
    detail: opens,
    noLink: true,
  });
}

/**
 * AGI Code runs an agent that changes files and runs commands, and it keeps
 * its own list of trusted folders. Both are said here, where a page cannot
 * answer for the person.
 */
async function confirmAgiCode(window: BrowserWindow | null): Promise<boolean> {
  return confirmPreference(window, 'agi-code', {
    type: 'question',
    buttons: ['Cancel', 'Turn On AGI Code'],
    defaultId: 0,
    cancelId: 0,
    title: 'Turn on AGI Code?',
    message: `Open AGI Code in ${PRODUCT_NAMES.desktop}?`,
    detail: `AGI Code works on projects on this computer. It asks before it trusts a folder and before it changes a file or runs a command. Folders you allowed in ${PRODUCT_NAMES.desktop} do not count there, so it asks for each one again. Its threads stay on this computer.`,
    noLink: true,
  });
}

async function confirmTurnOffAgiCode(window: BrowserWindow | null): Promise<boolean> {
  return confirmPreference(window, 'agi-code', {
    type: 'warning',
    buttons: ['Cancel', 'Stop and Turn Off'],
    defaultId: 0,
    cancelId: 0,
    title: 'Turn off AGI Code?',
    message: 'A turn is still running in AGI Code.',
    detail: 'It stops where it is. Your threads and the changes it already made are kept.',
    noLink: true,
  });
}

async function confirmCliPath(
  window: BrowserWindow | null,
  requested: string,
  current: string,
): Promise<string | null> {
  if (requested === '') return (await confirmBuiltInCli(window, current)) ? '' : null;
  if (requested.includes(path.sep) && !path.isAbsolute(requested)) {
    throw new SettingRefused('Enter the full path to the AGI CLI, or just its name.');
  }
  const resolved = resolveBinaryPath(requested);
  if (!resolved) {
    throw new SettingRefused(`No program this computer can run was found at ${requested}.`);
  }
  let target = resolved;
  try {
    target = realpathSync(resolved);
  } catch {
    target = resolved;
  }
  const options = {
    type: 'warning' as const,
    buttons: ['Cancel', 'Use this program'],
    defaultId: 0,
    cancelId: 0,
    title: 'Use this program as the AGI CLI?',
    message: 'Run this program for coding sessions?',
    detail: [
      `${PRODUCT_NAMES.desktop} starts this program to check its version and to run every coding session. It runs with your account: it can read and change files in the folders you approve and start other programs. Use it only if you set this path yourself.`,
      `The path a page asked for. ${NOT_THIS_APP}`,
      [
        `Program: ${shownValue(resolved, PROGRAM_PATH_SHOWN)}`,
        ...(target === resolved ? [] : [`It links to: ${shownValue(target, PROGRAM_PATH_SHOWN)}`]),
      ].join('\n'),
    ].join('\n\n'),
    noLink: true,
  };
  return (await confirmPreference(window, `cli-path ${resolved}`, options)) ? resolved : null;
}

async function chooseFolder(
  window: BrowserWindow | null,
  title: string,
  current: string,
): Promise<string | null> {
  const options = {
    title,
    buttonLabel: 'Use This Folder',
    properties: ['openDirectory' as const, 'createDirectory' as const],
    ...(current === '' ? {} : { defaultPath: current }),
  };
  const result = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options);
  const selected = result.filePaths[0];
  if (result.canceled || !selected) return null;
  try {
    return realpathSync(selected);
  } catch {
    return selected;
  }
}

const STOP_SHORTCUT_REQUIRED =
  'Stop Agents keeps a shortcut: it is how you stop an agent that is controlling the screen, from whatever app is in front. Choose one of the listed shortcuts instead.';

function shortcutWriteRefusal(key: ShortcutKey, requested: string): string {
  return requested === NO_HOST_SHORTCUT
    ? STOP_SHORTCUT_REQUIRED
    : `${SHORTCUT_LABELS[key]} takes only one of the listed shortcuts. A shortcut is registered for every app on this computer, so this app does not take one a page names.`;
}

async function writeHostPreferences(
  window: BrowserWindow | null,
  patch: Partial<HostPreferences>,
): Promise<HostPreferencesState> {
  const before = getPreferences();

  for (const key of SHORTCUT_KEYS) {
    const requested = patch[key];
    if (
      typeof requested === 'string' &&
      !pageMayWriteShortcut(key, requested, getShortcuts()[key])
    ) {
      throw new SettingRefused(shortcutWriteRefusal(key, requested));
    }
  }

  const shortcutPatch = Object.fromEntries(
    SHORTCUT_KEYS.filter((key) => typeof patch[key] === 'string').map((key) => [key, patch[key]]),
  );
  if (Object.keys(shortcutPatch).length > 0) {
    const refusal = changeGarnishShortcuts(shortcutPatch, garnishShortcutHandlers);
    refreshTrayMenu(garnishHandlers);
    if (refusal) throw new SettingRefused(refusal);
  }

  if (
    typeof patch.launchAtLogin === 'boolean' &&
    patch.launchAtLogin !== isLaunchAtLoginEnabled() &&
    (!patch.launchAtLogin || (await confirmLaunchAtLogin(window)))
  ) {
    setLaunchAtLogin(patch.launchAtLogin);
  }

  if (patch.agentNotifications && typeof patch.agentNotifications === 'object') {
    saveSettingsDurably({
      agentNotifications: normalizeAgentNotifications(patch.agentNotifications),
    });
  }

  if (typeof patch.cliPath === 'string' && patch.cliPath.trim() !== before.cliPath) {
    const confirmed = await confirmCliPath(window, patch.cliPath.trim(), before.cliPath);
    if (confirmed !== null) saveSettingsDurably({ cliPath: confirmed });
  }

  if (typeof patch.showInMenuBar === 'boolean' && patch.showInMenuBar !== before.showInMenuBar) {
    saveSettingsDurably({ showInMenuBar: patch.showInMenuBar });
    syncTray();
  }

  if (isSessionCompletionAlerts(patch.sessionCompletionAlerts)) {
    saveSettingsDurably({ sessionCompletionAlerts: patch.sessionCompletionAlerts });
  }

  if (typeof patch.sessionApprovalAlerts === 'boolean') {
    saveSettingsDurably({ sessionApprovalAlerts: patch.sessionApprovalAlerts });
  }

  if (typeof patch.worktreeBranchPrefix === 'string') {
    const prefix = patch.worktreeBranchPrefix.trim();
    if (!isWorktreeBranchPrefix(prefix)) {
      throw new SettingRefused(
        `Use letters, numbers, dots, dashes and slashes, up to ${MAX_WORKTREE_BRANCH_PREFIX_LENGTH} characters, starting with a letter or number.`,
      );
    }
    saveSettingsDurably({ worktreeBranchPrefix: prefix });
  }

  if (typeof patch.worktreeLocation === 'string') {
    if (patch.worktreeLocation === '') saveSettingsDurably({ worktreeLocation: '' });
    else {
      const chosen = await chooseFolder(
        window,
        'Choose where new worktrees go',
        before.worktreeLocation,
      );
      if (chosen !== null) saveSettingsDurably({ worktreeLocation: chosen });
    }
    if (getPreferences().worktreeLocation !== before.worktreeLocation) applyWorktreesRootChange();
  }

  if (typeof patch.askWhereToSave === 'boolean') {
    saveSettingsDurably({ askWhereToSave: patch.askWhereToSave });
  }

  if (typeof patch.downloadFolder === 'string') {
    const chosen =
      patch.downloadFolder === ''
        ? ''
        : await chooseFolder(window, 'Choose where downloads go', before.downloadFolder);
    if (chosen !== null) saveSettingsDurably({ downloadFolder: chosen });
  }

  if (typeof patch.pauseUpdatesOnLowData === 'boolean') {
    saveSettingsDurably({ pauseUpdatesOnLowData: patch.pauseUpdatesOnLowData });
    if (!patch.pauseUpdatesOnLowData) void checkForAutoUpdate();
  }

  if (isAutoArchiveIdleDays(patch.autoArchiveIdleDays)) {
    saveSettingsDurably({ autoArchiveIdleDays: patch.autoArchiveIdleDays });
  }

  if (typeof patch.terminal === 'object' && patch.terminal !== null) {
    saveSettingsDurably({
      terminal: normalizeTerminalPreferences(patch.terminal, before.terminal),
    });
  }

  if (typeof patch.preventSleepWhileRunning === 'boolean') {
    saveSettingsDurably({ preventSleepWhileRunning: patch.preventSleepWhileRunning });
    syncWorkKeeper();
  }

  if (
    typeof patch.quickWriteEnabled === 'boolean' &&
    patch.quickWriteEnabled !== before.quickWriteEnabled &&
    (!patch.quickWriteEnabled || (await confirmQuickWrite(window)))
  ) {
    saveSettingsDurably({ quickWriteEnabled: patch.quickWriteEnabled });
    if (patch.quickWriteEnabled) systemPreferences.isTrustedAccessibilityClient(true);
    await quickWrite?.apply();
    if (hasTray()) refreshTrayMenu(garnishHandlers);
  }

  if (typeof patch.quickWrite === 'object' && patch.quickWrite !== null) {
    const current = getPreferences().quickWrite;
    const requested = normalizeQuickWritePreferences(patch.quickWrite, current);
    if (clashingQuickWriteModes(requested.chords).length > 0) {
      throw new SettingRefused('Two Quick Write actions cannot use the same key.');
    }
    const next = pageMayWriteQuickWrite(requested, current);
    const opens = quickWriteLoosening(next, current);
    if (opens !== null) {
      if (!(await confirmLooserQuickWrite(window, opens))) return hostPreferencesState();
      // The answer was about what was saved then. A protection added while the
      // question waited stays.
      if (!isDeepStrictEqual(getPreferences().quickWrite, current)) return hostPreferencesState();
    }
    saveSettingsDurably({ quickWrite: next });
    await quickWrite?.apply();
  }

  if (
    typeof patch.agiCode === 'boolean' &&
    patch.agiCode !== before.agiCode &&
    (!patch.agiCode || (agiCodeAvailable() && (await confirmAgiCode(window))))
  ) {
    if (!patch.agiCode) {
      const turns = await agiCodeRunningTurns();
      if (turns !== 0 && !(await confirmTurnOffAgiCode(window))) return hostPreferencesState();
    }
    saveSettingsDurably({ agiCode: patch.agiCode });
    if (!patch.agiCode) await stopAgiCode();
  }

  return hostPreferencesState();
}

function openProductHelp(): void {
  openExternally(`${CLOUD_APP_ORIGIN}${HELP_PATH}`);
}

function openWhatsNew(): void {
  openExternally(`${CLOUD_APP_ORIGIN}${WHATS_NEW_PATH}`);
}

function openSupport(): void {
  openExternally(`${CLOUD_APP_ORIGIN}${SUPPORT_PATH}`);
}

/**
 * Help > Troubleshooting > Clear Cache and Restart. It drops what the app
 * downloaded and keeps what the person owns: cookies (the sign-in), local
 * storage, IndexedDB and service workers (which hold the push subscription)
 * are left alone, as are settings and folder permissions, which live outside
 * the session.
 */
async function clearCacheAndRestart(): Promise<void> {
  const parent = frontWindow();
  const confirmed = await holdScreenWhileAsking(parent, async () => {
    const choice = await showNativeMessage(parent, {
      type: 'question',
      buttons: ['Cancel', 'Clear and Restart'],
      defaultId: 0,
      cancelId: 0,
      title: 'Clear the cache and restart?',
      message: `${PRODUCT_NAMES.desktop} deletes the files it downloaded, then restarts.`,
      detail:
        'You stay signed in, and your chats, settings and folder permissions are kept. The first load after the restart is slower while the app downloads its files again.',
      noLink: true,
    });
    return choice.response === 1 && (await mayEndEverything());
  });
  if (!confirmed) return;
  const closing = beginClosing();

  const cloudSession = session.fromPartition(REMOTE_SESSION_PARTITION);
  try {
    await Promise.all([
      cloudSession.clearCache(),
      cloudSession.clearCodeCaches({}),
      cloudSession.clearStorageData({ storages: ['shadercache', 'cachestorage'] }),
    ]);
  } catch (error) {
    closing.giveUp();
    console.warn('[troubleshooting] clearing the cache failed:', error);
    await showNativeMessage(frontShellWindow() ?? mainWindow, {
      type: 'warning',
      buttons: ['OK'],
      title: 'Cache not cleared',
      message: `${PRODUCT_NAMES.desktop} could not clear its cache, so it did not restart.`,
      noLink: true,
    }).catch(() => undefined);
    return;
  }
  if (!closing.quit()) return;
  restartAfterQuit = true;
  app.quit();
}

async function showOpenSourceNotices(): Promise<void> {
  const failure = await openOpenSourceNotices(
    openSourceNoticesPath({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      buildOutputDir: __dirname,
    }),
    (target) => shell.openPath(target),
  );
  if (failure === null) return;
  await showNativeMessage(mainWindow, {
    type: 'info',
    buttons: ['OK'],
    title: 'Open-Source Licenses',
    message: 'The licenses file could not be opened',
    detail: `Reinstall ${PRODUCT_NAMES.desktop} to restore it.`,
    noLink: true,
  }).catch(() => undefined);
}

/**
 * The window a menu command acts on: the one in front, and the primary only
 * when nothing is. A menu bar belongs to the front window, so sending Back or
 * Toggle Sidebar to the first window ever created would act on a surface the
 * user is not looking at.
 */
function frontWindow(): BrowserWindow | null {
  const focused = BrowserWindow.getFocusedWindow();
  if (focused && shellWindows.has(focused.id) && !focused.isDestroyed()) return focused;
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

/**
 * A menu item the page is the only thing that can carry out. The window is
 * raised first: choosing Toggle Sidebar from the menu bar while the window is
 * behind something else would otherwise change a surface the user cannot see.
 */
function sendHostCommand(command: HostCommand): void {
  const target = frontWindow();
  const chord = AGI_CODE_COMMAND_CHORDS[command];
  if (target && chord && pressInAgiCode(target, chord)) return;
  if (!target) {
    showMainWindow();
    if (mainWindow && showsTrustedPage(mainWindow.webContents)) {
      mainWindow.webContents.send(ELECTRON_IPC_CHANNELS.hostCommand, command);
    }
    return;
  }
  focusWindow(target.id);
  if (showsTrustedPage(target.webContents)) {
    target.webContents.send(ELECTRON_IPC_CHANNELS.hostCommand, command);
  }
}

/** A menu item with a chord of its own does in AGI Code what the chord does there. */
function inAgiCodeOr(id: string, inApp: () => void): () => void {
  const chord = HOST_MENU_SHORTCUTS.find((shortcut) => shortcut.id === id)?.accelerator;
  return () => {
    const target = frontWindow();
    if (target && chord && pressInAgiCode(target, chord)) return;
    inApp();
  };
}

function askPageForAgiCode(window: BrowserWindow, place: AgiCodeAsk): void {
  if (!showsTrustedPage(window.webContents)) return;
  window.webContents.send(DESKTOP_RUNTIME_EVENT_CHANNEL, { kind: 'agi-code-ask', place });
}

function openSettingsInFront(): void {
  const target = frontWindow();
  if (target && agiCodeIsInFront(target)) askPageForAgiCode(target, 'settings');
  else void openSettings();
}

/** The chords AGI Code never sees, by the name they have in the menu. */
const APP_SHORTCUTS: Readonly<Record<string, () => void>> = {
  'host-new-window': openNewWindow,
  'host-settings': openSettingsInFront,
  'host-actual-size': () => applyZoomLevel(0),
  'host-zoom-in': () => stepZoomLevel(1),
  'host-zoom-out': () => stepZoomLevel(-1),
};

function goBack(): void {
  const history = frontWindow()?.webContents.navigationHistory;
  if (history?.canGoBack()) history.goBack();
}

function goForward(): void {
  const history = frontWindow()?.webContents.navigationHistory;
  if (history?.canGoForward()) history.goForward();
}

/**
 * Zoom is a preference, not a property of one window: the stored level is what
 * every window reapplies on load, so a window opened later is at the size the
 * user chose rather than at the default.
 */
function applyZoomLevel(level: number): void {
  const clamped = clampZoomLevel(level);
  saveSettings({ zoomLevel: clamped });
  for (const entry of liveWindows()) applyZoomLevelToPage(entry.win.webContents, clamped);
  followLookInAgiCode();
}

function stepZoomLevel(steps: number): void {
  applyZoomLevel(getPreferences().zoomLevel + steps * ZOOM_LEVEL_STEP);
}

async function cloudUpdateAvailability(): Promise<DesktopCloudUpdateAvailability> {
  let update: DesktopCloudUpdateAvailability;
  try {
    update = await checkDesktopCloudUpdate(app.getVersion(), installedMacArchitecture());
  } catch (error) {
    if (downloadedUpdate() === null) throw error;
    update = {
      available: false,
      currentVersion: app.getVersion(),
      version: '',
      downloadUrl: desktopCloudInstallerDownloadUrl(installedMacArchitecture()),
      metadataError: `${PRODUCT_NAMES.desktop} could not check the latest published version.`,
    };
  }
  const staged = downloadedUpdate();
  if (update.available && staged === null) await checkForAutoUpdate();
  const nativeUpdateState = autoUpdateState();
  const readyVersion = downloadedUpdate();
  return {
    ...update,
    ...(readyVersion !== null
      ? { available: true, version: readyVersion, stagedVersion: readyVersion || null }
      : {}),
    nativeUpdateState,
    installsAutomatically: nativeUpdateState === 'downloading' || readyVersion !== null,
    downloading: nativeUpdateState === 'downloading',
    readyToInstall: readyVersion !== null,
    ...(update.available && readyVersion === null && autoUpdateWaiting()
      ? { waitingForNetwork: true }
      : {}),
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Installing quits the app, so a restart asks first about work a quit would
 * stop, in the quit guard's own words. Declined, the update waits and installs
 * on the next quit, which asks the same question.
 */
async function restartToUpdate(): Promise<HostRestartOutcome> {
  if (downloadedUpdate() === null) return 'not-ready';
  if (!(await mayEndEverything())) return 'deferred';
  const closing = beginClosing();
  closingToInstall = closing;
  try {
    await stopAgiCode();
    if (!closing.quit() || !(await closeEveryWindow(closing))) return 'deferred';
    installDownloadedUpdate();
  } catch (error) {
    stayOpen(closing);
    throw error;
  }
  return 'restarting';
}

function announceUpdateReady(version: string): void {
  sendRuntimeEvent({ kind: 'update-ready', version });
  if (!Notification.isSupported()) return;
  const notification = createNativeNotification({
    title: `${PRODUCT_NAMES.desktop} update ready`,
    body: `${version ? `Version ${version}` : 'An update'} is downloaded. Restart ${PRODUCT_NAMES.desktop} to finish updating.`,
    actions: [{ type: 'button', text: 'Relaunch to update' }],
  });
  notification.on('action', () => void restartToUpdate());
  notification.on('click', () => void checkForCloudUpdate());
  notification.show();
}

function announceKeptOutOfTrash(folder: string): void {
  if (!Notification.isSupported()) return;
  const notification = createNativeNotification({
    title: 'An earlier version is not in the Trash',
    body: `The Trash did not take it, so ${PRODUCT_NAMES.desktop} keeps it and tries again at its next start. Click to see it.`,
  });
  notification.on('click', () => void shell.openPath(folder));
  notification.show();
}

async function checkForCloudUpdate(): Promise<void> {
  let prompt: DesktopUpdatePrompt;
  try {
    const update = await cloudUpdateAvailability();
    recordDesktopEvent({ domain: 'updater', outcome: 'ok' });
    prompt = desktopUpdatePrompt({ ...update, downloadFailed: autoUpdateDownloadFailed() });
    const chosen = await showUpdatePrompt(prompt);
    if (prompt.restartButton !== null && chosen === prompt.restartButton) {
      await restartToUpdate();
    } else if (prompt.downloadButton !== null && chosen === prompt.downloadButton) {
      await shell.openExternal(update.downloadUrl);
    }
    return;
  } catch (error) {
    recordDesktopEvent({ domain: 'updater', outcome: 'failed', cause: 'network' });
    prompt = desktopUpdatePrompt({
      failure: updateFailureOf(error),
    });
  }
  await showUpdatePrompt(prompt);
}

function updateFailureOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function showUpdatePrompt(prompt: DesktopUpdatePrompt): Promise<number> {
  const options = {
    type: prompt.type,
    title: prompt.title,
    message: prompt.message,
    detail: prompt.detail,
    buttons: [...prompt.buttons],
    defaultId: 0,
    ...(prompt.buttons.length > 1 ? { cancelId: prompt.buttons.length - 1, noLink: true } : {}),
  };
  const result = await showNativeMessage(mainWindow, options);
  return result.response;
}

function installMenu(): void {
  installAppMenu(
    {
      agiCodeInFront: () => {
        const target = frontWindow();
        return target !== null && agiCodeIsInFront(target);
      },
      newChat: inAgiCodeOr('host-new-chat', openNewChatInFront),
      newWindow: openNewWindow,
      openCurrentChatInNewWindow,
      copyConversationUrl: copyCurrentConversationUrl,
      openConversationInNewWindow: openFocusedConversationInNewWindow,
      hasFocusedConversation: () => focusedConversationRoute() !== null,
      isFrontWindowOnTop: () => frontShellWindow()?.isAlwaysOnTop() ?? null,
      setFrontWindowOnTop,
      toggleQuickAsk: garnishHandlers.onQuickAsk,
      captureScreenshot: garnishHandlers.onScreenshot,
      openSettings: openSettingsInFront,
      openLogs: openLogsFolder,
      copyDiagnostics,
      clearCacheAndRestart: () => void clearCacheAndRestart(),
      openProductHelp,
      openWhatsNew,
      openSupport,
      openOpenSourceNotices: () => void showOpenSourceNotices(),
      checkForUpdates: garnishHandlers.onCheckForUpdates,
      sendHostCommand,
      goBack: inAgiCodeOr('host-back', goBack),
      goForward: inAgiCodeOr('host-forward', goForward),
      setZoomLevel: applyZoomLevel,
      stepZoomLevel,
      takeOverScreen,
      handBackScreen,
      stopScreenControl: () => void stopComputerUse(),
      closeAllWindows: closeAllShellWindows,
      minimizeAllWindows: minimizeAllShellWindows,
      zoomAllWindows: zoomAllShellWindows,
      fillWindow: fillFrontWindow,
      centerWindow: centerFrontWindow,
      moveWindow: moveFrontWindow,
      terminalAvailable: () => frontTerminalPane().available,
      terminalOpen: () => frontTerminalPane().open,
      sideChatAvailable: () => frontPane(sideChatPanes).available,
      sideChatOpen: () => frontPane(sideChatPanes).open,
      codePane: (pane) => frontPane(codePanes[pane]),
      hasPreviousWindowSize: frontWindowHasPreviousSize,
      returnToPreviousSize: returnFrontWindowToPreviousSize,
      arrangeWindows: arrangeFrontWindows,
      arrangeInFront: arrangeWindowsInFront,
      frontWindowIsInSet: () => {
        const win = frontShellWindow();
        return win !== null && windowsInSet.has(win.id);
      },
      removeWindowFromSet: removeFrontWindowFromSet,
      shellWindows: () =>
        liveWindows().map((entry) => ({
          id: entry.win.id,
          title: entry.win.getTitle() || PRODUCT_NAMES.desktop,
          focused: entry.win.isFocused(),
        })),
      focusShellWindow: focusWindow,
    },
    {
      quickAsk: getShortcuts().quickAskShortcut,
      screenshot: getShortcuts().screenshotShortcut,
    },
    computerUsePhase(),
  );
}

settleAppIdentity(app);

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  if (!runsBesideInstalledCopy(app)) app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME);

  const launchLink = process.argv.find((arg) => arg.startsWith(`${DEEP_LINK_SCHEME}://`));
  if (launchLink) coldStartDeepLinks.push(launchLink);

  app.on('second-instance', (_event, argv) => {
    const link = argv.find((arg) => arg.startsWith(`${DEEP_LINK_SCHEME}://`));
    if (link) deliverDeepLink(link);
    showMainWindow();
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    deliverDeepLink(url);
  });

  void app.whenReady().then(() => {
    if (!app.isPackaged && app.dock) {
      const icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'app-icon.png'));
      if (!icon.isEmpty()) app.dock.setIcon(icon);
    }
    // `isTrustedSender` decides who may call these handlers.
    recordDesktopEvent({ domain: 'launch', outcome: 'started' });
    registerIpcHandlers();
    signedInAccount = readShellWindowState().lastAccount;
    onShellIdentityReported((identity) => adoptReportedAccount(accountFingerprint(identity)));
    onShellIdentityReported(() => {
      if (agiCodeIsRunning()) void syncMachineAccount();
    });
    onShellIdentityReported((identity) =>
      followSignedInState(identity.signedIn, accountFingerprint(identity)),
    );
    onShellIdentityReported((identity) => quickWrite?.accountIs(accountFingerprint(identity)));
    installAboutPanel();
    nativeTheme.themeSource = getPreferences().appearance;
    nativeTheme.on('updated', paintWindowsForTheme);
    configureSession(session.fromPartition(REMOTE_SESSION_PARTITION));

    deepLinkQueue = mergeDeepLinkQueues(
      loadDeepLinkQueue(deepLinkQueuePath(), Date.now()),
      deepLinkQueue,
    );
    appReady = true;
    createMainWindow();
    offerAppsFolderMove().catch((error: unknown) =>
      console.warn('[applications-folder] the offer could not be shown:', error),
    );
    for (const link of coldStartDeepLinks.splice(0)) deliverDeepLink(link);

    trayComputerUseState = computerUseTrayState();
    syncTray();
    installMenu();
    installDockMenu({
      newChat: garnishHandlers.onNewChat,
      newWindow: openNewWindow,
      toggleQuickAsk: garnishHandlers.onQuickAsk,
    });
    // The Window menu says whether the front window is on a conversation, so it
    // is rebuilt when the front window changes rather than once at launch.
    app.on('browser-window-focus', () => {
      installMenu();
      retryHeldShortcuts();
    });
    app.on('browser-window-blur', installMenu);
    syncLaunchAtLogin();
    applyGarnishShortcuts();
    powerMonitor.on('resume', retryHeldShortcuts);
    powerMonitor.on('unlock-screen', retryHeldShortcuts);

    configureSimulator({
      onChange: (status) => sendRuntimeEvent({ kind: 'simulator-changed', status }),
    });

    configureRemoteControl(
      (state) => {
        sendRuntimeEvent({ kind: 'remote-control-changed', state });
        syncWorkKeeper();
      },
      () => {
        showMainWindow();
        return mainWindow;
      },
    );
    configureComputerUse({
      onChange: () => {
        sendRuntimeEvent({ kind: 'computer-use-changed', status: computerUseStatus() });
        installMenu();
        refreshTrayForComputerUse();
      },
      onNotificationClick: showMainWindow,
      onResumeOwed: (driver) => {
        if (driver && !driver.isDestroyed() && showsTrustedPage(driver.webContents)) {
          driver.webContents.send(DESKTOP_RUNTIME_EVENT_CHANNEL, {
            kind: 'computer-use-handed-back',
          });
        }
      },
    });
    configureDevicePrompts((open, stepIds) =>
      sendRuntimeEvent({ kind: 'device-prompt-changed', open, stepIds }),
    );
    openWorkRecord(path.join(app.getPath('userData'), 'device-work.json'));
    const tellOfCommands = () => sendRuntimeEvent({ kind: 'background-commands-changed' });
    configureShellRuns(tellOfCommands);
    watchLeftCommands(tellOfCommands);
    const codeSessionActivity = createCodeSessionActivity({
      sessionTitle: async (rootId, threadId) =>
        (await readDeveloperSession(rootId, threadId)).session.title.slice(
          0,
          REMOTE_CODE_LIMITS.messageLength,
        ) || null,
      remoteControlActive,
      mayReportRoot: (rootId) => agentAllowedIn(rootId),
      report: reportCodeSessionActivity,
    });
    const toTrash = (copy: string) => shell.trashItem(copy);
    configurePreviousVersions(toTrash);
    const earlierVersions = path.join(app.getPath('userData'), 'earlier-versions');
    void configureCommandVersions({
      folder: earlierVersions,
      trash: toTrash,
      notTaken: () => announceKeptOutOfTrash(earlierVersions),
    });
    configureBrowserPane({ emit: (state) => sendRuntimeEvent({ kind: 'browser-pane', state }) });
    configureAgiCode({
      enabled: () => getPreferences().agiCode,
      emit: (window, state) => {
        if (showsTrustedPage(window.webContents)) {
          window.webContents.send(DESKTOP_RUNTIME_EVENT_CHANNEL, { kind: 'agi-code', state });
        }
        agiCodeWork.watch();
      },
      openExternally,
      look: () => ({
        dark: nativeTheme.shouldUseDarkColors,
        zoomLevel: getPreferences().zoomLevel,
      }),
      ask: askPageForAgiCode,
      runShortcut: (_window, id) => APP_SHORTCUTS[id]?.(),
      onFrontChange: installMenu,
      agentEnvironment: agentProgramEnvironment,
      syncAccount: syncMachineAccount,
    });
    configureDeveloperSessions({
      emit: (rootId, event) => {
        noteBackgroundSessionEvent(rootId, event);
        sendRuntimeEvent({ kind: 'developer-session', rootId, event });
        relayDeveloperSessionEvent(rootId, event);
        agentNotifier.handle(rootId, event, noteLocalRoutineEvent(rootId, event).notify);
        noteDispatcherSessionEvent(rootId, event);
        codeSessionActivity(rootId, event).catch((error: unknown) =>
          console.warn('[code-session-activity] could not deliver activity:', error),
        );
      },
      resolveBinary: () => getPreferences().cliPath,
      mayRunIn: (root) => agentAllowedIn(root.id),
      workspaceConsentAtMs: (root) => agentConsentAt(root.id),
      accountBridge: { readShellIdentity, approveDeviceCode },
      spawn: spawnTrackedDeveloperRuntime,
      answersUserInput: (rootId, threadId) =>
        windowAnswersUserInput() || phoneWatchesSession(rootId, threadId),
      worktreesRoot: () => getPreferences().worktreeLocation,
      onTerminalEvent: (event) => sendRuntimeEvent({ kind: 'developer-terminal', ...event }),
    });

    void startLocalRoutines((rootId, event) => agentNotifier.handle(rootId, event)).catch(
      (error: unknown) => console.warn('[local-routines] unavailable:', error),
    );

    configureQuickAskBridge({
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: [
        `--agi-app-version=${app.getVersion()}`,
        `--agi-app-origin=${CLOUD_APP_ORIGIN}`,
      ],
    });
    configureQuickAskHandoff(openRouteFromQuickAsk);
    startQuickWrite();
    setTimeout(warmUpQuickAsk, QUICK_ASK_WARMUP_MS).unref?.();
    if (autoUpdateSupported()) {
      startAutoUpdate(
        installedMacArchitecture(),
        announceUpdateReady,
        stayOpenAfterFailedInstall,
        async () => getPreferences().pauseUpdatesOnLowData && (await networkIsLowData()),
      );
    }
    void startPairingBridge();
    recordDesktopEvent({ domain: 'launch', outcome: 'ok' });

    app.on('activate', () => {
      showMainWindow();
    });
  });

  let quitDecisionOpen = false;

  /** Answers whether the app may quit now, after AGI Code closed its threads and database. */
  const settleQuit = async (): Promise<boolean> => {
    if (!(await mayEndEverything())) return false;
    const closing = beginClosing();
    try {
      await stopAgiCode();
    } catch (error) {
      closing.giveUp();
      throw error;
    }
    return closing.quit();
  };

  const nothingToAsk = () =>
    !agiCodeIsRunning() && quitPrompt(liveWorkWith(0)) === null && liveWindows().length < 2;

  app.on('before-quit', (event) => {
    if (quitConfirmed || nothingToAsk()) {
      appQuitting = true;
      return;
    }
    event.preventDefault();
    if (quitDecisionOpen) return;
    quitDecisionOpen = true;
    void settleQuit()
      .then((quits) => {
        if (quits) {
          app.quit();
          return;
        }
        if (liveWindows().length === 0 && process.platform !== 'darwin') showMainWindow();
      })
      .finally(() => {
        quitDecisionOpen = false;
      });
  });

  app.on('will-quit', () => {
    if (restartAfterQuit) app.relaunch();
    closeLocalPreview();
    shutDownSimulator();
    quickWrite?.stop();
    agiCodeWork.release();
    workKeeper.release();
    stopLocalRoutines();
    unregisterGarnishShortcuts();
    cancelAllShellRuns();
    stopRemoteControl();
    killAllDeveloperRuntimes();
    killAgiCodeNow();
    shutDownComputerUse();
    // After the programs were ended, so that only a crash leaves one marked as running.
    closeWorkRecord();
    void stopBrowserBridge();
  });

  app.on('window-all-closed', () => {
    if (process.platform === 'darwin') return;
    if (hasTray()) return;
    app.quit();
  });
}
