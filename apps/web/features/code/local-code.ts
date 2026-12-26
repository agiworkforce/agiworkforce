import { translateUiPlural } from '@agiworkforce/ui';
import {
  approvedRootId,
  DesktopRuntimeError,
  DEVELOPER_AGENT_MODE_LABELS,
  DEVELOPER_AGENT_MODES,
  isSshEnvironmentId,
  DEVELOPER_FILE_CHANGE_LABELS,
  DEVELOPER_SESSION_ORIGIN_LABELS,
  DEVELOPER_SESSION_TRUST_LABELS,
  type DeveloperAgentMode,
  type DeveloperApprovalAskReason,
  type DeveloperApprovalDecision,
  type DeveloperApprovalRequest,
  type DeveloperUserInputAnswers,
  type DeveloperUserInputRequest,
  type DeveloperFileChange,
  type DeveloperMcpServerAwaitingApproval,
  type DeveloperRuntimeModels,
  type DeveloperRuntimeStatus,
  type DeveloperSessionEvent,
  type DeveloperSessionGroup,
  type DeveloperSessionStartRequest,
  type DeveloperTurnFailure,
  type DeveloperTurnOutcome,
  type LocalDeveloperSession,
  type PreviewConsoleReport,
} from '@agiworkforce/local-runtime-contract';
import type { DeveloperMessage } from '@agiworkforce/types/protocol';
import {
  canAccessModelForSubscriptionTier,
  canUseBillingPlanCapability,
  CLOUD_CODE_DEFAULT_TURN_MODE,
  getAutoRoutingProfileTiers,
  getBillingPlanPricing,
  getDefaultAutoRoutingProfile,
  getModelMetadataById,
  getNextUpgradeTier,
  isAutoModeModelId,
  PRODUCT_NAMES,
  providerLabels,
  resolveEffectiveModelPricing,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  type CloudCodeAgentStep,
  type CloudCodeAgentStopReason,
  type CloudCodeChangeKind,
  type CloudCodeGoalCommand,
  type CloudCodeStepChange,
} from '@agiworkforce/types';
import {
  formatShortcutKeys,
  matchesShortcut,
  type ShortcutChord,
} from '@agiworkforce/unified-chat';
import { getModelMetadata } from '@shared/config/llm';
import { toUserMessage } from '@/lib/user-error-message';
import type { CodeTranscriptItem } from '@agiworkforce/cloud-contracts';
import { diffLineCounts, turnDiffByPath } from './code-diff';

export const LOCAL_REVIEW_COMMAND: CloudCodeGoalCommand = '/review';

export const LOCAL_CODE_COPY = {
  heading: 'On this device',
  skipChoice: 'Skip the question',
  addFolder: 'Add a folder',
  chooseFolder: 'Choose a local folder',
  addRepository: 'Add a repository',
  addingFolder: 'Choosing…',
  runTests: 'Run tests',
  stopTests: 'Stop tests',
  runningTests: (command: string): string => `Running ${command}`,
  testsPassed: (command: string): string => `${command} passed.`,
  testsFailed: (command: string, exitCode: number | null): string =>
    exitCode === null ? `${command} was stopped.` : `${command} failed with exit code ${exitCode}.`,
  testsTimedOut: (command: string): string => `${command} ran past its time limit and was stopped.`,
  testsNotFound:
    'No test command found here. Add a test script to package.json, or a Cargo.toml, go.mod or pyproject.toml.',
  testsCouldNotStart: 'The tests could not be started.',
  testOutput: 'Test output',
  openInEditor: 'Open in VS Code',
  editorFailed: 'VS Code could not be opened.',
  newSessionPrefix: 'New session in',
  emptyNoFolders: 'No folder on this device is open to AGI yet.',
  sessionsWithheld: 'To see a folder’s sessions, allow running commands for that folder.',
  allowSessions: 'Allow running commands',
  allowLinkedSession: (folder: string) => `Allow running commands in ${folder}`,
  allowingSessions: 'Waiting for your answer',
  sessionsRefused:
    'Running commands in this folder was refused. That lasts until you quit Desktop, or until you withdraw the answer in Settings, under Capabilities.',
  allowSessionsFailed: 'This folder could not be opened to coding sessions.',
  mcpAwaitingApproval: (name: string): string =>
    `The MCP server ${name} has not started. This project names it, and it waits for your approval.`,
  reviewMcpServer: (name: string): string => `Review ${name}…`,
  reviewingMcpServer: 'Waiting for your answer',
  mcpReviewFailed: 'That server could not be reviewed.',
  gitOff: (reason: string): string => `Git status is off for this folder: ${reason}.`,
  loading: 'Loading local sessions',
  openingSession: 'Opening session',
  emptySessionHeading: 'Start a coding task',
  exploreProject: 'Explore the project',
  exploreProjectPrompt:
    'Explain what this project does and identify the main files to read first. Leave the files unchanged.',
  findTests: 'Find the test command',
  findTestsPrompt:
    'Find the command for running this project’s tests and explain any setup it needs. Leave the files unchanged.',
  composerPlaceholder: 'Continue this session',
  send: 'Send',
  stop: 'Stop',
  stopping: 'Stopping',
  working: 'Working',
  back: 'Back to cloud sessions',
  transcriptTruncated: 'Only the most recent messages are shown.',
  approvalHeading: 'Approval required',
  approve: 'Approve and continue',
  reject: 'Deny',
  runtimeStopped: 'The local runtime stopped.',
  activityReloaded:
    'Some live activity could not be kept. The session was read again; check its history for details.',
  startFailed: 'That session could not be started.',
  startNeedsCommandAccess: 'Allow command access for this folder to load models and start a task.',
  startCommandAccessDenied:
    'Command access was denied for this folder. To ask again, clear the refusal in Settings under Capabilities.',
  reviewCommandAccess: 'Open Capabilities',
  switchToReadyModel: 'Switch to a ready model',
  modelNeedsSetup: (model: string, provider: string): string =>
    `${model} cannot run on this machine yet: ${provider} needs a sign-in first.`,
  modelNotInPlan: (model: string): string => `${model} is not included in your plan.`,
  modelNotOffered: (model: string): string =>
    `${model} is not available in coding sessions on your plan. Choose another model.`,
  cloudModelsFromPlan: (plan: string): string =>
    `Cloud models in sessions on this computer are included from the ${plan} plan.`,
  cloudModelsNotInPlan: 'Your plan does not include cloud models in sessions on this computer.',
  modelsUnread: "This folder's models have not been read yet. Try again in a moment.",
  setUpLocalModel: 'Set up a local model',
  chooseModel: 'Choose a model',
  newSessionWith: (model: string): string => `New session with ${model}`,
  cloudModels: 'Cloud',
  readFailed: 'That session could not be opened.',
  searchFailed: 'Local sessions could not be searched.',
  retryRead: 'Retry loading session',
  storedTurnStopped: 'The previous turn stopped early. You can continue here.',
  turnFailed: 'That message could not be sent.',
  changesFailed: 'The changes in this folder could not be read.',
  changesNotRepository: 'This folder is not a git repository, so there are no changes to show.',
  discardFailed: 'That change could not be discarded.',
  commandFailed: 'That command could not be run.',
  editFile: 'Edit',
  reviewCode: 'Review code',
  closeFile: 'Close the file',
  openingFile: 'Opening the file',
  saveFile: 'Save',
  fileReadFailed: 'That file could not be opened.',
  fileSaveFailed: 'That file could not be saved.',
  fileUnsupportedEncoding: 'This file is not UTF-8. Open it in your editor to change it.',
  discardLocalEditsDescription:
    'Your unsaved file edits will be discarded. You cannot recover them after leaving.',
  fileTooLarge: 'This file is too large to edit here. Open it in your editor instead.',
  discardFileEdits: 'Discard',
  reloadFile: 'Reload',
  overwriteFile: 'Overwrite',
  fileChangedOnDisk: 'This file changed on disk since you opened it.',
  fileDeletedOnDisk:
    'This file was deleted since you opened it. Overwrite to create it again with your version.',
  runningCommands: 'Running in this folder',
  runningCommandsEmpty: 'Nothing is running in this folder.',
  runningCommandsFailed: 'What is running could not be read.',
  runningSince: (minutes: number): string =>
    minutes < 1 ? 'Started just now' : `Running for ${minutes} min`,
  stopCommand: (command: string): string => `Stop ${command}`,
  stopCommandFailed: (command: string): string =>
    `${command} could not be stopped and may still be running.`,
  stopAllCommands: 'Stop all',
  openPreview: 'Preview',
  openPreviewOf: (url: string): string => `Open a preview of ${url}`,
  sendConsoleErrors: (count: number): string =>
    count === 1
      ? 'Send the preview error to the agent'
      : `Send the ${count} preview errors to the agent`,
  consoleErrorsFailed: 'The preview errors could not be read.',
  consoleErrorsIntro: (url: string | null): string =>
    url === null
      ? 'The page I opened in the preview logged these errors in its console:'
      : `The page I opened in the preview, ${url}, logged these errors in its console:`,
  consoleErrorsDropped: (count: number): string =>
    count === 1 ? '1 more error was not kept.' : `${count} more errors were not kept.`,
  previewFailed: 'The preview could not be opened.',
  keepRunning: 'Keep running',
  keepRunningHint:
    'Start it to keep running, such as a dev server, and stop it from the list above.',
  startedInBackground: 'Running in the background. Stop it from Running in this folder.',
  files: 'Files',
  filePreviewReadOnly: 'Read-only',
  filePreviewLimited: 'Showing the beginning of this file.',
  filesShortcut: 'Files (⌘P)',
  closeFiles: 'Close files',
  searchFiles: 'Search files by name',
  filesLoading: 'Listing files',
  filesEmpty: 'This folder is empty.',
  filesNoMatch: 'No file names match.',
  filesFailed: 'The files in this folder could not be listed.',
  deleteFile: 'Delete file',
  deleteFileTitle: 'Delete file?',
  deleteFileDescription: (name: string): string => `${name} is removed from this folder.`,
  openFiles: 'Open files',
  closeTab: (name: string): string => `Close ${name}`,
  discardEditsTitle: 'Discard your edits?',
  discardEditsDescription: (path: string): string =>
    `Your unsaved edits to ${path} cannot be recovered.`,
  overwriteFileTitle: 'Overwrite the file on disk?',
  overwriteFileDescription: (path: string): string =>
    `Your version replaces what is on disk at ${path} now. Changes made there since you opened it cannot be recovered unless they were committed.`,
  pushAndOpenPullRequest: 'Push and open a pull request',
  sessionActions: (title: string): string => `More actions for ${title}`,
  pinSession: 'Pin',
  unpinSession: 'Unpin',
  renameSession: 'Rename',
  restoreSession: 'Restore',
  sessionName: 'Session name',
  sessionListOptions: 'Session list options',
  addSource: 'Add a folder or a repository',
  showArchived: 'Show archived',
  archivedLabel: 'Archived',
  archivedSessionReadOnly: 'Restore this session before sending another message.',
  pinnedLabel: 'Pinned',
  renameFailed: 'The session could not be renamed.',
  pinFailed: 'The pin could not be changed.',
  restoreFailed: 'The session could not be restored.',
  browser: 'Browser',
  closeBrowser: 'Close browser',
  browserBack: 'Back',
  browserForward: 'Forward',
  browserReload: 'Reload',
  browserAddress: 'Web address',
  browserAddressPlaceholder: 'Type a URL',
  browserEmptyTitle: 'Browse the web',
  browserEmptyHint: 'Type a URL to open a site. Pages on this computer open right away.',
  browserRefused: (host: string): string => `${host} isn't allowed in the browser pane.`,
  browserTryAgain: 'Try again',
  browserInvalid: 'Enter a web address such as example.com.',
  browserFailed: 'The page could not be opened.',
  openInSeparateWindow: 'Open in a separate window',
  pullRequestOnGitHub: 'Open a pull request on GitHub',
  pullRequestNotConnected:
    'The AGI GitHub App is not installed on this repository, so GitHub opens the compare page instead.',
  pullRequestOnBase: 'Switch to a branch other than the default branch to open a pull request.',
  createBranchAndOpenPullRequest: 'Create branch and open pull request',
  pullRequestDetached:
    'These changes are not on a branch yet, so a new branch is created for them.',
  pullRequestNoBase: 'The remote has no default branch to open a pull request against.',
  pullRequestReadFailed: 'The pull request for this branch could not be read.',
  pullRequestOpenFailed: 'The pull request could not be opened.',
  commandStopped: 'stopped',
  extensions: 'Skills and plugins',
  skillsHeading: 'Skills',
  pluginsHeading: 'Plugins',
  extensionsLoading: 'Loading skills and plugins',
  extensionsFailed: 'Skills and plugins could not be read.',
  extensionsUpdateFailed: 'That change could not be saved.',
  extensionsNone: 'No skills or plugins are installed for this folder.',
  projectSkillsUntrusted:
    'Off until you trust them. Trusted skills can run scripts with your account.',
  trustProjectSkills: "Trust this folder's skills",
  revokeProjectSkills: "Stop trusting this folder's skills",
  skillScopeLabels: { project: 'This folder', user: 'Your account', plugin: 'From a plugin' },
  memory: 'Memory',
  memoryHeading: 'Remember for later sessions',
  memoryLabel: 'What to remember',
  memoryPlaceholder: 'A fact about this repository the agent should keep in mind',
  memoryProject: 'Project memory',
  memoryProjectHint: 'Saved in this repository and shared through git.',
  memoryUser: 'User memory',
  memoryUserHint: 'Saved for all your projects on this computer.',
  memorySave: 'Save to memory',
  memorySaving: 'Saving to memory',
  memorySavedTo: 'Saved to',
  memoryFailed: 'That could not be saved to memory.',
  steerPlaceholder: 'Add to the running turn',
  queuePlaceholder: 'Queue a follow-up',
  queueShortcutHint: (keys: string): string => `Press ${keys} to queue this follow-up.`,
  steerShortcutHint: (keys: string): string => `Press ${keys} to send to the running turn.`,
  steer: 'Send to the running turn',
  queue: 'Queue',
  steerHint: 'The agent reads it between two steps.',
  queueHint: 'Waits until this turn ends.',
  queued: (count: number): string => (count === 1 ? '1 queued' : `${count} queued`),
  queuedMessage: 'Queued message',
  editQueued: 'Edit',
  saveQueued: 'Save',
  removeQueued: 'Remove',
  sendQueuedNow: 'Send now',
  queuePaused: 'The turn stopped, so the queue is waiting for you.',
  steerQueued: 'The running turn could not take that message, so it was queued instead.',
  steered: 'Sent to the running turn',
  steersReturned: (count: number): string =>
    count === 1
      ? 'The turn ended before it read your last message, so it is back in the queue.'
      : `The turn ended before it read your last ${count} messages, so they are back in the queue.`,
  queueFull: 'The queue is full. Send or remove a queued message first.',
  filesQueued:
    'Files from the folder are read when a turn starts, so this message is queued for the next turn.',
  unsentQueued: 'That message was not sent. It is at the head of the queue for you to send again.',
  modelsStale:
    'The model list for this folder could not be refreshed, so it shows what was read last.',
  sentWhileBusyQueued: 'A turn was already starting, so that message is queued to send after it.',
  bypassDeclined:
    'Bypass permissions was not allowed, so that message was not sent. It is back in the message box.',
  stopShortcut: 'Stop (Esc)',
  agentMode: 'Permissions',
  reasoningEffort: 'Reasoning',
  reasoningDefault: 'Default',
  approvalFolder: 'Folder',
  approvalIrreversible: 'Cannot be undone',
  approvalArrived: (title: string): string => `The agent needs your approval. ${title}`,
  approvalRunsIn: (folder: string): string => `Runs in ${folder}.`,
  approvalSessionFolder: (folder: string): string => `The session works in ${folder}.`,
  approvalModeNow: (mode: string): string => `Permissions are set to ${mode}.`,
  approvalMoreAnswers: 'More answers',
  approvalConfirmHere: `Confirm this in the ${PRODUCT_NAMES.desktop} dialog. The agent waits until you answer it there.`,
  approvalMore: (count: number): string =>
    count === 1 ? '1 more approval is waiting.' : `${count} more approvals are waiting.`,
  alwaysAllowTitle: 'Always allow this command?',
  alwaysAllowBody: (prefix: string): string =>
    `From now on the agent runs any command that starts with "${prefix}" without asking, in every folder on this computer and in every session. The rule is saved in the CLI on this computer and stays until you remove it there.`,
  alwaysAllowConfirm: 'Always allow',
  turnChanges: (count: number): string =>
    translateUiPlural('chat', 'counts.changedFiles', count, {
      one: 'Changed {{count}} file',
      other: 'Changed {{count}} files',
    }),
  addContextFile: 'Add a file from this folder',
  contextFilesHeading: 'Files from this folder',
  openFolderUp: 'Up one folder',
  folderEmpty: 'No files here.',
  listFailed: 'This folder could not be listed.',
  removeContextFile: (path: string): string => `Remove ${path}`,
  imagesOnly: 'Paste or drop images here. Use the folder picker for other files.',
  addImages: 'Add images',
  imagesRequireFolder: 'Choose a folder before attaching images to this task.',
  imagesWhileStarting: 'Wait for the session to open before attaching another image.',
  imagesDestinationChanged: 'The destination changed. Attach any images again before sending.',
  imageReadFailed: 'An image could not be read. Remove it or attach it again.',
  imagesNeedUpdate: `Update ${PRODUCT_NAMES.desktop} to attach images to a coding session.`,
  imagesUnavailableOverSsh: 'Image attachments are unavailable in SSH sessions.',
  tooManyImages: (limit: number): string => `A message can carry at most ${limit} images.`,
  tooManyFiles: (limit: number): string => `A message can carry at most ${limit} files.`,
  imageTooLarge: (limit: string): string => `Images must be ${limit} or smaller.`,
  sessionRunning: 'Running',
  sessionNeedsApproval: 'Needs approval',
  sessionFailed: 'Failed',
  sessionNeedsInput: 'Asked you',
  questionHeading: 'The agent has a question',
  questionArrived: (question: string): string => `The agent has a question. ${question}`,
  questionPosition: (position: number, count: number): string => `${position} of ${count}`,
  questionFold: 'Fold the question',
  questionUnfold: 'Show the question',
  questionPrevious: 'Previous',
  questionNext: 'Next',
  questionStop: 'Stop',
  questionStopping: 'Stopping',
  questionMany: 'More than one can apply.',
  answerLabel: 'Your answer',
  answerInstead: 'Or type your own answer',
  answerPlaceholder: 'Type your answer',
  sendAnswer: 'Send answer',
  sendAnswers: 'Send answers',
  skipQuestion: 'Skip',
  questionMore: (count: number): string =>
    count === 1 ? '1 more question is waiting.' : `${count} more questions are waiting.`,
  sessionNotFound: 'That coding session is not on this device any more.',
  sessionUnreadable:
    'The coding sessions on this device could not be read, so that one is not open yet.',
  sessionWithheld: 'Allow running commands in this folder to open that coding session.',
  deleteSession: 'Delete session',
  deleteSessionWhileRunning: 'Stop the running turn before deleting this session.',
  deleteSessionTitle: 'Delete this session?',
  deleteSessionConfirm: 'Delete session',
  deleteFailed: 'That session could not be deleted.',
  archiveSession: 'Archive session',
  archiveSessionWhileRunning: 'Stop the running turn before archiving this session.',
  archiveSessionTitle: 'Archive this session?',
  archiveSessionConfirm: 'Archive session',
  archiveFailed: 'That session could not be archived.',
  takeOver: 'Take over',
  takeOverTitle: 'Take over this session?',
  takeOverConfirm: 'Take over',
  takeOverFailed: 'This session could not be taken over.',
  heldByAnotherProgram: 'Another program is writing this session.',
  heldElsewhere: (holder: string): string =>
    `${holder} Wait until it hands the session back, or take the session over to continue here.`,
  heldElsewhereNeedsUpdate: (holder: string): string =>
    `${holder} Wait until it hands the session back, then send your message again.`,
  deleteArchives: 'Delete them too',
  deleteArchivesTitle: 'Delete the kept worktree archives?',
  deleteArchivesConfirm: 'Delete archives',
  keptArchivesList: 'Kept archives',
  cleanupFailuresList: 'Worktrees left in place',
  dismiss: 'Dismiss',
  agentModeShortcut:
    'Switch between Ask first, Edit and run and Plan (Ctrl+Shift+M, or Cmd+Shift+M on a Mac)',
  agentModeShortcutHint: 'Switches without this menu, and never to Bypass.',
  bypassConfirmedFirst: 'You confirm it first.',
  agentModeNow: (label: string): string => `Permissions: ${label}`,
  forkHere: 'Branch from here',
  forkHereLabel: 'Start a new session with the conversation up to the end of this turn',
  forkFailed: 'A new session could not be started from that turn.',
  compactSession: 'Summarize conversation',
  compactSessionWhileRunning: 'Stop the running turn before summarizing this session.',
  compactTitle: 'Summarize this conversation?',
  compactBody:
    "This session's model condenses the older messages into one summary, so the agent has room to keep working. You still see every message here, but from now on the agent reads only the summary of them, and turns before the summary can no longer be rewound to. This cannot be undone. Your most recent turns and the files in this folder stay as they are.",
  compactConfirm: 'Summarize',
  compactFailed: 'This session could not be summarized.',
  compactRunning: 'Summarizing the conversation',
  compactCancel: 'Cancel',
  compactCancelled: 'Summarizing was cancelled. The conversation is unchanged.',
  compactCancelFailed: 'Summarizing could not be cancelled.',
  compactNothing: 'This conversation is still short, so nothing was summarized.',
  compacted: (before: number, after: number): string =>
    `Summarized the conversation, from about ${Math.max(1, Math.round(before / 1000))}K to ${Math.max(1, Math.round(after / 1000))}K tokens.`,
} as const;

