import { settingsSectionPath } from '@/features/settings/lib/web-settings-sections';
import { CLOUD_CODE_ENVIRONMENT_NOT_PROVISIONED_MESSAGE } from '@/lib/cloud-code-provisioning';
import {
  GITHUB_ACCESS_APPROVAL_REQUIRED_REASON,
  GITHUB_ACCESS_REVIEW_REQUIRED_REASON,
  GITHUB_APP_ACCESS_UNAVAILABLE_REASON,
  GITHUB_APP_INSTALLATIONS_SETTINGS_URL,
  GITHUB_RECONNECT_REQUIRED_REASON,
} from '@/lib/github-installation-access';
import { sessionTitleMatches } from '@agiworkforce/local-runtime-contract';
import {
  buildVsCodeCloudTaskHandoffUri,
  buildVsCodeDeveloperSessionHandoffUri,
  CLOUD_CODE_LIMITS,
  CLOUD_CODE_PAGE_ROUTE,
  CLOUD_CODE_SESSION_STATUS_FILTERS,
  CLOUD_CODE_SESSION_COPY,
  cloudCodeRepositoryLabel,
  cloudCodeSessionPagePath,
  cloudTaskRepositoryName,
  type CloudCodeChangeState,
  type CloudCodeGoalCommand,
  type CloudCodeNetworkAccess,
  type CloudCodeSession,
  type CloudCodeSessionStatusFilter,
  PRODUCT_NAMES,
} from '@agiworkforce/types';

export const CODE_ROUTES = {
  root: CLOUD_CODE_PAGE_ROUTE,
  chat: '/chat',
  artifacts: '/chat/library?surface=artifact',
  routines: '/chat/schedules',
  editorExtension: '/vscode-extension',
  desktop: '/download',
  connectors: '/connectors',
  usage: settingsSectionPath('usage'),
  githubInstall: '/api/github/install/start',
  githubManageInstallations: GITHUB_APP_INSTALLATIONS_SETTINGS_URL,
  cli: '/cli',
} as const;

export function githubInstallHref(): string {
  const params = new URLSearchParams({ returnPath: CODE_ROUTES.root });
  return `${CODE_ROUTES.githubInstall}?${params.toString()}`;
}

export interface GitHubAccessAction {
  label: string;
  href: string;
  /** GitHub's own settings page opens beside the draft, so the draft is kept. */
  newTab: boolean;
}

const GITHUB_ACCESS_REASONS: ReadonlySet<string> = new Set([
  GITHUB_RECONNECT_REQUIRED_REASON,
  GITHUB_ACCESS_REVIEW_REQUIRED_REASON,
  GITHUB_ACCESS_APPROVAL_REQUIRED_REASON,
  GITHUB_APP_ACCESS_UNAVAILABLE_REASON,
]);

/** Whether a failure's reason says GitHub's access, not anything else, stopped the request. */
export function isGitHubAccessReason(reason: string | null | undefined): boolean {
  return reason !== null && reason !== undefined && GITHUB_ACCESS_REASONS.has(reason);
}

/**
 * What the reader can do about a GitHub access refusal: grant the app access on
 * GitHub, approve an update waiting there, or reconnect. Null when nothing the
 * reader does helps (the App itself lacks the access) and for any other reason.
 */
export function githubAccessAction(reason: string | null | undefined): GitHubAccessAction | null {
  if (reason === GITHUB_ACCESS_REVIEW_REQUIRED_REASON) {
    return {
      label: CODE_COPY.githubReviewAccessAction,
      href: CODE_ROUTES.githubManageInstallations,
      newTab: true,
    };
  }
  if (reason === GITHUB_ACCESS_APPROVAL_REQUIRED_REASON) {
    return {
      label: CODE_COPY.githubApproveAccessAction,
      href: CODE_ROUTES.githubManageInstallations,
      newTab: true,
    };
  }
  if (reason === GITHUB_RECONNECT_REQUIRED_REASON) {
    return { label: CODE_COPY.githubReauthorizeAction, href: githubInstallHref(), newTab: false };
  }
  return null;
}

export const CODE_CLI_SIGN_IN_COMMAND = 'agi login';

export const CODE_RAIL_ITEM_IDS = ['artifacts', 'plugins', 'routines', 'computer'] as const;
export type CodeRailItemId = (typeof CODE_RAIL_ITEM_IDS)[number];

