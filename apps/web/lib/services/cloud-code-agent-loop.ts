import 'server-only';

import {
  CLOUD_CODE_DEFAULT_TURN_MODE,
  CLOUD_CODE_DEFAULT_TURN_STEPS,
  type CloudCodeTurnMode,
  type ToolApprovalPolicy,
} from '@agiworkforce/types';
import { invalidToolArgumentsMessage } from '@agiworkforce/provider-protocol';
import type {
  ChatRequest,
  ContentBlock,
  ProjectInstruction,
  ProviderAdapter,
  ProviderMessage,
  StreamChunk,
  ToolDef,
  ToolUseBlock,
} from '@agiworkforce/types';

import {
  CLOUD_CODE_COMMAND_DEADLINE_MS,
  CLOUD_CODE_TURN_BUDGET_MS,
  nestedDeadlineMs,
} from '@/lib/deadline-policy';
import { upstreamFailureCopy } from '@/app/api/llm/v1/chat/completions/lib/upstream-error-copy';
import { logger } from '@/lib/logger';
import { resolvePromptText } from '@/lib/prompts/prompt-registry';
import {
  CLOUD_CODE_LIST_FILES_TOOL,
  CLOUD_CODE_READ_FILE_TOOL,
  CLOUD_CODE_RUN_COMMAND_TOOL,
  cloudCodeActionLabel,
  cloudCodeAgentToolDefs,
  cloudCodeTurnModeLine,
  cloudCodeApprovalSummary,
  executeCodeAsShellCommand,
  gateCloudCodeTool,
} from './cloud-code-agent-tools';
import {
  EXECUTE_CODE_TOOL,
  isExecutionTool,
  executionToolArgumentProblem,
} from '@/lib/e2b/execution-tools';
import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
  type ObservedProviderUsage,
  type ProviderUsageObservation,
} from './managed-usage-accounting-service';

export const CLOUD_CODE_AGENT_MAX_STEPS = CLOUD_CODE_DEFAULT_TURN_STEPS;
export const CLOUD_CODE_AGENT_MAX_DURATION_MS = CLOUD_CODE_TURN_BUDGET_MS;
export const CLOUD_CODE_AGENT_MAX_TOOL_OUTPUT = 30_000;

const MAX_LOGGED_PROVIDER_FAILURE_CHARS = 2_000;
const NEUTRAL_PROVIDER_LABEL = 'the model provider';
const PROVIDER_OPERATION_PREFIX = 'provider:';
const TOOL_OPERATION_PREFIX = 'tool:';

/**
 * Reads may be replayed after an outcome nobody observed; anything that runs in
 * the workspace may not, because a replay runs it again.
 */
export function cloudCodeToolRetrySafety(toolName: string): CloudCodeRetrySafety {
  return toolName === CLOUD_CODE_READ_FILE_TOOL || toolName === CLOUD_CODE_LIST_FILES_TOOL
    ? 'safe'
    : 'unsafe';
}

export type CloudCodeAgentStopReason =
  'done' | 'max_steps' | 'timeout' | 'cancelled' | 'error' | 'denied' | 'awaiting_approval';

export interface CloudCodeToolInvocation {
  toolUseId: string;
  name: string;
  args: Record<string, unknown>;
}

export interface CloudCodeToolOutcome {
  output: string;
  isError: boolean;
}

export interface CloudCodeToolRunner {
  readFile(path: string): Promise<CloudCodeToolOutcome>;
  listFiles(path: string | undefined): Promise<CloudCodeToolOutcome>;
  runCommand(command: string, timeoutMs: number): Promise<CloudCodeToolOutcome>;
  runSharedExecutionTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<CloudCodeToolOutcome>;
}

export interface CloudCodeApprovalRequest {
  stepIndex: number;
  toolUseId: string;
  toolName: string;
  args: Record<string, unknown>;
  command: string;
  reason: string;
}

export interface CloudCodePreApproved {
  toolUseId: string;
  toolName: string;
  args: Record<string, unknown>;
  approved: boolean;
}

const CLOUD_CODE_DEFAULT_APPROVAL_POLICY: ToolApprovalPolicy = 'auto_approve_read_only';

export interface CloudCodeAgentEvent {
  type: 'assistant-text' | 'tool-start' | 'tool-end';
  stepIndex: number;
  text?: string;
  toolName?: string;
  toolArgs?: Record<string, unknown>;
  output?: string;
  isError?: boolean;
}

export interface CloudCodeAgentResult {
  stopReason: CloudCodeAgentStopReason;
  stepsUsed: number;
  usage: CloudCodeTurnUsage;
  finalMessage: string;
  pendingApproval?: CloudCodeApprovalRequest;
  messages: ProviderMessage[];
  errorMessage?: string;
}

