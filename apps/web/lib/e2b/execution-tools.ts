/**
 * E2B universal execution tools, the model-agnostic tool schemas + the router that
 * runs them through the E2B sandbox. These tools REPLACE provider-native code
 * execution: any model (GPT/Claude/Gemini/…) that wants to run code or touch the
 * filesystem calls these, and the agentic loop executes them in the SAME E2B sandbox.
 *
 * Pure logic (no `server-only`), unit tested against a mocked {@link E2BExecutor}.
 */
import type { E2BExecutor, ExecutionResult, SandboxFileEntry, SandboxReadOutcome } from './types';
import { invalidToolArgumentsMessage, toolArgumentProblem } from '@agiworkforce/provider-protocol';
import { logger } from '@/lib/logger';
import { redactAuditedSecrets } from '@/lib/security/secrets-audit';
import {
  executorSandboxHasEnded,
  SANDBOX_ENDED_MESSAGE,
  SandboxEndedError,
} from './sandbox-gone-guard';
import {
  createRenderPageBudget,
  RENDER_PAGES_TOOL,
  renderPagesToolDef,
  renderWorkspacePages,
  type RenderPageBudget,
} from './page-render';
import { codeExecutionUnavailableMessage, type E2BUnavailableCause } from './unavailability';
import {
  CREATE_FOLDER_TOOL,
  EDIT_FILE_TOOL,
  EXECUTE_CODE_TOOL,
  LIST_FILES_TOOL,
  READ_FILE_TOOL,
  RUN_TOOL_SCRIPT_TOOL,
  WRITE_FILE_TOOL,
} from './execution-tool-names';

export {
  CREATE_FOLDER_TOOL,
  EDIT_FILE_TOOL,
  EXECUTE_CODE_TOOL,
  LIST_FILES_TOOL,
  READ_FILE_TOOL,
  RUN_TOOL_SCRIPT_TOOL,
  WRITE_FILE_TOOL,
};
import { MAX_EXECUTION_OUTPUT_BYTES, MAX_KEPT_TOOL_OUTPUT_CHARS } from './types';

// New files in the workspace are harvested and attached when the turn ends, so
// a model that did not know re-made them with create_office_file and the reply
// carried two copies of the same file.
const SANDBOX_FILES_ATTACHED_NOTE =
  'Files saved in the workspace are attached to your reply automatically; do not re-create them with another tool.';

const EXECUTION_TOOLS = new Set<string>([
  EXECUTE_CODE_TOOL,
  WRITE_FILE_TOOL,
  CREATE_FOLDER_TOOL,
  READ_FILE_TOOL,
  LIST_FILES_TOOL,
  EDIT_FILE_TOOL,
  RENDER_PAGES_TOOL,
  RUN_TOOL_SCRIPT_TOOL,
]);

/** Code Mode's arguments; the description, which names the callable tools, is built per turn. */
export const RUN_TOOL_SCRIPT_PARAMETERS: Record<string, unknown> = Object.freeze({
  type: 'object',
  properties: {
    code: {
      type: 'string',
      description:
        'The body of an async JavaScript function. Call tools with `await tools.call(name, args)` and end with `return` of only what you need.',
    },
    description: {
      type: 'string',
      description:
        "A short phrase, in the person's terms, for what this script does. Shown as the step label.",
    },
  },
  required: ['code'],
});

const MAX_READ_FILE_BYTES = 200_000;
const RUN_DESCRIPTION_HINT =
  'A short phrase, in the person\'s terms, for what this run does, such as "Build and check the deck". Shown to the person as the step label.';

const OFFICE_RENDERING_NOTE =
  ' LibreOffice is installed: `soffice --headless --convert-to pdf <file>` renders a Word, ' +
  'Excel or PowerPoint file to PDF with its layout, one page per slide for a deck.';

const PATH_TOOLS = new Set<string>([
  WRITE_FILE_TOOL,
  CREATE_FOLDER_TOOL,
  READ_FILE_TOOL,
  LIST_FILES_TOOL,
  EDIT_FILE_TOOL,
  RENDER_PAGES_TOOL,
]);

/**
 * Confinement runs here rather than in each caller: every path-taking execution
 * tool reaches the sandbox through routeExecutionTool, and a caller that forgot
 * to normalize was how edit_file, read_file and list_files ended up able to
 * address anything outside the workspace.
 */
