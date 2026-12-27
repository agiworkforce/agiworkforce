import { isSameWorkspacePath, workspaceRealpath } from './developerSessionValidation';
import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { type Readable, type Writable } from 'node:stream';
import { z } from 'zod';
import { parseAgentEventDelta } from '@agiworkforce/cloud-contracts';
import { cliEnvironment } from './serviceEnvironment';
import { DEVELOPER_SESSION_TABLE } from '@agiworkforce/types/protocol';
import type {
  AgentListResponse,
  EditorAnswer,
  EditorQuery,
  AgentEventApprovalRiskLevel,
  AgentEventEnvelope,
  BackgroundCommandListResponse,
  BackgroundCommandReadResponse,
  CheckpointDiffResponse,
  CheckpointFileResponse,
  CheckpointSectionsResponse,
  CheckpointListResponse,
  ChildTaskStopParams,
  ChildTaskStopResponse,
  ChildTaskTranscriptParams,
  ChildTaskTranscriptResponse,
  LocalContextStatus,
  TurnFailureAction,
  TurnFailureCode,
} from '@agiworkforce/types/protocol';
import type {
  AgentEventSource,
  AppServerCapabilities,
  AppServerNotification,
  ApprovalResponseParams,
  InitializeResponse,
  LocalModelListResponse,
  ThreadListParams,
  ThreadListResponse,
  ThreadReadResponse,
  ThreadStartParams,
  ThreadSummary,
  TurnInterruptParams,
  TurnSteerParams,
  TurnStartParams,
  TurnSummary,
} from '@agiworkforce/types';
import type {
  AccountLoginResponse,
  AccountLoginWaitResponse,
  AccountStatusResponse,
  AccountTokenResponse,
  ContextInstructionsResponse,
  HookAddParams,
  HookListResponse,
  HookRemoveParams,
  McpAddParams,
  McpApprovalRequest,
  McpLoginResponse,
  McpServerListResponse,
  McpServerScope,
  McpServerToolsResponse,
  PluginInstallParams,
  PluginListResponse,
  PluginSettingsResponse,
  SettingsReadResponse,
  SettingsWriteParams,
  SkillConsentResponse,
  SkillListResponse,
  SlashCommandListResponse,
  SlashCommandRunResponse,
  ThreadArchiveInactiveParams,
  ThreadArchiveInactiveResponse,
  ThreadCompactResponse,
  ThreadPinParams,
  ThreadRevertParams,
  ThreadRewindParams,
  ThreadSideQuestionParams,
  ThreadSideQuestionResponse,
} from '@agiworkforce/types/protocol';
import type {
  DeveloperSessionHandoff,
  HandoffAdmission,
  HandoffEnvironment,
} from '@agiworkforce/types/protocol';
import {
  AGENT_EVENT_SCHEMA_VERSION,
  DEVELOPER_SESSION_PROTOCOL_VERSION as SUPPORTED_PROTOCOL_VERSION,
  MINIMUM_SUPPORTED_RUNTIME_VERSION as MINIMUM_SUPPORTED_CLI_VERSION_LABEL,
  PROTOCOL_VERSION_UNSUPPORTED_ERROR_CODE,
  isSupportedRuntimeVersion as isSupportedCliVersion,
  messageKindForAgentEvent,
  PRODUCT_NAMES,
} from '@agiworkforce/types';
import { MCP_APPROVAL_STALE_ERROR_CODE } from '@agiworkforce/local-runtime-contract';
import { redactTelemetryText } from '../core/telemetry';
import { trackRuntimeChild } from './runtimeProcessRegistry';
import { describeCliResolutionFailure, type CliResolution } from '../platform/remoteEnvironment';

const MAX_LINE_BYTES = 4 * 1024 * 1024;
const MAX_REJECTED_LINE_CHARS = 400;
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
// A cold thread start loads account routing and workspace context before it claims a session.
const THREAD_START_TIMEOUT_MS = 120_000;
const SHUTDOWN_ACK_TIMEOUT_MS = 7_000;
// A device grant runs at the user's pace in a browser, and an MCP sign-in
// opens one too, so neither fits the default request timeout.
const ACCOUNT_LOGIN_WAIT_TIMEOUT_MS = 15 * 60_000;
const MCP_LOGIN_TIMEOUT_MS = 5 * 60_000;
const MCP_PROBE_TIMEOUT_MS = 90_000;
const INSTALL_TIMEOUT_MS = 5 * 60_000;
const SHUTDOWN_EXIT_TIMEOUT_MS = 2_000;
const HARD_KILL_TIMEOUT_MS = 2_000;
const STDIN_CLOSE_EXIT_TIMEOUT_MS = 3_000;
// stdout closes a moment before the process reports its exit; waiting for the
// exit keeps the CLI's own stderr explanation instead of a bare stream error.
const STDOUT_END_EXIT_GRACE_MS = 1_500;
const CLI_PATH_SETTING = 'agiWorkforce.cliPath';

export const CLI_NOT_FOUND_MARKER = 'AGI_CLI_NOT_FOUND';
export const CLI_NOT_EXECUTABLE_MARKER = 'AGI_CLI_NOT_EXECUTABLE';

export function cliAcquisitionHint(): string {
  return `Run "${PRODUCT_NAMES.code}: Install AGI CLI" to install AGI CLI ${MINIMUM_SUPPORTED_CLI_VERSION_LABEL} or newer, or set ${CLI_PATH_SETTING} to one you already have.`;
}

export const MANAGE_WORKSPACE_TRUST_COMMAND = 'workbench.trust.manage';

export class WorkspaceNotTrustedError extends Error {
  constructor(readonly cwd: string) {
    super(
      'This folder is in Restricted Mode, so the AGI CLI is not started here. Trust the folder to use AGI in it.',
    );
    this.name = 'WorkspaceNotTrustedError';
  }
}

function describeUnresolvedCli(
  resolution: Extract<CliResolution, { ok: false }>,
  environmentLabel?: string,
): Error {
  if (resolution.reason === 'empty') {
    return new Error(
      `${CLI_NOT_FOUND_MARKER}: ${CLI_PATH_SETTING} is empty, so there is no binary to start. ${cliAcquisitionHint()}`,
    );
  }
  const inside = environmentLabel === undefined ? '' : ` in ${environmentLabel}`;
  return new Error(
    `${CLI_NOT_FOUND_MARKER}: The AGI CLI could not be started. ${JSON.stringify(resolution.configured)} ${describeCliResolutionFailure(resolution.reason)}${inside}. ${cliAcquisitionHint()}`,
  );
}

function describeSpawnFailure(cliPath: string, error: Error, environmentLabel?: string): Error {
  const code = (error as NodeJS.ErrnoException).code;
  const target = JSON.stringify(cliPath);
  const looksLikePath = cliPath.includes('/') || cliPath.includes('\\');
  if (code === 'ENOENT') {
    const inside = environmentLabel === undefined ? '' : ` in ${environmentLabel}`;
    const where = looksLikePath
      ? `No file exists at ${target}${inside}.`
      : `${target} is not on the PATH this editor was launched with${inside}.`;
    return new Error(
      `${CLI_NOT_FOUND_MARKER}: The AGI CLI could not be started. ${where} ${cliAcquisitionHint()}`,
    );
  }
  if (code === 'EACCES' || code === 'EPERM') {
    return new Error(
      `${CLI_NOT_EXECUTABLE_MARKER}: ${target} exists but this editor is not allowed to run it. Grant it execute permission, or point ${CLI_PATH_SETTING} at an executable AGI CLI ${MINIMUM_SUPPORTED_CLI_VERSION_LABEL} or newer.`,
    );
  }
  return new Error(`The AGI CLI at ${target} could not be started, ${error.message}`);
}

const errorSchema = z.object({
  code: z.number().int(),
  message: z.string(),
  data: z.unknown().optional(),
});

const responseSchema = z.object({
  jsonrpc: z.literal('2.0').optional(),
  id: z.union([z.string(), z.number(), z.null()]),
  result: z.unknown().optional(),
  error: errorSchema.optional(),
});

const acknowledgedResponseSchema = z.object({ acknowledged: z.literal(true) }).strict();

const notificationSchema = z.object({
  jsonrpc: z.literal('2.0').optional(),
  method: z.string().min(1),
  params: z.unknown().optional(),
});

const trustModeSchema = z.enum(['local', 'byok', 'managed', 'unknown']).catch('unknown');

const capabilitiesSchema = z.object({
  threads: z.boolean(),
  turns: z.boolean(),
  streaming: z.boolean(),
  approvals: z.boolean(),
  tools: z.boolean(),
  mcp: z.boolean(),
  checkpoints: z.boolean(),
  worktrees: z.boolean(),
  models: z.boolean(),
  account: z.boolean().optional(),
  accountLoginCancel: z.boolean().optional(),
  cloudHistory: z.boolean().optional(),
  cloudModels: z.boolean().optional(),
  cloudWorkspaces: z.boolean().optional(),
  cloudConversationUpdate: z.boolean().optional(),
  cloudDrafts: z.boolean().optional(),
  cloudProjects: z.boolean().optional(),
  cloudProjectFiles: z.boolean().optional(),
  cloudProjectUploads: z.boolean().optional(),
  cloudUploads: z.boolean().optional(),
  cloudAttachmentRecovery: z.boolean().optional(),
  cloudProjectDownloads: z.boolean().optional(),
  cloudProjectFileReindex: z.boolean().optional(),
  cloudHistoryTail: z.boolean().optional(),
  cloudTurns: z.boolean().optional(),
  cloudTurnResume: z.boolean().optional(),
  cloudWork: z.boolean().optional(),
  cloudWorkStart: z.boolean().optional(),
  workspaceFiles: z.boolean().optional(),
  workspaceFileRecovery: z.boolean().optional(),
  codeDrafts: z.boolean().optional(),
  workspaceFileRecoveryBrowser: z.boolean().optional(),
  workspaceTerminal: z.boolean().optional(),
  backgroundCommands: z.boolean().optional(),
  backgroundCommandDetach: z.boolean().optional(),
  instructions: z.boolean().optional(),
  skills: z.boolean().optional(),
  plugins: z.boolean().optional(),
  hooks: z.boolean().optional(),
  agents: z.boolean().optional(),
  settings: z.boolean().optional(),
  settingsInstructions: z.boolean().optional(),
  worktreeApplyReview: z.boolean().optional(),
  commands: z.boolean().optional(),
  threadDelete: z.boolean().optional(),
  reconnect: z.boolean().optional(),
  writerLease: z.boolean().optional(),
  installs: z.boolean().optional(),
  mcpTools: z.boolean().optional(),
  approvalNotes: z.boolean().optional(),
  approvalEdits: z.boolean().optional(),
  threadUnarchive: z.boolean().optional(),
  threadPin: z.boolean().optional(),
  threadSearch: z.boolean().optional(),
  threadTitleSearch: z.boolean().optional(),
  forkAtMessage: z.boolean().optional(),
  forkAndRewind: z.boolean().optional(),
  promptCommands: z.boolean().optional(),
  maxTurns: z.boolean().optional(),
  memory: z.boolean().optional(),
  plan: z.boolean().optional(),
  savedPermissions: z.boolean().optional(),
  mcpInspect: z.boolean().optional(),
  pluginUpdates: z.boolean().optional(),
  permissionRules: z.boolean().optional(),
  trust: z.boolean().optional(),
  turnToolFilters: z.boolean().optional(),
  providerKeys: z.boolean().optional(),
  questions: z.boolean().optional(),
  planDecisions: z.boolean().optional(),
  pullRequests: z.boolean().optional(),
  forkThroughTurn: z.boolean().optional(),
  threadCompact: z.boolean().optional(),
  threadCompactInstructions: z.boolean().optional(),
  sideQuestion: z.boolean().optional(),
  bypassPerTurn: z.boolean().optional(),
  revertRestore: z.boolean().optional(),
  mcpApproval: z.boolean().optional(),
  managedWorktrees: z.boolean().optional(),
  threadRename: z.boolean().optional(),
  inactiveThreadArchive: z.boolean().optional(),
  requireShellApproval: z.boolean().optional(),
  reasoningEffortLadder: z.boolean().optional(),
  mcpSetEnabled: z.boolean().optional(),
  editorContext: z.boolean().optional(),
  cloudProjectInstructions: z.boolean().optional(),
});

const editorRequestSchema = z.object({
  threadId: z.string().min(1),
  turnId: z.string().min(1),
  requestId: z.string().min(1),
  query: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('problems'), path: z.string().optional() }),
    z.object({ kind: z.literal('openTabs') }),
    z.object({ kind: z.literal('terminalCommands'), limit: z.number().int().positive() }),
  ]),
});

const worktreeSummarySchema = z.object({
  name: z.string().min(1),
  path: z.string().min(1),
  branch: z.string(),
  hasWork: z.boolean(),
});

const worktreeListSchema = z.object({ worktrees: z.array(worktreeSummarySchema) });

export type WorktreeSummary = z.infer<typeof worktreeSummarySchema>;

const memoryAddResponseSchema = z.object({
  scope: z.enum(['user', 'project', 'local']),
  path: z.string().min(1),
});

export type MemoryAddResult = z.infer<typeof memoryAddResponseSchema>;

const initializeResponseSchema = z.object({
  serverInfo: z.object({ name: z.string(), title: z.string(), version: z.string() }),
  protocolVersion: z.number().int().positive(),
  capabilities: capabilitiesSchema,
  agentEventSchemaVersion: z.number().int().positive().optional(),
  minimumProtocolVersion: z.number().int().positive().optional(),
});

const protocolVersionUnsupportedDataSchema = z.object({
  requestedProtocolVersion: z.number().int().nonnegative(),
  supportedProtocolVersions: z.array(z.number().int().positive()).min(1),
  minimumProtocolVersion: z.number().int().positive(),
});

const legacyInitializeResponseSchema = z.object({
  serverInfo: z.object({
    name: z.string(),
    version: z.string(),
  }),
  capabilities: z.object({
    streaming: z.boolean(),
    tools: z.boolean(),
  }),
});

const threadWriterSchema = z.object({
  holderId: z.string().min(1).max(64),
  holderLabel: z.string().min(1).max(200),
  acquiredAt: z.string(),
  expiresAt: z.string(),
  heldByThisHost: z.boolean(),
  stale: z.boolean(),
});