export const CODE_RAIL_DEFAULT_PINS: Readonly<Record<CodeRailItemId, boolean>> = {
  artifacts: true,
  plugins: true,
  routines: false,
  computer: false,
};

export function codeRailItemPinned(
  id: CodeRailItemId,
  pins: Readonly<Record<string, boolean>>,
): boolean {
  return pins[id] ?? CODE_RAIL_DEFAULT_PINS[id];
}

export const CODE_MISSING_SESSION_PARAM = 'missing';

export function codeHomeAfterMissingSession(): string {
  return `${CODE_ROUTES.root}?${CODE_MISSING_SESSION_PARAM}=1`;
}

export function codeSessionPath(sessionId: string): string {
  return cloudCodeSessionPagePath(sessionId);
}

export const CODE_LIMITS = {
  title: CLOUD_CODE_LIMITS.title,
  repositoryUrl: 500,
  repositoryBranch: 255,
  commitMessage: 500,
  command: 2000,
  task: CLOUD_CODE_LIMITS.task,
  extraHosts: 200,
  harnessCredential: 512,
} as const;

export const CODE_SIZES = {
  railWidth: 290,
  changesWidth: 700,
  narrowViewport: 900,
} as const;

const PERCENT_MAX = 100;

export const CODE_TIMING = {
  searchDebounceMs: 250,
  elapsedTickMs: 1000,
  msPerSecond: 1000,
  secondsPerMinute: 60,
  minutesPerHour: 60,
} as const;

