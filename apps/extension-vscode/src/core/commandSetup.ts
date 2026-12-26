import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { SidebarProvider } from '../features/sidebar-webview/sidebarProvider';
import { focusedChat } from '../features/sidebar-webview/chatFocus';
import {
  EDIT_AUTOMATICALLY_DETAIL,
  EDIT_AUTOMATICALLY_HINT,
  EDIT_AUTOMATICALLY_LABEL,
  type AgentModeTarget,
} from '../features/permissions/editAutomatically';
import { registerChatRetryCommand } from '../features/chat/retry';
import {
  cliProbeMessage,
  describeRemoteEnvironment,
  probeResolvedCli,
  runCliVersion,
} from '../platform/remoteEnvironment';
import { AgiDiagnosticsProvider } from '../providers/diagnosticsProvider';
import { resolveReviewEffort } from '../providers/reviewEffort';
import { type AgentEditMarks } from '../providers/agentEditMarks';
import { DiffDecorationProvider, type DiffSession } from '../providers/diffDecorationProvider';
import { goToChange } from '../providers/editorChanges';
import { answerProposedChange } from '../features/permissions/proposedChangeReview';
import {
  ConversationTreeProvider,
  ConversationTreeItem,
  ContextItem,
  ContextPanelProvider,
  validateWorkspaceContextFile,
} from '../features/trees';
import { MemoryTreeProvider, MemoryFactItem } from '../memory/memoryTreeProvider';
import { type MemoryFact } from '../memory/memoryStore';
import {
  APPROVE_CLOUD_TASK_COMMAND,
  CloudTasksTreeProvider,
  REJECT_CLOUD_TASK_COMMAND,
  decideCloudRunApprovalInteractively,
  readCloudRunCommandArgument,
  resolveCloudAgentRunClient,
  showCloudRunDetail,
  type CloudRunApprovalDecision,
} from '../features/cloud-tasks';
import type {
  ManagedCloudArtifactIndexEntry,
  ManagedCloudScheduleTask,
  ManagedCloudSchedulesClient,
} from '@agiworkforce/cloud-contracts';
import {
  OPEN_SCHEDULE_COMMAND,
  PAUSE_SCHEDULE_COMMAND,
  REFRESH_SCHEDULES_COMMAND,
  RESUME_SCHEDULE_COMMAND,
  RUN_SCHEDULE_NOW_COMMAND,
  SCHEDULE_RUN_OUTPUT_SCHEME,
  SHOW_SCHEDULE_RUNS_COMMAND,
  ScheduleRunOutputProvider,
  SchedulesTreeProvider,
  readScheduleCommandArgument,
  resolveSchedulesClient,
  runScheduleNowInteractively,
  schedulesWebUrl,
  setScheduleEnabledInteractively,
  showScheduleRuns,
} from '../features/schedules';
import {
  CREATE_PROJECT_COMMAND,
  DELETE_PROJECT_COMMAND,
  CLEAR_ACTIVE_PROJECT_COMMAND,
  OPEN_PROJECT_COMMAND,
  ProjectsTreeProvider,
  REFRESH_PROJECTS_COMMAND,
  USE_PROJECT_IN_CHAT_COMMAND,
  clearActiveCloudProject,
  createProjectInteractively,
  deleteProjectInteractively,
  getActiveCloudProject,
  projectsWebUrl,
  readProjectCommandArgument,
  resolveProjectsWorkspace,
  showProjectDetail,
  applyProjectToChat,
  type ActiveCloudProject,
  type ProjectsWorkspace,
} from '../features/projects';
import {
  ArtifactContentProvider,
  ArtifactsTreeProvider,
  OPEN_ARTIFACT_COMMAND,
  OPEN_ARTIFACT_ON_WEB_COMMAND,
  REFRESH_ARTIFACTS_COMMAND,
  SAVE_ARTIFACT_COMMAND,
  COPY_ARTIFACT_COMMAND,
  copyArtifactContent,
  artifactsWebUrl,
  describeArtifactFailure,
  openArtifactReadOnly,
  openPublishedArtifact,
  readArtifactCommandArgument,
  resolveArtifactsWorkspace,
  saveArtifactToWorkspace,
  type ArtifactsWorkspace,
} from '../features/artifacts';
import {
  ConnectorsTreeProvider,
  MANAGE_CONNECTORS_COMMAND,
  REFRESH_CONNECTORS_COMMAND,
  connectorsWebUrl,
} from '../features/connectors';
import { getAccountMemoryStore } from '../memory/accountMemoryStore';
import { ChatEditorPanel } from '../providers/chatEditorPanel';
import { type LocalRuntimePool } from '../integrations/localRuntimePool';
import { installCli } from '../integrations/cliInstaller';
import { submitFeedback, type FeedbackKind } from '../features/feedback/submitFeedback';
import { t, tPlural, type PluralKey } from '../l10n';
import { PROPOSAL_SCHEME } from '../platform/lastTextEditor';
import {
  SHOW_ARCHIVED_SESSIONS_COMMAND,
  showArchivedSessions,
  showSessionsHistory,
} from '../features/trees/sessionPickers';
import { isCloudThread } from '../features/trees/cloudSessions';
import { managePersonalization } from '../features/personalization/personalization';
import { manageMemoryExclusions } from '../memory/memoryExclusions';
import {
  admitDeveloperSessionHandoff,
  describeHandoffRefusal,
  describeHandoffReview,
} from '../integrations/developerSessionHandoff';
import {
  EFFORT_LABEL,
  DEVELOPER_SESSION_PROTOCOL_VERSION,
  EFFORT_DESCRIPTION,
  PRODUCT_BRAND,
  PRODUCT_NAMES,
  readManagedMemoryCreateRequest,
  readManagedMemoryUpdateRequest,
} from '@agiworkforce/types';
import {
  DEVELOPER_AGENT_MODE_LABELS,
  DEVELOPER_AUTO_MODE_DESCRIPTION,
  DEVELOPER_ASK_MODE_DESCRIPTION,
  DEVELOPER_REASONING_EFFORTS,
  type DeveloperReasoningEffort,
} from '@agiworkforce/local-runtime-contract';
import {
  CliCapabilityAdapter,
  openArtifactsSurface,
  openInstructionsSurface,
  manageHooks,
  manageSavedApprovals,
  manageProviderKeys,
  chooseSessionTools,
  type SessionPermissions,
  createPullRequest,
  CREATE_PULL_REQUEST_COMMAND,
  manageMcpServers,
  managePlugins,
  manageSkills,
  MCP_SERVER_DETAILS_SCHEME,
  McpServerDetailsProvider,
  openCloudTasksSurface,
  openConnectorsSurface,
  openContextSurface,
  openMemorySurface,
  openProjectsSurface,
  openSchedulesSurface,
  openWorkSurface,
} from '../features/surfaces';
import {
  presentAccountChoice,
  resolveAccountPresence,
  signIn as signInPreferringCli,
} from '../features/surfaces/accountAccess';
import { rememberForRepository } from '../features/surfaces/repositoryMemory';
import {
  pausedProjectReason,
  resolveTurnAccountContext,
} from '../features/surfaces/turnAccountContext';
import { browseAccountMarketplace } from '../features/surfaces/accountMarketplace';
import {
  manageSessionWorktrees,
  newSessionInWorktree,
} from '../features/surfaces/sessionWorktrees';
import { ModelMetricsPanel } from '../features/model-picker/modelMetrics';
import { runInlineCommand } from './runInlineCommand';
import { createAgiTerminal, findAgiTerminal } from '../platform/agiTerminal';
import {
  buildChangeReviewPrompt,
  buildExplainSelectionPrompt,
  CHANGE_REVIEW_SCOPES,
  runEditorUtility,
} from '../features/editor-utilities';
import { openPathReference, OPEN_PATH_REFERENCE_COMMAND } from '../features/path-links';
import {
  classifyCloudUtilityFailure,
  showCloudUtilityErrorActions,
} from './cloudUtilityErrorActions';
import {
  clearAccountTierCache,
  refreshAccountTierCache,
  resolveTier,
} from '../integrations/tierResolver';
import { guardProviderSwitch } from '../integrations/providerSwitchGuard';
import {
  getActiveWorkspaceFolder,
  getActiveWorkspaceFolderSync,
  shellExecutableForCurrentPlatform,
  shellQuoteForCurrentPlatform,
} from '../platform/workspaceFolders';
import {
  getApiKey,
  getAccountToken,
  setApiKey,
  clearApiKey,
  fetchTierInfo,
  fetchAccountIdentity,
  fetchUsageHistory,
  getCloudWebOrigin,
  isAccountSessionKey,
  resolveAccountSessionOwner,
} from '../utils/api';
import { signOutOfAgiCloud } from '../features/account-auth/deviceAuth';
import {
  buildAccountIdentityItems,
  buildTrustReviewItems,
  scheduledCancellationDate,
} from '../features/account-auth/accountPresentation';
import { showPlanComparison } from '../features/account-auth/planComparison';
import { planDisplayLabel } from '../features/account-auth/planLabel';
import { ONBOARDING_SEEN_KEY } from '../features/onboarding/onboardingState';
import { getExtensionVersion } from '../platform/version';
import { Config, optOutSettingFor, resolveConfiguredCli } from '../platform/config';
import {
  MANAGE_WORKSPACE_TRUST_COMMAND,
  WorkspaceNotTrustedError,
} from '../integrations/localRuntimeClient';
import { isEntitledSubscriptionStatus, isFreeBillingPlanTier } from '@agiworkforce/types';
import {
  normalizeConfiguredModelId,
  buildGroupedQuickPickItems,
  hostRunnableOffPlan,
  describeModelSwitchLosses,
  modelDisplayLabel,
  modelLockHeading,
  modelLockReason,
  type LocalPickerModel,
  type ModelLock,
} from '../features/model-picker/modelConstants';
import { recordFailure } from './subsystemHealth';
import { markInUse } from './startupWork';
import { applyRuntimeChange, restartOnRequest } from './runtimeRestart';
import { setAgentEffortWithConsent } from '../features/permissions/agentModeConsent';
import { carryChatMode } from '../features/permissions/chatModes';
import { SettingsPanel } from '../features/settings';
import {
  buildReachabilityQuickPickItems,
  withOnDeviceModels,
  type HostModel,
  type HostModelUnreachable,
  type ReachableQuickPickItem,
} from '../features/model-picker/reachability';
import { openAgentConfig } from '../features/config/agentConfig';
import { exportVsCodeDiagnostics } from '../features/diagnostics';

const execFileAsync = promisify(execFile);

const upgradeUrl = (): string => `${getCloudWebOrigin()}/pricing`;
const SWITCH_MODEL_ANYWAY = 'Switch anyway';

const MEMORY_TURN_ON_ACTION = 'Turn memory on';
const MEMORY_KEPT_OFF_HERE = `Memory stays off here because ${optOutSettingFor('memory.enabled')} is on for this workspace. Your user setting was not changed.`;

const ACCOUNT_MEMORY_SETTINGS_ACTION = 'Open memory settings';

async function requireMemoryEnabledForCapture(context: vscode.ExtensionContext): Promise<boolean> {
  if (Config.memoryEnabled()) return true;
  if (Config.memoryOptedOutHere()) {
    vscode.window.showInformationMessage(MEMORY_KEPT_OFF_HERE);
    return false;
  }
  const choice = await vscode.window.showWarningMessage(
    'Memory is off, so saved facts are not sent with any turn.',
    { modal: true },
    MEMORY_TURN_ON_ACTION,
  );
  if (choice !== MEMORY_TURN_ON_ACTION) return false;
  await Config.update(context, { key: 'memory.enabled', value: true });
  return Config.memoryEnabled();
}

function contextCommandTarget(
  target: vscode.Uri | ContextItem | undefined,
): vscode.Uri | undefined {
  if (target instanceof ContextItem) return vscode.Uri.file(target.filePath);
  return target;
}

function buildSidebarReferenceDraft(target: vscode.Uri): {
  text: string;
  reference: {
    path: string;
    range?: {
      startLine: number;
      startCharacter: number;
      endLine: number;
      endCharacter: number;
    };
  };
} {
  const relativePath = vscode.workspace.asRelativePath(target);
  const editor = vscode.window.activeTextEditor;
  const selection =
    editor !== undefined &&
    editor.document.uri.toString() === target.toString() &&
    !editor.selection.isEmpty
      ? editor.selection
      : undefined;
  if (selection === undefined) {
    return { text: `@${relativePath} `, reference: { path: relativePath } };
  }

  const range = {
    startLine: selection.start.line,
    startCharacter: selection.start.character,
    endLine: selection.end.line,
    endCharacter: selection.end.character,
  };
  const endLine =
    range.endCharacter === 0 && range.endLine > range.startLine ? range.endLine : range.endLine + 1;
  return {
    text: `@${relativePath}#L${range.startLine + 1}-L${endLine} `,
    reference: { path: relativePath, range },
  };
}

function warnNoDiffUnderCursor(verb: 'accept' | 'dismiss'): void {
  vscode.window.showWarningMessage(
    `${PRODUCT_NAMES.code}: no suggestion to ${verb} in the active editor. Open the file that has the pending change, or use Accept/Reject All.`,
  );
}

function diffSessionLabel(session: DiffSession): string {
  return session.filePath ?? vscode.workspace.asRelativePath(session.uri);
}

const DIFF_SCOPE_MESSAGES = {
  confirmWrite: { inFile: 'diff.confirmWriteInFile', anyFiles: 'diff.confirmWrite' },
  confirmDiscard: { inFile: 'diff.confirmDiscardInFile', anyFiles: 'diff.confirmDiscard' },
  discarded: { inFile: 'diff.discardedInFile', anyFiles: 'diff.discarded' },
  restored: { inFile: 'diff.restoredInFile', anyFiles: 'diff.restored' },
} as const satisfies Record<string, { inFile: PluralKey; anyFiles: PluralKey }>;

function describeDiffScope(
  sessions: readonly DiffSession[],
  message: keyof typeof DIFF_SCOPE_MESSAGES,
): string {
  const files = [...new Set(sessions.map(diffSessionLabel))];
  const only = files.length === 1 ? files[0] : undefined;
  return only === undefined
    ? tPlural(DIFF_SCOPE_MESSAGES[message].anyFiles, sessions.length)
    : tPlural(DIFF_SCOPE_MESSAGES[message].inFile, sessions.length, { file: only });
}