const LOCAL_PULL_REQUEST_STATE_LABELS = {
  open: 'open',
  draft: 'draft',
  merged: 'merged',
  closed: 'closed',
} as const;

const LOCAL_PULL_REQUEST_CHECK_LABELS = {
  passing: 'checks passing',
  failing: 'checks failing',
  pending: 'checks running',
  none: '',
} as const;

export function localPullRequestLabel(pullRequest: {
  number: number;
  state: keyof typeof LOCAL_PULL_REQUEST_STATE_LABELS;
  checks: keyof typeof LOCAL_PULL_REQUEST_CHECK_LABELS;
}): string {
  return [
    `Pull request #${pullRequest.number}`,
    LOCAL_PULL_REQUEST_STATE_LABELS[pullRequest.state],
    LOCAL_PULL_REQUEST_CHECK_LABELS[pullRequest.checks],
  ]
    .filter(Boolean)
    .join(' · ');
}

export const LOCAL_AGENT_MODE_HINTS: Record<DeveloperAgentMode, string> = {
  plan: 'Reads and plans. Changes nothing.',
  ask: 'Asks before each edit or command.',
  auto: 'Edits files and runs safe commands without asking. A second model checks other ordinary commands and lets them run, stops them or asks you, and it can be wrong. It sees the command, not the files a build or test runs, and the agent may have written those. With a local model you are asked instead. Asks before everything else, git hook and MCP changes included.',
  bypass: 'Does everything without asking, changes to git hooks and MCP servers included.',
};

export const LOCAL_FALLBACK_AGENT_MODE: DeveloperAgentMode = 'ask';

/** The postures a thread may remember. Bypass is chosen each time and never kept. */
export function rememberableAgentMode(mode: unknown): DeveloperAgentMode | null {
  const known = DEVELOPER_AGENT_MODES.find((candidate) => candidate === mode);
  return known && known !== 'bypass' ? known : null;
}

/** Bypass is left out, so no keystroke can reach it without its confirmation. */
const CYCLED_AGENT_MODES: readonly DeveloperAgentMode[] = ['ask', 'auto', 'plan'];

export function nextCycledAgentMode(current: DeveloperAgentMode): DeveloperAgentMode {
  const index = CYCLED_AGENT_MODES.indexOf(current);
  return CYCLED_AGENT_MODES[(index + 1) % CYCLED_AGENT_MODES.length] ?? LOCAL_FALLBACK_AGENT_MODE;
}

export const LOCAL_APPROVAL_DECISION_LABELS: Record<DeveloperApprovalDecision, string> = {
  approve_once: 'Allow once',
  approve_for_session: 'Allow for this session',
  always_allow_command: 'Always allow',
  deny: 'Deny',
  deny_and_stop: 'Deny and stop',
};

export const LOCAL_APPROVAL_RISK_LABELS = {
  low: 'Low risk',
  medium: 'Medium risk',
  high: 'High risk',
} as const;

export type LocalApproval = DeveloperApprovalRequest & { turnId: string };

export type LocalQuestion = DeveloperUserInputRequest & { turnId: string };

/** What the reader sends back: their own words, or the answers by question id. */
export type LocalQuestionAnswer = string | DeveloperUserInputAnswers;

/** The decisions one request offers, allowing first. */
export function localApprovalDecisions(approval: LocalApproval): DeveloperApprovalDecision[] {
  return [
    'approve_once',
    ...(approval.sessionAllowSaved === false ? [] : (['approve_for_session'] as const)),
    ...(approval.proposedCommandPrefix?.length ? (['always_allow_command'] as const) : []),
    'deny',
    'deny_and_stop',
  ];
}