/**
 * How a provider call or a tool call is actually performed.
 *
 * Inline they are performed directly, which is the default and the behaviour
 * this loop has always had. Durably each one is a separately recorded step, so
 * an invocation that dies mid-turn resumes from the last one that finished
 * instead of replaying the whole turn. The loop does not know or care which:
 * it hands over a key, a retry-safety classification, and a thunk.
 */
export interface CloudCodeProviderStepRequest {
  operationKey: string;
  step: number;
  execute: () => Promise<DrainedTurn>;
}

export type CloudCodeRetrySafety = 'safe' | 'unsafe';

export interface CloudCodeToolStepRequest {
  operationKey: string;
  step: number;
  toolName: string;
  args: Record<string, unknown>;
  /**
   * `safe` may be replayed after an unknown outcome; `unsafe` may not. A read
   * is safe. Anything that runs a command in the workspace is not: replaying it
   * would run it a second time.
   */
  retrySafety: CloudCodeRetrySafety;
  execute: () => Promise<CloudCodeToolOutcome>;
}

export interface RunCloudCodeAgentTurnInput {
  adapter: ProviderAdapter;
  model: string;
  goal: string;
  runner: CloudCodeToolRunner;
  signal: AbortSignal;
  repositoryUrl?: string | null;
  workspacePath?: string;
  projectInstructions?: ProjectInstruction[];
  priorMessages?: ProviderMessage[];
  preApproved?: CloudCodePreApproved;
  approvalPolicy?: ToolApprovalPolicy;
  mode?: CloudCodeTurnMode;
  /**
   * Read between steps and before every tool call. A stop arrives as a row in
   * another request, not as an abort on this one's signal, so the loop asks
   * rather than waits: what it must not do after a stop is issue the next side
   * effect.
   */
  isCancelled?: () => boolean;
  /** Called before each provider step after the first, with what the turn has used so far. */
  onStepCommitted?: (stepIndex: number, usage: CloudCodeTurnUsage) => Promise<void> | void;
  /** Called before each tool call that reaches the workspace, the approved one too. A throw ends the turn there. */
  onBeforeWorkspaceCall?: () => Promise<void>;
  providerExecutor?: (request: CloudCodeProviderStepRequest) => Promise<DrainedTurn>;
  toolExecutor?: (request: CloudCodeToolStepRequest) => Promise<CloudCodeToolOutcome>;
  onEvent?: (event: CloudCodeAgentEvent) => Promise<void> | void;
  maxSteps?: number;
  maxDurationMs?: number;
  now?: () => number;
}

export const CLOUD_CODE_AGENT_PROMPT_ID = 'agent.cloud_code_system';

function buildSystemPrompt(input: RunCloudCodeAgentTurnInput): string {
  const lines = [resolvePromptText(CLOUD_CODE_AGENT_PROMPT_ID)];
  if (input.repositoryUrl) lines.push('', `Repository: ${input.repositoryUrl}`);
  if (input.workspacePath) lines.push(`Workspace: ${input.workspacePath}`);
  lines.push(
    '',
    cloudCodeTurnModeLine(
      input.mode ?? CLOUD_CODE_DEFAULT_TURN_MODE,
      input.approvalPolicy ?? CLOUD_CODE_DEFAULT_APPROVAL_POLICY,
    ),
  );
  for (const instruction of input.projectInstructions ?? []) {
    lines.push('', `Project instructions from ${instruction.fileName}:`, instruction.content);
  }
  return lines.join('\n');
}

function toProviderToolDefs(mode: CloudCodeTurnMode): ToolDef[] {
  return cloudCodeAgentToolDefs(mode).map((t) => ({
    name: t.function.name,
    description: t.function.description,
    inputSchema: t.function.parameters,
  }));
}

export function truncateToolOutput(
  output: string,
  limit = CLOUD_CODE_AGENT_MAX_TOOL_OUTPUT,
): string {
  if (output.length <= limit) return output;
  const omitted = output.length - limit;
  return `[${omitted} earlier characters omitted]\n${output.slice(output.length - limit)}`;
}

export interface DrainedTurn {
  text: string;
  toolCalls: ToolUseBlock[];
  usage?: CloudCodeProviderCallUsage;
  /**
   * An adapter reports a provider failure as a chunk, not a throw. Dropping it
   * turned a refused or unpaid provider call into a turn that stopped for
   * `done` with nothing to show.
   */
  error?: string;
}