function listDiffScopeFiles(sessions: readonly DiffSession[]): string {
  const MAX_LISTED_FILES = 10;
  const counts = new Map<string, number>();
  for (const session of sessions) {
    const label = diffSessionLabel(session);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const listed = [...counts.entries()]
    .slice(0, MAX_LISTED_FILES)
    .map(([label, count]) => `• ${label} (${count})`);
  const hidden = counts.size - listed.length;
  if (hidden > 0) listed.push(tPlural('diff.moreFiles', hidden));
  return listed.join('\n');
}

async function confirmDiffBulkAction(
  sessions: readonly DiffSession[],
  intent: 'accept' | 'reject',
): Promise<boolean> {
  if (sessions.length === 0) {
    vscode.window.showWarningMessage(t('diff.nothingPending'));
    return false;
  }
  const accepting = intent === 'accept';
  const action = accepting ? t('diff.writeChanges') : t('diff.discardChanges');
  const review = t('diff.reviewFirst');
  const headline = describeDiffScope(sessions, accepting ? 'confirmWrite' : 'confirmDiscard');
  const consequence = accepting ? t('diff.writeConsequence') : t('diff.discardConsequence');
  const choice = await vscode.window.showWarningMessage(
    headline,
    { modal: true, detail: `${listDiffScopeFiles(sessions)}\n\n${consequence}` },
    action,
    review,
  );
  if (choice === review) {
    const first = sessions[0];
    if (first !== undefined) {
      await vscode.window.showTextDocument(first.uri, { selection: first.range });
    }
    return false;
  }
  return choice === action;
}

function resolveDiffBatchId(batchId: unknown): string | undefined {
  if (typeof batchId === 'string' && batchId !== '') return batchId;
  vscode.window.showWarningMessage(
    `${PRODUCT_NAMES.code}: batch accept and reject run from the CodeLens on a proposed batch. Use Accept/Reject All Changes to act on every pending change.`,
  );
  return undefined;
}

function resolveDiffFileTarget(uri: unknown): vscode.Uri | undefined {
  if (uri instanceof vscode.Uri) return uri;
  const active = vscode.window.activeTextEditor?.document.uri;
  if (active === undefined) {
    vscode.window.showWarningMessage(
      `${PRODUCT_NAMES.code}: open the file whose pending changes you want to act on.`,
    );
  }
  return active;
}

/** A link names its change; the keys and the palette do not, and mean the one in front. */
function linkArgument(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** The links pass a range, but a menu passes the file it was opened in. */
function rangeArgument(value: unknown): vscode.Range | undefined {
  return value instanceof vscode.Range ? value : undefined;
}

/** The title bar hands over its own comparison, which need not be in the column that has focus. */
function proposalArgument(value: unknown): string | undefined {
  return value instanceof vscode.Uri && value.scheme === PROPOSAL_SCHEME
    ? value.query
    : linkArgument(value);
}

function answerWaitingChange(target: unknown, decision: 'once' | 'deny'): void {
  if (answerProposedChange(target, decision)) return;
  void vscode.window.showWarningMessage(
    t('editorChange.notWaiting', { product: PRODUCT_NAMES.code }),
  );
}

/** Steps through the proposals and the marked edits of the file in front, as VS Code's own keys do. */
async function goToEditorChange(
  direction: 'next' | 'previous',
  diffDecorationProvider: DiffDecorationProvider,
  agentEditMarks: AgentEditMarks,
): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (editor !== undefined) {
    const uri = editor.document.uri.toString();
    const proposals = diffDecorationProvider
      .allSessions()
      .filter((session) => session.uri.toString() === uri)
      .map((session) => session.range.start.line);
    const lines = [...proposals, ...agentEditMarks.changeLines(editor.document)];
    if (goToChange(editor, lines, direction)) return;
  }
  await vscode.commands.executeCommand(`workbench.action.editor.${direction}Change`);
}

function announceRejected(
  diffDecorationProvider: DiffDecorationProvider,
  sessions: readonly DiffSession[],
): void {
  const restore = t('diff.restoreDiscarded');
  void vscode.window
    .showInformationMessage(describeDiffScope(sessions, 'discarded'), restore)
    .then((choice) => {
      if (choice === restore) {
        void vscode.commands.executeCommand('agi-workforce.restoreRejectedDiffs');
      }
    });
}

let _agiGitOutputChannel: vscode.OutputChannel | undefined;
function getAgiGitOutputChannel(): vscode.OutputChannel {
  if (_agiGitOutputChannel === undefined) {
    _agiGitOutputChannel = vscode.window.createOutputChannel(`${PRODUCT_NAMES.code}: Git`);
  }
  return _agiGitOutputChannel;
}

async function runGitToOutputChannel(args: string[], cwd: string, title: string): Promise<boolean> {
  const channel = getAgiGitOutputChannel();
  channel.appendLine(`\n$ git ${args.join(' ')}`);
  try {
    const result = await execFileAsync('git', args, { cwd, timeout: 30_000 });
    channel.append(result.stdout);
    if (result.stderr) channel.append(result.stderr);
    channel.show(true);
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    channel.appendLine(`[error] ${msg}`);
    channel.show(true);
    vscode.window.showErrorMessage(`${PRODUCT_NAMES.code}: ${title} failed, ${msg}`);
    return false;
  }
}

/**
 * The tracked files a commit of every tracked change would include, from `git status`
 * (staged and unstaged, untracked left out, a rename named by its new path). `undefined` when
 * git cannot say.
 */
export async function trackedChangesToCommit(cwd: string): Promise<string[] | undefined> {
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['status', '--porcelain=v1', '-z', '--untracked-files=no'],
      { cwd, timeout: 30_000 },
    );
    const entries = stdout.split('\0');
    const files: string[] = [];
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]!;
      if (entry.length < 4) continue;
      files.push(entry.slice(3));
      // A rename or copy is followed by its original path, which is not a separate change.
      if (entry[0] === 'R' || entry[0] === 'C') index += 1;
    }
    return files;
  } catch {
    return undefined;
  }
}

/**
 * The CLI's listing for the open folder: its verdict on catalog models, and the
 * models Ollama and LM Studio serve on this machine. The status-bar picker and
 * the composer's pill both read this one listing, so they offer the same models.
 */
async function readRuntimeModels(
  localRuntimes: LocalRuntimePool,
  refresh: boolean,
): Promise<{ hostModels?: HostModel[]; localModels: LocalPickerModel[] }> {
  const folder = getActiveWorkspaceFolderSync();
  if (folder === undefined) return { localModels: [] };
  try {
    const runtime = localRuntimes.forWorkspace(folder.uri.fsPath);
    const response = await runtime.listLocalModels(refresh ? { refresh: true } : {});
    const hostModels = response.hostModels;
    return {
      ...(hostModels === undefined || hostModels.length === 0
        ? {}
        : { hostModels: [...hostModels] }),
      localModels: [...response.models],
    };
  } catch {
    return { localModels: [] };
  }
}

/**
 * Takes the session the CLI is holding in this folder and opens it here.
 *
 * The record is validated before anything is started: an expired one, one
 * already taken, one for another account and one for another checkout are all
 * refused with the reason, rather than silently resuming someone else's work.
 */
