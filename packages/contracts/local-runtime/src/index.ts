/**
 * @agiworkforce/local-runtime-contract
 *
 * The typed surface between the desktop renderer and the privileged local
 * runtime. Pure types, constants and containment logic; no I/O, no Electron,
 * no Node built-ins at all. Both `apps/web` (running as the
 * desktop renderer) and the Electron main process import from here so the two
 * sides of the IPC boundary cannot drift.
 *
 * @packageDocumentation
 */

export {
  DESKTOP_CAPABILITIES,
  HIGH_RISK_CAPABILITIES,
  isDesktopCapability,
  isHighRiskCapability,
  permissionKey,
  permissionScopeKey,
  PERMISSION_COMMANDS,
  isPermissionScope,
} from './capabilities';
export type {
  DesktopCapability,
  PermissionDecision,
  PermissionGrantDuration,
  PermissionRequest,
  PermissionScope,
  PermissionScopeKind,
  PermissionState,
  PermissionCommand,
  RefusableApplication,
} from './capabilities';

export {
  DESKTOP_RUNTIME_CHANNEL,
  DESKTOP_RUNTIME_ERROR_CODES,
  DESKTOP_RUNTIME_EVENT_CHANNEL,
  DISPATCH_TASK_REPORT,
  DISPATCH_TASK_REPORT_STATUSES,
  DISPATCH_TASK_RUNNER_READY,
  DesktopRuntimeError,
  runtimeFailure,
  runtimeSuccess,
} from './protocol';
export type {
  DesktopRuntimeErrorCode,
  DesktopRuntimeErrorShape,
  DesktopRuntimeEvent,
  DesktopRuntimeRequest,
  DesktopRuntimeResponse,
  DispatchTaskAssignment,
  DispatchTaskReport,
  DispatchTaskReportStatus,
} from './protocol';

export {
  DEVELOPER_FILE_CHANGE_LABELS,
  DEVELOPER_FILE_CHANGES,
  DEVELOPER_SESSION_COMMANDS,
  sessionTitleMatches,
  DEVELOPER_SESSION_MAX_FRAME_BYTES,
  GUARD_LIFTING_ENVIRONMENT,
  DEVELOPER_SESSION_EVENT_MESSAGE_KINDS,
  DEVELOPER_SESSION_ORIGIN_LABELS,
  DEVELOPER_SESSION_TRUST_LABELS,
  DEVELOPER_TURN_OUTCOMES,
  WORKING_TREE_CHANGE_STATES,
  messageKindForDeveloperSessionEvent,
  parseWorkingTreeStatus,
  DEVELOPER_APPROVAL_DECISIONS,
  DEVELOPER_CLIENT_CAPABILITIES,
  DEVELOPER_COMMAND_NEEDS_UPDATE,
  DEVELOPER_RUNTIME_CAPABILITIES,
  DEVELOPER_SESSION_ENVIRONMENTS,
  DEVELOPER_THREAD_REVERT_RESTORES,
  DEVELOPER_WORKTREE_STARTS,
  approvedRootId,
  isDeveloperSessionEnvironment,
  isDeveloperThreadRevertRestore,
  isDeveloperWorktreeStart,
  parseWorktreeRootId,
  worktreeRootId,
  DEVELOPER_TURN_LIMITS,
  DEVELOPER_APPROVAL_ASK_REASONS,
  DEVELOPER_USER_INPUT_LIMITS,
  readDeveloperUserInputAnswers,
  readDeveloperUserInputQuestions,
  developerApprovalAllows,
  developerReviewDecision,
  developerRuntimeCapabilities,
  isDeveloperApprovalDecision,
} from './developer-sessions';
export type {
  DeveloperApprovalAnswer,
  DeveloperFileChange,
  DeveloperHostModel,
  DeveloperModelOption,
  DeveloperModelUnreachable,
  DeveloperRuntimeFeatures,
  DeveloperRuntimeModels,
  DeveloperRuntimeStatus,
  DeveloperRuntimeUnavailable,
  LocalDeveloperSession,
  DeveloperSessionCommand,
  WorkspaceTerminalViewport,
  DeveloperSessionEvent,
  DeveloperSessionGroup,
  DeveloperSessionList,
  DeveloperSessionListOptions,
  DeveloperSessionTranscript,
  DeveloperTurnFailure,
  DeveloperTurnOutcome,
  DeveloperTurnRequest,
  LocalBranchPush,
  LocalBranches,
  WorkingTreeChange,
  WorkingTreeChangeState,
  WorkingTreeChanges,
  DeveloperActiveTurn,
  DeveloperApprovalDecision,
  DeveloperApprovalRequest,
  DeveloperClientCapability,
  DeveloperMcpApprovalReview,
  DeveloperMcpApprovalScope,
  DeveloperMcpServerAwaitingApproval,
  DeveloperRuntimeCapability,
  DeveloperTurnSteer,
  DeveloperApprovalQuestion,
  DeveloperApprovalAskReason,
  DeveloperUserInputAnswer,
  DeveloperUserInputAnswers,
  DeveloperUserInputOption,
  DeveloperUserInputQuestion,
  DeveloperUserInputRequest,
  DeveloperCheckpointSectionsRequest,
  DeveloperSessionEnvironment,
  DeveloperSessionStartRequest,
  DeveloperThreadDeleteRequest,
  DeveloperThreadForkRequest,
  DeveloperThreadCompactRequest,
  DeveloperThreadRevertRequest,
  DeveloperWorktree,
  DeveloperWorktreeSetupScript,
  DeveloperWorktreeStart,
  StartedDeveloperSession,
} from './developer-sessions';