const EMPTY_PROVIDER_TURN_MESSAGE =
  'The model returned no answer and ran no commands. Nothing was changed in the environment.';

export type CloudCodeTurnUsage = ObservedProviderUsage;

type CloudCodeProviderCallUsage = Pick<
  ProviderUsageObservation,
  | 'inputTokens'
  | 'outputTokens'
  | 'cacheReadTokens'
  | 'cacheWriteTokens'
  | 'cacheWrite1hTokens'
  | 'reasoningTokens'
>;

export async function drainAssistantTurn(stream: AsyncIterable<StreamChunk>): Promise<DrainedTurn> {
  let text = '';
  let usage: CloudCodeProviderCallUsage | undefined;
  let error: string | undefined;
  const names = new Map<string, string>();
  const buffers = new Map<string, string>();
  const completed: string[] = [];

  for await (const chunk of stream) {
    switch (chunk.type) {
      case 'text-delta':
        text += chunk.delta;
        break;
      case 'tool-use-start':
        names.set(chunk.toolUseId, chunk.name);
        buffers.set(chunk.toolUseId, '');
        break;
      case 'tool-use-delta':
        buffers.set(chunk.toolUseId, (buffers.get(chunk.toolUseId) ?? '') + chunk.deltaJson);
        break;
      case 'tool-use-end':
        completed.push(chunk.toolUseId);
        break;
      case 'error':
        error ??= chunk.message;
        break;
      case 'usage':
        usage = {
          inputTokens: chunk.inputTokens ?? 0,
          outputTokens: chunk.outputTokens ?? 0,
          cacheReadTokens: chunk.cacheReadTokens ?? 0,
          cacheWriteTokens: chunk.cacheWriteTokens ?? 0,
          cacheWrite1hTokens: chunk.cacheWrite1hTokens ?? 0,
          reasoningTokens: chunk.reasoningTokens ?? 0,
        };
        break;
      default:
        break;
    }
  }

  const toolCalls: ToolUseBlock[] = [];
  for (const id of completed) {
    const name = names.get(id);
    if (!name) continue;
    const raw = buffers.get(id) ?? '';
    let input: Record<string, unknown> = {};
    if (raw.trim()) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          input = parsed as Record<string, unknown>;
        }
      } catch {
        input = {};
      }
    }
    toolCalls.push({ type: 'tool_use', id, name, input });
  }
  return { text, toolCalls, usage, ...(error ? { error } : {}) };
}

function toolResultBlock(toolUseId: string, outcome: CloudCodeToolOutcome): ContentBlock {
  return {
    type: 'tool_result',
    toolUseId,
    content: truncateToolOutput(outcome.output || (outcome.isError ? 'Tool failed.' : 'OK')),
    isError: outcome.isError,
  };
}

function providerFailureMessage(
  error: unknown,
  input: RunCloudCodeAgentTurnInput,
  stepIndex: number,
): string {
  const failure = upstreamFailureCopy(error, input.adapter.id);
  const message = withoutVendorName(failure.message, input.adapter.id);
  logger.error(
    {
      provider: input.adapter.id,
      model: input.model,
      stepIndex,
      code: failure.code,
      upstream: rawProviderFailure(error).slice(0, MAX_LOGGED_PROVIDER_FAILURE_CHARS),
    },
    '[code] provider failed an agent turn step',
  );
  return message;
}