const threadSummarySchema = z.object({
  id: z.string().min(1),
  title: z.string().max(500),
  model: z.string().min(1).max(200).optional(),
  cwd: z.string().min(1).max(16_384).optional(),
  provider: z
    .string()
    .min(1)
    .max(200)
    .refine(
      (value) =>
        Array.from(value).every((character) => {
          const codePoint = character.codePointAt(0) ?? 0;
          return codePoint > 0x1f && (codePoint < 0x7f || codePoint > 0x9f);
        }),
      { message: 'Provider metadata contains control characters' },
    )
    .optional(),
  trustMode: trustModeSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  createdBy: z.enum(['cli', 'vscode', 'desktop', 'unknown']).catch('unknown'),
  status: z
    .enum(['idle', 'running', 'awaiting_approval', 'archived', 'failed', 'unknown'])
    .catch('unknown'),
  pinned: z.boolean().optional(),
  gitBranch: z.string().min(1).max(512).optional(),
  worktreeRoot: z.string().min(1).max(16_384).optional(),
  client: z.string().min(1).max(200).optional(),
  writer: threadWriterSchema.optional().catch(undefined),
  accountStanding: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('not_shown') }),
      z.object({ kind: z.literal('not_in_project'), projectId: z.string().min(1) }),
      z.object({ kind: z.literal('not_saved'), projectId: z.string().min(1) }),
      z.object({ kind: z.literal('project_unavailable'), projectId: z.string().min(1) }),
    ])
    .optional()
    .catch(undefined),
});

const threadStartResponseSchema = z.object({ thread: threadSummarySchema });
// The record is the contract's, so the wire is checked for presence and shape
// here and read as the generated type rather than described a second time.
// The host answers thread/handoff with the DeveloperSessionHandoff record itself and
// thread/handoff/accept with the HandoffAdmission itself (`DeveloperSessionHost::hand_off_thread`,
// `accept_handoff`); the published CLI 0.0.1 and the tree's 0.0.11 both send them bare, checked
// 2026-12-13 against ~/.agi/bin/agi and target/debug/agi (CLI-HANDOFF-RESPONSE-SHAPE-01).
const handoffResponseSchema = z
  .object({ protocolVersion: z.number().int().positive() })
  .passthrough();
const handoffAdmissionSchema = z
  .object({ start: z.object({ kind: z.enum(['resume', 'seed']) }).passthrough() })
  .passthrough();
const threadListResponseSchema = z.object({
  threads: z.array(threadSummarySchema),
  nextCursor: z.string().optional(),
});
const developerStepStatusSchema = z.enum([
  'pending',
  'in_progress',
  'done',
  'blocked',
  'skipped',
  'superseded',
]);

export const MAX_DEVELOPER_CHILD_TASKS = 50;

const developerChildTaskSchema = z.object({
  id: z.string().min(1).max(200),
  parentSessionId: z.string().min(1).max(200),
  title: z.string().max(400),
  state: z.enum([
    'queued',
    'running',
    'paused',
    'awaiting_input',
    'completed',
    'cancelled',
    'failed',
  ]),
  createdAt: z.string().max(64).optional().catch(undefined),
  updatedAt: z.string().max(64).optional().catch(undefined),
  transcriptAvailable: z.boolean().optional().catch(undefined),
});
const backgroundCommandSchema = z.object({
  id: z.string().min(1).max(100),
  command: z.string().max(4_000),
  startedAt: z.string().max(64),
  state: z.enum(['running', 'stopped', 'exited']),
  exitCode: z.number().int().optional(),
  leftAProcess: z.boolean().optional(),
});
const backgroundCommandOutputSchema = z.object({
  command: backgroundCommandSchema,
  output: z.string().max(16_384),
});
const turnChildTaskSchema = z.object({
  threadId: z.string().min(1).max(200),
  turnId: z.string().min(1).max(200),
  task: developerChildTaskSchema,
  canStop: z.boolean().optional().catch(undefined),
});

const threadTodosSchema = z
  .array(
    z.object({
      content: z.string().max(4_000),
      status: developerStepStatusSchema,
      priority: z.string().max(40),
    }),
  )
  .max(500);

const threadTodosEventSchema = z.object({
  threadId: z.string().min(1),
  todos: threadTodosSchema,
});

const threadReadResponseSchema = z.object({
  thread: threadSummarySchema,
  plan: z
    .array(
      z.object({
        description: z.string().max(4_000),
        status: developerStepStatusSchema,
        notes: z.string().max(8_000).optional(),
      }),
    )
    .max(200)
    .optional()
    .catch(undefined),
  todos: threadTodosSchema.optional().catch(undefined),
  messages: z
    .array(
      z.object({
        role: z.string().min(1).max(40),
        text: z.string().max(1_000_000),
        index: z.number().int().nonnegative().optional(),
        turnId: z.string().min(1).optional().catch(undefined),
      }),
    )
    .max(10_000),
  transcriptTruncated: z.boolean(),
  approvals: z
    .array(
      z.object({
        requestId: z.string(),
        kind: z.string(),
        summary: z.string(),
        outcome: z.enum([
          'allow_once',
          'allow_session',
          'always_allow',
          'deny',
          'cancel',
          'timeout',
        ]),
        requestedAt: z.string(),
        decidedAt: z.string(),
        questionAnswer: z.string().max(8_000).optional().catch(undefined),
      }),
    )
    .optional()
    .catch(undefined),
  fileChanges: z
    .array(
      z.object({
        path: z.string(),
        kind: z.enum(['created', 'modified', 'deleted']),
        tool: z.string(),
        toolCallId: z.string(),
        changedAt: z.string(),
        reason: z.string().optional(),
      }),
    )
    .optional()
    .catch(undefined),
  childTasks: z
    .array(developerChildTaskSchema)
    .max(MAX_DEVELOPER_CHILD_TASKS)
    .optional()
    .catch(undefined),
});
const checkpointReviewListSchema = z.object({
  threadId: z.string().min(1),
  available: z.boolean(),
  turns: z.array(
    z.object({
      turnId: z.string().min(1),
      finishedAt: z.string().optional(),
      files: z.array(z.object({ path: z.string().min(1) })),
    }),
  ),
}) satisfies z.ZodType<
  Pick<CheckpointListResponse, 'threadId' | 'available'> & {
    turns: Array<{
      turnId: CheckpointListResponse['turns'][number]['turnId'];
      finishedAt?: string;
      files: Array<Pick<CheckpointListResponse['turns'][number]['files'][number], 'path'>>;
    }>;
  }
>;

const checkpointDiffSchema = z.object({
  threadId: z.string(),
  turnId: z.string(),
  index: z.number().int().positive(),
  files: z.array(
    z.object({
      path: z.string().min(1),
      status: z.enum(['added', 'modified', 'deleted']),
      binary: z.boolean(),
      hunks: z.array(
        z.object({
          index: z.number().int().nonnegative(),
          header: z.string(),
          text: z.string(),
        }),
      ),
    }),
  ),
  outsideFiles: z.array(z.string().max(4_096)).max(10_000).optional(),
}) satisfies z.ZodType<CheckpointDiffResponse>;

const checkpointSectionsSchema = z.object({
  applied: z.array(z.string().max(4_096)).max(10_000),
  conflicted: z
    .array(z.object({ path: z.string().max(4_096), reason: z.string().max(20_000) }))
    .max(10_000),
  preview: z.boolean(),
}) satisfies z.ZodType<CheckpointSectionsResponse>;

const checkpointFileSchema = z.object({
  threadId: z.string(),
  turnId: z.string(),
  path: z.string().min(1).max(4_096),
  absolutePath: z.string().min(1).max(8_192),
  before: z.string().optional(),
  binary: z.boolean().optional(),
  tooLarge: z.boolean().optional(),
}) satisfies z.ZodType<CheckpointFileResponse>;

const threadCheckpointsResponseSchema = z.object({
  checkpoints: z
    .array(
      z.object({
        checkpointIndex: z.number().int().nonnegative(),
        createdAt: z.string().max(64),
        prompt: z.string().max(1_000_000),
        messageIndex: z.number().int().nonnegative().optional(),
        trackedFiles: z.number().int().nonnegative(),
      }),
    )
    .max(10_000),
});

export type ThreadCheckpointList = z.infer<typeof threadCheckpointsResponseSchema>;

const threadSearchResponseSchema = z.object({
  hits: z
    .array(
      z.object({
        thread: threadSummarySchema,
        titleMatched: z.boolean(),
        matches: z
          .array(
            z.object({
              messageIndex: z.number().int().nonnegative(),
              role: z.string().max(40),
              snippet: z.string().max(4_000),
            }),
          )
          .max(200)
          .default([]),
      }),
    )
    .max(1_000),
});

export type ThreadSearchResults = z.infer<typeof threadSearchResponseSchema>;

const PULL_REQUEST_TIMEOUT_MS = 240_000;
const THREAD_COMPACT_TIMEOUT_MS = 240_000;
const SIDE_QUESTION_TIMEOUT_MS = 240_000;

const savedPermissionsResponseSchema = z.object({
  permissions: z
    .array(
      z.object({
        id: z.string().min(1).max(512),
        kind: z.enum(['command', 'file', 'exec_policy']),
        label: z.string().max(4_000),
        decision: z.enum(['allow', 'deny']),
      }),
    )
    .max(5_000),
});

export type SavedPermissionList = z.infer<typeof savedPermissionsResponseSchema>;

const permissionRulesResponseSchema = z.object({
  rules: z
    .array(
      z.object({
        id: z.string().min(1).max(512),
        kind: z.enum(['command', 'domain', 'file', 'exec_policy', 'mcp']),
        target: z.string().max(4_000),
        label: z.string().max(4_000),
        decision: z.enum(['allow', 'ask', 'deny']),
      }),
    )
    .max(5_000),
});

export type PermissionRuleList = z.infer<typeof permissionRulesResponseSchema>;
export type PermissionRule = PermissionRuleList['rules'][number];

const trustListResponseSchema = z.object({
  folders: z
    .array(
      z.object({
        path: z.string().min(1).max(16_384),
        trustedAt: z.string().max(200).nullish(),
        trustedBy: z.string().max(200).nullish(),
      }),
    )
    .max(5_000),
});

export type TrustedFolderList = z.infer<typeof trustListResponseSchema>;

const providerKeysResponseSchema = z.object({
  providers: z
    .array(
      z.object({
        provider: z.string().min(1).max(200),
        label: z.string().max(200),
        envVar: z.string().max(200),
        configured: z.boolean(),
      }),
    )
    .max(200),
  storage: z.string().max(200),
});

export type ProviderKeyList = z.infer<typeof providerKeysResponseSchema>;

const pullRequestPlanSchema = z.object({
  remote: z.string(),
  branch: z.string(),
  head: z.string(),
  base: z.string().optional(),
  commits: z.array(z.object({ commit: z.string(), subject: z.string() })).max(10_000),
  needsPush: z.boolean(),
  notices: z.array(z.string()),
  blocked: z.string().optional(),
});

export type PullRequestPlan = z.infer<typeof pullRequestPlanSchema>;

const pullRequestResultSchema = z.object({
  url: z.string().url(),
  created: z.boolean(),
  pushed: z.boolean(),
  note: z.string().optional(),
});

export type PullRequestResult = z.infer<typeof pullRequestResultSchema>;

const mcpServerInspectionSchema = z.object({
  name: z.string().min(1).max(512),
  connected: z.boolean(),
  live: z.boolean(),
  responding: z.boolean(),
  protocolVersion: z.string().max(200).optional(),
  serverName: z.string().max(512).optional(),
  serverVersion: z.string().max(200).optional(),
  capabilities: z.array(z.string().max(200)).max(100).default([]),
  instructions: z.string().max(100_000).optional(),
  logs: z.array(z.string().max(10_000)).max(1_000).default([]),
  error: z.string().max(10_000).optional(),
});

export type McpServerInspection = z.infer<typeof mcpServerInspectionSchema>;

const threadRewindResponseSchema = z.object({
  thread: threadSummarySchema,
  prompt: z.string().max(1_000_000),
  conversationRestored: z.boolean(),
  restoredFiles: z.array(z.string().max(16_384)).max(10_000).default([]),
  removedFiles: z.array(z.string().max(16_384)).max(10_000).default([]),
  skippedFiles: z
    .array(z.object({ path: z.string().max(16_384), reason: z.string().max(8_192) }))
    .max(10_000)
    .default([]),
});

export type ThreadRewindOutcome = z.infer<typeof threadRewindResponseSchema>;

const threadSideQuestionResponseSchema = z.object({ answer: z.string().max(1_000_000) });
const threadSideQuestionDeltaSchema = z.object({
  threadId: z.string().min(1),
  requestId: z.string().optional(),
  delta: z.string(),
});

const threadCompactResponseSchema = z.object({
  threadId: z.string().min(1),
  compacted: z.boolean(),
  messagesSummarized: z.number().int().nonnegative(),
  tokensBefore: z.number().int().nonnegative(),
  tokensAfter: z.number().int().nonnegative(),
});

const hostModelSummarySchema = z.object({
  id: z.string().min(1),
  provider: z.string().min(1),
  reachable: z.boolean(),
  unreachable: z
    .object({
      code: z.string().min(1),
      action: z.enum([
        'sign_in_provider',
        'sign_in_account',
        'upgrade_plan',
        'open_settings',
        'retry',
        'none',
      ]),
      provider: z.string().optional(),
    })
    .optional(),
  trustMode: trustModeSchema,
});

const localModelListResponseSchema = z.object({
  models: z.array(
    z.object({
      id: z.string().min(1),
      provider: z.enum(['ollama', 'lmstudio']),
    }),
  ),
  hostModels: z.array(hostModelSummarySchema).optional(),
  localServers: z
    .array(
      z.object({
        provider: z.enum(['ollama', 'lmstudio']),
        health: z.enum(['running', 'not_running', 'unhealthy', 'blocked']),
        modelCount: z.number().int().nonnegative(),
        message: z.string().max(2_000).optional(),
      }),
    )
    .max(20)
    .optional()
    .catch(undefined),
});
const turnSummarySchema = z.object({
  id: z.string().min(1),
  threadId: z.string().min(1),
  status: z.enum(['running', 'completed', 'interrupted', 'failed', 'unknown']).catch('unknown'),
});
const turnStartResponseSchema = z.object({ turn: turnSummarySchema });

