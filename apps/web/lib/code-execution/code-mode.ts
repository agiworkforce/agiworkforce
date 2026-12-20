/**
 * Code Mode: the model writes one JavaScript function that makes several tool
 * calls, and only what that function returns reaches the model.
 *
 * The caller gives each script a sandbox of its own, created for the run with
 * no network at all and killed after it (`openScriptSandbox` in the tool loop),
 * so the script holds no credential, cannot dial out, and no process from
 * another run can read or plant its reply files. It runs there as a plain Node
 * process with an emptied environment: each `tools.call` writes a request file,
 * the host reads it, runs the call through the same gate a direct call takes
 * and writes the reply back. Every cap below is enforced here, on the host; the
 * runner only carries messages.
 *
 * Pure logic (no `server-only`), so the protocol is tested against a real Node
 * process on a temporary directory.
 */
import type { E2BExecutor } from '@/lib/e2b/types';
import {
  RUN_TOOL_SCRIPT_PARAMETERS,
  RUN_TOOL_SCRIPT_TOOL,
  redactSandboxVendor,
} from '@/lib/e2b/execution-tools';

export { RUN_TOOL_SCRIPT_TOOL };

export interface CodeModeLimits {
  maxCalls: number;
  maxParallel: number;
  wallMs: number;
  maxResultChars: number;
  maxCodeChars: number;
  maxArgsChars: number;
  maxReplyChars: number;
}

export const CODE_MODE_LIMITS: Readonly<CodeModeLimits> = Object.freeze({
  /** Tool calls one script may make. */
  maxCalls: 20,
  /** Calls of one script that run at the same time. */
  maxParallel: 4,
  /** Below the 120 s every tool call is cut at, so the script reports its own stop. */
  wallMs: 90_000,
  /** Characters of the returned value and logs that reach the model. */
  maxResultChars: 20_000,
  maxCodeChars: 20_000,
  /** Characters of one call's JSON arguments. */
  maxArgsChars: 16_000,
  /** Characters of one call's result handed to the script. */
  maxReplyChars: 100_000,
});

const MAX_LISTED_TOOLS = 60;
const MAX_LOG_CHARS = 4_000;
/** Bytes of result.json read; a value within the character cap fits well inside it. */
const MAX_RESULT_FILE_BYTES = 256_000;
/** How long reading the result may take once the runner has ended. */
const RESULT_READ_MS = 10_000;
const POLL_FIRST_MS = 100;
const POLL_IDLE_MS = 500;
const TOOL_NAME_PATTERN = /^[A-Za-z0-9_.:-]{1,160}$/;
const REQUEST_FILE = /^(\d{1,6})\.json$/;
/** Request files read past the call limit before the run is stopped as a flood. */
const REQUEST_FLOOD_FACTOR = 3;
const REQUEST_ENVELOPE_BYTES = 1_024;
const STOP_GRACE_MS = 2_000;

export interface CodeModeCallableTool {
  name: string;
  description?: string;
}

/**
 * The tool definition, offered through the ordinary function-tool path so
 * every provider route that calls tools sees the same thing.
 */