export {
  DEVELOPER_AGENT_MODES,
  DEVELOPER_AGENT_MODE_LABELS,
  DEVELOPER_AUTO_MODE_DESCRIPTION,
  DEVELOPER_ASK_MODE_DESCRIPTION,
  DEVELOPER_SESSION_PROTOCOL_VERSION,
  LEGACY_DEVELOPER_SESSION_PROTOCOL_VERSION,
  PROTOCOL_VERSION_UNSUPPORTED_ERROR_CODE,
  SUPPORTED_DEVELOPER_SESSION_PROTOCOL_VERSIONS,
  normalizeDeveloperAgentMode,
  DEVELOPER_UNNAMED_TURN_AGENT_MODE,
  remoteTurnAgentMode,
  DEVELOPER_REASONING_EFFORTS,
  DEVELOPER_REASONING_EFFORT_LABELS,
  DEVELOPER_CHILD_TASK_STATE_LABELS,
  developerEffortLevels,
  developerEffortLadder,
  nearestDeveloperEffort,
  LEGACY_DEVELOPER_REASONING_EFFORTS,
  THREAD_WRITER_CONFLICT_ERROR_CODE,
  MCP_APPROVAL_STALE_ERROR_CODE,
} from './developer-session';
export type {
  DeveloperAgentMode,
  DeveloperChildTaskState,
  DeveloperReasoningEffort,
} from './developer-session';

export { BROWSER_PAIRING_COMMANDS } from './browser-bridge';
export type {
  BrowserActivityEntry,
  BrowserActivityOutcome,
  BrowserPairRequestPrompt,
  BrowserPairingCommand,
  BrowserPairingState,
  BrowserPairRequestNotice,
} from './browser-bridge';

export { WORKSPACE_COMMANDS, WORKSPACE_ROOT_KINDS, isWorkspaceRootKind } from './workspace';
export type {
  WorkspaceCommand,
  WorkspaceGitState,
  WorkspaceRoot,
  WorkspaceRootKind,
} from './workspace';

export {
  FILESYSTEM_COMMANDS,
  MAX_BINARY_READ_BYTES,
  MAX_GREP_MATCHES,
  MAX_LIST_ENTRIES,
  MAX_TEXT_READ_BYTES,
  DEPENDENCY_TREE_NAMES,
  GIT_METADATA_ENTRY,
  HOME_CREDENTIAL_PATHS,
  HOOK_MANAGER_PATHS,
  PROJECT_CONFIG_PATHS,
  PROTECTED_WORKSPACE_PATHS,
  foldedFileName,
  isCredentialPath,
  isProtectedWorkspacePath,
} from './filesystem';
export type {
  FileBinaryContent,
  FileEntry,
  FileSearchMatch,
  FileStat,
  FileTextContent,
  FileTextEdit,
  FileTextWrite,
  FilesystemCommand,
} from './filesystem';