export const CODE_COPY = {
  surface: 'Code',
  home: 'Home',
  surfaceSwitch: 'Switch between Home and Code',
  toCode: 'Code',
  newSession: 'New',
  newSessionTitle: 'New session',
  artifacts: 'Artifacts',
  search: 'Search',
  plugins: 'Plugins',
  more: 'More',
  routines: 'Scheduled',
  yourComputer: 'Your computer',
  customizeSidebar: 'Edit sidebar',
  customizeSidebarDescription: 'Choose which items appear in your sidebar.',
  customizeSidebarDone: 'Done',
  customizeSidebarClose: 'Close',
  useTerminal: 'Use the terminal',
  editorExtension: 'Open in the editor extension',
  desktop: 'Work with local code',
  recents: 'Recents',
  sessionOptions: 'Session options',
  filterSessions: 'Filter sessions',
  showClosed: 'Show closed sessions',
  hideClosed: 'Hide closed sessions',
  noSessions: 'Sessions you start show up here.',
  noOpenSessions: 'No open sessions.',
  loadingSessions: 'Loading sessions',
  openingSession: 'Opening session',
  retry: 'Retry',
  retryTask: 'Run this task again',
  dismiss: 'Dismiss',
  composerPlaceholder: CLOUD_CODE_SESSION_COPY.composerPlaceholder,
  send: 'Start the task',
  sendOptions: 'Send options',
  sendAndStay: 'Send and stay here',
  backgroundTaskStarted: 'Task started in the background.',
  cloudBackgroundTaskSubmitted: 'Cloud task submitted.',
  backgroundTaskNeedsApproval: 'Cloud task needs approval.',
  backgroundTaskNeedsAttention: 'Cloud task needs attention.',
  openBackgroundTask: 'Open task',
  stopTurn: CLOUD_CODE_SESSION_COPY.stopTurn,
  stoppingTurn: CLOUD_CODE_SESSION_COPY.stoppingTurn,
  startDictation: 'Start voice input',
  dictationRequiresCloud: 'Voice input requires a supported Cloud session.',
  repositoryChip: 'Select repository',
  repositoryUrlLabel: 'Repository URL',
  repositoryUrlPlaceholder: 'https://github.com/owner/repository',
  repositoryBranchLabel: 'Branch',
  repositoryBranchPlaceholder: 'Leave empty for the default branch',
  repositoryApply: 'Use this repository',
  repositoryClear: 'No repository',
  openEmptyEnvironment: 'Open an empty environment',
  environmentHeading: 'Network access',
  environmentImageHeading: 'Coding harness',
  emptyRuntimeCatalogue:
    'Managed Code is not configured for this deployment, so no harness can be started.',
  defaultRuntimeOption: 'No agent, Python 3, Node.js, git, curl, build-essential, GitHub CLI',
  harnessGroup: 'Coding agents',
  imageGroup: 'Environments',
  extraHostsLabel: 'Extra allowed hosts',
  harnessCredentialLabel: 'Your API key for this agent',
  harnessModelLabel: 'Model for this agent',
  harnessModelDefault: 'Automatic',
  harnessCredentialHelp:
    'Uses your own key, kept in this session’s sandbox and not saved to your account.',
  extraHostsPlaceholder: 'api.example.com, *.internal.example.com',
  extraHostsHelp: 'Comma separated, one leading wildcard allowed, up to 10 hosts.',
  fullNetworkAcknowledgement:
    'I understand commands in this session can contact any internet host. The environment stays isolated and receives no AGI credentials.',
  environmentPromotedToTrusted:
    'Cloning a repository needs Trusted hosts, so choosing one raises the tier.',
  approvalMode: 'Approval mode',
  firstRunHint: 'Runs in the cloud. Your local files and credentials stay untouched.',
  dismissHint: 'Dismiss hint',
  changes: 'Changes',
  changesHeading: 'Changes',
  closeChanges: 'Close the changes panel',
  sessionMenu: 'Session actions',
  closeSession: 'Close session',
  closeSessionTitle: 'Close this session?',
  closeSessionDescription:
    'The environment and its files are destroyed. Uncommitted work is lost and the session cannot be reopened. The transcript stays readable.',
  closeSessionConfirm: 'Close session',
  commitLabel: 'Commit message',
  commitAction: 'Commit and push',
  commitPushed: 'Pushed to the repository.',
  commitNoFilesChosen: 'Choose at least one file to commit.',
  commitChosenPrefix: 'Commits',
  commitChosenOf: 'of',
  commitChosenSuffix: 'changed files. The rest stay in the workspace.',
  changesIncludeFile: 'Include in the commit:',
  changesDiscardFile: 'Discard the changes to',
  changesDiscardTitle: 'Discard these changes?',
  changesDiscardDescription:
    'The workspace goes back to the last committed version of this file, and a new file is deleted. This cannot be undone:',
  changesDiscardConfirm: 'Discard changes',
  terminal: 'Terminal',
  terminalEmpty: 'No commands have run in this session.',
  commandLabel: 'Command',
  commandPlaceholder: 'Run a command',
  commandRun: 'Run',
  closedBanner: 'This session is closed. Start a new one to keep working.',
  closedBannerAction: 'New session',
  copyReply: 'Copy',
  copiedReply: 'Copied',
  readAloud: 'Read aloud',
  stopReading: 'Stop reading',
  approvalHeading: CLOUD_CODE_SESSION_COPY.approvalHeading,
  approve: CLOUD_CODE_SESSION_COPY.approve,
  reject: CLOUD_CODE_SESSION_COPY.reject,
  agentWorking: CLOUD_CODE_SESSION_COPY.agentWorking,
  earlierTurnsNotShown: CLOUD_CODE_SESSION_COPY.earlierTurnsNotShown,
  deploymentDisabled:
    'Managed environments are not enabled on this deployment. Existing sessions stay readable.',
  planNotEntitled: 'Your plan does not include managed environments.',
  upgradeHeading: `${PRODUCT_NAMES.code} is on paid plans`,
  upgradeBody: 'Give tasks to an agent that works in its own cloud environment.',
  upgradeFromPlan: 'It is included from the {plan} plan.',
  upgradeAction: 'Upgrade',
  loadFailed: 'Something went wrong. Try again.',
  sessionNotFound: 'That session is not available. It may have been deleted.',

  collapseRail: 'Collapse the session list',
  expandRail: 'Expand the session list',
  openSessionList: 'Open session list',
  filterMenu: 'Filter sessions',
  searchSessions: 'Search sessions',
  searchSessionsPlaceholder: 'Search sessions',
  closeSearch: 'Close search',
  noSearchMatches: 'No sessions match that search.',
  filterStatus: 'Status',
  filterEnvironment: 'Environment',
  filterSort: 'Sort by',
  filterClear: 'Clear filters',
  filterAll: 'All',
  sortActivity: 'Last activity',
  sortCreated: 'Created',
  sortTitle: 'Title',
  runningSession: 'Running',
  sessionsReady: 'Ready',
  sessionsIdle: 'Idle',
  sessionOpenBadge: 'Open',

  approvalDefaultsHeading: 'Account approval defaults',
  approvalTaskHeading: 'Task mode',
  planMode: 'Plan',
  planModeHint: 'Reads the code and proposes changes without making any',
  attachMenu: 'Add to this session',
  addConnectors: 'Add connectors',
  mcpServers: 'MCP servers',
  microphoneMenu: 'Microphone',
  modelControl: 'Model',
  usageMenu: 'Usage',
  contextWindow: 'Context window',
  planUsage: 'Plan usage limits',
  usageDetail: 'See detailed breakdown',
  usageSession: '5-hour usage',
  usageWeekly: 'Weekly, all models',
  usageFlagship: 'Weekly, top model',
  usageResetPrefix: 'Resets in',
  usageUnavailable: 'Usage is not available right now.',

  environmentLocal: 'Local',
  environmentLocalDesktopOnly: `${PRODUCT_NAMES.desktop} app only`,
  environmentLocalDownload: 'Download the desktop app',
  environmentCloud: 'Cloud',
  environmentFolderUnavailable: 'Cannot run here',
  folderMenu: 'Change the folder',

  repositoryChange: 'Change repository',
  branchEdit: 'Change the branch',
  branchApply: 'Use this branch',
  branchListLabel: 'Branches',
  branchLoading: 'Loading branches',
  branchLoadFailed: 'Branches could not be loaded.',
  branchNoMatches: 'This repository has no branches yet.',
  branchProtected: 'Protected',
  branchSearchLabel: 'Search branches',
  branchSearchPlaceholder: 'Search or type a branch name',
  branchTruncated: 'Some branches are not listed. Type the full name to use one.',
  branchUseTyped: 'Use branch',
  branchSwitchFailed: 'That branch could not be checked out.',
  branchSwitchHelp: 'Checks the branch out here. Uncommitted changes come along when git allows.',

  repositorySearchLabel: 'Search repositories',
  repositorySearchPlaceholder: 'Search repositories',
  repositoryLoading: 'Loading repositories',
  repositoryNoMatches: 'No repositories match that search.',
  repositoryNoneReachable:
    'The installed app can reach no repositories yet. Give it access to one on GitHub.',
  repositoryLoadFailed: 'Repositories could not be loaded.',
  repositoryTruncated: 'More repositories exist. Search to narrow the list.',
  repositoryUnreachablePrefix: 'These installations could not be read:',
  repositoryPrivate: 'Private',
  repositoryRefresh: 'Refresh repositories',
  repositoryClose: 'Close repository picker',
  repositoryUrlInvalid:
    'Only public HTTPS GitHub repository URLs in owner/repository form are supported.',
  repositoryBranchInvalid:
    'Branch must be a plain git ref: letters, digits, dot, dash, underscore and slash, starting with a letter or digit.',
  repositoryUrlToggle: 'Use a repository URL instead',
  repositoryUrlHide: 'Hide the repository URL',
  repositoryManageAccess: 'Manage repository access on GitHub',
  githubUnconfiguredTitle: 'GitHub is not configured',
  githubUnconfiguredCopy:
    'This deployment has no GitHub App, so repositories cannot be listed. A public repository URL still works.',
  githubLinkingUnavailableTitle: 'GitHub account linking is not available',
  githubLinkingUnavailableCopy:
    'The GitHub App is configured, but this deployment cannot verify which account it belongs to. A public repository URL still works.',
  githubAuthorizationPendingTitle: 'Finish connecting GitHub',
  githubAuthorizationPendingCopy:
    'GitHub is installed for this account, but authorization has not been confirmed.',
  githubAuthorizationPendingAction: 'Finish GitHub authorization',
  githubReauthorizeTitle: 'Reconnect GitHub',
  githubReauthorizeCopy:
    'GitHub authorization expired, was revoked, or has to be confirmed again before repositories can be listed.',
  githubReauthorizeAction: 'Reconnect GitHub',
  githubReviewAccessAction: 'Review GitHub access',
  githubApproveAccessAction: 'Approve updated access',
  githubSeparateTab: 'Your draft stays here. Finish in the new tab, then refresh repositories.',
  environmentNotReady:
    'The environment is still being prepared. Run the task again once it is ready.',
  sessionFailed: 'The environment could not be prepared.',
  firstRunRepositoryHeading: 'Two steps to work in your repository',
  firstRunConnectTitle: 'Connect your GitHub account',
  firstRunConnectCopy: 'Sign in so this surface can see the repositories you can reach.',
  firstRunInstallTitle: 'Install the GitHub app',
  firstRunInstallCopy: 'Choose which repositories the environment may clone and push.',
  firstRunAction: 'Connect GitHub',
  wizardBack: 'Back',
  homeGreeting: 'What should we work on?',
  homeConnectGithub: 'Connect GitHub',
  homeConnectGithubHint: 'Use your repositories',
  wizardIntroTitle: `Set up ${PRODUCT_NAMES.code}`,
  wizardIntroSubtitle: 'Hand coding tasks to an agent from any device.',
  wizardIntroCloud: 'Tasks run in an isolated cloud environment, with no local clone to manage.',
  wizardIntroNetwork: 'Choose how much network access each environment gets.',
  wizardIntroDevices:
    'Continue a session in the terminal, the editor extension or the desktop app.',
  wizardStart: 'Get started',
  wizardTerminalTitle: 'Connect your terminal',
  wizardTerminalSubtitle: `Sign the ${PRODUCT_NAMES.cli} in to this account to pick up sessions locally.`,
  wizardTerminalCommandLabel: 'Sign-in command',
  wizardTerminalInstall: `Install the ${PRODUCT_NAMES.cli} first`,
  wizardCopyFailed: 'Could not copy the command',
  wizardContinue: 'Continue',
  wizardGithubTitle: 'Connect GitHub',
  wizardGithubSubtitle: 'Choose the repositories the environment may clone and push.',
  wizardGithubOption: 'Install the GitHub app',
  wizardGithubOptionCopy: 'Pick repositories on GitHub. Organization ones may need admin approval.',
  wizardSkip: 'Skip this step',
  wizardStepOf: 'Step {step} of {total}',

  runningPlaceholder: CLOUD_CODE_SESSION_COPY.runningPlaceholder,
  initializedSession: 'Initialized session',
  stepContainer: 'Set up a cloud container',
  stepContainerFailed: 'Could not set up a cloud container',
  stepClone: 'Cloned the repository',
  stepCloneFailed: 'Could not clone the repository',
  stepCloneNotReached: 'The repository was not cloned',
  stepCloneSkipped: 'No repository was attached',
  stepAgent: 'Started the coding agent',
  stepAgentNotReached: 'The coding agent was not started',
  stepFailed: 'Provisioning did not finish',
  cloningRepository: 'Cloning repository',
  preparingEnvironment: 'Preparing the environment',
  transcriptNormal: 'Normal',
  transcriptVerbose: 'Verbose',
  transcriptView: 'Transcript view',
  showEveryStep: 'Show every step',
  openIn: 'Open in',
  openTerminal: 'Terminal',
  openDesktop: `${PRODUCT_NAMES.desktop} app`,
  copyLink: 'Copy link',
  copiedLink: 'Link copied',
  copyLinkFailed: 'Could not copy the link',
  share: 'Share',
  shareTitle: 'Share session',
  shareAudience: 'Who can open this session',
  sharePrivate: 'Private',
  sharePrivateHint: 'Only you can open this session.',
  shareTeam: 'Team',
  shareTeamHint: 'Members of your workspace can open it with the link.',
  sharePublic: 'Public',
  sharePublicHint: 'Anyone signed in to AGI can open it with the link.',
  shareWarning: 'It can contain private code and credentials. Check it before sharing.',
  shareSnapshotNote:
    'People who open the link see your name and the session as it is when they open it.',
  shareRepositoryNote: 'Teammates also need GitHub access to the repository to open it.',
  shareLinkLabel: 'Session link',
  shareFailed: 'Could not change who can open this session.',
  shareSaving: 'Saving who can open this session',
  shareDone: 'Done',
  stopSharingTitle: 'Stop sharing this session?',
  stopSharingDescription:
    'Everyone who has the link loses access right away. Sharing it again makes a new link, and the old one stays closed.',
  stopSharingConfirm: 'Stop sharing',
  sharedTeam: 'Shared with your team',
  sharedPublic: 'Shared by link',
  sharedLoading: 'Opening the shared session',
  sharedUnavailable: 'This shared session is not available.',
  sharedEmpty: 'Nothing has run in this session yet.',
  sharedSnapshot: 'You are viewing a shared session as it was when you opened it.',
  sharedByPrefix: 'Shared by',
  sharedUpdated: 'Updated',
  sharedOpenCode: `Open ${PRODUCT_NAMES.code}`,
  editEnvironment: 'Edit environment',
  rename: 'Rename',
  renameLabel: 'Session title',
  renameApply: 'Rename the session',
  renameCancel: 'Keep the current title',
  archiveSession: 'Archive',
  unarchiveSession: CLOUD_CODE_SESSION_COPY.unarchiveSession,
  archivedBanner: CLOUD_CODE_SESSION_COPY.archivedBanner,
  deleteSession: 'Delete',
  deleteSessionTitle: 'Delete this session?',
  deleteSessionDescription:
    'The transcript, every command it ran and its approvals go with it. Nothing here can be recovered.',
  deleteSessionConfirm: 'Delete session',
  deleteNeedsClosed: 'Close or archive the session before deleting it.',

  changesNone: 'No changes to show',
  changesFilter: 'Filter changed files',
  changesNoMatch: 'No changed files match this filter.',
  changesLineCount: (added: number, removed: number): string =>
    `${added} added, ${removed} removed`,
  changesAgainstHead: (revision: string): string => `Compared with HEAD ${revision}`,
  changesNoCommit: 'This branch has no commit to compare with yet.',
  changesDetachedHead: 'Detached HEAD',
  changesDiffUnavailable: 'The file list is available. Git could not load the diff.',
  changesRefresh: 'Refresh the changes',
  changesLoading: 'Loading changes',
  changesDiffTruncated: 'The diff is too large to show in full.',
  createPullRequest: 'Create pull request',
  creatingPullRequest: 'Opening the pull request',
  pullRequestNeedsBranch: 'A pull request needs a repository and a working branch.',
  pullRequestNeedsOpenSession: 'A closed or archived session cannot open a pull request.',
  checksPassing: 'Checks passing',
  checksFailing: 'Checks failing',
  checksPending: 'Checks running',
  checksNone: 'No checks reported',
  checksUnavailable: 'Check status is unavailable',
  checksRefresh: 'Refresh the checks',
  checksLoading: 'Loading the checks',
  pullRequestMerged: 'Merged',
  pullRequestClosed: 'Closed without merging',
  reviewApproved: 'Approved',
  reviewChangesRequested: 'Changes requested',
  continueInVsCode: 'Continue in VS Code',
  continueElsewhere: 'Continue in VS Code or the terminal',
  resumeInTerminal: 'To continue in the terminal, run this in the same folder:',
  continueInVsCodeHelp:
    'Opens it in VS Code and offers to check out its branch. Commit and push first.',
  changesSettings: 'Changes settings',
  changesExpand: 'Widen the panel',
  changesCollapse: 'Narrow the panel',
  changesNoRepository: 'This session has no repository, so there is nothing to push.',
  showExitCodes: 'Show exit codes',
} as const;