const FILE_APPROVAL_KINDS: ReadonlySet<string> = new Set(['FileWrite', 'FileEdit', 'Patch']);

export const COMMAND_APPROVAL_TITLE = 'Run this command?';

const APPROVAL_TITLES: Readonly<Record<string, string>> = {
  Exec: COMMAND_APPROVAL_TITLE,
  FileWrite: 'Write this file?',
  FileEdit: 'Edit this file?',
  Patch: 'Change these files?',
  LoopDetection: 'Let the agent keep going?',
  AskUser: 'Do you approve this?',
  McpElicitation: 'A tool server asks for your input',
  McpTool: 'Use this connected tool?',
  Network: 'Allow network access?',
  Git: 'Run this Git operation?',
  GitPush: 'Push these commits?',
  Hook: 'Run this hook?',
  Subagent: 'Start another agent?',
  WorkspacePolicy: 'Allow this step?',
  TrustDirectory: 'Trust this folder?',
  ComputerUse: 'Let the agent use your screen or browser?',
};

const SHELL_SYNTAX = /[;&|<>`$(){}\n\r]/u;

const PLAIN_COMMAND_TITLES: readonly (readonly [RegExp, string])[] = [
  [/^git push\b/u, 'Push to the remote repository?'],
  [/^git commit\b/u, 'Commit these changes?'],
];

/** The request in plain words. A command is named only when it is one plain command. */
export function localApprovalTitle(approval: LocalApproval): string {
  const command = approval.command?.trim() ?? '';
  if (approval.kind === 'Exec' && command !== '' && !SHELL_SYNTAX.test(command)) {
    const named = PLAIN_COMMAND_TITLES.find(([pattern]) => pattern.test(command));
    if (named) return named[1];
  }
  return APPROVAL_TITLES[approval.kind] ?? 'Allow this step?';
}

const ASKS_NOTHING_MORE = /^(?:Allow this|Allow these|Apply this)[^?]*\?$/u;

/** The CLI's own sentence, when it says more than the title already does. */
export function localApprovalSummary(approval: LocalApproval): string | null {
  const summary = approval.summary.trim();
  if (summary === '' || summary === approval.command?.trim()) return null;
  return ASKS_NOTHING_MORE.test(summary) ? null : summary;
}

const APPROVAL_ASK_REASONS: Readonly<
  Record<Exclude<DeveloperApprovalAskReason, 'permission_mode'>, string>
> = {
  policy_rule: 'Asks because a policy rule says to.',
  saved_rule: 'Asks because a permission you saved says to.',
  untrusted_folder: 'Asks because you have not trusted this folder yet.',
  protected_path: 'Asks because it changes files that decide what runs on this computer.',
  outside_folder: "Asks because it reaches files outside the session's folder.",
  sensitive_file: 'Asks because it names a file that may hold a secret.',
  repeated_action: 'Asks because the agent repeated the same step several times.',
  agent_request: 'The agent asked for your approval itself.',
  always_asks: 'Asks because this kind of step always needs an answer.',
};

function folderName(folder: string): string {
  return folder.split(/[\\/]/u).filter(Boolean).at(-1) ?? folder;
}

/**
 * Why the request is on screen, from what the CLI said and nothing else. A
 * reason is given only when the CLI named the check that stopped it; without
 * one the permission mode is a fact beside the folder and the risk.
 */
export function localApprovalFacts(approval: LocalApproval, folder: string): string[] {
  const mode = approval.agentMode ? DEVELOPER_AGENT_MODE_LABELS[approval.agentMode] : null;
  const facts: string[] = [];
  if (approval.askReason === 'permission_mode') {
    if (mode) facts.push(`Asks because permissions are set to ${mode}.`);
  } else if (approval.askReason) {
    facts.push(APPROVAL_ASK_REASONS[approval.askReason]);
  } else if (mode) {
    facts.push(LOCAL_CODE_COPY.approvalModeNow(mode));
  }
  const name = folderName(folder);
  if (name !== '') {
    facts.push(
      approval.kind === 'Exec'
        ? LOCAL_CODE_COPY.approvalRunsIn(name)
        : LOCAL_CODE_COPY.approvalSessionFolder(name),
    );
  }
  if (approval.riskLevel) facts.push(`${LOCAL_APPROVAL_RISK_LABELS[approval.riskLevel]}.`);
  if (approval.reversible === false) facts.push(`${LOCAL_CODE_COPY.approvalIrreversible}.`);
  return facts;
}

function sessionAllowance(approval: LocalApproval): string {
  if (approval.kind === 'Exec') {
    return 'Runs this command, and any that starts with it, without asking until the agent for this folder stops.';
  }
  if (FILE_APPROVAL_KINDS.has(approval.kind)) {
    return 'Makes this kind of change to the same files without asking until the agent for this folder stops.';
  }
  return 'Allows the same request again without asking until the agent for this folder stops.';
}

/** One sentence on what a less common answer does. */
export function localApprovalDecisionHint(
  approval: LocalApproval,
  decision: DeveloperApprovalDecision,
): string {
  switch (decision) {
    case 'approve_once':
      return 'Allows this one time.';
    case 'approve_for_session':
      return sessionAllowance(approval);
    case 'always_allow_command':
      return `Any command that starts with "${(approval.proposedCommandPrefix ?? []).join(' ')}" runs without asking, in every folder.`;
    case 'deny':
      return 'Refuses this. The agent goes on without it.';
    case 'deny_and_stop':
      return approval.kind === 'Exec'
        ? 'Refuses this command and ends the turn.'
        : 'Refuses this and ends the turn.';
    default:
      return '';
  }
}

export const LOCAL_SESSION_MARKERS = [
  'running',
  'needs-approval',
  'needs-input',
  'failed',
] as const;

export type LocalSessionMarker = (typeof LOCAL_SESSION_MARKERS)[number];

export const LOCAL_SESSION_MARKER_LABELS: Record<LocalSessionMarker, string> = {
  running: LOCAL_CODE_COPY.sessionRunning,
  'needs-approval': LOCAL_CODE_COPY.sessionNeedsApproval,
  'needs-input': LOCAL_CODE_COPY.sessionNeedsInput,
  failed: LOCAL_CODE_COPY.sessionFailed,
};

/**
 * What a session's row should say after one runtime event, or undefined when
 * the event says nothing about it. A turn that ends any way but failing clears
 * the row, because nothing about it then needs the reader.
 */
export function nextSessionMarker(
  current: LocalSessionMarker | null,
  event: Exclude<DeveloperSessionEvent, { type: 'runtime-stopped' }>,
): LocalSessionMarker | null | undefined {
  switch (event.type) {
    case 'turn-started':
      return 'running';
    case 'approval-requested':
      return 'needs-approval';
    case 'approval-answered':
      return current === 'needs-approval' ? 'running' : current;
    case 'user-input-requested':
      return 'needs-input';
    case 'user-input-answered':
      return current === 'needs-input' ? 'running' : current;
    case 'turn-finished':
      return event.outcome === 'failed' ? 'failed' : null;
    case 'worktree-setup-log':
    case 'worktree-setup-finished':
      return undefined;
    default:
      return current === null ? 'running' : undefined;
  }
}

/** The row's marker: what the runtime said since this page loaded, else what the CLI listed. */
export function localSessionMarker(
  session: LocalDeveloperSession,
  live: LocalSessionMarker | null | undefined,
): LocalSessionMarker | null {
  if (live !== undefined) return live;
  if (session.status === 'running') return 'running';
  if (session.status === 'awaiting_approval') return 'needs-approval';
  if (session.status === 'failed') return 'failed';
  return null;
}

export function localSessionIsArchived(session: LocalDeveloperSession): boolean {
  return session.status === 'archived' || session.archivedAt !== undefined;
}

export interface LocalQueuedMessage {
  id: string;
  text: string;
  images: string[];
  contextFiles: string[];
  /** The parts of `text` the person did not write. */
  added: string[];
}

/** A message a panel wrote, and the parts of it that are not the person's words. */
export interface LocalComposedMessage {
  text: string;
  added: string[];
}

/**
 * A model as the catalog names it. A model the catalog does not carry, which is
 * any model pulled locally, keeps its own id rather than being hidden.
 */
export function localModelLabel(modelId: string | null): string | null {
  if (!modelId) return null;
  if (isAutoModeModelId(modelId)) {
    return (
      [getDefaultAutoRoutingProfile(), ...getAutoRoutingProfileTiers()].find(
        (profile) => profile.id === modelId,
      )?.label ?? modelId
    );
  }
  return getModelMetadata(modelId)?.name ?? modelId;
}

export function localProviderLabel(providerId: string | null): string | null {
  if (!providerId) return null;
  return providerLabels[providerId] ?? providerId;
}

/** The route that bills the AGI Workforce account, which the app signs in. */
const MANAGED_ACCOUNT_ROUTE = 'managed_cloud';

function isManagedAccountRoute(provider: string | null): boolean {
  return provider === MANAGED_ACCOUNT_ROUTE;
}

export const LOCAL_CLI_PROGRAM = 'agi';

const HOME_PREFIX = '~/';

const SHELL_SAFE_ARGUMENT = /^[A-Za-z0-9._:-]+$/;

function shellQuoted(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function shellArgument(value: string): string {
  return SHELL_SAFE_ARGUMENT.test(value) ? value : shellQuoted(value);
}

/**
 * The CLI as a terminal on this computer has to name it. Nothing puts the copy
 * Desktop carries, or one the user pointed it at, on the PATH, so those are
 * named by where they are. The shell reports a path in display form, with the
 * home folder collapsed, so the tilde stays outside the quotes to expand.
 */
export function localCliProgram(
  status: Pick<DeveloperRuntimeStatus, 'source' | 'path'> | null,
): string {
  if (status === null || status.path === null) return LOCAL_CLI_PROGRAM;
  if (status.source !== 'bundled' && status.source !== 'custom') return LOCAL_CLI_PROGRAM;
  return status.path.startsWith(HOME_PREFIX)
    ? `${HOME_PREFIX}${shellQuoted(status.path.slice(HOME_PREFIX.length))}`
    : shellQuoted(status.path);
}

export function localSignInCommand(provider: string, program = LOCAL_CLI_PROGRAM): string {
  return `${program} login ${provider}`;
}

export function localSessionResumeCommand(sessionId: string, program = LOCAL_CLI_PROGRAM): string {
  return `${program} --resume ${shellArgument(sessionId)}`;
}

/**
 * The failure as this surface says it.
 *
 * The CLI writes for a terminal, so its own line names an environment variable
 * and a shell command. Where the code says exactly what went wrong, the desktop
 * says it in its own words; where it does not, the CLI's line is still the best
 * description anyone has and is shown unchanged.
 */
export function localTurnFailureSentence(
  failure: DeveloperTurnFailure,
  program = LOCAL_CLI_PROGRAM,
): string {
  const provider = localProviderLabel(failure.provider);
  const login = failure.provider ? `\`${localSignInCommand(failure.provider, program)}\`` : null;

  // The account's own route is signed in by this app, never from a terminal:
  // a missing or expired managed session means the app's sign-in has to be
  // renewed, and "agi login managed_cloud" is not something a desktop user runs.
  if (
    failure.code === 'account_signed_out' ||
    (isManagedAccountRoute(failure.provider) &&
      (failure.code === 'provider_auth_missing' || failure.code === 'provider_auth_invalid'))
  ) {
    return 'This session could not use your AGI account because its sign-in has ended. Sign out of AGI and sign back in, then start a new session.';
  }
  if (failure.code === 'plan_excludes_model') {
    return 'Your plan does not include this model. Choose another model for the session, or change your plan in Billing.';
  }

  if (failure.code === 'provider_auth_missing' && provider && login) {
    return `No ${provider} key on this computer. Run ${login} in a terminal, then start a new session.`;
  }
  if (failure.code === 'provider_auth_invalid' && provider && login) {
    return `This computer's ${provider} key was refused. Run ${login} in a terminal to replace it.`;
  }
  if (failure.code === 'provider_rate_limited' && provider) {
    return `${provider} is rate limiting this computer. Wait a moment and send it again.`;
  }
  if (failure.code === 'free_allowance_exhausted') {
    return "The free model has used up the allowance everyone on the Free plan shares, so this is not a limit on this account. It reopens on the provider's own schedule, so send it again later.";
  }
  if (failure.code === 'usage_limit_reached') {
    return 'This account has reached a usage limit its plan sets. Open Usage to see when it resets, then send it again.';
  }
  if (failure.code === 'provider_unavailable' && provider) {
    return `${provider} could not be reached from this computer. If it runs on this computer, start it; or choose another model for this session.`;
  }
  if (failure.code === 'stream_interrupted') {
    return provider
      ? `${provider} stopped part way through the response. Send it again to get the rest.`
      : 'The response stopped part way through. Send it again to get the rest.';
  }
  if (failure.code === 'output_limit_reached') {
    return "The answer reached this model's maximum length and stopped there. Ask for a shorter answer, or split the request.";
  }
  if (failure.code === 'refused_by_safety') {
    return "The provider's safety system declined this request.";
  }
  if (failure.code === 'network') {
    return 'This computer could not reach the network.';
  }
  if (failure.code === 'context_window_exceeded') {
    return 'This session is longer than the model can read. Start a new one to carry on.';
  }
  if (failure.code === 'tool_denied') {
    return 'The agent stopped because a command it needed was denied.';
  }
  if (failure.code === 'timeout') {
    return 'The turn ran too long and was stopped.';
  }
  return failure.message;
}