export {
  APPLICATION_COMMANDS,
  PREVIEW_ERROR_LIMIT,
  PREVIEW_ERROR_TEXT_LIMIT,
  findLocalPreviewUrl,
  localPreviewOrigin,
  localPreviewUrl,
} from './apps';
export type {
  ApplicationCommand,
  ApplicationOpenResult,
  PreviewConsoleError,
  PreviewConsoleReport,
} from './apps';

export { CLIPBOARD_COMMANDS, MAX_CLIPBOARD_TEXT_LENGTH } from './clipboard';
export type { ClipboardCommand, ClipboardImage, ClipboardSnapshot } from './clipboard';

export {
  ALWAYS_REFUSED_PROGRAMS,
  BACKGROUND_SHELL_COLUMNS,
  BACKGROUND_SHELL_FIRST_OUTPUT_MS,
  BACKGROUND_SHELL_READ_SETTLE_MS,
  BACKGROUND_SHELL_ROWS,
  EMPTY_SHELL_POLICY,
  MAX_SHELL_COMMAND_LENGTH,
  MAX_SHELL_INPUT_LENGTH,
  MAX_SHELL_OUTPUT_BYTES,
  SHELL_COMMANDS,
  SHELL_CONTROL_CHARACTERS,
  SHELL_TIMEOUT_DEFAULT_MS,
  SHELL_TIMEOUT_MAX_MS,
  ShellCommandRefused,
  evaluateShellPolicy,
  findControlCharacter,
  normalizeShellPolicy,
  parseCommandLine,
} from './shell';
export type {
  BackgroundShellOutput,
  ShellCommand,
  ShellPolicy,
  ShellPolicyDecision,
  ShellPolicyVerdict,
  ShellRunRequest,
  ShellRunResult,
} from './shell';

export {
  LOCAL_ATTACHMENT_REFUSAL,
  LOCAL_INFERENCE_COMMANDS,
  LOCAL_MODEL_ID_PREFIX,
  LOCAL_MODEL_MIN_SIZE_BILLION,
  LOCAL_MODEL_SERVERS,
  LOCAL_MODEL_SERVER_LABELS,
  LocalInferenceRefused,
  assertLocalModelMeetsMinimum,
  assertLocalTurnCarriesNoAttachments,
  formatLocalModelSize,
  isLocalModelBelowMinimum,
  isLocalModelId,
  isLocalModelServerId,
  isLoopbackBaseUrl,
  localModelBelowMinimumReason,
  localModelId,
  normalizeLocalBaseUrl,
  normalizeLocalModelSettings,
  parseLocalModelId,
  partitionLocalModels,
} from './inference';
export type {
  LocalChatMessage,
  LocalChatRequest,
  LocalChatResult,
  LocalChatStopReason,
  LocalInferenceCommand,
  LocalModel,
  LocalModelPartition,
  LocalModelRef,
  LocalModelServerId,
  LocalModelServerStatus,
  LocalModelSettings,
  LocalModelSnapshot,
} from './inference';