export const CODE_GOAL_COMMAND_DESCRIPTIONS: Record<CloudCodeGoalCommand, string> = {
  '/review': 'Review the changes in this session for bugs',
  '/security-review': 'Check the changes in this session for security problems',
};

export const CODE_NETWORK_OPTIONS: ReadonlyArray<{
  id: CloudCodeNetworkAccess;
  label: string;
  description: string;
}> = [
  {
    id: 'none',
    label: 'Isolated',
    description: 'Commands cannot reach the internet.',
  },
  {
    id: 'trusted',
    label: 'Trusted hosts',
    description: 'Package registries and code hosts only. Required to clone a repository.',
  },
  {
    id: 'full',
    label: 'Full internet',
    description: 'Unrestricted outbound access from this isolated environment.',
  },
];

export const DEFAULT_NETWORK_ACCESS: CloudCodeNetworkAccess = 'none';
export const REPOSITORY_MINIMUM_NETWORK_ACCESS: CloudCodeNetworkAccess = 'trusted';
/** The catalogue never contains an empty id, so it cannot collide with a real image. */
export const DEFAULT_RUNTIME_ID = '';
export function networkAccessLabel(access: CloudCodeNetworkAccess): string {
  return CODE_NETWORK_OPTIONS.find((option) => option.id === access)?.label ?? access;
}