/**
 * What a refused coding-runtime request says to the person. When the runtime
 * named the kind of failure, it is said the way a failed turn is, with what to
 * do about it; otherwise the runtime's own sentence is kept.
 */
export function localRuntimeFailureMessage(
  cause: unknown,
  fallback: string,
  program = LOCAL_CLI_PROGRAM,
): string {
  if (cause instanceof DesktopRuntimeError && cause.failure) {
    return localTurnFailureSentence(cause.failure, program);
  }
  return toUserMessage(cause, fallback);
}

/**
 * What this surface can actually do about a failure.
 *
 * Signing a provider in happens in a terminal, so the offer is the command
 * rather than a button that cannot do what it says. An action the desktop
 * cannot carry out gets no button at all.
 */
export type LocalFailureAction =
  { kind: 'retry' } | { kind: 'copy'; text: string } | { kind: 'upgrade' } | null;

export function localOfferFor(
  action: DeveloperTurnFailure['action'],
  provider: string | null,
  retryable: boolean,
  program = LOCAL_CLI_PROGRAM,
): LocalFailureAction {
  if (action === 'retry' && retryable) return { kind: 'retry' };
  if (action === 'upgrade_plan') return { kind: 'upgrade' };
  if (action === 'sign_in_provider' && provider && !isManagedAccountRoute(provider)) {
    return { kind: 'copy', text: localSignInCommand(provider, program) };
  }
  return null;
}

export function localFailureAction(
  failure: DeveloperTurnFailure,
  program = LOCAL_CLI_PROGRAM,
): LocalFailureAction {
  return localOfferFor(failure.action, failure.provider, failure.retryable, program);
}

const MANAGED_LOCAL_MODELS_CAPABILITY = 'developer_surfaces';

/**
 * Whether the plan lets a session on this computer run on the account's own
 * models. The CLI signs in with a developer token, which the gateway admits
 * only on plans with developer surfaces. An unknown plan is not refused here;
 * the gateway still decides.
 */
export function managedLocalModelsIncluded(planTier: string | null | undefined): boolean {
  if (planTier === null || planTier === undefined || planTier === '') return true;
  return canUseBillingPlanCapability(planTier, MANAGED_LOCAL_MODELS_CAPABILITY);
}

/** The first plan on sale that runs the account's models in a session on this computer. */
export function localCloudModelsPlan() {
  return (
    SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.find((plan) =>
      canUseBillingPlanCapability(plan, MANAGED_LOCAL_MODELS_CAPABILITY),
    ) ?? null
  );
}

export function localCloudModelsPlanLine(): string {
  const plan = localCloudModelsPlan();
  return plan === null
    ? LOCAL_CODE_COPY.cloudModelsNotInPlan
    : LOCAL_CODE_COPY.cloudModelsFromPlan(getBillingPlanPricing(plan).label);
}

/**
 * What a model the plan leaves out is said as. The account's models are out
 * because the plan has no developer surfaces, which names the plan that has
 * them; any other refusal is the CLI's own, about that model alone, and a plan
 * that already includes developer surfaces must not be told to buy them.
 */
export function localModelPlanLine(
  setup: LocalProviderSetup,
  model: string,
  planTier: string | null | undefined,
): string {
  return isManagedAccountRoute(setup.provider) && !managedLocalModelsIncluded(planTier)
    ? localCloudModelsPlanLine()
    : LOCAL_CODE_COPY.modelNotInPlan(model);
}

const PLAN_EXCLUDED: NonNullable<DeveloperRuntimeModels['hostModels'][number]['unreachable']> = {
  code: 'plan_excludes_model',
  action: 'upgrade_plan',
  provider: MANAGED_ACCOUNT_ROUTE,
};

/**
 * The host's verdicts with the plan applied. The CLI reports the account's
 * models as reachable once it is signed in, but on a plan without developer
 * surfaces the gateway refuses every turn on them, so they are offered as an
 * upgrade instead of a choice that fails after the user has written a task.
 */
export function withPlanModelVerdicts(
  runtime: DeveloperRuntimeModels | null,
  planTier: string | null | undefined,
): DeveloperRuntimeModels | null {
  if (runtime === null) return runtime;
  runtime = withUpgradesOnSale(runtime, planTier);
  if (managedLocalModelsIncluded(planTier)) return runtime;
  const onAccount = (model: DeveloperRuntimeModels['models'][number]) =>
    !model.local && isManagedAccountRoute(model.provider);
  const accountDefault =
    runtime.defaultModelId !== null &&
    (runtime.models.some((model) => model.id === runtime.defaultModelId && onAccount(model)) ||
      runtime.hostModels.some(
        (model) => model.id === runtime.defaultModelId && model.trustMode === 'managed',
      ));
  return {
    ...runtime,
    models: runtime.models.filter((model) => !onAccount(model)),
    hostModels: runtime.hostModels.map((model) =>
      model.trustMode === 'managed' &&
      (model.reachable || model.unreachable?.code === 'plan_excludes_model')
        ? { ...model, reachable: false, unreachable: PLAN_EXCLUDED }
        : model,
    ),
    defaultModelId: accountDefault ? null : runtime.defaultModelId,
  };
}

/**
 * Whether a plan the account could move to by itself includes this model in a
 * session on this computer. An organization or contract plan has no such plan
 * (`getNextUpgradeTier` is null for it), and a model no plan on sale includes
 * has none either: in both cases an Upgrade offer would sell nothing.
 */
export function localModelUpgradeOnSale(
  modelId: string,
  planTier: string | null | undefined,
): boolean {
  const next = getNextUpgradeTier(planTier);
  if (next === null) return false;
  const ladder: readonly string[] = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER;
  return ladder
    .slice(ladder.indexOf(next))
    .some(
      (plan) =>
        canUseBillingPlanCapability(plan, MANAGED_LOCAL_MODELS_CAPABILITY) &&
        canAccessModelForSubscriptionTier(modelId, plan),
    );
}

/**
 * The CLI says "upgrade" for every model its plan check refuses. With the
 * account's plan known, that offer stays only where an upgrade on sale
 * includes the model; elsewhere the model is said to be unavailable, with no
 * offer. An unknown plan keeps the CLI's verdict.
 */
function withUpgradesOnSale(
  runtime: DeveloperRuntimeModels,
  planTier: string | null | undefined,
): DeveloperRuntimeModels {
  if (planTier === null || planTier === undefined || planTier === '') return runtime;
  const offersNothing = (model: DeveloperRuntimeModels['hostModels'][number]) =>
    model.unreachable?.action === 'upgrade_plan' && !localModelUpgradeOnSale(model.id, planTier);
  if (!runtime.hostModels.some(offersNothing)) return runtime;
  return {
    ...runtime,
    hostModels: runtime.hostModels.map((model) =>
      offersNothing(model) && model.unreachable
        ? { ...model, unreachable: { ...model.unreachable, action: 'none' } }
        : model,
    ),
  };
}

/**
 * The folder's history with the plan applied. A CLI that gives no host
 * verdicts offers the models a folder used before, and on a plan without
 * developer surfaces a session that ran on the account's models is no evidence
 * that one can run now.
 */
export function withPlanModelHistory(
  sessions: readonly LocalDeveloperSession[],
  planTier: string | null | undefined,
): readonly LocalDeveloperSession[] {
  if (managedLocalModelsIncluded(planTier)) return sessions;
  return sessions.filter(
    (session) => session.trustMode !== 'managed' && !isManagedAccountRoute(session.provider),
  );
}

/**
 * A turn on the account's models that the gateway refused because the plan
 * has no developer surfaces reaches the host as a bare access refusal. With
 * the plan known, it is said as what it is and offers the upgrade.
 */
export function withPlanTurnFailure<T extends { failure: DeveloperTurnFailure | null }>(
  turn: T,
  planTier: string | null | undefined,
): T {
  const failure = turn.failure;
  if (
    failure === null ||
    managedLocalModelsIncluded(planTier) ||
    !isManagedAccountRoute(failure.provider) ||
    failure.code !== 'invalid_request'
  ) {
    return turn;
  }
  return {
    ...turn,
    failure: { ...failure, code: 'plan_excludes_model', action: 'upgrade_plan', retryable: false },
  };
}

/** The model a draft would start on is one the plan does not include. */
export function localDraftNeedsPlan(
  runtime: DeveloperRuntimeModels | null,
  choices: readonly LocalModelChoice[],
  modelId: string,
  planTier: string | null | undefined,
): boolean {
  if (managedLocalModelsIncluded(planTier) || runtime === null) return false;
  if (modelId !== '') return localModelSetup(runtime, modelId)?.offer?.kind === 'upgrade';
  return choices.length === 0;
}

/**
 * What "Send it again" would send for a failed turn, or null when this page
 * never saw what was asked: a turn started from a phone or the CLI, or one
 * already running when the session was opened, has no prompt here, and its
 * question is known only if the stored conversation carries it for that turn.
 */
export function localRetryPrompt(
  turn: Pick<LocalTurn, 'prompt' | 'turnId'>,
  messages: readonly DeveloperMessage[],
): string | null {
  if (turn.prompt.trim() !== '') return turn.prompt;
  if (turn.turnId === null) return null;
  const asked = messages.filter(
    (message) => message.role === 'user' && message.turnId === turn.turnId,
  );
  const text = asked[asked.length - 1]?.text ?? '';
  return text.trim() === '' ? null : text;
}

export const LOCAL_FAILURE_ACTION_LABELS = {
  retry: 'Send it again',
  copy: 'Copy the sign-in command',
  copyCommand: 'Copy the command',
  copied: 'Copied',
  upgrade: 'Upgrade',
} as const;

export interface LocalModelChoice {
  id: string;
  label: string;
  /** Why this model is offered, which is also how far it has been proven. */
  evidence: 'reachable' | 'used-here' | 'installed' | 'configured';
}

/**
 * One route the host cannot reach, and what makes it reachable. Reachability
 * cannot differ inside a route, so the row is the route, not each model on it.
 */
export interface LocalProviderSetup {
  provider: string;
  label: string;
  count: number;
  offer: LocalFailureAction;
  /** `plan` when the account's plan is what keeps these models out, `setup` when this machine is. */
  reason: 'plan' | 'setup';
}

const EVIDENCE_ORDER: Record<LocalModelChoice['evidence'], number> = {
  reachable: 0,
  'used-here': 1,
  installed: 2,
  configured: 3,
};

export const LOCAL_MODEL_EVIDENCE_LABELS: Record<LocalModelChoice['evidence'], string> = {
  reachable: 'Ready on this device',
  'used-here': 'Used in this folder',
  installed: 'On this computer',
  configured: 'The CLI default',
};

export const LOCAL_MODEL_SETUP_HEADING = 'Needs setup on this machine';

export const LOCAL_MODEL_UPGRADE_HEADING = 'Not in your plan';

export const LOCAL_MODEL_NOT_OFFERED_HEADING = 'Not available in coding sessions';

export const LOCAL_MODELS_HELP_ARTICLE = 'local-mode';

export function localModelSetupCount(setup: LocalProviderSetup): string {
  return translateUiPlural('settings', 'counts.models', setup.count, {
    one: '{{count}} model',
    other: '{{count}} models',
  });
}

/**
 * The models offered for a session in one folder. A CLI that predates
 * `hostModels` gives no verdict, so there the folder's history stands in,
 * with the plan applied.
 */