const accountStatusResponseSchema = z.object({
  signedIn: z.boolean(),
  email: z.string().max(320).optional(),
  tier: z.string().max(64).optional(),
  balanceCredits: z.number().optional(),
  purchasedCredits: z.number().optional(),
  cached: z.boolean(),
  source: z.literal('cli'),
  webSearchKey: z.string().max(64).optional(),
  webSearchLogins: z.array(z.string().max(64)).max(20).optional(),
});
const accountLoginResponseSchema = z.object({
  loginId: z.string().min(1).max(200),
  verificationUrl: z.string().url(),
  userCode: z.string().min(1).max(64).optional(),
  expiresAt: z.string().min(1).max(64).optional(),
});
const accountLoginWaitResponseSchema = z.object({
  outcome: z.enum(['completed', 'expired', 'failed']),
  message: z.string().max(2_000).optional(),
  account: accountStatusResponseSchema,
});
const accountTokenResponseSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.string().min(1).max(64).optional(),
});
const contextInstructionsResponseSchema = z.object({
  files: z
    .array(
      z.object({
        path: z.string().min(1).max(16_384),
        kind: z.enum(['AGENTS.md', 'CLAUDE.md', 'instructions.md']),
        bytes: z.number().int().nonnegative(),
        root: z.string().min(1).max(16_384),
      }),
    )
    .max(500),
  projectRoot: z.string().min(1).max(16_384).optional(),
  truncated: z.boolean(),
});
const skillListResponseSchema = z.object({
  skills: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        description: z.string().max(4_000),
        scope: z.enum(['project', 'user', 'plugin']),
        path: z.string().min(1).max(16_384),
        enabled: z.boolean(),
        consented: z.boolean(),
        requiredTools: z.array(z.string().max(200)).max(200).default([]),
        requiredEnvVars: z.array(z.string().max(200)).max(200).default([]),
        missingTools: z.array(z.string().max(200)).max(200).default([]),
        missingEnvVars: z.array(z.string().max(200)).max(200).default([]),
      }),
    )
    .max(2_000),
  projectSkillsDigest: z.string().min(1).max(200).optional(),
});
const skillConsentResponseSchema = z.object({
  consented: z.boolean(),
  path: z.string().min(1).max(16_384),
});
const pluginListResponseSchema = z.object({
  plugins: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        name: z.string().min(1).max(200),
        version: z.string().max(200).optional(),
        enabled: z.boolean(),
        source: z.enum(['user', 'project']),
        path: z.string().min(1).max(16_384),
        format: z.string().max(64).optional(),
        configurable: z.boolean().optional(),
      }),
    )
    .max(2_000),
});
const pluginSettingsResponseSchema = z.object({
  settings: z
    .array(
      z.object({
        key: z.string().min(1).max(200),
        title: z.string().max(512),
        description: z.string().max(4_096),
        configured: z.boolean(),
        required: z.boolean(),
        sensitive: z.boolean(),
        multiple: z.boolean(),
        options: z.array(z.string().max(512)).max(200),
      }),
    )
    .max(200),
});
const mcpAuthRequiredSchema = z.object({
  threadId: z.string().min(1).max(200),
  turnId: z.string().min(1).max(200),
  toolCallId: z.string().min(1).max(200),
  server: z.string().min(1).max(200),
  scope: z.string().max(2_000).optional(),
});

export type McpAuthRequired = z.infer<typeof mcpAuthRequiredSchema>;

export function readMcpAuthRequired(params: unknown): McpAuthRequired | undefined {
  const parsed = mcpAuthRequiredSchema.safeParse(params);
  return parsed.success ? parsed.data : undefined;
}

const notificationLagSchema = z.object({
  code: z.literal('notification_lag'),
  skipped: z.number().int().nonnegative(),
});

export function readNotificationLag(notification: AppServerNotification): number | undefined {
  if (notification.method !== 'server/warning') return undefined;
  const parsed = notificationLagSchema.safeParse(notification.params);
  return parsed.success ? parsed.data.skipped : undefined;
}

const pluginUpdateResponseSchema = pluginListResponseSchema.extend({
  id: z.string().min(1).max(200),
  updated: z.boolean(),
  previousVersion: z.string().max(200).optional(),
  version: z.string().max(200).optional(),
  changedFiles: z.array(z.string().max(16_384)).max(10_000).default([]),
});

export type PluginUpdate = z.infer<typeof pluginUpdateResponseSchema>;

const mcpServerStatusSchema = z.enum([
  'configured',
  'authorized',
  'needs_auth',
  'blocked',
  'needs_approval',
]);
const mcpServerListResponseSchema = z.object({
  servers: z
    .array(
      z
        .object({
          name: z.string().min(1).max(200),
          transport: z.string().min(1).max(32),
          scope: z.enum(['project', 'user', 'plugin']),
          status: mcpServerStatusSchema,
          policyRefusal: z.string().min(1).max(4_096).optional(),
          url: z.string().max(16_384).optional(),
          disabled: z.boolean().optional(),
        })
        .refine((server) => server.status !== 'blocked' || server.policyRefusal !== undefined, {
          message: 'Blocked MCP servers must explain the workspace policy refusal',
        }),
    )
    .max(1_000),
});
const mcpLoginResponseSchema = z.object({
  name: z.string().min(1).max(200),
  status: mcpServerStatusSchema,
});
const hookListResponseSchema = z.object({
  hooks: z
    .array(
      z.object({
        event: z.string().min(1).max(120),
        command: z.string().max(8_192),
        scope: z.enum(['user', 'plugin']),
        trusted: z.boolean(),
        source: z.string().max(16_384).optional(),
        position: z.number().int().positive().optional(),
      }),
    )
    .max(2_000),
});
const agentListResponseSchema = z.object({
  agents: z
    .array(
      z.object({
        name: z.string().max(200),
        description: z.string().max(8_192),
        scope: z.enum(['project', 'user', 'plugin']),
        path: z.string().min(1).max(16_384),
        tools: z.array(z.string().max(200)).max(1_000).optional(),
        trusted: z.boolean(),
        overridden: z.boolean(),
      }),
    )
    .max(2_000),
});
const lenient = <T extends z.ZodTypeAny>(schema: T) => schema.optional().catch(undefined);
/**
 * What the host asks before a project or plugin MCP server may start. The launch details are
 * read leniently, so a host that adds or drops a field still parses; the identity fields are not.
 */
const mcpApprovalRequestSchema = z.object({
  name: z.string().min(1).max(200),
  scope: z.enum(['project', 'user', 'plugin']),
  question: z.string().max(4_000),
  fingerprint: z.string().min(1).max(512),
  launch: lenient(
    z.object({
      project: z.string().max(4_096).catch(''),
      program: lenient(z.string().max(4_096)),
      args: z.array(z.string().max(4_096)).max(256).catch([]),
      env: z
        .array(
          z.object({
            name: z.string().max(256),
            value: lenient(z.string().max(4_096)),
            notPassed: lenient(z.boolean()),
          }),
        )
        .max(256)
        .catch([]),
      workingFolder: lenient(z.string().max(4_096)),
      files: z.array(z.string().max(4_096)).max(256).catch([]),
      askedAtEveryStart: lenient(z.boolean()),
      sandbox: lenient(
        z.enum([
          'sandboxed',
          'kept_sandboxed',
          'unavailable',
          'opted_out',
          'turned_off',
          'no_sandbox',
        ]),
      ),
      network: lenient(z.enum(['internet', 'internet_and_local', 'unconfined'])),
      url: lenient(z.string().max(4_096)),
      headerNames: z.array(z.string().max(256)).max(128).catch([]),
      authorizeUrl: lenient(z.string().max(4_096)),
      tokenUrl: lenient(z.string().max(4_096)),
      oauthScope: lenient(z.string().max(1_024)),
      oauthClientId: lenient(z.string().max(1_024)),
      oauthRedirectUri: lenient(z.string().max(4_096)),
      oauthClientSecretSet: lenient(z.boolean()),
    }),
  ),
});

const revertPaths = z.array(z.string().max(4_096)).max(10_000).catch([]);
const threadRevertResponseSchema = z.object({
  threadId: z.string().min(1).max(200),
  turnId: z.string().max(200),
  preview: z.boolean(),
  files: z.array(z.string().max(4_096)).max(10_000),
  writtenFiles: revertPaths.optional().transform((value) => value ?? []),
  changedDuringFiles: revertPaths.optional().transform((value) => value ?? []),
  changedSinceFiles: revertPaths.optional().transform((value) => value ?? []),
  outsideFiles: revertPaths.optional().transform((value) => value ?? []),
  skippedFiles: revertPaths.optional().transform((value) => value ?? []),
  messagesRemoved: z.number().int().nonnegative(),
  recoveryRef: z.string().max(400).optional(),
});

const mcpServerTestResponseSchema = z.object({
  name: z.string().min(1).max(200),
  connected: z.boolean(),
  elapsedMs: z.number().int().nonnegative(),
  toolCount: z.number().int().nonnegative(),
  error: z.string().max(8_192).optional(),
});
const mcpServerToolsResponseSchema = z.object({
  name: z.string().min(1).max(200),
  tools: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        description: z.string().max(8_192),
        inputSchema: z.unknown(),
      }),
    )
    .max(2_000),
  prompts: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        description: z.string().max(8_192),
        arguments: z
          .array(
            z.object({
              name: z.string().min(1).max(200),
              description: z.string().max(4_000),
              required: z.boolean(),
            }),
          )
          .max(200)
          .default([]),
      }),
    )
    .max(2_000)
    .default([]),
  resources: z
    .array(
      z.object({
        uri: z.string().min(1).max(16_384),
        name: z.string().min(1).max(400),
        description: z.string().max(8_192).optional(),
        mimeType: z.string().max(200).optional(),
      }),
    )
    .max(5_000)
    .default([]),
  warnings: z.array(z.string().max(8_192)).max(20).default([]),
});

export type McpServerProbe = z.infer<typeof mcpServerTestResponseSchema>;
const settingsReadResponseSchema = z.object({
  defaultModel: z.string().max(200).optional(),
  defaultEffort: z.enum(['low', 'medium', 'high', 'max']).optional(),
  permissionMode: z.enum(['ask', 'auto', 'plan', 'bypass']).optional(),
  userInstructions: z.string().max(1_000_000).optional(),
  projectInstructions: z.string().max(1_000_000).optional(),
  userInstructionsPath: z.string().min(1).max(16_384),
  projectInstructionsPath: z.string().min(1).max(16_384),
  configPath: z.string().min(1).max(16_384),
});
const slashCommandListResponseSchema = z.object({
  commands: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        description: z.string().max(4_000),
        argsHint: z.string().max(500).optional(),
        source: z.enum(['builtin', 'skill', 'prompt', 'plugin', 'mcp']),
        aliases: z.array(z.string().max(200)).max(50),
        runnable: z.boolean(),
        prompt: z.boolean().optional(),
      }),
    )
    .max(5_000),
});
const slashCommandRunResponseSchema = z.object({
  kind: z.enum(['text', 'skills', 'plugins', 'mcp', 'hooks', 'settings']),
  text: z.string().max(1_000_000),
  payload: z.unknown().optional(),
});