export const CODE_ENVIRONMENTS = ['local', 'cloud'] as const;
export type CodeEnvironment = (typeof CODE_ENVIRONMENTS)[number];
export const DEFAULT_CODE_ENVIRONMENT: CodeEnvironment = 'cloud';

const ENVIRONMENT_SEPARATOR = ' · ';

export function environmentChipLabel(
  environment: CodeEnvironment,
  networkAccess: CloudCodeNetworkAccess,
): string {
  if (environment === 'local') return CODE_COPY.environmentLocal;
  return `${CODE_COPY.environmentCloud}${ENVIRONMENT_SEPARATOR}${networkAccessLabel(networkAccess)}`;
}

const CHANGE_STATE_LABELS: Record<CloudCodeChangeState, string> = {
  added: 'Added',
  modified: 'Modified',
  deleted: 'Deleted',
  renamed: 'Renamed',
  untracked: 'Untracked',
  conflicted: 'Conflicted',
};

export function changeStateLabel(state: CloudCodeChangeState): string {
  return CHANGE_STATE_LABELS[state];
}

export function continueInVsCodeHref(
  session: Pick<CloudCodeSession, 'id' | 'title' | 'workingBranch' | 'repositoryUrl'>,
): string | null {
  const repository = cloudTaskRepositoryName(session.repositoryUrl);
  if (session.workingBranch === null || repository === null) return null;
  try {
    return buildVsCodeCloudTaskHandoffUri({
      runId: session.id,
      goal: session.title,
      plan: [],
      branch: session.workingBranch,
      repository,
    });
  } catch {
    return null;
  }
}

