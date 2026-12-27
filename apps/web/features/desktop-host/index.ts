export {
  isDesktopHost,
  isLocalModeHost,
  readHostApp,
  useDesktopHost,
  useLocalModeHost,
} from './lib/host';
export {
  PRODUCT_HOME_PATH,
  codeDeepLink,
  conversationDeepLink,
  deepLinkDestination,
} from './lib/deep-links';
export {
  actOnAgiCode,
  hideAgiCode,
  noteAgiCodeSetting,
  onAgiCodeAsk,
  onAgiCodeState,
  openAgiCodeSettings,
  openAgiCodeThread,
  showAgiCode,
  useAgiCodePresence,
  type AgiCodePresence,
} from './lib/agi-code';
export { placeOf, useNativeViewPlace } from './lib/use-native-view-place';
export { notifyJobComplete, type DesktopJobNotification } from './lib/notify';
export {
  DesktopHostUnavailable,
  addDeveloperMemory,
  allowDeveloperSessions,
  answerDeveloperApproval,
  answerDeveloperUserInput,
  archiveDeveloperThread,
  unarchiveDeveloperThread,
  renameDeveloperThread,
  pinDeveloperThread,
  cancelLocalChat,
  deleteDeveloperThread,
  forkDeveloperThread,
  compactDeveloperThread,
  cancelDeveloperThreadSummary,
  cancelLocalCommand,
  capturePairedBrowser,
  discardDeveloperSessionChanges,
  clickInPairedBrowser,
  downloadThroughPairedBrowser,
  installBrowserHost,
  interruptDeveloperTurn,
  listDeveloperModels,
  listDeveloperPlugins,
  listDeveloperSessions,
  listDeveloperSkills,
  lookupDeveloperSession,
  listLocalBranches,
  navigatePairedBrowser,
  onDeveloperSessionEvent,
  readDeveloperRuntimeStatus,
  reportDesktopAccount,
  readDeveloperSession,
  readDeveloperSessionChanges,
  reviewDeveloperMcpServer,
  setDeveloperPluginEnabled,
  setDeveloperSkillConsent,
  setDeveloperSkillEnabled,
  startDeveloperSession,
  startDeveloperTurn,
  steerDeveloperTurn,
  stopComputerUse,
  switchLocalBranch,
  takeOverDeveloperThread,
  readBackgroundActivity,
  readBrowserPairing,
  readPairedBrowserConsole,
  readPairedBrowserNetwork,
  readPairedPage,
  screenshotAttachment,
  typeInPairedBrowser,
  unpairBrowser,
  clipboardAttachments,
  deleteWorkspaceFile,
  listLocalModels,
  findWorkspaceFilesByName,
  listWorkspaceFiles,
  listWorkspaceRoots,
  onWorkspaceChanged,
  openWorkspaceInEditor,
  openWorkspacePath,
  pickWorkspaceRoot,
  pushLocalBranch,
  readHostClipboard,
  readLocalCommandPolicy,
  readLocalModelSettings,
  readLocalModelSnapshot,
  readWorkspaceFile,
  readWorkspaceFileBytes,
  readWorkspaceText,
  revealWorkspacePath,
  revealWorkspaceRoot,
  revokeWorkspaceRoot,
  startLocalChat,
  startBackgroundLocalCommand,
  openLocalPreview,
  readPreviewConsoleErrors,
  openBrowserPane,
  navigateBrowserPane,
  stepBrowserPane,
  setBrowserPaneBounds,
  hideBrowserPane,
  readBrowserSites,
  removeBrowserSite,
  blockBrowserSite,
  clearBrowserPaneData,
  onBrowserPaneState,
  browserPaneSupported,
  listDeveloperMcpServers,
  addDeveloperMcpServer,
  removeDeveloperMcpServer,
  setDeveloperMcpServerEnabled,
  testDeveloperMcpServer,
  developerMcpServerTools,
  openDeveloperMcpConfig,
  openDeveloperTerminal,
  writeDeveloperTerminal,
  resizeDeveloperTerminal,
  scrollDeveloperTerminal,
  closeDeveloperTerminal,
  onDeveloperTerminal,
  startLocalCommand,
  writeLocalCommandPolicy,
  writeWorkspaceText,
  writeLocalModelSettings,
  type LocalChatDelta,
  type LocalChatRun,
  type LocalBackgroundCommandStart,
  type LocalCommandOutput,
  type LocalCommandRun,
  type DeveloperTerminalOutput,
} from './lib/runtime-client';
export {
  executeDeviceStep,
  readDeviceHostDeclaration,
  type DeviceStepOutcome,
} from './lib/device-steps';
export { waitForDesktopRegistration } from './lib/device-heartbeat';
export {
  conversationsWithStepsHere,
  deviceStepProgress,
  endStepsLeftBehind,
  onDeviceStepProgress,
  postDeviceStepResults,
  readDeviceStepRequested,
  readPendingDeviceSteps,
  useDeviceStepProgressVersion,
  waitForDeviceSteps,
  type DeviceStepProgress,
  type DeviceWaitEnd,
  type PendingDeviceStep,
} from './lib/device-step-run';
export { readSelectedLocalModel, useLocalModelSelection } from './lib/local-model-selection';
export { useDeveloperCapabilities } from './hooks/use-developer-capabilities';
export { useLocalModels, type LocalModelsState } from './hooks/use-local-models';
export {
  continueInBrowser,
  finishBrowserHandoff,
  useBrowserHandoff,
  type BrowserHandoff,
  type BrowserHandoffOutcome,
} from './lib/browser-handoff';
export {
  bootSimulator,
  copySimulatorClipboard,
  deleteSimulatorCapture,
  onSimulatorChanged,
  pressSimulatorHome,
  readSimulatorCapture,
  readSimulatorFrame,
  readSimulatorSettings,
  readSimulatorStatus,
  revealSimulatorCapture,
  sendClipboardToSimulator,
  setSimulatorAppearance,
  setSimulatorStatusBar,
  shutdownSimulator,
  simulatorPaneSupported,
  startSimulatorRecording,
  stopSimulatorRecording,
  takeSimulatorScreenshot,
} from './lib/simulator-client';
export { downloadInWindow } from './lib/in-window-download';
export {
  useBrowserPane,
  type BrowserPaneControls,
  type BrowserPaneRequest,
} from './hooks/use-browser-pane';
export { useDesktopDeepLinks } from './hooks/use-desktop-deep-links';
export { useDesktopExternalLinks } from './hooks/use-desktop-external-links';
export { useHomeHref } from './hooks/use-home-href';
export { useHostCommands } from './hooks/use-host-commands';
export { useHostShortcuts, type HostShortcutRow } from './hooks/use-host-shortcuts';
export { CODE_AGENT_MODE_CYCLE_ROW, CODE_AGENT_MODE_CYCLE_SHORTCUT } from './lib/code-shortcuts';
export { useHostNavigation, type HostNavigationControls } from './hooks/use-host-navigation';
export { useWindowFullScreen } from './hooks/use-window-full-screen';
export { useWindowZoom } from './hooks/use-window-zoom';
export { useDesktopVoiceHotkey, useDesktopWindowHidden } from './hooks/use-desktop-voice-hotkey';
export { usePairedDesktop, type PairedDesktop } from './hooks/use-paired-desktop';
export { ContinueOnDesktop, type ContinueOnDesktopProps } from './components/ContinueOnDesktop';
export { DesktopHostMount } from './components/DesktopHostMount';
export { BrowserPairingSection } from './components/BrowserPairingSection';
export { RemoteControlSection } from './components/RemoteControlSection';
export { BrowserToolsDialog, type BrowserToolsDialogProps } from './components/BrowserToolsDialog';
export { DesktopRouteMessage } from './components/DesktopRouteMessage';
export { DesktopRouteSurface } from './components/DesktopRouteSurface';
export { QuickWritePanel } from './components/QuickWritePanel';
export { DesktopSettingsSection } from './components/DesktopSettingsSection';
export { DesktopHistoryControls } from './components/DesktopHistoryControls';
export { DesktopTitleStrip } from './components/DesktopTitleStrip';
export { DesktopUpdateRow } from './components/DesktopUpdateRow';
export { DesktopUpdateNotice } from './components/DesktopUpdateNotice';
export { DesktopUpdateReadyRow } from './components/DesktopUpdateReadyRow';
export { LocalAccessSection } from './components/LocalAccessSection';
export { LocalCommandDialog, type LocalCommandDialogProps } from './components/LocalCommandDialog';
export {
  LocalFolderAttachDialog,
  type LocalFolderAttachDialogProps,
} from './components/LocalFolderAttachDialog';
export { PanelWindowPortal } from './components/PanelWindow';
export { useDetachablePanels, type DetachablePanels } from './hooks/use-detachable-panels';