const outputDeltaEventSchema = z.object({
  threadId: z.string().min(1),
  turnId: z.string().min(1),
  delta: z.string(),
  index: z.number().int().nonnegative().optional(),
});
// Keyed by the protocol's own unions, so a code the CLI learns to send fails
// the typecheck here instead of making the whole terminal event unparsable,
// which left the sidebar running forever on a signed-out turn.
const TURN_FAILURE_CODE_KNOWN: Record<TurnFailureCode, true> = {
  provider_auth_missing: true,
  account_signed_out: true,
  plan_excludes_model: true,
  usage_limit_reached: true,
  provider_auth_invalid: true,
  provider_rate_limited: true,
  free_allowance_exhausted: true,
  provider_unavailable: true,
  stream_interrupted: true,
  context_window_exceeded: true,
  output_limit_reached: true,
  refused_by_safety: true,
  network: true,
  tool_denied: true,
  interrupted: true,
  timeout: true,
  invalid_request: true,
  unknown: true,
};
const APPROVAL_RISK_LEVEL_KNOWN: Record<AgentEventApprovalRiskLevel, true> = {
  low: true,
  medium: true,
  high: true,
};
const APPROVAL_RISK_LEVELS = Object.keys(APPROVAL_RISK_LEVEL_KNOWN) as [
  AgentEventApprovalRiskLevel,
  ...AgentEventApprovalRiskLevel[],
];
const TURN_FAILURE_ACTION_KNOWN: Record<TurnFailureAction, true> = {
  sign_in_provider: true,
  sign_in_account: true,
  upgrade_plan: true,
  open_settings: true,
  retry: true,
  none: true,
};
const TURN_FAILURE_CODES = Object.keys(TURN_FAILURE_CODE_KNOWN) as [
  TurnFailureCode,
  ...TurnFailureCode[],
];
const TURN_FAILURE_ACTIONS = Object.keys(TURN_FAILURE_ACTION_KNOWN) as [
  TurnFailureAction,
  ...TurnFailureAction[],
];
const localContextSchema: z.ZodType<LocalContextStatus> = z.object({
  provider: z.string().min(1).max(200),
  model: z.string().min(1).max(200),
  state: z.enum(['small', 'full', 'exceeded']),
  loadedTokens: z.number().int().positive().optional(),
  neededTokens: z.number().int().positive().optional(),
  remedy: z.enum(['raise-context', 'raise-context-for-coding', 'choose-another-model']),
});
const turnFailureSchema = z.object({
  code: z.enum(TURN_FAILURE_CODES).catch('unknown'),
  message: z.string().max(10_000),
  provider: z.string().min(1).max(200).optional(),
  retryable: z.boolean(),
  action: z.enum(TURN_FAILURE_ACTIONS).catch('none'),
  // Carried as the host sent it. Which figures are worth saying out loud is
  // decided once, where the failure becomes words, not twice.
  retryAfterSeconds: z.number().int().positive().optional().catch(undefined),
  requestId: z.string().min(1).max(200).optional().catch(undefined),
  alternativeModel: z.string().min(1).max(200).optional().catch(undefined),
  resetsAt: z.string().min(1).max(64).optional().catch(undefined),
  recoveryHref: z.string().min(1).max(2_048).optional().catch(undefined),
  localContext: localContextSchema.optional().catch(undefined),
});
/** Follow-ups steered into the turn that it ended before reading, the newest last. */
const unsentSteersSchema = z.number().int().positive().optional().catch(undefined);
const turnTerminalEventSchema = z.object({
  threadId: z.string().min(1),
  turnId: z.string().min(1),
  status: z.enum(['completed', 'failed']),
  response: z.string(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadTokens: z.number().int().positive().optional().catch(undefined),
  cacheWriteTokens: z.number().int().positive().optional().catch(undefined),
  error: z.string().nullable().optional(),
  failure: turnFailureSchema.nullable().optional().catch(null),
  managedRequestIds: z.array(z.string().min(1).max(200)).max(500).optional().catch(undefined),
  contextTokens: z.number().int().nonnegative().optional().catch(undefined),
  unsentSteers: unsentSteersSchema,
});
const turnModelEventSchema = z.object({
  threadId: z.string().min(1),
  turnId: z.string().min(1),
  model: z.string().min(1).max(200),
  provider: z.string().max(100),
  autoSelection: z.string().max(100).optional().catch(undefined),
  fallbackFrom: z.string().max(200).optional().catch(undefined),
});
const approvalQuestionSchema = z
  .object({
    question: z.string().max(8_000),
    options: z.array(z.string().max(1_000)).max(50).default([]),
    optionDetails: z
      .array(
        z.object({
          label: z.string().max(1_000),
          description: z.string().max(2_000).optional().catch(undefined),
          preview: z.string().max(4_000).optional().catch(undefined),
        }),
      )
      .max(50)
      .optional()
      .catch(undefined),
  })
  .nullish()
  .catch(undefined);

/** What an approval shows beyond its text. A field that does not parse is left out, never guessed. */
const approvalShownFields = {
  command: z.string().max(100_000).optional().catch(undefined),
  fileChanges: z
    .array(
      z.object({
        path: z.string().min(1).max(8_192),
        oldText: z.string().max(1_000_000).nullable(),
        newText: z.string().max(1_000_000),
      }),
    )
    .optional()
    .catch(undefined),
  askReason: z
    .enum([
      'permission_mode',
      'policy_rule',
      'saved_rule',
      'untrusted_folder',
      'protected_path',
      'outside_folder',
      'sensitive_file',
      'repeated_action',
      'agent_request',
      'always_asks',
    ])
    .optional()
    .catch(undefined),
} as const;

const approvalRequestedEventSchema = z.object({
  threadId: z.string().min(1),
  turnId: z.string().min(1),
  requestId: z.string().min(1),
  kind: z.string(),
  summary: z.string(),
  detail: z.string(),
  // The host classified the call before it asked. A runtime that sends
  // neither leaves both absent, and the card says so rather than assuming the
  // gentler answer.
  riskLevel: z.enum(APPROVAL_RISK_LEVELS).optional().catch(undefined),
  reversible: z.boolean().optional().catch(undefined),
  proposedContent: z.string().max(1_000_000).optional().catch(undefined),
  editable: z.boolean().optional().catch(undefined),
  alwaysAllowSaved: z.boolean().optional().catch(undefined),
  requiresExplicitDecision: z.boolean().optional().catch(undefined),
  question: approvalQuestionSchema,
  ...approvalShownFields,
});
const threadReconnectResponseSchema = z.object({
  activeTurn: z
    .object({
      turnId: z.string().min(1),
      partialResponse: z.string(),
      nextDeltaIndex: z.number().int().nonnegative().optional(),
      pendingApprovals: z
        .array(
          z.object({
            requestId: z.string().min(1),
            kind: z.string().default(''),
            summary: z.string(),
            detail: z.string(),
            riskLevel: z.enum(APPROVAL_RISK_LEVELS).optional().catch(undefined),
            reversible: z.boolean().optional().catch(undefined),
            proposedContent: z.string().max(1_000_000).optional().catch(undefined),
            alwaysAllowSaved: z.boolean().optional().catch(undefined),
            requiresExplicitDecision: z.boolean().optional().catch(undefined),
            question: approvalQuestionSchema,
            ...approvalShownFields,
          }),
        )
        .default([]),
    })
    .optional(),
});

export type ThreadActiveTurn = NonNullable<
  z.infer<typeof threadReconnectResponseSchema>['activeTurn']
>;

const turnInterruptedEventSchema = z.object({
  threadId: z.string().min(1),
  turnId: z.string().min(1),
  status: z.literal('interrupted'),
  unsentSteers: unsentSteersSchema,
});
const mcpStatusEventSchema = z.object({
  threadId: z.string().min(1),
  message: z.string().nullable().optional(),
});
const toolCategorySchema = z
  .enum([
    'web-search',
    'web-fetch',
    'code-execution',
    'filesystem',
    'shell',
    'skill',
    'memory',
    'connector',
    'mcp',
    'computer-use',
    'artifact',
    'other',
  ])
  .catch('other');
const toolExecutionStartSchema = z.object({
  type: z.literal('tool-execution-start'),
  toolCallId: z.string().min(1),
  name: z.string().min(1),
  category: toolCategorySchema,
  summary: z.string().min(1),
  input: z.unknown(),
});
const toolExecutionEndSchema = z.object({
  type: z.literal('tool-execution-end'),
  toolCallId: z.string().min(1),
  name: z.string().min(1),
  output: z.unknown(),
  isError: z.boolean(),
  elapsedMs: z.number().int().nonnegative().optional(),
});
const progressUpdateSchema = z.object({
  type: z.literal('progress-update'),
  progressId: z.string().min(1),
  summary: z.string().min(1),
  detail: z.string().optional(),
  status: z.enum(['running', 'completed', 'failed']),
  // Words this version cannot read leave the English ones beside them.
  localContext: localContextSchema.optional().catch(undefined),
});
const agentEventSourceSchema: z.ZodType<AgentEventSource> = z.object({
  url: z.string().min(1).max(8_192),
  title: z.string().max(2_000),
  snippet: z.string().max(8_000).optional(),
});
const sourceListSchema = z.object({
  type: z.literal('source-list'),
  toolCallId: z.string().max(200).optional(),
  query: z.string().max(2_000).optional(),
  sources: z.array(agentEventSourceSchema).max(500),
});

const agentEventEnvelopeSchema = z.object({
  schemaVersion: z.literal(AGENT_EVENT_SCHEMA_VERSION),
  sessionId: z.string().min(1),
  turnId: z.string().min(1),
  sequence: z.number().int().nonnegative(),
  emittedAtMs: z.number().int().nonnegative(),
  event: z.discriminatedUnion('type', [
    toolExecutionStartSchema,
    toolExecutionEndSchema,
    progressUpdateSchema,
    sourceListSchema,
  ]),
});

export type LocalRuntimeEvent =
  | ({ type: 'output_delta' } & z.infer<typeof outputDeltaEventSchema>)
  | ({ type: 'turn_completed' } & z.infer<typeof turnTerminalEventSchema>)
  | ({ type: 'turn_failed' } & z.infer<typeof turnTerminalEventSchema>)
  | ({ type: 'turn_interrupted' } & z.infer<typeof turnInterruptedEventSchema>)
  | ({ type: 'turn_model' } & z.infer<typeof turnModelEventSchema>)
  | ({ type: 'approval_requested' } & z.infer<typeof approvalRequestedEventSchema>)
  | ({ type: 'child_task' } & z.infer<typeof turnChildTaskSchema>)
  | ({
      type: 'tool_execution_start';
      threadId: string;
      turnId: string;
      sequence: number;
      emittedAtMs: number;
      envelope?: AgentEventEnvelope;
    } & Omit<z.infer<typeof toolExecutionStartSchema>, 'type'>)
  | ({
      type: 'tool_execution_end';
      threadId: string;
      turnId: string;
      sequence: number;
      emittedAtMs: number;
      envelope?: AgentEventEnvelope;
    } & Omit<z.infer<typeof toolExecutionEndSchema>, 'type'>)
  | ({
      type: 'progress_update';
      threadId: string;
      turnId: string;
      sequence: number;
      emittedAtMs: number;
      envelope?: AgentEventEnvelope;
    } & Omit<z.infer<typeof progressUpdateSchema>, 'type'>)
  | ({
      type: 'source_list';
      threadId: string;
      turnId: string;
      envelope?: AgentEventEnvelope;
    } & Omit<z.infer<typeof sourceListSchema>, 'type'>)
  | ({
      type: 'mcp_status';
      status: 'loading' | 'ready' | 'unavailable';
    } & z.infer<typeof mcpStatusEventSchema>)
  | { type: 'agent_event'; threadId: string; turnId: string; envelope: AgentEventEnvelope }
  | ({ type: 'thread_todos' } & z.infer<typeof threadTodosEventSchema>)
  | { type: 'runtime_disconnected'; error: string };

export type LocalTurnEvent = Extract<LocalRuntimeEvent, { turnId: string }>;

function parseRuntimeEvent(notification: AppServerNotification): LocalRuntimeEvent | undefined {
  if (notification.method === 'turn/childTask') {
    const parsed = turnChildTaskSchema.safeParse(notification.params);
    return parsed.success ? { type: 'child_task', ...parsed.data } : undefined;
  }
  if (notification.method === 'thread/plan') {
    const parsed = threadTodosEventSchema.safeParse(notification.params);
    return parsed.success ? { type: 'thread_todos', ...parsed.data } : undefined;
  }
  if (notification.method === 'turn/output_delta') {
    const parsed = outputDeltaEventSchema.safeParse(notification.params);
    return parsed.success ? { type: 'output_delta', ...parsed.data } : undefined;
  }
  if (notification.method === 'turn/completed' || notification.method === 'turn/failed') {
    const parsed = turnTerminalEventSchema.safeParse(notification.params);
    if (!parsed.success) return undefined;
    return {
      type: notification.method === 'turn/completed' ? 'turn_completed' : 'turn_failed',
      ...parsed.data,
    };
  }
  if (notification.method === 'turn/model') {
    const parsed = turnModelEventSchema.safeParse(notification.params);
    return parsed.success ? { type: 'turn_model', ...parsed.data } : undefined;
  }
  if (notification.method === 'approval/requested') {
    const parsed = approvalRequestedEventSchema.safeParse(notification.params);
    return parsed.success ? { type: 'approval_requested', ...parsed.data } : undefined;
  }
  if (notification.method === 'turn/agent_event') {
    const shared = parseAgentEventDelta(notification.params);
    const envelope = shared === null ? {} : { envelope: shared };
    const parsed = agentEventEnvelopeSchema.safeParse(notification.params);
    if (!parsed.success) {
      return shared === null
        ? undefined
        : {
            type: 'agent_event',
            threadId: shared.sessionId,
            turnId: shared.turnId,
            envelope: shared,
          };
    }
    const { sessionId: threadId, turnId, sequence, emittedAtMs, event } = parsed.data;
    const kind = messageKindForAgentEvent(event.type);
    if (kind === 'tool_call' && event.type === 'tool-execution-start') {
      return {
        type: 'tool_execution_start',
        ...envelope,
        threadId,
        turnId,
        sequence,
        emittedAtMs,
        toolCallId: event.toolCallId,
        name: event.name,
        category: event.category,
        summary: event.summary,
        input: event.input,
      };
    }
    if (kind === 'citation' && event.type === 'source-list') {
      return {
        type: 'source_list',
        ...envelope,
        threadId,
        turnId,
        sources: event.sources,
        ...(event.query === undefined ? {} : { query: event.query }),
        ...(event.toolCallId === undefined ? {} : { toolCallId: event.toolCallId }),
      };
    }
    if (kind === 'tool_result' && event.type === 'tool-execution-end') {
      return {
        type: 'tool_execution_end',
        ...envelope,
        threadId,
        turnId,
        sequence,
        emittedAtMs,
        toolCallId: event.toolCallId,
        name: event.name,
        output: event.output,
        isError: event.isError,
        elapsedMs: event.elapsedMs,
      };
    }
    if (event.type !== 'progress-update') return undefined;
    return {
      type: 'progress_update',
      ...envelope,
      threadId,
      turnId,
      sequence,
      emittedAtMs,
      progressId: event.progressId,
      summary: event.summary,
      detail: event.detail,
      status: event.status,
      ...(event.localContext === undefined ? {} : { localContext: event.localContext }),
    };
  }
  if (notification.method === 'turn/interrupted') {
    const parsed = turnInterruptedEventSchema.safeParse(notification.params);
    return parsed.success ? { type: 'turn_interrupted', ...parsed.data } : undefined;
  }
  if (
    notification.method === 'mcp/loading' ||
    notification.method === 'mcp/ready' ||
    notification.method === 'mcp/unavailable'
  ) {
    const parsed = mcpStatusEventSchema.safeParse(notification.params);
    if (!parsed.success) return undefined;
    return {
      type: 'mcp_status',
      status: notification.method.slice('mcp/'.length) as 'loading' | 'ready' | 'unavailable',
      ...parsed.data,
    };
  }
  return undefined;
}

/** The runtime no longer holds what a request names, such as an approval already settled. */
export const RUNTIME_NOT_FOUND_CODE = -32004;

export class LocalRuntimeProtocolError extends Error {
  constructor(
    message: string,
    public readonly code: number,
    public readonly data?: unknown,
  ) {
    super(message);
    this.name = 'LocalRuntimeProtocolError';
  }
}

const THREAD_WRITER_CONFLICT_ERROR_CODE = -32011;
const threadWriterConflictSchema = z.object({
  threadId: z.string().min(1),
  writer: threadWriterSchema,
});

export function writerConflictHolder(error: unknown): string | undefined {
  if (
    !(error instanceof LocalRuntimeProtocolError) ||
    error.code !== THREAD_WRITER_CONFLICT_ERROR_CODE
  ) {
    return undefined;
  }
  const conflict = threadWriterConflictSchema.safeParse(error.data);
  return conflict.success ? conflict.data.writer.holderLabel : undefined;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class JsonlConnection {
  private readonly pending = new Map<string, PendingRequest>();
  private readonly notificationListeners = new Set<(value: AppServerNotification) => void>();
  private buffer = '';
  private nextId = 1;
  private closed = false;

  constructor(
    input: Readable,
    private readonly output: Writable,
    private readonly onClose?: (error: Error) => void,
    describeInputEnd: () => Promise<Error> = () =>
      Promise.resolve(new Error('AGI local runtime closed stdout')),
  ) {
    input.setEncoding('utf8');
    input.on('data', (chunk: string) => this.acceptChunk(chunk));
    input.on('error', (error) => this.close(error));
    input.on('end', () => {
      void describeInputEnd().then((error) => this.close(error));
    });
    output.on('error', (error) => this.close(error));
  }

  onNotification(listener: (value: AppServerNotification) => void): { dispose(): void } {
    this.notificationListeners.add(listener);
    return { dispose: () => this.notificationListeners.delete(listener) };
  }

  async request(
    method: string,
    params: unknown,
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  ): Promise<unknown> {
    if (this.closed) throw new Error('AGI local runtime connection is closed');
    const id = this.nextId++;
    const key = String(id);
    const response = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(key);
        reject(new Error(`AGI local runtime request timed out: ${method}`));
      }, timeoutMs);
      this.pending.set(key, { resolve, reject, timer });
    });

    try {
      await this.writeLine(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
    } catch (error) {
      const pending = this.pending.get(key);
      if (pending !== undefined) {
        clearTimeout(pending.timer);
        this.pending.delete(key);
        pending.reject(error instanceof Error ? error : new Error(String(error)));
      }
    }
    return response;
  }

  close(error = new Error('AGI local runtime connection closed')): void {
    if (this.closed) return;
    this.closed = true;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
    this.notificationListeners.clear();
    this.onClose?.(error);
  }

  private acceptChunk(chunk: string): void {
    this.buffer += chunk;
    if (Buffer.byteLength(this.buffer, 'utf8') > MAX_LINE_BYTES && !this.buffer.includes('\n')) {
      this.close(new Error('AGI local runtime emitted an oversized JSONL frame'));
      return;
    }

    let newline = this.buffer.indexOf('\n');
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (Buffer.byteLength(line, 'utf8') > MAX_LINE_BYTES) {
        this.close(new Error('AGI local runtime emitted an oversized JSONL frame'));
        return;
      }
      if (line !== '') this.acceptLine(line);
      newline = this.buffer.indexOf('\n');
    }
  }

  private acceptLine(line: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      this.close(
        new Error(
          `AGI local runtime emitted malformed JSON on its protocol stream: ${JSON.stringify(
            redactTelemetryText(line.slice(0, MAX_REJECTED_LINE_CHARS)),
          )}`,
        ),
      );
      return;
    }

    const response = responseSchema.safeParse(parsed);
    if (response.success && response.data.id === null) {
      const protocolError = response.data.error;
      this.close(
        protocolError === undefined
          ? new Error('AGI local runtime emitted a response without a request id')
          : new LocalRuntimeProtocolError(
              protocolError.message,
              protocolError.code,
              protocolError.data,
            ),
      );
      return;
    }
    if (response.success) {
      const pending = this.pending.get(String(response.data.id));
      if (pending === undefined) return;
      clearTimeout(pending.timer);
      this.pending.delete(String(response.data.id));
      if (response.data.error !== undefined) {
        pending.reject(
          new LocalRuntimeProtocolError(
            response.data.error.message,
            response.data.error.code,
            response.data.error.data,
          ),
        );
      } else {
        pending.resolve(response.data.result);
      }
      return;
    }

    const notification = notificationSchema.safeParse(parsed);
    if (!notification.success) {
      this.close(new Error('AGI local runtime emitted an invalid protocol message'));
      return;
    }
    const value = notification.data as AppServerNotification;
    for (const listener of this.notificationListeners) listener(value);
  }

  private writeLine(line: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.output.write(`${line}\n`, (error) => {
        if (error !== null && error !== undefined) reject(error);
        else resolve();
      });
    });
  }
}