export function continueLocalSessionInVsCodeHref(session: {
  id: string;
  cwd: string;
}): string | null {
  try {
    return buildVsCodeDeveloperSessionHandoffUri({ threadId: session.id, cwd: session.cwd });
  } catch {
    return null;
  }
}

export function parseExtraHosts(value: string): string[] {
  return value
    .split(',')
    .map((host) => host.trim())
    .filter((host) => host.length > 0);
}

export const CODE_STATUS_FILTERS = CLOUD_CODE_SESSION_STATUS_FILTERS;
export type CodeStatusFilter = CloudCodeSessionStatusFilter;

export const CODE_SORT_OPTIONS = ['activity', 'created', 'title'] as const;
export type CodeSortOption = (typeof CODE_SORT_OPTIONS)[number];

export const CODE_SORT_LABELS: Record<CodeSortOption, string> = {
  activity: CODE_COPY.sortActivity,
  created: CODE_COPY.sortCreated,
  title: CODE_COPY.sortTitle,
};

export interface CodeSessionFilters {
  status: CodeStatusFilter;
  environment: CloudCodeNetworkAccess | 'all';
  sort: CodeSortOption;
  query: string;
}

export const DEFAULT_CODE_FILTERS: CodeSessionFilters = {
  status: 'open',
  environment: 'all',
  sort: 'activity',
  query: '',
};

