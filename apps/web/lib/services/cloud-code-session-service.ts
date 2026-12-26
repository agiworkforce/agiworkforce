import 'server-only';

import { randomUUID } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  CLOUD_CODE_AGENT_STOP_REASONS,
  CLOUD_CODE_DEFAULT_TURN_MODE,
  CLOUD_CODE_LIMITS,
  CLOUD_CODE_NETWORK_ACCESS,
  CLOUD_CODE_SESSION_STATUS_FILTERS,
  NOTEBOOK_CELL_LANGUAGES,
  getPlanMaxSandboxes,
  planIncludesAgiCode,
  cloudCodeShareVisibilityFor,
  isCloudCodeShareVisibility,
  isCloudCodeTurnMode,
  type CloudCodeAgentStep,
  type CloudCodeAgentStopReason,
  type CloudCodeAgentTurnRecord,
  type CloudCodeChangeState,
  type CloudCodeChangedFile,
  type CloudCodeNetworkAccess,
  type CloudCodeNotebookFile,
  type CloudCodePullRequestResponse,
  type CloudCodeSession,
  type CloudCodeSessionChanges,
  type CloudCodeSessionState,
  type CloudCodeSessionStatusFilter,
  type CloudCodeTerminalEntry,
  type CreateCloudCodeSessionInput,
  type NotebookCellLanguage,
  type NotebookCellOutput,
} from '@agiworkforce/types';
import { formatBytes } from '@agiworkforce/utils/format';
import { logger } from '@/lib/logger';
import { recordExternalResourceReferences } from '@/lib/server/external-resource-references';
import { redactAuditedSecrets } from '@/lib/security/secrets-audit';
import { storableText } from '@/lib/storable-text';
import {
  CLOUD_CODE_COMMAND_DEADLINE_MS,
  resolveCloudCodeCommandDeadlineMs,
} from '@/lib/deadline-policy';
import { getE2BExecutor, killE2BSession } from '@/lib/e2b/runtime';
import { InvalidExtraEgressHostsError, normalizeExtraEgressHosts } from '@/lib/e2b/egress-hosts';
import { assertExtraEgressHostsResolveSafely } from '@/lib/e2b/egress-host-resolution';
import { confineWorkspacePath } from '@/lib/e2b/execution-tools';
import { workspaceFileOutcome, workspaceFolderOutcome } from '@/lib/e2b/sandbox-gone-guard';
import { tracedCodeAction } from '@/lib/observability/code-action-span';
import type { CommandExecutionResult, E2BExecutor, E2BGitExecutor } from '@/lib/e2b/types';
import {
  harnessCredentialSpecs,
  harnessIsProxyCovered,
  harnessProxyConfigFile,
  knownHarnessCommandIds,
  listCloudCodeRuntimes,
} from '@/lib/e2b/templates';
import { providerProxyBaseUrl } from '@/lib/e2b/provider-proxy';
import { managedCloudCodeSessionScope, type E2BSessionScope } from '@/lib/e2b/session-store';
import {
  CLOUD_CODE_ROUTE_FUNCTION_LIMIT_MS,
  CLOUD_CODE_SESSION_ROUTE_FUNCTION_LIMIT_MS,
} from './cloud-code-turn-budget';
import {
  GitHubAuthorizationRevokedError,
  GitHubInstallationUnverifiedError,
  GitHubPullRequestError,
  GitHubTemporarilyUnavailableError,
  createGitHubPullRequest,
  describeGitHubTemporaryFailure,
  describeGitHubTokenFailure,
  findOpenGitHubPullRequest,
  getGitHubRepositoryDefaultBranch,
  assertRepositoryIsVerified,
  getGitHubPullRequestStatus,
  getInstallationAccessToken,
  isGitHubAppConfigured,
  isGitHubInstallationLinkingAvailable,
  readPublicRepositoryToken,
  type GitHubPullRequest,
} from '@/lib/github-app';
import {
  canonicalGitHubRepositoryBranch,
  canonicalGitHubRepositoryUrl,
  type CloudCodePullRequestStatus,
} from '@agiworkforce/cloud-contracts';
import { getUserGithubInstallations } from '@/lib/user-connector-tools';
import {
  CLOUD_CODE_ENVIRONMENT_NOT_PROVISIONED_MESSAGE,
  CLOUD_CODE_PROVISIONING_FAILED_MESSAGE,
} from '@/lib/cloud-code-provisioning';
import {
  GITHUB_RECONNECT_REQUIRED_REASON,
  GitHubInstallationAccessError,
  describeGitHubInstallationRefusal,
  isGitHubPermissionGap,
  type GitHubAccessRefusal,
} from '@/lib/github-installation-access';
import { GitHubWriteAccessError, assertRepositoryIsWritable } from '@/lib/github-write-access';
import {
  buildCloudCodePullRequestBody,
  buildValidationSummary,
  cloudCodeTaskMetrics,
  verifyTaskCompletion,
  type CloudCodeCompletionVerdict,
  type CloudCodeTaskMetrics,
  type CloudCodeValidationSummary,
} from './cloud-code-result';
import { agentStepChange } from './cloud-code-step-change';
import {
  CHECKPOINT_SKIP_REASONS,
  isRestorableCheckpoint,
  normalizedWorkspacePath,
  restoreStepCheckpoint,
  type CloudCodeCheckpointSkipReason,
  type CloudCodeStepCheckpoint,
} from './cloud-code-step-checkpoint';

const MAX_TITLE_LENGTH = CLOUD_CODE_LIMITS.title;
const MAX_HARNESS_CREDENTIAL_LENGTH = 4_000;
const MAX_COMMAND_LENGTH = CLOUD_CODE_LIMITS.command;
const MAX_ERROR_LENGTH = 2_000;
const MAX_COMMIT_MESSAGE_LENGTH = CLOUD_CODE_LIMITS.commitMessage;
const MAX_NOTEBOOK_CELL_CODE_LENGTH = 50_000;
const MAX_NOTEBOOK_UPLOAD_BYTES = 10 * 1024 * 1024;
const GITHUB_INSTALLATION_TOKEN_USERNAME = 'x-access-token';
/**
 * Least privilege per operation. The clone and push credentials are written
 * inside the sandbox, so they carry the one permission that operation needs and
 * nothing else; the pull-request credential never leaves this process but is
 * narrowed on the same rule.
 */
const GITHUB_CLONE_PERMISSIONS = { contents: 'read' } as const;
const GITHUB_PUSH_PERMISSIONS = { contents: 'write' } as const;
const GITHUB_PULL_REQUEST_PERMISSIONS = { contents: 'read', pull_requests: 'write' } as const;
const GITHUB_PULL_REQUEST_STATUS_PERMISSIONS = { pull_requests: 'read', checks: 'read' } as const;
const GIT_DEFAULT_REMOTE = 'origin';
const DETACHED_HEAD_BRANCH = 'HEAD';
const GITHUB_REPOSITORY_URL_RE = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\.git$/;
const DEFAULT_WORKSPACE_PATH = '/home/user';
const REPOSITORY_WORKSPACE_PATH = '/home/user/project';
const REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;
const TURN_HISTORY_LIMIT = 50;
const STEP_HISTORY_LIMIT = 400;
const STEP_HISTORY_OUTPUT_LIMIT = 20_000;
const STEP_COMMAND_ARGUMENT_KEY = 'command';
const STEP_TARGET_ARGUMENT_KEY = 'path';
const AWAITING_APPROVAL_TURN_STATE = 'awaiting_approval';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Every repository session works on a branch of its own rather than on the ref
 * it cloned, so a push can never land on the base branch. Change the prefix
 * here and every session created after it follows.
 */
export const CLOUD_CODE_WORKING_BRANCH_PREFIX = 'agi/';
const WORKING_BRANCH_SLUG_MAX_LENGTH = 40;
const WORKING_BRANCH_SUFFIX_LENGTH = 8;

/**
 * How long past the holder's platform kill a lease still holds: the claim's
 * `now()` lands after the request started, and the margin also absorbs skew
 * between the database clock and the function's own.
 */
export const CLOUD_CODE_RUN_LEASE_MARGIN_SECONDS = 120;

/**
 * How long a run may hold a Code session before another run may take it over.
 *
 * A session is single-writer: a run flips it to `running` and flips it back in
 * a `finally`. That `finally` does not run when the platform kills the function
 * mid-turn, so without an expiry one killed turn wedges the session at
 * `running` forever and every later turn 409s on advice ("wait and try again")
 * that never comes true.
 *
 * The TTL must exceed the longest a legitimate holder can possibly run, or two
 * runs could drive one sandbox: opening Changes under a live turn would claim
 * the session and pause the sandbox beneath it. The holders are the agent and
 * approvals routes, killed at {@link CLOUD_CODE_ROUTE_FUNCTION_LIMIT_MS}, and
 * the other session routes, killed at
 * {@link CLOUD_CODE_SESSION_ROUTE_FUNCTION_LIMIT_MS}. The lease is derived from
 * the longer of the two, so raising a route's `maxDuration` (and the limit kept
 * in step with it) lengthens the lease too.
 *
 * Downward, this is the worst case a user waits after a killed turn before
 * their session is usable again, bounded, instead of permanent.
 */
export const CLOUD_CODE_RUN_LEASE_SECONDS =
  Math.ceil(
    Math.max(CLOUD_CODE_ROUTE_FUNCTION_LIMIT_MS, CLOUD_CODE_SESSION_ROUTE_FUNCTION_LIMIT_MS) /
      1_000,
  ) + CLOUD_CODE_RUN_LEASE_MARGIN_SECONDS;

/**
 * Session creation asks the plan once; an action that runs code or pushes asks
 * again, so an account that moved to a plan without Code cannot keep using a
 * session it opened before. Reading, discarding and closing stay open so the
 * work can still be reviewed and taken away.
 */
function assertPlanRunsCode(planTier: string, action: string): void {
  if (planIncludesAgiCode(planTier)) return;
  throw new CloudCodeLimitError(
    `Your plan does not include managed Code sessions, so this session can no longer ${action}. You can still review its changes or close it.`,
    0,
  );
}

/**
 * The sandbox scope of one Code session operation. The operation pauses the
 * sandbox before it returns, so its hold and timeout end when its route could
 * no longer be running rather than at the plan's longest sandbox run.
 */
function cloudCodeOperationScope(
  ...scope: Parameters<typeof managedCloudCodeSessionScope>
): E2BSessionScope {
  return {
    ...managedCloudCodeSessionScope(...scope),
    releaseByMs: Date.now() + CLOUD_CODE_SESSION_ROUTE_FUNCTION_LIMIT_MS,
  };
}

export interface CloudCodeRunClaim {
  session: CloudCodeSession;
  /**
   * Fences every later write by this run. A run that was reclaimed cannot flip
   * the session back to `ready` (or to `failed`) under the new holder, because
   * the row's token has moved on.
   */
  leaseToken: string;
}

export interface OpenedCloudCodeSession {
  session: CloudCodeSession;
  reused: boolean;
}

export interface CloudCodeOwner {
  userId: string;
  organizationId: string | null;
}

export class CloudCodeValidationError extends Error {
  constructor(
    message: string,
    readonly reason?: string,
  ) {
    super(message);
    this.name = 'CloudCodeValidationError';
  }
}

export class CloudCodeNotFoundError extends Error {
  constructor() {
    super('Code session not found');
    this.name = 'CloudCodeNotFoundError';
  }
}

export class CloudCodeConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CloudCodeConflictError';
  }
}

export class CloudCodeLimitError extends Error {
  constructor(
    message: string,
    readonly limit: number,
  ) {
    super(message);
    this.name = 'CloudCodeLimitError';
  }
}

/**
 * GitHub would not give this session's repository credential, and the reason is
 * one the reader can act on. A validation error, so a caller that already
 * handles those keeps working, with the typed refusal the API answers by.
 */
export class CloudCodeGithubAccessError extends CloudCodeValidationError {
  constructor(readonly refusal: GitHubAccessRefusal) {
    super(refusal.message, refusal.reason);
    this.name = 'CloudCodeGithubAccessError';
  }
}

export class CloudCodeUnavailableError extends Error {
  /**
   * The message was written for the reader, so the API delivers it instead of
   * "Service temporarily unavailable". Never set for text a sandbox or a
   * provider produced.
   */
  readonly userSafe: boolean;
  /** How long the source of the failure asked callers to wait, when it said. */
  readonly retryAfterSeconds: number | null;