export {
  CODE_HOME_DEEP_LINK_ID,
  DEFAULT_SESSION_COMPLETION_ALERTS,
  DESKTOP_DEEP_LINK_SCHEME,
  DESKTOP_DEEP_LINK_TARGETS,
  HOST_COMMANDS,
  HOST_MENU_SHORTCUTS,
  HOST_OPEN_SETTINGS_EVENT,
  HOST_PAGE_LEAVING_EVENT,
  HOST_SETTINGS_HASH,
  HOST_SETTINGS_PANE_ID,
  HOST_SHORTCUT_CHOICES,
  HOST_SHORTCUT_KEYS,
  HOST_SHORTCUT_PREFERENCE_KEYS,
  HOST_SHORTCUT_STATUSES,
  NO_HOST_SHORTCUT,
  SESSION_COMPLETION_ALERT_LABELS,
  SESSION_COMPLETION_ALERTS,
  defaultHostShortcut,
  describeAccelerator,
  describeHostPlatform,
  desktopDeepLink,
  getHostBridge,
  hostHasLocalMode,
  isHostCommand,
  HOST_PANES,
  isHostPane,
  readHostRunningTurns,
  parseDesktopDeepLink,
  ALWAYS_ON_HOST_SHORTCUTS,
  DEFAULT_HOST_AGENT_NOTIFICATIONS,
  HOST_AGENT_NOTIFICATION_KINDS,
  HOST_AGENT_NOTIFICATION_MODES,
  HOST_IN_WINDOW_SIGN_IN_HOSTS,
  MAX_DICTATION_TEXT_LENGTH,
  WINDOW_LAYOUT_COMMANDS,
  hostKeepsSignInInWindow,
  hostShortcutMayBeOff,
  DEFAULT_HOST_ZOOM_FACTOR,
  HOST_NAVIGATION_CHANNELS,
  HOST_NAVIGATION_DIRECTIONS,
  HOST_FULL_SCREEN_CHANNELS,
  HOST_ZOOM_CHANNELS,
  isHostZoomFactor,
  NO_HOST_NAVIGATION,
  isHostNavigationDirection,
  isHostNavigationState,
  AUTO_ARCHIVE_IDLE_DAYS,
  DEFAULT_WORKTREE_BRANCH_PREFIX,
  MAX_WORKTREE_BRANCH_PREFIX_LENGTH,
  isAutoArchiveIdleDays,
  isWorktreeBranchPrefix,
  DEFAULT_TERMINAL_PREFERENCES,
  TERMINAL_CURSOR_STYLES,
  TERMINAL_SCROLLBACK_LINES,
  normalizeTerminalPreferences,
} from './host-bridge';
export { agentNotificationsWrite, effectiveAgentNotifications } from './agent-notifications';
export type {
  DesktopDeepLink,
  DesktopDeepLinkTarget,
  HostBridge,
  HostCommand,
  HostPageLeaving,
  HostPane,
  HostPaneState,
  HostRunningTurns,
  HostDictationOutcome,
  HostMenuShortcut,
  HostNotifyRequest,
  HostPreferences,
  HostPreferencesState,
  HostShell,
  HostShortcutKey,
  HostShortcutStatus,
  HostUpdateAvailability,
  SessionCompletionAlerts,
  HostAgentNotificationKind,
  HostAgentNotificationMode,
  HostAgentNotificationPreferences,
  HostRestartOutcome,
  HostNavigation,
  HostNavigationDirection,
  HostNavigationState,
  HostFullScreen,
  HostZoom,
  WindowLayoutCommand,
  AutoArchiveIdleDays,
  HostTerminalPreferences,
  TerminalCursorStyle,
  TerminalScrollbackLines,
} from './host-bridge';

export {
  isAbsolutePath,
  isGrantableRoot,
  isPathInside,
  isUncPath,
  relativeWithinRoot,
  toComparableSegments,
} from './path-safety';
export type { ContainmentOptions, PathPlatform } from './path-safety';

export {
  BROWSER_STEP_COMMAND,
  DEVICE_HOST_HEADER,
  DEVICE_BROWSER_CONSOLE_LEVELS,
  DEVICE_KEY_MODIFIERS,
  DEVICE_MOUSE_BUTTONS,
  DEVICE_NAMED_KEYS,
  DEVICE_REVIEWED_STEP_TOOLS,
  DEVICE_STEP_DEFINITIONS,
  DEVICE_STEP_TOOLS,
  DEVICE_STEP_TTL_MINUTES,
  DeviceStepRefused,
  PHONE_STEP_COMMAND,
  MAX_DEVICE_APPLICATION_LENGTH,
  MAX_DEVICE_CLICK_COUNT,
  MAX_DEVICE_COORDINATE,
  MAX_DEVICE_DISPLAY_ID,
  MAX_DEVICE_HOST_HEADER_LENGTH,
  MAX_DEVICE_REVIEW_LENGTH,
  MAX_DEVICE_SEARCH_LENGTH,
  MAX_DEVICE_SCROLL_DELTA,
  MAX_DEVICE_STEP_RESULT_LENGTH,
  MAX_DEVICE_STEP_ROOTS,
  MAX_DEVICE_TYPE_LENGTH,
  MAX_DEVICE_WAIT_MS,
  declarationForHost,
  describeDeviceDisplays,
  describeDeviceStep,
  deviceStepBrowserCommand,
  deviceStepCapability,
  deviceStepCommand,
  deviceStepId,
  deviceStepScope,
  encodeDesktopHostDeclaration,
  isDeviceStepId,
  isDeviceStepTool,
  isRepeatableDeviceCommand,
  isRepeatableDeviceStep,
  isScreenDeviceStep,
  offeredDeviceStepTools,
  parseDesktopHostDeclaration,
  planDeviceStep,
  DEVICE_HOST_COMMANDS,
  DEVICE_STEP_END_COMMAND,
} from './device-steps';
export type {
  DesktopHostDeclaration,
  DeviceBrowserConsoleLevel,
  DeviceHostKind,
  DeviceStepCapability,
  DeviceKeyModifier,
  DeviceMouseButton,
  DeviceNamedKey,
  DeviceScreenDisplay,
  DeviceStepDefinition,
  DeviceStepRegion,
  DeviceStepRequest,
  DeviceStepRoot,
  DeviceStepScope,
  DeviceStepTool,
  DeviceHostCommand,
} from './device-steps';