async function continueThisSessionInTheTerminal(sidebarProvider: SidebarProvider): Promise<void> {
  const threadId = sidebarProvider.activeThreadId();
  if (threadId === undefined) {
    await vscode.window.showInformationMessage(
      `${PRODUCT_NAMES.code}: send a message first, then the terminal can pick this session up.`,
    );
    return;
  }
  const folder = getActiveWorkspaceFolderSync();
  if (folder === undefined) {
    await vscode.window.showWarningMessage(
      `${PRODUCT_NAMES.code}: open the folder this session is working in before continuing it in the terminal.`,
    );
    return;
  }
  const cli = await ensureCliForTerminal();
  if (cli === undefined) return;
  try {
    await sidebarProvider.releaseForTerminal();
  } catch (error) {
    await vscode.window.showWarningMessage(
      `${PRODUCT_NAMES.code}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return;
  }
  const terminal = await createAgiTerminal(folder.uri);
  terminal.show();
  terminal.sendText(
    `${shellExecutableForCurrentPlatform(cli)} --resume ${shellQuoteForCurrentPlatform(threadId)}`,
  );
}

const INSTALL_CLI_ACTION = 'Install AGI CLI';

async function ensureCliForTerminal(): Promise<string | undefined> {
  const environment = describeRemoteEnvironment(vscode.env.remoteName);
  const probe = await probeResolvedCli(resolveConfiguredCli(), runCliVersion);
  if (probe.ok) return probe.cliPath;
  const choice = await vscode.window.showWarningMessage(
    cliProbeMessage(probe, environment),
    INSTALL_CLI_ACTION,
  );
  if (choice !== INSTALL_CLI_ACTION) return undefined;
  const installed = await vscode.commands.executeCommand<{ ok: boolean }>(
    'agi-workforce.installCli',
  );
  if (installed?.ok !== true) return undefined;
  const resolved = resolveConfiguredCli();
  return resolved.ok ? resolved.path : undefined;
}

async function openAgiInTheTerminal(sidebarProvider: SidebarProvider): Promise<void> {
  if (sidebarProvider.activeThreadId() !== undefined) {
    await continueThisSessionInTheTerminal(sidebarProvider);
    return;
  }
  const folder = getActiveWorkspaceFolderSync();
  const running = findAgiTerminal(folder?.uri);
  if (running !== undefined) {
    running.show();
    return;
  }
  const cli = await ensureCliForTerminal();
  if (cli === undefined) return;
  const terminal = await createAgiTerminal(folder?.uri);
  terminal.show();
  terminal.sendText(shellExecutableForCurrentPlatform(cli));
}

const CONTINUE_HANDOFF_HERE = 'Continue here';

async function offerWorkspaceTrust(error: WorkspaceNotTrustedError): Promise<void> {
  const manageTrust = t('webview.manageTrust');
  const choice = await vscode.window.showWarningMessage(
    `${PRODUCT_NAMES.code}: ${error.message}`,
    manageTrust,
  );
  if (choice === manageTrust) await vscode.commands.executeCommand(MANAGE_WORKSPACE_TRUST_COMMAND);
}

async function continueCliSessionHere(
  localRuntimes: LocalRuntimePool,
  accepted: Set<string>,
  openHere: (threadId: string) => Promise<void>,
  threadId?: string,
): Promise<void> {
  const folder = getActiveWorkspaceFolderSync();
  if (folder === undefined) {
    await vscode.window.showWarningMessage(
      `${PRODUCT_NAMES.code}: open the folder the session is working in before continuing it here.`,
    );
    return;
  }
  const cwd = folder.uri.fsPath;
  const runtime = localRuntimes.forWorkspace(cwd);
  let threads;
  try {
    threads = await runtime.listThreads({ cwd });
  } catch (error) {
    if (error instanceof WorkspaceNotTrustedError) {
      await offerWorkspaceTrust(error);
      return;
    }
    await vscode.window.showErrorMessage(
      `${PRODUCT_NAMES.code}: could not reach the AGI CLI. ${error instanceof Error ? error.message : String(error)}`,
    );
    return;
  }
  const newest =
    threadId === undefined
      ? [...threads.threads].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0]
      : threads.threads.find((thread) => thread.id === threadId);
  if (newest === undefined) {
    await vscode.window.showInformationMessage(
      threadId === undefined
        ? `${PRODUCT_NAMES.code}: the AGI CLI has no session in this folder to continue.`
        : `${PRODUCT_NAMES.code}: that session is not in this folder. Open the folder it works in and send it again.`,
    );
    return;
  }

  const handoff = await runtime.handOffThread(newest.id, 'local');
  const outcome = admitDeveloperSessionHandoff(handoff, {
    supportedProtocolVersions: [DEVELOPER_SESSION_PROTOCOL_VERSION],
    nowMs: Date.now(),
    workspaceCwd: cwd,
    accepted,
  });
  if (outcome.status === 'refused') {
    await vscode.window.showWarningMessage(
      `${PRODUCT_NAMES.code}: ${describeHandoffRefusal(outcome.refusal)}`,
    );
    return;
  }
  const review = describeHandoffReview(handoff, outcome.admission);
  const choice = await vscode.window.showInformationMessage(
    review.message,
    { modal: true, detail: review.detail },
    CONTINUE_HANDOFF_HERE,
  );
  if (choice !== CONTINUE_HANDOFF_HERE) return;
  try {
    await runtime.acceptHandoff(handoff);
    await openHere(newest.id);
  } catch (error) {
    await vscode.window.showErrorMessage(
      `${PRODUCT_NAMES.code}: could not continue that session here. ${error instanceof Error ? error.message : String(error)}`,
    );
    return;
  }
  accepted.add(outcome.receipt);
}

/**
 * Reviews local changes in the chat: uncommitted, staged, or the branch against the default
 * branch. `scope` names one directly; otherwise the user picks.
 */
async function reviewChanges(scope: unknown): Promise<void> {
  let chosen = CHANGE_REVIEW_SCOPES.find((entry) => entry.scope === scope)?.scope;
  if (chosen === undefined) {
    const picked = await vscode.window.showQuickPick(
      CHANGE_REVIEW_SCOPES.map((entry) => ({
        label: entry.label,
        description: entry.description,
        scope: entry.scope,
      })),
      { title: `${PRODUCT_NAMES.code}, Review changes`, placeHolder: 'What should AGI review?' },
    );
    if (picked === undefined) return;
    chosen = picked.scope;
  }
  await runEditorUtility(buildChangeReviewPrompt(chosen));
}

async function runUnreachableOffer(unreachable: HostModelUnreachable): Promise<void> {
  if (unreachable.action === 'sign_in_account') {
    await vscode.commands.executeCommand('agi-workforce.signIn');
    await vscode.commands.executeCommand('agi-workforce.selectModel', { refresh: true });
    return;
  }
  if (unreachable.action === 'upgrade_plan') {
    await vscode.commands.executeCommand('agi-workforce.openUpgrade');
    return;
  }
  if (unreachable.action === 'sign_in_provider' && unreachable.provider !== undefined) {
    await vscode.commands.executeCommand('agi-workforce.signInProvider', unreachable.provider);
    await vscode.commands.executeCommand('agi-workforce.selectModel', { refresh: true });
    return;
  }
  if (unreachable.action === 'open_settings') {
    await vscode.commands.executeCommand('agi-workforce.openSettings');
    return;
  }
  vscode.window.showWarningMessage(
    `${PRODUCT_NAMES.code}: that model is not set up on this machine yet.`,
  );
}

const ACTIVE_PROJECT_OWNER_KEY = 'agiWorkforce.activeCloudProjectOwner';

interface ActiveProjectOwner {
  ownerId: string;
  projectId: string;
}

function readActiveProjectOwner(memento: vscode.Memento): ActiveProjectOwner | undefined {
  const stored = memento.get<unknown>(ACTIVE_PROJECT_OWNER_KEY);
  if (stored === null || typeof stored !== 'object') return undefined;
  const { ownerId, projectId } = stored as Record<string, unknown>;
  return typeof ownerId === 'string' && ownerId !== '' && typeof projectId === 'string'
    ? { ownerId, projectId }
    : undefined;
}

async function clearActiveProject(memento: vscode.Memento): Promise<void> {
  await clearActiveCloudProject(memento);
  await memento.update(ACTIVE_PROJECT_OWNER_KEY, undefined);
}

/**
 * A project applied in this workspace carries its account's instructions into
 * every turn, Local and own-key ones included, so it belongs to the account
 * session that applied it. `bind` records that account for a project that was
 * just applied. `verify` keeps a project only while the session that is signed
 * in is the one it is bound to, so a project from an earlier or other account
 * goes, and so does one whose session ended or was revoked. A project not yet
 * bound at that point was applied a moment ago and is bound next. `start` runs
 * once when the window opens and also drops a project stored before owners were
 * recorded. Returns whether the project was cleared.
 */
async function settleActiveProjectOwner(
  context: vscode.ExtensionContext,
  mode: 'bind' | 'verify' | 'start',
): Promise<boolean> {
  const memento = context.workspaceState;
  const project = getActiveCloudProject(memento);
  if (project === undefined) {
    if (memento.get(ACTIVE_PROJECT_OWNER_KEY) !== undefined) {
      await memento.update(ACTIVE_PROJECT_OWNER_KEY, undefined);
    }
    return false;
  }
  const ownerId = await resolveAccountSessionOwner(context.secrets);
  const bound = readActiveProjectOwner(memento);
  const boundToThisProject = bound?.projectId === project.id;
  if (ownerId !== undefined) {
    if (boundToThisProject && bound.ownerId === ownerId) return false;
    if (!boundToThisProject) {
      if (mode === 'bind') {
        await memento.update(ACTIVE_PROJECT_OWNER_KEY, { ownerId, projectId: project.id });
        return false;
      }
      if (mode === 'verify') return false;
    }
  }
  await clearActiveProject(memento);
  return true;
}

export interface CommandDeps {
  sidebarProvider: SidebarProvider;
  conversationTreeProvider: ConversationTreeProvider;
  cloudTasksTreeProvider: CloudTasksTreeProvider;
  schedulesTreeProvider: SchedulesTreeProvider;
  projectsTreeProvider: ProjectsTreeProvider;
  artifactsTreeProvider: ArtifactsTreeProvider;
  artifactContentProvider: ArtifactContentProvider;
  connectorsTreeProvider: ConnectorsTreeProvider;
  localRuntimes: LocalRuntimePool;
  contextPanelProvider: ContextPanelProvider;
  memoryTreeProvider: MemoryTreeProvider;
  diffDecorationProvider: DiffDecorationProvider;
  agentEditMarks: AgentEditMarks;
  diagnosticsProvider: AgiDiagnosticsProvider;
}

export function setupCommands(context: vscode.ExtensionContext, deps: CommandDeps): void {
  const {
    sidebarProvider,
    conversationTreeProvider,
    cloudTasksTreeProvider,
    schedulesTreeProvider,
    projectsTreeProvider,
    artifactsTreeProvider,
    artifactContentProvider,
    connectorsTreeProvider,
    localRuntimes,
    contextPanelProvider,
    memoryTreeProvider,
    diffDecorationProvider,
    agentEditMarks,
    diagnosticsProvider,
  } = deps;

  const cliCapabilities = new CliCapabilityAdapter(localRuntimes);
  /**
   * The chat a palette command acts on: the focused editor chat, else the active editor chat,
   * else the sidebar (VSCODE-COMMAND-PALETTE-SESSION-TARGET-01).
   */
  const chatTarget = (): ChatEditorPanel | SidebarProvider => {
    const focused = focusedChat();
    if (focused instanceof ChatEditorPanel) return focused;
    return ChatEditorPanel.activePanel() ?? sidebarProvider;
  };
  const modeTarget = (): AgentModeTarget => chatTarget();
  const modeLabel = (mode: 'ask' | 'auto' | 'plan' | 'bypass', editOnly: boolean): string =>
    mode === 'auto' && editOnly ? EDIT_AUTOMATICALLY_LABEL : DEVELOPER_AGENT_MODE_LABELS[mode];
  const sessionPermissions: SessionPermissions = {
    mode: () => sidebarProvider.sessionAgentMode(),
    disallowedTools: () => sidebarProvider.sessionDisallowedTools(),
    setDisallowedTools: (tools) => sidebarProvider.setSessionDisallowedTools(tools),
  };
  const mcpServerDetails = new McpServerDetailsProvider();
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(
      MCP_SERVER_DETAILS_SCHEME,
      mcpServerDetails,
    ),
    mcpServerDetails,
  );
  const acceptedHandoffs = new Set<string>();

  type CommandHandler = Parameters<typeof vscode.commands.registerCommand>[1];
  const failedCommandIds: string[] = [];
  const register = (id: string, handler: CommandHandler): vscode.Disposable => {
    try {
      return vscode.commands.registerCommand(id, (...args: unknown[]) => {
        markInUse('command');
        return handler(...args);
      });
    } catch (err) {
      failedCommandIds.push(id);
      recordFailure(`command:${id}`, err);
      return new vscode.Disposable(() => undefined);
    }
  };
  const decideOnCloudTask = async (
    item: unknown,
    decision: CloudRunApprovalDecision,
  ): Promise<void> => {
    const run = readCloudRunCommandArgument(item);
    if (run === undefined) return;
    const resolution = await resolveCloudAgentRunClient(context.secrets);
    if (resolution.status === 'signed-out') {
      await vscode.commands.executeCommand('agi-workforce.signIn');
      return;
    }
    await decideCloudRunApprovalInteractively(resolution.client, run, decision, {
      onChanged: () => cloudTasksTreeProvider.refresh(),
    });
  };
  const withScheduleFromItem = async (
    item: unknown,
    act: (client: ManagedCloudSchedulesClient, task: ManagedCloudScheduleTask) => Promise<void>,
  ): Promise<void> => {
    const task = readScheduleCommandArgument(item);
    if (task === undefined) return;
    const resolution = await resolveSchedulesClient(context.secrets);
    if (resolution.status === 'signed-out') {
      await vscode.commands.executeCommand('agi-workforce.signIn');
      return;
    }
    await act(resolution.client, task);
  };
  const scheduleRunOutputs = new ScheduleRunOutputProvider();
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(
      SCHEDULE_RUN_OUTPUT_SCHEME,
      scheduleRunOutputs,
    ),
    scheduleRunOutputs,
  );
  const scheduleActionHost = {
    onChanged: () => schedulesTreeProvider.refresh(),
    outputs: scheduleRunOutputs,
  };
  let projectOwnerWork: Promise<void> = Promise.resolve();
  let watchingAccountSession = false;
  const settleProjectOwner = (mode: 'bind' | 'verify' | 'start'): Promise<void> => {
    const work = projectOwnerWork.then(async () => {
      try {
        if (getActiveCloudProject(context.workspaceState) !== undefined) {
          watchAccountSession();
        }
        if (await settleActiveProjectOwner(context, mode)) {
          projectsTreeProvider.refresh();
          sidebarProvider.pushActiveProject();
        }
      } catch {
        // A later check keeps a project that was never bound, so a bind that could not
        // read the session must not leave its project behind: drop it and let the
        // person apply it again. A failed verify or start checks again on the next
        // account change.
        if (mode !== 'bind') return;
        try {
          await clearActiveProject(context.workspaceState);
          projectsTreeProvider.refresh();
          sidebarProvider.pushActiveProject();
        } catch {
          // The workspace state could not be written either; nothing more can be done here.
        }
      }
    });
    projectOwnerWork = work;
    return work;
  };
  // Every window shares the account session but keeps its own workspace project:
  // when the session changes under it, a project that belongs to the old one goes.
  // Only a window that has a project applied needs to watch.
  const watchAccountSession = (): void => {
    if (watchingAccountSession) return;
    watchingAccountSession = true;
    context.subscriptions.push(
      context.secrets.onDidChange((change) => {
        if (isAccountSessionKey(change.key)) void settleProjectOwner('verify');
      }),
    );
  };
  void settleProjectOwner('start');
  const projectDetailHost = {
    webOrigin: getCloudWebOrigin(),
    workspaceState: context.workspaceState,
    onChanged: () => {
      projectsTreeProvider.refresh();
      sidebarProvider.pushActiveProject();
      void settleProjectOwner('bind');
    },
    // A project applied while chats run as another account is kept but paused: say so, with the
    // two ways out, instead of claiming turns use it (VSCODE-MISMATCH-PROJECT-RIDES-01).
    pausedReason: async (applied: ActiveCloudProject) =>
      pausedProjectReason(
        applied.name,
        (await resolveTurnAccountContext(context.workspaceState, context.secrets, cliCapabilities))
          .withheldFor,
      ),
    explainIfPaused: async (applied: ActiveCloudProject) => {
      const turn = await resolveTurnAccountContext(
        context.workspaceState,
        context.secrets,
        cliCapabilities,
      );
      const reason = pausedProjectReason(applied.name, turn.withheldFor);
      if (reason === undefined) return false;
      const message = `${PRODUCT_NAMES.code}: ${reason}`;
      const accounts = turn.withheldFor?.accounts;
      if (accounts === undefined) void vscode.window.showWarningMessage(message);
      else presentAccountChoice(context.secrets, cliCapabilities, accounts, message);
      return true;
    },
  };
  /** Asks before a signed-out person is sent to sign in, as personalization and the marketplace do. */
  const offerSignInFor = async (what: 'projects' | 'artifacts'): Promise<void> => {
    const choice = await vscode.window.showInformationMessage(
      `${PRODUCT_NAMES.code}: ${what} belong to your AGI Cloud account. Sign in to use them.`,
      'Sign in',
    );
    if (choice === 'Sign in') await vscode.commands.executeCommand('agi-workforce.signIn');
  };
  const withProjectsWorkspace = async (
    act: (workspace: ProjectsWorkspace) => Promise<void>,
  ): Promise<void> => {
    const resolution = await resolveProjectsWorkspace(context.secrets);
    if (resolution.status === 'signed-out') {
      await offerSignInFor('projects');
      return;
    }
    await act(resolution.workspace);
  };
  const withArtifactsWorkspace = async (
    act: (workspace: ArtifactsWorkspace) => Promise<void>,
  ): Promise<void> => {
    const resolution = await resolveArtifactsWorkspace(context.secrets);
    if (resolution.status === 'signed-out') {
      await offerSignInFor('artifacts');
      return;
    }
    await act(resolution.workspace);
  };
  const withArtifactFromId = async (
    artifactId: unknown,
    act: (workspace: ArtifactsWorkspace, artifact: ManagedCloudArtifactIndexEntry) => Promise<void>,
  ): Promise<void> => {
    if (typeof artifactId !== 'string' || artifactId === '') return;
    await withArtifactsWorkspace(async (workspace) => {
      let artifact: ManagedCloudArtifactIndexEntry | undefined;
      try {
        const artifacts = await workspace.index.listArtifacts();
        artifact = artifacts.find((entry) => entry.id === artifactId);
      } catch (error) {
        void vscode.window.showErrorMessage(
          `${PRODUCT_NAMES.code}: the artifact index could not be read, ${describeArtifactFailure(error)}`,
        );
        return;
      }
      if (artifact === undefined) {
        void vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: this artifact is no longer in your account index.`,
        );
        return;
      }
      await act(workspace, artifact);
    });
  };
  /**
   * Both session commands take a tree item, and no tree view is registered, so
   * the command palette was their only entry point and reached them with no
   * argument. Archiving threw on the missing title; forking would have done the
   * same. Asked for here instead, which also makes the palette the working
   * surface it already appeared to be.
   */
  const pickDeveloperSession = async (placeHolder: string) => {
    const threads = (await conversationTreeProvider.getThreads()).filter(
      (thread) => !isCloudThread(thread),
    );
    if (threads.length === 0) {
      vscode.window.showInformationMessage(
        `${PRODUCT_NAMES.code}: No developer sessions in this window.`,
      );
      return undefined;
    }
    const picked = await vscode.window.showQuickPick(
      threads.map((thread) => ({ label: thread.title, description: thread.id, thread })),
      { placeHolder, ignoreFocusOut: true },
    );
    return picked?.thread;
  };
  const pickMemoryFact = async (placeHolder: string): Promise<MemoryFact | undefined> => {
    const store = getAccountMemoryStore();
    if (store === undefined) {
      vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: memory is not ready yet.`);
      return undefined;
    }
    const { status, facts, detail } = await store.refresh();
    if (status === 'signed-out') {
      const choice = await vscode.window.showInformationMessage(
        'Sign in to AGI Cloud to change the memory your account shares across clients.',
        'Sign in',
      );
      if (choice === 'Sign in') await vscode.commands.executeCommand('agi-workforce.signIn');
      return undefined;
    }
    if (facts.length === 0) {
      if (status === 'unreachable') {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: ${t('memory.notRead', { reason: detail ?? '' })}.`,
        );
      } else {
        vscode.window.showInformationMessage(`${PRODUCT_NAMES.code}: no memories are saved yet.`);
      }
      return undefined;
    }
    const picked = await vscode.window.showQuickPick(
      facts.map((fact) => ({ label: fact.text.slice(0, 120), fact })),
      { placeHolder, ignoreFocusOut: true },
    );
    return picked?.fact;
  };
  const revealFirstPartyChat = async (): Promise<void> => {
    try {
      await vscode.commands.executeCommand('agi-workforce.sidebar.focus');
    } finally {
      sidebarProvider.reveal();
    }
  };
  /**
   * A locked row leads to the thing that would unlock it, never to a turn that
   * fails: the picker already said what is missing, this does it.
   */
  const offerModelUnlock = async (modelLabel: string, lock: ModelLock): Promise<void> => {
    const action = modelLockHeading(lock);
    const choice = await vscode.window.showInformationMessage(
      modelLockReason(modelLabel, lock),
      action,
      'Cancel',
    );
    if (choice !== action) return;
    if (lock.kind === 'sign-in') {
      await vscode.commands.executeCommand('agi-workforce.signIn');
      return;
    }
    if (lock.kind === 'upgrade') {
      await vscode.env.openExternal(vscode.Uri.parse(upgradeUrl()));
      return;
    }
    await vscode.commands.executeCommand('agi-workforce.openAgentConfig');
  };

  const prefillFirstPartyReference = async (target: vscode.Uri): Promise<void> => {
    const validated = await validateWorkspaceContextFile(target);
    if (!validated.ok) {
      vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: ${validated.message}`);
      return;
    }
    const draft = buildSidebarReferenceDraft(validated.uri);
    sidebarProvider.prefillComposer(draft.text, [draft.reference]);
    await revealFirstPartyChat();
  };

  const sendSelectionToNewSession = async (): Promise<void> => {
    const editor = vscode.window.activeTextEditor;
    if (editor === undefined || editor.selection.isEmpty) {
      vscode.window.showWarningMessage(
        `${PRODUCT_NAMES.code}: select the code you want the new chat to start from.`,
      );
      return;
    }
    if (sidebarProvider.chatTurnInFlight()) {
      const choice = await vscode.window.showWarningMessage(
        'Start a new chat with this selection?',
        {
          modal: true,
          detail: 'The reply still being written will stop and will not be recoverable.',
        },
        'Start new chat',
      );
      if (choice !== 'Start new chat') return;
    }
    const draft = buildSidebarReferenceDraft(editor.document.uri);
    sidebarProvider.resetConversation();
    sidebarProvider.prefillComposer(draft.text, [draft.reference]);
    await revealFirstPartyChat();
  };

  context.subscriptions.push(
    register('agi-workforce.sendSelectionToNewSession', sendSelectionToNewSession),
    register('agi-workforce.toggleFocusView', async () => {
      await Config.update(context, { key: 'chat.focusView', value: !Config.focusView() });
    }),
    register('agi-workforce.openSettings', (section?: unknown) => {
      SettingsPanel.createOrShow(
        context,
        section,
        async () => {
          const presence = await resolveAccountPresence(context.secrets, cliCapabilities);
          return presence.source === 'cli';
        },
        { adapter: cliCapabilities, mcpServerDetails },
      );
    }),
    register('agi-workforce.openAgentConfig', async () => {
      try {
        const configPath = await openAgentConfig();
        const action = await vscode.window.showInformationMessage(
          `${PRODUCT_NAMES.code}: Opened ${configPath}. Restart the local runtime after changing this file.`,
          'Restart local runtime',
        );
        if (action === 'Restart local runtime') {
          await vscode.commands.executeCommand('agi-workforce.restartLocalRuntime');
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'The agent configuration could not be opened.';
        vscode.window.showErrorMessage(`${PRODUCT_NAMES.code}: ${message}`);
      }
    }),
    register('agi-workforce.restartLocalRuntime', async () => {
      try {
        const result = await restartOnRequest(localRuntimes);
        if (result === undefined) return { ok: false as const, error: 'cancelled' };
        conversationTreeProvider.refresh();
        const message =
          result.restartedWorkspaces === 0
            ? t('runtime.reloaded')
            : tPlural('runtime.restarted', result.restartedWorkspaces);
        vscode.window.showInformationMessage(message);
        return { ok: true as const, restartedWorkspaces: result.restartedWorkspaces };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        vscode.window.showErrorMessage(
          `${PRODUCT_NAMES.code}: Local runtime restart failed, ${message}`,
        );
        return { ok: false as const, error: message };
      } finally {
        sidebarProvider.refreshRuntimeStatus();
        ChatEditorPanel.refreshRuntimeStatus();
      }
    }),

    register('agi-workforce.checkCli', async () => {
      const environment = describeRemoteEnvironment(vscode.env.remoteName);
      const result = await probeResolvedCli(resolveConfiguredCli(), runCliVersion);
      const message = cliProbeMessage(result, environment);
      if (result.ok) vscode.window.showInformationMessage(message);
      else vscode.window.showErrorMessage(message);
      return { ...result, environment: environment.kind };
    }),

    register('agi-workforce.installCli', async () => {
      if (!(await installCli())) return { ok: false as const };
      const environment = describeRemoteEnvironment(vscode.env.remoteName);
      const result = await probeResolvedCli(resolveConfiguredCli(), runCliVersion);
      if (!result.ok) {
        vscode.window.showErrorMessage(cliProbeMessage(result, environment));
        return { ok: false as const };
      }
      try {
        await applyRuntimeChange(localRuntimes, 'wait');
        vscode.window.showInformationMessage(cliProbeMessage(result, environment));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        vscode.window.showErrorMessage(
          `${PRODUCT_NAMES.code}: The AGI CLI is installed, but the local runtime did not restart, ${message}`,
        );
      } finally {
        conversationTreeProvider.refresh();
        sidebarProvider.refreshRuntimeStatus();
        ChatEditorPanel.refreshRuntimeStatus();
      }
      return { ok: true as const, version: result.version };
    }),

    register('agi-workforce.addToContext', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (target === undefined) {
        vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: No file to add to context.`);
        return;
      }
      const result = await validateWorkspaceContextFile(target);
      if (!result.ok) {
        vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: ${result.message}`);
        return;
      }
      contextPanelProvider.addFile(result.uri);
    }),

    register('agi-workforce.removeFromContext', (item?: vscode.Uri | ContextItem) => {
      const target = contextCommandTarget(item) ?? vscode.window.activeTextEditor?.document.uri;
      if (target === undefined) {
        vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: No file to remove from context.`);
        return;
      }
      contextPanelProvider.removeFile(target);
    }),

    register('agi-workforce.clearContext', () => {
      contextPanelProvider.clearAll();
      vscode.window.setStatusBarMessage(
        `$(clear-all) ${PRODUCT_NAMES.code}: cleared the context attached to the next prompt.`,
        3000,
      );
    }),

    register('agi-workforce.refreshContext', () => {
      contextPanelProvider.refreshAutoContext();
    }),

    register('agi-workforce.mentionFileInChat', async (item?: vscode.Uri | ContextItem) => {
      const target = contextCommandTarget(item) ?? vscode.window.activeTextEditor?.document.uri;
      if (target === undefined) {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: No file selected to mention in chat.`,
        );
        return;
      }
      await prefillFirstPartyReference(target);
    }),

    register('agi-workforce.acceptDiff', async (sessionId?: unknown) => {
      const id = proposalArgument(sessionId);
      if (id !== undefined) {
        await diffDecorationProvider.acceptDiff(id);
        return;
      }
      if (!(await diffDecorationProvider.acceptCurrentDiff())) {
        warnNoDiffUnderCursor('accept');
      }
    }),
    register('agi-workforce.rejectDiff', (sessionId?: unknown) => {
      const id = proposalArgument(sessionId);
      if (id !== undefined) {
        diffDecorationProvider.rejectDiff(id);
        return;
      }
      diffDecorationProvider.rejectCurrentDiff();
    }),
    register('agi-workforce.showProposedChange', (sessionId?: unknown) => {
      if (!diffDecorationProvider.showComparison(linkArgument(sessionId))) {
        void vscode.window.showWarningMessage(
          t('editorChange.noneAtCursor', { product: PRODUCT_NAMES.code }),
        );
      }
    }),
    register('agi-workforce.allowProposedChange', (uri?: unknown) => {
      answerWaitingChange(uri, 'once');
    }),
    register('agi-workforce.denyProposedChange', (uri?: unknown) => {
      answerWaitingChange(uri, 'deny');
    }),
    register('agi-workforce.keepAgentEdit', (blockId?: unknown) => {
      agentEditMarks.keep(linkArgument(blockId));
    }),
    register('agi-workforce.undoAgentEdit', async (blockId?: unknown) => {
      await agentEditMarks.undo(linkArgument(blockId));
    }),
    register('agi-workforce.keepAllAgentEdits', (uri?: unknown) => {
      agentEditMarks.keepAll(uri instanceof vscode.Uri ? uri : undefined);
    }),
    register('agi-workforce.undoAllAgentEdits', async (uri?: unknown) => {
      await agentEditMarks.undoAll(uri instanceof vscode.Uri ? uri : undefined);
    }),
    register('agi-workforce.compareAgentEdit', async (blockId?: unknown) => {
      await agentEditMarks.compare(linkArgument(blockId));
    }),
    register('agi-workforce.nextChange', async () => {
      await goToEditorChange('next', diffDecorationProvider, agentEditMarks);
    }),
    register('agi-workforce.previousChange', async () => {
      await goToEditorChange('previous', diffDecorationProvider, agentEditMarks);
    }),
    register('agi-workforce.acceptAllDiffs', async (uri?: unknown) => {
      const target = resolveDiffFileTarget(uri);
      if (target === undefined) return;
      const sessions = diffDecorationProvider.sessionsForUri(target);
      if (!(await confirmDiffBulkAction(sessions, 'accept'))) return;
      await diffDecorationProvider.acceptAll(target);
    }),
    register('agi-workforce.rejectAllDiffs', async (uri?: unknown) => {
      const target = resolveDiffFileTarget(uri);
      if (target === undefined) return;
      const sessions = diffDecorationProvider.sessionsForUri(target);
      if (!(await confirmDiffBulkAction(sessions, 'reject'))) return;
      diffDecorationProvider.rejectAll(target);
      announceRejected(diffDecorationProvider, sessions);
    }),
    register('agi-workforce.acceptCurrentDiff', async () => {
      if (!(await diffDecorationProvider.acceptCurrentDiff())) {
        warnNoDiffUnderCursor('accept');
      }
    }),
    register('agi-workforce.rejectCurrentDiff', () => {
      if (!diffDecorationProvider.rejectCurrentDiff()) {
        warnNoDiffUnderCursor('dismiss');
      }
    }),
    register('agi-workforce.acceptAllDiffsGlobal', async () => {
      const sessions = diffDecorationProvider.allSessions();
      if (!(await confirmDiffBulkAction(sessions, 'accept'))) return;
      await diffDecorationProvider.acceptAllGlobal();
    }),
    register('agi-workforce.rejectAllDiffsGlobal', async () => {
      const sessions = diffDecorationProvider.allSessions();
      if (!(await confirmDiffBulkAction(sessions, 'reject'))) return;
      diffDecorationProvider.rejectAllGlobal();
      announceRejected(diffDecorationProvider, sessions);
    }),
    register('agi-workforce.acceptBatch', async (batchId?: unknown) => {
      const id = resolveDiffBatchId(batchId);
      if (id === undefined) return;
      const sessions = diffDecorationProvider.sessionsForBatch(id);
      if (!(await confirmDiffBulkAction(sessions, 'accept'))) return;
      await diffDecorationProvider.acceptBatch(id);
    }),
    register('agi-workforce.rejectBatch', async (batchId?: unknown) => {
      const id = resolveDiffBatchId(batchId);
      if (id === undefined) return;
      const sessions = diffDecorationProvider.sessionsForBatch(id);
      if (!(await confirmDiffBulkAction(sessions, 'reject'))) return;
      diffDecorationProvider.rejectBatch(id);
      announceRejected(diffDecorationProvider, sessions);
    }),
    register('agi-workforce.restoreRejectedDiffs', () => {
      const restored = diffDecorationProvider.restoreRejected();
      if (restored.length === 0) {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: there are no discarded changes left to restore in this session.`,
        );
        return;
      }
      vscode.window.showInformationMessage(describeDiffScope(restored, 'restored'));
    }),
    register('agi-workforce.chat', async () => {
      if (Config.useTerminal()) {
        await openAgiInTheTerminal(sidebarProvider);
        return;
      }
      if (Config.chatLocation() === 'editor') {
        ChatEditorPanel.revealMostRecentOrCreate(
          context.extensionUri,
          context.secrets,
          context,
          localRuntimes,
          conversationTreeProvider,
          diffDecorationProvider,
        );
        return;
      }
      await revealFirstPartyChat();
    }),

    register('agi-workforce.openChatInEditor', () => {
      ChatEditorPanel.createNew(
        context.extensionUri,
        context.secrets,
        context,
        localRuntimes,
        conversationTreeProvider,
        diffDecorationProvider,
      );
    }),

    register('agi-workforce.agentMode', async () => {
      await vscode.commands.executeCommand('agi-workforce.setAgentMode');
    }),

    register('agi-workforce.explain', async (targetRange?: unknown) => {
      await runEditorUtility(buildExplainSelectionPrompt(rangeArgument(targetRange)));
    }),

    register('agi-workforce.fix', async (targetRange?: unknown) => {
      await runInlineCommand(context, 'fix', rangeArgument(targetRange));
    }),

    register('agi-workforce.refactor', async (targetRange?: unknown) => {
      await runInlineCommand(context, 'refactor', rangeArgument(targetRange));
    }),

    register('agi-workforce.generateTests', async (targetRange?: unknown) => {
      await runInlineCommand(context, 'tests', rangeArgument(targetRange));
    }),

    register('agi-workforce.docs', async (targetRange?: unknown) => {
      await runInlineCommand(context, 'docs', rangeArgument(targetRange));
    }),

    register('agi-workforce.reviewChanges', async (scope?: unknown) => {
      await reviewChanges(scope);
    }),

    register('agi-workforce.codeReview', async (requestedEffort?: unknown) => {
      const editor = vscode.window.activeTextEditor;
      if (editor === undefined) {
        // With no file open there is no selection to review; offer the local changes instead.
        await reviewChanges(undefined);
        return;
      }
      const effort = resolveReviewEffort(requestedEffort, Config.agentEffort());

      const failure = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `${PRODUCT_NAMES.code}: Running Code Review…`,
          cancellable: true,
        },
        async (_progress, progressToken): Promise<unknown> => {
          const cancelSource = new vscode.CancellationTokenSource();
          progressToken.onCancellationRequested(() => cancelSource.cancel());

          try {
            const result = await diagnosticsProvider.reviewCode(
              editor,
              context.secrets,
              cancelSource.token,
              effort,
            );
            cancelSource.dispose();

            if (result.status === 'not-reviewed') {
              vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: ${result.reason}`);
              return undefined;
            }

            if (result.diagnosticCount === 0) {
              vscode.window.showInformationMessage(t('review.noIssues'));
            } else {
              vscode.window.showInformationMessage(
                tPlural('review.issuesFound', result.diagnosticCount),
              );
            }
            return undefined;
          } catch (err) {
            cancelSource.dispose();
            return err;
          }
        },
      );

      if (failure === undefined) return;
      if (classifyCloudUtilityFailure(failure) === 'cancelled') return;
      await showCloudUtilityErrorActions(failure, {
        title: `${PRODUCT_NAMES.code}: Code review failed`,
        retry: () => vscode.commands.executeCommand('agi-workforce.codeReview', effort),
        secrets: context.secrets,
      });
    }),

    register('agi-workforce.signIn', async () => {
      const ok = await signInPreferringCli(context.secrets, cliCapabilities);
      if (ok) {
        // A project applied under whichever account was here before is not this
        // account's choice, and its instructions must not ride into this one's turns.
        await clearActiveProject(context.workspaceState);
        projectsTreeProvider.refresh();
        sidebarProvider.pushActiveProject();
        artifactContentProvider.clear();
        artifactsTreeProvider.refresh();
        await clearAccountTierCache(context);
        await refreshAccountTierCache(context);
        sidebarProvider.refreshAccountPresentation();
        ChatEditorPanel.refreshAccountPresentation();
      }
    }),

    register('agi-workforce.openUpgrade', async () => {
      await vscode.env.openExternal(vscode.Uri.parse(upgradeUrl()));
    }),

    register('agi-workforce.openReferrals', async () => {
      await vscode.env.openExternal(
        vscode.Uri.parse(`${getCloudWebOrigin()}/settings/referrals?from=vscode-extension`),
      );
    }),

    register('agi-workforce.signOut', async () => {
      await signOutOfAgiCloud(context.secrets);
      const cliSignOut = await cliCapabilities.logout();
      // The editor signed out either way; say when the CLI may still hold its own session
      // (VSCODE-SIGNOUT-CLI-FAILURE-FEEDBACK-01).
      if (cliSignOut.status === 'failed') {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: The AGI CLI on this machine is still signed in: ${cliSignOut.reason}`,
        );
      } else if (cliSignOut.status !== 'ok') {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: The AGI CLI could not be reached, so it may still be signed in. Run \`agi logout\` in a terminal to sign it out.`,
        );
      }
      await clearAccountTierCache(context);
      await getAccountMemoryStore()?.forgetLocalCache();
      // The applied project is the signed-out account's: its instructions would
      // ride into the next account's Local or own-key turns.
      await clearActiveProject(context.workspaceState);
      projectsTreeProvider.refresh();
      sidebarProvider.pushActiveProject();
      artifactContentProvider.clear();
      artifactsTreeProvider.refresh();
      sidebarProvider.refreshAccountPresentation();
      ChatEditorPanel.refreshAccountPresentation();
    }),

    register('agi-workforce.setApiKey', async () => {
      const existing = await getApiKey(context.secrets);
      const placeholder = existing !== undefined ? '(already set, enter new key to replace)' : '';

      const apiKey = await vscode.window.showInputBox({
        title: `${PRODUCT_NAMES.code}, Set API Key`,
        prompt: `Enter your ${PRODUCT_BRAND} API key. It will be stored in VS Code SecretStorage (encrypted).`,
        placeHolder: placeholder !== '' ? placeholder : 'sk_live_…',
        password: true,
        ignoreFocusOut: true,
        validateInput: (value) => {
          if (value.trim() === '') return 'API key cannot be empty.';
          return undefined;
        },
      });

      if (apiKey === undefined || apiKey.trim() === '') return;

      await setApiKey(context.secrets, apiKey.trim());
      sidebarProvider.pushUsageMeter();

      vscode.window
        .showInformationMessage(`${PRODUCT_BRAND} API key saved.`, 'Open Chat')
        .then((choice) => {
          if (choice === 'Open Chat') {
            vscode.commands.executeCommand('agi-workforce.chat');
          }
        });
    }),

    register('agi-workforce.clearApiKey', async () => {
      const choice = await vscode.window.showWarningMessage(
        `Clear the stored ${PRODUCT_BRAND} API key?`,
        { modal: true },
        'Clear',
      );
      if (choice === 'Clear') {
        await clearApiKey(context.secrets);
        sidebarProvider.pushUsageMeter();
        vscode.window.showInformationMessage(`${PRODUCT_BRAND} API key cleared.`);
      }
    }),

    register('agi-workforce.selectModel', async (options?: unknown) => {
      const currentModel = normalizeConfiguredModelId(sidebarProvider.activeModel());

      const pickerTier = await resolveTier(context);
      const route = sidebarProvider.activeRoute();
      const refresh =
        typeof options === 'object' &&
        options !== null &&
        (options as { refresh?: unknown }).refresh === true;
      const { hostModels, localModels } = await readRuntimeModels(localRuntimes, refresh);
      const catalogItems = buildReachabilityQuickPickItems({
        items: buildGroupedQuickPickItems(pickerTier, route, hostRunnableOffPlan(hostModels)),
        ...(hostModels === undefined ? {} : { hostModels }),
        ...(route?.trustMode === undefined ? {} : { privacyMode: route.trustMode }),
      });
      const allItems: ReachableQuickPickItem[] = withOnDeviceModels(catalogItems, localModels).map(
        (item) => ({
          ...item,
          picked: item.modelId !== undefined && item.modelId === currentModel,
        }),
      );

      const picked = await vscode.window.showQuickPick(allItems, {
        title: `${PRODUCT_NAMES.code}, Select Model`,
        placeHolder: `Current: ${modelDisplayLabel(currentModel)}`,
        matchOnDescription: true,
      });

      if (picked === undefined || picked.modelId === undefined) return;

      if (picked.unreachable !== undefined) {
        await runUnreachableOffer(picked.unreachable);
        return;
      }
      if (picked.refusedBoundary !== undefined) {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: this chat keeps its work inside one trust boundary, so it cannot switch to that model. Start a new chat to change where the work goes.`,
        );
        return;
      }

      const tier = await resolveTier(context);
      if (picked.lock !== undefined) {
        await offerModelUnlock(modelDisplayLabel(picked.modelId), picked.lock);
        return;
      }
      const guardResult = guardProviderSwitch(currentModel, picked.modelId, tier);
      if (guardResult === 'upgrade-required') {
        const choice = await vscode.window.showInformationMessage(
          'This model switch requires an eligible AGI plan.',
          'Upgrade',
          'Cancel',
        );
        if (choice === 'Upgrade') {
          await vscode.env.openExternal(vscode.Uri.parse(upgradeUrl()));
        }
        return;
      }

      const losses = describeModelSwitchLosses(currentModel, picked.modelId);
      if (losses.length > 0) {
        const choice = await vscode.window.showWarningMessage(
          `Switch to ${modelDisplayLabel(picked.modelId)}?`,
          {
            modal: true,
            detail: `Unlike ${modelDisplayLabel(currentModel)}, it ${losses.join('; it ')}.`,
          },
          SWITCH_MODEL_ANYWAY,
        );
        if (choice !== SWITCH_MODEL_ANYWAY) return;
      }

      const scope = await sidebarProvider.selectModel(picked.modelId);

      vscode.window.showInformationMessage(
        scope === 'conversation'
          ? `${PRODUCT_NAMES.code}: this chat now uses ${modelDisplayLabel(picked.modelId)}. New chats still start with ${modelDisplayLabel(normalizeConfiguredModelId(Config.model()))}.`
          : `${PRODUCT_NAMES.code}: new chats now use ${modelDisplayLabel(picked.modelId)}.`,
      );
    }),

    register('agi-workforce.showCheckpoints', () =>
      (focusedChat() ?? ChatEditorPanel.activePanel() ?? sidebarProvider).showCheckpoints(),
    ),
    register('agi-workforce.compactConversation', () => chatTarget().compactConversation()),
    register('agi-workforce.showSessionStatus', () => chatTarget().showSessionStatus()),
    register('agi-workforce.exportConversation', () => chatTarget().exportConversation()),
    register('agi-workforce.revisePlanFromDocument', () =>
      sidebarProvider.revisePlanFromDocument(),
    ),
    register('agi-workforce.addTerminalOutputToChat', () => sidebarProvider.attachTerminalOutput()),

    register('agi-workforce.openConversation', async (idOrItem?: string | ConversationTreeItem) => {
      const id =
        typeof idOrItem === 'string'
          ? idOrItem
          : (idOrItem?.thread ?? (await pickDeveloperSession('Open which session?')))?.id;
      if (id === undefined) return;
      await revealFirstPartyChat();
      await sidebarProvider.resumeConversation(id);
    }),

    register('agi-workforce.deleteConversation', async (item?: ConversationTreeItem) => {
      const thread = item?.thread ?? (await pickDeveloperSession('Archive which session?'));
      if (thread === undefined) return;
      const choice = await vscode.window.showWarningMessage(
        `Archive developer session "${thread.title}"?`,
        { modal: true },
        'Archive',
      );
      if (choice === 'Archive') {
        try {
          const archived = await conversationTreeProvider.archiveThread(thread.id);
          if (!archived) {
            void vscode.window.showWarningMessage(
              `${PRODUCT_NAMES.code}: Developer session not found.`,
            );
          }
        } catch (error) {
          void vscode.window.showWarningMessage(
            error instanceof Error ? error.message : 'Could not archive the conversation.',
          );
        }
      }
    }),

    register('agi-workforce.permanentlyDeleteConversation', async (item?: ConversationTreeItem) => {
      const thread =
        item?.thread ?? (await pickDeveloperSession('Permanently delete which session?'));
      if (thread === undefined) return;
      const choice = await vscode.window.showWarningMessage(
        `Permanently delete developer session "${thread.title}"?`,
        {
          modal: true,
          detail:
            'Its transcript and the approvals and file changes recorded with it are removed from this machine for every AGI surface. This cannot be undone. Archive the session instead to keep it.',
        },
        'Delete Permanently',
      );
      if (choice !== 'Delete Permanently') return;
      try {
        const deleted = await conversationTreeProvider.deleteThread(thread.id);
        if (!deleted) {
          vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: Developer session not found.`);
        }
      } catch (error) {
        vscode.window.showErrorMessage(
          `${PRODUCT_NAMES.code}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }),

    register('agi-workforce.forkConversation', async (item?: ConversationTreeItem) => {
      const requestingChat = focusedChat();
      const thread = item?.thread ?? (await pickDeveloperSession('Fork which session?'));
      if (thread === undefined) return;
      const title = await vscode.window.showInputBox({
        prompt: 'Name for the forked session',
        value: `${thread.title} (fork)`,
        ignoreFocusOut: true,
      });
      if (title === undefined) return;
      const forkedId = await conversationTreeProvider.forkThread(
        thread.id,
        title.trim() === '' ? undefined : title.trim(),
      );
      if (forkedId === null) {
        vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: Developer session not found.`);
        return;
      }
      await carryChatMode(context, thread.id, forkedId);
      if (requestingChat !== undefined && requestingChat !== sidebarProvider) {
        await requestingChat.resumeConversation(forkedId);
        return;
      }
      await revealFirstPartyChat();
      await sidebarProvider.resumeConversation(forkedId);
    }),

    register('agi-workforce.refreshConversations', () => {
      conversationTreeProvider.refresh();
    }),

    register('agi-workforce.continueCliSession', async (argument: unknown) => {
      await continueCliSessionHere(
        localRuntimes,
        acceptedHandoffs,
        async (id) => {
          await revealFirstPartyChat();
          await sidebarProvider.resumeConversation(id);
        },
        typeof argument === 'string' && argument !== '' ? argument : undefined,
      );
    }),

    register('agi-workforce.continueInTerminal', async () => {
      await continueThisSessionInTheTerminal(sidebarProvider);
    }),

    register('agi-workforce.showSessionsHistory', () =>
      showSessionsHistory(conversationTreeProvider),
    ),

    register(SHOW_ARCHIVED_SESSIONS_COMMAND, () => showArchivedSessions(conversationTreeProvider)),

    register('agi-workforce.exportDiagnostics', async () => {
      const token = await getAccountToken(context.secrets);
      if (!token) {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: sign in first. Diagnostics are redacted on the server, so nothing is exported while you are signed out.`,
        );
        return;
      }

      try {
        const result = await exportVsCodeDiagnostics({
          token,
          baseUrl: getCloudWebOrigin(),
          environment: {
            extensionVersion: getExtensionVersion(),
            hostName: vscode.env.appName,
            hostVersion: vscode.version,
            language: vscode.env.language,
            osPlatform: process.platform,
          },
        });
        const target = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file(result.filename),
          filters: { JSON: ['json'] },
        });
        if (!target) return;
        await vscode.workspace.fs.writeFile(
          target,
          Buffer.from(JSON.stringify(result.diagnostics, null, 2), 'utf8'),
        );
        vscode.window.showInformationMessage(`${PRODUCT_NAMES.code}: ${result.summary}`);
      } catch (cause) {
        vscode.window.showErrorMessage(
          `${PRODUCT_NAMES.code}: ${cause instanceof Error ? cause.message : 'Diagnostics export failed.'}`,
        );
      }
    }),

    register('agi-workforce.sendFeedback', async () => {
      const FEEDBACK_TYPES: vscode.QuickPickItem[] = [
        {
          label: '$(bug) Report a Bug',
          description: 'Something is broken or not working as expected',
        },
        {
          label: '$(lightbulb) Feature Request',
          description: 'Suggest a new feature or improvement',
        },
        { label: '$(comment) General Feedback', description: 'Share thoughts about the extension' },
      ];

      const picked = await vscode.window.showQuickPick(FEEDBACK_TYPES, {
        title: `${PRODUCT_NAMES.code}, Send Feedback`,
        placeHolder: 'What kind of feedback?',
      });

      if (picked === undefined) return;

      const feedbackText = await vscode.window.showInputBox({
        title: `${PRODUCT_NAMES.code}, Send Feedback`,
        prompt: `${picked.label.replace(/\$\([^)]+\)\s*/, '')}: Describe your feedback`,
        placeHolder: 'Your feedback here…',
        ignoreFocusOut: true,
        validateInput: (v) => (v.trim() === '' ? 'Feedback cannot be empty.' : undefined),
      });

      if (feedbackText === undefined) return;

      const feedbackType: FeedbackKind = picked.label.includes('Bug')
        ? 'bug'
        : picked.label.includes('Feature')
          ? 'feature'
          : 'general';

      const outcome = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `${PRODUCT_NAMES.code}: sending feedback`,
        },
        () => submitFeedback(context.secrets, feedbackType, feedbackText),
      );
      if (outcome.status === 'sent') {
        void vscode.window.showInformationMessage(
          `${PRODUCT_NAMES.code}: thanks, your feedback reached the team.`,
        );
        return;
      }
      if (outcome.status === 'signed-out') {
        const choice = await vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: sign in to AGI Cloud to send feedback from VS Code.`,
          'Sign in',
        );
        if (choice === 'Sign in') await vscode.commands.executeCommand('agi-workforce.signIn');
        return;
      }
      void vscode.window.showErrorMessage(
        `${PRODUCT_NAMES.code}: your feedback was not sent, ${outcome.reason}. Try again in a moment.`,
      );
    }),

    register('agi.git.status', async () => {
      if (!vscode.workspace.isTrusted) {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: git is disabled in untrusted workspaces. Trust the workspace to run git.`,
        );
        return;
      }
      const folder = await getActiveWorkspaceFolder();
      if (!folder) {
        vscode.window.showErrorMessage('No workspace open');
        return;
      }
      await runGitToOutputChannel(['status'], folder.uri.fsPath, 'git status');
    }),

    register('agi.git.diff', async () => {
      if (!vscode.workspace.isTrusted) {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: git is disabled in untrusted workspaces. Trust the workspace to run git.`,
        );
        return;
      }
      const folder = await getActiveWorkspaceFolder();
      if (!folder) {
        vscode.window.showErrorMessage('No workspace open');
        return;
      }
      await runGitToOutputChannel(['diff'], folder.uri.fsPath, 'git diff');
    }),

    register('agi.git.commit', async () => {
      if (!vscode.workspace.isTrusted) {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: git is disabled in untrusted workspaces. Trust the workspace to commit.`,
        );
        return;
      }
      const folder = await getActiveWorkspaceFolder();
      if (!folder) {
        vscode.window.showErrorMessage(
          `${PRODUCT_NAMES.code}: open a workspace folder before committing, there is no repository to commit to.`,
        );
        return;
      }
      // Every tracked change goes in, so name the files before asking for a message
      // (VSCODE-GIT-COMMIT-SCOPE-CONFIRMATION-01).
      const files = await trackedChangesToCommit(folder.uri.fsPath);
      if (files === undefined) {
        vscode.window.showErrorMessage(
          `${PRODUCT_NAMES.code}: git could not list the changes in this folder, so nothing was committed.`,
        );
        return;
      }
      if (files.length === 0) {
        vscode.window.showInformationMessage(
          `${PRODUCT_NAMES.code}: there are no changes to tracked files to commit.`,
        );
        return;
      }
      const shown = files.slice(0, 12).join('\n');
      const more = files.length > 12 ? `\n…and ${files.length - 12} more` : '';
      const confirm = `Commit ${files.length === 1 ? '1 file' : `${files.length} files`}`;
      const choice = await vscode.window.showWarningMessage(
        `Commit every change to tracked files in ${folder.name}?`,
        {
          modal: true,
          detail: `${shown}${more}\n\nUntracked files are left out. Use Source Control to choose files.`,
        },
        confirm,
      );
      if (choice !== confirm) return;
      const msg = await vscode.window.showInputBox({
        prompt: 'Commit message',
        placeHolder: 'feat: ...',
      });
      if (!msg) return;

      try {
        const gitExt = vscode.extensions.getExtension('vscode.git');
        if (gitExt !== undefined) {
          if (!gitExt.isActive) await gitExt.activate();
          const api = (
            gitExt.exports as {
              getAPI: (v: number) => {
                repositories: Array<{
                  rootUri: vscode.Uri;
                  add: (paths: string[]) => Promise<void>;
                  commit: (msg: string, opts?: { all?: boolean | 'tracked' }) => Promise<void>;
                }>;
              };
            }
          ).getAPI(1);
          const repo = api.repositories.find((r) => r.rootUri.fsPath === folder.uri.fsPath);
          if (repo !== undefined) {
            await repo.commit(msg, { all: 'tracked' });
            vscode.window.showInformationMessage(
              `${PRODUCT_NAMES.code}: committed "${msg.slice(0, 60)}"`,
            );
            return;
          }
        }
      } catch (err) {
        console.warn(
          `[${PRODUCT_NAMES.code}] git ext commit failed, falling back to execFile:`,
          err,
        );
      }

      if (!(await runGitToOutputChannel(['add', '-u'], folder.uri.fsPath, 'git add'))) return;
      if (!(await runGitToOutputChannel(['commit', '-m', msg], folder.uri.fsPath, 'git commit'))) {
        return;
      }
      vscode.window.showInformationMessage(
        `${PRODUCT_NAMES.code}: committed "${msg.slice(0, 60)}"`,
      );
    }),

    register('agi.test.run', async () => {
      if (!vscode.workspace.isTrusted) {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: test execution is disabled in untrusted workspaces. Trust the workspace to run tests.`,
        );
        return;
      }
      const folder = await getActiveWorkspaceFolder();
      if (!folder) {
        vscode.window.showErrorMessage('No workspace open');
        return;
      }
      const workspaceRoot = folder.uri.fsPath;

      let testCmd = 'npm test';
      if (fs.existsSync(path.join(workspaceRoot, 'package.json'))) {
        if (fs.existsSync(path.join(workspaceRoot, 'pnpm-lock.yaml'))) testCmd = 'pnpm test';
        if (fs.existsSync(path.join(workspaceRoot, 'yarn.lock'))) testCmd = 'yarn test';
      }
      if (fs.existsSync(path.join(workspaceRoot, 'Cargo.toml'))) testCmd = 'cargo test';
      if (
        fs.existsSync(path.join(workspaceRoot, 'pytest.ini')) ||
        fs.existsSync(path.join(workspaceRoot, 'pyproject.toml'))
      )
        testCmd = 'pytest';

      const terminal = vscode.window.createTerminal({ name: 'AGI Tests', cwd: folder.uri });
      terminal.show();
      terminal.sendText(testCmd);
    }),

    register('agi-workforce.newConversation', () => {
      const chat = focusedChat();
      if (chat !== undefined && chat !== sidebarProvider) {
        chat.resetConversation();
        return;
      }
      sidebarProvider.resetConversation();
      sidebarProvider.reveal();
    }),

    register('agi-workforce.modelDashboard', () => {
      ModelMetricsPanel.createOrShow(context.extensionUri, context);
    }),

    register(OPEN_PATH_REFERENCE_COMMAND, async (target?: unknown) => {
      await openPathReference(target);
    }),

    register('agi-workforce.openActionSheet', async () => {
      const checkpointChat = focusedChat() ?? ChatEditorPanel.activePanel() ?? sidebarProvider;
      const currentModel = normalizeConfiguredModelId(sidebarProvider.activeModel());
      const currentMode = modeTarget().sessionAgentMode();
      const currentEffort = Config.agentEffort();

      type ActionSheetAction =
        | 'attach-file'
        | 'mention-file-project'
        | 'clear'
        | 'history'
        | 'checkpoints'
        | 'switch-model'
        | 'effort'
        | 'mode'
        | 'account';
      type ActionSheetItem = vscode.QuickPickItem & { action?: ActionSheetAction };
      const allItems: ActionSheetItem[] = [
        { label: 'Context', kind: vscode.QuickPickItemKind.Separator },
        {
          label: '$(file-add) Attach file',
          description: 'Add a workspace file to conversation context',
          action: 'attach-file',
        },
        {
          label: '$(mention) Mention file from project',
          description: 'Open file picker and insert mention into @agi chat',
          action: 'mention-file-project',
        },
        {
          label: '$(trash) Clear conversation',
          description: 'Start a fresh conversation',
          action: 'clear',
        },
        {
          label: '$(history) Chat history',
          description: 'Reopen an earlier chat in this workspace',
          action: 'history',
        },
        ...((await checkpointChat.checkpointsAvailable())
          ? [
              {
                label: '$(debug-step-back) Checkpoints',
                description: 'Rewind this session’s code or conversation to an earlier prompt',
                action: 'checkpoints' as const,
              },
            ]
          : []),
        { label: 'Model', kind: vscode.QuickPickItemKind.Separator },
        {
          label: '$(symbol-color) Switch model…',
          description: `Current: ${modelDisplayLabel(currentModel)}`,
          action: 'switch-model',
        },
        {
          label: `$(brain) Effort: ${EFFORT_LABEL[currentEffort]}`,
          description: `Set reasoning effort (${DEVELOPER_REASONING_EFFORTS.map(
            (effort) => EFFORT_LABEL[effort],
          ).join(' / ')})`,
          action: 'effort',
        },
        {
          label: `$(robot) Mode: ${modeLabel(currentMode, modeTarget().editsAutomatically())}`,
          description: 'Set agent operating mode',
          action: 'mode',
        },
        {
          label: '$(account) Account & usage',
          description: 'Account, subscription, usage, billing, and privacy controls',
          action: 'account',
        },
      ];

      const pick = await vscode.window.showQuickPick(allItems, {
        title: `${PRODUCT_NAMES.code}, Actions`,
        placeHolder: 'Search actions…',
        matchOnDescription: true,
      });

      if (pick === undefined) return;

      switch (pick.action) {
        case 'attach-file': {
          const uris = await vscode.window.showOpenDialog({
            canSelectMany: true,
            canSelectFiles: true,
            canSelectFolders: false,
            openLabel: 'Add to Context',
            title: `${PRODUCT_NAMES.code}, Attach Workspace Files to Context`,
          });
          if (uris !== undefined && uris.length > 0) {
            for (const uri of uris) {
              await vscode.commands.executeCommand('agi-workforce.addToContext', uri);
            }
          }
          break;
        }
        case 'clear':
          sidebarProvider.resetConversation();
          sidebarProvider.reveal();
          break;
        case 'history':
          await vscode.commands.executeCommand('agi-workforce.showSessionsHistory');
          break;
        case 'checkpoints':
          await checkpointChat.showCheckpoints();
          break;
        case 'switch-model':
          await vscode.commands.executeCommand('agi-workforce.selectModel');
          break;
        case 'effort':
          await vscode.commands.executeCommand('agi-workforce.setAgentEffort');
          break;
        case 'mode':
          await vscode.commands.executeCommand('agi-workforce.setAgentMode');
          break;
        case 'account':
          await vscode.commands.executeCommand('agi-workforce.showAccountUsage');
          break;
        case 'mention-file-project':
          await vscode.commands.executeCommand('agi-workforce.mentionFileFromProject');
          break;
      }
    }),

    register('agi-workforce.showTierStatus', async () => {
      await vscode.commands.executeCommand('agi-workforce.showAccountUsage');
    }),

    register('agi-workforce.setAgentMode', async () => {
      const target = modeTarget();
      const currentMode = target.sessionAgentMode();
      const currentlyEditOnly = target.editsAutomatically();
      type ModeItem = vscode.QuickPickItem & {
        mode: 'ask' | 'auto' | 'plan' | 'bypass';
        editAutomatically: boolean;
      };
      const modeItems: ModeItem[] = [
        {
          label: `$(comment-discussion) ${DEVELOPER_AGENT_MODE_LABELS.ask}`,
          description: DEVELOPER_ASK_MODE_DESCRIPTION,
          detail:
            'Example: AGI can read parseDate while preparing a test, then asks before writing the file.',
          mode: 'ask',
          editAutomatically: false,
          picked: currentMode === 'ask',
        },
        {
          label: `$(edit) ${EDIT_AUTOMATICALLY_LABEL}`,
          description: EDIT_AUTOMATICALLY_HINT,
          detail: EDIT_AUTOMATICALLY_DETAIL,
          mode: 'auto',
          editAutomatically: true,
          picked: currentMode === 'auto' && currentlyEditOnly,
        },
        {
          label: `$(symbol-misc) ${DEVELOPER_AGENT_MODE_LABELS.auto}`,
          description: DEVELOPER_AUTO_MODE_DESCRIPTION,
          detail:
            'Example: reading and editing files run on their own; npm install still asks first.',
          mode: 'auto',
          editAutomatically: false,
          picked: currentMode === 'auto' && !currentlyEditOnly,
        },
        {
          label: `$(checklist) ${DEVELOPER_AGENT_MODE_LABELS.plan}`,
          description: 'AGI will explore the code and present a plan before editing',
          detail:
            'Example: “move to the new API” returns a step-by-step plan and edits nothing until you approve it.',
          mode: 'plan',
          editAutomatically: false,
          picked: currentMode === 'plan',
        },
        {
          label: `$(warning) ${DEVELOPER_AGENT_MODE_LABELS.bypass}`,
          description:
            'AGI will not ask for approval before running potentially dangerous commands',
          detail:
            'Example: a throwaway container or VM where every edit and command may run without asking.',
          mode: 'bypass',
          editAutomatically: false,
          picked: currentMode === 'bypass',
        },
      ];
      const modePick = await vscode.window.showQuickPick(modeItems, {
        title: `${PRODUCT_NAMES.code}, Modes`,
        placeHolder: `Current: ${modeLabel(currentMode, currentlyEditOnly)}, choose the authority for future actions`,
        matchOnDescription: true,
      });
      if (modePick !== undefined) {
        // The chat applies the mode the way its own menu does, consent included.
        await target.chooseAgentMode(modePick.mode, modePick.editAutomatically);
        const applied = target.sessionAgentMode();
        if (applied === modePick.mode) {
          vscode.window.showInformationMessage(
            `${PRODUCT_NAMES.code} agent mode set to: ${modeLabel(applied, target.editsAutomatically())}`,
          );
        }
      }
    }),

    register('agi-workforce.setAgentEffort', async () => {
      const currentEffort = Config.agentEffort();
      type EffortItem = vscode.QuickPickItem & { effort: DeveloperReasoningEffort };
      const effortItems: EffortItem[] = DEVELOPER_REASONING_EFFORTS.map((effort) => ({
        label: EFFORT_LABEL[effort],
        description: EFFORT_DESCRIPTION[effort],
        effort,
        picked: currentEffort === effort,
      }));
      const effortPick = await vscode.window.showQuickPick(effortItems, {
        title: `${PRODUCT_NAMES.code}, Effort`,
        placeHolder: `Current: ${EFFORT_LABEL[currentEffort]}`,
        matchOnDescription: true,
      });
      if (effortPick !== undefined) {
        const selectedEffort = effortPick.effort;
        if (await setAgentEffortWithConsent(context, selectedEffort)) {
          vscode.window.showInformationMessage(
            `${PRODUCT_NAMES.code} effort set to: ${EFFORT_LABEL[selectedEffort]}`,
          );
        }
      }
    }),

    register('agi-workforce.memory', async () => {
      const enabled = Config.memoryEnabled();
      const action = await vscode.window.showQuickPick(
        [
          {
            label: enabled
              ? '$(circle-slash) Turn account memory off'
              : '$(check) Turn account memory on',
            action: 'toggle',
          },
          { label: '$(add) Add a memory fact', description: 'AGI Cloud account', action: 'add' },
          { label: '$(list-unordered) List & remove facts', action: 'list' },
          { label: '$(eye-closed) Never remember…', action: 'exclusions' },
          { label: '$(trash) Clear account memory', action: 'clear' },
          { label: '$(bookmark) Add a repository note', action: 'repositoryNote' },
          { label: '$(go-to-file) Open an instruction file', action: 'instructions' },
        ],
        {
          title: `${PRODUCT_NAMES.code}, Memory`,
          placeHolder: `Account memory ${enabled ? 'on' : 'off'}`,
        },
      );
      if (!action) return;

      if (action.action === 'repositoryNote') {
        await rememberForRepository(cliCapabilities);
        return;
      }
      if (action.action === 'instructions') {
        await openInstructionsSurface(cliCapabilities);
        return;
      }

      if (action.action === 'toggle') {
        await vscode.commands.executeCommand('agi-workforce.memory.toggle');
        return;
      }

      if (action.action === 'add') {
        await vscode.commands.executeCommand('agi-workforce.memory.create');
        return;
      }

      if (action.action === 'list') {
        await memoryTreeProvider.refresh();
        await openMemorySurface(memoryTreeProvider, memoryTreeProvider.surfacePlaceholder());
        return;
      }

      if (action.action === 'exclusions') {
        await manageMemoryExclusions(context.secrets);
        return;
      }

      if (action.action === 'clear') {
        const store = getAccountMemoryStore();
        if (store === undefined) {
          vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: memory is not ready yet.`);
          return;
        }
        if (await store.signedOut()) {
          vscode.window.showInformationMessage(
            'Sign in to AGI Cloud to change the memory your account shares across clients.',
          );
          return;
        }
        const facts = (await store.refresh()).facts;
        if (facts.length === 0) {
          vscode.window.showInformationMessage(t('memory.nothingToForget'));
          return;
        }
        const forgetEverything = t('memory.forgetEverything');
        const confirm = await vscode.window.showWarningMessage(
          tPlural('memory.confirmForgetAll', facts.length),
          { modal: true },
          forgetEverything,
        );
        if (confirm === forgetEverything) {
          const cleared = await store.clear();
          vscode.window.showInformationMessage(
            cleared.applied
              ? t('memory.allForgotten')
              : t('memory.someKept', { reasons: cleared.refusals.join(' ') }),
          );
        }
      }
    }),

    register('agi-workforce.memory.toggle', async () => {
      const next = !Config.memoryUserSetting();
      if (next && Config.memoryOptedOutHere()) {
        vscode.window.showInformationMessage(MEMORY_KEPT_OFF_HERE);
        return;
      }
      await Config.update(context, { key: 'memory.enabled', value: next });
      void memoryTreeProvider.refresh();
      vscode.window.showInformationMessage(
        next
          ? 'Memory turned on in your user settings, saved facts are included with your turns.'
          : 'Memory turned off in your user settings, saved facts stay stored but are not sent.',
      );
    }),

    register('agi-workforce.memory.refresh', async () => {
      await memoryTreeProvider.refresh();
    }),

    register('agi-workforce.memory.rememberSelection', async () => {
      const editor = vscode.window.activeTextEditor;
      const selected = editor?.document.getText(editor.selection).trim() ?? '';
      await vscode.commands.executeCommand('agi-workforce.memory.create', selected);
    }),

    register('agi-workforce.memory.create', async (prefill?: unknown) => {
      if (!(await requireMemoryEnabledForCapture(context))) return;
      // VS Code's own switch can be on while the account's is off, and then the
      // account refuses the fact; say so before asking for one.
      const accountStore = getAccountMemoryStore();
      if (accountStore !== undefined && (await accountStore.accountMemoryOff())) {
        const choice = await vscode.window.showInformationMessage(
          'Memory is off for your account, so new facts are not saved. Turn it on in memory settings on the web.',
          ACCOUNT_MEMORY_SETTINGS_ACTION,
        );
        if (choice === ACCOUNT_MEMORY_SETTINGS_ACTION) {
          await vscode.env.openExternal(
            vscode.Uri.parse(`${getCloudWebOrigin()}/settings/memory?from=vscode-extension`),
          );
        }
        return;
      }
      const text = await vscode.window.showInputBox({
        title: `${PRODUCT_NAMES.code}, Add Memory Fact`,
        value: typeof prefill === 'string' ? prefill : '',
        prompt:
          'A short fact saved to your AGI Cloud account. Every AGI client uses it, and it is sent with turns only while memory is on.',
        placeHolder: 'Example: I prefer Python over JavaScript for data work.',
        ignoreFocusOut: true,
        validateInput: (value) => {
          const read = readManagedMemoryCreateRequest({ content: value });
          return read.ok ? undefined : read.message;
        },
      });
      if (!text) return;
      const trimmed = text.trim();
      const store = getAccountMemoryStore();
      if (store === undefined) {
        vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: memory is not ready yet.`);
        return;
      }
      if (await store.signedOut()) {
        vscode.window.showInformationMessage(
          'Sign in to AGI Cloud to add memory your account shares across clients.',
        );
        return;
      }
      if (store.contains(trimmed)) {
        vscode.window.showInformationMessage('That fact is already in your memory.');
        return;
      }
      const saved = await store.add(trimmed);
      vscode.window.showInformationMessage(
        saved.applied
          ? 'Saved to your account, on every client.'
          : `Not saved. ${saved.refusals.join(' ')}`,
      );
    }),

    register('agi-workforce.memory.edit', async (item?: MemoryFactItem) => {
      const fact = item?.fact ?? (await pickMemoryFact('Edit which memory?'));
      if (fact === undefined) return;
      const newText = await vscode.window.showInputBox({
        title: `${PRODUCT_NAMES.code}, Edit Memory Fact`,
        value: fact.text,
        prompt: 'Update this fact in your AGI Cloud account. The change reaches every AGI client.',
        ignoreFocusOut: true,
        validateInput: (value) => {
          const read = readManagedMemoryUpdateRequest({ content: value });
          return read.ok ? undefined : read.message;
        },
      });
      if (!newText || newText.trim() === fact.text) return;
      const store = getAccountMemoryStore();
      if (store === undefined) {
        vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: memory is not ready yet.`);
        return;
      }
      const updated = await store.update(fact.id, newText.trim());
      if (updated.applied) {
        vscode.window.showInformationMessage('Updated in your account, on every client.');
      } else {
        vscode.window.showWarningMessage(
          `${PRODUCT_NAMES.code}: not updated. ${updated.refusals.join(' ')}`,
        );
      }
    }),

    register('agi-workforce.memory.delete', async (item?: MemoryFactItem) => {
      const fact = item?.fact ?? (await pickMemoryFact('Delete which memory?'));
      if (fact === undefined) return;
      const confirm = await vscode.window.showWarningMessage(
        `Delete this memory from your AGI Cloud account? It disappears from the web app, the CLI and mobile too, and cannot be recovered.\n\n"${fact.text.slice(0, 80)}${fact.text.length > 80 ? '…' : ''}"`,
        { modal: true },
        'Delete',
      );
      if (confirm === 'Delete') {
        const store = getAccountMemoryStore();
        if (store === undefined) {
          vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: memory is not ready yet.`);
          return;
        }
        const removed = await store.remove(fact.id);
        vscode.window.showInformationMessage(
          removed.applied
            ? 'Deleted from your account, on every client.'
            : `Not deleted. ${removed.refusals.join(' ')}`,
        );
      }
    }),
  );

  context.subscriptions.push(
    register('agi-workforce.cycleAgentMode', async () => {
      const modes: ReadonlyArray<'ask' | 'auto' | 'plan' | 'bypass'> = [
        'ask',
        'auto',
        'plan',
        'bypass',
      ];
      const target = chatTarget();
      const current = target.sessionAgentMode();
      const idx = modes.indexOf(current);
      const next: 'ask' | 'auto' | 'plan' | 'bypass' = modes[(idx + 1) % modes.length] ?? 'auto';
      // The chat applies it the way its own menu does, so Bypass still asks for consent.
      await target.chooseAgentMode(next, false);
      if (target.sessionAgentMode() === next) {
        vscode.window.setStatusBarMessage(
          `$(robot) ${PRODUCT_NAMES.code} mode: ${modeLabel(next, target.editsAutomatically())}`,
          2000,
        );
      }
    }),
  );

  context.subscriptions.push(
    register('agi-workforce.comparePlans', async () => {
      const identity = await fetchAccountIdentity(context.secrets);
      await showPlanComparison(
        identity?.tier ?? context.globalState.get<string>('tierStatus.cachedTier'),
        `${getCloudWebOrigin()}/pricing?from=vscode-extension-plans`,
      );
    }),
  );

  context.subscriptions.push(
    register('agi-workforce.showAccountUsage', async () => {
      const { getTokenCounter, formatBilledCredits } = await import('../data/tokenCounter');
      const {
        CREDIT_BALANCE_LABEL,
        formatCreditBalance,
        formatCreditSpendability,
        formatUsageMeterFallbackLabel,
        resolveUsageMeter,
      } = await import('../data/usageMeter');
      const { usageWindowRows, summarizeUsageHistory } = await import('../data/usagePresentation');

      const counter = getTokenCounter();
      const [capturedAccountToken, capturedTierInfo, capturedAccountIdentity, usageHistory] =
        await Promise.all([
          getAccountToken(context.secrets),
          fetchTierInfo(context.secrets),
          fetchAccountIdentity(context.secrets),
          fetchUsageHistory(context.secrets),
          counter.settleQueuedBilling(context.secrets),
        ]);
      const editorToken = await getAccountToken(context.secrets);
      const presence = await resolveAccountPresence(context.secrets, cliCapabilities);
      // When the editor and the agent are signed in as different accounts, chats run and bill as
      // the agent's, so that is the only account shown (VSCODE-EDITOR-CLI-ACCOUNT-MISMATCH-01).
      const mismatched = presence.mismatch !== undefined;
      const accountToken = mismatched ? undefined : editorToken;
      const cliAccount = accountToken === undefined ? presence : undefined;
      const authInvalidated = capturedAccountToken !== undefined && editorToken === undefined;
      if (authInvalidated || accountToken === undefined) {
        if (cliAccount?.source !== 'cli') await clearAccountTierCache(context);
      } else {
        await refreshAccountTierCache(context, async () => capturedTierInfo);
      }
      const tierInfo = authInvalidated || mismatched ? null : capturedTierInfo;
      const accountIdentity =
        authInvalidated || mismatched ? null : (capturedAccountIdentity ?? null);
      const tier =
        tierInfo?.tier ?? context.globalState.get<string>('tierStatus.cachedTier') ?? 'unknown';
      const planLabel =
        accountIdentity?.planName ?? planDisplayLabel(tierInfo?.accountPlanTier ?? tier) ?? tier;
      const cancellationDate = scheduledCancellationDate(accountIdentity);
      const subscriptionNeedsAttention = Boolean(
        tierInfo?.accountPlanTier && !isEntitledSubscriptionStatus(tierInfo.subscriptionStatus),
      );
      // Free shows one way forward and no meters, the same as Settings > Usage on the web.
      const freePlan =
        accountToken !== undefined &&
        isFreeBillingPlanTier(tierInfo?.accountPlanTier ?? tierInfo?.tier);

      type AccountAction =
        | 'sign-in'
        | 'sign-out'
        | 'settings'
        | 'reset-counter'
        | 'manage-usage'
        | 'compare-plans'
        | 'manage-billing'
        | 'add-credits'
        | 'upgrade'
        | 'connectors'
        | 'teams'
        | 'permission-docs'
        | 'privacy-settings'
        | 'edit-profile';
      type AccountItem = vscode.QuickPickItem & { action?: AccountAction };
      const items: AccountItem[] = buildAccountIdentityItems(
        accountToken !== undefined,
        accountIdentity ?? undefined,
      );
      items.push(
        ...buildTrustReviewItems(modeTarget().sessionAgentMode(), accountIdentity ?? undefined),
      );
      if (freePlan) {
        items.push(
          { label: 'Usage', kind: vscode.QuickPickItemKind.Separator },
          {
            label: '$(rocket) Upgrade for more models and features',
            description: 'See plans on Web',
            action: 'upgrade',
          },
        );
      }
      const hasBilledUsage = counter.billedCredits > 0 || counter.unsettledRequests > 0;
      if (!freePlan && (counter.requestCount > 0 || hasBilledUsage))
        items.push(
          { label: 'Session usage', kind: vscode.QuickPickItemKind.Separator },
          ...(counter.requestCount > 0
            ? [
                {
                  label: `$(request-changes) Requests this session`,
                  description: `${counter.requestCount}`,
                },
                {
                  label: `$(arrow-up) Input tokens`,
                  description: formatK(counter.promptTokens),
                },
                {
                  label: `$(arrow-down) Output tokens`,
                  description: formatK(counter.completionTokens),
                },
                {
                  label: `$(graph) Total tokens`,
                  description: formatK(counter.totalTokens),
                },
              ]
            : []),
          ...(hasBilledUsage
            ? [
                {
                  label: `$(credit-card) Billed this session`,
                  description: formatBilledCredits(counter),
                },
              ]
            : []),
        );

      if (!freePlan && (tierInfo?.usageBuckets?.length ?? 0) > 0) {
        items.push(
          { label: `${planLabel} plan usage`, kind: vscode.QuickPickItemKind.Separator },
          ...usageWindowRows(tierInfo?.usageBuckets ?? []).map((row) => ({
            label: `$(pulse) ${row.label}: ${row.usage}`,
            description: row.reset ?? 'No reset pending',
          })),
        );
      } else if (!freePlan && tierInfo?.usagePercentage !== undefined) {
        const pct = Math.round(tierInfo.usagePercentage);
        items.push(
          { label: 'Cloud quota', kind: vscode.QuickPickItemKind.Separator },
          {
            label: `$(pulse) Cloud usage: ${pct}% used`,
            description: `Plan: ${planLabel}`,
          },
        );
      } else if (!freePlan && accountToken !== undefined) {
        const meter = await resolveUsageMeter(context.secrets);
        if (meter.source !== 'managed-plan') {
          items.push(
            { label: 'Cloud quota', kind: vscode.QuickPickItemKind.Separator },
            {
              label: `$(pulse) ${formatUsageMeterFallbackLabel(meter.source)}`,
              description:
                meter.source === 'user-api-key'
                  ? 'Your provider bills these requests; no AGI plan limit applies'
                  : 'Requests never leave this machine; no AGI plan limit applies',
            },
          );
        }
      }

      if (!freePlan && tierInfo?.creditBalanceCents !== undefined) {
        items.push({
          label: `$(credit-card) ${CREDIT_BALANCE_LABEL}: ${formatCreditBalance(tierInfo.creditBalanceCents)}`,
          description: formatCreditSpendability(
            tierInfo.creditBalanceCents,
            tierInfo.overageEnabled === true,
          ),
        });
      }

      if (tierInfo?.accountPlanTier && subscriptionNeedsAttention) {
        items.push({
          label: `$(warning) ${planLabel} subscription: ${(tierInfo.subscriptionStatus ?? 'inactive').replace('_', ' ')}`,
          description: 'Paid Cloud capabilities are paused until billing is resolved',
        });
      }

      if (tierInfo && !freePlan) {
        if (usageHistory.kind === 'ready') {
          const summary = summarizeUsageHistory(usageHistory.history);
          items.push(
            {
              label: `Usage history, ${summary.rangeLabel}`,
              kind: vscode.QuickPickItemKind.Separator,
            },
            // Nothing billed in credits leaves no total, only the request count
            // (VSCODE-USAGE-HISTORY-TOTAL-NULL-01).
            summary.total === null
              ? { label: `$(graph) ${summary.totalRequests}` }
              : { label: `$(graph) Total: ${summary.total}`, description: summary.totalRequests },
            ...(summary.byWorkload.length === 0
              ? []
              : [{ label: 'By product area', kind: vscode.QuickPickItemKind.Separator }]),
            ...summary.byWorkload.map((row) => ({
              label: `$(briefcase) ${row.label}`,
              description: row.credits === null ? row.requests : `${row.credits}, ${row.requests}`,
            })),
            ...(summary.byModel.length === 0
              ? []
              : [{ label: 'By model', kind: vscode.QuickPickItemKind.Separator }]),
            ...summary.byModel.map((row) => ({
              label: `$(symbol-namespace) ${row.label}`,
              description: row.credits === null ? row.requests : `${row.credits}, ${row.requests}`,
            })),
            ...(summary.unsettled === null ? [] : [{ label: `$(sync) ${summary.unsettled}` }]),
          );
        } else {
          items.push(
            { label: 'Usage history', kind: vscode.QuickPickItemKind.Separator },
            { label: '$(warning) Usage history unavailable', description: usageHistory.reason },
          );
        }
      }

      items.push({ label: '', kind: vscode.QuickPickItemKind.Separator });
      if (accountToken) {
        items.push({
          label: '$(verified-filled) AGI Cloud connected',
          description: accountIdentity
            ? `${accountIdentity.displayName}, ${accountIdentity.planName} plan`
            : 'Browser-approved device session',
        });
        items.push({
          label: '$(person) Edit your profile on Web',
          description: 'Name, photo and email',
          action: 'edit-profile',
        });
        items.push({
          label: '$(sign-out) Sign out of AGI Cloud',
          description: 'Remove this editor session',
          action: 'sign-out',
        });
        if (!freePlan) {
          items.push({
            label: '$(graph) Manage Cloud usage on Web',
            description: 'Plan usage, reset windows, and billing details',
            action: 'manage-usage',
          });
          items.push({
            label: '$(list-unordered) Compare plans',
            description: 'Credits per window and what each plan adds',
            action: 'compare-plans',
          });
        }
        if (!freePlan && tierInfo?.creditBalanceCents !== undefined) {
          items.push({
            label: '$(add) Add credits',
            description: 'Buy credits in Settings > Billing on Web',
            action: 'add-credits',
          });
        }
        if (!freePlan)
          items.push({
            label: '$(credit-card) Manage billing & subscription',
            description: subscriptionNeedsAttention
              ? 'Restore paid Cloud access on Web'
              : cancellationDate !== undefined
                ? `Access ends ${cancellationDate}; review or resume the plan on Web`
                : accountIdentity?.cancelAtPeriodEnd === true
                  ? 'Review the scheduled cancellation on Web'
                  : 'Invoices, payment method, and subscription controls',
            action: 'manage-billing',
          });
        items.push({
          label: '$(plug) Manage Cloud connectors on Web',
          description: "Cloud connectors do not replace this workspace's local MCP configuration",
          action: 'connectors',
        });
      } else if (cliAccount?.source === 'cli') {
        const cliPlan = planDisplayLabel(cliAccount.cli?.tier);
        items.push(
          {
            label: '$(verified-filled) AGI Cloud connected',
            description: [cliAccount.cli?.email ?? 'AGI CLI account', cliPlan]
              .filter((part) => part !== undefined)
              .join(', '),
            detail: 'Signed in through the AGI CLI on this machine',
          },
          {
            label: '$(sign-out) Sign out of AGI Cloud',
            description: 'Sign out the AGI CLI on this machine',
            action: 'sign-out',
          },
          {
            label: '$(graph) Manage Cloud usage on Web',
            description: 'Plan usage, reset windows, and billing details',
            action: 'manage-usage',
          },
          {
            label: '$(credit-card) Manage billing & subscription',
            description: 'Invoices, payment method, and subscription controls',
            action: 'manage-billing',
          },
        );
      } else {
        items.push({
          label: '$(cloud) Sign in to AGI Cloud',
          description: 'Approve this editor in your browser',
          action: 'sign-in',
        });
      }
      items.push({
        label:
          tier === 'team' || tier === 'enterprise'
            ? '$(organization) Manage Team workspace on Web'
            : '$(organization) Explore Team & Enterprise',
        description:
          tier === 'team' || tier === 'enterprise'
            ? 'Members, roles, and organization settings'
            : 'Business plans and deployment options',
        action: 'teams',
      });
      items.push({
        label: '$(settings-gear) AGI settings',
        description: 'Models, providers, runtime, tools, and permissions',
        action: 'settings',
      });
      items.push({
        label: '$(trash) Reset session counter',
        action: 'reset-counter',
      });

      const pick = await vscode.window.showQuickPick(items, {
        // Signed out, or with no plan read, there is no plan to name.
        title: `${PRODUCT_NAMES.code}, Account & Usage${
          accountToken !== undefined && tier !== 'unknown' ? ` (${planLabel})` : ''
        }`,
        placeHolder: 'Session stats',
        matchOnDescription: true,
      });

      if (pick?.action === 'sign-in') {
        await vscode.commands.executeCommand('agi-workforce.signIn');
      } else if (pick?.action === 'sign-out') {
        await vscode.commands.executeCommand('agi-workforce.signOut');
      } else if (pick?.action === 'settings') {
        await vscode.commands.executeCommand('agi-workforce.openSettings', 'general');
      } else if (pick?.action === 'compare-plans') {
        await vscode.commands.executeCommand('agi-workforce.comparePlans');
      } else if (pick?.action === 'manage-usage') {
        await vscode.env.openExternal(
          vscode.Uri.parse(`${getCloudWebOrigin()}/settings/usage?from=vscode-extension`),
        );
      } else if (pick?.action === 'manage-billing') {
        await vscode.env.openExternal(
          vscode.Uri.parse(`${getCloudWebOrigin()}/settings/billing?from=vscode-extension`),
        );
      } else if (pick?.action === 'upgrade') {
        await vscode.commands.executeCommand('agi-workforce.openUpgrade');
      } else if (pick?.action === 'add-credits') {
        await vscode.env.openExternal(
          vscode.Uri.parse(
            `${getCloudWebOrigin()}/settings/billing?from=vscode-extension-add-credits`,
          ),
        );
      } else if (pick?.action === 'connectors') {
        await vscode.env.openExternal(
          vscode.Uri.parse(`${getCloudWebOrigin()}/connectors?from=vscode-extension`),
        );
      } else if (pick?.action === 'teams') {
        const teamsPath =
          tier === 'team' || tier === 'enterprise'
            ? `${getCloudWebOrigin()}/settings/team?from=vscode-extension`
            : `${getCloudWebOrigin()}/teams?from=vscode-extension`;
        await vscode.env.openExternal(vscode.Uri.parse(teamsPath));
      } else if (pick?.action === 'permission-docs') {
        await vscode.env.openExternal(
          vscode.Uri.parse(`${getCloudWebOrigin()}/docs?topic=permissions&from=vscode-extension`),
        );
      } else if (pick?.action === 'edit-profile') {
        await vscode.env.openExternal(
          vscode.Uri.parse(`${getCloudWebOrigin()}/settings/profile?from=vscode-extension`),
        );
      } else if (pick?.action === 'privacy-settings') {
        await vscode.env.openExternal(
          vscode.Uri.parse(`${getCloudWebOrigin()}/settings/privacy?from=vscode-extension`),
        );
      } else if (pick?.action === 'reset-counter') {
        counter.reset();
        vscode.window.showInformationMessage(`${PRODUCT_NAMES.code}: Token counter reset.`);
      }
    }),
  );

  context.subscriptions.push(
    register('agi-workforce.showOnboarding', async () => {
      await context.globalState.update(ONBOARDING_SEEN_KEY, false);
      await vscode.commands.executeCommand('workbench.view.extension.agi-workforce-sidebar');
      sidebarProvider.reveal();
      sidebarProvider.showOnboarding();
    }),
    register('agi-workforce.showCloudTasks', () => openCloudTasksSurface(cloudTasksTreeProvider)),
    register('agi-workforce.showWork', () =>
      openWorkSurface(cloudTasksTreeProvider, schedulesTreeProvider),
    ),
    register('agi-workforce.refreshCloudTasks', () => {
      cloudTasksTreeProvider.refresh();
    }),
    register('agi-workforce.openCloudTasksOnWeb', async () => {
      await vscode.env.openExternal(
        vscode.Uri.parse(`${getCloudWebOrigin()}/tasks?from=vscode-extension`),
      );
    }),
    register(APPROVE_CLOUD_TASK_COMMAND, (item: unknown) => decideOnCloudTask(item, 'approved')),
    register(REJECT_CLOUD_TASK_COMMAND, (item: unknown) => decideOnCloudTask(item, 'rejected')),
    register('agi-workforce.showSchedules', () => openSchedulesSurface(schedulesTreeProvider)),
    register(REFRESH_SCHEDULES_COMMAND, () => {
      schedulesTreeProvider.refresh();
    }),
    register('agi-workforce.openSchedulesOnWeb', async () => {
      await vscode.env.openExternal(vscode.Uri.parse(schedulesWebUrl(getCloudWebOrigin())));
    }),
    register(OPEN_SCHEDULE_COMMAND, async () => {
      await vscode.env.openExternal(vscode.Uri.parse(schedulesWebUrl(getCloudWebOrigin())));
    }),
    register(PAUSE_SCHEDULE_COMMAND, (item: unknown) =>
      withScheduleFromItem(item, (client, task) =>
        setScheduleEnabledInteractively(client, task, false, scheduleActionHost),
      ),
    ),
    register(RESUME_SCHEDULE_COMMAND, (item: unknown) =>
      withScheduleFromItem(item, (client, task) =>
        setScheduleEnabledInteractively(client, task, true, scheduleActionHost),
      ),
    ),
    register(RUN_SCHEDULE_NOW_COMMAND, (item: unknown) =>
      withScheduleFromItem(item, (client, task) =>
        runScheduleNowInteractively(client, task, scheduleActionHost),
      ),
    ),
    register(SHOW_SCHEDULE_RUNS_COMMAND, (item: unknown) =>
      withScheduleFromItem(item, (client, task) =>
        showScheduleRuns(client, task, scheduleActionHost),
      ),
    ),
    register('agi-workforce.showProjects', () => openProjectsSurface(projectsTreeProvider)),
    register(REFRESH_PROJECTS_COMMAND, () => {
      projectsTreeProvider.refresh();
    }),
    register('agi-workforce.openProjectsOnWeb', async () => {
      await vscode.env.openExternal(vscode.Uri.parse(projectsWebUrl(getCloudWebOrigin())));
    }),
    register(OPEN_PROJECT_COMMAND, async (projectId: unknown) => {
      if (typeof projectId !== 'string' || projectId === '') return;
      await withProjectsWorkspace((workspace) =>
        showProjectDetail(workspace, projectId, projectDetailHost),
      );
    }),
    register(CREATE_PROJECT_COMMAND, async () => {
      await withProjectsWorkspace(async (workspace) => {
        await createProjectInteractively(workspace, projectDetailHost);
      });
    }),
    register(DELETE_PROJECT_COMMAND, async (item: unknown) => {
      const project = readProjectCommandArgument(item);
      if (project === undefined) return;
      await withProjectsWorkspace((workspace) =>
        deleteProjectInteractively(workspace, project, projectDetailHost),
      );
    }),
    register(USE_PROJECT_IN_CHAT_COMMAND, async (item: unknown) => {
      const project = readProjectCommandArgument(item);
      if (project === undefined) return;
      await applyProjectToChat(project, projectDetailHost);
    }),
    register(CLEAR_ACTIVE_PROJECT_COMMAND, async () => {
      const active = getActiveCloudProject(context.workspaceState);
      if (active === undefined) {
        vscode.window.showInformationMessage(
          `${PRODUCT_NAMES.code}: no project is applied to turns in this workspace.`,
        );
        return;
      }
      await clearActiveProject(context.workspaceState);
      vscode.window.showInformationMessage(
        `${PRODUCT_NAMES.code}: turns in this workspace no longer use "${active.name}".`,
      );
      projectsTreeProvider.refresh();
      sidebarProvider.pushActiveProject();
    }),
    register('agi-workforce.showArtifacts', () => openArtifactsSurface(artifactsTreeProvider)),
    register(REFRESH_ARTIFACTS_COMMAND, () => {
      artifactsTreeProvider.refresh();
    }),
    register('agi-workforce.openArtifactsOnWeb', async () => {
      await vscode.env.openExternal(vscode.Uri.parse(artifactsWebUrl(getCloudWebOrigin())));
    }),
    register(OPEN_ARTIFACT_COMMAND, (artifactId: unknown) =>
      withArtifactFromId(artifactId, (workspace, artifact) =>
        openArtifactReadOnly(workspace, artifact, { contentProvider: artifactContentProvider }),
      ),
    ),
    register(SAVE_ARTIFACT_COMMAND, async (item: unknown) => {
      const artifact = readArtifactCommandArgument(item);
      if (artifact === undefined) return;
      await withArtifactsWorkspace((workspace) => saveArtifactToWorkspace(workspace, artifact));
    }),
    register(COPY_ARTIFACT_COMMAND, async (item: unknown) => {
      const artifact = readArtifactCommandArgument(item);
      if (artifact === undefined) return;
      await withArtifactsWorkspace((workspace) => copyArtifactContent(workspace, artifact));
    }),
    register(OPEN_ARTIFACT_ON_WEB_COMMAND, async (item: unknown) => {
      const published = (item as { published?: unknown } | null)?.published;
      if (published === null || typeof published !== 'object') return;
      await openPublishedArtifact(published as Parameters<typeof openPublishedArtifact>[0]);
    }),
    register('agi-workforce.showConnectors', () => openConnectorsSurface(connectorsTreeProvider)),
    register('agi-workforce.showContextFiles', () => openContextSurface(contextPanelProvider)),
    register('agi-workforce.personalize', () => managePersonalization(context.secrets)),
    register('agi-workforce.showSkills', () => manageSkills(cliCapabilities)),
    register('agi-workforce.rememberForRepository', () => rememberForRepository(cliCapabilities)),
    register('agi-workforce.newSessionInWorktree', () => newSessionInWorktree(cliCapabilities)),
    register('agi-workforce.manageWorktrees', () => manageSessionWorktrees(cliCapabilities)),
    register('agi-workforce.showPlugins', () =>
      managePlugins(cliCapabilities, () => browseAccountMarketplace(context.secrets)),
    ),
    register('agi-workforce.browsePluginMarketplace', () =>
      browseAccountMarketplace(context.secrets),
    ),
    register('agi-workforce.showMcpServers', () =>
      manageMcpServers(cliCapabilities, mcpServerDetails),
    ),
    register('agi-workforce.showHooks', () => manageHooks(cliCapabilities)),
    register('agi-workforce.showSavedApprovals', () =>
      manageSavedApprovals(cliCapabilities, sessionPermissions),
    ),
    register('agi-workforce.chooseSessionTools', () =>
      chooseSessionTools(cliCapabilities, sessionPermissions),
    ),
    register('agi-workforce.manageProviderKeys', () => manageProviderKeys(cliCapabilities)),
    register(CREATE_PULL_REQUEST_COMMAND, () => createPullRequest(cliCapabilities)),
    register('agi-workforce.showInstructions', () => openInstructionsSurface(cliCapabilities)),
    register('agi-workforce.runCliCommand', async (commandName: unknown) => {
      const name = typeof commandName === 'string' ? commandName.trim() : '';
      if (name === '') await sidebarProvider.pickSlashCommand();
      else await sidebarProvider.runSlashCommand(name);
    }),
    register(REFRESH_CONNECTORS_COMMAND, () => {
      connectorsTreeProvider.refresh();
    }),
    register(MANAGE_CONNECTORS_COMMAND, async () => {
      await vscode.env.openExternal(vscode.Uri.parse(connectorsWebUrl(getCloudWebOrigin())));
    }),
    register('agi-workforce.openCloudTask', async (runId: unknown) => {
      if (typeof runId !== 'string' || runId === '') return;
      const resolution = await resolveCloudAgentRunClient(context.secrets);
      if (resolution.status === 'signed-out') {
        await vscode.commands.executeCommand('agi-workforce.signIn');
        return;
      }
      await showCloudRunDetail(resolution.client, runId, {
        webOrigin: getCloudWebOrigin(),
        onChanged: () => cloudTasksTreeProvider.refresh(),
        renameConversation: async (conversationId, title) => {
          const projects = await resolveProjectsWorkspace(context.secrets);
          if (projects.status === 'signed-out') throw new Error('sign in to AGI Cloud first');
          await projects.workspace.chat.updateConversation(conversationId, { title });
        },
        listArtifacts: async () => {
          const artifacts = await resolveArtifactsWorkspace(context.secrets);
          return artifacts.status === 'signed-out' ? [] : artifacts.workspace.index.listArtifacts();
        },
        openArtifact: (artifactId) =>
          withArtifactFromId(artifactId, (workspace, artifact) =>
            openArtifactReadOnly(workspace, artifact, { contentProvider: artifactContentProvider }),
          ),
      });
    }),
  );

  context.subscriptions.push(
    register('agi-workforce.mentionFileFromProject', async () => {
      const uris = await vscode.window.showOpenDialog({
        canSelectMany: false,
        canSelectFiles: true,
        canSelectFolders: false,
        openLabel: 'Mention in Chat',
        title: `${PRODUCT_NAMES.code}, Mention File from Project`,
      });
      if (uris === undefined || uris.length === 0 || uris[0] === undefined) return;
      const result = await validateWorkspaceContextFile(uris[0]);
      if (!result.ok) {
        vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: ${result.message}`);
        return;
      }
      await prefillFirstPartyReference(result.uri);
    }),
  );

  registerChatRetryCommand(context, {
    transcript: () => sidebarProvider.chatTranscript(),
    isStreaming: () => sidebarProvider.chatTurnInFlight(),
    resend: (text, references) => sidebarProvider.resendInChat(text, references),
  });

  if (failedCommandIds.length > 0) {
    console.error(
      `[${PRODUCT_NAMES.code}] ${failedCommandIds.length} command registration(s) failed: ${failedCommandIds.join(', ')}`,
    );
    vscode.window.showErrorMessage(
      tPlural('commands.registrationFailed', failedCommandIds.length, {
        commands: failedCommandIds.join(', '),
      }),
    );
  }
}

function formatK(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}