  constructor(
    message = 'Managed Code environment is unavailable',
    userSafe = false,
    retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = 'CloudCodeUnavailableError';
    this.userSafe = userSafe;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** GitHub could not answer right now: the reader waits and tries again, nothing to reconnect. */
export class CloudCodeGithubUnavailableError extends CloudCodeUnavailableError {
  constructor(message: string, retryAfterSeconds: number | null) {
    super(message, true, retryAfterSeconds);
    this.name = 'CloudCodeGithubUnavailableError';
  }
}

export type GitFailureKind =
  | 'credentials'
  | 'repository_not_found'
  | 'branch_behind'
  | 'branch_protected'
  | 'file_too_large'
  | 'push_rule'
  | 'network'
  | 'unknown';

// Each pattern is one whole line in git's or GitHub's fixed wording, matched
// after the padding git adds to `remote:` lines is removed. Git colours none
// of these lines when stderr is a pipe, as it is in the sandbox.
// git: transport.c print_one_push_report ("[rejected]", "[remote rejected]",
// "non-fast-forward", "fetch first"), receive-pack.c ("pre-receive hook
// declined", "hook declined"), remote-curl.c discover_refs and prompt.c (the
// fatal lines), builtin/push.c (the summary line), sideband.c (the "remote: "
// prefix). GitHub docs: the GH006 line
// (About protected branches), the GH013 line (Enterprise Importer
// troubleshooting), the file size line (Conditions for large files).
// Ref names hold no spaces, so a branch name cannot supply a line's reason.
const GIT_REF_BEHIND = /^!\s+\[rejected\]\s+\S+\s+->\s+\S+\s+\((?:non-fast-forward|fetch first)\)$/;
const GIT_REF_REMOTE_REJECTED = /^!\s+\[remote rejected\]\s+\S+(?:\s+->\s+\S+)?\s+\((.+)\)$/;
const GIT_HOOK_DECLINED = new Set(['pre-receive hook declined', 'hook declined']);
const GITHUB_PROTECTED_BRANCH =
  /^remote:\s+(?:error:\s+)?GH006: Protected branch update failed for refs\/heads\//;
const GITHUB_RULE_VIOLATION =
  /^remote:\s+(?:error:\s+)?GH013: Repository rule violations found for refs\//;
const GITHUB_FILE_TOO_LARGE =
  /^remote:\s+error:\s+File .+ is [\d.]+ MB; this exceeds GitHub's file size limit of [\d.]+ MB$/;
const GIT_PUSH_SUMMARY = /^error: failed to push some refs to '/;
const GIT_TRANSPORT_FAILURES: ReadonlyArray<readonly [GitFailureKind, RegExp]> = [
  ['credentials', /^fatal: Authentication failed for '/],
  ['credentials', /^fatal: could not read Username for '/],
  ['credentials', /^fatal: unable to access '[^']*': The requested URL returned error: 40[13]$/],
  ['repository_not_found', /^fatal: repository '[^']*' not found$/],
  // The text after the URL is curl's and varies by version; a wording this
  // does not list falls to `unknown`, never to another cause.
  [
    'network',
    /^fatal: unable to access '[^']*': (?:Could not resolve host: |Failed to connect to |(?:Connection|Resolving|Operation) timed out after |The requested URL returned error: 5\d\d$)/,
  ],
];

const GIT_FAILURE_NEXT_MOVE: Readonly<Record<GitFailureKind, string>> = {
  credentials:
    'GitHub did not accept the connection for this repository. Check that the GitHub app still has access to it, then try again.',
  repository_not_found:
    'The repository could not be found with this connection. Check that it still exists and that the GitHub app can see it.',
  branch_behind:
    'The remote branch has commits this session does not have. Ask the agent to pull them in, then push again.',
  branch_protected:
    'This branch is protected and does not take a direct push. Push to another branch and open a pull request.',
  file_too_large:
    'A file in these commits is larger than GitHub accepts. Ask the agent to take it out of the commits, or track it with Git LFS, then push again.',
  push_rule:
    "A rule on the repository declined this push. Check the repository's rules for this branch, then ask the agent to change the commits or push them to another branch.",
  network: 'The repository host could not be reached. Try again in a moment.',
  unknown: 'Try again. If it keeps failing, start a new session.',
};

/** The cause git's output names, read only from git's verdict lines and the GitHub lines they confirm. */
export function classifyGitFailure(output: string): GitFailureKind {
  const lines = output.split(/\r\n|\r|\n/).map((line) => line.trim());
  if (lines.some((line) => GIT_REF_BEHIND.test(line))) return 'branch_behind';
  const remoteRejected = lines
    .map((line) => GIT_REF_REMOTE_REJECTED.exec(line)?.[1])
    .find((reason) => reason !== undefined);
  if (remoteRejected !== undefined) {
    if (lines.some((line) => GITHUB_PROTECTED_BRANCH.test(line))) return 'branch_protected';
    if (lines.some((line) => GITHUB_FILE_TOO_LARGE.test(line))) return 'file_too_large';
    if (lines.some((line) => GITHUB_RULE_VIOLATION.test(line))) return 'push_rule';
    return GIT_HOOK_DECLINED.has(remoteRejected) ? 'push_rule' : 'unknown';
  }
  // A transport that dies while listing refs ends git at once, with no summary
  // line (transport-helper.c get_refs_list); a failed pre-push hook is followed
  // by one, so a fatal line beside it may be the hook's own output.
  if (lines.some((line) => GIT_PUSH_SUMMARY.test(line))) return 'unknown';
  for (const [kind, pattern] of GIT_TRANSPORT_FAILURES) {
    if (lines.some((line) => pattern.test(line))) return kind;
  }
  return 'unknown';
}

const URL_USERINFO = /(\bhttps?:\/\/)[^\s/@]+@/gi;
const LOGGED_REASON_LENGTH = 500;

/** Failure text as it may be logged: URL userinfo and audited secret shapes removed, then capped. */
export function loggedReason(text: string): string {
  return redactAuditedSecrets(text.replace(URL_USERINFO, '$1')).slice(0, LOGGED_REASON_LENGTH);
}

const GIT_STEPS = [
  'Repository setup failed',
  'Working branch could not be created',
  'Workspace status could not be read',
  'Workspace diff could not be read',
  'Staging changes failed',
  'Commit failed',
  'Push failed',
  'Unpushed commits could not be listed',
  'Discarding new files failed',
  'Restoring files failed',
  'Deleting untracked files failed',
] as const;
export type GitStep = (typeof GIT_STEPS)[number];

const REMOTE_CONNECTION_KINDS: readonly GitFailureKind[] = [
  'credentials',
  'repository_not_found',
  'network',
];
/** The causes a step can have: only a clone or a push talks to the remote, and only a push can be refused. */
const GIT_STEP_KINDS: Readonly<Partial<Record<GitStep, ReadonlySet<GitFailureKind>>>> = {
  'Repository setup failed': new Set(REMOTE_CONNECTION_KINDS),
  'Push failed': new Set<GitFailureKind>([
    ...REMOTE_CONNECTION_KINDS,
    'branch_behind',
    'branch_protected',
    'file_too_large',
    'push_rule',
  ]),
};

function gitStepFailureMessage(step: GitStep, kind: GitFailureKind): string {
  return `${step}. ${GIT_FAILURE_NEXT_MOVE[kind]}`;
}

/**
 * A git step that failed. `gitAnswered` is true when git itself printed why:
 * the sandbox ran the command, so the session still works. A sandbox that
 * failed returns no stderr.
 */
class CloudCodeGitStepError extends CloudCodeUnavailableError {
  constructor(
    message: string,
    readonly gitAnswered: boolean,
  ) {
    super(message, true);
    this.name = 'CloudCodeGitStepError';
  }
}

/**
 * A git step that failed is reported as the step and the one move that fixes
 * it. `stderr` carries sandbox paths, remote URLs and curl internals, so it goes
 * to the log only, with credentials and URL userinfo removed first.
 */
export function gitStepFailure(
  step: GitStep,
  outcome: { error?: string; stderr?: string },
  context: Readonly<Record<string, unknown>>,
): CloudCodeGitStepError {
  // Only git's own output (stderr) names a kind. `error` is the sandbox's exit
  // line or a sandbox failure, whose "was not found" must not read as a
  // missing repository.
  const stderr = outcome.stderr ?? '';
  const output = [stderr, outcome.error].filter(Boolean).join('\n');
  const recognised = classifyGitFailure(stderr);
  const kind = GIT_STEP_KINDS[step]?.has(recognised) ? recognised : 'unknown';
  logger.warn({ ...context, step, kind, reason: loggedReason(output) }, '[code] git step failed');
  return new CloudCodeGitStepError(gitStepFailureMessage(step, kind), stderr.trim().length > 0);
}

/**
 * The closed set of sentences a session's `last_error` may hold. A write takes
 * only a {@link SessionFailureSentence} (a constant of this set, or what
 * {@link storedSessionFailure} returns), so raw text does not type-check, and
 * every read goes through {@link displayedSessionFailure}. Provider, sandbox,
 * database and stack text stays in the log. Rows written before this set
 * existed can hold such text; a read shows `unknown` for anything outside it.
 * The six operation sentences, `commandFailed` to `pushFailed`, are no longer
 * written, since a failed operation keeps its session; they stay so the rows
 * that hold one still show it.
 */
export const CLOUD_CODE_SESSION_FAILURES = {
  environmentNotProvisioned: CLOUD_CODE_ENVIRONMENT_NOT_PROVISIONED_MESSAGE,
  provisioningFailed: CLOUD_CODE_PROVISIONING_FAILED_MESSAGE,
  agentProxyNotConfigured: 'Coding agent proxy is not configured',
  agentProxyConfigurationFailed: 'Coding agent proxy configuration failed',
  environmentCannotClone: 'Managed Code environment cannot clone repositories',
  environmentNotAttached: 'Managed Code environment could not be attached',
  environmentEnded:
    'The environment this session ran in has ended and its files are gone, so this session stopped. Start a new session to keep working.',
  commandFailed:
    'The command could not be completed, so this session stopped. Start a new session to keep working.',
  cellFailed:
    'The code cell could not be run, so this session stopped. Start a new session to keep working.',
  fileUploadFailed:
    'The file could not be saved, so this session stopped. Start a new session to keep working.',
  fileListFailed:
    'The session files could not be listed, so this session stopped. Start a new session to keep working.',
  fileReadFailed:
    'The file could not be read, so this session stopped. Start a new session to keep working.',
  pushFailed:
    'The changes could not be committed and pushed, so this session stopped. Start a new session to keep working.',
  unknown: 'This session stopped because of an error. Start a new session to keep working.',
} as const;
export type CloudCodeSessionFailure = keyof typeof CLOUD_CODE_SESSION_FAILURES;

/** A sentence {@link storedSessionFailure} checked against the set, such as a git step's. */
type CheckedSessionFailure = string & { readonly __checkedSessionFailure: true };
type SessionFailureSentence =
  (typeof CLOUD_CODE_SESSION_FAILURES)[CloudCodeSessionFailure] | CheckedSessionFailure;

const RECOGNISED_SESSION_FAILURES: ReadonlySet<string> = new Set<string>([
  ...Object.values(CLOUD_CODE_SESSION_FAILURES),
  ...GIT_STEPS.flatMap((step) =>
    (Object.keys(GIT_FAILURE_NEXT_MOVE) as GitFailureKind[]).map((kind) =>
      gitStepFailureMessage(step, kind),
    ),
  ),
]);

/**
 * The fixed sentence a git step that git refused was reported with, for a
 * reader the session's owner may not be (a public GitHub thread). Null for any
 * other error, whatever its text, and for a step the sandbox failed, which
 * ends the session.
 */
export function gitStepFailureSentence(error: unknown): string | null {
  return error instanceof CloudCodeGitStepError &&
    error.gitAnswered &&
    RECOGNISED_SESSION_FAILURES.has(error.message)
    ? error.message
    : null;
}

/** The error's own sentence when it is one of the set, otherwise the fallback's. */
function storedSessionFailure(
  error: unknown,
  fallback: CloudCodeSessionFailure,
): SessionFailureSentence {
  const message = error instanceof Error ? error.message : '';
  return RECOGNISED_SESSION_FAILURES.has(message)
    ? (message as CheckedSessionFailure)
    : CLOUD_CODE_SESSION_FAILURES[fallback];
}

/** What a reader may see of a stored `last_error`: a sentence of the set, or `unknown`. */
export function displayedSessionFailure(stored: string | null): string | null {
  if (!stored) return null;
  return RECOGNISED_SESSION_FAILURES.has(stored) ? stored : CLOUD_CODE_SESSION_FAILURES.unknown;
}

interface SessionRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  organization_id: string | null;
  request_id: string;
  title: string;
  repository_url: string | null;
  network_access: string;
  runtime_id?: string | null;
  repository_branch?: string | null;
  extra_hosts?: string[] | null;
  state: string;
  workspace_path: string;
  working_branch?: string | null;
  base_branch?: string | null;
  pull_request_url?: string | null;
  pull_request_number?: number | string | null;
  archived_at?: string | Date | null;
  context_input_tokens?: number | string | null;
  context_output_tokens?: number | string | null;
  last_error: string | null;
  run_lease_token: string | null;
  run_lease_expires_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
  closed_at: string | Date | null;
  share_visibility?: string | null;
  share_token?: string | null;
  awaiting_approval?: boolean;
}

interface TerminalEntryRow extends Record<string, unknown> {
  id: string | number;
  session_id: string;
  command: string;
  stdout: string;
  stderr: string;
  exit_code: number;
  started_at: string | Date;
  completed_at: string | Date;
}

interface AgentTurnRow extends Record<string, unknown> {
  id: string;
  goal: string;
  mode?: string | null;
  state: string;
  stop_reason: string | null;
  steps_used: number;
  input_tokens?: number | string | null;
  output_tokens?: number | string | null;
  cancel_requested_at?: string | Date | null;
  final_message: string | null;
  error_message: string | null;
  created_at: string | Date;
  updated_at?: string | Date | null;
}

interface AgentStepRow extends Record<string, unknown> {
  turn_id: string;
  step_index: number;
  tool_name: string;
  tool_args: unknown;
  output: string | null;
  is_error: boolean;
  /** The workspace path a stored checkpoint is for, and whether it can be restored; never its content. */
  checkpoint_path: string | null;
  checkpoint_restorable: boolean | null;
}

interface ValidatedCreateInput {
  requestId: string;
  title: string;
  repositoryUrl: string | null;
  networkAccess: CloudCodeNetworkAccess;
  workspacePath: string;
  runtimeId: string | null;
  repositoryBranch: string | null;
  extraHosts: string[];
  harnessCredential: { envVar: string; value: string } | null;
  /** Set when the repository came from a connected installation rather than a URL. */
  installationId: number | null;
}

/**
 * The session id suffix is what keeps two sessions with the same title on the
 * same repository from claiming one branch, which would make the second push
 * either a fast-forward onto the first session's work or a rejection.
 */
export function cloudCodeWorkingBranchName(title: string, sessionId: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, WORKING_BRANCH_SLUG_MAX_LENGTH)
    .replace(/-+$/, '');
  const suffix = sessionId.replace(/-/g, '').slice(0, WORKING_BRANCH_SUFFIX_LENGTH);
  return `${CLOUD_CODE_WORKING_BRANCH_PREFIX}${slug ? `${slug}-` : ''}${suffix}`;
}

function countValue(value: number | string | null | undefined): number {
  const parsed = typeof value === 'string' ? Number(value) : (value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function iso(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid Code session timestamp');
  return date.toISOString();
}

function asNetworkAccess(value: string): CloudCodeNetworkAccess {
  if ((CLOUD_CODE_NETWORK_ACCESS as readonly string[]).includes(value)) {
    return value as CloudCodeNetworkAccess;
  }
  throw new Error(`Invalid Code session network policy: ${value}`);
}

function asSessionState(value: string): CloudCodeSession['state'] {
  if (['provisioning', 'ready', 'running', 'failed', 'closed'].includes(value)) {
    return value as CloudCodeSession['state'];
  }
  throw new Error(`Invalid Code session state: ${value}`);
}

export function mapCloudCodeSession(row: SessionRow): CloudCodeSession {
  return {
    id: row.id,
    title: row.title,
    repositoryUrl: row.repository_url,
    repositoryBranch: row.repository_branch ?? null,
    networkAccess: asNetworkAccess(row.network_access),
    runtimeId: row.runtime_id ?? null,
    extraHosts: row.extra_hosts ?? [],
    state: asSessionState(row.state),
    workspacePath: row.workspace_path,
    workingBranch: row.working_branch ?? null,
    baseBranch: row.base_branch ?? null,
    pullRequestUrl: row.pull_request_url ?? null,
    pullRequestNumber: countValue(row.pull_request_number) || null,
    ...(typeof row.awaiting_approval === 'boolean'
      ? { awaitingApproval: row.awaiting_approval }
      : {}),
    archivedAt: row.archived_at ? iso(row.archived_at) : null,
    contextInputTokens: countValue(row.context_input_tokens),
    contextOutputTokens: countValue(row.context_output_tokens),
    lastError: displayedSessionFailure(row.last_error),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    closedAt: row.closed_at ? iso(row.closed_at) : null,
    shareVisibility: isCloudCodeShareVisibility(row.share_visibility)
      ? row.share_visibility
      : 'private',
    shareAudience: cloudCodeShareVisibilityFor(row.organization_id),
    shareToken: row.share_token ?? null,
  };
}

export function mapCloudCodeTerminalEntry(row: TerminalEntryRow): CloudCodeTerminalEntry {
  return {
    id: String(row.id),
    sessionId: row.session_id,
    command: row.command,
    stdout: row.stdout,
    stderr: row.stderr,
    exitCode: row.exit_code,
    startedAt: iso(row.started_at),
    completedAt: iso(row.completed_at),
  };
}

/**
 * The line a step row shows in the transcript: the shell command a command tool
 * ran, or the tool and the path a file tool touched. Null when the arguments
 * carry neither, and the transcript then shows the tool name alone.
 */
export function agentStepLabel(toolName: string, toolArgs: unknown): string | null {
  if (!toolArgs || typeof toolArgs !== 'object' || Array.isArray(toolArgs)) return null;
  const args = toolArgs as Record<string, unknown>;
  const command = args[STEP_COMMAND_ARGUMENT_KEY];
  if (typeof command === 'string' && command.length > 0) return command;
  const target = args[STEP_TARGET_ARGUMENT_KEY];
  if (typeof target === 'string' && target.length > 0) return `${toolName} ${target}`;
  return null;
}

function asStopReason(value: string | null, state: string): CloudCodeAgentStopReason | null {
  if (value && (CLOUD_CODE_AGENT_STOP_REASONS as readonly string[]).includes(value)) {
    return value as CloudCodeAgentStopReason;
  }
  return state === AWAITING_APPROVAL_TURN_STATE ? AWAITING_APPROVAL_TURN_STATE : null;
}

function historyOutput(output: string | null): string {
  const text = output ?? '';
  if (text.length <= STEP_HISTORY_OUTPUT_LIMIT) return text;
  return text.slice(0, STEP_HISTORY_OUTPUT_LIMIT);
}

const TURN_COLUMNS = `id, goal, mode, state, stop_reason, steps_used, input_tokens, output_tokens,
            cancel_requested_at, final_message, error_message, created_at, updated_at`;

async function attachTurnSteps(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  turnRows: AgentTurnRow[],
): Promise<CloudCodeAgentTurnRecord[]> {
  if (turnRows.length === 0) return [];

  const scopedTurns = ownerSql(owner, 2, 't');
  const idPlaceholders = turnRows.map((_, index) => `$${4 + index}`).join(', ');
  const stepRows = await db.query<AgentStepRow>(
    `select s.turn_id, s.step_index, s.tool_name, s.tool_args, s.output, s.is_error,
            s.checkpoint ->> 'path' as checkpoint_path,
            case when s.checkpoint is null then null
                 else (s.checkpoint -> 'skipped') is null end as checkpoint_restorable
       from cloud_code_agent_steps s
       join cloud_code_agent_turns t on t.id = s.turn_id
      where t.session_id = $1 and ${scopedTurns.clause} and t.id in (${idPlaceholders})
      order by s.turn_id, s.step_index asc
      limit ${STEP_HISTORY_LIMIT}`,
    [sessionId, ...scopedTurns.params, ...turnRows.map((row) => row.id)],
  );

  // A turn is undone to how each file stood before its first write, so a file can be put back only
  // when the earliest checkpoint for its path is a restorable one.
  const restorableByTurn = new Map<string, Map<string, boolean>>();
  for (const row of stepRows) {
    if (row.checkpoint_path === null || row.checkpoint_restorable === null) continue;
    const restorable = restorableByTurn.get(row.turn_id) ?? new Map<string, boolean>();
    if (!restorable.has(row.checkpoint_path))
      restorable.set(row.checkpoint_path, row.checkpoint_restorable);
    restorableByTurn.set(row.turn_id, restorable);
  }

  const stepsByTurn = new Map<string, CloudCodeAgentStep[]>();
  for (const row of stepRows) {
    const steps = stepsByTurn.get(row.turn_id) ?? [];
    const output = historyOutput(row.output);
    const found = agentStepChange(row.tool_name, row.tool_args, {
      output,
      isError: row.is_error,
    });
    const changed = found ? normalizedWorkspacePath(found.path) : null;
    const change =
      found && changed !== null && restorableByTurn.get(row.turn_id)?.get(changed) === true
        ? { ...found, undoable: true }
        : found;
    steps.push({
      index: row.step_index,
      toolName: row.tool_name,
      label: agentStepLabel(row.tool_name, row.tool_args),
      output,
      isError: row.is_error,
      ...(change ? { change } : {}),
    });
    stepsByTurn.set(row.turn_id, steps);
  }

  return turnRows.map((row) => ({
    turnId: row.id,
    goal: row.goal,
    mode: isCloudCodeTurnMode(row.mode) ? row.mode : CLOUD_CODE_DEFAULT_TURN_MODE,
    stopReason: asStopReason(row.stop_reason, row.state),
    stepsUsed: row.steps_used,
    inputTokens: countValue(row.input_tokens),
    outputTokens: countValue(row.output_tokens),
    cancelRequestedAt: row.cancel_requested_at ? iso(row.cancel_requested_at) : null,
    finalMessage: row.final_message ?? '',
    errorMessage: row.error_message,
    createdAt: iso(row.created_at),
    ...(row.updated_at ? { updatedAt: iso(row.updated_at) } : {}),
    steps: stepsByTurn.get(row.id) ?? [],
  }));
}

export interface CloudCodeAgentTurnWindow {
  turns: CloudCodeAgentTurnRecord[];
  truncated: boolean;
}

/**
 * The newest turns of a session, oldest first, and whether older ones were
 * left out. The newest window is the one a transcript, a result verdict and a
 * reader that wants the latest outcome all need; the oldest turns are the ones
 * a bounded read may drop.
 */
export async function readCloudCodeAgentTurnWindow(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<CloudCodeAgentTurnWindow> {
  validateCloudCodeSessionId(sessionId);
  const scoped = ownerSql(owner, 2);
  const newestFirst = await db.query<AgentTurnRow>(
    `select ${TURN_COLUMNS}
       from cloud_code_agent_turns
      where session_id = $1 and ${scoped.clause}
      order by created_at desc, id desc
      limit ${TURN_HISTORY_LIMIT + 1}`,
    [sessionId, ...scoped.params],
  );
  const truncated = newestFirst.length > TURN_HISTORY_LIMIT;
  const window = newestFirst.slice(0, TURN_HISTORY_LIMIT).reverse();
  return { turns: await attachTurnSteps(db, owner, sessionId, window), truncated };
}

export async function listCloudCodeAgentTurns(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<CloudCodeAgentTurnRecord[]> {
  return (await readCloudCodeAgentTurnWindow(db, owner, sessionId)).turns;
}

/**
 * One turn by id, however many turns the session has. A caller waiting on a
 * specific turn must not look for it in the bounded transcript window.
 */
export async function getCloudCodeAgentTurn(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  turnId: string,
): Promise<CloudCodeAgentTurnRecord | null> {
  validateCloudCodeSessionId(sessionId);
  if (!UUID_RE.test(turnId)) return null;
  const scoped = ownerSql(owner, 3);
  const rows = await db.query<AgentTurnRow>(
    `select ${TURN_COLUMNS}
       from cloud_code_agent_turns
      where session_id = $1 and id = $2 and ${scoped.clause}`,
    [sessionId, turnId, ...scoped.params],
  );
  const [turn] = await attachTurnSteps(db, owner, sessionId, rows.slice(0, 1));
  return turn ?? null;
}

function validateRepositoryUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw new CloudCodeValidationError('Repository URL must be a valid HTTPS GitHub URL');
  }
  const parsed = canonicalGitHubRepositoryUrl(value);
  if (parsed.ok) return parsed.url;
  if (parsed.reason === 'length') {
    throw new CloudCodeValidationError('Repository URL must be at most 500 characters');
  }
  if (parsed.reason === 'invalid') {
    throw new CloudCodeValidationError('Repository URL must be a valid HTTPS GitHub URL');
  }
  throw new CloudCodeValidationError(
    'Only public HTTPS GitHub repository URLs in owner/repository form are supported',
  );
}

const GITHUB_FULL_NAME_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

interface ValidatedRepositoryReference {
  installationId: number;
  repositoryUrl: string;
  branch: string | null;
}

function validateRepositoryReference(value: unknown): ValidatedRepositoryReference | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new CloudCodeValidationError('repository must be an object');
  }
  const record = value as Record<string, unknown>;
  const installationId = record['installationId'];
  if (
    typeof installationId !== 'number' ||
    !Number.isSafeInteger(installationId) ||
    installationId <= 0
  ) {
    throw new CloudCodeValidationError('repository.installationId must be a positive integer');
  }
  const fullName = typeof record['fullName'] === 'string' ? record['fullName'].trim() : '';
  if (!GITHUB_FULL_NAME_RE.test(fullName) || fullName.endsWith('.git')) {
    throw new CloudCodeValidationError('repository.fullName must be in owner/repository form');
  }
  return {
    installationId,
    repositoryUrl: `https://github.com/${fullName}.git`,
    branch: validateRepositoryBranch(
      typeof record['branch'] === 'string' ? record['branch'] : null,
    ),
  };
}

/**
 * Accept only refs that cannot be mistaken for a git option.
 *
 * `--branch` has to precede the `--` that protects the URL, so the ref reaches
 * git as its own argv element: shell quoting does not stop `--upload-pack=...`
 * from being read as a flag. Requiring an alphanumeric first character removes
 * that whole class, and the rest follows git-check-ref-format.
 */
const GIT_REF_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,254}$/;