export {
  DEVICE_REGISTRY_PROFILE_COMMAND,
  IDLE_REMOTE_CONTROL_STATE,
  REMOTE_CONTROL_COMMANDS,
} from './remote-control';
export type {
  DeviceRegistryProfile,
  RemoteControlCommand,
  RemoteControlStartRequest,
  RemoteControlState,
  RemoteControlStatus,
} from './remote-control';

export {
  SYSTEM_PERMISSION_KINDS,
  SYSTEM_PERMISSION_LABELS,
  SYSTEM_PERMISSION_PURPOSES,
  isSystemPermissionKind,
} from './desktop-privacy';
export type {
  DesktopPermissionsReview,
  ReviewedPermission,
  SystemPermissionKind,
  SystemPermissionStatus,
} from './desktop-privacy';

export {
  COMPUTER_USE_PHASES,
  COMPUTER_USE_STOP_SHORTCUT,
  describeDeviceFrontWindow,
  deviceFrontWindowRefusal,
  readDeviceFrontWindow,
} from './computer-use';
export type {
  ComputerUsePauseCause,
  ComputerUsePhase,
  ComputerUseStatus,
  DeviceFrontWindow,
} from './computer-use';

export {
  SKILL_CAPTURE_CHANNELS,
  SKILL_CAPTURE_COMMANDS,
  SKILL_CAPTURE_CONSENT_REVISION,
  SKILL_CAPTURE_LIMITS,
  SKILL_CAPTURE_PHASES,
  SKILL_CAPTURE_STOP_CAUSES,
  isSkillCaptureConsent,
} from './skill-capture';
export type {
  SkillCaptureChannel,
  SkillCaptureCommand,
  SkillCaptureFrame,
  SkillCapturePhase,
  SkillCaptureRecording,
  SkillCaptureStartOutcome,
  SkillCaptureStatus,
  SkillCaptureStopCause,
} from './skill-capture';

export { BACKGROUND_WORK_KINDS, isBackgroundWorkKind } from './background-activity';
export type {
  BackgroundActivity,
  BackgroundLeftCommand,
  BackgroundCodingRuntime,
  BackgroundCommandRun,
  BackgroundWorkKind,
} from './background-activity';
export {
  BROWSER_SIGN_IN_START,
  BROWSER_SIGN_IN_CANCEL,
  BROWSER_SIGN_IN_STATE,
  hostSupportsBrowserSignIn,
  DESKTOP_SIGN_IN_COMPLETE_PATH,
  DESKTOP_SIGN_IN_LINK_HOST,
  DESKTOP_SIGN_IN_PATH,
  desktopSignInLink,
  isDesktopSignInLink,
  readDesktopSignInChallenge,
  readDesktopSignInCode,
} from './desktop-sign-in';
export type { PendingBrowserSignIn } from './desktop-sign-in';

export {
  CODE_LOCAL_ROOT_PARAM,
  CODE_LOCAL_THREAD_PARAM,
  LOCAL_SESSION_ROUTE,
  localSessionFromSearch,
  localSessionPath,
} from './local-session-route';

export type { LocalSessionAddress } from './local-session-route';

export type {
  LocalRoutineInput,
  LocalRoutineRun,
  LocalRoutineRunState,
  LocalRoutine,
  LocalRoutineState,
} from './local-routines';
export { LOCAL_ROUTINE_COMMANDS } from './local-routines';