export function confineWorkspacePath(raw: string, workspaceRoot?: string): string | null {
  const path = raw.trim();
  if (!path || path.includes('\0')) return null;
  if (path.startsWith('/') || path.startsWith('~')) return null;
  const segments = path.split('/');
  if (segments.some((segment) => segment === '..')) return null;
  if (!workspaceRoot) return path;
  return `${workspaceRoot.replace(/\/+$/, '')}/${path}`;
}

export function isExecutionTool(name: string): boolean {
  return EXECUTION_TOOLS.has(name);
}

export function e2bExecutionToolDefs(
  options: { officeRendering?: boolean; pageRendering?: boolean; describeRuns?: boolean } = {},
): Array<{
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}> {
  return [
    {
      type: 'function',
      function: {
        name: EXECUTE_CODE_TOOL,
        description:
          'Execute code in a secure, persistent notebook-style sandbox. Use for ' +
          'computation, data processing, and running scripts. Do not run it to write or check ' +
          'creative text such as a poem or story, or to count syllables, words or letters in a ' +
          'short text, unless the person asks you to run code; answer those yourself. ' +
          'Returns cell output ' +
          'or an exception traceback; notebook cells do not have process exit codes. ' +
          SANDBOX_FILES_ATTACHED_NOTE +
          (options.officeRendering ? OFFICE_RENDERING_NOTE : ''),
        parameters: {
          type: 'object',
          properties: {
            language: { type: 'string', description: 'Language, e.g. "python" or "node".' },
            code: { type: 'string', description: 'The source code to execute.' },
            description: {
              type: 'string',
              description: RUN_DESCRIPTION_HINT,
            },
          },
          required: options.describeRuns
            ? ['language', 'code', 'description']
            : ['language', 'code'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: WRITE_FILE_TOOL,
        description: `Write a file in the sandbox workspace. ${SANDBOX_FILES_ATTACHED_NOTE}`,
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Workspace-relative file path.' },
            content: { type: 'string', description: 'File contents.' },
          },
          required: ['path', 'content'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: CREATE_FOLDER_TOOL,
        description: 'Create a folder in the sandbox workspace.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Workspace-relative folder path.' },
          },
          required: ['path'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: LIST_FILES_TOOL,
        description:
          'List the files already present in the sandbox workspace. Call this before ' +
          'assuming a file exists or inventing a path.',
        parameters: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'Workspace-relative folder to list. Defaults to the workspace root.',
            },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: READ_FILE_TOOL,
        description:
          'Read a UTF-8 text file from the sandbox workspace. Read a file before editing ' +
          'it so the replacement matches what is actually on disk.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Workspace-relative file path.' },
          },
          required: ['path'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: EDIT_FILE_TOOL,
        description:
          'Replace an exact substring in a sandbox workspace file, leaving the rest ' +
          'untouched. Prefer this over rewriting a whole file. The edit fails if ' +
          'old_text is absent or appears more than once, so include enough surrounding ' +
          'context to make it unique.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Workspace-relative file path.' },
            old_text: { type: 'string', description: 'Exact text to replace.' },
            new_text: { type: 'string', description: 'Replacement text.' },
          },
          required: ['path', 'old_text', 'new_text'],
        },
      },
    },
    ...(options.officeRendering && options.pageRendering ? [renderPagesToolDef()] : []),
  ];
}

const EXECUTION_TOOL_SCHEMAS = new Map<string, unknown>([
  ...e2bExecutionToolDefs({ officeRendering: true, pageRendering: true }).map(
    (tool) => [tool.function.name, tool.function.parameters] as const,
  ),
  [RUN_TOOL_SCRIPT_TOOL, RUN_TOOL_SCRIPT_PARAMETERS],
]);

export function executionToolArgumentProblem(
  name: string,
  call: { args: Record<string, unknown>; argsMalformed?: true },
): string | null {
  return toolArgumentProblem(call, EXECUTION_TOOL_SCHEMAS.get(name));
}

function requiredStringArgument(args: Record<string, unknown>, name: string): string {
  const value = args[name];
  if (typeof value !== 'string') throw new Error(`Argument "${name}" must be a string.`);
  return value;
}

function countLines(text: string): number {
  return text.length === 0 ? 0 : text.split('\n').length;
}

function failedStep(error: string): ExecutionResult {
  return { ok: false, output: '', error };
}