export type SpawnLocalRuntime = (
  command: string,
  args: readonly string[],
  options: Parameters<typeof nodeSpawn>[2],
) => ChildProcessWithoutNullStreams;

export type TerminateLocalRuntimeTree = (child: ChildProcessWithoutNullStreams) => Promise<void>;

export interface LocalRuntimeClientOptions {
  cliPath: string | (() => CliResolution);
  workspaceTrusted: () => boolean;
  memoryEnabled?: () => boolean;
  bypassPermissionsAvailable?: () => boolean;
  requireShellApproval?: () => boolean;
  /** When the user consented to AGI working in `cwd`; undefined withholds consent. */
  workspaceConsentAtMs?: () => number | undefined;
  cwd: string;
  clientVersion: string;
  environmentLabel?: string;
  /**
   * Answers what a turn asks about this window. Given here and not to one chat,
   * so every turn of this runtime has it, whoever started it.
   */
  answerEditor?: (query: EditorQuery, cwd: string) => Promise<EditorAnswer>;
  /** The AGI service the editor is signed in to; the CLI is pointed at the same one. */
  serviceOrigin?: () => string;
  spawn?: SpawnLocalRuntime;
  terminateProcessTree?: TerminateLocalRuntimeTree;
}

interface RunningTurn {
  threadId: string;
  mode?: { mode: NonNullable<TurnStartParams['agentMode']>; editAutomatically: boolean };
  unansweredChecks?: number;
}

const MAX_UNANSWERED_CHECKS = 3;

export class LocalRuntimeClient {
  private child?: ChildProcessWithoutNullStreams;
  private connection?: JsonlConnection;
  private childExitPromise?: Promise<void>;
  private initializePromise?: Promise<InitializeResponse>;
  private disposePromise?: Promise<void>;
  private restartPromise?: Promise<void>;
  private readonly notificationListeners = new Set<(value: AppServerNotification) => void>();
  private readonly eventListeners = new Set<(value: LocalRuntimeEvent) => void>();
  private readonly runningTurns = new Map<string, RunningTurn>();
  private readonly threadsWithTurns = new Set<string>();
  private readonly turnsEndedEarly = new Set<string>();
  private readonly workListeners = new Set<() => void>();
  private pendingWork = 0;
  private openTurnAnswers = 0;
  private workCheck: Promise<void> | undefined;
  private stderrTail = '';
  private disposed = false;
  private launchedBypassPermissionsAvailable = false;

  constructor(private readonly options: LocalRuntimeClientOptions) {}

  initialize(): Promise<InitializeResponse> {
    if (this.initializePromise !== undefined) return this.initializePromise;
    const attempt = this.initializeOnce();
    this.initializePromise = attempt;
    void attempt.catch((error: unknown) => {
      if (this.initializePromise !== attempt) return;
      this.resetProcess(error instanceof Error ? error : new Error(String(error)), true);
    });
    return attempt;
  }

  async startThread(params: ThreadStartParams): Promise<ThreadSummary> {
    const requestedRoot = params.cwd && workspaceRealpath(params.cwd);
    const connection = await this.readyConnection();
    const result = await connection.request(
      'thread/start',
      requestedRoot ? { ...params, cwd: requestedRoot } : params,
      THREAD_START_TIMEOUT_MS,
    );
    const thread = threadStartResponseSchema.parse(result).thread as ThreadSummary;
    if (requestedRoot && !isSameWorkspacePath(requestedRoot, thread.cwd)) {
      throw new Error('The local runtime returned a thread outside the requested workspace.');
    }
    return thread;
  }

  async listThreads(params: ThreadListParams): Promise<ThreadListResponse> {
    const connection = await this.readyConnection();
    return threadListResponseSchema.parse(
      await connection.request('thread/list', params),
    ) as ThreadListResponse;
  }

  async listLocalModels(options: { refresh?: boolean } = {}): Promise<LocalModelListResponse> {
    const connection = await this.readyConnection();
    return localModelListResponseSchema.parse(
      await connection.request('model/list', options.refresh === true ? { refresh: true } : {}),
    ) as LocalModelListResponse;
  }

  async resumeThread(threadId: string): Promise<ThreadSummary> {
    const connection = await this.readyConnection();
    const result = await connection.request('thread/resume', { threadId });
    return threadStartResponseSchema.parse(result).thread as ThreadSummary;
  }

  async readThread(threadId: string): Promise<ThreadReadResponse> {
    const connection = await this.readyConnection();
    return threadReadResponseSchema.parse(
      await connection.request('thread/read', { threadId }),
    ) as ThreadReadResponse;
  }

  async forkThread(
    threadId: string,
    title?: string,
    throughMessageIndex?: number,
  ): Promise<ThreadSummary> {
    const connection = await this.readyConnection();
    if (throughMessageIndex !== undefined && !(await this.offers('forkAtMessage'))) {
      throw new Error(
        'The installed AGI CLI can only fork a whole session. Update the AGI CLI to branch from a message.',
      );
    }
    const result = await connection.request('thread/fork', {
      threadId,
      ...(title !== undefined ? { title } : {}),
      ...(throughMessageIndex === undefined ? {} : { throughMessageIndex }),
    });
    return threadStartResponseSchema.parse(result).thread as ThreadSummary;
  }

  async searchThreads(query: string, includeArchived = false): Promise<ThreadSearchResults> {
    const connection = await this.readyConnection();
    if (!(await this.offers('threadSearch'))) {
      throw new Error(
        'The installed AGI CLI cannot search session transcripts. Update the AGI CLI to search them.',
      );
    }
    return threadSearchResponseSchema.parse(
      await connection.request('thread/search', { query, includeArchived }),
    );
  }

  async inspectMcpServer(name: string): Promise<McpServerInspection> {
    const connection = await this.readyConnection();
    return mcpServerInspectionSchema.parse(
      await connection.request('mcp/inspect', { name }, MCP_PROBE_TIMEOUT_MS),
    );
  }

  async decidePlan(
    threadId: string,
    decision: 'approve' | 'reject',
    feedback?: string,
  ): Promise<void> {
    const connection = await this.readyConnection();
    await connection.request(
      'plan/decide',
      feedback === undefined ? { threadId, decision } : { threadId, decision, feedback },
    );
  }

  async planPullRequest(): Promise<PullRequestPlan> {
    const connection = await this.readyConnection();
    return pullRequestPlanSchema.parse(await connection.request('git/pullRequest/plan', {}));
  }

  async createPullRequest(request: {
    title: string;
    body?: string;
    base: string;
    confirmedRemote: string;
    confirmedBranch: string;
    confirmedHead: string;
    confirmedCommits: number;
  }): Promise<PullRequestResult> {
    const connection = await this.readyConnection();
    return pullRequestResultSchema.parse(
      await connection.request('git/pullRequest', request, PULL_REQUEST_TIMEOUT_MS),
    );
  }

  async listSavedPermissions(): Promise<SavedPermissionList> {
    const connection = await this.readyConnection();
    return savedPermissionsResponseSchema.parse(await connection.request('permissions/list', {}));
  }

  async removeSavedPermission(id: string): Promise<SavedPermissionList> {
    const connection = await this.readyConnection();
    return savedPermissionsResponseSchema.parse(
      await connection.request('permissions/remove', { id }),
    );
  }

  async listPermissionRules(): Promise<PermissionRuleList> {
    const connection = await this.readyConnection();
    return permissionRulesResponseSchema.parse(await connection.request('permissions/rules', {}));
  }

  async addPermissionRule(rule: {
    kind: 'command' | 'domain' | 'mcp';
    target: string;
    decision: PermissionRule['decision'];
  }): Promise<PermissionRuleList> {
    const connection = await this.readyConnection();
    return permissionRulesResponseSchema.parse(await connection.request('permissions/add', rule));
  }

  async listTrustedFolders(): Promise<TrustedFolderList> {
    const connection = await this.readyConnection();
    return trustListResponseSchema.parse(await connection.request('trust/list', {}));
  }

  async revokeTrustedFolder(path: string): Promise<TrustedFolderList> {
    const connection = await this.readyConnection();
    return trustListResponseSchema.parse(await connection.request('trust/revoke', { path }));
  }

  async listProviderKeys(): Promise<ProviderKeyList> {
    const connection = await this.readyConnection();
    return providerKeysResponseSchema.parse(await connection.request('providers/list', {}));
  }

  async setProviderKey(provider: string, apiKey: string): Promise<ProviderKeyList> {
    const connection = await this.readyConnection();
    const keys = providerKeysResponseSchema.parse(
      await connection.request('providers/setKey', { provider, apiKey }),
    );
    await this.listLocalModels({ refresh: true });
    return keys;
  }

  async removeProviderKey(provider: string): Promise<ProviderKeyList> {
    const connection = await this.readyConnection();
    const keys = providerKeysResponseSchema.parse(
      await connection.request('providers/removeKey', { provider }),
    );
    await this.listLocalModels({ refresh: true });
    return keys;
  }

  async unarchiveThread(threadId: string): Promise<void> {
    const connection = await this.readyConnection();
    if (!(await this.offers('threadUnarchive'))) {
      throw new Error(
        'The installed AGI CLI cannot restore archived sessions. Update the AGI CLI to restore them.',
      );
    }
    await connection.request('thread/unarchive', { threadId });
  }

  async handOffThread(
    threadId: string,
    toEnvironment: HandoffEnvironment,
  ): Promise<DeveloperSessionHandoff> {
    const connection = await this.readyConnection();
    const result = await connection.request('thread/handoff', { threadId, toEnvironment });
    return handoffResponseSchema.parse(result) as unknown as DeveloperSessionHandoff;
  }

  async acceptHandoff(handoff: DeveloperSessionHandoff): Promise<HandoffAdmission> {
    const connection = await this.readyConnection();
    const result = await connection.request('thread/handoff/accept', { handoff });
    return handoffAdmissionSchema.parse(result) as unknown as HandoffAdmission;
  }

  async archiveThread(threadId: string): Promise<void> {
    const connection = await this.readyConnection();
    await connection.request('thread/archive', { threadId });
  }