function withoutVendorName(message: string, provider: string): string {
  if (!provider) return message;
  const named = new RegExp(`\\b${provider.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
  if (!named.test(message)) return message;
  const neutral = message.replace(named, NEUTRAL_PROVIDER_LABEL);
  return neutral.charAt(0).toUpperCase() + neutral.slice(1);
}

function rawProviderFailure(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  return String(error);
}

async function runApprovedTool(
  runner: CloudCodeToolRunner,
  toolName: string,
  args: Record<string, unknown>,
  commandDeadlineMs: number,
): Promise<CloudCodeToolOutcome> {
  const argumentProblem = isExecutionTool(toolName)
    ? executionToolArgumentProblem(toolName, { args })
    : null;
  if (argumentProblem) {
    return { output: invalidToolArgumentsMessage(toolName, argumentProblem), isError: true };
  }
  const path = typeof args['path'] === 'string' ? args['path'] : '';
  switch (toolName) {
    case CLOUD_CODE_RUN_COMMAND_TOOL:
      return runner.runCommand(String(args['command'] ?? ''), commandDeadlineMs);
    case CLOUD_CODE_READ_FILE_TOOL:
      return path
        ? runner.readFile(path)
        : { output: 'read_file requires a "path".', isError: true };
    case CLOUD_CODE_LIST_FILES_TOOL:
      return runner.listFiles(path || undefined);
    default:
      return runner.runSharedExecutionTool(toolName, args);
  }
}

export async function runCloudCodeAgentTurn(
  input: RunCloudCodeAgentTurnInput,
): Promise<CloudCodeAgentResult> {
  const now = input.now ?? Date.now;
  const startedAt = now();
  const maxSteps = input.maxSteps ?? CLOUD_CODE_AGENT_MAX_STEPS;
  const maxDurationMs = input.maxDurationMs ?? CLOUD_CODE_AGENT_MAX_DURATION_MS;

  const commandDeadlineMs = (): number =>
    nestedDeadlineMs(CLOUD_CODE_COMMAND_DEADLINE_MS, maxDurationMs, now() - startedAt);

  const messages: ProviderMessage[] = input.priorMessages
    ? [...input.priorMessages]
    : [{ role: 'user', content: input.goal }];

  const mode = input.mode ?? CLOUD_CODE_DEFAULT_TURN_MODE;
  const tools = toProviderToolDefs(mode);
  const system = buildSystemPrompt(input);
  let stepsUsed = 0;
  let finalMessage = '';

  // Only the branches that actually reach the workspace go through the
  // executor. A refusal and an unknown tool produce their answer here and
  // touch nothing, so recording them as durable steps would be ceremony.
  const runToolStep = async (
    step: number,
    toolUseId: string,
    toolName: string,
    args: Record<string, unknown>,
    execute: () => Promise<CloudCodeToolOutcome>,
  ): Promise<CloudCodeToolOutcome> => {
    await input.onBeforeWorkspaceCall?.();
    return input.toolExecutor
      ? input.toolExecutor({
          operationKey: `${TOOL_OPERATION_PREFIX}${step}:${toolUseId}`,
          step,
          toolName,
          args,
          retrySafety: cloudCodeToolRetrySafety(toolName),
          execute,
        })
      : execute();
  };

  if (input.preApproved) {
    const { toolUseId, toolName, args, approved } = input.preApproved;
    const stoppedBeforeRun = approved && (input.signal.aborted || input.isCancelled?.() === true);
    const outcome: CloudCodeToolOutcome = stoppedBeforeRun
      ? {
          output: `Not run: the session was stopped before ${cloudCodeActionLabel(toolName, args)} started.`,
          isError: true,
        }
      : approved
        ? await runToolStep(stepsUsed, toolUseId, toolName, args, () =>
            runApprovedTool(input.runner, toolName, args, commandDeadlineMs()),
          )
        : {
            output: `The user declined to run: ${cloudCodeActionLabel(toolName, args)}`,
            isError: true,
          };
    messages.push({ role: 'user', content: [toolResultBlock(toolUseId, outcome)] });
    await input.onEvent?.({
      type: 'tool-end',
      stepIndex: stepsUsed,
      toolName,
      toolArgs: args,
      output: outcome.output,
      isError: outcome.isError,
    });
    if (stoppedBeforeRun) {
      return {
        stopReason: 'cancelled',
        stepsUsed,
        finalMessage,
        messages,
        usage: createObservedProviderUsage(),
      };
    }
  }

  const approvalPolicy = input.approvalPolicy ?? CLOUD_CODE_DEFAULT_APPROVAL_POLICY;

  const usage = createObservedProviderUsage();

  while (stepsUsed < maxSteps) {
    if (input.signal.aborted || input.isCancelled?.()) {
      return { stopReason: 'cancelled', stepsUsed, finalMessage, messages, usage };
    }
    if (now() - startedAt > maxDurationMs) {
      return { stopReason: 'timeout', stepsUsed, finalMessage, messages, usage };
    }

    await input.onStepCommitted?.(stepsUsed, usage);

    const request: ChatRequest = {
      model: input.model,
      messages,
      system,
      tools,
      toolChoice: 'auto',
    };

    let drained: DrainedTurn;
    try {
      const runProviderStep = () => drainAssistantTurn(input.adapter.stream(request, input.signal));
      drained = input.providerExecutor
        ? await input.providerExecutor({
            operationKey: `${PROVIDER_OPERATION_PREFIX}${stepsUsed}`,
            step: stepsUsed,
            execute: runProviderStep,
          })
        : await runProviderStep();
    } catch (error) {
      if (input.signal.aborted) {
        return { stopReason: 'cancelled', stepsUsed, finalMessage, messages, usage };
      }
      return {
        stopReason: 'error',
        stepsUsed,
        finalMessage,
        messages,
        usage,
        errorMessage: providerFailureMessage(error, input, stepsUsed),
      };
    }

    if (drained.usage) {
      accumulateObservedProviderUsage(usage, drained.usage, {
        provider: input.adapter.id,
        model: input.model,
      });
    }

    if (drained.error) {
      if (input.signal.aborted || input.isCancelled?.()) {
        return { stopReason: 'cancelled', stepsUsed, finalMessage, messages, usage };
      }
      return {
        stopReason: 'error',
        stepsUsed,
        finalMessage,
        messages,
        usage,
        errorMessage: providerFailureMessage(drained.error, input, stepsUsed),
      };
    }

    if (drained.text) {
      finalMessage = drained.text;
      await input.onEvent?.({ type: 'assistant-text', stepIndex: stepsUsed, text: drained.text });
    }

    if (drained.toolCalls.length === 0) {
      // Neither words nor work: there is nothing for the reader to read, so
      // this is a failed turn rather than a finished one.
      if (!finalMessage) {
        return {
          stopReason: 'error',
          stepsUsed,
          finalMessage,
          messages,
          usage,
          errorMessage: EMPTY_PROVIDER_TURN_MESSAGE,
        };
      }
      return { stopReason: 'done', stepsUsed, finalMessage, messages, usage };
    }

    const assistantContent: ContentBlock[] = [];
    if (drained.text) assistantContent.push({ type: 'text', text: drained.text });
    assistantContent.push(...drained.toolCalls);
    messages.push({ role: 'assistant', content: assistantContent });

    const results: ContentBlock[] = [];
    for (const call of drained.toolCalls) {
      if (input.isCancelled?.()) {
        if (results.length > 0) messages.push({ role: 'user', content: results });
        return { stopReason: 'cancelled', stepsUsed, finalMessage, messages, usage };
      }
      stepsUsed += 1;
      await input.onEvent?.({
        type: 'tool-start',
        stepIndex: stepsUsed,
        toolName: call.name,
        toolArgs: call.input,
      });

      let outcome: CloudCodeToolOutcome;
      const argumentProblem = isExecutionTool(call.name)
        ? executionToolArgumentProblem(call.name, { args: call.input })
        : null;

      const shellCommand =
        call.name === CLOUD_CODE_RUN_COMMAND_TOOL
          ? { command: typeof call.input['command'] === 'string' ? call.input['command'] : '' }
          : call.name === EXECUTE_CODE_TOOL
            ? executeCodeAsShellCommand(call.input)
            : null;

      if (shellCommand && 'refused' in shellCommand) {
        outcome = { output: `Refused: ${shellCommand.refused}`, isError: true };
      } else if (!shellCommand && !isExecutionTool(call.name)) {
        outcome = {
          output: `Tool "${call.name}" is not available in Code sessions.`,
          isError: true,
        };
      } else {
        const command = shellCommand ? shellCommand.command : null;
        const gate = gateCloudCodeTool(
          approvalPolicy,
          call.name,
          command,
          mode,
          call.input['path'],
        );
        const toolName = command === null ? call.name : CLOUD_CODE_RUN_COMMAND_TOOL;
        const args = command === null ? call.input : { command };

        if (gate.action === 'refuse') {
          outcome = { output: `Refused: ${gate.reason}`, isError: true };
        } else if (argumentProblem) {
          outcome = {
            output: invalidToolArgumentsMessage(call.name, argumentProblem),
            isError: true,
          };
        } else if (gate.action === 'ask') {
          messages.push({ role: 'user', content: results });
          return {
            stopReason: 'awaiting_approval',
            stepsUsed,
            finalMessage,
            messages,
            usage,
            pendingApproval: {
              stepIndex: stepsUsed,
              toolUseId: call.id,
              toolName,
              args,
              command: cloudCodeApprovalSummary(toolName, args),
              reason: gate.reason,
            },
          };
        } else {
          outcome = await runToolStep(stepsUsed, call.id, call.name, call.input, () =>
            runApprovedTool(input.runner, toolName, args, commandDeadlineMs()),
          );
        }
      }

      results.push(toolResultBlock(call.id, outcome));
      // The arguments travel with the END event too: the transcript labels each
      // row with the command line, and a step row recorded without them can
      // only ever show the bare tool name.
      await input.onEvent?.({
        type: 'tool-end',
        stepIndex: stepsUsed,
        toolName: call.name,
        toolArgs: call.input,
        output: outcome.output,
        isError: outcome.isError,
      });

      if (stepsUsed >= maxSteps) break;
    }

    messages.push({ role: 'user', content: results });
  }

  return { stopReason: 'max_steps', stepsUsed, finalMessage, messages, usage };
}