// An executor without the outcome methods reports only a value or null, so a
// null can only be read as missing there; the sandbox runtime implements both.
async function workspaceFileOutcome(
  executor: E2BExecutor,
  path: string,
): Promise<SandboxReadOutcome<Uint8Array> | null> {
  if (executor.readFileOutcome) return executor.readFileOutcome(path);
  if (!executor.readFileBytes) return null;
  const bytes = await executor.readFileBytes(path);
  return bytes ? { status: 'found', value: bytes } : { status: 'missing' };
}

async function workspaceFolderOutcome(
  executor: E2BExecutor,
  path: string,
): Promise<SandboxReadOutcome<SandboxFileEntry[]> | null> {
  if (executor.listFilesOutcome) return executor.listFilesOutcome(path);
  if (!executor.listFiles) return null;
  const entries = await executor.listFiles(path);
  return entries ? { status: 'found', value: entries } : { status: 'missing' };
}

async function readWorkspaceText(
  executor: E2BExecutor,
  path: string,
): Promise<{ ok: true; text: string } | { ok: false; failure: ExecutionResult }> {
  const read = await workspaceFileOutcome(executor, path);
  if (!read) {
    return { ok: false, failure: failedStep('Reading files is unavailable in this sandbox.') };
  }
  if (read.status === 'failed') return { ok: false, failure: read.failure };
  if (read.status === 'missing') {
    return { ok: false, failure: failedStep(`No such file in the workspace: ${path}`) };
  }
  const bytes = read.value;
  if (bytes.byteLength > MAX_READ_FILE_BYTES) {
    return {
      ok: false,
      failure: failedStep(
        `${path} is ${bytes.byteLength} bytes, over the ${MAX_READ_FILE_BYTES}-byte read limit.`,
      ),
    };
  }
  return { ok: true, text: Buffer.from(bytes).toString('utf8') };
}

export function providerRoutesToE2B(provider: string): boolean {
  return provider.trim().length > 0;
}

export function resolveCodeExecutionTools(provider: string): unknown[] {
  const p = provider.toLowerCase();
  if (p === 'anthropic') {
    return [
      { type: 'code_execution_20260120', name: 'code_execution', allowed_callers: ['direct'] },
    ];
  }
  if (p === 'google') {
    return [{ code_execution: {} }];
  }
  if (p === 'openai') {
    // `container` is a required parameter of the Responses API code_interpreter
    // tool; omitting it makes the whole request fail with
    // "Missing required parameter: 'tools[0].container'", so the toggle would
    // be lit and the turn would die rather than run code. 'auto' lets OpenAI
    // create or reuse the container for the response.
    return [{ type: 'code_interpreter', container: { type: 'auto' } }];
  }
  return [];
}

export interface TurnCodeExecutionInput {
  provider: string;
  stream: boolean | undefined;
  e2bEnabled: boolean;
  toolsCapable: boolean;
  codeExecutionCapable: boolean;
  officeRendering?: boolean;
  pageRendering?: boolean;
}

export interface TurnCodeExecution {
  tools: unknown[];
  unavailable: boolean;
}

/**
 * Resolve the execution tools for one turn the user asked to run code on, and
 * report when that request resolved to nothing. `unavailable` is what stops the
 * turn from silently dropping the capability: the caller must disclose it
 * (see `buildCapabilityPreamble`) rather than run a turn where "Run code" is lit
 * and no tool exists.
 */
export function resolveTurnCodeExecutionTools(input: TurnCodeExecutionInput): TurnCodeExecution {
  const provider = input.provider.toLowerCase();
  if (input.e2bEnabled && providerRoutesToE2B(provider) && input.stream === true) {
    const tools: unknown[] = input.toolsCapable
      ? e2bExecutionToolDefs({
          officeRendering: input.officeRendering === true,
          pageRendering: input.pageRendering === true,
          describeRuns: input.pageRendering === true,
        })
      : [];
    return { tools, unavailable: tools.length === 0 };
  }
  if (!input.codeExecutionCapable) return { tools: [], unavailable: true };
  const tools = resolveCodeExecutionTools(provider);
  return { tools, unavailable: tools.length === 0 };
}

/**
 * Cap a string returned to the model (memory/context guard). Used for BOTH the success
 * output and the error string, an executor error can carry model-influenced content
 * (e.g. a runtime error `value`), so it must be bounded too. Exported so other tool
 * result paths (generic MCP tool output in tool-loop.ts) can share the same bound.
 * see design doc §4.3 (MCP tool output is unbounded, a memory-exhaustion risk).
 */