  async setThreadPinned(params: ThreadPinParams): Promise<void> {
    if (!(await this.offers('threadPin'))) {
      throw new Error('Update the AGI CLI to pin developer sessions.');
    }
    const connection = await this.readyConnection();
    const result = z
      .object({ pinned: z.boolean() })
      .parse(await connection.request(DEVELOPER_SESSION_TABLE.methods.THREAD_PIN, params));
    if (result.pinned !== params.pinned) {
      throw new Error('The AGI CLI did not confirm the pin change.');
    }
  }

  async archiveInactiveThread(
    params: ThreadArchiveInactiveParams,
  ): Promise<ThreadArchiveInactiveResponse | undefined> {
    if (!(await this.offers('inactiveThreadArchive'))) return undefined;
    const connection = await this.readyConnection();
    const result = await connection.request(
      DEVELOPER_SESSION_TABLE.methods.THREAD_ARCHIVE_INACTIVE,
      params,
    );
    return z.object({ archived: z.boolean() }).parse(result);
  }

  async reconnectThread(threadId: string): Promise<ThreadActiveTurn | null> {
    const connection = await this.readyConnection();
    if (!(await this.offers('reconnect'))) return null;
    return this.whileTurnAnswerIsOpen(async () => {
      const counted = this.turnsOf(threadId);
      const result = threadReconnectResponseSchema.parse(
        await connection.request('thread/reconnect', { threadId }),
      );
      const activeTurn = result.activeTurn ?? null;
      this.forgetTurns(counted.filter((turnId) => turnId !== activeTurn?.turnId));
      if (activeTurn !== null) this.countTurn(activeTurn.turnId, { threadId });
      return activeTurn;
    });
  }

  async releaseWriter(threadId: string): Promise<void> {
    const connection = await this.readyConnection();
    if (!(await this.offers('writerLease'))) return;
    await connection.request('thread/writer/release', { threadId });
  }

  async takeOverWriter(threadId: string): Promise<ThreadSummary> {
    const connection = await this.readyConnection();
    if (!(await this.offers('writerLease'))) {
      throw new Error(
        'The installed AGI CLI cannot hand a session from another app to this one. Update the AGI CLI to take it over.',
      );
    }
    const result = await connection.request('thread/writer/takeover', { threadId });
    return threadStartResponseSchema.parse(result).thread as ThreadSummary;
  }

  async deleteThread(threadId: string): Promise<void> {
    const connection = await this.readyConnection();
    const { capabilities } = await this.initialize();
    if (capabilities.threadDelete !== true) {
      throw new Error(
        'The installed AGI CLI cannot delete developer sessions. Update the AGI CLI, or archive the session instead.',
      );
    }
    await connection.request('thread/delete', { threadId });
  }

  async offers(capability: keyof AppServerCapabilities): Promise<boolean> {
    return (await this.initialize()).capabilities[capability] === true;
  }

  async listReviewableTurnFiles(threadId: string): Promise<Map<string, string[]>> {
    if (!(await this.offers('checkpoints'))) return new Map();
    const connection = await this.readyConnection();
    const response = checkpointReviewListSchema.parse(
      await connection.request(DEVELOPER_SESSION_TABLE.methods.CHECKPOINT_LIST, { threadId }),
    );
    if (response.threadId !== threadId) {
      throw new Error('The CLI returned saved changes for a different session.');
    }
    if (!response.available) return new Map();
    return new Map(
      response.turns
        .filter((turn) => turn.finishedAt !== undefined && turn.files.length > 0)
        .map((turn) => [turn.turnId, turn.files.map((file) => file.path)]),
    );
  }

  async readTurnCheckpointDiff(threadId: string, turnId: string): Promise<CheckpointDiffResponse> {
    const connection = await this.readyConnection();
    const response = checkpointDiffSchema.parse(
      await connection.request(DEVELOPER_SESSION_TABLE.methods.CHECKPOINT_DIFF, {
        threadId,
        turnId,
      }),
    );
    if (response.threadId !== threadId || response.turnId !== turnId) {
      throw new Error('The CLI returned a checkpoint for a different turn.');
    }
    return response;
  }

  /**
   * Reverses what one turn did to these files and nothing else. A file that has moved on from the
   * turn is reported as conflicted and left as it is. With `preview` nothing changes.
   */
  async revertTurnFiles(
    threadId: string,
    turnId: string,
    paths: readonly string[],
    preview: boolean,
  ): Promise<CheckpointSectionsResponse> {
    const connection = await this.readyConnection();
    return checkpointSectionsSchema.parse(
      await connection.request(DEVELOPER_SESSION_TABLE.methods.CHECKPOINT_REVERT, {
        threadId,
        turnId,
        sections: paths.map((path) => ({ path })),
        preview,
      }),
    );
  }

  /**
   * Restores the files of a turn, and with `restore` its conversation, from the turn checkpoints:
   * only what this chat's own tools wrote unless `alsoRestore` names more. With `preview` nothing
   * changes and the answer sorts every file that differs into the groups a person chooses from.
   */
  async revertThread(
    params: ThreadRevertParams,
  ): Promise<z.infer<typeof threadRevertResponseSchema>> {
    const connection = await this.readyConnection();
    return threadRevertResponseSchema.parse(
      await connection.request(DEVELOPER_SESSION_TABLE.methods.THREAD_REVERT, params),
    );
  }

  /** One file a turn changed itself, as it stood before the turn (`checkpoint/file`). */
  async readTurnCheckpointFile(
    threadId: string,
    turnId: string,
    path: string,
  ): Promise<CheckpointFileResponse> {
    const connection = await this.readyConnection();
    const response = checkpointFileSchema.parse(
      await connection.request(DEVELOPER_SESSION_TABLE.methods.CHECKPOINT_FILE, {
        threadId,
        turnId,
        path,
      }),
    );
    if (response.threadId !== threadId || response.turnId !== turnId || response.path !== path) {
      throw new Error('The CLI returned a different file than the one asked for.');
    }
    return response;
  }

  async listCheckpoints(threadId: string): Promise<ThreadCheckpointList> {
    const connection = await this.readyConnection();
    if (!(await this.offers('checkpoints'))) {
      throw new Error('The installed AGI CLI keeps no checkpoints. Update the AGI CLI to rewind.');
    }
    return threadCheckpointsResponseSchema.parse(
      await connection.request('thread/checkpoints', { threadId }),
    );
  }

  async rewindThread(params: ThreadRewindParams): Promise<ThreadRewindOutcome> {
    const connection = await this.readyConnection();
    if (!(await this.offers('checkpoints'))) {
      throw new Error('The installed AGI CLI keeps no checkpoints. Update the AGI CLI to rewind.');
    }
    if (params.restore === 'fork_and_code' && !(await this.offers('forkAndRewind'))) {
      throw new Error('Update the AGI CLI to fork a conversation and rewind code together.');
    }
    return threadRewindResponseSchema.parse(await connection.request('thread/rewind', params));
  }

  askSideQuestion(
    params: ThreadSideQuestionParams,
    onDelta: (delta: string) => void,
  ): Promise<ThreadSideQuestionResponse> {
    return this.whileWorking(() => this.requestSideQuestion(params, onDelta));
  }

  private async requestSideQuestion(
    params: ThreadSideQuestionParams,
    onDelta: (delta: string) => void,
  ): Promise<ThreadSideQuestionResponse> {
    const connection = await this.readyConnection();
    if (!(await this.offers('sideQuestion'))) {
      throw new Error(
        'The installed AGI CLI cannot answer a side question. Update the AGI CLI to ask one.',
      );
    }
    const subscription = this.onNotification((notification) => {
      if (notification.method !== 'thread/sideQuestion/delta') return;
      const parsed = threadSideQuestionDeltaSchema.safeParse(notification.params);
      if (
        parsed.success &&
        parsed.data.threadId === params.threadId &&
        parsed.data.requestId === params.requestId
      ) {
        onDelta(parsed.data.delta);
      }
    });
    try {
      return threadSideQuestionResponseSchema.parse(
        await connection.request('thread/sideQuestion', params, SIDE_QUESTION_TIMEOUT_MS),
      );
    } finally {
      subscription.dispose();
    }
  }

  compactThread(threadId: string, instructions?: string): Promise<ThreadCompactResponse> {
    return this.whileWorking(() => this.requestCompaction(threadId, instructions));
  }

  private async requestCompaction(
    threadId: string,
    instructions?: string,
  ): Promise<ThreadCompactResponse> {
    const connection = await this.readyConnection();
    if (!(await this.offers('threadCompact'))) {
      throw new Error(
        'The installed AGI CLI cannot summarize a session. Update the AGI CLI to compact it.',
      );
    }
    return threadCompactResponseSchema.parse(
      await connection.request(
        'thread/compact',
        { threadId, ...(instructions === undefined ? {} : { instructions }) },
        THREAD_COMPACT_TIMEOUT_MS,
      ),
    );
  }

  startTurn(params: TurnStartParams): Promise<TurnSummary> {
    return this.whileWorking(() =>
      this.whileTurnAnswerIsOpen(async () => {
        const { threadId, agentMode, requireShellApproval } = params;
        const counted = this.turnsOf(threadId);
        const turn = await this.requestTurn(params);
        this.threadsWithTurns.add(threadId);
        this.forgetTurns(counted);
        this.countTurn(turn.id, {
          threadId,
          ...(agentMode === undefined
            ? {}
            : {
                mode: {
                  mode: agentMode,
                  editAutomatically:
                    agentMode === 'auto' &&
                    (requireShellApproval === true ||
                      this.options.requireShellApproval?.() === true),
                },
              }),
        });
        return turn;
      }),
    );
  }

  turnMode(turnId: string): RunningTurn['mode'] {
    return this.runningTurns.get(turnId)?.mode;
  }

  runningWork(): number {
    return this.runningTurns.size + this.pendingWork;
  }

  confirmRunningWork(): Promise<void> {
    this.workCheck ??= Promise.all(
      [...new Set([...this.runningTurns.values()].map(({ threadId }) => threadId))].map(
        (threadId) => this.confirmTurnsOf(threadId),
      ),
    ).then(() => {
      this.workCheck = undefined;
    });
    return this.workCheck;
  }

  private async confirmTurnsOf(threadId: string): Promise<void> {
    const counted = this.turnsOf(threadId);
    try {
      if (await this.offers('reconnect')) {
        await this.reconnectThread(threadId);
      } else {
        const { status } = (await this.readThread(threadId)).thread;
        if (status !== 'running' && status !== 'awaiting_approval') this.forgetTurns(counted);
      }
      for (const turnId of counted) delete this.runningTurns.get(turnId)?.unansweredChecks;
    } catch (error) {
      const gone =
        error instanceof LocalRuntimeProtocolError && error.code === RUNTIME_NOT_FOUND_CODE;
      this.forgetTurns(
        counted.filter((turnId) => {
          const turn = this.runningTurns.get(turnId);
          if (turn === undefined) return false;
          turn.unansweredChecks = (turn.unansweredChecks ?? 0) + 1;
          return gone || turn.unansweredChecks >= MAX_UNANSWERED_CHECKS;
        }),
      );
    }
  }

  private turnsOf(threadId: string): string[] {
    return [...this.runningTurns].flatMap(([id, turn]) => (turn.threadId === threadId ? [id] : []));
  }

  private countTurn(turnId: string, turn: RunningTurn): void {
    if (this.turnsEndedEarly.has(turnId) || this.runningTurns.has(turnId)) return;
    this.runningTurns.set(turnId, turn);
  }

  private forgetTurns(turnIds: readonly string[]): void {
    for (const turnId of turnIds) this.runningTurns.delete(turnId);
    if (turnIds.length > 0) this.reportWorkChange();
  }

  mayRunBackgroundCommands(): boolean {
    return this.connection !== undefined && this.threadsWithTurns.size > 0;
  }

  async runningBackgroundCommands(): Promise<number | undefined> {
    if (!this.mayRunBackgroundCommands()) return 0;
    try {
      const lists = await Promise.all(
        [...this.threadsWithTurns].map((threadId) =>
          this.listBackgroundCommands(threadId).catch((error: unknown) => {
            if (
              error instanceof LocalRuntimeProtocolError &&
              error.code === RUNTIME_NOT_FOUND_CODE
            ) {
              return { commands: [] };
            }
            throw error;
          }),
        ),
      );
      return lists.flatMap(({ commands }) => commands.filter(({ state }) => state === 'running'))
        .length;
    } catch {
      return undefined;
    }
  }

  onWorkChange(listener: () => void): { dispose(): void } {
    this.workListeners.add(listener);
    return { dispose: () => this.workListeners.delete(listener) };
  }

  private async whileWorking<T>(work: () => Promise<T>): Promise<T> {
    this.pendingWork += 1;
    try {
      return await work();
    } finally {
      this.pendingWork -= 1;
      this.reportWorkChange();
    }
  }

  private async whileTurnAnswerIsOpen<T>(answer: () => Promise<T>): Promise<T> {
    this.openTurnAnswers += 1;
    try {
      return await answer();
    } finally {
      this.openTurnAnswers -= 1;
      if (this.openTurnAnswers === 0) this.turnsEndedEarly.clear();
    }
  }

  private noteTurnEnd(turnId: string): void {
    this.runningTurns.delete(turnId);
    if (this.openTurnAnswers > 0) this.turnsEndedEarly.add(turnId);
    queueMicrotask(() => this.reportWorkChange());
  }

  private reportWorkChange(): void {
    for (const listener of [...this.workListeners]) listener();
  }

  private async requestTurn(params: TurnStartParams): Promise<TurnSummary> {
    const connection = await this.readyConnection();
    this.assertPermissionAuthority();
    const requireShellApproval =
      params.requireShellApproval === true ||
      (params.agentMode !== 'bypass' && this.options.requireShellApproval?.() === true);
    if (requireShellApproval && !(await this.offers('requireShellApproval'))) {
      throw new Error('Update the AGI CLI to require approval for every shell command.');
    }
    const result = await connection.request(
      'turn/start',
      requireShellApproval ? { ...params, requireShellApproval: true } : params,
    );
    return turnStartResponseSchema.parse(result).turn as TurnSummary;
  }

  async interruptTurn(params: TurnInterruptParams): Promise<void> {
    const connection = await this.readyConnection();
    await connection.request('turn/interrupt', params);
  }