export function localModelChoices(
  runtime: DeveloperRuntimeModels | null,
  sessions: readonly LocalDeveloperSession[],
  planTier: string | null | undefined = null,
): LocalModelChoice[] {
  const byId = new Map<string, LocalModelChoice>();

  const accountAuto = localAccountAutoModel(runtime, planTier);
  if (accountAuto !== null) {
    byId.set(accountAuto, {
      id: accountAuto,
      label: localModelLabel(accountAuto) ?? accountAuto,
      evidence: 'reachable',
    });
  }

  if (runtime !== null && runtime.hostModels.length > 0) {
    for (const model of runtime.hostModels) {
      if (!model.reachable || byId.has(model.id)) continue;
      byId.set(model.id, {
        id: model.id,
        label: localModelLabel(model.id) ?? model.id,
        evidence: 'reachable',
      });
    }
  } else {
    for (const session of withPlanModelHistory(sessions, planTier)) {
      if (!session.model || byId.has(session.model)) continue;
      byId.set(session.model, {
        id: session.model,
        label: localModelLabel(session.model) ?? session.model,
        evidence: 'used-here',
      });
    }
    for (const model of runtime?.models ?? []) {
      if (byId.has(model.id)) continue;
      byId.set(model.id, {
        id: model.id,
        label: localModelLabel(model.id) ?? model.id,
        evidence: 'installed',
      });
    }
  }

  const configured = runtime?.defaultModelId;
  if (configured && !byId.has(configured) && localModelSetup(runtime, configured) === null) {
    byId.set(configured, {
      id: configured,
      label: localModelLabel(configured) ?? configured,
      evidence: 'configured',
    });
  }

  return [...byId.values()].sort((a, b) => EVIDENCE_ORDER[a.evidence] - EVIDENCE_ORDER[b.evidence]);
}

/**
 * The account's own Auto route, offered when the runtime is signed in to the
 * account and can reach at least one of the account's models on this plan. It
 * is what the runtime itself starts a signed-in session on when none is named,
 * and it routes each turn among the models the plan includes, by cost.
 */
export function localAccountAutoModel(
  runtime: DeveloperRuntimeModels | null,
  planTier: string | null | undefined,
): string | null {
  if (runtime === null || !runtime.managedSignedIn || !managedLocalModelsIncluded(planTier)) {
    return null;
  }
  const reachable = runtime.hostModels.some(
    (model) => model.reachable && model.trustMode === 'managed',
  );
  return reachable ? getDefaultAutoRoutingProfile().id : null;
}

/** The boundary a turn on this model would cross, or null when the host does not say. */
export function localModelTrustMode(
  runtime: DeveloperRuntimeModels | null,
  modelId: string,
): LocalDeveloperSession['trustMode'] | null {
  const host = runtime?.hostModels.find((model) => model.id === modelId);
  if (host !== undefined) return host.trustMode;
  if (runtime?.managedSignedIn === true && isAutoModeModelId(modelId)) return 'managed';
  if (runtime?.models.some((model) => model.id === modelId && model.local)) return 'local';
  return null;
}