export { sessionTitleMatches };

export function filtersAreDefault(filters: CodeSessionFilters): boolean {
  return (
    filters.status === DEFAULT_CODE_FILTERS.status &&
    filters.environment === DEFAULT_CODE_FILTERS.environment &&
    filters.sort === DEFAULT_CODE_FILTERS.sort
  );
}

export function filterAndSortSessions(
  sessions: CloudCodeSession[],
  filters: CodeSessionFilters,
): CloudCodeSession[] {
  const matched = sessions.filter(
    (session) =>
      (filters.environment === 'all' || session.networkAccess === filters.environment) &&
      sessionTitleMatches(session.title, filters.query),
  );
  const sorted = [...matched];
  if (filters.sort === 'title') {
    sorted.sort((a, b) => a.title.localeCompare(b.title));
  } else if (filters.sort === 'created') {
    sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } else {
    sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  return sorted;
}

export const CODE_SESSION_GROUP_IDS = ['ready', 'idle'] as const;
export type CodeSessionGroupId = (typeof CODE_SESSION_GROUP_IDS)[number];

export const CODE_SESSION_GROUP_LABELS: Record<CodeSessionGroupId, string> = {
  ready: CODE_COPY.sessionsReady,
  idle: CODE_COPY.sessionsIdle,
};

export interface CodeSessionGroup {
  id: CodeSessionGroupId;
  label: string;
  sessions: CloudCodeSession[];
}

const IDLE_SESSION_STATES: ReadonlySet<CloudCodeSession['state']> = new Set(['failed', 'closed']);

export function codeSessionGroupId(
  session: Pick<CloudCodeSession, 'state' | 'archivedAt'>,
): CodeSessionGroupId {
  return session.archivedAt || IDLE_SESSION_STATES.has(session.state) ? 'idle' : 'ready';
}

export function groupCodeSessions(sessions: readonly CloudCodeSession[]): CodeSessionGroup[] {
  return CODE_SESSION_GROUP_IDS.map((id) => ({
    id,
    label: CODE_SESSION_GROUP_LABELS[id],
    sessions: sessions.filter((session) => codeSessionGroupId(session) === id),
  })).filter((group) => group.sessions.length > 0);
}

export type CodeStepState = 'done' | 'skipped' | 'failed';

export interface CodeProvisioningStep {
  id: string;
  label: string;
  state: CodeStepState;
}

/**
 * The session API reports no step list, so the checklist states only what the
 * session record itself proves.
 *
 * A session that never failed finished every step. A failed session with a
 * repository and a working branch got through provisioning, because the branch
 * is recorded only after the clone and the branch both succeeded, so its failure
 * belongs to the run and the checklist stays complete. A failed session with a
 * repository and no working branch stopped at the clone. A failed session whose
 * error is the "no environment" one stopped at the container. A default session
 * runs the built-in agent, which is not a step, so only a chosen agent image is
 * listed.
 */
export function provisioningSteps(session: CloudCodeSession): CodeProvisioningStep[] {
  const failed = session.state === 'failed';
  const containerFailed =
    failed && session.lastError === CLOUD_CODE_ENVIRONMENT_NOT_PROVISIONED_MESSAGE;
  const cloneFailed =
    failed && !containerFailed && !!session.repositoryUrl && !session.workingBranch;
  const stoppedBeforeClone = containerFailed;
  const stoppedBeforeAgent = containerFailed || cloneFailed;

  const steps: CodeProvisioningStep[] = [
    containerFailed
      ? { id: 'container', label: CODE_COPY.stepContainerFailed, state: 'failed' }
      : { id: 'container', label: CODE_COPY.stepContainer, state: 'done' },
  ];
  if (!session.repositoryUrl) {
    steps.push({ id: 'clone', label: CODE_COPY.stepCloneSkipped, state: 'skipped' });
  } else if (cloneFailed) {
    steps.push({ id: 'clone', label: CODE_COPY.stepCloneFailed, state: 'failed' });
  } else if (stoppedBeforeClone) {
    steps.push({ id: 'clone', label: CODE_COPY.stepCloneNotReached, state: 'skipped' });
  } else {
    steps.push({ id: 'clone', label: CODE_COPY.stepClone, state: 'done' });
  }
  if (session.runtimeId) {
    steps.push(
      stoppedBeforeAgent
        ? { id: 'agent', label: CODE_COPY.stepAgentNotReached, state: 'skipped' }
        : { id: 'agent', label: CODE_COPY.stepAgent, state: 'done' },
    );
  }
  return steps;
}

const TOKENS_PER_THOUSAND = 1000;
const TOKENS_PER_MILLION = 1000000;
const TOKEN_DECIMALS = 1;
const TRAILING_ZERO = /\.0$/;

function trimTokenDecimal(value: number): string {
  return value.toFixed(TOKEN_DECIMALS).replace(TRAILING_ZERO, '');
}

export function formatTokenCount(tokens: number): string {
  const safe = Math.max(0, Math.round(tokens));
  if (safe < TOKENS_PER_THOUSAND) return String(safe);
  if (safe < TOKENS_PER_MILLION) return `${trimTokenDecimal(safe / TOKENS_PER_THOUSAND)}k`;
  return `${trimTokenDecimal(safe / TOKENS_PER_MILLION)}M`;
}

export function contextWindowLabel(used: number, window: number): string {
  const percent = Math.min(PERCENT_MAX, Math.round((used / window) * PERCENT_MAX));
  return `${formatTokenCount(used)} / ${formatTokenCount(window)} (${percent}%)`;
}

export function formatElapsed(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / CODE_TIMING.msPerSecond));
  const seconds = totalSeconds % CODE_TIMING.secondsPerMinute;
  const totalMinutes = Math.floor(totalSeconds / CODE_TIMING.secondsPerMinute);
  const minutes = totalMinutes % CODE_TIMING.minutesPerHour;
  const hours = Math.floor(totalMinutes / CODE_TIMING.minutesPerHour);
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (totalMinutes > 0) return `${totalMinutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function formatResetIn(resetAt: string | null | undefined, now: number): string | null {
  if (!resetAt) return null;
  const target = new Date(resetAt).getTime();
  if (!Number.isFinite(target) || target <= now) return null;
  return `${CODE_COPY.usageResetPrefix} ${formatElapsed(target - now)}`;
}

/** The reference header chip reads "<environment> · <repository>". */
export function sessionContextChip(session: CloudCodeSession): string {
  const environment = networkAccessLabel(session.networkAccess);
  if (!session.repositoryUrl) return environment;
  return `${environment} · ${cloudCodeRepositoryLabel(session.repositoryUrl)}`;
}