export function codeModeToolDef(callable: readonly CodeModeCallableTool[]): {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
} {
  const listed = callable.slice(0, MAX_LISTED_TOOLS).map((tool) => {
    const summary = (tool.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    return summary ? `- ${tool.name}: ${summary}` : `- ${tool.name}`;
  });
  const more =
    callable.length > MAX_LISTED_TOOLS
      ? `\n(${callable.length - MAX_LISTED_TOOLS} more connector read tools are callable by name.)`
      : '';
  return {
    type: 'function',
    function: {
      name: RUN_TOOL_SCRIPT_TOOL,
      description:
        'Run one JavaScript script that combines several connector read calls in a single step: ' +
        'run independent calls in parallel with Promise.all, feed one result into the next call, ' +
        'filter or summarise results, and return only what you need. Intermediate results stay in ' +
        'the sandbox and never reach you; only the returned value and console output do. ' +
        '`await tools.call(name, args)` resolves to { ok, text, error } and `json()` parses text. ' +
        'A call that needs the person’s approval, changes something, or is blocked is refused ' +
        'inside the script with ok false; call that tool directly instead. ' +
        `Limits: ${CODE_MODE_LIMITS.maxCalls} calls, ${CODE_MODE_LIMITS.maxParallel} at a time, ` +
        `${CODE_MODE_LIMITS.wallMs / 1000} seconds, ${CODE_MODE_LIMITS.maxResultChars} characters returned. ` +
        'Use it for three or more related reads; for one or two, call the tools directly.\n' +
        `Callable tools:\n${listed.join('\n')}${more}`,
      parameters: RUN_TOOL_SCRIPT_PARAMETERS,
    },
  };
}

/**
 * The Node runner. It reads the script, runs it with a `tools` object whose
 * only method writes a request and waits for the reply file, and writes the
 * outcome to result.json. It decides nothing: names, sizes and counts are
 * checked by the host.
 */
export const CODE_MODE_RUNNER_SOURCE = String.raw`import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];
// Ends on its own past the host's limit, whether or not the host's stop reached it.
setTimeout(() => process.exit(124), Number(process.argv[3]) || 100000).unref();
const MAX_LOG = ${MAX_LOG_CHARS};
await mkdir(dir + '/out', { recursive: true });
await mkdir(dir + '/in', { recursive: true });
let seq = 0;
let logText = '';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const show = (value) => {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value); } catch { return String(value); }
};
const log = (...parts) => {
  if (logText.length >= MAX_LOG) return;
  logText = (logText + parts.map(show).join(' ') + '\n').slice(0, MAX_LOG);
};
async function call(name, args) {
  if (typeof name !== 'string' || name.length === 0) throw new TypeError('tools.call needs a tool name');
  const id = ++seq;
  const target = dir + '/out/' + id + '.json';
  await writeFile(target + '.part', JSON.stringify({ id, name, args: args ?? {} }));
  await rename(target + '.part', target);
  for (;;) {
    let text = null;
    // No reply yet: the host has not written it. A removed directory means the host is done.
    try { text = await readFile(dir + '/in/' + id + '.json', 'utf8'); } catch { text = null; }
    if (text === null) {
      try { await access(dir); } catch { process.exit(1); }
    }
    if (text !== null) {
      let reply = null;
      // A reply still being written does not parse yet; read it again.
      try { reply = JSON.parse(text); } catch { reply = null; }
      if (reply !== null && typeof reply === 'object') {
        const replyText = typeof reply.text === 'string' ? reply.text : '';
        return Object.freeze({
          ok: reply.ok === true,
          text: replyText,
          ...(typeof reply.error === 'string' ? { error: reply.error } : {}),
          json: () => JSON.parse(replyText),
        });
      }
    }
    await sleep(40);
  }
}
const tools = Object.freeze({ call });
const scriptConsole = Object.freeze({ log, info: log, warn: log, error: log, debug: log });
let outcome;
try {
  const { default: run } = await import(pathToFileURL(dir + '/script.mjs').href);
  const value = await run(tools, scriptConsole);
  outcome = { status: 'done', value: value === undefined ? null : value };
} catch (error) {
  outcome = { status: 'error', message: String(error && error.stack ? error.stack : error).slice(0, 4000) };
}
let text;
try {
  text = JSON.stringify({ ...outcome, logs: logText });
} catch {
  text = JSON.stringify({ status: 'error', message: 'The script returned a value that cannot be turned into JSON.', logs: logText });
}
await writeFile(dir + '/result.json', text);
process.exit(0);
`;

export function codeModeScriptModule(code: string): string {
  return `export default async function run(tools, console) {\n${code}\n}\n`;
}

/** The runner's directory, outside the workspace so its files are never attached to the reply. */
export function codeModeRunDirectory(runId: string): string {
  return `/tmp/agi-tool-script-${runId.replace(/[^A-Za-z0-9-]/g, '').slice(0, 64) || 'run'}`;
}

/** An emptied environment: nothing the sandbox process was started with reaches the script. */
export function codeModeRunnerCommand(dir: string, wallMs: number): string {
  return `env -i PATH="$PATH" HOME=/tmp node ${dir}/runner.mjs ${dir} ${Math.ceil(wallMs) + 5_000}`;
}

export interface CodeModeToolReply {
  ok: boolean;
  text?: string;
  error?: string;
  /** The call never ran: the gate, the turn or a cap refused it. */
  refused?: boolean;
  /** The result carries content a third party wrote. */
  untrustedContent?: boolean;
}

export interface CodeModeCallRecord {
  name: string;
  status: 'completed' | 'failed' | 'refused';
  elapsedMs: number;
}

export type CodeModeExecutor = Pick<
  E2BExecutor,
  'writeFile' | 'runCommand' | 'listFiles' | 'readFileBounded'
>;

export interface RunToolScriptInput {
  executor: CodeModeExecutor;
  code: string;
  runId: string;
  /** `signal` aborts when the script stops, so a call still running is cut short. */
  callTool: (
    call: { seq: number; name: string; args: Record<string, unknown> },
    signal: AbortSignal,
  ) => Promise<CodeModeToolReply>;
  signal?: AbortSignal;
  limits?: Partial<CodeModeLimits>;
  now?: () => number;
}

export interface RunToolScriptResult {
  content: string;
  isError: boolean;
  calls: CodeModeCallRecord[];
  untrustedContent: boolean;
  /** The sandbox could not run the script at all. */
  unavailable?: true;
}

interface ParsedRequest {
  seq: number;
  name: string;
  args: Record<string, unknown>;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** A request file is written by code the model chose: every field is checked here. */
export function parseCodeModeRequest(
  text: string,
  expectedSeq: number,
  limits: Pick<CodeModeLimits, 'maxArgsChars'>,
): ParsedRequest | { problem: string; seq: number } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { problem: 'The call request was not valid JSON.', seq: expectedSeq };
  }
  if (!isPlainRecord(raw) || raw['id'] !== expectedSeq) {
    return { problem: 'The call request was malformed.', seq: expectedSeq };
  }
  const name = raw['name'];
  if (typeof name !== 'string' || !TOOL_NAME_PATTERN.test(name)) {
    return { problem: 'The call named no valid tool.', seq: expectedSeq };
  }
  const args = raw['args'] ?? {};
  if (!isPlainRecord(args)) {
    return { problem: `The arguments for ${name} must be an object.`, seq: expectedSeq };
  }
  const argsChars = JSON.stringify(args).length;
  if (argsChars > limits.maxArgsChars) {
    return {
      problem: `The arguments for ${name} are ${argsChars} characters, over the ${limits.maxArgsChars}-character limit.`,
      seq: expectedSeq,
    };
  }
  return { seq: expectedSeq, name, args };
}

