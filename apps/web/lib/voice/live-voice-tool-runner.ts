import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { invalidToolArgumentsMessage } from '@agiworkforce/provider-protocol';
import {
  LIVE_VOICE_TOOL_INPUT_PREVIEW_MAX_CHARS,
  LIVE_VOICE_WORK_TASK_TOOL,
  liveVoiceWorkTaskGoal,
  type LiveVoiceToolCallRequest,
  type LiveVoiceToolCallResponse,
  type LiveVoiceToolFile,
} from '@agiworkforce/cloud-contracts';
import type { AgentEventToolCategory } from '@agiworkforce/types/protocol';
import {
  decisionTimeConnectorLevel,
  loadConnectorToolPermissions,
  withoutStandingApprovals,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import {
  managedConversationGrantScope,
  toolApprovalReviewWire,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-session-grants';
import { resolveToolCallGate } from '@/app/api/llm/v1/chat/completions/lib/tool-call-gate';
import { capturePersonShownUrls } from '@/app/api/llm/v1/chat/completions/lib/turn-trust-context';
import { loadToolApprovalPolicy } from '@/app/api/llm/v1/chat/completions/lib/tool-approval-policy';
import {
  applyToolResultSecretPolicy,
  canonicalToolSummary,
  executeOfferedToolCall,
  loadMcpToolDefs,
  recordToolCallAudit,
  switchedOffToolResult,
} from '@/app/api/llm/v1/chat/completions/lib/tool-loop';
import {
  isDestructiveToolMetadata,
  policyAutoApprovesTool,
  resolveToolMetadata,
  toolFetchesUrl,
  toolRiskTier,
  type ToolAnnotations,
} from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';
import {
  markConversationGoogleUserData,
  readsGoogleUserData,
} from '@/lib/connectors/google-user-data';
import { MAIL_NOT_BY_VOICE_MESSAGE, sendsMailById } from '@/lib/connectors/gmail-mail-by-id';
import { bindMcpTask } from '@/lib/connectors/mcp-state-store';
import {
  capOutput,
  EXECUTE_CODE_TOOL,
  isExecutionTool,
  executionToolArgumentProblem,
} from '@/lib/e2b/execution-tools';
import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import { logger } from '@/lib/logger';
import { executeWebMcpTool, parseQualifiedToolName } from '@/lib/mcp-tool-executor';
import { persistGeneratedFileBytes } from '@/lib/server/generated-file-persist';
import { modelKeepsInputsOutOfTraining } from '@/lib/server/provider-training-opt-out';
import { resolveOrganizationMembershipId } from '@/lib/services/active-workspace-service';
import { readWorkspaceWebDomainPolicy } from '@/lib/services/connector-policy-service';
import {
  generateManagedOfficeFile,
  isManagedOfficeFileTool,
} from '@/lib/services/managed-office-file-service';
import { executeUrlFetch, fenceFetchedPage, URL_FETCH_TOOL } from '@/lib/url-fetch/url-fetch-tool';
import {
  loadUserConnectorToolCatalog,
  makeUserConnectorExecutor,
} from '@/lib/user-connector-tools';
import { trackMcpBackgroundTask } from '@/lib/connectors/mcp-background-task-jobs';
import {
  MCP_BACKGROUND_TASK_LIMIT_NOTICE,
  mcpBackgroundTaskStartedNotice,
} from '@/lib/connectors/mcp-background-tasks';

const VOICE_TOOL_SURFACE = 'voice';
const MAX_VOICE_TOOL_OUTPUT_CHARS = 32_000;
const MAX_CONTEXT_URL_TURNS = 100;

const MESSAGE = {
  notOffered: 'That tool is not available in this voice session.',
  blocked: "The user's tool permissions block this action, so it did not run.",
  declined: 'The user declined this action, so it did not run.',
  conversationUnavailable:
    'This voice session no longer has access to its conversation, so the tool did not run.',
  malformed: 'The arguments for this call were not a JSON object, so it did not run.',
  workTaskGoal: 'The task needs a goal in words, so it did not start.',
  googleUserDataMayTrain:
    "Google connectors do not run in this voice session because its model's provider may train on what it is sent.",
  workTaskHandedOff:
    'The task is starting in the chat. It runs in the background and is tracked in Tasks, so tell the user where to follow it.',
} as const;

interface ToolRunResult {
  content: string;
  isError: boolean;
  files?: LiveVoiceToolFile[];
}

export interface LiveVoiceToolCallInput {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  conversationId: string;
  modelId: string;
  offeredTools: readonly string[];
  call: LiveVoiceToolCallRequest;
  /** Who the operator switches are read for: the request this call came in on. */
  killSwitchSubject: FlagSubject;
  signal?: AbortSignal;
}

function parseArguments(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw.trim() || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function toolCategory(name: string): AgentEventToolCategory {
  if (name === URL_FETCH_TOOL) return 'web-fetch';
  if (name === EXECUTE_CODE_TOOL) return 'code-execution';
  if (isExecutionTool(name)) return 'filesystem';
  if (isManagedOfficeFileTool(name)) return 'artifact';
  return parseQualifiedToolName(name) ? 'connector' : 'other';
}

function inputPreview(args: Record<string, unknown>): string | null {
  if (Object.keys(args).length === 0) return null;
  const text = JSON.stringify(args, null, 2);
  return text.length > LIVE_VOICE_TOOL_INPUT_PREVIEW_MAX_CHARS
    ? `${text.slice(0, LIVE_VOICE_TOOL_INPUT_PREVIEW_MAX_CHARS - 1)}…`
    : text;
}

function boundedOutput(output: string): string {
  return output.length > MAX_VOICE_TOOL_OUTPUT_CHARS
    ? `${output.slice(0, MAX_VOICE_TOOL_OUTPUT_CHARS)}\n[output truncated for voice]`
    : output;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function runUrlFetch(input: LiveVoiceToolCallInput, args: Record<string, unknown>) {
  const switchedOff = await switchedOffToolResult(
    input.killSwitchSubject,
    'canUseWebSearch',
    'Web search',
  );
  if (switchedOff) return { content: switchedOff.content, isError: true };
  const outcome = await executeUrlFetch(args, {
    domainPolicy: await readWorkspaceWebDomainPolicy(input.db, input.organizationId),
    ...(input.signal ? { signal: input.signal } : {}),
  });
  if (!outcome.ok) {
    return { content: `Fetch failed (${outcome.errorCode}): ${outcome.error}`, isError: true };
  }
  return {
    content: fenceFetchedPage(outcome.url, outcome.title, outcome.content),
    isError: false,
  };
}

async function runOfficeFile(
  input: LiveVoiceToolCallInput,
  args: Record<string, unknown>,
): Promise<ToolRunResult> {
  const generated = await generateManagedOfficeFile(
    args,
    input.signal ? { signal: input.signal } : {},
  );
  if (!generated.ok) return { content: generated.message, isError: true };
  const persisted = await persistGeneratedFileBytes({
    userId: input.userId,
    organizationId: input.organizationId,
    data: generated.data,
    mimeType: generated.mimeType,
    filename: generated.filename,
    provider: 'agi-managed-office',
    origin: 'managed-office-tool',
    model: input.modelId,
    conversationId: input.conversationId,
    extraMetadata: { format: args['format'], verification: generated.verification },
  });
  if (!persisted.ok) return { content: 'The Office file could not be saved.', isError: true };
  return {
    files: [
      {
        name: persisted.file.file_name,
        uri: persisted.file.uri,
        ...(persisted.file.mime_type ? { mimeType: persisted.file.mime_type } : {}),
      },
    ],
    content: JSON.stringify({
      ok: true,
      verification: generated.verification,
      // The same calculated-on-open notice the chat tool result carries.
      ...(generated.notice ? { notice: generated.notice } : {}),
      file: {
        name: persisted.file.file_name,
        uri: persisted.file.uri,
        mime_type: persisted.file.mime_type,
        byte_count: persisted.file.byte_count,
      },
    }),
    isError: false,
  };
}

async function runMcpTool(
  input: LiveVoiceToolCallInput,
  serverId: string,
  toolName: string,
  args: Record<string, unknown>,
): Promise<ToolRunResult> {
  if (readsGoogleUserData(serverId, toolName)) {
    if (!modelKeepsInputsOutOfTraining(input.modelId)) {
      return { content: MESSAGE.googleUserDataMayTrain, isError: true };
    }
    await markConversationGoogleUserData(input.db, input.userId, input.conversationId);
  }
  const connectorExecutor = makeUserConnectorExecutor(input.userId, input.organizationId);
  const connector = await connectorExecutor(
    serverId,
    toolName,
    args,
    input.signal ? { signal: input.signal } : {},
  );
  if (connector.handled && connector.task) {
    // The result reaches the conversation's next chat turn; a voice session has
    // no later step of its own to hand it to.
    const tracked = await trackMcpBackgroundTask({
      userId: input.userId,
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      runId: null,
      turnId: `voice:${input.call.callId}`,
      toolCallId: input.call.callId,
      connectorId: serverId,
      toolName,
      googleUserData: readsGoogleUserData(serverId, toolName),
      task: connector.task,
    }).catch(() => null);
    if (tracked === 'over_limit')
      return { content: MCP_BACKGROUND_TASK_LIMIT_NOTICE, isError: true };
    if (!tracked) {
      return {
        content: 'The connector started a background task, but it could not be tracked.',
        isError: true,
      };
    }
    return { content: mcpBackgroundTaskStartedNotice(tracked), isError: false };
  }
  if (connector.handled) {
    return { content: capOutput(connector.content), isError: connector.isError };
  }
  const result = await executeWebMcpTool(
    serverId,
    toolName,
    args,
    input.signal ? { signal: input.signal } : undefined,
  );
  if (
    result.task &&
    !(await bindMcpTask({ userId: input.userId, connectorId: serverId, task: result.task }))
  ) {
    return {
      content: 'The MCP server started a task, but its task binding could not be saved.',
      isError: true,
    };
  }
  const text = result.content
    .map((block) => {
      if (block.type === 'text') return block.text;
      if (block.type === 'resource') {
        return block.resource.text ?? `[resource: ${block.resource.uri}]`;
      }
      if (block.type === 'image') return '[image result]';
      return '';
    })
    .filter(Boolean)
    .join('\n');
  return {
    content: capOutput(
      text || (result.task ? `MCP task started: ${result.task.taskId}` : '(no output)'),
    ),
    isError: result.isError === true,
  };
}

async function runTool(
  input: LiveVoiceToolCallInput,
  args: Record<string, unknown>,
): Promise<ToolRunResult> {
  const name = input.call.name;
  try {
    if (name === LIVE_VOICE_WORK_TASK_TOOL) {
      return liveVoiceWorkTaskGoal(input.call.arguments)
        ? { content: MESSAGE.workTaskHandedOff, isError: false }
        : { content: MESSAGE.workTaskGoal, isError: true };
    }
    if (name === URL_FETCH_TOOL) return await runUrlFetch(input, args);
    if (isManagedOfficeFileTool(name)) return await runOfficeFile(input, args);
    const parsed = parseQualifiedToolName(name);
    if (parsed) return await runMcpTool(input, parsed.serverId, parsed.toolName, args);
    return { content: MESSAGE.notOffered, isError: true };
  } catch (error) {
    return { content: capOutput(`The tool failed: ${errorText(error)}`), isError: true };
  }
}

async function runSandboxTool(
  input: LiveVoiceToolCallInput,
  args: Record<string, unknown>,
): Promise<ToolRunResult> {
  const result = await executeOfferedToolCall({
    call: { id: input.call.callId, qualifiedName: input.call.name, args },
    offeredTools: new Set(input.offeredTools),
    userId: input.userId,
    organizationId: input.organizationId,
    conversationId: input.conversationId,
    model: input.modelId,
    requestId: `voice:${input.conversationId}`,
    planTier: null,
    surface: VOICE_TOOL_SURFACE,
    killSwitchSubject: input.killSwitchSubject,
    ...(input.signal ? { signal: input.signal } : {}),
  });
  const files = (result.generatedFiles ?? []).map((file) => ({
    name: file.file_name,
    uri: file.uri,
    ...(file.mime_type ? { mimeType: file.mime_type } : {}),
  }));
  return {
    content:
      files.length > 0
        ? `${result.content}\n\nSaved to the Library: ${files.map((file) => file.name).join(', ')}`
        : result.content,
    isError: result.isError,
    ...(files.length > 0 ? { files } : {}),
  };
}

async function offeredToolAnnotations(
  input: LiveVoiceToolCallInput,
  isToolDenied: (connectorId: string, toolName: string) => boolean,
): Promise<ToolAnnotations | undefined> {
  const parsed = parseQualifiedToolName(input.call.name);
  if (!parsed) return undefined;
  const [operatorTools, connectorCatalog] = await Promise.all([
    loadMcpToolDefs(),
    loadUserConnectorToolCatalog(input.userId, {
      organizationId: input.organizationId,
      isToolDenied,
      isConnectorDenied: (connectorId) => connectorId !== parsed.serverId,
    }).catch(() => ({ tools: [] })),
  ]);
  return [...operatorTools, ...connectorCatalog.tools].find(
    (tool) => tool.qualifiedName === input.call.name,
  )?.annotations;
}

async function conversationIsTemporary(input: LiveVoiceToolCallInput): Promise<boolean | null> {
  if (
    input.organizationId !== null &&
    (await resolveOrganizationMembershipId(input.db, input.userId, input.organizationId)) !==
      input.organizationId
  ) {
    return null;
  }
  const [conversation] = await input.db.query<{ is_temporary: boolean }>(
    `select is_temporary
       from web_conversations
      where id = $1::uuid
        and user_id = $2
        and organization_id is not distinct from $3::uuid
        and deleted_at is null
      limit 1`,
    [input.conversationId, input.userId, input.organizationId],
  );
  return conversation ? conversation.is_temporary !== false : null;
}

// Only what the person said counts as shown, read by the same rule as chat: a
// URL in a tool result, an event block or fenced outside text was written by
// someone else.
async function knownTranscriptUrls(input: LiveVoiceToolCallInput): Promise<Set<string>> {
  const rows = await input.db.query<{ role: string; content: string | null }>(
    `select role, content
       from web_messages
      where conversation_id = $1::uuid
        and role = 'user'
        and deleted_at is null
      order by created_at desc, id desc
      limit $2`,
    [input.conversationId, MAX_CONTEXT_URL_TURNS],
  );
  return new Set(
    capturePersonShownUrls(
      rows.flatMap((row) => (row.content ? [{ role: row.role, content: row.content }] : [])),
    ),
  );
}

async function auditCall(
  input: LiveVoiceToolCallInput,
  status: 'completed' | 'failed' | 'blocked',
  durationMs?: number,
): Promise<void> {
  await recordToolCallAudit({
    userId: input.userId,
    organizationId: input.organizationId,
    surface: VOICE_TOOL_SURFACE,
    toolName: input.call.name,
    category: toolCategory(input.call.name),
    status,
    ...(durationMs === undefined ? {} : { durationMs }),
  }).catch((error: unknown) => {
    logger.error(
      { error, userId: input.userId, toolName: input.call.name },
      'Voice tool call audit event could not be recorded',
    );
  });
}

export async function handleLiveVoiceToolCall(
  input: LiveVoiceToolCallInput,
): Promise<LiveVoiceToolCallResponse> {
  const { call } = input;
  if (!input.offeredTools.includes(call.name)) {
    return { status: 'blocked', output: MESSAGE.notOffered };
  }
  const args = parseArguments(call.arguments);
  if (!args) return { status: 'completed', output: MESSAGE.malformed, isError: true };

  const [toolApprovalPolicy, temporaryChat] = await Promise.all([
    loadToolApprovalPolicy(input.db, input.userId),
    conversationIsTemporary(input),
  ]);
  if (temporaryChat === null) {
    await auditCall(input, 'blocked');
    return { status: 'blocked', output: MESSAGE.conversationUnavailable };
  }
  const savedPermissions = await loadConnectorToolPermissions(
    input.db,
    input.userId,
    input.organizationId,
    managedConversationGrantScope(input.conversationId, temporaryChat),
  );
  const permissions = temporaryChat ? withoutStandingApprovals(savedPermissions) : savedPermissions;
  const annotations = await offeredToolAnnotations(input, permissions.isConnectorToolDenied);
  const riskTier = toolRiskTier(call.name, annotations);
  const approvalMode = input.offeredTools.some(
    (name) =>
      parseQualifiedToolName(name) !== null || !policyAutoApprovesTool(toolApprovalPolicy, name),
  )
    ? 'manual'
    : 'auto';
  const knownUrls =
    toolApprovalPolicy === 'autonomous' && toolFetchesUrl(call.name)
      ? await knownTranscriptUrls(input)
      : undefined;
  const gate = resolveToolCallGate(
    {
      qualifiedName: call.name,
      savedLevel: decisionTimeConnectorLevel(permissions, call.name, riskTier),
      batchIntroducesUntrustedContent: false,
      annotations,
      args,
    },
    {
      approvalMode,
      toolApprovalPolicy,
      unattended: false,
      deviceHostPresent: false,
      cloudHostPresent: false,
      untrustedContentInContext: true,
      sensitiveSourceAvailable: true,
      ...(knownUrls ? { knownUrls } : {}),
    },
  );

  if (gate.verdict === 'deny') {
    await auditCall(input, 'blocked');
    return { status: 'blocked', output: MESSAGE.blocked };
  }
  if (call.decision === 'rejected') {
    await auditCall(input, 'blocked');
    return { status: 'declined', output: MESSAGE.declined };
  }
  const named = parseQualifiedToolName(call.name);
  if (named && sendsMailById(named.serverId, named.toolName, args)) {
    await auditCall(input, 'blocked');
    return { status: 'blocked', output: MAIL_NOT_BY_VOICE_MESSAGE };
  }
  const argumentProblem = isExecutionTool(call.name)
    ? executionToolArgumentProblem(call.name, { args })
    : null;
  if (argumentProblem) {
    await auditCall(input, 'failed');
    return {
      status: 'completed',
      output: invalidToolArgumentsMessage(call.name, argumentProblem),
      isError: true,
    };
  }
  if (gate.verdict === 'ask' && !call.decision) {
    return {
      status: 'approval_required',
      approval: {
        callId: call.callId,
        name: call.name,
        summary: canonicalToolSummary(call.name, toolCategory(call.name), args),
        input: inputPreview(args),
        review: toolApprovalReviewWire({
          riskTier,
          destructive: isDestructiveToolMetadata(resolveToolMetadata(call.name, annotations)),
          rememberable: false,
        }),
      },
    };
  }
  if (isExecutionTool(call.name)) {
    const result = await runSandboxTool(input, args);
    return {
      status: 'completed',
      output: boundedOutput(result.content),
      isError: result.isError,
      ...(result.files ? { files: result.files } : {}),
    };
  }

  const startedAt = Date.now();
  const result = await runTool(input, args);
  const output = await applyToolResultSecretPolicy(input.userId, call.name, result.content);
  await auditCall(input, result.isError ? 'failed' : 'completed', Date.now() - startedAt);
  return {
    status: 'completed',
    output: boundedOutput(output),
    isError: result.isError,
    ...(result.files ? { files: result.files } : {}),
  };
}