export { SSH_ENVIRONMENT_COMMANDS, isSshEnvironmentId } from './ssh-environments';
export type { SshEnvironment, SshEnvironmentInput } from './ssh-environments';
export {
  OLD_ARCHIVE_AGE_DAYS,
  OLD_LOG_AGE_DAYS,
  STORAGE_CATEGORIES,
  STORAGE_CLEAN_COMMAND,
  STORAGE_CLEANUPS,
  STORAGE_COMMANDS,
  STORAGE_READ_COMMAND,
  isStorageCleanup,
} from './storage';
export type {
  StorageCategory,
  StorageCategoryUsage,
  StorageCleanup,
  StorageUsage,
} from './storage';
export {
  AGI_CODE_ACTIONS,
  AGI_CODE_COMMANDS,
  AGI_CODE_FAILURES,
  AGI_CODE_MIN_SIZE,
  AGI_CODE_STATUSES,
  AGI_CODE_SWITCH_KEY,
  STOPPED_AGI_CODE,
  agiCodeSetting,
  isAgiCodeAction,
  isAgiCodeThreadId,
} from './agi-code';
export type {
  AgiCodeAction,
  AgiCodeBounds,
  AgiCodeCommand,
  AgiCodeFailure,
  AgiCodeSetting,
  AgiCodeState,
  AgiCodeStatus,
} from './agi-code';
export {
  AGI_CODE_ASKS,
  AGI_CODE_COMMAND_CHORDS,
  AGI_CODE_FRAME_CHANNELS,
  AGI_CODE_FRAME_KEY,
  AGI_CODE_FRAME_PLATFORMS,
  AGI_CODE_SHORTCUT_OWNERS,
  isAgiCodeAsk,
  isAgiCodeFrame,
} from './agi-code-frame';
export type {
  AgiCodeAsk,
  AgiCodeDesktopFrame,
  AgiCodeFrame,
  AgiCodeFramePlatform,
  AgiCodeShortcutOwner,
} from './agi-code-frame';
export {
  BROWSER_PANE_COMMANDS,
  CLOSED_BROWSER_PANE,
  MAX_BROWSER_ADDRESS_LENGTH,
  MAX_BROWSER_SITES,
  browserPaneAddress,
  browserPaneDecision,
  browserSiteHost,
} from './browser-pane';
export type {
  BrowserPaneBounds,
  BrowserPaneCommand,
  BrowserPaneDecision,
  BrowserPaneState,
  BrowserSites,
} from './browser-pane';
export {
  TERMINAL_MAX_COLUMNS,
  TERMINAL_MAX_ROWS,
  WORKSPACE_TERMINAL_MAX_COLUMNS,
  WORKSPACE_TERMINAL_MAX_ROWS,
  WORKSPACE_TERMINAL_SCROLLBACK_LINES,
  TERMINAL_MIN_SIZE,
  TERMINAL_WRITE_LIMIT,
} from './developer-sessions';

export { messageTextInputs, type MessageTextInput } from './typed-message';

export {
  SIMULATOR_APPEARANCES,
  SIMULATOR_CAPTURE_KINDS,
  SIMULATOR_CAPTURE_LIMIT,
  SIMULATOR_CLIPBOARD_TEXT_LIMIT,
  SIMULATOR_COMMANDS,
  SIMULATOR_FRAME_INTERVAL_MS,
  SIMULATOR_RECORDING_LIMIT_MS,
  SIMULATOR_STATUS_BARS,
  SIMULATOR_UNAVAILABLE_MESSAGES,
  SIMULATOR_UNAVAILABLE_REASONS,
  isSimulatorAppearance,
  isSimulatorCaptureId,
  isSimulatorCommand,
  isSimulatorStatusBar,
  isSimulatorUdid,
  readSimulatorDevices,
  simulatorRuntimeLabel,
} from './simulator';
export type {
  SimulatorAppearance,
  SimulatorCapture,
  SimulatorCaptureImage,
  SimulatorCaptureKind,
  SimulatorClipboardResult,
  SimulatorCommand,
  SimulatorDevice,
  SimulatorFrame,
  SimulatorRecording,
  SimulatorSettings,
  SimulatorStatus,
  SimulatorStatusBar,
  SimulatorUnavailableReason,
} from './simulator';