function boundedText(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n[cut at ${max} characters]`;
}

function describeCalls(calls: readonly CodeModeCallRecord[]): string {
  const ran = calls.filter((call) => call.status !== 'refused').length;
  const refused = calls.length - ran;
  const noun = calls.length === 1 ? 'tool call' : 'tool calls';
  return `${calls.length} ${noun} (${ran} ran, ${refused} refused)`;
}

function returnedText(value: unknown): string {
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2) ?? 'null';
}

export async function runToolScript(input: RunToolScriptInput): Promise<RunToolScriptResult> {
  const limits: CodeModeLimits = { ...CODE_MODE_LIMITS, ...input.limits };
  const now = input.now ?? Date.now;
  const calls: CodeModeCallRecord[] = [];
  let untrustedContent = false;
  const fail = (
    content: string,
    extra: Partial<RunToolScriptResult> = {},
  ): RunToolScriptResult => ({
    content,
    isError: true,
    calls,
    untrustedContent,
    ...extra,
  });

  if (input.code.trim().length === 0) return fail('The script is empty.');
  if (input.code.length > limits.maxCodeChars) {
    return fail(
      `The script is ${input.code.length} characters, over the ${limits.maxCodeChars}-character limit.`,
    );
  }
  const { executor } = input;
  if (!executor.runCommand || !executor.listFiles || !executor.readFileBounded) {
    return fail('Tool scripts cannot run in this sandbox.', { unavailable: true });
  }
  const runCommand = executor.runCommand.bind(executor);
  const listFiles = executor.listFiles.bind(executor);
  const readFileBounded = executor.readFileBounded.bind(executor);

  // A stop that came before the run is honoured: nothing is written or started.
  if (input.signal?.aborted) return fail('The script was stopped before it started.');
  const dir = codeModeRunDirectory(input.runId);
  for (const [name, content] of [
    ['runner.mjs', CODE_MODE_RUNNER_SOURCE],
    ['script.mjs', codeModeScriptModule(input.code)],
  ] as const) {
    const written = await executor.writeFile({ path: `${dir}/${name}`, content });
    if (!written.ok)
      return fail('The script could not be placed in the sandbox.', { unavailable: true });
  }

  const startedAt = now();
  const stop = new AbortController();
  // Set by whichever stop comes first; read once the run has ended.
  let stopReason: 'time' | 'stopped' | 'flood' | null = null;
  const onOuterAbort = () => {
    stopReason ??= 'stopped';
    stop.abort();
  };
  input.signal?.addEventListener('abort', onOuterAbort, { once: true });
  // Aborted while the files were written: the listener above never fires.
  if (input.signal?.aborted) onOuterAbort();
  let finished: Awaited<ReturnType<NonNullable<E2BExecutor['runCommand']>>> | null = null;
  const run = runCommand({
    command: codeModeRunnerCommand(dir, limits.wallMs),
    timeoutMs: limits.wallMs + 5_000,
    signal: stop.signal,
  }).then((result) => {
    finished = result;
  });

  const seen = new Set<number>();
  const waiting: ParsedRequest[] = [];
  const inFlight = new Set<Promise<void>>();
  // The wall clock stops the run on its own, so a read or a call that hangs
  // cannot hold the host past the limit: each takes `stop.signal`.
  const wallTimer = setTimeout(() => {
    stopReason ??= 'time';
    stop.abort();
  }, limits.wallMs);
  // A failure of the host itself (not a refused or failed call) ends the run
  // and is raised to the loop once the sandbox is cleaned up.
  let hostFailure: { error: unknown } | null = null;

  const reply = async (seq: number, body: CodeModeToolReply): Promise<void> => {
    // Nothing is written once the run has stopped: the directory is going away.
    if (stop.signal.aborted) return;
    const text = boundedText(body.text ?? '', limits.maxReplyChars);
    await executor.writeFile({
      path: `${dir}/in/${seq}.json`,
      content: JSON.stringify({
        ok: body.ok,
        text,
        ...(body.error === undefined ? {} : { error: boundedText(body.error, 4_000) }),
      }),
    });
  };
  const start = (request: ParsedRequest): void => {
    const begun = now();
    const task = (async () => {
      let outcome: CodeModeToolReply;
      try {
        outcome = await input.callTool(request, stop.signal);
      } catch (error) {
        hostFailure ??= { error };
        stop.abort();
        outcome = { ok: false, error: `${request.name} failed before it returned a result.` };
      }
      // A connector's reply, failed ones included, is outside content; only the
      // host's own refusal is not.
      if (!outcome.refused && (outcome.untrustedContent === true || !outcome.ok)) {
        untrustedContent = true;
      }
      calls.push({
        name: request.name,
        status: outcome.refused ? 'refused' : outcome.ok ? 'completed' : 'failed',
        elapsedMs: Math.max(0, now() - begun),
      });
      await reply(request.seq, outcome);
    })().finally(() => {
      inFlight.delete(task);
      const next = waiting.shift();
      if (next && stopReason === null) start(next);
    });
    inFlight.add(task);
  };

  let pollMs = POLL_FIRST_MS;
  let accepted = 0;
  while (finished === null) {
    if (stop.signal.aborted) {
      stopReason ??= 'stopped';
      break;
    }
    if (now() - startedAt >= limits.wallMs) {
      stopReason = 'time';
      stop.abort();
      break;
    }
    const entries = (await listFiles(`${dir}/out`)) ?? [];
    const fresh = entries
      .map((entry) => REQUEST_FILE.exec(entry.name)?.[1])
      .filter((seq): seq is string => seq !== undefined)
      .map(Number)
      .filter((seq) => !seen.has(seq))
      .sort((a, b) => a - b);
    if (seen.size + fresh.length > limits.maxCalls * REQUEST_FLOOD_FACTOR) {
      stopReason = 'flood';
      stop.abort();
      break;
    }
    const sizes = new Map(entries.map((entry) => [entry.name, entry.byteSize]));
    for (const seq of fresh) {
      seen.add(seq);
      if ((sizes.get(`${seq}.json`) ?? 0) > limits.maxArgsChars + REQUEST_ENVELOPE_BYTES) {
        calls.push({ name: 'unknown', status: 'refused', elapsedMs: 0 });
        await reply(seq, {
          ok: false,
          refused: true,
          error: `The call request is over the ${limits.maxArgsChars}-character argument limit.`,
        });
        continue;
      }
      const read = await readFileBounded(`${dir}/out/${seq}.json`, {
        maxBytes: limits.maxArgsChars + REQUEST_ENVELOPE_BYTES,
        signal: stop.signal,
      });
      if (!read.ok && read.reason === 'stopped') break;
      const parsed = read.ok
        ? parseCodeModeRequest(Buffer.from(read.bytes).toString('utf8'), seq, limits)
        : {
            seq,
            problem:
              read.reason === 'too_large'
                ? `The call request is over the ${limits.maxArgsChars}-character argument limit.`
                : 'The call request was not a readable file.',
          };
      if ('problem' in parsed) {
        calls.push({ name: 'unknown', status: 'refused', elapsedMs: 0 });
        await reply(seq, { ok: false, error: parsed.problem, refused: true });
        continue;
      }
      if (accepted >= limits.maxCalls) {
        calls.push({ name: parsed.name, status: 'refused', elapsedMs: 0 });
        await reply(seq, {
          ok: false,
          refused: true,
          error: `The script reached its limit of ${limits.maxCalls} tool calls; ${parsed.name} was not run.`,
        });
        continue;
      }
      accepted += 1;
      if (inFlight.size < limits.maxParallel) start(parsed);
      else waiting.push(parsed);
    }
    pollMs = fresh.length > 0 ? POLL_FIRST_MS : Math.min(POLL_IDLE_MS, pollMs * 2);
    await Promise.race([run, new Promise((resolve) => setTimeout(resolve, pollMs))]);
  }
  clearTimeout(wallTimer);
  input.signal?.removeEventListener('abort', onOuterAbort);
  waiting.length = 0;
  // Ended either way: running calls are cut short and write no reply.
  stop.abort();
  // Calls still running were told to stop; their results are no longer read.
  await Promise.race([
    Promise.allSettled([...inFlight]),
    new Promise((resolve) => setTimeout(resolve, STOP_GRACE_MS)),
  ]);
  await Promise.race([
    run.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, STOP_GRACE_MS)),
  ]);

  const cleanUp = () =>
    runCommand({
      // The bracket keeps the pattern from matching this command's own shell.
      command: `pkill -f '[/]${dir.slice(1)}/runner.mjs' ; rm -rf ${dir}`,
      timeoutMs: 15_000,
    }).catch(() => undefined);

  if (hostFailure) {
    await cleanUp();
    throw (hostFailure as { error: unknown }).error;
  }
  if (stopReason === 'flood') {
    await cleanUp();
    return fail(
      `The script wrote more call requests than its limit of ${limits.maxCalls} calls allows, so it was stopped.`,
    );
  }
  if (stopReason === 'time') {
    await cleanUp();
    return fail(
      `The script was stopped after ${limits.wallMs / 1000} seconds, its time limit, having made ${describeCalls(calls)}. ` +
        'Split the work or call fewer tools.',
    );
  }
  if (stopReason === 'stopped') {
    await cleanUp();
    return fail('The script was stopped before it finished.');
  }

  const resultRead = await readFileBounded(`${dir}/result.json`, {
    maxBytes: MAX_RESULT_FILE_BYTES,
    signal: AbortSignal.any(
      [input.signal, AbortSignal.timeout(RESULT_READ_MS)].filter(
        (signal): signal is AbortSignal => signal !== undefined,
      ),
    ),
  });
  await cleanUp();
  if (!resultRead.ok && resultRead.reason === 'too_large') {
    return fail(
      `The script returned more than ${MAX_RESULT_FILE_BYTES} bytes, over the ${limits.maxResultChars}-character limit. ` +
        'Return only what you need, such as a summary or the matching items.',
    );
  }
  const resultBytes = resultRead.ok ? resultRead.bytes : null;
  if (!resultBytes) {
    const ended = finished as { stderr?: string; error?: string } | null;
    const detail = redactSandboxVendor(boundedText(ended?.stderr || ended?.error || '', 2_000));
    return fail(
      `The script runner did not finish${detail ? `: ${detail}` : '.'}`,
      calls.length === 0 ? { unavailable: true } : {},
    );
  }
  let outcome: unknown;
  try {
    outcome = JSON.parse(Buffer.from(resultBytes).toString('utf8'));
  } catch {
    return fail('The script runner wrote an unreadable result.');
  }
  if (!isPlainRecord(outcome)) return fail('The script runner wrote an unreadable result.');
  const logs = typeof outcome['logs'] === 'string' ? outcome['logs'].slice(0, MAX_LOG_CHARS) : '';
  const logBlock = logs.trim() ? `\nConsole output:\n${logs.trimEnd()}` : '';
  if (outcome['status'] !== 'done') {
    const message =
      typeof outcome['message'] === 'string' ? outcome['message'] : 'The script failed.';
    return fail(
      `The script threw after ${describeCalls(calls)}:\n${redactSandboxVendor(boundedText(message, 4_000))}${logBlock}`,
    );
  }
  const returned = returnedText(outcome['value']);
  const total = returned.length + logBlock.length;
  if (total > limits.maxResultChars) {
    return fail(
      `The script returned ${total} characters, over the ${limits.maxResultChars}-character limit, ` +
        `after ${describeCalls(calls)}. Return only what you need, such as a summary or the matching items.`,
    );
  }
  return {
    content: `Script finished after ${describeCalls(calls)}. Returned:\n${returned}${logBlock}`,
    isError: false,
    calls,
    untrustedContent,
  };
}