  async stopChildTask(params: ChildTaskStopParams): Promise<ChildTaskStopResponse> {
    const connection = await this.readyConnection();
    const response = await connection.request('childTask/stop', params);
    return z.object({ stoppedAt: z.string().max(64).optional() }).parse(response);
  }

  async readChildTaskTranscript(
    params: ChildTaskTranscriptParams,
  ): Promise<ChildTaskTranscriptResponse> {
    const connection = await this.readyConnection();
    const response = await connection.request('childTask/transcript', params);
    return z
      .object({
        title: z.string().max(400),
        lines: z.array(z.string()).max(12_288),
        truncated: z.boolean(),
      })
      .parse(response);
  }

  async listBackgroundCommands(threadId: string): Promise<BackgroundCommandListResponse> {
    if (!(await this.offers('backgroundCommands'))) {
      throw new Error('Update the AGI CLI to inspect this chat’s background commands.');
    }
    const connection = await this.readyConnection();
    return z
      .object({ commands: z.array(backgroundCommandSchema) })
      .parse(await connection.request('backgroundCommand/list', { threadId }));
  }

  async readBackgroundCommand(
    threadId: string,
    commandId: string,
  ): Promise<BackgroundCommandReadResponse> {
    const connection = await this.readyConnection();
    return backgroundCommandOutputSchema.parse(
      await connection.request('backgroundCommand/read', { threadId, commandId }),
    );
  }

  async stopBackgroundCommand(
    threadId: string,
    commandId: string,
  ): Promise<BackgroundCommandReadResponse> {
    const connection = await this.readyConnection();
    return backgroundCommandOutputSchema.parse(
      await connection.request('backgroundCommand/stop', { threadId, commandId }),
    );
  }

  async detachBackgroundCommand(
    threadId: string,
    toolCallId: string,
  ): Promise<BackgroundCommandReadResponse> {
    const connection = await this.readyConnection();
    return backgroundCommandOutputSchema.parse(
      await connection.request('backgroundCommand/detach', { threadId, toolCallId }),
    );
  }

  async steerTurn(params: TurnSteerParams): Promise<TurnSummary> {
    const connection = await this.readyConnection();
    this.assertPermissionAuthority();
    const result = await connection.request('turn/steer', params);
    return turnStartResponseSchema.parse(result).turn as TurnSummary;
  }

  async respondToApproval(params: ApprovalResponseParams): Promise<void> {
    const connection = await this.readyConnection();
    await connection.request('approval/respond', params);
  }

  async accountStatus(refresh = false): Promise<AccountStatusResponse> {
    const connection = await this.readyConnection();
    return accountStatusResponseSchema.parse(
      await connection.request('account/status', { refresh }),
    ) as AccountStatusResponse;
  }

  async startAccountLogin(): Promise<AccountLoginResponse> {
    const connection = await this.readyConnection();
    return accountLoginResponseSchema.parse(
      await connection.request('account/login', {}),
    ) as AccountLoginResponse;
  }

  /// Blocks until the device grant resolves, so it carries its own timeout
  /// rather than the default request timeout.
  async waitForAccountLogin(
    loginId: string,
    timeoutMs = ACCOUNT_LOGIN_WAIT_TIMEOUT_MS,
  ): Promise<AccountLoginWaitResponse> {
    const connection = await this.readyConnection();
    return accountLoginWaitResponseSchema.parse(
      await connection.request('account/login/wait', { loginId }, timeoutMs),
    ) as AccountLoginWaitResponse;
  }

  /// Ends a pending device login, so a code the person walked away from stops
  /// being waited on and nothing signs in when someone approves it later.
  async cancelAccountLogin(loginId: string): Promise<void> {
    const connection = await this.readyConnection();
    await connection.request('account/login/cancel', { loginId });
  }

  async accountLogout(): Promise<void> {
    const connection = await this.readyConnection();
    await connection.request('account/logout', {});
  }

  async accountToken(): Promise<AccountTokenResponse> {
    const connection = await this.readyConnection();
    return accountTokenResponseSchema.parse(
      await connection.request('account/token', {}),
    ) as AccountTokenResponse;
  }

  async contextInstructions(cwd?: string): Promise<ContextInstructionsResponse> {
    const connection = await this.readyConnection();
    return contextInstructionsResponseSchema.parse(
      await connection.request('context/instructions', cwd === undefined ? {} : { cwd }),
    ) as ContextInstructionsResponse;
  }

  async listSkills(): Promise<SkillListResponse> {
    const connection = await this.readyConnection();
    return skillListResponseSchema.parse(
      await connection.request('skills/list', {}),
    ) as SkillListResponse;
  }

  async setSkillEnabled(name: string, enabled: boolean): Promise<SkillListResponse> {
    const connection = await this.readyConnection();
    return skillListResponseSchema.parse(
      await connection.request('skills/setEnabled', { name, enabled }),
    ) as SkillListResponse;
  }

  async setProjectSkillConsent(
    granted: boolean,
    shownDigest?: string,
  ): Promise<SkillConsentResponse> {
    const connection = await this.readyConnection();
    return skillConsentResponseSchema.parse(
      await connection.request(
        'skills/consent',
        granted && shownDigest !== undefined ? { granted, digest: shownDigest } : { granted },
      ),
    ) as SkillConsentResponse;
  }

  async listPlugins(): Promise<PluginListResponse> {
    const connection = await this.readyConnection();
    return pluginListResponseSchema.parse(
      await connection.request('plugins/list', {}),
    ) as PluginListResponse;
  }

  async setPluginEnabled(id: string, enabled: boolean): Promise<PluginListResponse> {
    const connection = await this.readyConnection();
    return pluginListResponseSchema.parse(
      await connection.request('plugins/setEnabled', { id, enabled }),
    ) as PluginListResponse;
  }

  async readPluginSettings(id: string): Promise<PluginSettingsResponse> {
    const connection = await this.readyConnection();
    return pluginSettingsResponseSchema.parse(
      await connection.request('plugins/settings/read', { id }),
    );
  }

  async setPluginSetting(id: string, key: string, value: string): Promise<PluginSettingsResponse> {
    const connection = await this.readyConnection();
    this.assertPermissionAuthority();
    return pluginSettingsResponseSchema.parse(
      await connection.request('plugins/settings/set', { id, key, value }),
    );
  }

  async listMcpServers(): Promise<McpServerListResponse> {
    const connection = await this.readyConnection();
    return mcpServerListResponseSchema.parse(
      await connection.request('mcp/list', {}),
    ) as McpServerListResponse;
  }

  async loginMcpServer(name: string, timeoutMs = MCP_LOGIN_TIMEOUT_MS): Promise<McpLoginResponse> {
    const connection = await this.readyConnection();
    return mcpLoginResponseSchema.parse(
      await connection.request('mcp/login', { name }, timeoutMs),
    ) as McpLoginResponse;
  }

  async listHooks(): Promise<HookListResponse> {
    const connection = await this.readyConnection();
    return hookListResponseSchema.parse(
      await connection.request('hooks/list', {}),
    ) as HookListResponse;
  }

  async listAgents(): Promise<AgentListResponse> {
    const connection = await this.readyConnection();
    return agentListResponseSchema.parse(
      await connection.request('agents/list', {}),
    ) as AgentListResponse;
  }

  async installSkill(source: string): Promise<SkillListResponse> {
    const connection = await this.readyConnection();
    return skillListResponseSchema.parse(
      await connection.request('skills/install', { source }, INSTALL_TIMEOUT_MS),
    ) as SkillListResponse;
  }

  async removeSkill(name: string): Promise<SkillListResponse> {
    const connection = await this.readyConnection();
    return skillListResponseSchema.parse(
      await connection.request('skills/remove', { name }),
    ) as SkillListResponse;
  }

  async installPlugin(params: PluginInstallParams): Promise<PluginListResponse> {
    const connection = await this.readyConnection();
    return pluginListResponseSchema.parse(
      await connection.request('plugins/install', params, INSTALL_TIMEOUT_MS),
    ) as PluginListResponse;
  }

  async updatePlugin(id: string): Promise<PluginUpdate> {
    const connection = await this.readyConnection();
    return pluginUpdateResponseSchema.parse(
      await connection.request('plugins/update', { id }, INSTALL_TIMEOUT_MS),
    );
  }

  async removePlugin(id: string): Promise<PluginListResponse> {
    const connection = await this.readyConnection();
    return pluginListResponseSchema.parse(
      await connection.request('plugins/remove', { id }),
    ) as PluginListResponse;
  }

  async addMcpServer(params: McpAddParams): Promise<McpServerListResponse> {
    const connection = await this.readyConnection();
    return mcpServerListResponseSchema.parse(
      await connection.request('mcp/add', params),
    ) as McpServerListResponse;
  }

  async setMcpServerEnabled(name: string, enabled: boolean): Promise<McpServerListResponse> {
    const connection = await this.readyConnection();
    return mcpServerListResponseSchema.parse(
      await connection.request('mcp/setEnabled', { name, enabled }),
    ) as McpServerListResponse;
  }

  async removeMcpServer(name: string): Promise<McpServerListResponse> {
    const connection = await this.readyConnection();
    return mcpServerListResponseSchema.parse(
      await connection.request('mcp/remove', { name }),
    ) as McpServerListResponse;
  }

  /** What the host asks before the named project or plugin server may start. */
  async readMcpApproval(name: string, scope: McpServerScope): Promise<McpApprovalRequest> {
    const connection = await this.readyConnection();
    return mcpApprovalRequestSchema.parse(
      await connection.request('mcp/approval/read', { name, scope }),
    ) as McpApprovalRequest;
  }

  /**
   * Grants the approval the user reviewed, named by its fingerprint. When the server's launch
   * changed since it was read, the host refuses with the request as it is now, returned as
   * `stale` so the user reviews the new one; any other failure throws.
   */
  async grantMcpApproval(
    name: string,
    scope: McpServerScope,
    fingerprint: string,
  ): Promise<
    | { status: 'granted'; servers: McpServerListResponse }
    | { status: 'stale'; request: McpApprovalRequest }
  > {
    const connection = await this.readyConnection();
    try {
      const servers = mcpServerListResponseSchema.parse(
        await connection.request('mcp/approval/grant', { name, scope, fingerprint }),
      ) as McpServerListResponse;
      return { status: 'granted', servers };
    } catch (error) {
      if (
        error instanceof LocalRuntimeProtocolError &&
        error.code === MCP_APPROVAL_STALE_ERROR_CODE
      ) {
        return {
          status: 'stale',
          request: mcpApprovalRequestSchema.parse(error.data) as McpApprovalRequest,
        };
      }
      throw error;
    }
  }

  async testMcpServer(name: string): Promise<McpServerProbe> {
    const connection = await this.readyConnection();
    return mcpServerTestResponseSchema.parse(
      await connection.request('mcp/test', { name }, MCP_PROBE_TIMEOUT_MS),
    );
  }

  async listMcpServerTools(name: string): Promise<McpServerToolsResponse> {
    const connection = await this.readyConnection();
    return mcpServerToolsResponseSchema.parse(
      await connection.request('mcp/tools', { name }, MCP_PROBE_TIMEOUT_MS),
    ) as McpServerToolsResponse;
  }

  async addHook(params: HookAddParams): Promise<HookListResponse> {
    const connection = await this.readyConnection();
    return hookListResponseSchema.parse(
      await connection.request('hooks/add', params),
    ) as HookListResponse;
  }

  async removeHook(params: HookRemoveParams): Promise<HookListResponse> {
    const connection = await this.readyConnection();
    return hookListResponseSchema.parse(
      await connection.request('hooks/remove', params),
    ) as HookListResponse;
  }

  async readSettings(): Promise<SettingsReadResponse> {
    const connection = await this.readyConnection();
    return settingsReadResponseSchema.parse(
      await connection.request('settings/read', {}),
    ) as SettingsReadResponse;
  }

  async writeSettings(params: SettingsWriteParams): Promise<SettingsReadResponse> {
    const connection = await this.readyConnection();
    return settingsReadResponseSchema.parse(
      await connection.request('settings/write', params),
    ) as SettingsReadResponse;
  }

  async listCommands(): Promise<SlashCommandListResponse> {
    const connection = await this.readyConnection();
    return slashCommandListResponseSchema.parse(
      await connection.request('commands/list', {}),
    ) as SlashCommandListResponse;
  }

  async createWorktree(name?: string): Promise<WorktreeSummary> {
    const connection = await this.readyConnection();
    return worktreeSummarySchema.parse(
      await connection.request('worktree/create', name === undefined ? {} : { name }),
    );
  }

  async listWorktrees(): Promise<WorktreeSummary[]> {
    const connection = await this.readyConnection();
    return worktreeListSchema.parse(await connection.request('worktree/list', {})).worktrees;
  }

  async removeWorktree(name: string, force: boolean): Promise<WorktreeSummary[]> {
    const connection = await this.readyConnection();
    return worktreeListSchema.parse(
      await connection.request('worktree/remove', force ? { name, force } : { name }),
    ).worktrees;
  }

  async addMemory(text: string): Promise<MemoryAddResult> {
    const connection = await this.readyConnection();
    return memoryAddResponseSchema.parse(
      await connection.request('memory/add', { text, scope: 'project' }),
    );
  }

  async runCommand(name: string, args?: string): Promise<SlashCommandRunResponse> {
    const connection = await this.readyConnection();
    return slashCommandRunResponseSchema.parse(
      await connection.request('commands/run', args === undefined ? { name } : { name, args }),
    ) as SlashCommandRunResponse;
  }

  onNotification(listener: (value: AppServerNotification) => void): { dispose(): void } {
    this.notificationListeners.add(listener);
    return { dispose: () => this.notificationListeners.delete(listener) };
  }

  onEvent(listener: (value: LocalRuntimeEvent) => void): { dispose(): void } {
    this.eventListeners.add(listener);
    return { dispose: () => this.eventListeners.delete(listener) };
  }

  requiresPermissionRestart(): boolean {
    return (
      this.child !== undefined &&
      this.launchedBypassPermissionsAvailable !==
        (this.options.bypassPermissionsAvailable?.() === true)
    );
  }