export function redactSandboxVendor(text: string): string {
  return text
    .replace(/\bE2B_API_KEY\b/gi, 'the sandbox credential')
    .replace(/\b[\w.-]*\.e2b\.(?:dev|app|io)\b/gi, 'the sandbox host')
    .replace(/\be2b[\w-]*\b/gi, 'sandbox')
    .replace(/\bsandbox(?:\s+sandbox)+\b/gi, 'sandbox');
}

const SANDBOX_STEP_FAILURES = {
  general: 'The sandbox could not complete this step.',
  notFound: 'That file or folder does not exist in the workspace.',
  timedOut: 'The sandbox did not answer in time, so this step may not have finished.',
  noSpace:
    'The workspace is out of disk space. Remove files that are no longer needed, then try again.',
  unreachable: 'The sandbox is not reachable right now. Try again in a moment.',
} as const;

const UNREACHABLE_ERROR_NAMES = new Set([
  'SandboxUnreachableError',
  'ServiceBusyError',
  'RateLimitError',
]);

function sandboxStepSentence(err: unknown): string {
  if (err instanceof SandboxEndedError) return SANDBOX_ENDED_MESSAGE;
  const name = err instanceof Error ? err.name : '';
  if (name === 'FileNotFoundError') return SANDBOX_STEP_FAILURES.notFound;
  if (name === 'NotEnoughSpaceError') return SANDBOX_STEP_FAILURES.noSpace;
  if (UNREACHABLE_ERROR_NAMES.has(name)) return SANDBOX_STEP_FAILURES.unreachable;
  if (name === 'TimeoutError') return SANDBOX_STEP_FAILURES.timedOut;
  return SANDBOX_STEP_FAILURES.general;
}

const URL_USERINFO = /(\bhttps?:\/\/)[^\s/@]+@/gi;
const LOGGED_STEP_REASON_LENGTH = 500;

export type SandboxStepContext = { operation: string } & Record<string, string | undefined>;

// SDK error text carries sandbox ids, internal addresses, ports and paths, so
// it is logged here and never returned: callers get only a fixed sentence
// chosen by the error's class name.
export function sandboxStepFailure(err: unknown, context: SandboxStepContext): string {
  const message = err instanceof Error ? err.message : String(err);
  logger.warn(
    {
      ...context,
      errorName: err instanceof Error ? err.name : typeof err,
      ...(typeof (err as { statusCode?: unknown })?.statusCode === 'number'
        ? { statusCode: (err as { statusCode: number }).statusCode }
        : {}),
      reason: redactAuditedSecrets(message.replace(URL_USERINFO, '$1')).slice(
        0,
        LOGGED_STEP_REASON_LENGTH,
      ),
    },
    '[e2b] a sandbox step failed',
  );
  return sandboxStepSentence(err);
}

function endedSandboxResult(): ExecutionResult {
  return { ok: false, output: '', error: SANDBOX_ENDED_MESSAGE, unavailable: true };
}

// A failed step on a sandbox that has ended answers as ended, whatever the step
// made of the failure: a read sees null, a render sees a command that exited.
function settleFailure(executor: E2BExecutor, failure: ExecutionResult): ExecutionResult {
  if (failure.unavailable || !executorSandboxHasEnded(executor)) return failure;
  return endedSandboxResult();
}

export function capOutput(output: string): string {
  if (Buffer.byteLength(output, 'utf8') <= MAX_EXECUTION_OUTPUT_BYTES) return output;
  const buf = Buffer.from(output, 'utf8').subarray(0, MAX_EXECUTION_OUTPUT_BYTES);
  return `${buf.toString('utf8')}\n[output truncated at ${MAX_EXECUTION_OUTPUT_BYTES} bytes]`;
}