function validateRepositoryBranch(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new CloudCodeValidationError(
      'Branch must be a plain git ref: letters, digits, dot, dash, underscore and slash, starting with a letter or digit.',
    );
  }
  const parsed = canonicalGitHubRepositoryBranch(value);
  if (!parsed.ok) {
    throw new CloudCodeValidationError(
      'Branch must be a plain git ref: letters, digits, dot, dash, underscore and slash, starting with a letter or digit.',
    );
  }
  return parsed.branch;
}

function resolveExplicitHarnessCredential(
  runtimeId: string | null,
  rawCredential: CreateCloudCodeSessionInput['harnessCredential'],
): { envVar: string; value: string } | null {
  if (rawCredential === undefined || rawCredential === null) return null;
  const value = typeof rawCredential === 'string' ? rawCredential.trim() : '';
  if (!value || value.length > MAX_HARNESS_CREDENTIAL_LENGTH) {
    throw new CloudCodeValidationError(
      `harnessCredential must be 1–${MAX_HARNESS_CREDENTIAL_LENGTH} characters`,
    );
  }
  if (!runtimeId) {
    throw new CloudCodeValidationError('harnessCredential requires a runtimeId');
  }
  const specs = harnessCredentialSpecs(runtimeId);
  if (specs.length !== 1) {
    throw new CloudCodeValidationError(
      'harnessCredential is only supported for a coding agent with exactly one provider credential',
    );
  }
  return { envVar: specs[0]!.envVar, value };
}

export function validateCreateCloudCodeSession(
  input: CreateCloudCodeSessionInput,
): ValidatedCreateInput {
  if (!REQUEST_ID_RE.test(input.requestId ?? '')) {
    throw new CloudCodeValidationError('requestId must be 8–128 URL-safe characters');
  }
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title || title.length > MAX_TITLE_LENGTH) {
    throw new CloudCodeValidationError(`Title must be 1–${MAX_TITLE_LENGTH} characters`);
  }
  if (!(CLOUD_CODE_NETWORK_ACCESS as readonly unknown[]).includes(input.networkAccess)) {
    throw new CloudCodeValidationError('networkAccess must be none, trusted, or full');
  }
  if (input.networkAccess === 'full' && input.fullNetworkAcknowledged !== true) {
    throw new CloudCodeValidationError(
      'Full internet access requires explicit acknowledgement of unrestricted egress',
    );
  }
  const reference = validateRepositoryReference(input.repository);
  const requestedUrl = validateRepositoryUrl(input.repositoryUrl);
  if (reference && requestedUrl && requestedUrl !== reference.repositoryUrl) {
    throw new CloudCodeValidationError(
      'repository and repositoryUrl name different repositories; send one of them',
    );
  }
  const repositoryUrl = reference?.repositoryUrl ?? requestedUrl;
  const repositoryBranch = reference
    ? (reference.branch ?? validateRepositoryBranch(input.repositoryBranch))
    : validateRepositoryBranch(input.repositoryBranch);
  if (repositoryBranch && !repositoryUrl) {
    throw new CloudCodeValidationError('A branch needs a repository to clone it from');
  }
  if (repositoryUrl && input.networkAccess === 'none') {
    throw new CloudCodeValidationError(
      'Repository setup requires Trusted hosts or Full internet access',
    );
  }
  let extraHosts: string[];
  try {
    extraHosts = normalizeExtraEgressHosts(input.extraHosts);
  } catch (error) {
    if (error instanceof InvalidExtraEgressHostsError) {
      throw new CloudCodeValidationError(error.message);
    }
    throw error;
  }
  // Checked against the live catalogue in createCloudCodeSession, which can
  // await; this stays synchronous for the callers that only shape-check.
  const runtimeId = typeof input.runtimeId === 'string' ? input.runtimeId.trim() || null : null;
  return {
    requestId: input.requestId,
    title,
    repositoryUrl,
    networkAccess: input.networkAccess,
    workspacePath: repositoryUrl ? REPOSITORY_WORKSPACE_PATH : DEFAULT_WORKSPACE_PATH,
    runtimeId,
    repositoryBranch,
    extraHosts,
    harnessCredential: resolveExplicitHarnessCredential(runtimeId, input.harnessCredential),
    installationId: reference?.installationId ?? null,
  };
}

/**
 * A requested image must be one the account actually has.
 *
 * Rejected rather than quietly replaced with the default: a session built from
 * a different image than the one asked for is a silent lie about what the code
 * will run against.
 */
async function assertRuntimeIsAvailable(runtimeId: string | null): Promise<void> {
  if (!runtimeId) return;
  const runtimes = await listCloudCodeRuntimes();
  if (runtimes.some((runtime) => runtime.id === runtimeId)) return;
  throw new CloudCodeValidationError(
    runtimes.length === 0
      ? 'No sandbox images are available for this account, so one cannot be chosen.'
      : 'That sandbox image is not available for this account.',
  );
}

export function validateCloudCodeSessionId(sessionId: string): string {
  if (!UUID_RE.test(sessionId)) throw new CloudCodeNotFoundError();
  return sessionId;
}

function ownerSql(
  owner: CloudCodeOwner,
  startIndex: number,
  alias = '',
): {
  clause: string;
  params: [string, string | null];
} {
  const column = alias ? `${alias}.` : '';
  return {
    clause: `${column}user_id = $${startIndex} and ${column}organization_id is not distinct from $${startIndex + 1}`,
    params: [owner.userId, owner.organizationId],
  };
}

function cloudCodeQuotaLockKey(owner: CloudCodeOwner): string {
  return `${owner.organizationId ?? '-'}:${owner.userId}`;
}

const SANDBOX_SLOTS_FULL_MESSAGE =
  "Your plan's cloud sandboxes are all in use. Close a Code session you have finished with, then try again.";

const SESSION_STATUS_PREDICATES: Record<CloudCodeSessionStatusFilter, string> = {
  all: 'true',
  open: "archived_at is null and state <> 'closed'",
  closed: "archived_at is null and state = 'closed'",
  archived: 'archived_at is not null',
};

export function asCloudCodeSessionStatusFilter(value: unknown): CloudCodeSessionStatusFilter {
  if (value === undefined || value === null || value === '') return 'all';
  if ((CLOUD_CODE_SESSION_STATUS_FILTERS as readonly unknown[]).includes(value)) {
    return value as CloudCodeSessionStatusFilter;
  }
  throw new CloudCodeValidationError(
    `status must be one of ${CLOUD_CODE_SESSION_STATUS_FILTERS.join(', ')}`,
  );
}

/**
 * Whether each session has an approval its owner can still answer. The turn is
 * matched on its own owner columns as well as its session, so a row that
 * belongs to anyone else never counts, and one that expired or whose turn has
 * ended does not either.
 */
const SESSION_READ_COLUMNS = `*, exists (
         select 1
           from cloud_code_agent_turns t
           join cloud_code_agent_approvals a on a.turn_id = t.id
          where t.session_id = cloud_code_sessions.id
            and t.user_id = cloud_code_sessions.user_id
            and t.organization_id is not distinct from cloud_code_sessions.organization_id
            and t.state = '${AWAITING_APPROVAL_TURN_STATE}'
            and a.state = 'pending'
            and a.expires_at > now()
       ) as awaiting_approval`;

export async function listCloudCodeSessions(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  status: CloudCodeSessionStatusFilter = 'all',
): Promise<CloudCodeSession[]> {
  const scoped = ownerSql(owner, 1);
  const rows = await db.query<SessionRow>(
    `select ${SESSION_READ_COLUMNS}
       from cloud_code_sessions
      where ${scoped.clause}
        and ${SESSION_STATUS_PREDICATES[status]}
      order by updated_at desc
      limit 100`,
    scoped.params,
  );
  return rows.map(mapCloudCodeSession);
}