  private assertPermissionAuthority(): void {
    if (this.requiresPermissionRestart()) {
      throw new Error(
        `Agent permissions changed. Run ${PRODUCT_NAMES.code}: Restart Local Runtime to apply them before starting or steering a turn. Restarting stops running local turns.`,
      );
    }
  }

  restart(): Promise<void> {
    if (this.restartPromise !== undefined) return this.restartPromise;
    const restart = (async () => {
      await this.disposeProcess(true, 'AGI local runtime process is restarting');
      this.disposed = false;
      delete this.disposePromise;
      await this.initialize();
    })();
    this.restartPromise = restart;
    void restart.then(
      () => {
        if (this.restartPromise === restart) delete this.restartPromise;
      },
      () => {
        if (this.restartPromise === restart) delete this.restartPromise;
      },
    );
    return restart;
  }

  dispose(reason = 'The AGI local runtime for this folder stopped.'): Promise<void> {
    return this.disposeProcess(false, reason);
  }

  private disposeProcess(preserveListeners: boolean, reason: string): Promise<void> {
    if (this.disposePromise !== undefined) return this.disposePromise;
    this.disposed = true;
    if (!preserveListeners) this.notificationListeners.clear();
    const restartError = new Error(reason);
    for (const listener of this.eventListeners) {
      listener({ type: 'runtime_disconnected', error: restartError.message });
    }
    if (!preserveListeners) this.eventListeners.clear();
    const connection = this.connection;
    const child = this.child;
    const childExitPromise = this.childExitPromise;
    if (connection === undefined || child === undefined || childExitPromise === undefined) {
      this.resetProcess(restartError, true);
      this.disposePromise = Promise.resolve();
      return this.disposePromise;
    }

    this.disposePromise = this.shutdownProcess(connection, child, childExitPromise, restartError);
    return this.disposePromise;
  }

  private async shutdownProcess(
    connection: JsonlConnection,
    child: ChildProcessWithoutNullStreams,
    childExitPromise: Promise<void>,
    restartError: Error,
  ): Promise<void> {
    let graceful = false;
    try {
      const result = await connection.request('shutdown', {}, SHUTDOWN_ACK_TIMEOUT_MS);
      acknowledgedResponseSchema.parse(result);
      await waitWithTimeout(
        childExitPromise,
        SHUTDOWN_EXIT_TIMEOUT_MS,
        'AGI local runtime acknowledged shutdown but did not exit',
      );
      graceful = true;
    } catch {
      if (await this.exitsAfterStdinClose(child, childExitPromise)) {
        graceful = true;
        return;
      }
      const terminateProcessTree =
        this.options.terminateProcessTree ?? terminateLocalRuntimeProcessTree;
      await waitWithTimeout(
        terminateProcessTree(child),
        HARD_KILL_TIMEOUT_MS,
        'AGI local runtime process-tree termination timed out',
      );
      await waitWithTimeout(
        childExitPromise,
        HARD_KILL_TIMEOUT_MS,
        'AGI local runtime did not exit after process-tree termination',
      );
    } finally {
      if (this.connection === connection || this.child === child) {
        this.resetProcess(restartError, !graceful);
      }
    }
  }

  /**
   * The CLI's own shutdown runs when its stdin closes, and it reaps the command
   * trees its turns started in their own process groups. A hard kill of the
   * runtime's group cannot reach those, so the runtime gets that chance first.
   */
  private async exitsAfterStdinClose(
    child: ChildProcessWithoutNullStreams,
    childExitPromise: Promise<void>,
  ): Promise<boolean> {
    try {
      child.stdin.end();
      await waitWithTimeout(
        childExitPromise,
        STDIN_CLOSE_EXIT_TIMEOUT_MS,
        'AGI local runtime did not exit after its input closed',
      );
      return true;
    } catch {
      return false;
    }
  }

  private async initializeOnce(): Promise<InitializeResponse> {
    const connection = this.ensureProcess();
    const rawResult = await connection
      .request('initialize', {
        clientInfo: {
          name: 'agi_vscode',
          title: PRODUCT_NAMES.code,
          version: this.options.clientVersion,
        },
        ...(this.options.answerEditor === undefined ? {} : { editorContext: true }),
        protocolVersion: SUPPORTED_PROTOCOL_VERSION,
      })
      .catch((error: unknown) => {
        throw describeVersionRefusal(error);
      });
    const parsedResult = initializeResponseSchema.safeParse(rawResult);
    if (!parsedResult.success) {
      if (legacyInitializeResponseSchema.safeParse(rawResult).success) {
        throw new Error(
          `Installed AGI CLI does not support developer-session protocol ${SUPPORTED_PROTOCOL_VERSION}. Update the AGI CLI or set agiWorkforce.cliPath to a current binary.`,
        );
      }
      throw new Error('Installed AGI CLI returned an invalid developer-session handshake');
    }
    const result = parsedResult.data as InitializeResponse;
    if (result.protocolVersion !== SUPPORTED_PROTOCOL_VERSION) {
      throw new Error(
        `Installed AGI CLI uses developer-session protocol ${result.protocolVersion}; this extension requires exactly protocol ${SUPPORTED_PROTOCOL_VERSION}. Install a compatible AGI CLI or update the extension.`,
      );
    }
    if (
      result.agentEventSchemaVersion !== undefined &&
      result.agentEventSchemaVersion !== AGENT_EVENT_SCHEMA_VERSION
    ) {
      throw new Error(
        `Installed AGI CLI streams agent events in schema ${result.agentEventSchemaVersion}; this extension reads schema ${AGENT_EVENT_SCHEMA_VERSION}. ${
          result.agentEventSchemaVersion > AGENT_EVENT_SCHEMA_VERSION
            ? `Update ${PRODUCT_NAMES.code}.`
            : 'Update the AGI CLI or set agiWorkforce.cliPath to a current binary.'
        }`,
      );
    }
    if (!isSupportedCliVersion(result.serverInfo.version)) {
      throw new Error(
        `Installed AGI CLI reports version ${JSON.stringify(result.serverInfo.version)}; version ${MINIMUM_SUPPORTED_CLI_VERSION_LABEL} or newer is required for protocol ${SUPPORTED_PROTOCOL_VERSION}.`,
      );
    }
    if (
      !result.capabilities.threads ||
      !result.capabilities.turns ||
      !result.capabilities.streaming ||
      !result.capabilities.approvals ||
      !result.capabilities.models
    ) {
      throw new Error('Installed AGI CLI does not support the required developer-session protocol');
    }
    return result;
  }

  private async answerEditorRequest(connection: JsonlConnection, params: unknown): Promise<void> {
    const parsed = editorRequestSchema.safeParse(params);
    const answerEditor = this.options.answerEditor;
    if (!parsed.success || answerEditor === undefined) return;
    const { query, ...request } = parsed.data;
    const answer = await answerEditor(query as EditorQuery, this.options.cwd).catch(
      (): EditorAnswer => ({
        kind: 'unavailable',
        reason: 'This window could not read what was asked for.',
      }),
    );
    // The turn may have ended or stopped waiting; it then goes on without this.
    await connection
      .request(DEVELOPER_SESSION_TABLE.methods.EDITOR_RESPOND, { ...request, answer })
      .catch(() => undefined);
  }

  private async readyConnection(): Promise<JsonlConnection> {
    await this.initialize();
    const connection = this.connection;
    if (connection === undefined) throw new Error('AGI local runtime did not initialize');
    return connection;
  }

  private ensureProcess(): JsonlConnection {
    if (this.disposed) throw new Error('AGI local runtime client is disposed');
    if (this.connection !== undefined) return this.connection;
    if (!this.options.workspaceTrusted()) throw new WorkspaceNotTrustedError(this.options.cwd);
    const spawnRuntime = this.options.spawn ?? (nodeSpawn as SpawnLocalRuntime);
    const resolution =
      typeof this.options.cliPath === 'function'
        ? this.options.cliPath()
        : { ok: true as const, path: this.options.cliPath.trim() };
    if (!resolution.ok || resolution.path === '') {
      throw describeUnresolvedCli(
        resolution.ok ? { ok: false, configured: '', reason: 'empty' } : resolution,
        this.options.environmentLabel,
      );
    }
    const cliPath = resolution.path;
    let child: ChildProcessWithoutNullStreams;
    const bypassPermissionsAvailable = this.options.bypassPermissionsAvailable?.() === true;
    try {
      const memoryArgs = this.options.memoryEnabled?.() === false ? ['--no-memory'] : [];
      const permissionArgs = bypassPermissionsAvailable
        ? ['--allow-dangerously-skip-permissions']
        : [];
      const consentAtMs = this.options.workspaceConsentAtMs?.();
      const consentArgs =
        consentAtMs === undefined
          ? []
          : [
              '--workspace-consent',
              this.options.cwd,
              '--workspace-consent-at-ms',
              String(consentAtMs),
            ];
      child = spawnRuntime(
        cliPath,
        [...permissionArgs, 'app-server', ...consentArgs, ...memoryArgs],
        {
          cwd: this.options.cwd,
          env: cliEnvironment(process.env, this.options.serviceOrigin?.()),
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
          detached: process.platform !== 'win32',
        },
      );
    } catch (error) {
      throw describeSpawnFailure(
        cliPath,
        error instanceof Error ? error : new Error(String(error)),
        this.options.environmentLabel,
      );
    }
    this.stderrTail = '';
    this.child = child;
    this.launchedBypassPermissionsAvailable = bypassPermissionsAvailable;
    const releaseTracking = trackRuntimeChild(child);
    let resolveChildExit!: () => void;
    const childExitPromise = new Promise<void>((resolve) => {
      resolveChildExit = resolve;
    });
    this.childExitPromise = childExitPromise;
    const connection = new JsonlConnection(
      child.stdout,
      child.stdin,
      (error) => {
        if (this.child === child) this.resetProcess(error, !this.disposed);
      },
      async () => {
        await waitWithTimeout(childExitPromise, STDOUT_END_EXIT_GRACE_MS, 'exit').catch(
          () => undefined,
        );
        const detail = this.stderrTail.trim();
        return new Error(
          detail === ''
            ? 'AGI local runtime closed stdout'
            : `AGI local runtime closed stdout: ${detail}`,
        );
      },
    );
    this.connection = connection;
    connection.onNotification((notification) => {
      if (notification.method === DEVELOPER_SESSION_TABLE.notifications.EDITOR_REQUESTED) {
        void this.answerEditorRequest(connection, notification.params);
        return;
      }
      for (const listener of this.notificationListeners) listener(notification);
      if (readNotificationLag(notification) !== undefined) void this.confirmRunningWork();
      const event = parseRuntimeEvent(notification);
      if (event !== undefined) {
        for (const listener of this.eventListeners) listener(event);
        if (
          event.type === 'turn_completed' ||
          event.type === 'turn_failed' ||
          event.type === 'turn_interrupted'
        ) {
          this.noteTurnEnd(event.turnId);
        }
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      this.stderrTail = `${this.stderrTail}${chunk}`.slice(-64 * 1024);
    });
    child.once('error', (error) => {
      if (child.pid === undefined) {
        releaseTracking();
        resolveChildExit();
      }
      if (this.child === child && this.connection === connection) {
        this.resetProcess(describeSpawnFailure(cliPath, error, this.options.environmentLabel));
      }
    });
    child.once('exit', (code, signal) => {
      releaseTracking();
      resolveChildExit();
      const detail = this.stderrTail.trim();
      const suffix = detail === '' ? '' : `: ${detail}`;
      if (this.child === child && this.connection === connection) {
        this.resetProcess(
          new Error(
            `The AGI CLI at ${JSON.stringify(cliPath)} exited (${signal ?? String(code ?? 'unknown')})${suffix}`,
          ),
        );
      }
    });
    return connection;
  }

  private resetProcess(error: Error, terminate = false): void {
    const connection = this.connection;
    const child = this.child;
    const hadProcess = connection !== undefined || child !== undefined;
    delete this.connection;
    delete this.child;
    delete this.childExitPromise;
    delete this.initializePromise;
    connection?.close(error);
    this.runningTurns.clear();
    this.threadsWithTurns.clear();
    this.reportWorkChange();
    if (terminate && child !== undefined) {
      const terminateProcessTree =
        this.options.terminateProcessTree ?? terminateLocalRuntimeProcessTree;
      void terminateProcessTree(child).catch(() => child.kill('SIGKILL'));
    }
    if (hadProcess) {
      for (const listener of this.eventListeners) {
        listener({ type: 'runtime_disconnected', error: error.message });
      }
    }
  }
}

function describeVersionRefusal(error: unknown): unknown {
  if (
    !(error instanceof LocalRuntimeProtocolError) ||
    error.code !== PROTOCOL_VERSION_UNSUPPORTED_ERROR_CODE
  ) {
    return error;
  }
  const refusal = protocolVersionUnsupportedDataSchema.safeParse(error.data);
  if (!refusal.success) return error;
  const { supportedProtocolVersions, minimumProtocolVersion } = refusal.data;
  const newestSupported = Math.max(...supportedProtocolVersions);
  const action =
    SUPPORTED_PROTOCOL_VERSION < minimumProtocolVersion
      ? `Update ${PRODUCT_NAMES.code}.`
      : 'Update the AGI CLI or set agiWorkforce.cliPath to a current binary.';
  return new Error(
    `Installed AGI CLI answers developer-session protocol ${minimumProtocolVersion} through ${newestSupported}; this extension requires protocol ${SUPPORTED_PROTOCOL_VERSION}. ${action}`,
  );
}

async function waitWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function terminateLocalRuntimeProcessTree(
  child: ChildProcessWithoutNullStreams,
): Promise<void> {
  const processId = child.pid;
  if (processId === undefined || !Number.isSafeInteger(processId) || processId <= 0) {
    child.kill('SIGKILL');
    return;
  }

  if (process.platform !== 'win32') {
    try {
      process.kill(-processId, 'SIGKILL');
      return;
    } catch {
      child.kill('SIGKILL');
      return;
    }
  }

  await new Promise<void>((resolve, reject) => {
    const killer = nodeSpawn('taskkill', ['/PID', String(processId), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    killer.once('error', reject);
    killer.once('exit', () => resolve());
  });
}

export type { AppServerCapabilities };