/** The routes the host cannot reach, one row each, most models first. */
export function localProviderSetups(
  runtime: DeveloperRuntimeModels | null,
  program = LOCAL_CLI_PROGRAM,
): LocalProviderSetup[] {
  const byRoute = new Map<string, LocalProviderSetup>();

  for (const model of runtime?.hostModels ?? []) {
    if (model.reachable || model.unreachable === null) continue;
    const provider = model.unreachable.provider ?? model.provider;
    const reason = model.unreachable.code === 'plan_excludes_model' ? 'plan' : 'setup';
    const offer = localOfferFor(model.unreachable.action, provider, false, program);
    const key = setupKey(provider, reason, offer);
    const existing = byRoute.get(key);
    if (existing !== undefined) {
      existing.count += 1;
      continue;
    }
    byRoute.set(key, {
      provider,
      label: isManagedAccountRoute(provider)
        ? LOCAL_CODE_COPY.cloudModels
        : (localProviderLabel(getModelMetadata(model.id)?.provider ?? provider) ?? provider),
      count: 1,
      offer,
      reason,
    });
  }

  return [...byRoute.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function setupKey(
  provider: string,
  reason: LocalProviderSetup['reason'],
  offer: LocalFailureAction,
): string {
  return JSON.stringify([provider, reason, offer?.kind ?? null]);
}

/** The route a model needs before it can run, or null when it can run now. */
export function localModelSetup(
  runtime: DeveloperRuntimeModels | null,
  modelId: string | null,
  program = LOCAL_CLI_PROGRAM,
): LocalProviderSetup | null {
  if (!modelId) return null;
  const host = (runtime?.hostModels ?? []).find((model) => model.id === modelId);
  if (host === undefined || host.reachable || host.unreachable === null) return null;
  const provider = host.unreachable.provider ?? host.provider;
  const reason = host.unreachable.code === 'plan_excludes_model' ? 'plan' : 'setup';
  const key = setupKey(
    provider,
    reason,
    localOfferFor(host.unreachable.action, provider, false, program),
  );
  return (
    localProviderSetups(runtime, program).find(
      (setup) => setupKey(setup.provider, setup.reason, setup.offer) === key,
    ) ?? null
  );
}

const TOP_QUALITY_TIER = 'best';

function offeredCost(modelId: string): number {
  const metadata = getModelMetadataById(modelId);
  if (!metadata) return 0;
  const rates = resolveEffectiveModelPricing(metadata, new Date());
  return rates.inputCost + rates.outputCost;
}

function isTopTier(modelId: string): boolean {
  return getModelMetadata(modelId)?.qualityTier === TOP_QUALITY_TIER;
}

/**
 * The model a session started here begins on. A top-tier route is never the
 * silent choice, so the folder's own history comes first, then the host's
 * default while it is not top tier. A signed-in account whose plan runs its
 * models here starts on the account's Auto route, as the runtime itself does
 * when no model is named, rather than on whichever local model is cheapest:
 * a model installed on this machine is listed whether or not it can hold a
 * coding turn. Otherwise the cheapest route on offer; a model the catalog does
 * not price is one this machine runs itself, and costs nothing to call.
 */
export function startingModelId(
  runtime: DeveloperRuntimeModels | null,
  sessions: readonly LocalDeveloperSession[],
  planTier: string | null | undefined = null,
): string | undefined {
  return startingModelAmong(localModelChoices(runtime, sessions, planTier), runtime, sessions);
}

function startingModelAmong(
  choices: readonly LocalModelChoice[],
  runtime: DeveloperRuntimeModels | null,
  sessions: readonly LocalDeveloperSession[],
): string | undefined {
  if (choices.length === 0) return undefined;
  const offered = new Set(choices.map((choice) => choice.id));

  const lastUsed = [...sessions]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .find((session) => session.model !== null && offered.has(session.model))?.model;
  if (lastUsed) return lastUsed;

  const configured = runtime?.defaultModelId;
  const vouchedFor = choices.some(
    (choice) => choice.id === configured && choice.evidence !== 'configured',
  );
  if (configured && vouchedFor && !isTopTier(configured)) return configured;

  const accountAuto = choices.find((choice) => isAutoModeModelId(choice.id));
  if (accountAuto) return accountAuto.id;

  return choices.reduce((cheapest, choice) =>
    offeredCost(choice.id) < offeredCost(cheapest.id) ? choice : cheapest,
  ).id;
}

/**
 * The model a session started straight from a folder, with no draft, begins
 * on. Null when the plan leaves out the account's models and nothing else is
 * ready, or the folder's models are not read yet: a start with no model lets
 * the CLI fall back to its own default, which can be one of the account's.
 */
export function planStartingModelId(
  runtime: DeveloperRuntimeModels | null,
  sessions: readonly LocalDeveloperSession[],
  planTier: string | null | undefined,
): string | undefined | null {
  const model = startingModelId(runtime, sessions, planTier);
  if (managedLocalModelsIncluded(planTier)) return model;
  return runtime === null || model === undefined ? null : model;
}

export interface LocalSessionModels {
  /** Models the open session can switch to: the ones in its own trust boundary. */
  here: LocalModelChoice[];
  /** Models only a new session can run, because they sit in another trust boundary. */
  elsewhere: LocalModelChoice[];
  ready: string | undefined;
  readyElsewhere: string | undefined;
}

/**
 * The models an open session is offered. The CLI refuses a turn that moves a
 * Local session onto a key or the account, or a Managed one off the account,
 * so a model in another boundary is a new session, never a switch. A model
 * the host gives no boundary for, and a session whose own is unverified, are
 * offered as before.
 */
export function localSessionModels(
  runtime: DeveloperRuntimeModels | null,
  sessions: readonly LocalDeveloperSession[],
  trustMode: LocalDeveloperSession['trustMode'],
  planTier: string | null | undefined = null,
): LocalSessionModels {
  const choices = localModelChoices(runtime, sessions, planTier);
  const here: LocalModelChoice[] = [];
  const elsewhere: LocalModelChoice[] = [];
  for (const choice of choices) {
    const trust =
      runtime?.hostModels.find((model) => model.id === choice.id)?.trustMode ??
      (isAutoModeModelId(choice.id) ? localModelTrustMode(runtime, choice.id) : null) ??
      undefined;
    if (trustMode === 'unknown' || trust === undefined || trust === trustMode) here.push(choice);
    else elsewhere.push(choice);
  }
  return {
    here,
    elsewhere,
    ready: startingModelAmong(here, runtime, sessions),
    readyElsewhere: startingModelAmong(elsewhere, runtime, sessions),
  };
}

export function newSessionLabel(folderName: string): string {
  return `${LOCAL_CODE_COPY.newSessionPrefix} ${folderName}`;
}

export function localSessionOriginLabel(session: LocalDeveloperSession): string {
  return DEVELOPER_SESSION_ORIGIN_LABELS[session.origin];
}

export function localSessionTrustLabel(session: LocalDeveloperSession): string {
  return DEVELOPER_SESSION_TRUST_LABELS[session.trustMode];
}

/**
 * The line under a session's title: where it lives, then what answered it.
 * A folder with no branch is not in a repository, so the branch is dropped
 * rather than printed as an absence.
 */
export function localSessionContext(
  session: LocalDeveloperSession,
  group: Pick<DeveloperSessionGroup, 'name' | 'branch'>,
): string {
  return [group.name, group.branch, localModelLabel(session.model), localSessionTrustLabel(session)]
    .filter((part): part is string => Boolean(part))
    .join(' · ');
}

export interface LocalFileChange {
  path: string;
  change: DeveloperFileChange;
}

export const LOCAL_TOOL_STATES = ['queued', 'running', 'finished'] as const;

export type LocalToolState = (typeof LOCAL_TOOL_STATES)[number];

export interface LocalToolRun {
  toolCallId: string;
  name: string;
  summary: string;
  output: string;
  isError: boolean;
  state: LocalToolState;
  /** The command line, when this call is a shell command the runtime named. */
  command: string | null;
  files: LocalFileChange[];
}

export interface LocalTurnDiff {
  unifiedDiff: string;
  paths: string[];
}

/** A turn's diff with what each file underwent, which outlives the live turn it came from. */
export interface LocalTurnChanges extends LocalTurnDiff {
  changes: Record<string, DeveloperFileChange>;
}

export function localTurnChanges(
  diff: LocalTurnDiff,
  tools: readonly LocalToolRun[],
): LocalTurnChanges {
  const changes: Record<string, DeveloperFileChange> = {};
  for (const tool of tools) {
    for (const file of tool.files) changes[file.path] = file.change;
  }
  return { ...diff, changes };
}

export function localFileChangeLabel(changes: LocalTurnChanges, path: string): string {
  return DEVELOPER_FILE_CHANGE_LABELS[changes.changes[path] ?? 'modified'];
}

export function localWorkspaceRelativePath(path: string, workspace: string): string {
  if (workspace === '') return path;
  const windows = /^(?:[a-z]:[\\/]|\\\\)/iu.test(workspace);
  const root = windows ? workspace.replaceAll('\\', '/') : workspace;
  const candidate = windows ? path.replaceAll('\\', '/') : path;
  const prefix = root.endsWith('/') ? root : `${root}/`;
  const matches = windows
    ? candidate.toLowerCase().startsWith(prefix.toLowerCase())
    : candidate.startsWith(prefix);
  return matches ? candidate.slice(prefix.length) || path : path;
}

export interface LocalTurn {
  turnId: string | null;
  prompt: string;
  /** Messages the reader added while this turn ran, in the order the CLI took them. */
  steered: string[];
  reply: string;
  tools: LocalToolRun[];
  diff: LocalTurnDiff | null;
  outcome: DeveloperTurnOutcome | null;
  failure: DeveloperTurnFailure | null;
  /** When the shell heard the turn begin and end, as ISO times; absent from a shell that does not say. */
  startedAt?: string | null;
  endedAt?: string | null;
}

/**
 * What an ended turn did, kept for as long as the page is open. The CLI stores
 * what was said and not the steps, so this is where its folded line comes from.
 */
export type LocalFinishedTurn = Pick<
  LocalTurn,
  'reply' | 'tools' | 'diff' | 'startedAt' | 'endedAt'
> & { turnId: string };

export const EMPTY_LOCAL_TURN: LocalTurn = {
  turnId: null,
  prompt: '',
  steered: [],
  reply: '',
  tools: [],
  diff: null,
  outcome: null,
  failure: null,
};

/** What a step row names: a command line, because only that says what a command does, else the CLI's summary. */
export function localToolLabel(tool: LocalToolRun): string {
  return tool.command ?? tool.summary;
}

/** The files one call wrote, as the step row lists them under its output. */
export function localToolFileLines(tool: LocalToolRun): string[] {
  return tool.files.map((file) => `${DEVELOPER_FILE_CHANGE_LABELS[file.change]} ${file.path}`);
}

const OUTCOME_STOP_REASONS: Record<DeveloperTurnOutcome, CloudCodeAgentStopReason> = {
  completed: 'done',
  failed: 'error',
  interrupted: 'cancelled',
};

export function localTurnStopReason(turn: LocalTurn): CloudCodeAgentStopReason | null {
  return turn.outcome ? OUTCOME_STOP_REASONS[turn.outcome] : null;
}

export function localTurnIsRunning(turn: LocalTurn): boolean {
  return turn.turnId !== null && turn.outcome === null;
}

const CHANGE_KINDS: Record<DeveloperFileChange, CloudCodeChangeKind> = {
  created: 'created',
  modified: 'edited',
  deleted: 'deleted',
};

/** What the turn's diff says of each file, by path. */
function localFileChanges(
  turn: Pick<LocalTurn, 'tools' | 'diff'>,
  workspace: string,
): Map<string, CloudCodeStepChange> {
  const { diff } = turn;
  if (diff === null) return new Map();
  const bodies = turnDiffByPath(diff.unifiedDiff, diff.paths);
  const paths = diff.paths.length > 0 ? [...new Set(diff.paths)] : [...bodies.keys()];
  const { changes } = localTurnChanges(diff, turn.tools);
  return new Map(
    paths.map((path) => {
      const body = bodies.get(path) ?? '';
      const counts = diffLineCounts(body);
      return [
        path,
        {
          path: localWorkspaceRelativePath(path, workspace),
          kind: CHANGE_KINDS[changes[path] ?? 'modified'],
          added: counts?.added ?? null,
          removed: counts?.removed ?? null,
          diff: body,
        },
      ];
    }),
  );
}

/**
 * One step per call, and one per file for a call that wrote several. The CLI
 * diffs the turn and not the call, so a file's lines are given to a step only
 * when no other call wrote that file.
 */
function localSteps(
  tools: readonly LocalToolRun[],
  changes: ReadonlyMap<string, CloudCodeStepChange>,
  workspace: string,
): { steps: CloudCodeAgentStep[]; runningStep: number | null } {
  const writes = new Map<string, number>();
  for (const { path } of tools.flatMap((tool) => tool.files)) {
    writes.set(path, (writes.get(path) ?? 0) + 1);
  }
  const steps: CloudCodeAgentStep[] = [];
  let runningStep: number | null = null;
  for (const tool of tools) {
    if (tool.state === 'queued') continue;
    const step = {
      toolName: tool.name,
      label: localToolLabel(tool),
      output: [tool.output, ...localToolFileLines(tool)].filter(Boolean).join('\n'),
      isError: tool.isError,
    };
    if (tool.state === 'running') runningStep = steps.length;
    if (tool.command !== null || tool.isError || tool.files.length === 0) {
      steps.push({ index: steps.length, ...step });
      continue;
    }
    for (const file of tool.files) {
      const whole = writes.get(file.path) === 1 ? changes.get(file.path) : undefined;
      steps.push({
        index: steps.length,
        ...step,
        change: {
          path: localWorkspaceRelativePath(file.path, workspace),
          kind: CHANGE_KINDS[file.change],
          added: whole?.added ?? null,
          removed: whole?.removed ?? null,
          diff: whole?.diff ?? '',
        },
      });
    }
  }
  return { steps, runningStep };
}

function localStepsItem(
  id: string,
  turn: Pick<LocalTurn, 'tools' | 'diff' | 'startedAt' | 'endedAt'>,
  workspace: string,
  running: boolean,
): CodeTranscriptItem | null {
  const changes = localFileChanges(turn, workspace);
  const { steps, runningStep } = localSteps(turn.tools, changes, workspace);
  if (steps.length === 0 && changes.size === 0) return null;
  return {
    kind: 'steps',
    id,
    at: '',
    steps,
    ...(turn.startedAt ? { startedAt: turn.startedAt } : {}),
    ...(turn.endedAt ? { endedAt: turn.endedAt } : {}),
    ...(running && runningStep !== null ? { runningStep } : {}),
    ...(turn.diff === null ? {} : { files: [...changes.values()] }),
  };
}

/**
 * Where each kept turn's steps belong: before the first thing it said. The
 * newest turn is also known by its words, for a conversation whose stored
 * messages carry no turn.
 */
function finishedTurnPlaces(
  messages: readonly DeveloperMessage[],
  finished: readonly LocalFinishedTurn[],
): Map<number, LocalFinishedTurn> {
  const places = new Map<number, LocalFinishedTurn>();
  const said = messages
    .map((message, index) => ({ ...message, index }))
    .filter((message) => message.role === 'assistant' && message.text.trim() !== '');
  for (const turn of finished) {
    const first = said.find((message) => message.turnId === turn.turnId);
    if (first) places.set(first.index, turn);
  }
  const newest = finished.at(-1);
  const last = said.at(-1);
  if (
    newest &&
    last &&
    last.index === messages.length - 1 &&
    last.turnId === undefined &&
    last.text.trim() === newest.reply.trim()
  ) {
    places.set(last.index, newest);
  }
  return places;
}

export interface LocalTranscriptRecord {
  /** The session's folder, which paths are shown relative to. */
  workspace?: string;
  finished?: readonly LocalFinishedTurn[];
}

/**
 * The persisted transcript, then the turn in flight.
 *
 * A stored message carries no stop reason and no timestamp, so its reply block
 * shows neither: the CLI records what was said, not how each past turn ended,
 * and printing "Finished" under every one of them would be an invention. The
 * turns that ended while the page was open have their steps back.
 */
export function localTranscriptItems(
  messages: readonly DeveloperMessage[],
  turn: LocalTurn,
  program = LOCAL_CLI_PROGRAM,
  { workspace = '', finished = [] }: LocalTranscriptRecord = {},
): CodeTranscriptItem[] {
  const items: CodeTranscriptItem[] = [];
  const places = finishedTurnPlaces(
    messages,
    finished.filter((entry) => entry.turnId !== turn.turnId),
  );

  messages.forEach((message, index) => {
    if (message.text.trim() === '') return;
    if (message.role === 'user') {
      const startsTurn =
        message.turnId !== undefined && message.turnId !== messages[index - 1]?.turnId;
      items.push({
        kind: 'task',
        id: `stored-${index}`,
        at: '',
        text: message.text,
        mode: CLOUD_CODE_DEFAULT_TURN_MODE,
        ...(startsTurn && message.turnId ? { rewindTurnId: message.turnId } : {}),
      });
      return;
    }
    const kept = places.get(index);
    const steps = kept && localStepsItem(`stored-${index}-steps`, kept, workspace, false);
    if (steps) items.push(steps);
    items.push({
      kind: 'reply',
      id: `stored-${index}`,
      at: '',
      text: message.text,
      stopReason: null,
      retryGoal: null,
      retryMode: CLOUD_CODE_DEFAULT_TURN_MODE,
    });
  });

  if (turn.prompt !== '') {
    items.push({
      kind: 'task',
      id: 'live-task',
      at: '',
      text: turn.prompt,
      mode: CLOUD_CODE_DEFAULT_TURN_MODE,
    });
  }
  turn.steered.forEach((text, index) => {
    if (text.trim() === '') return;
    items.push({
      kind: 'task',
      id: `live-steer-${index}`,
      at: '',
      text,
      mode: CLOUD_CODE_DEFAULT_TURN_MODE,
    });
  });
  const steps = localStepsItem('live-steps', turn, workspace, turn.outcome === null);
  if (steps) items.push(steps);
  const said = turn.failure === null ? null : localTurnFailureSentence(turn.failure, program);
  const reply = [turn.reply, said].filter(Boolean).join('\n\n');
  const stoppedInSilence = turn.outcome === 'interrupted' || turn.outcome === 'failed';
  if (reply !== '' || (steps && stoppedInSilence)) {
    items.push({
      kind: 'reply',
      id: 'live-reply',
      at: '',
      text: reply,
      stopReason: localTurnStopReason(turn),
      retryGoal: null,
      retryMode: CLOUD_CODE_DEFAULT_TURN_MODE,
    });
  }

  return items;
}

export interface LocalFolderChoice {
  rootId: string;
  name: string;
  branch: string | null;
  unavailable: string | null;
}

/** One project MCP server in one folder: the same name can come from the MCP file and a plugin. */
export function localMcpServerKey(
  rootId: string,
  server: DeveloperMcpServerAwaitingApproval,
): string {
  return JSON.stringify([rootId, server.scope, server.name]);
}

/** The approved folders, without the worktrees made from them. */
export function localFolderGroups(
  groups: readonly DeveloperSessionGroup[],
): DeveloperSessionGroup[] {
  return groups.filter((group) => group.worktree === undefined);
}

export function localFolderChoices(groups: readonly DeveloperSessionGroup[]): LocalFolderChoice[] {
  return localFolderGroups(groups)
    .filter((group) => !isSshEnvironmentId(group.rootId))
    .map((group) => ({
      rootId: group.rootId,
      name: group.name,
      branch: group.branch,
      unavailable: group.unavailable
        ? `${group.unavailable.message} ${group.unavailable.hint}`
        : null,
    }));
}

export function localFolderChoice(
  groups: readonly DeveloperSessionGroup[],
  rootId: string | null,
): LocalFolderChoice | null {
  if (!rootId) return null;
  return localFolderChoices(groups).find((choice) => choice.rootId === rootId) ?? null;
}

/**
 * The folder a new session starts in: the one whose sessions were touched most
 * recently, ignoring folders whose runtime cannot start one at all.
 */
export function preferredLocalRootId(groups: readonly DeveloperSessionGroup[]): string | null {
  const ranked = localFolderGroups(groups)
    .filter((group) => !isSshEnvironmentId(group.rootId))
    .filter((group) => group.unavailable === undefined)
    .map((group) => ({
      rootId: group.rootId,
      at: group.sessions.reduce(
        (latest, session) => (session.updatedAt > latest ? session.updatedAt : latest),
        '',
      ),
    }))
    .sort((a, b) => b.at.localeCompare(a.at));
  return ranked[0]?.rootId ?? null;
}

/**
 * The one line to show when every approved folder reports the same reason for
 * having no runtime, which is what a machine without the CLI looks like.
 */
export function sharedUnavailableLine(groups: readonly DeveloperSessionGroup[]): string | null {
  const folders = localFolderGroups(groups);
  const messages = folders.map((group) => group.unavailable).filter((value) => value !== undefined);
  if (messages.length === 0 || messages.length !== folders.length) return null;
  const first = messages[0];
  if (!first) return null;
  const same = messages.every((value) => value?.message === first.message);
  return same ? `${first.message} ${first.hint}` : null;
}

export type LocalRouteResolution =
  | { kind: 'found'; session: LocalDeveloperSession }
  | { kind: 'waiting'; notice: string }
  | { kind: 'missing' };

export function localRouteCommandAccessGroup(
  groups: readonly DeveloperSessionGroup[],
  rootId: string,
): DeveloperSessionGroup | undefined {
  const approvedId = approvedRootId(rootId);
  return groups.find((group) => group.rootId === approvedId && group.sessionsWithheld);
}

export function resolveLocalRoute(
  groups: readonly DeveloperSessionGroup[],
  wanted: { rootId: string; threadId: string },
  listError: string | null,
): LocalRouteResolution {
  const group = groups.find((candidate) => candidate.rootId === wanted.rootId);
  const session = group?.sessions.find((candidate) => candidate.id === wanted.threadId);
  if (session) return { kind: 'found', session };
  if (localRouteCommandAccessGroup(groups, wanted.rootId)) {
    return { kind: 'waiting', notice: LOCAL_CODE_COPY.sessionWithheld };
  }
  const listing =
    group ?? groups.find((candidate) => candidate.rootId === approvedRootId(wanted.rootId));
  if (listing?.unavailable) {
    return {
      kind: 'waiting',
      notice: `${listing.unavailable.message} ${listing.unavailable.hint}`,
    };
  }
  if (!group && listing?.worktreesUnavailable) {
    return { kind: 'waiting', notice: listing.worktreesUnavailable };
  }
  if (listError !== null) return { kind: 'waiting', notice: LOCAL_CODE_COPY.sessionUnreadable };
  return { kind: 'missing' };
}

const NPM_PLACEHOLDER_TEST = 'no test specified';

function packageTestScript(packageJson: string | null): string | null {
  if (packageJson === null) return null;
  try {
    const parsed: unknown = JSON.parse(packageJson);
    if (!parsed || typeof parsed !== 'object') return null;
    const scripts = (parsed as { scripts?: unknown }).scripts;
    if (!scripts || typeof scripts !== 'object') return null;
    const test = (scripts as Record<string, unknown>)['test'];
    return typeof test === 'string' && !test.includes(NPM_PLACEHOLDER_TEST) ? test : null;
  } catch {
    return null;
  }
}

/**
 * The command that runs this project's own tests, read from the files at the
 * top of the folder, or null when the folder does not declare one.
 */
export function detectTestCommand(
  topLevelNames: readonly string[],
  packageJson: string | null,
): string | null {
  const has = (name: string) => topLevelNames.includes(name);
  if (packageTestScript(packageJson) !== null) {
    if (has('pnpm-lock.yaml')) return 'pnpm test';
    if (has('yarn.lock')) return 'yarn test';
    if (has('bun.lock') || has('bun.lockb')) return 'bun run test';
    return 'npm test';
  }
  if (has('Cargo.toml')) return 'cargo test';
  if (has('go.mod')) return 'go test ./...';
  if (has('pyproject.toml') || has('pytest.ini') || has('tox.ini') || has('setup.cfg')) {
    return 'pytest';
  }
  return null;
}

export const LOCAL_PLACEMENTS = ['local', 'worktree', 'worktree-with-changes'] as const;

/** Where a new session runs: the folder itself, or a worktree only it changes. */
export type LocalPlacement = (typeof LOCAL_PLACEMENTS)[number];

export const LOCAL_PLACEMENT_HEADING = 'Run the session in';

export const LOCAL_PLACEMENT_LABELS: Record<LocalPlacement, string> = {
  local: 'This folder',
  worktree: 'New worktree',
  'worktree-with-changes': 'New worktree with my changes',
};

export const LOCAL_PLACEMENT_HINTS: Record<LocalPlacement, string> = {
  local: 'The agent changes the files you are working on.',
  worktree: 'A separate checkout of the current commit, so your files stay as they are.',
  'worktree-with-changes':
    'A separate checkout of the current commit plus everything you have not committed yet.',
};

export function localPlacementRequest(
  placement: LocalPlacement,
): Pick<DeveloperSessionStartRequest, 'environment' | 'worktreeStart'> {
  if (placement === 'local') return { environment: 'local' };
  return {
    environment: 'worktree',
    worktreeStart: placement === 'worktree' ? 'head' : 'working_tree',
  };
}

export const LOCAL_REVIEW_COPY = {
  open: 'Review changes',
  close: 'Close review',
  shortcut: 'Review changes (Ctrl+Shift+G, or Cmd+Shift+G on a Mac)',
  heading: 'Changes',
  refresh: 'Refresh changes',
  loading: 'Reading checkpoints',
  empty: 'No turn in this session has changed a file yet.',
  turnLabel: (index: number): string => `Turn ${index}`,
  turnRunning: 'Still running',
  turnFiles: (count: number): string => (count === 1 ? '1 file' : `${count} files`),
  readFailed: 'The changes could not be read.',
  binary: 'Binary file, changed as a whole.',
  stageFile: 'Stage file',
  revertFile: 'Revert file',
  stageHunk: 'Stage',
  revertHunk: 'Revert',
  totals: (added: number, removed: number): string => `+${added} -${removed}`,
  commentOnLine: (path: string, line: number, side: LocalReviewCommentSide): string =>
    side === 'old'
      ? `Comment on removed line ${line} of ${path}`
      : `Comment on line ${line} of ${path}`,
  commentPlaceholder: 'What should change here?',
  addComment: 'Add comment',
  cancelComment: 'Cancel',
  removeComment: 'Remove comment',
  comments: (count: number): string => (count === 1 ? '1 comment' : `${count} comments`),
  sendComments: 'Send to the agent',
  clearComments: 'Discard comments',
  clearCommentsTitle: 'Discard these comments?',
  clearCommentsDescription: (count: number): string =>
    count === 1
      ? 'The comment you wrote is removed and is not sent to the agent. It cannot be brought back.'
      : `The ${count} comments you wrote are removed and are not sent to the agent. They cannot be brought back.`,
  commentsIntro: 'Address these review comments on your changes:',
  rewind: 'Rewind to before this turn',
  rewindTitle: (index: number): string => `Rewind to before turn ${index}?`,
  rewindConfirm: 'Rewind',
  rewindHere: 'Rewind to here',
  rewindHereTitle: 'Rewind to before this message?',
  revertTitle: 'Revert these changes?',
  revertConfirm: 'Revert',
  notRewindable:
    'The conversation was condensed after this turn, so it can no longer rewind with the files.',
  nothingToRewindHere:
    'Every file already matches how it was before this turn, so only the conversation rewinds.',
  nothingToRestore:
    'Every file already matches how it was before this turn, so there is nothing to restore.',
  chooseTitle: 'Rewind to before this turn',
  chooseHereTitle: 'Rewind to before this message',
  chooseCancel: 'Never mind',
  restoreLabel: {
    both: 'Restore code and conversation',
    conversation: 'Restore conversation',
    code: 'Restore code',
  },
  restoreCopy: {
    both: 'Files and the conversation go back to how they were before this turn.',
    conversation: 'The conversation goes back to before this turn. Files stay as they are now.',
    code: 'Files go back to how they were before this turn. The conversation stays as it is.',
  },
  restoreConfirm: {
    both: 'Rewind',
    conversation: 'Restore conversation',
    code: 'Restore code',
  },
  summarizeLabel: 'Summarize from here',
  summarizeCopy: 'Condenses this turn and later ones to free context. Messages stay visible.',
  summarizeTitle: 'Summarize from this turn on?',
  summarizeConfirm: 'Summarize',
  summarizeConsequence:
    'From this turn on, the model sees one summary in place of every turn except the latest. The messages stay in the transcript, but the summarized turns can no longer be rewound or branched from, and this cannot be undone. Earlier turns and every file stay as they are.',
  summarized: (messages: number): string =>
    messages === 1 ? 'Summarized 1 message.' : `Summarized ${messages} messages.`,
  nothingToSummarize:
    'Nothing was summarized: the latest turn is always kept word for word, and nothing after this turn comes before it.',
  commitInTerminal: 'Stages and reverts changes. Run git commit in your terminal to commit.',
  checkpointScope:
    'Each turn saves this folder’s files, edits made by shell commands included, except ignored and large untracked ones.',
  rewound: (count: number): string =>
    count === 1
      ? 'Rewound 1 file and the conversation.'
      : `Rewound ${count} files and the conversation.`,
  reverted: (count: number): string =>
    count === 1 ? 'Reverted 1 change.' : `Reverted ${count} changes.`,
  staged: (count: number): string =>
    count === 1 ? 'Staged 1 change.' : `Staged ${count} changes.`,
  conflicted: (paths: readonly string[]): string =>
    `Left alone because the file changed since: ${paths.join(', ')}.`,
  worktreeHeading: 'Worktree',
  worktreeFrom: (start: string): string => `Started from ${start}`,
  worktreeFromChanges: 'Started from the current commit and your uncommitted changes',
  apply: 'Apply to local',
  applyTitle: 'Apply this worktree to your folder?',
  applyConfirm: 'Apply',
  applyNothing: 'The worktree has no changes your folder does not already have.',
  applied: (applied: number, skipped: number, conflicted: number): string =>
    [
      `Applied ${applied === 1 ? '1 file' : `${applied} files`}.`,
      skipped > 0
        ? `${skipped === 1 ? '1 file was' : `${skipped} files were`} already the same.`
        : '',
      conflicted > 0
        ? `${conflicted === 1 ? '1 file was' : `${conflicted} files were`} left alone because you changed ${conflicted === 1 ? 'it' : 'them'} here.`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
  pin: 'Keep this worktree',
  unpin: 'Allow cleanup',
  pinned: 'Kept: cleanup will not remove it.',
  remove: 'Remove worktree',
  removeTitle: 'Remove this worktree?',
  removeConfirm: 'Remove',
  removed: (ref: string): string => `Removed. Everything it held is kept in ${ref}.`,
  setupHeading: 'Setup script',
  setupBody: (path: string): string =>
    `This repository asks to run ${path} in each new worktree. It is a program from the repository and runs with your account.`,
  setupApproved: 'You approved this exact script before.',
  setupRun: 'Run setup',
  setupRunning: 'Running setup',
  setupTitle: 'Run the setup script?',
  setupConfirm: 'Run',
  setupPassed: 'Setup finished.',
  setupFailed: (code: number | null): string =>
    code === null ? 'Setup was stopped.' : `Setup failed with exit code ${code}.`,
  setupOutput: 'Setup output',
  actionFailed: 'That could not be done.',
  skippedFilesList: 'Files not saved',
  turnSkipped: (count: number): string =>
    count === 1 ? '1 large file not saved' : `${count} large files not saved`,
} as const;

const NAMED_FILES = 5;

function listed(paths: readonly string[]): string {
  const named = paths.slice(0, NAMED_FILES);
  const rest = paths.length - named.length;
  if (rest > 0)
    return `${named.join(', ')} and ${rest === 1 ? '1 more file' : `${rest} more files`}`;
  if (named.length < 2) return named.join('');
  return `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}`;
}

/** What a rewind takes out of the chat. A cloud chat is kept in the account too. */
function messagesTakenBack(count: number, trustMode: LocalDeveloperSession['trustMode']): string {
  const removed =
    count === 1
      ? 'The last message is removed from the conversation'
      : `${count} messages are removed from the conversation`;
  return trustMode === 'managed' ? `${removed} and from your account` : removed;
}

/** The consequence of a rewind, naming every file whose current content goes. */
export function localRewindConsequence(
  files: readonly string[],
  messagesRemoved: number,
  trustMode: LocalDeveloperSession['trustMode'],
): string {
  const conversation = `${messagesTakenBack(messagesRemoved, trustMode)}.`;
  if (files.length === 0) return conversation;
  return `What ${listed(files)} hold now is replaced with how ${files.length === 1 ? 'it was' : 'they were'} before this turn, including any edits you made since. ${conversation} The current state is kept in git, but this page cannot bring it back.`;
}

/** The consequence of restoring only the files or only the conversation, from the CLI's preview. */
export function localRestoreConsequence(
  restore: 'code' | 'conversation',
  files: readonly string[],
  messagesRemoved: number,
  trustMode: LocalDeveloperSession['trustMode'],
): string {
  if (restore === 'conversation') {
    return `${messagesTakenBack(messagesRemoved, trustMode)} and cannot be recovered. Every file stays as it is now, including what the agent changed in this turn.`;
  }
  return `What ${listed(files)} hold now is replaced with how ${files.length === 1 ? 'it was' : 'they were'} before this turn, including any edits you made since. The conversation stays as it is. The current files are kept in git, but this page cannot bring them back.`;
}

/** What a finished rewind did, in the reader's terms. */
export function localRestored(restore: 'both' | 'code' | 'conversation', files: number): string {
  if (restore === 'both') return LOCAL_REVIEW_COPY.rewound(files);
  if (restore === 'conversation') return 'The conversation is back to before that turn.';
  return files === 1 ? 'Restored 1 file.' : `Restored ${files} files.`;
}

/** The consequence of reverting sections, naming the files that lose the agent's lines. */
export function localRevertConsequence(files: readonly string[]): string {
  return `The agent's changes to ${listed(files)} are removed from the files on disk. Changes you made yourself stay. This cannot be undone from here.`;
}

/** The consequence of applying, naming the files it overwrites in the folder. */
export function localApplyConsequence(files: readonly string[]): string {
  return `${listed(files)} in your folder ${files.length === 1 ? 'is' : 'are'} replaced with the worktree's version. Each of them still matches how it was when the worktree started, so no edit of yours is lost. Nothing is staged.`;
}

export function localRemoveWorktreeConsequence(name: string): string {
  return `${name} and its checkout are deleted from this computer, and its session can no longer run. Everything the worktree held, committed or not, is kept in a git ref you can restore from.`;
}

/** Untracked files too large to snapshot, which a checkpoint neither shows nor restores. */
export function localSkippedFilesLine(count: number): string {
  return count === 1
    ? '1 large file was not saved in this checkpoint and will not be restored.'
    : `${count} large files were not saved in this checkpoint and will not be restored.`;
}

/** The rewind preview names the large files the rewind leaves as they are. */
export function localRewindSkippedConsequence(files: readonly string[]): string {
  if (files.length === 0) return '';
  return `${listed(files)} ${files.length === 1 ? 'was' : 'were'} too large to save in a checkpoint and will not be restored.`;
}

/**
 * The consequence of deleting a local session. Archives of its worktrees are
 * kept by default, and saying so is part of the answer: they are the only
 * thing that survives.
 */
export function localDeleteSessionConsequence(title: string): string {
  return `${title} is deleted from this computer with its conversation and checkpoints, so it can no longer be reopened or rewound. This cannot be recovered. Files in the folder stay as they are, and archives of worktrees it used, which can hold uncommitted work, are kept.`;
}

/**
 * The consequence of archiving a local session. A CLI that cannot restore one
 * from this app leaves the command that does as the way back.
 */
export function localArchiveSessionConsequence(
  title: string,
  threadId: string,
  restorable: boolean,
): string {
  const kept =
    'Its conversation and checkpoints stay on this computer, and files in the folder stay as they are.';
  return restorable
    ? `${title} is archived. ${kept} To bring it back, choose Show archived in the sidebar, then Restore.`
    : `${title} leaves this list and can no longer be opened from this app. ${kept} To bring it back, run "agi session unarchive ${threadId}" in a terminal.`;
}

/** What the list says once a session's worktree has been removed with it. */
export function localWorktreeRemovedLine(snapshotRef: string): string {
  return `Worktree removed. Everything it held is kept in ${snapshotRef}.`;
}

/** What the list says once a session has been archived. */
export function localSessionArchivedLine(threadId: string, restorable: boolean): string {
  return restorable
    ? 'Session archived. To bring it back, choose Show archived in the sidebar, then Restore.'
    : `Session archived. To bring it back, run "agi session unarchive ${threadId}" in a terminal.`;
}

/**
 * The consequence of taking a session from the program writing it: who loses
 * it, and what still happens to the turn that program is running.
 */
export function localTakeOverConsequence(holder: string): string {
  return `${holder} Taking the session over lets turns sent from this app run, and that program loses the session: the next turn it sends is refused until it takes the session back. A turn it is already running still finishes.`;
}

/** What deleting a session did beyond removing it. */
export function localSessionDeletedLine(outcome: {
  keptWorktreeArchives: readonly string[];
  removedWorktreeArchives: readonly string[];
  releasedWorktrees: readonly string[];
}): string {
  const released = outcome.releasedWorktrees.length;
  const kept = outcome.keptWorktreeArchives.length;
  const removed = outcome.removedWorktreeArchives.length;
  return [
    'Session deleted.',
    released === 0
      ? ''
      : released === 1
        ? 'The worktree it used is free for another session.'
        : `The ${released} worktrees it used are free for another session.`,
    kept === 0
      ? ''
      : kept === 1
        ? '1 worktree archive with uncommitted work was kept.'
        : `${kept} worktree archives with uncommitted work were kept.`,
    removed === 0
      ? ''
      : removed === 1
        ? '1 worktree archive was deleted.'
        : `${removed} worktree archives were deleted.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** The consequence of discarding a deleted session's kept worktree archives. */
export function localDiscardArchivesConsequence(count: number): string {
  return `${count === 1 ? 'The kept worktree archive is' : `The ${count} kept worktree archives are`} deleted, and any uncommitted work in ${count === 1 ? 'it' : 'them'} cannot be recovered.`;
}

/**
 * Older worktrees cleanup could not archive while making a new one. An entry
 * with no id means the worktrees could not be listed at all.
 */
export function localCleanupFailuresLine(
  failures: readonly { worktreeId: string; reason: string }[],
): string {
  const named = failures.filter((failure) => failure.worktreeId !== '').length;
  const opening =
    named === 0
      ? 'Older worktrees could not be checked for cleanup, so none were archived.'
      : named === 1
        ? '1 older worktree could not be archived and is still on this computer.'
        : `${named} older worktrees could not be archived and are still on this computer.`;
  return `${opening} This session runs in its new worktree.`;
}

export function localCleanupFailureRow(failure: { worktreeId: string; reason: string }): string {
  return failure.worktreeId === '' ? failure.reason : `${failure.worktreeId}: ${failure.reason}`;
}

export const LOCAL_FILES_SHORTCUT: ShortcutChord = { key: 'P', ctrl: true, meta: true };

export const LOCAL_REVIEW_SHORTCUT: ShortcutChord = {
  key: 'G',
  ctrl: true,
  meta: true,
  shift: true,
};

/** Control on every platform, since Cmd+` switches windows on a Mac. */
export const LOCAL_TERMINAL_SHORTCUT: ShortcutChord = { key: '`', control: true };

interface LocalShortcutEvent {
  key: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

function matchesEitherModifier(event: LocalShortcutEvent, chord: ShortcutChord): boolean {
  return (
    event.key.toLowerCase() === chord.key.toLowerCase() &&
    (event.metaKey || event.ctrlKey) &&
    event.shiftKey === Boolean(chord.shift) &&
    !event.altKey
  );
}

export function isLocalTerminalShortcut(event: LocalShortcutEvent, isMac: boolean): boolean {
  return matchesShortcut(event, LOCAL_TERMINAL_SHORTCUT, isMac);
}

export function isLocalFilesShortcut(event: LocalShortcutEvent): boolean {
  return matchesEitherModifier(event, LOCAL_FILES_SHORTCUT);
}

/** Ctrl+Shift+G, or Cmd+Shift+G on a Mac, as ChatGPT binds its review pane. */
export function isLocalReviewShortcut(event: LocalShortcutEvent): boolean {
  return matchesEitherModifier(event, LOCAL_REVIEW_SHORTCUT);
}

export const LOCAL_WORKTREE_SETTINGS_COPY = {
  heading: 'Worktrees',
  intro:
    'Each coding session started in a worktree gets its own checkout. When a new one is made, older ones beyond this count are removed, after everything in them is kept in git. Pinned worktrees and worktrees in use are never removed.',
  label: 'Keep the newest',
  save: 'Save',
  saved: (keep: number): string =>
    keep === 1 ? 'Keeping the newest worktree.' : `Keeping the newest ${keep} worktrees.`,
  saveFailed: 'The worktree count was not saved.',
  notRunning:
    'Start a coding session to change this. The count is kept by the CLI, which is not running yet.',
  readFailed: 'The worktree count could not be read.',
  range: (max: number): string => `Choose a whole number from 1 to ${max}.`,
  locationLabel: 'Location',
  locationDefault: 'Default, inside the AGI CLI folder',
  locationChange: 'Change…',
  locationReset: 'Use default',
  locationHelp: 'New worktrees are created here. Existing ones stay where they are.',
  prefixLabel: 'Branch prefix',
  prefixHelp: (example: string): string =>
    `Used when a pull request needs a new branch, for example ${example}.`,
  prefixInvalid: (max: number): string =>
    `Use letters, numbers, dots, dashes and slashes, up to ${max} characters, starting with a letter or number.`,
  prefixSaved: 'Branch prefix saved.',
  autoArchiveLabel: 'Archive idle sessions',
  autoArchiveHelp:
    'Local sessions you have not used for this long are archived. Archived sessions keep everything and can be restored; pinned and running ones are never archived.',
  autoArchiveOff: 'Never',
  autoArchiveDays: (days: number): string => `After ${days} days`,
  preferencesFailed: 'This setting could not be saved.',
} as const;

export const LOCAL_TERMINAL_COPY = {
  commandMode: 'Command mode',
  commandModeHint:
    'Run one program at a time. Pipes, redirects, and shell variables are unavailable.',
  latestOutput: 'Back to latest output',
  starting: 'Starting the shell…',
  failed: 'The terminal could not start.',
  closeFailed: 'The terminal could not be confirmed closed. Try again.',
  exited: (code: number | null): string =>
    code === null ? 'The shell ended.' : `The shell ended with exit code ${code}.`,
  restart: 'Start a new shell',
  sandboxed:
    "This shell has the same limits as the agent's commands in this folder, including no network while they are on.",
} as const;

export type LocalReviewCommentSide = 'new' | 'old';

export interface LocalReviewComment {
  path: string;
  line: number;
  side: LocalReviewCommentSide;
  excerpt: string;
  text: string;
}

export interface LocalReviewLine {
  text: string;
  kind: 'added' | 'removed' | 'context' | 'meta';
  line: number | null;
  side: LocalReviewCommentSide;
}

const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/u;

/**
 * A hunk's lines with the number each has in its file: an added or unchanged
 * line by its place in the new file, a removed one by its place in the old.
 */
export function localReviewLines(hunk: string): LocalReviewLine[] {
  let oldLine = 0;
  let newLine = 0;
  return hunk.split('\n').map((text): LocalReviewLine => {
    const header = HUNK_HEADER.exec(text);
    if (header) {
      oldLine = Number(header[1]);
      newLine = Number(header[2]);
      return { text, kind: 'meta', line: null, side: 'new' };
    }
    if (text.startsWith('+')) return { text, kind: 'added', line: newLine++, side: 'new' };
    if (text.startsWith('-')) return { text, kind: 'removed', line: oldLine++, side: 'old' };
    if (text.startsWith('\\')) return { text, kind: 'meta', line: null, side: 'new' };
    oldLine += 1;
    return { text, kind: 'context', line: newLine++, side: 'new' };
  });
}

export interface LocalReviewTotals {
  added: number;
  removed: number;
}

export function localReviewTotals(
  files: readonly { hunks: readonly { text: string }[] }[],
): LocalReviewTotals {
  const totals: LocalReviewTotals = { added: 0, removed: 0 };
  for (const file of files) {
    for (const hunk of file.hunks) {
      for (const line of localReviewLines(hunk.text.replace(/\n$/u, ''))) {
        if (line.kind === 'added') totals.added += 1;
        else if (line.kind === 'removed') totals.removed += 1;
      }
    }
  }
  return totals;
}

const EXCERPT_LENGTH = 80;

function excerptOf(text: string): string {
  const code = text.slice(1).trim();
  return code.length > EXCERPT_LENGTH ? `${code.slice(0, EXCERPT_LENGTH)}…` : code;
}

export function localReviewComment(
  path: string,
  line: LocalReviewLine,
  text: string,
): LocalReviewComment | null {
  const body = text.trim();
  if (line.line === null || body === '') return null;
  return { path, line: line.line, side: line.side, excerpt: excerptOf(line.text), text: body };
}

/** The turn the comments become, one numbered item per comment, in file order. */
export function localReviewCommentsMessage(
  comments: readonly LocalReviewComment[],
): LocalComposedMessage {
  const ordered = [...comments].sort(
    (a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.side.localeCompare(b.side),
  );
  const added: string[] = [];
  const items = ordered.map((comment, index) => {
    const where =
      comment.side === 'old'
        ? `${comment.path}, removed line ${comment.line}`
        : `${comment.path}, line ${comment.line}`;
    const quoted = comment.excerpt === '' ? '' : ` (\`${comment.excerpt.replace(/`/gu, "'")}\`)`;
    const place = `${index + 1}. ${where}${quoted}:`;
    added.push(place);
    return `${place} ${comment.text}`;
  });
  return { text: [LOCAL_REVIEW_COPY.commentsIntro, '', ...items].join('\n'), added };
}

/** The preview's console errors as one turn, quoting each error and where it came from. */
export function localPreviewErrorsMessage(report: PreviewConsoleReport): LocalComposedMessage {
  const items = report.errors.map((error, index) => {
    const where =
      error.source === null
        ? ''
        : ` (${error.source}${error.line === null ? '' : `:${error.line}`})`;
    const repeated = error.count > 1 ? ` [x${error.count}]` : '';
    return `${index + 1}. ${error.message}${where}${repeated}`;
  });
  const dropped =
    report.dropped > 0 ? ['', LOCAL_CODE_COPY.consoleErrorsDropped(report.dropped)] : [];
  const text = [LOCAL_CODE_COPY.consoleErrorsIntro(report.url), '', ...items, ...dropped].join(
    '\n',
  );
  return { text, added: [text] };
}

export const LOCAL_PANEL_COPY = {
  rightPanel: 'Side panel',
  bottomPanel: 'Terminal panel',
  shortcuts: 'Panel shortcuts',
  review: 'Review',
  terminal: 'Terminal',
  files: 'Files',
  terminalTabs: 'Terminals',
  newTerminal: 'New terminal',
  closeTerminalPanel: 'Close the terminal panel',
  closeTerminalTab: (label: string): string => `Close ${label}`,
  stopTabTitle: 'Close this terminal?',
  stopTabDescription: (command: string): string =>
    `${command} is still running here. Closing the terminal stops it and clears what it printed.`,
  stopTabConfirm: 'Stop and close',
  stopShellTabDescription: 'Closing this terminal stops its shell and any jobs running in it.',
} as const;

/** The last segment of a folder path, as a shell prompt names it. */
export function localFolderName(path: string, fallback: string): string {
  const name = path.split(/[\\/]/u).findLast((segment) => segment !== '');
  return name ?? fallback;
}

export function localTerminalTabLabel(folder: string, ordinal: number): string {
  return ordinal <= 1 ? folder : `${folder} (${ordinal})`;
}

export function localShortcutBadge(chord: ShortcutChord, isMac: boolean): string {
  return formatShortcutKeys(chord, isMac).join(isMac ? '' : '+');
}