export async function getCloudCodeSession(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<CloudCodeSession> {
  validateCloudCodeSessionId(sessionId);
  const scoped = ownerSql(owner, 2);
  const rows = await db.query<SessionRow>(
    `select ${SESSION_READ_COLUMNS}
       from cloud_code_sessions
      where id = $1 and ${scoped.clause}
      limit 1`,
    [sessionId, ...scoped.params],
  );
  const row = rows[0];
  if (!row) throw new CloudCodeNotFoundError();
  return mapCloudCodeSession(row);
}

/**
 * The funding organization a session was created under, for a caller that
 * authenticates the user without already knowing it (the provider-proxy
 * route: a session-scoped bearer token, not a workspace-selecting browser
 * request). {@link getCloudCodeSession} cannot serve this, its own owner
 * filter requires the organization id as an input. Scoped by user id alone,
 * the same trust level {@link getE2BSession} already applies to this caller.
 */
export async function resolveCloudCodeSessionOwnerOrganizationId(
  db: DatabaseAdapter,
  userId: string,
  sessionId: string,
): Promise<string | null> {
  if (!UUID_RE.test(sessionId)) return null;
  const rows = await db.query<{ organization_id: string | null }>(
    `select organization_id
       from cloud_code_sessions
      where id = $1 and user_id = $2
      limit 1`,
    [sessionId, userId],
  );
  return rows[0]?.organization_id ?? null;
}

export async function listCloudCodeTerminalEntries(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<CloudCodeTerminalEntry[]> {
  validateCloudCodeSessionId(sessionId);
  const scoped = ownerSql(owner, 2);
  const rows = await db.query<TerminalEntryRow>(
    `select id, session_id, command, stdout, stderr, exit_code, started_at, completed_at
       from cloud_code_terminal_entries
      where session_id = $1 and ${scoped.clause}
      order by id asc
      limit 200`,
    [sessionId, ...scoped.params],
  );
  return rows.map(mapCloudCodeTerminalEntry);
}

async function updateSessionState(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  state: CloudCodeSession['state'],
  lastError: SessionFailureSentence | null,
): Promise<CloudCodeSession> {
  const scoped = ownerSql(owner, 4);
  const rows = await db.query<SessionRow>(
    `update cloud_code_sessions
        set state = $2,
            last_error = $3,
            run_lease_token = null,
            run_lease_expires_at = null,
            updated_at = now(),
            closed_at = case when $2 = 'closed' then now() else closed_at end
      where id = $1 and ${scoped.clause}
      returning *`,
    [sessionId, state, lastError?.slice(0, MAX_ERROR_LENGTH) ?? null, ...scoped.params],
  );
  const row = rows[0];
  if (!row) throw new CloudCodeNotFoundError();
  return mapCloudCodeSession(row);
}

/**
 * Every transition here leaves the session unleased, so `state = 'running'`
 * always implies a live lease row. Acquiring a lease is the one exception and
 * has its own statement in `claimCloudCodeSessionForRun`.
 *
 * `leaseToken`, when given, fences the write to the run that holds the session:
 * a run that has already been reclaimed matches no row and returns null instead
 * of trampling the new holder.
 */
async function transitionSessionState(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  expectedStates: CloudCodeSession['state'][],
  state: CloudCodeSession['state'],
  lastError: SessionFailureSentence | null,
  leaseToken?: string,
): Promise<CloudCodeSession | null> {
  const scoped = ownerSql(owner, 5);
  const rows = await db.query<SessionRow>(
    `update cloud_code_sessions
        set state = $2,
            last_error = $3,
            run_lease_token = null,
            run_lease_expires_at = null,
            updated_at = now()
      where id = $1
        and state = any($4::text[])
        and ${scoped.clause}${leaseToken ? ' and run_lease_token = $7' : ''}
      returning *`,
    [
      sessionId,
      state,
      lastError?.slice(0, MAX_ERROR_LENGTH) ?? null,
      expectedStates,
      ...scoped.params,
      ...(leaseToken ? [leaseToken] : []),
    ],
  );
  return rows[0] ? mapCloudCodeSession(rows[0]) : null;
}

async function failSessionIfOpen(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  message: SessionFailureSentence,
  leaseToken?: string,
): Promise<void> {
  await transitionSessionState(
    db,
    owner,
    sessionId,
    ['provisioning', 'ready', 'running'],
    'failed',
    message,
    leaseToken,
  );
}

/**
 * Answers an error an operation hit after its sandbox was attached. The session
 * stays open: only a gone sandbox ends it, and the next attach finds that out.
 * Failing it here would leave the uncommitted work out of reach over an error
 * the workspace had no part in, since a failed session can only be closed and
 * closing it kills the sandbox. The error's text reaches the log only.
 */
async function releaseSessionAfterError(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  error: unknown,
  operation: string,
  leaseToken: string,
): Promise<void> {
  logger.warn(
    {
      userId: owner.userId,
      sessionId,
      operation,
      errorName: error instanceof Error ? error.name : typeof error,
      reason: loggedReason(error instanceof Error ? error.message : String(error)),
    },
    '[code] session operation failed; keeping the session',
  );
  await releaseCloudCodeSessionAfterRun(db, owner, sessionId, leaseToken).catch(
    (releaseError: unknown) => {
      logger.error(
        { error: releaseError, sessionId },
        '[code] session release after a failed operation failed; its lease expires on its own',
      );
    },
  );
}

/**
 * The session's sandbox, and whether it is gone. Only the provisioning call
 * creates a Code session's sandbox; one the reclaim sweep or the mapping's
 * expiry took went with the clone and its commits.
 */
export async function attachCloudCodeSessionSandbox(
  scope: E2BSessionScope,
): Promise<{ executor: E2BExecutor | null; ended: boolean }> {
  let ended = false;
  const executor = await getE2BExecutor(scope, (cause) => {
    if (cause === 'sandbox-ended') ended = true;
  });
  return { executor, ended };
}

/**
 * Ends a session whose sandbox is gone, saying so, since another try cannot
 * bring back the files it held. Every caller that attaches a session's sandbox
 * under its run lease answers a gone sandbox through this.
 */
export async function endCloudCodeSessionWithEndedEnvironment(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  leaseToken: string,
): Promise<never> {
  const failure = CLOUD_CODE_SESSION_FAILURES.environmentEnded;
  await failSessionIfOpen(db, owner, sessionId, failure, leaseToken);
  throw new CloudCodeUnavailableError(failure, true);
}

/**
 * Answers an attach that gave no executor. Only a gone sandbox ends the
 * session. Any other refusal (a connect or a store read that failed, a quota, a
 * policy) releases it, because the runtime kept the sandbox and its mapping and
 * the next attempt can attach; failing it would make the person close it, and
 * closing it kills that sandbox.
 */
async function refuseDetachedSession(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  ended: boolean,
  leaseToken: string,
): Promise<never> {
  if (ended) return endCloudCodeSessionWithEndedEnvironment(db, owner, sessionId, leaseToken);
  await releaseCloudCodeSessionAfterRun(db, owner, sessionId, leaseToken);
  throw new CloudCodeUnavailableError(CLOUD_CODE_SESSION_FAILURES.environmentNotAttached);
}

async function findByRequestId(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  requestId: string,
): Promise<SessionRow | null> {
  const scoped = ownerSql(owner, 2);
  const rows = await db.query<SessionRow>(
    `select *
       from cloud_code_sessions
      where request_id = $1 and ${scoped.clause}
      limit 1`,
    [requestId, ...scoped.params],
  );
  return rows[0] ?? null;
}

function sameExtraHosts(stored: string[] | null | undefined, requested: string[]): boolean {
  const storedSorted = [...(stored ?? [])].sort();
  const requestedSorted = [...requested].sort();
  return (
    storedSorted.length === requestedSorted.length &&
    storedSorted.every((host, index) => host === requestedSorted[index])
  );
}

function sameCreateRequest(row: SessionRow, input: ValidatedCreateInput): boolean {
  return (
    row.title === input.title &&
    row.repository_url === input.repositoryUrl &&
    row.network_access === input.networkAccess &&
    (row.runtime_id ?? null) === input.runtimeId &&
    (row.repository_branch ?? null) === input.repositoryBranch &&
    sameExtraHosts(row.extra_hosts, input.extraHosts)
  );
}

interface GitHubCloneCredential {
  username: string;
  password: string;
}

function parseGithubRepositoryUrl(url: string): { owner: string; repo: string } | null {
  const match = GITHUB_REPOSITORY_URL_RE.exec(url);
  return match ? { owner: match[1]!, repo: match[2]! } : null;
}

/**
 * `preferredInstallationId` is a caller-supplied number, so it is honoured only
 * when it is one of this user's own verified installations. Passing it straight
 * to {@link getInstallationAccessToken}, which checks ownership verification but
 * not ownership, would mint a token for another account's installation.
 *
 * The credential this returns is materialised INSIDE the sandbox: the git
 * helper writes it into the workspace `.git/config` for the length of an
 * operation, in a filesystem that by design runs repository code and
 * model-directed commands. An unscoped installation token there carries every
 * permission on every repository the installation covers, and `github.com` is
 * on the sandbox's own egress allowlist, so reading it is the whole attack.
 * It is therefore narrowed to this one repository and to `contents: write`,
 * and to a repository the linking account proved it can reach.
 */
interface GithubRepositoryInstallation {
  installationId: number;
  repo: string;
  fullName: string;
  verifiedRepositories: string[] | null;
  writableRepositories: string[] | null;
}

async function resolveGithubInstallationForRepository(
  userId: string,
  repositoryUrl: string,
  preferredInstallationId?: number | null,
): Promise<GithubRepositoryInstallation | null> {
  if (!isGitHubInstallationLinkingAvailable() || !isGitHubAppConfigured()) return null;
  const parsed = parseGithubRepositoryUrl(repositoryUrl);
  if (!parsed) return null;
  const installations = await getUserGithubInstallations(userId);
  if (installations.length === 0) return null;
  const preferred = preferredInstallationId
    ? installations.find((installation) => installation.installationId === preferredInstallationId)
    : undefined;
  if (preferredInstallationId && !preferred) return null;
  // An installation covers only its own account's repositories. A URL owned by
  // anyone else (someone's public repository pasted by URL) gets no installation,
  // and so no credential: it clones anonymously, as it would with none linked.
  const fullName = `${parsed.owner}/${parsed.repo}`.toLowerCase();
  const match =
    preferred ??
    installations.find(
      (installation) => installation.login.toLowerCase() === parsed.owner.toLowerCase(),
    ) ??
    installations.find((installation) =>
      installation.verifiedRepositories?.some((name) => name.toLowerCase() === fullName),
    );
  if (!match) return null;
  return {
    installationId: match.installationId,
    repo: parsed.repo,
    fullName: `${parsed.owner}/${parsed.repo}`,
    verifiedRepositories: match.verifiedRepositories,
    writableRepositories: match.writableRepositories ?? null,
  };
}

/**
 * Refuses a repository the linking GitHub account never proved it can reach,
 * before a sandbox exists to clone it into.
 */
async function assertRepositoryIsClonable(
  userId: string,
  repositoryUrl: string | null,
  preferredInstallationId?: number | null,
): Promise<void> {
  if (!repositoryUrl) return;
  const match = await resolveGithubInstallationForRepository(
    userId,
    repositoryUrl,
    preferredInstallationId,
  );
  if (!match) return;
  assertMatchIsVerified(match);
}

/** A repository the link never proved is a refusal the reader can act on, not a server fault. */
function assertMatchIsVerified(match: GithubRepositoryInstallation): void {
  try {
    assertRepositoryIsVerified(match.installationId, match.verifiedRepositories, match.fullName);
  } catch (error) {
    if (error instanceof GitHubInstallationUnverifiedError) {
      throw new CloudCodeValidationError(error.message, GITHUB_RECONNECT_REQUIRED_REASON);
    }
    throw new CloudCodeValidationError(
      error instanceof Error ? error.message : 'That repository is not one this account proved',
    );
  }
}

/** The installation cannot grant the permission, and the repository is public, so it is read with no credential. */
const PUBLIC_REPOSITORY_CLONE = 'public' as const;

async function resolveGithubCloneCredential(
  userId: string,
  repositoryUrl: string,
  permissions: Readonly<Record<string, 'read' | 'write'>>,
  preferredInstallationId: number | null | undefined,
  options: { publicFallback: true },
): Promise<GitHubCloneCredential | typeof PUBLIC_REPOSITORY_CLONE | null>;
async function resolveGithubCloneCredential(
  userId: string,
  repositoryUrl: string,
  permissions: Readonly<Record<string, 'read' | 'write'>>,
  preferredInstallationId?: number | null,
): Promise<GitHubCloneCredential | null>;
async function resolveGithubCloneCredential(
  userId: string,
  repositoryUrl: string,
  permissions: Readonly<Record<string, 'read' | 'write'>>,
  preferredInstallationId?: number | null,
  options?: { publicFallback: true },
): Promise<GitHubCloneCredential | typeof PUBLIC_REPOSITORY_CLONE | null> {
  const match = await resolveGithubInstallationForRepository(
    userId,
    repositoryUrl,
    preferredInstallationId,
  );
  if (!match) return null;
  assertMatchIsVerified(match);
  if (Object.values(permissions).includes('write')) {
    try {
      assertRepositoryIsWritable(match.installationId, match.writableRepositories, match.fullName);
    } catch (error) {
      if (error instanceof GitHubWriteAccessError) {
        throw new CloudCodeValidationError(error.message, error.reason);
      }
      throw error;
    }
  }
  let password: string;
  try {
    password = await getInstallationAccessToken(match.installationId, {
      repositories: [match.repo],
      permissions,
    });
  } catch (error) {
    if (error instanceof GitHubInstallationAccessError) {
      logger.warn(
        {
          err: error,
          userId,
          installationId: match.installationId,
          repository: match.fullName,
          kind: error.kind,
          githubMessage: error.detail.message,
          documentationUrl: error.detail.documentationUrl,
        },
        '[code] GitHub refused the repository credential',
      );
      if (
        options?.publicFallback &&
        isGitHubPermissionGap(error.kind) &&
        !Object.values(permissions).includes('write') &&
        (await readPublicRepositoryToken(
          match.installationId,
          match.fullName.split('/')[0] ?? '',
          match.repo,
        ).catch((visibilityError: unknown) => {
          throw gitHubOutageOrSelf(visibilityError, credentialLogContext(userId, match));
        }))
      ) {
        return PUBLIC_REPOSITORY_CLONE;
      }
      throw new CloudCodeGithubAccessError(
        describeGitHubInstallationRefusal(
          error,
          match.repo,
          Object.values(permissions).includes('write') ? 'write' : 'read',
        ),
      );
    }
    const outage = gitHubOutageOrSelf(error, credentialLogContext(userId, match));
    if (outage !== error) throw outage;
    const failure = describeGitHubTokenFailure(
      error,
      match.repo,
      Object.values(permissions).includes('write') ? 'write' : 'read',
    );
    if (failure?.kind === 'refused') {
      logger.warn(
        { userId, installationId: match.installationId, repository: match.fullName },
        '[code] the GitHub link for the repository credential is gone',
      );
      throw new CloudCodeGithubAccessError(failure.refusal);
    }
    // Neither a refusal nor an outage (a database or signing failure inside the
    // token helper): reconnecting would not fix it, so the reader is not told to.
    logger.error(
      { err: error, userId, installationId: match.installationId, repository: match.fullName },
      '[code] the repository credential could not be minted',
    );
    throw new CloudCodeUnavailableError(
      `Access to ${match.repo} on GitHub could not be set up. Try again in a moment.`,
      true,
    );
  }
  return { username: GITHUB_INSTALLATION_TOKEN_USERNAME, password };
}

/**
 * A temporary GitHub failure becomes the reader's "try again shortly", with
 * GitHub's wait when it gave one. Anything else is returned unchanged, so a
 * refused or removed installation is never reported as something to wait out.
 */
function gitHubOutageOrSelf(
  error: unknown,
  context: { userId: string; repository: string; installationId?: number; step: string },
): unknown {
  if (!(error instanceof GitHubTemporarilyUnavailableError)) return error;
  logger.warn(
    { ...context, status: error.status, retryAfterSeconds: error.retryAfterSeconds },
    `[code] GitHub could not answer for ${context.step}`,
  );
  return new CloudCodeGithubUnavailableError(
    describeGitHubTemporaryFailure(error),
    error.retryAfterSeconds,
  );
}

function credentialLogContext(userId: string, match: GithubRepositoryInstallation) {
  return {
    userId,
    installationId: match.installationId,
    repository: match.fullName,
    step: 'the repository credential',
  };
}

/**
 * A failed read of the pull request or its checks, as the reader's next move:
 * wait out an outage or a rate limit, or reconnect when GitHub refused the
 * credential it had just issued. Anything else is returned unchanged.
 */
function pullRequestReadFailure(
  error: unknown,
  userId: string,
  target: { owner: string; repo: string },
): unknown {
  const repository = `${target.owner}/${target.repo}`;
  const outage = gitHubOutageOrSelf(error, {
    userId,
    repository,
    step: 'the pull request checks',
  });
  if (outage !== error || !(error instanceof GitHubAuthorizationRevokedError)) return outage;
  logger.warn(
    { userId, repository, status: error.status },
    '[code] GitHub refused the credential for the pull request checks',
  );
  return new CloudCodeGithubAccessError(
    describeGitHubInstallationRefusal(
      new GitHubInstallationAccessError(error.status, 'repositories'),
      target.repo,
      'read',
    ),
  );
}

/**
 * What the clone left checked out, as a branch name.
 *
 * Asked of git rather than assumed, because the answer for a clone with no
 * requested ref is whatever the repository calls its default, and nothing else
 * in this process knows that. A detached HEAD answers `HEAD`, which names no
 * branch, so it is reported as unknown rather than recorded as one.
 */
async function resolveClonedBranch(
  executor: { git?: { currentBranch(input: { path: string }): Promise<CommandExecutionResult> } },
  workspacePath: string,
): Promise<string | null> {
  if (!executor.git) return null;
  const result = await executor.git.currentBranch({ path: workspacePath });
  if (!result.ok) return null;
  const branch = result.stdout.trim();
  return branch && branch !== DETACHED_HEAD_BRANCH && GIT_REF_RE.test(branch) ? branch : null;
}

async function recordSessionBranches(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  branches: { workingBranch: string; baseBranch: string | null },
): Promise<void> {
  const scoped = ownerSql(owner, 4);
  const rows = await db.query<{ id: string }>(
    `update cloud_code_sessions
        set working_branch = $2, base_branch = $3, updated_at = now()
      where id = $1 and ${scoped.clause}
      returning id`,
    [sessionId, branches.workingBranch, branches.baseBranch, ...scoped.params],
  );
  if (!rows[0]) throw new CloudCodeNotFoundError();
}

/**
 * A repository reference names an installation the caller chose, so it is
 * refused before a sandbox is provisioned unless it is one of the caller's own.
 */
async function assertInstallationBelongsToUser(
  userId: string,
  installationId: number | null,
): Promise<void> {
  if (!installationId) return;
  if (!isGitHubInstallationLinkingAvailable() || !isGitHubAppConfigured()) {
    throw new CloudCodeValidationError(
      'This deployment cannot use a connected GitHub account, so choose a repository by URL',
    );
  }
  const installations = await getUserGithubInstallations(userId);
  if (!installations.some((installation) => installation.installationId === installationId)) {
    throw new CloudCodeValidationError('That GitHub installation is not connected to this account');
  }
}

export const createCloudCodeSession = tracedCodeAction(
  'clone',
  async function createCloudCodeSession(
    db: DatabaseAdapter,
    owner: CloudCodeOwner,
    input: CreateCloudCodeSessionInput,
    planTier: string,
  ): Promise<OpenedCloudCodeSession> {
    const validated = validateCreateCloudCodeSession(input);
    try {
      await assertExtraEgressHostsResolveSafely(validated.extraHosts);
    } catch (error) {
      if (error instanceof InvalidExtraEgressHostsError) {
        throw new CloudCodeValidationError(error.message);
      }
      throw error;
    }
    await assertRuntimeIsAvailable(validated.runtimeId);
    await assertInstallationBelongsToUser(owner.userId, validated.installationId);
    await assertRepositoryIsClonable(
      owner.userId,
      validated.repositoryUrl,
      validated.installationId,
    );

    // A resend of a request that already opened a session answers with that
    // session, whatever GitHub would say about the credential now.
    if (validated.repositoryUrl) {
      const existing = await findByRequestId(db, owner, validated.requestId);
      if (existing && sameCreateRequest(existing, validated)) {
        return { session: mapCloudCodeSession(existing), reused: true };
      }
    }

    // The clone credential is minted before the session row and the sandbox
    // exist: a refusal GitHub gives now costs no compute and leaves no failed
    // session behind. A scoped token is never cached and lives an hour, far
    // longer than provisioning takes.
    let credential: GitHubCloneCredential | null = null;
    if (validated.repositoryUrl) {
      const access = await resolveGithubCloneCredential(
        owner.userId,
        validated.repositoryUrl,
        GITHUB_CLONE_PERMISSIONS,
        validated.installationId,
        { publicFallback: true },
      );
      credential = access === PUBLIC_REPOSITORY_CLONE ? null : access;
      if (validated.installationId && !access) {
        throw new CloudCodeValidationError(
          'The connected GitHub account could not authorise this clone',
        );
      }
    }

    let claimed: { row: SessionRow; reused: boolean };
    try {
      claimed = await db.transaction(async (tx) => {
        await tx.query(
          `select pg_advisory_xact_lock(hashtextextended('agi:cloud-code-sessions:' || $1, 0))`,
          [cloudCodeQuotaLockKey(owner)],
        );

        const existing = await findByRequestId(tx, owner, validated.requestId);
        if (existing) {
          if (!sameCreateRequest(existing, validated)) {
            throw new CloudCodeConflictError(
              'requestId was already used with different session details',
            );
          }
          return { row: existing, reused: true };
        }

        const maxSessions = getPlanMaxSandboxes(planTier);
        if (!planIncludesAgiCode(planTier)) {
          throw new CloudCodeLimitError('Your plan does not include managed Code sessions', 0);
        }

        const scoped = ownerSql(owner, 1);
        const activeRows = await tx.query<{ count: string | number }>(
          `select count(*) as count
           from cloud_code_sessions
          where ${scoped.clause}
            and state in ('provisioning', 'ready', 'running')`,
          scoped.params,
        );
        if (Number(activeRows[0]?.count ?? 0) >= maxSessions) {
          throw new CloudCodeLimitError(
            `Your plan allows ${maxSessions} active Code session${maxSessions === 1 ? '' : 's'}`,
            maxSessions,
          );
        }

        const inserted = await tx.query<SessionRow>(
          `insert into cloud_code_sessions (
           user_id, organization_id, request_id, title, repository_url,
           network_access, state, workspace_path, runtime_id, repository_branch, extra_hosts
         ) values ($1, $2, $3, $4, $5, $6, 'provisioning', $7, $8, $9, $10)
         returning *`,
          [
            owner.userId,
            owner.organizationId,
            validated.requestId,
            validated.title,
            validated.repositoryUrl,
            validated.networkAccess,
            validated.workspacePath,
            validated.runtimeId,
            validated.repositoryBranch,
            validated.extraHosts,
          ],
        );
        return { row: inserted[0]!, reused: false };
      });
    } catch (error) {
      if (error instanceof CloudCodeConflictError || error instanceof CloudCodeLimitError)
        throw error;
      const raced = await findByRequestId(db, owner, validated.requestId);
      if (raced && sameCreateRequest(raced, validated)) {
        return { session: mapCloudCodeSession(raced), reused: true };
      }
      throw error;
    }

    if (claimed.reused) return { session: mapCloudCodeSession(claimed.row), reused: true };
    const row = claimed.row;

    if (validated.repositoryUrl) {
      await recordExternalResourceReferences(db, owner, [
        {
          kind: 'repository',
          provider: 'github',
          uri: validated.repositoryUrl,
          version: validated.repositoryBranch
            ? { kind: 'branch', value: validated.repositoryBranch }
            : null,
          access: validated.installationId ? 'connector' : 'public',
          connectorId: validated.installationId ? 'github' : null,
        },
      ]).catch((error: unknown) => {
        logger.warn(
          { error, userId: owner.userId, sessionId: row.id },
          '[code] the session repository was not recorded',
        );
      });
    }

    const sessionId = row.id;
    const scope: E2BSessionScope = {
      ...cloudCodeOperationScope(
        owner.userId,
        sessionId,
        validated.networkAccess,
        planTier,
        validated.runtimeId,
        validated.harnessCredential,
        validated.extraHosts,
      ),
      provisionsCodeSession: true,
    };
    let slotsFull = false;
    const executor = await getE2BExecutor(scope, (cause) => {
      slotsFull = cause === 'no-capacity';
    });
    if (!executor?.runCommand) {
      await failSessionIfOpen(
        db,
        owner,
        sessionId,
        CLOUD_CODE_SESSION_FAILURES.environmentNotProvisioned,
      );
      await killE2BSession(scope);
      if (slotsFull) {
        // Refused like the session limit above, with nothing kept under this
        // requestId: a resend after freeing a slot must open a session, not
        // answer with this one that never started.
        const scoped = ownerSql(owner, 2);
        await db.execute(
          `delete from cloud_code_sessions
            where id = $1 and state = 'failed' and ${scoped.clause}`,
          [sessionId, ...scoped.params],
        );
        throw new CloudCodeLimitError(
          SANDBOX_SLOTS_FULL_MESSAGE,
          getPlanMaxSandboxes(planTier) ?? 0,
        );
      }
      throw new CloudCodeUnavailableError();
    }

    let disposed = false;
    try {
      if (
        validated.runtimeId &&
        !validated.harnessCredential &&
        harnessIsProxyCovered(validated.runtimeId)
      ) {
        const configFile = harnessProxyConfigFile(validated.runtimeId);
        const spec = harnessCredentialSpecs(validated.runtimeId)[0];
        if (configFile && spec) {
          const baseUrl = providerProxyBaseUrl(sessionId);
          if (!baseUrl) {
            throw new CloudCodeUnavailableError(
              CLOUD_CODE_SESSION_FAILURES.agentProxyNotConfigured,
              true,
            );
          }
          const write = await executor.writeFile({
            path: configFile.path,
            content: configFile.content(baseUrl, spec.envVar),
          });
          if (!write.ok) {
            logger.warn(
              { userId: owner.userId, sessionId, reason: write.error },
              '[code] the coding agent proxy configuration could not be written',
            );
            throw new CloudCodeUnavailableError(
              CLOUD_CODE_SESSION_FAILURES.agentProxyConfigurationFailed,
              true,
            );
          }
        }
      }
      if (validated.repositoryUrl) {
        if (!executor.git) {
          throw new CloudCodeUnavailableError(
            CLOUD_CODE_SESSION_FAILURES.environmentCannotClone,
            true,
          );
        }
        const clone = await executor.git.clone({
          url: validated.repositoryUrl,
          path: REPOSITORY_WORKSPACE_PATH,
          depth: 1,
          ...(validated.repositoryBranch ? { branch: validated.repositoryBranch } : {}),
          ...(credential ? credential : {}),
          timeoutMs: CLOUD_CODE_COMMAND_DEADLINE_MS,
        });
        if (!clone.ok) {
          throw gitStepFailure('Repository setup failed', clone, {
            userId: owner.userId,
            sessionId,
          });
        }
        // Read the base before branching: afterwards HEAD is the working branch.
        const baseBranch =
          (await resolveClonedBranch(executor, REPOSITORY_WORKSPACE_PATH)) ??
          validated.repositoryBranch;
        const workingBranch = cloudCodeWorkingBranchName(validated.title, sessionId);
        const branched = await executor.git.createBranch({
          path: REPOSITORY_WORKSPACE_PATH,
          branch: workingBranch,
        });
        if (!branched.ok) {
          throw gitStepFailure('Working branch could not be created', branched, {
            userId: owner.userId,
            sessionId,
          });
        }
        await recordSessionBranches(db, owner, sessionId, { workingBranch, baseBranch });
      }
      await executor.pause?.();
      const ready = await transitionSessionState(
        db,
        owner,
        sessionId,
        ['provisioning'],
        'ready',
        null,
      );
      if (!ready) throw new CloudCodeConflictError('Code session changed while provisioning');
      return { session: ready, reused: false };
    } catch (error) {
      // Only text written for the reader is stored and shown. Anything else
      // (a driver message, a sandbox's output) stays in the log.
      const cause = storedSessionFailure(error, 'provisioningFailed');
      try {
        await executor.pause?.();
      } finally {
        await executor.dispose();
        disposed = true;
        await killE2BSession(scope);
      }
      await failSessionIfOpen(db, owner, sessionId, cause);
      logger.warn({ error, userId: owner.userId, sessionId }, '[code] session provisioning failed');
      throw new CloudCodeUnavailableError(cause, true);
    } finally {
      if (!disposed) await executor.dispose();
    }
  },
);

/**
 * Take the session for one run, under a lease that expires on its own.
 *
 * A claim succeeds when the session is `ready`, and also when it is `running`
 * on a lease that has already expired, the signature of a turn the platform
 * killed before its release could run. Reclaiming is safe because the new
 * holder's token replaces the old one in the same statement: if the previous
 * run somehow survives, every write it still attempts (release, or its failure
 * handler) is fenced on its own now-stale token and becomes a no-op. It cannot
 * mark the new run's session `ready` mid-turn, and it cannot mark it `failed`.
 *
 * The sandbox behind the session is addressed deterministically by
 * (user, session), so a reclaiming run attaches to the same sandbox the dead
 * run left rather than provisioning a second one.
 */
export async function claimCloudCodeSessionForRun(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<CloudCodeRunClaim | null> {
  const leaseToken = randomUUID();
  const scoped = ownerSql(owner, 4);
  const rows = await db.query<SessionRow>(
    `update cloud_code_sessions
        set state = 'running',
            last_error = null,
            run_lease_token = $2,
            run_lease_expires_at = now() + make_interval(secs => $3),
            updated_at = now()
      where id = $1
        and ${scoped.clause}
        and (
          state = 'ready'
          or (
            state = 'running'
            -- A running row with no lease at all predates the lease columns, so
            -- it is wedged by definition; treat it as stale, not as a holder.
            and (run_lease_expires_at is null or run_lease_expires_at <= now())
          )
        )
      returning *`,
    [sessionId, leaseToken, CLOUD_CODE_RUN_LEASE_SECONDS, ...scoped.params],
  );
  const row = rows[0];
  return row ? { session: mapCloudCodeSession(row), leaseToken } : null;
}

export interface CloudCodeSessionContinuation {
  sessionId: string;
  /** Rebuildable on a device that has never seen this session. */
  rehydratable: boolean;
  /** Claimable right now, so a second device can carry the session on. */
  resumable: boolean;
  blockedBy: 'closed' | 'archived' | 'provisioning' | 'held-by-another-run' | null;
  /** When the current holder's lease lapses, so a caller can say how long to wait. */
  heldUntil: string | null;
}

/**
 * Whether this session can be picked up from another device, and if not, why.
 *
 * A session is single-writer, so "resumable" is a question about the lease, not
 * about the row existing. A surface that offers to continue without asking
 * hands the user a 409 it could have predicted.
 */
export async function readCloudCodeSessionContinuation(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<CloudCodeSessionContinuation | null> {
  const scoped = ownerSql(owner, 2);
  const [row] = await db.query<{
    state: CloudCodeSessionState;
    archived_at: string | Date | null;
    run_lease_expires_at: string | Date | null;
  }>(
    `select state, archived_at, run_lease_expires_at
       from cloud_code_sessions
      where id = $1 and ${scoped.clause}`,
    [sessionId, ...scoped.params],
  );
  if (!row) return null;

  const leaseExpiresAt = row.run_lease_expires_at
    ? new Date(row.run_lease_expires_at).toISOString()
    : null;
  const leaseHeld =
    row.state === 'running' && leaseExpiresAt !== null && Date.parse(leaseExpiresAt) > Date.now();

  const blockedBy: CloudCodeSessionContinuation['blockedBy'] =
    row.state === 'closed'
      ? 'closed'
      : row.archived_at !== null
        ? 'archived'
        : row.state === 'provisioning'
          ? 'provisioning'
          : leaseHeld
            ? 'held-by-another-run'
            : null;

  return {
    sessionId,
    rehydratable: true,
    resumable: blockedBy === null,
    blockedBy,
    heldUntil: leaseHeld ? leaseExpiresAt : null,
  };
}

export interface CloudCodeSessionScanHead {
  scanId: string;
  issuedAt: string;
}

export async function readCloudCodeSessionScanHead(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<CloudCodeSessionScanHead | null> {
  validateCloudCodeSessionId(sessionId);
  const scoped = ownerSql(owner, 2);
  const rows = await db.query<{
    security_scan_id: string | null;
    security_scan_issued_at: string | Date | null;
  }>(
    `select security_scan_id, security_scan_issued_at
       from cloud_code_sessions
      where id = $1 and ${scoped.clause}
      limit 1`,
    [sessionId, ...scoped.params],
  );
  const row = rows[0];
  if (!row) throw new CloudCodeNotFoundError();
  if (!row.security_scan_id || !row.security_scan_issued_at) return null;
  return { scanId: row.security_scan_id, issuedAt: iso(row.security_scan_issued_at) };
}

export async function recordCloudCodeSessionScanHead(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  leaseToken: string,
  head: CloudCodeSessionScanHead,
): Promise<void> {
  validateCloudCodeSessionId(sessionId);
  const scoped = ownerSql(owner, 5);
  const rows = await db.query<{ id: string }>(
    `update cloud_code_sessions
        set security_scan_id = $2,
            security_scan_issued_at = $3
      where id = $1
        and state = 'running'
        and run_lease_token = $4
        and ${scoped.clause}
      returning id`,
    [sessionId, head.scanId, head.issuedAt, leaseToken, ...scoped.params],
  );
  if (!rows[0]) throw new CloudCodeConflictError('Code session is busy; wait and try again');
}

export async function releaseCloudCodeSessionAfterRun(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  leaseToken: string,
): Promise<CloudCodeSession | null> {
  return transitionSessionState(db, owner, sessionId, ['running'], 'ready', null, leaseToken);
}

const COMMAND_OUTPUT_NOT_SAVED_MESSAGE =
  'The command ran, but its output could not be saved. The session and its files are still here. Check the result before you run the command again.';

export const runCloudCodeCommand = tracedCodeAction(
  'terminal_command',
  async function runCloudCodeCommand(
    db: DatabaseAdapter,
    owner: CloudCodeOwner,
    sessionId: string,
    commandValue: unknown,
    planTier: string,
    signal?: AbortSignal,
  ): Promise<{ session: CloudCodeSession; terminalEntry: CloudCodeTerminalEntry }> {
    assertPlanRunsCode(planTier, 'run commands');
    const command = typeof commandValue === 'string' ? commandValue.trim() : '';
    if (!command || command.length > MAX_COMMAND_LENGTH || command.includes('\0')) {
      throw new CloudCodeValidationError(
        `Command must be 1–${MAX_COMMAND_LENGTH} characters and contain no null bytes`,
      );
    }

    const session = await getCloudCodeSession(db, owner, sessionId);
    if (session.state === 'closed') {
      throw new CloudCodeConflictError('Closed Code sessions cannot run commands');
    }
    assertSessionIsNotArchived(session, 'run commands');
    if (session.state === 'provisioning') {
      throw new CloudCodeConflictError('Code session is busy; wait and try again');
    }
    if (session.state === 'failed') {
      throw new CloudCodeConflictError('Failed Code sessions must be closed and recreated');
    }

    // `running` is deliberately not rejected here. The claim below is what
    // adjudicates it: a live lease still loses, but a session left running by a
    // killed turn becomes reclaimable once that lease expires.
    const claim = await claimCloudCodeSessionForRun(db, owner, sessionId);
    if (!claim) {
      throw new CloudCodeConflictError('Code session is busy; wait and try again');
    }
    const scope = cloudCodeOperationScope(
      owner.userId,
      sessionId,
      claim.session.networkAccess,
      planTier,
      claim.session.runtimeId,
      null,
      claim.session.extraHosts,
    );
    const startedAt = new Date();
    const { executor, ended } = await attachCloudCodeSessionSandbox(scope);
    if (!executor?.runCommand) {
      return refuseDetachedSession(db, owner, sessionId, ended, claim.leaseToken);
    }

    let commandReturned = false;
    try {
      const result = await executor.runCommand({
        command,
        cwd: claim.session.workspacePath,
        timeoutMs: resolveCloudCodeCommandDeadlineMs(command, knownHarnessCommandIds()),
        ...(signal ? { signal } : {}),
      });
      commandReturned = true;
      const completedAt = new Date();
      const scoped = ownerSql(owner, 3);
      const rows = await db.transaction(async (tx) => {
        const entryRows = await tx.query<TerminalEntryRow>(
          `insert into cloud_code_terminal_entries (
           session_id, user_id, organization_id, command, stdout, stderr,
           exit_code, started_at, completed_at
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         returning id, session_id, command, stdout, stderr, exit_code, started_at, completed_at`,
          [
            sessionId,
            owner.userId,
            owner.organizationId,
            command,
            storableText(result.stdout),
            storableText(result.stderr),
            result.exitCode,
            startedAt.toISOString(),
            completedAt.toISOString(),
          ],
        );
        const sessionRows = await tx.query<SessionRow>(
          `update cloud_code_sessions
            set state = 'ready',
                last_error = null,
                run_lease_token = null,
                run_lease_expires_at = null,
                updated_at = now()
          where id = $1
            and state = 'running'
            and run_lease_token = $2
            and ${scoped.clause}
          returning *`,
          [sessionId, claim.leaseToken, ...scoped.params],
        );
        return { entry: entryRows[0], session: sessionRows[0] };
      });
      if (!rows.entry || !rows.session) throw new CloudCodeNotFoundError();
      return {
        terminalEntry: mapCloudCodeTerminalEntry(rows.entry),
        session: mapCloudCodeSession(rows.session),
      };
    } catch (error) {
      await releaseSessionAfterError(
        db,
        owner,
        sessionId,
        error,
        'terminal command',
        claim.leaseToken,
      );
      if (commandReturned && !(error instanceof CloudCodeNotFoundError)) {
        throw new CloudCodeUnavailableError(COMMAND_OUTPUT_NOT_SAVED_MESSAGE, true);
      }
      throw error;
    } finally {
      await executor.pause?.();
      await executor.dispose();
    }
  },
);

export function validateNotebookCell(value: unknown): {
  code: string;
  language: NotebookCellLanguage;
} {
  const record =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const code = typeof record['code'] === 'string' ? record['code'] : '';
  if (!code.trim() || code.length > MAX_NOTEBOOK_CELL_CODE_LENGTH || code.includes('\0')) {
    throw new CloudCodeValidationError(
      `Cell code must be 1–${MAX_NOTEBOOK_CELL_CODE_LENGTH} characters and contain no null bytes`,
    );
  }
  const language = typeof record['language'] === 'string' ? record['language'].trim() : 'python';
  if (!NOTEBOOK_CELL_LANGUAGES.includes(language as NotebookCellLanguage)) {
    throw new CloudCodeValidationError(
      `language must be one of ${NOTEBOOK_CELL_LANGUAGES.join(', ')}`,
    );
  }
  return { code, language: language as NotebookCellLanguage };
}

/** Returns the validated path relative to the session workspace; never a root-joined one. */
function confineNotebookPath(raw: unknown): string {
  const value = typeof raw === 'string' ? raw : '';
  const confined = confineWorkspacePath(value);
  if (!confined) {
    throw new CloudCodeValidationError('path must be workspace-relative with no traversal');
  }
  return confined;
}

function notebookFileEntry(path: string, byteSize: number): CloudCodeNotebookFile {
  return { path, name: path.split('/').pop() || path, isDir: false, byteSize };
}

export const runCloudCodeNotebookCell = tracedCodeAction(
  'notebook_execute',
  async function runCloudCodeNotebookCell(
    db: DatabaseAdapter,
    owner: CloudCodeOwner,
    sessionId: string,
    cellValue: unknown,
    planTier: string,
  ): Promise<{
    session: CloudCodeSession;
    ok: boolean;
    outputs: NotebookCellOutput[];
    error?: string;
  }> {
    assertPlanRunsCode(planTier, 'run notebook cells');
    const { code, language } = validateNotebookCell(cellValue);

    const session = await getCloudCodeSession(db, owner, sessionId);
    if (session.state === 'closed') {
      throw new CloudCodeConflictError('Closed Code sessions cannot run cells');
    }
    if (session.state === 'provisioning') {
      throw new CloudCodeConflictError('Code session is busy; wait and try again');
    }
    if (session.state === 'failed') {
      throw new CloudCodeConflictError('Failed Code sessions must be closed and recreated');
    }

    const claim = await claimCloudCodeSessionForRun(db, owner, sessionId);
    if (!claim) {
      throw new CloudCodeConflictError('Code session is busy; wait and try again');
    }
    const scope = cloudCodeOperationScope(
      owner.userId,
      sessionId,
      claim.session.networkAccess,
      planTier,
      claim.session.runtimeId,
      null,
      claim.session.extraHosts,
    );
    const { executor, ended } = await attachCloudCodeSessionSandbox(scope);
    if (!executor) {
      return refuseDetachedSession(db, owner, sessionId, ended, claim.leaseToken);
    }

    try {
      const result = await executor.runCode({ language, code });
      const released = await releaseCloudCodeSessionAfterRun(
        db,
        owner,
        sessionId,
        claim.leaseToken,
      );
      if (!released) throw new CloudCodeNotFoundError();
      return {
        session: released,
        ok: result.ok,
        outputs: result.outputs ?? [],
        ...(result.error ? { error: result.error } : {}),
      };
    } catch (error) {
      await releaseSessionAfterError(
        db,
        owner,
        sessionId,
        error,
        'notebook cell',
        claim.leaseToken,
      );
      throw error;
    } finally {
      await executor.pause?.();
      await executor.dispose();
    }
  },
);

export async function writeCloudCodeNotebookFile(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  pathValue: unknown,
  base64Content: string,
  planTier: string,
): Promise<{ session: CloudCodeSession; file: CloudCodeNotebookFile }> {
  const decoded = Buffer.from(base64Content, 'base64');
  if (decoded.length === 0 || decoded.length > MAX_NOTEBOOK_UPLOAD_BYTES) {
    throw new CloudCodeValidationError(
      decoded.length === 0
        ? 'That file is empty. Add content to it and upload it again.'
        : `That file is too large. The limit is ${formatBytes(MAX_NOTEBOOK_UPLOAD_BYTES, 0)}.`,
    );
  }

  const session = await getCloudCodeSession(db, owner, sessionId);
  if (session.state === 'closed') {
    throw new CloudCodeConflictError('Closed Code sessions cannot accept files');
  }
  if (session.state === 'provisioning') {
    throw new CloudCodeConflictError('Code session is busy; wait and try again');
  }
  if (session.state === 'failed') {
    throw new CloudCodeConflictError('Failed Code sessions must be closed and recreated');
  }
  const relativePath = confineNotebookPath(pathValue);
  const absolutePath = `${session.workspacePath.replace(/\/+$/, '')}/${relativePath}`;

  const claim = await claimCloudCodeSessionForRun(db, owner, sessionId);
  if (!claim) {
    throw new CloudCodeConflictError('Code session is busy; wait and try again');
  }
  const scope = cloudCodeOperationScope(
    owner.userId,
    sessionId,
    claim.session.networkAccess,
    planTier,
    claim.session.runtimeId,
    null,
    claim.session.extraHosts,
  );
  const { executor, ended } = await attachCloudCodeSessionSandbox(scope);
  if (!executor) {
    return refuseDetachedSession(db, owner, sessionId, ended, claim.leaseToken);
  }

  try {
    const result = await executor.writeFile({
      path: absolutePath,
      content: base64Content,
      encoding: 'base64',
    });
    if (!result.ok) {
      throw new CloudCodeUnavailableError(result.error || 'File upload failed');
    }
    const released = await releaseCloudCodeSessionAfterRun(db, owner, sessionId, claim.leaseToken);
    if (!released) throw new CloudCodeNotFoundError();
    return { session: released, file: notebookFileEntry(relativePath, decoded.length) };
  } catch (error) {
    await releaseSessionAfterError(db, owner, sessionId, error, 'file upload', claim.leaseToken);
    throw error;
  } finally {
    await executor.pause?.();
    await executor.dispose();
  }
}

export async function listCloudCodeNotebookFiles(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  planTier: string,
): Promise<{ session: CloudCodeSession; files: CloudCodeNotebookFile[] }> {
  const session = await getCloudCodeSession(db, owner, sessionId);
  if (session.state === 'closed') {
    throw new CloudCodeConflictError('Closed Code sessions have no files to list');
  }
  if (session.state === 'provisioning') {
    throw new CloudCodeConflictError('Code session is busy; wait and try again');
  }
  if (session.state === 'failed') {
    throw new CloudCodeConflictError('Failed Code sessions must be closed and recreated');
  }

  const claim = await claimCloudCodeSessionForRun(db, owner, sessionId);
  if (!claim) {
    throw new CloudCodeConflictError('Code session is busy; wait and try again');
  }
  const scope = cloudCodeOperationScope(
    owner.userId,
    sessionId,
    claim.session.networkAccess,
    planTier,
    claim.session.runtimeId,
    null,
    claim.session.extraHosts,
  );
  const { executor, ended } = await attachCloudCodeSessionSandbox(scope);
  if (!executor || (!executor.listFilesOutcome && !executor.listFiles)) {
    return refuseDetachedSession(db, owner, sessionId, ended, claim.leaseToken);
  }

  try {
    const listed = await workspaceFolderOutcome(executor, claim.session.workspacePath);
    // A sandbox that ended mid-call ends the session while its lease is held;
    // one that could only not be reached keeps it, with the runtime's fixed
    // sentence (the runtime logged the cause with the sandbox and scope ids).
    if (listed?.status === 'failed' && listed.failure.unavailable) {
      return await endCloudCodeSessionWithEndedEnvironment(db, owner, sessionId, claim.leaseToken);
    }
    const released = await releaseCloudCodeSessionAfterRun(db, owner, sessionId, claim.leaseToken);
    if (!released) throw new CloudCodeNotFoundError();
    if (listed?.status === 'failed' && listed.failure.error) {
      throw new CloudCodeUnavailableError(listed.failure.error, true);
    }
    if (listed?.status !== 'found') {
      throw new CloudCodeUnavailableError('Sandbox files are unavailable. Try again.');
    }
    const entries = listed.value;
    const workspacePrefix = `${claim.session.workspacePath.replace(/\/+$/, '')}/`;
    const files = entries
      .filter((entry) => !entry.isDir)
      .map((entry) => ({
        path: entry.path.startsWith(workspacePrefix)
          ? entry.path.slice(workspacePrefix.length)
          : entry.name,
        name: entry.name,
        isDir: entry.isDir,
        byteSize: entry.byteSize,
      }));
    return { session: released, files };
  } catch (error) {
    if (error instanceof CloudCodeUnavailableError) throw error;
    await releaseSessionAfterError(db, owner, sessionId, error, 'file list', claim.leaseToken);
    throw error;
  } finally {
    await executor.pause?.();
    await executor.dispose();
  }
}

export async function readCloudCodeNotebookFile(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  pathValue: unknown,
  planTier: string,
): Promise<{ session: CloudCodeSession; bytes: Uint8Array }> {
  const session = await getCloudCodeSession(db, owner, sessionId);
  if (session.state === 'closed') {
    throw new CloudCodeConflictError('Closed Code sessions have no files to read');
  }
  if (session.state === 'provisioning') {
    throw new CloudCodeConflictError('Code session is busy; wait and try again');
  }
  if (session.state === 'failed') {
    throw new CloudCodeConflictError('Failed Code sessions must be closed and recreated');
  }
  const relativePath = confineNotebookPath(pathValue);
  const absolutePath = `${session.workspacePath.replace(/\/+$/, '')}/${relativePath}`;

  const claim = await claimCloudCodeSessionForRun(db, owner, sessionId);
  if (!claim) {
    throw new CloudCodeConflictError('Code session is busy; wait and try again');
  }
  const scope = cloudCodeOperationScope(
    owner.userId,
    sessionId,
    claim.session.networkAccess,
    planTier,
    claim.session.runtimeId,
    null,
    claim.session.extraHosts,
  );
  const { executor, ended } = await attachCloudCodeSessionSandbox(scope);
  if (!executor || (!executor.readFileOutcome && !executor.readFileBytes)) {
    return refuseDetachedSession(db, owner, sessionId, ended, claim.leaseToken);
  }

  try {
    const read = await workspaceFileOutcome(executor, absolutePath);
    // Only a missing path is a 404. A sandbox that ended mid-call ends the
    // session while its lease is held; one that could only not be reached
    // keeps it, with the runtime's fixed sentence.
    if (read?.status === 'failed' && read.failure.unavailable) {
      return await endCloudCodeSessionWithEndedEnvironment(db, owner, sessionId, claim.leaseToken);
    }
    const released = await releaseCloudCodeSessionAfterRun(db, owner, sessionId, claim.leaseToken);
    if (!released) throw new CloudCodeNotFoundError();
    if (read?.status === 'failed') {
      throw read.failure.error
        ? new CloudCodeUnavailableError(read.failure.error, true)
        : new CloudCodeUnavailableError('The file could not be read. Try again.');
    }
    if (read?.status !== 'found') throw new CloudCodeNotFoundError();
    return { session: released, bytes: read.value };
  } catch (error) {
    if (error instanceof CloudCodeNotFoundError) throw error;
    if (error instanceof CloudCodeUnavailableError) throw error;
    await releaseSessionAfterError(db, owner, sessionId, error, 'file read', claim.leaseToken);
    throw error;
  } finally {
    await executor.pause?.();
    await executor.dispose();
  }
}

function validatedCommitMessage(value: unknown): string {
  const message = typeof value === 'string' ? value.trim() : '';
  if (!message || message.length > MAX_COMMIT_MESSAGE_LENGTH || message.includes('\0')) {
    throw new CloudCodeValidationError(
      `Commit message must be 1–${MAX_COMMIT_MESSAGE_LENGTH} characters and contain no null bytes`,
    );
  }
  return message;
}

async function resolvePushCredential(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<GitHubCloneCredential> {
  const session = await getCloudCodeSession(db, owner, sessionId);
  if (!session.repositoryUrl) {
    throw new CloudCodeValidationError('Code session has no repository to push to');
  }
  if (session.state === 'closed') {
    throw new CloudCodeConflictError('Closed Code sessions cannot be pushed');
  }
  assertSessionIsNotArchived(session, 'commit and push');
  if (session.state === 'provisioning') {
    throw new CloudCodeConflictError('Code session is busy; wait and try again');
  }
  if (session.state === 'failed') {
    throw new CloudCodeConflictError('Failed Code sessions must be closed and recreated');
  }

  const credential = await resolveGithubCloneCredential(
    owner.userId,
    session.repositoryUrl,
    GITHUB_PUSH_PERMISSIONS,
  );
  if (!credential) {
    throw new CloudCodeValidationError(
      'No connected GitHub installation can push to this repository',
    );
  }
  return credential;
}

export const commitAndPushCloudCodeSession = tracedCodeAction(
  'commit_push',
  async function commitAndPushCloudCodeSession(
    db: DatabaseAdapter,
    owner: CloudCodeOwner,
    sessionId: string,
    planTier: string,
    messageValue: unknown,
    filesValue?: unknown,
  ): Promise<{ session: CloudCodeSession; push: CommandExecutionResult }> {
    assertPlanRunsCode(planTier, 'commit and push');
    const message = validatedCommitMessage(messageValue);
    const files = parseRequestedChangedFiles(filesValue);
    const credential = await resolvePushCredential(db, owner, sessionId);

    const claim = await claimCloudCodeSessionForRun(db, owner, sessionId);
    if (!claim) {
      throw new CloudCodeConflictError('Code session is busy; wait and try again');
    }
    const scope = cloudCodeOperationScope(
      owner.userId,
      sessionId,
      claim.session.networkAccess,
      planTier,
      claim.session.runtimeId,
      null,
      claim.session.extraHosts,
    );
    const { executor, ended } = await attachCloudCodeSessionSandbox(scope);
    if (!executor?.git) {
      return refuseDetachedSession(db, owner, sessionId, ended, claim.leaseToken);
    }

    try {
      const context = { userId: owner.userId, sessionId };
      const status = await executor.git.status({ path: claim.session.workspacePath });
      if (!status.ok) throw gitStepFailure('Workspace status could not be read', status, context);
      if (files || parseGitPorcelainEntries(status.stdout).length > 0) {
        const chosen = files
          ? await stageChosenFiles(executor.git, claim.session.workspacePath, files, context)
          : null;
        const add =
          chosen?.add ?? (await executor.git.add({ path: claim.session.workspacePath, all: true }));
        if (!add.ok) throw gitStepFailure('Staging changes failed', add, context);
        const commit = await executor.git.commit({
          path: claim.session.workspacePath,
          message,
          ...(chosen ? { only: chosen.paths } : {}),
        });
        if (!commit.ok) throw gitStepFailure('Commit failed', commit, context);
      }
      const push = await executor.git.push({
        path: claim.session.workspacePath,
        ...(claim.session.workingBranch ? { branch: claim.session.workingBranch } : {}),
        username: credential.username,
        password: credential.password,
        timeoutMs: CLOUD_CODE_COMMAND_DEADLINE_MS,
      });
      if (!push.ok) {
        throw gitStepFailure('Push failed', push, { userId: owner.userId, sessionId });
      }
      const released = await releaseCloudCodeSessionAfterRun(
        db,
        owner,
        sessionId,
        claim.leaseToken,
      );
      if (!released) throw new CloudCodeNotFoundError();
      return { session: released, push };
    } catch (error) {
      // A push that failed leaves the session and its commits open for the next
      // try; only a workspace with no checkout left to fix ends it.
      if (
        await refusedStepFoundNoCheckout(
          error,
          executor,
          claim.session.workspacePath,
          owner,
          sessionId,
        )
      ) {
        return endCloudCodeSessionWithEndedEnvironment(db, owner, sessionId, claim.leaseToken);
      }
      await releaseSessionAfterError(
        db,
        owner,
        sessionId,
        error,
        'commit and push',
        claim.leaseToken,
      );
      throw error;
    } finally {
      await executor.pause?.();
      await executor.dispose();
    }
  },
);

/**
 * Whether a step git refused came from a workspace that holds no checkout, so
 * the session has nothing left a retry could fix. Logs when it does.
 */
async function refusedStepFoundNoCheckout(
  error: unknown,
  executor: E2BExecutor | null,
  workspacePath: string,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<boolean> {
  if (!(error instanceof CloudCodeGitStepError) || !error.gitAnswered || !executor) return false;
  if (!(await workspaceHoldsNoCheckout(executor, workspacePath))) return false;
  logger.warn(
    { userId: owner.userId, sessionId },
    '[code] the session workspace holds no checkout; ending the session',
  );
  return true;
}

/**
 * Whether git itself says the workspace is not a checkout. A session attached
 * to an empty sandbox before such a sandbox was refused, or whose clone was
 * deleted inside the sandbox, has nothing a retry could fix, yet git answers
 * every step there. Only git's own answer counts: a probe the sandbox could not
 * run says nothing either way.
 */
async function workspaceHoldsNoCheckout(
  executor: E2BExecutor,
  workspacePath: string,
): Promise<boolean> {
  if (!executor.runCommand) return false;
  try {
    const probe = await executor.runCommand({
      command: `git -C '${workspacePath.replaceAll("'", `'\\''`)}' rev-parse --is-inside-work-tree`,
    });
    return !probe.ok && probe.stderr.trim().length > 0;
  } catch {
    return false;
  }
}

export const CLOUD_CODE_UNPUSHED_COMMITS_COMMAND =
  'git rev-list --max-count=1 HEAD --not --remotes';

export const CLOUD_CODE_UNPUSHED_COMMITS_MESSAGE =
  'This session has commits that are not on GitHub yet. Push or drop them, then try again.';

/**
 * Commits one file exactly as it stands in the working tree and pushes that
 * commit alone: the rest of the index stays out of the commit, and a branch
 * already carrying commits GitHub has not seen is refused rather than pushed
 * along with it. A failure here leaves the session usable, so a commit that
 * GitHub refused stays in the session for the next push.
 */
export const commitFileAndPushCloudCodeSession = tracedCodeAction(
  'commit_push',
  async function commitFileAndPushCloudCodeSession(
    db: DatabaseAdapter,
    owner: CloudCodeOwner,
    sessionId: string,
    planTier: string,
    messageValue: unknown,
    filePath: string,
  ): Promise<CommandExecutionResult> {
    assertPlanRunsCode(planTier, 'commit and push');
    const message = validatedCommitMessage(messageValue);
    const [file] = parseRequestedChangedFiles([filePath]) ?? [];
    if (!file) throw new CloudCodeValidationError('Choose the file to commit');
    const credential = await resolvePushCredential(db, owner, sessionId);

    const claim = await claimCloudCodeSessionForRun(db, owner, sessionId);
    if (!claim) {
      throw new CloudCodeConflictError('Code session is busy; wait and try again');
    }
    const workspacePath = claim.session.workspacePath;
    const context = { userId: owner.userId, sessionId };
    let executor: Awaited<ReturnType<typeof getE2BExecutor>> = null;
    try {
      const attached = await attachCloudCodeSessionSandbox(
        cloudCodeOperationScope(
          owner.userId,
          sessionId,
          claim.session.networkAccess,
          planTier,
          claim.session.runtimeId,
          null,
          claim.session.extraHosts,
        ),
      );
      executor = attached.executor;
      if (!executor?.git || !executor.runCommand) {
        if (attached.ended) {
          await endCloudCodeSessionWithEndedEnvironment(db, owner, sessionId, claim.leaseToken);
        }
        throw new CloudCodeUnavailableError(CLOUD_CODE_SESSION_FAILURES.environmentNotAttached);
      }
      const unpushed = await executor.runCommand({
        command: CLOUD_CODE_UNPUSHED_COMMITS_COMMAND,
        cwd: workspacePath,
        timeoutMs: CLOUD_CODE_COMMAND_DEADLINE_MS,
      });
      if (!unpushed.ok) {
        throw gitStepFailure('Unpushed commits could not be listed', unpushed, context);
      }
      if (unpushed.stdout.trim().length > 0) {
        throw new CloudCodeConflictError(CLOUD_CODE_UNPUSHED_COMMITS_MESSAGE);
      }
      const commit = await executor.git.commit({ path: workspacePath, message, only: [file] });
      if (!commit.ok) throw gitStepFailure('Commit failed', commit, context);
      const push = await executor.git.push({
        path: workspacePath,
        ...(claim.session.workingBranch ? { branch: claim.session.workingBranch } : {}),
        username: credential.username,
        password: credential.password,
        timeoutMs: CLOUD_CODE_COMMAND_DEADLINE_MS,
      });
      if (!push.ok) throw gitStepFailure('Push failed', push, context);
      return push;
    } catch (error) {
      if (await refusedStepFoundNoCheckout(error, executor, workspacePath, owner, sessionId)) {
        await endCloudCodeSessionWithEndedEnvironment(db, owner, sessionId, claim.leaseToken);
      }
      throw error;
    } finally {
      await releaseCloudCodeSessionAfterRun(db, owner, sessionId, claim.leaseToken).catch(
        (error: unknown) => {
          logger.error({ error, sessionId }, '[code] session release after commit failed');
        },
      );
      await executor?.pause?.().catch((error: unknown) => {
        logger.warn({ error, sessionId }, '[code] sandbox pause after commit failed');
      });
      await executor?.dispose().catch((error: unknown) => {
        logger.warn({ error, sessionId }, '[code] sandbox dispose after commit failed');
      });
    }
  },
);

async function stageChosenFiles(
  git: E2BGitExecutor,
  workspacePath: string,
  files: readonly string[],
  context: { userId: string; sessionId: string },
): Promise<{ add: CommandExecutionResult; paths: string[] }> {
  const status = await git.status({ path: workspacePath });
  if (!status.ok) throw gitStepFailure('Workspace status could not be read', status, context);
  const chosen = selectChangedEntries(status.stdout, files);
  const paths = chosen.flatMap((entry) =>
    entry.originalPath ? [entry.originalPath, entry.path] : [entry.path],
  );
  return { add: await git.add({ path: workspacePath, files: paths }), paths };
}

export const discardCloudCodeSessionChanges = tracedCodeAction(
  'discard_changes',
  async function discardCloudCodeSessionChanges(
    db: DatabaseAdapter,
    owner: CloudCodeOwner,
    sessionId: string,
    planTier: string,
    filesValue: unknown,
  ): Promise<{ session: CloudCodeSession; discarded: string[] }> {
    const files = parseRequestedChangedFiles(filesValue);
    if (!files) throw new CloudCodeValidationError('Choose the files to discard');
    const session = await getCloudCodeSession(db, owner, sessionId);
    assertSessionAcceptsWork(session, 'discard changes');
    if (!session.repositoryUrl) {
      throw new CloudCodeValidationError('Code session has no repository changes to discard');
    }

    const claim = await claimCloudCodeSessionForRun(db, owner, sessionId);
    if (!claim) {
      throw new CloudCodeConflictError('Code session is busy; wait and try again');
    }
    const scope = cloudCodeOperationScope(
      owner.userId,
      sessionId,
      claim.session.networkAccess,
      planTier,
      claim.session.runtimeId,
      null,
      claim.session.extraHosts,
    );
    const { executor, ended } = await attachCloudCodeSessionSandbox(scope);
    if (!executor?.git) {
      return refuseDetachedSession(db, owner, sessionId, ended, claim.leaseToken);
    }

    const context = { userId: owner.userId, sessionId };
    try {
      const workspacePath = claim.session.workspacePath;
      const status = await executor.git.status({ path: workspacePath });
      if (!status.ok) throw gitStepFailure('Workspace status could not be read', status, context);
      const chosen = selectChangedEntries(status.stdout, files);
      const conflicted = chosen.find((entry) => entry.state === 'conflicted');
      if (conflicted) {
        throw new CloudCodeValidationError(
          `${conflicted.path} has a merge conflict. Resolve it before discarding it.`,
        );
      }

      const removed = chosen
        .filter((entry) => entry.state === 'added' || entry.state === 'renamed')
        .map((entry) => entry.path);
      const restored = chosen.flatMap((entry) => {
        if (entry.state === 'modified' || entry.state === 'deleted') return [entry.path];
        return entry.state === 'renamed' && entry.originalPath ? [entry.originalPath] : [];
      });
      const cleaned = chosen
        .filter((entry) => entry.state === 'untracked')
        .map((entry) => entry.path);

      if (removed.length > 0) {
        const result = await executor.git.remove({ path: workspacePath, files: removed });
        if (!result.ok) throw gitStepFailure('Discarding new files failed', result, context);
      }
      if (restored.length > 0) {
        const result = await executor.git.restore({ path: workspacePath, files: restored });
        if (!result.ok) throw gitStepFailure('Restoring files failed', result, context);
      }
      if (cleaned.length > 0) {
        const result = await executor.git.clean({ path: workspacePath, files: cleaned });
        if (!result.ok) throw gitStepFailure('Deleting untracked files failed', result, context);
      }

      const released = await releaseCloudCodeSessionAfterRun(
        db,
        owner,
        sessionId,
        claim.leaseToken,
      );
      if (!released) throw new CloudCodeNotFoundError();
      return { session: released, discarded: chosen.map((entry) => entry.path) };
    } catch (error) {
      if (
        await refusedStepFoundNoCheckout(
          error,
          executor,
          claim.session.workspacePath,
          owner,
          sessionId,
        )
      ) {
        await endCloudCodeSessionWithEndedEnvironment(db, owner, sessionId, claim.leaseToken);
      }
      await releaseCloudCodeSessionAfterRun(db, owner, sessionId, claim.leaseToken);
      throw error;
    } finally {
      await executor.pause?.();
      await executor.dispose();
    }
  },
);

const TURN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readStoredCheckpoint(value: unknown): CloudCodeStepCheckpoint | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const path = record['path'];
  if (typeof path !== 'string' || path === '') return null;
  const skipped = record['skipped'];
  if (typeof skipped === 'string') {
    return (CHECKPOINT_SKIP_REASONS as readonly string[]).includes(skipped)
      ? { path, skipped: skipped as CloudCodeCheckpointSkipReason }
      : null;
  }
  if (record['existed'] === false) return { path, existed: false };
  const content = record['content'];
  return record['existed'] === true && typeof content === 'string'
    ? { path, existed: true, content }
    : null;
}

/**
 * Puts the files one turn wrote back to how they stood before that turn first
 * wrote them: a file the turn created is deleted, one it overwrote gets its
 * earlier text. Anything written to those files after the turn goes with them.
 * Every file is checked before any is touched, so a file whose earlier state
 * was not kept refuses the whole undo rather than undoing part of it.
 */
export const undoCloudCodeTurnFiles = tracedCodeAction(
  'discard_changes',
  async function undoCloudCodeTurnFiles(
    db: DatabaseAdapter,
    owner: CloudCodeOwner,
    sessionId: string,
    planTier: string,
    turnId: string,
    filesValue: unknown,
  ): Promise<{ session: CloudCodeSession; restored: string[] }> {
    if (!TURN_ID_PATTERN.test(turnId)) throw new CloudCodeValidationError('Choose a turn to undo');
    const files = parseRequestedChangedFiles(filesValue);
    if (!files) throw new CloudCodeValidationError('Choose the files to undo');
    const session = await getCloudCodeSession(db, owner, sessionId);
    assertSessionAcceptsWork(session, 'undo changes');

    const scoped = ownerSql(owner, 3, 't');
    const rows = await db.query<{ step_index: number; checkpoint: unknown }>(
      `select s.step_index, s.checkpoint
         from cloud_code_agent_steps s
         join cloud_code_agent_turns t on t.id = s.turn_id
        where t.id = $1 and t.session_id = $2 and ${scoped.clause}
          and s.checkpoint is not null
        order by s.step_index asc`,
      [turnId, sessionId, ...scoped.params],
    );
    const earliest = new Map<string, CloudCodeStepCheckpoint>();
    for (const row of rows) {
      const checkpoint = readStoredCheckpoint(row.checkpoint);
      if (checkpoint && !earliest.has(checkpoint.path)) earliest.set(checkpoint.path, checkpoint);
    }
    const plan = files.map((file) => {
      const path = normalizedWorkspacePath(file);
      const checkpoint = path === null ? undefined : earliest.get(path);
      if (!checkpoint || !isRestorableCheckpoint(checkpoint)) {
        throw new CloudCodeValidationError(`${file} cannot be undone`);
      }
      return checkpoint;
    });

    const claim = await claimCloudCodeSessionForRun(db, owner, sessionId);
    if (!claim) {
      throw new CloudCodeConflictError('Code session is busy; wait and try again');
    }
    const { executor, ended } = await attachCloudCodeSessionSandbox(
      cloudCodeOperationScope(
        owner.userId,
        sessionId,
        claim.session.networkAccess,
        planTier,
        claim.session.runtimeId,
        null,
        claim.session.extraHosts,
      ),
    );
    if (!executor) {
      return refuseDetachedSession(db, owner, sessionId, ended, claim.leaseToken);
    }

    try {
      for (const checkpoint of plan) {
        try {
          await restoreStepCheckpoint(executor, claim.session.workspacePath, checkpoint);
        } catch (error) {
          throw new CloudCodeValidationError(
            error instanceof Error ? error.message : `${checkpoint.path} could not be put back`,
          );
        }
      }
      const released = await releaseCloudCodeSessionAfterRun(
        db,
        owner,
        sessionId,
        claim.leaseToken,
      );
      if (!released) throw new CloudCodeNotFoundError();
      return { session: released, restored: plan.map((checkpoint) => checkpoint.path) };
    } catch (error) {
      await releaseCloudCodeSessionAfterRun(db, owner, sessionId, claim.leaseToken);
      throw error;
    } finally {
      await executor.pause?.();
      await executor.dispose();
    }
  },
);

export const closeCloudCodeSession = tracedCodeAction(
  'worktree_cleanup',
  async function closeCloudCodeSession(
    db: DatabaseAdapter,
    owner: CloudCodeOwner,
    sessionId: string,
    planTier: string,
  ): Promise<CloudCodeSession> {
    const session = await getCloudCodeSession(db, owner, sessionId);
    if (session.state === 'closed') return session;
    await killE2BSession(
      managedCloudCodeSessionScope(owner.userId, sessionId, session.networkAccess, planTier),
    );
    return updateSessionState(db, owner, sessionId, 'closed', null);
  },
);

const GIT_PORCELAIN_RENAME_SEPARATOR = ' -> ';
const GIT_PORCELAIN_PATH_INDEX = 3;
const MAX_DIFF_LENGTH = 200_000;
const CHANGED_FILE_LIMIT = 500;
const MAX_CHANGED_PATH_LENGTH = 4_096;
const UNTRACKED_PORCELAIN_CODE = '?';
const CONFLICT_PORCELAIN_CODES = new Set(['U', 'AA', 'DD']);

function porcelainState(codes: string): CloudCodeChangeState {
  if (codes.startsWith(UNTRACKED_PORCELAIN_CODE)) return 'untracked';
  if (
    CONFLICT_PORCELAIN_CODES.has(codes) ||
    codes.includes('U') ||
    codes === 'AA' ||
    codes === 'DD'
  ) {
    return 'conflicted';
  }
  const primary = codes.trim().charAt(0);
  if (primary === 'A') return 'added';
  if (primary === 'D') return 'deleted';
  if (primary === 'R' || primary === 'C') return 'renamed';
  return 'modified';
}

function unquotePorcelainPath(value: string): string {
  if (!value.startsWith('"') || !value.endsWith('"') || value.length < 2) return value;
  try {
    return JSON.parse(value) as string;
  } catch {
    return value.slice(1, -1);
  }
}

/**
 * Porcelain v1 is two status characters, a space, then the path, and a rename
 * carries both paths. The new path is the one the reader is looking at, so a
 * rename is reported under it.
 */
export function parseGitPorcelainStatus(output: string): CloudCodeChangedFile[] {
  return parseGitPorcelainEntries(output).map(({ path, state }) => ({ path, state }));
}

interface PorcelainEntry extends CloudCodeChangedFile {
  originalPath: string | null;
}

function parseGitPorcelainEntries(output: string): PorcelainEntry[] {
  const files: PorcelainEntry[] = [];
  for (const line of output.split('\n')) {
    if (line.length <= GIT_PORCELAIN_PATH_INDEX) continue;
    const codes = line.slice(0, 2);
    const rest = line.slice(GIT_PORCELAIN_PATH_INDEX);
    const separator = rest.indexOf(GIT_PORCELAIN_RENAME_SEPARATOR);
    const rawPath =
      separator >= 0 ? rest.slice(separator + GIT_PORCELAIN_RENAME_SEPARATOR.length) : rest;
    const path = unquotePorcelainPath(rawPath.trim());
    if (!path) continue;
    const originalPath =
      separator >= 0 ? unquotePorcelainPath(rest.slice(0, separator).trim()) : '';
    files.push({ path, state: porcelainState(codes), originalPath: originalPath || null });
    if (files.length >= CHANGED_FILE_LIMIT) break;
  }
  return files;
}

function parseRequestedChangedFiles(value: unknown): string[] | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.length === 0 || value.length > CHANGED_FILE_LIMIT) {
    throw new CloudCodeValidationError(`Choose between 1 and ${CHANGED_FILE_LIMIT} changed files`);
  }
  const files = value.map((entry) => {
    if (
      typeof entry !== 'string' ||
      entry.length === 0 ||
      entry.length > MAX_CHANGED_PATH_LENGTH ||
      entry.includes('\0')
    ) {
      throw new CloudCodeValidationError('Each file must be a changed path in the workspace');
    }
    return entry;
  });
  return [...new Set(files)];
}

function selectChangedEntries(statusOutput: string, files: readonly string[]): PorcelainEntry[] {
  const changed = new Map(
    parseGitPorcelainEntries(statusOutput).map((entry) => [entry.path, entry] as const),
  );
  return files.map((file) => {
    const entry = changed.get(file);
    if (!entry) throw new CloudCodeValidationError(`${file} has no changes in the workspace`);
    return entry;
  });
}

/**
 * The branch a session's work is measured against, as a reader would say it.
 *
 * Recorded at provisioning, so it is the branch the clone actually checked out
 * rather than a guess. Falls back to the ref the request asked for, for sessions
 * created before that was recorded, and is null when neither is known.
 */
export function cloudCodeSessionBaseBranch(session: CloudCodeSession): string | null {
  return session.baseBranch ?? session.repositoryBranch ?? null;
}

/**
 * The remote-tracking ref that branch name means to git. Null when there is no
 * base to compare against, which the caller reports rather than papering over
 * with `origin/HEAD`: that names a git internal, not a branch, and the panel
 * would print it verbatim.
 */
function sessionBaseRef(session: CloudCodeSession): string | null {
  const branch = cloudCodeSessionBaseBranch(session);
  return branch ? `${GIT_DEFAULT_REMOTE}/${branch}` : null;
}

function assertSessionAcceptsWork(session: CloudCodeSession, verb: string): void {
  if (session.state === 'closed') {
    throw new CloudCodeConflictError(`Closed Code sessions cannot ${verb}`);
  }
  if (session.archivedAt) {
    throw new CloudCodeConflictError(
      `This Code session is archived. Unarchive it to ${verb} in this session.`,
    );
  }
  if (session.state === 'provisioning') {
    throw new CloudCodeConflictError('Code session is busy; wait and try again');
  }
  if (session.state === 'failed') {
    throw new CloudCodeConflictError('Failed Code sessions must be closed and recreated');
  }
}

export const readCloudCodeSessionChanges = tracedCodeAction(
  'diff',
  async function readCloudCodeSessionChanges(
    db: DatabaseAdapter,
    owner: CloudCodeOwner,
    sessionId: string,
    planTier: string,
  ): Promise<CloudCodeSessionChanges> {
    const session = await getCloudCodeSession(db, owner, sessionId);
    assertSessionAcceptsWork(session, 'show changes');
    if (!session.repositoryUrl) {
      return {
        session,
        base: null,
        workingBranch: session.workingBranch,
        files: [],
        diff: '',
        diffTruncated: false,
      };
    }

    const claim = await claimCloudCodeSessionForRun(db, owner, sessionId);
    if (!claim) {
      throw new CloudCodeConflictError('Code session is busy; wait and try again');
    }
    const scope = cloudCodeOperationScope(
      owner.userId,
      sessionId,
      claim.session.networkAccess,
      planTier,
      claim.session.runtimeId,
      null,
      claim.session.extraHosts,
    );
    const { executor, ended } = await attachCloudCodeSessionSandbox(scope);
    if (!executor?.git) {
      return refuseDetachedSession(db, owner, sessionId, ended, claim.leaseToken);
    }

    try {
      const workspacePath = claim.session.workspacePath;
      const status = await executor.git.status({ path: workspacePath });
      if (!status.ok) {
        throw gitStepFailure('Workspace status could not be read', status, {
          userId: owner.userId,
          sessionId,
        });
      }
      const baseRef = sessionBaseRef(claim.session);
      let base = cloudCodeSessionBaseBranch(claim.session);
      let diff = baseRef
        ? await executor.git.diff({ path: workspacePath, baseRef })
        : await executor.git.diff({ path: workspacePath });
      if (!diff.ok && baseRef) {
        // The base branch is known but its remote ref is not there to compare
        // against. Fall back to the last commit and stop naming a base, rather
        // than draw a branch flow for a comparison that did not happen.
        base = null;
        diff = await executor.git.diff({ path: workspacePath });
      }
      if (!diff.ok) {
        throw gitStepFailure('Workspace diff could not be read', diff, {
          userId: owner.userId,
          sessionId,
        });
      }
      const released = await releaseCloudCodeSessionAfterRun(
        db,
        owner,
        sessionId,
        claim.leaseToken,
      );
      if (!released) throw new CloudCodeNotFoundError();
      return {
        session: released,
        base,
        workingBranch: released.workingBranch,
        files: parseGitPorcelainStatus(status.stdout),
        diff: diff.stdout.slice(0, MAX_DIFF_LENGTH),
        diffTruncated: diff.stdout.length > MAX_DIFF_LENGTH,
      };
    } catch (error) {
      await releaseCloudCodeSessionAfterRun(db, owner, sessionId, claim.leaseToken);
      throw error;
    } finally {
      await executor.pause?.();
      await executor.dispose();
    }
  },
);

const MAX_PULL_REQUEST_BODY_LENGTH = 60_000;
const PULL_REQUEST_EXISTS_MARKER = 'a pull request already exists';
const PULL_REQUEST_NO_COMMITS_MARKER = 'no commits between';
const GITHUB_UNPROCESSABLE_STATUS = 422;

export interface CloudCodeSessionResult {
  goal: string;
  summary: CloudCodeValidationSummary;
  verdict: CloudCodeCompletionVerdict;
  metrics: CloudCodeTaskMetrics;
}

/**
 * What this session can prove it did. The model's own closing message is not
 * read here on purpose: it is the one input that can claim a validation that
 * never ran, and every caller of this treats the verdict as authoritative.
 */
export async function readCloudCodeSessionResult(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<CloudCodeSessionResult> {
  const turns = await listCloudCodeAgentTurns(db, owner, sessionId);
  const summary = buildValidationSummary(turns);
  const lastTurn = turns[turns.length - 1];
  const verdict = verifyTaskCompletion({ stopReason: lastTurn?.stopReason ?? null, summary });
  return {
    goal: lastTurn?.goal ?? '',
    summary,
    verdict,
    metrics: cloudCodeTaskMetrics({ turns, summary, verdict }),
  };
}

async function recordPullRequest(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  pullRequest: GitHubPullRequest,
): Promise<CloudCodeSession> {
  const scoped = ownerSql(owner, 4);
  const rows = await db.query<SessionRow>(
    `update cloud_code_sessions
        set pull_request_url = $2, pull_request_number = $3, updated_at = now()
      where id = $1 and ${scoped.clause}
      returning *`,
    [sessionId, pullRequest.url, pullRequest.number, ...scoped.params],
  );
  const row = rows[0];
  if (!row) throw new CloudCodeNotFoundError();
  return mapCloudCodeSession(row);
}

export async function readCloudCodeSessionPullRequestStatus(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
): Promise<CloudCodePullRequestStatus> {
  const session = await getCloudCodeSession(db, owner, sessionId);
  if (!session.pullRequestUrl || !session.pullRequestNumber || !session.repositoryUrl) {
    throw new CloudCodeValidationError('Code session has no pull request');
  }
  const parsed = parseGithubRepositoryUrl(session.repositoryUrl);
  if (!parsed) {
    throw new CloudCodeValidationError('Code session repository is not a GitHub repository');
  }
  // A refused or removed installation and a GitHub outage each reach the
  // reader as themselves; only no matching installation is "not connected".
  const credential = await resolveGithubCloneCredential(
    owner.userId,
    session.repositoryUrl,
    GITHUB_PULL_REQUEST_STATUS_PERMISSIONS,
  );
  if (!credential) {
    throw new CloudCodeValidationError(
      'No connected GitHub installation can read the checks on this pull request',
    );
  }
  const status = await getGitHubPullRequestStatus(
    credential.password,
    parsed.owner,
    parsed.repo,
    session.pullRequestNumber,
  ).catch((error: unknown) => {
    throw pullRequestReadFailure(error, owner.userId, parsed);
  });
  return {
    number: status.number,
    url: session.pullRequestUrl,
    state: status.state,
    draft: status.draft,
    merged: status.merged,
    checksState: status.checksState,
    failedChecks: status.failedChecks,
    reviewState: status.reviewState,
  };
}

/**
 * Opens the pull request for the session's working branch, once.
 *
 * Idempotent on three levels, because the caller can retry and because a
 * response can be lost after GitHub has already acted: a session that already
 * records a pull request answers from the row without calling GitHub, a
 * refusal that says one already exists is resolved by looking it up, and the
 * looked-up pull request is recorded so the next call takes the first path.
 */
export const openCloudCodeSessionPullRequest = tracedCodeAction(
  'pull_request',
  async function openCloudCodeSessionPullRequest(
    db: DatabaseAdapter,
    owner: CloudCodeOwner,
    sessionId: string,
    linkedIssues: readonly number[] = [],
  ): Promise<CloudCodePullRequestResponse> {
    const session = await getCloudCodeSession(db, owner, sessionId);
    assertSessionAcceptsWork(session, 'open a pull request');
    if (session.pullRequestUrl && session.pullRequestNumber) {
      return {
        session,
        url: session.pullRequestUrl,
        number: session.pullRequestNumber,
        alreadyOpen: true,
      };
    }
    if (!session.repositoryUrl) {
      throw new CloudCodeValidationError(
        'Code session has no repository to open a pull request on',
      );
    }
    if (!session.workingBranch) {
      throw new CloudCodeValidationError(
        'Code session has no working branch to open a pull request from',
      );
    }
    const parsed = parseGithubRepositoryUrl(session.repositoryUrl);
    if (!parsed) {
      throw new CloudCodeValidationError('Code session repository is not a GitHub repository');
    }
    const credential = await resolveGithubCloneCredential(
      owner.userId,
      session.repositoryUrl,
      GITHUB_PULL_REQUEST_PERMISSIONS,
    );
    if (!credential) {
      throw new CloudCodeValidationError(
        'No connected GitHub installation can open a pull request on this repository',
      );
    }

    const token = credential.password;
    const base =
      session.repositoryBranch ??
      (await getGitHubRepositoryDefaultBranch(token, parsed.owner, parsed.repo));

    const result = await readCloudCodeSessionResult(db, owner, sessionId);
    logger.info(
      { sessionId, ...result.metrics },
      'Cloud Code session pull request opened from verified results',
    );

    let pullRequest: GitHubPullRequest;
    try {
      pullRequest = await createGitHubPullRequest(token, {
        owner: parsed.owner,
        repo: parsed.repo,
        title: session.title,
        body: buildCloudCodePullRequestBody({
          goal: result.goal,
          summary: result.summary,
          verdict: result.verdict,
        }).slice(0, MAX_PULL_REQUEST_BODY_LENGTH),
        head: session.workingBranch,
        base,
        // Work that cannot back its own "done" claim opens as a draft rather
        // than asking for a review it has not earned.
        draft: !result.verdict.complete,
        linkedIssues,
      });
    } catch (error) {
      if (!(error instanceof GitHubPullRequestError)) throw error;
      const detail = error.detail.toLowerCase();
      if (
        error.status === GITHUB_UNPROCESSABLE_STATUS &&
        detail.includes(PULL_REQUEST_EXISTS_MARKER)
      ) {
        const existing = await findOpenGitHubPullRequest(
          token,
          parsed.owner,
          parsed.repo,
          session.workingBranch,
        );
        if (!existing) throw error;
        return {
          session: await recordPullRequest(db, owner, sessionId, existing),
          url: existing.url,
          number: existing.number,
          alreadyOpen: true,
        };
      }
      if (
        error.status === GITHUB_UNPROCESSABLE_STATUS &&
        detail.includes(PULL_REQUEST_NO_COMMITS_MARKER)
      ) {
        throw new CloudCodeConflictError(
          'This session has pushed no commits yet, so there is nothing to open a pull request for.',
        );
      }
      throw new CloudCodeUnavailableError('GitHub refused to open the pull request');
    }

    return {
      session: await recordPullRequest(db, owner, sessionId, pullRequest),
      url: pullRequest.url,
      number: pullRequest.number,
      alreadyOpen: false,
    };
  },
);

function assertSessionIsNotArchived(session: CloudCodeSession, action: string): void {
  if (!session.archivedAt) return;
  throw new CloudCodeConflictError(
    `This Code session is archived. Unarchive it to ${action} in this session.`,
  );
}

export async function renameCloudCodeSession(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  titleValue: unknown,
): Promise<CloudCodeSession> {
  const title = typeof titleValue === 'string' ? titleValue.trim() : '';
  if (!title || title.length > MAX_TITLE_LENGTH || title.includes('\0')) {
    throw new CloudCodeValidationError(
      `Title must be 1-${MAX_TITLE_LENGTH} characters and contain no null bytes`,
    );
  }
  const session = await getCloudCodeSession(db, owner, sessionId);
  if (session.state === 'closed') {
    throw new CloudCodeConflictError('Closed Code sessions cannot be renamed');
  }
  assertSessionIsNotArchived(session, 'rename it');

  const scoped = ownerSql(owner, 3);
  const rows = await db.query<SessionRow>(
    `update cloud_code_sessions
        set title = $2, updated_at = now()
      where id = $1 and ${scoped.clause}
      returning *`,
    [sessionId, title, ...scoped.params],
  );
  const row = rows[0];
  if (!row) throw new CloudCodeNotFoundError();
  return mapCloudCodeSession(row);
}

const TITLE_WHITESPACE = /\s+/g;

function comparableTitle(text: string): string {
  return text.replace(TITLE_WHITESPACE, ' ').trim().toLowerCase();
}

/**
 * Whether a session's title is still the placeholder it was given from the
 * opening words of its first task. A title that is not the start of the task
 * was chosen by the reader and is never replaced.
 */
export function isProvisionalCloudCodeTitle(title: string, goal: string): boolean {
  const named = comparableTitle(title);
  return named !== '' && comparableTitle(goal).startsWith(named);
}

/**
 * Swaps the placeholder title for a generated one. It writes only while the
 * title is still the exact placeholder that was read, so a rename that lands
 * in between wins.
 */
export async function replaceProvisionalCloudCodeSessionTitle(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  goal: string,
  title: string,
): Promise<boolean> {
  const generated = title.trim();
  if (!generated || generated.length > MAX_TITLE_LENGTH) return false;
  const session = await getCloudCodeSession(db, owner, sessionId);
  if (session.state === 'closed' || session.archivedAt) return false;
  if (!isProvisionalCloudCodeTitle(session.title, goal)) return false;

  const scoped = ownerSql(owner, 4);
  const rows = await db.query<{ id: string }>(
    `update cloud_code_sessions
        set title = $2, updated_at = now()
      where id = $1 and title = $3 and ${scoped.clause}
      returning id`,
    [sessionId, generated, session.title, ...scoped.params],
  );
  return rows.length > 0;
}

/**
 * Archiving is reversible and keeps the session listed, which is why it is a
 * timestamp rather than a state. A turn holding the run lease is refused rather
 * than archived from underneath: the turn would keep running against a session
 * the reader believes is put away.
 */
export async function setCloudCodeSessionArchived(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  archived: boolean,
): Promise<CloudCodeSession> {
  const session = await getCloudCodeSession(db, owner, sessionId);
  if (session.state === 'closed') {
    throw new CloudCodeConflictError('Closed Code sessions cannot be archived or unarchived');
  }
  if (archived && session.state === 'running') {
    throw new CloudCodeConflictError(
      'This Code session has a turn running. Stop the turn before archiving it.',
    );
  }
  if (archived === Boolean(session.archivedAt)) return session;

  const scoped = ownerSql(owner, 3);
  const rows = await db.query<SessionRow>(
    `update cloud_code_sessions
        set archived_at = case when $2 then now() else null end, updated_at = now()
      where id = $1 and ${scoped.clause}
      returning *`,
    [sessionId, archived, ...scoped.params],
  );
  const row = rows[0];
  if (!row) throw new CloudCodeNotFoundError();
  return mapCloudCodeSession(row);
}

/**
 * Removes the session and everything recorded under it, for good.
 *
 * The sandbox is killed first: an archived session that was never closed still
 * holds one, and a deleted row is a row nothing will ever reclaim from.
 *
 * One owner-scoped delete removes the rest. Terminal entries and agent turns
 * cascade from the session (0075, 0082), and steps and approvals cascade from
 * the turn, so a single statement is both complete and atomic. The cascade
 * chain is pinned by a test beside the migrations, because losing one of those
 * clauses would turn this into a partial delete nobody notices.
 */
export async function deleteCloudCodeSession(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  planTier: string,
): Promise<void> {
  const session = await getCloudCodeSession(db, owner, sessionId);
  if (session.state !== 'closed' && !session.archivedAt) {
    throw new CloudCodeConflictError(
      'Close or archive this Code session before deleting it, so nothing is running when it goes.',
    );
  }
  await killE2BSession(
    managedCloudCodeSessionScope(owner.userId, sessionId, session.networkAccess, planTier),
  );
  const scoped = ownerSql(owner, 2);
  const rows = await db.query<{ id: string }>(
    `delete from cloud_code_sessions
      where id = $1 and ${scoped.clause}
      returning id`,
    [sessionId, ...scoped.params],
  );
  if (!rows[0]) throw new CloudCodeNotFoundError();
}