export async function routeExecutionTool(
  executor: E2BExecutor | null,
  name: string,
  rawArgs: Record<string, unknown>,
  workspaceRoot?: string,
  unavailableCause?: E2BUnavailableCause | null,
  signal?: AbortSignal,
  renderBudget: RenderPageBudget = createRenderPageBudget(),
): Promise<ExecutionResult> {
  if (!executor) {
    return {
      ok: false,
      output: '',
      error: codeExecutionUnavailableMessage(unavailableCause ?? null),
      unavailable: true,
    };
  }
  if (!isExecutionTool(name)) {
    return { ok: false, output: '', error: `Not an execution tool: ${name}` };
  }
  try {
    const argumentProblem = executionToolArgumentProblem(name, { args: rawArgs });
    if (argumentProblem) {
      return { ok: false, output: '', error: invalidToolArgumentsMessage(name, argumentProblem) };
    }
    let args = rawArgs;
    if (PATH_TOOLS.has(name)) {
      const raw = typeof rawArgs['path'] === 'string' ? rawArgs['path'] : '';
      const requested = raw || (name === LIST_FILES_TOOL ? '.' : '');
      const confined = confineWorkspacePath(requested, workspaceRoot);
      if (!confined) {
        return {
          ok: false,
          output: '',
          error: `Refused "${raw}": paths must be workspace-relative and may not traverse upward.`,
        };
      }
      args = { ...rawArgs, path: confined };
    }
    let result: ExecutionResult;
    switch (name) {
      case EXECUTE_CODE_TOOL:
        result = await executor.runCode({
          language: requiredStringArgument(args, 'language'),
          code: requiredStringArgument(args, 'code'),
          ...(signal ? { signal } : {}),
        });
        break;
      case WRITE_FILE_TOOL:
        result = await executor.writeFile({
          path: requiredStringArgument(args, 'path'),
          content: requiredStringArgument(args, 'content'),
        });
        break;
      case CREATE_FOLDER_TOOL:
        result = await executor.createFolder({
          path: requiredStringArgument(args, 'path'),
        });
        break;
      case LIST_FILES_TOOL: {
        const dir = requiredStringArgument(args, 'path');
        const listed = await workspaceFolderOutcome(executor, dir);
        if (!listed) return failedStep('Listing files is unavailable in this sandbox.');
        if (listed.status === 'failed') return settleFailure(executor, listed.failure);
        if (listed.status === 'missing') {
          return settleFailure(executor, failedStep(`No such folder in the workspace: ${dir}`));
        }
        const entries = listed.value;
        result = {
          ok: true,
          output: entries.length
            ? entries.map((e) => `${e.path} (${e.byteSize} bytes)`).join('\n')
            : `${dir} is empty.`,
        };
        break;
      }
      case RENDER_PAGES_TOOL:
        result = await renderWorkspacePages(executor, args, renderBudget, signal);
        break;
      case READ_FILE_TOOL: {
        const path = requiredStringArgument(args, 'path');
        const read = await readWorkspaceText(executor, path);
        if (!read.ok) return settleFailure(executor, read.failure);
        result = { ok: true, output: read.text };
        break;
      }
      case EDIT_FILE_TOOL: {
        const path = requiredStringArgument(args, 'path');
        const oldText = requiredStringArgument(args, 'old_text');
        const newText = requiredStringArgument(args, 'new_text');
        if (!oldText) {
          return { ok: false, output: '', error: 'old_text must not be empty.' };
        }
        const read = await readWorkspaceText(executor, path);
        if (!read.ok) return settleFailure(executor, read.failure);
        const first = read.text.indexOf(oldText);
        if (first === -1) {
          return { ok: false, output: '', error: `old_text was not found in ${path}.` };
        }
        if (read.text.indexOf(oldText, first + oldText.length) !== -1) {
          return {
            ok: false,
            output: '',
            error: `old_text appears more than once in ${path}. Include more surrounding context so it matches exactly one place.`,
          };
        }
        const updated =
          read.text.slice(0, first) + newText + read.text.slice(first + oldText.length);
        const write = await executor.writeFile({ path, content: updated });
        if (!write.ok) return settleFailure(executor, write);
        result = {
          ok: true,
          output: `Edited ${path}  +${countLines(newText)} -${countLines(oldText)}`,
        };
        break;
      }
      default:
        return { ok: false, output: '', error: `Not an execution tool: ${name}` };
    }
    if (!result.ok) result = settleFailure(executor, result);
    // Capped before redaction, not after: runCode returns the sandbox's stdout
    // untruncated, so redacting first ran four regexes over however much the
    // executed code chose to print.
    const output = capOutput(result.output);
    return {
      ...result,
      output: redactSandboxVendor(output),
      ...(output === result.output
        ? {}
        : {
            overflow: {
              kept: redactSandboxVendor(result.output.slice(0, MAX_KEPT_TOOL_OUTPUT_CHARS)),
              totalChars: result.output.length,
            },
          }),
      error: result.error ? redactSandboxVendor(capOutput(result.error)) : result.error,
    };
  } catch (err) {
    const error = sandboxStepFailure(err, { operation: name });
    if (err instanceof SandboxEndedError) return endedSandboxResult();
    return settleFailure(executor, { ok: false, output: '', error });
  }
}
