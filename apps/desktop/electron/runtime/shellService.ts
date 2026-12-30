import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promises as fs, type Stats } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BACKGROUND_SHELL_COLUMNS,
  BACKGROUND_SHELL_FIRST_OUTPUT_MS,
  BACKGROUND_SHELL_READ_SETTLE_MS,
  BACKGROUND_SHELL_ROWS,
  MAX_SHELL_COMMAND_LENGTH,
  MAX_SHELL_INPUT_LENGTH,
  MAX_SHELL_OUTPUT_BYTES,
  SHELL_TIMEOUT_DEFAULT_MS,
  SHELL_TIMEOUT_MAX_MS,
  ShellCommandRefused,
  evaluateShellPolicy,
  findControlCharacter,
  findLocalPreviewUrl,
  parseCommandLine,
  type ShellPolicy,
  type ShellPolicyVerdict,
  type BackgroundCommandRun,
  type BackgroundShellOutput,
  type ShellRunResult,
  type WorkspaceRoot,
} from '@agiworkforce/local-runtime-contract';
import { PathRefused, resolveWithinRoot } from './pathGuard';
import {
  NOTHING_NAMED,
  filesNamedByCommand,
  keepBeforeCommand,
  settleCommandVersions,
  type NamedFiles,
} from './commandVersions';
import { AccountLeft } from './deviceStepRuns';
import { commandRecord, isLeftCommand, traceCommand } from './leftCommands';
import { forgetWork, noteWork, type CommandTrace } from './workRecord';
import {
  childTreeNow,
  createScratchFolder,
  findPrograms,
  findProgramsNow,
  hasEnded,
  killSandboxed,
  killSandboxedNow,
  recordScratch,
  type ProgramOwner,
  type ScratchRecord,
} from './shellPrograms';
import {
  findExecutable,
  hostConfigPaths,
  seatbeltEnvironment,
  nestedCheckoutPins,
  planSandboxedSpawn,
  sandboxProtectedPaths,
  ancestorDirectories,
  sandboxUnreadablePaths,
  seatbeltGitCaseDenials,
  seatbeltGitReadPaths,
  seatbeltToolchainRoots,
  homeToolchainFolders,
  toolchainMetadataPaths,
  hostUserGitConfigPaths,
  type SandboxNetwork,
  type ShellSandbox,
} from './shellSandbox';

export interface ShellStreamChunk {
  runId: string;
  stream: 'stdout' | 'stderr';
  chunk: string;
}

export interface ShellApprovalRequest {
  verdict: ShellPolicyVerdict;
  command: string;
  cwd: string;
  sandboxed: boolean;
  /** What of the files it may change is copied first, for the question to say. */
  named: NamedFiles;
}

/**
 * What the user chose in the approval. `allowNetwork` lifts the sandbox's
 * network block for this one run and is false unless they ticked it.
 */
export interface ShellApprovalAnswer {
  approved: boolean;
  allowNetwork: boolean;
}

export interface RunShellCommandInput {
  /**
   * Chosen by the caller, because a run has to be cancellable and followable
   * before it finishes, and a value returned with the result arrives too late
   * for both.
   */
  runId: string;
  root: WorkspaceRoot;
  relativePath: string;
  command: string;
  timeoutMs?: number;
  policy: ShellPolicy;
  /**
   * May still be resolving: the run is claimed before it is awaited, so a stop
   * that arrives while it resolves is remembered rather than lost.
   */
  sandbox: ShellSandbox | Promise<ShellSandbox>;
  /**
   * Host paths the sandbox keeps read-only even when the approved folder
   * contains them, and never lets a command read, such as the app's own
   * sign-in, grants and settings.
   */
  protectedPaths?: readonly string[];
  /**
   * Asked once per run for anything the policy does not already allow, and for
   * every run when no sandbox is available, allow-listed or not. A run that
   * was not asked about keeps the network blocked.
   */
  approve: (request: ShellApprovalRequest) => Promise<ShellApprovalAnswer>;
  emit: (chunk: ShellStreamChunk) => void;
  /**
   * Set by the server once the turn carries untrusted content. It asks even
   * for an allow-listed program: the folder grant was given before anything
   * in this turn could have steered the command.
   */
  review?: string;
}

const KILL_GRACE_MS = 2_000;

interface StartedCommand extends ProgramOwner {
  child: ChildProcessWithoutNullStreams;
  command: string;
  program: string;
  rootId: string;
  rootName: string;
  terminal: boolean;
  unread: string[];
  unreadBytes: number;
  truncated: boolean;
  exited: boolean;
  exitCode: number | null;
  scratchDirectory: string | null;
  /** Where the earlier versions of the files it names are held until it has ended. */
  earlierVersions: string | null;
  previewTail: string;
  previewUrl: string | null;
  stopping: boolean;
  /** Looks at once whether anything of the run is left. */
  lookAgain: () => void;
  /** The account it ran for is gone, so nothing it says is passed on or kept. */
  disowned: boolean;
  /** The id it is recorded by, for an app that comes after a crash of this one. */
  recordedAs: string;
  /** Resolves once the last of its programs has ended. */
  ended: Promise<void>;
  markEnded: () => void;
}

/** Every command that has a program left, in the lists below or not yet. */
const started = new Set<StartedCommand>();
/** Those whose answer is still waited for. */
const running = new Map<string, StartedCommand>();
/** Those that were kept running, and what is left of those that have answered. */
const background = new Map<string, StartedCommand>();

const PREVIEW_TAIL_CHARS = 4_096;

const LEFT_BEHIND_CHECK_MS = 5_000;
const STOPPING_CHECK_MS = 100;
/** One lookup can fall between the end of a program and the start of the one it hands over to. */
const EMPTY_LOOKUPS_NEEDED = 2;
/** What has not ended by then does not end by being killed. It stays listed. */
const KILL_LIMIT_MS = 30_000;
const QUIT_LIMIT_MS = 2_000;
/** How often the sandboxes are emptied while quitting when the system does not do it at once. */
const SANDBOX_SWEEPS = 2;
const CHILD_TREE_LIMIT_MS = 500;
/** A command that has ended is not listed for ever because the system does not tell of sandboxes. */
const UNCERTAIN_LIMIT_MS = 3_000;
/** Time for a program that had to be killed to be gone. */
const STOPPED_SETTLE_MS = 1_000;

/**
 * Leads the session of the run's terminal until the last program in it has
 * ended. While its leader lives a session keeps its terminal to itself, so a
 * program that its launcher left behind can still be told by it. The hangup is
 * the one the end of a terminal's first program sends; what ignores it goes on,
 * and the run with it.
 */
const TERMINAL_SESSION = [
  `/bin/stty rows ${BACKGROUND_SHELL_ROWS} cols ${BACKGROUND_SHELL_COLUMNS} 2>/dev/null`,
  'trap : INT QUIT',
  // The shell says how a program was ended, which is not the program's own output.
  'exec 3>&2 2>/dev/null',
  '"$@" 2>&3 3>&-',
  'code=$?',
  'exec 3>&-',
  'trap : HUP; kill -HUP 0; trap - HUP',
  'terminal=$(/usr/bin/tty)',
  'pause=1',
  'only_leader() { while read -r pid parent; do [ "$pid" = $$ ] || [ "$parent" = $$ ] || return 1; done; }',
  'until /bin/ps -o pid=,ppid= -t "${terminal#/dev/}" | only_leader; do /bin/sleep $pause; pause=5; done',
  'exit $code',
].join('\n');
const TERMINAL_FEED =
  'exec /usr/bin/script -q /dev/null /bin/sh -c "$0" agi-terminal "$@" < <(exec /bin/cat 2>/dev/null)';

export interface ShellInputApprovalRequest {
  program: string;
  input: string;
}

let announceRuns: () => void = () => undefined;

/** `onChange` hears of every change to what `listShellRuns` lists. */
export function configureShellRuns(onChange: () => void): void {
  announceRuns = onChange;
}

export function listShellRuns(): BackgroundCommandRun[] {
  const listed = (
    runId: string,
    run: StartedCommand,
    kept: boolean,
    previewUrl: string | null,
  ): BackgroundCommandRun => ({
    runId,
    command: run.command,
    rootId: run.rootId,
    rootName: run.rootName,
    startedAtMs: run.startedAtMs,
    background: kept,
    ...(previewUrl ? { previewUrl } : {}),
  });
  const shown = (runs: Map<string, StartedCommand>) =>
    [...runs].filter(([, run]) => !run.exited && !run.disowned);
  return [
    ...shown(running).map(([runId, run]) => listed(runId, run, false, null)),
    ...shown(background).map(([runId, run]) => listed(runId, run, true, run.previewUrl)),
  ];
}

/**
 * Every run from the moment it is asked for, not from the moment its program
 * starts. Path checks, the approval and the sandbox plan are all awaited
 * first, and a run that existed nowhere during them could be asked for twice
 * under one id, leaving the first program untracked, and could not be
 * cancelled or stopped with its folder until it had already started.
 */
const claims = new Map<string, RunClaim>();
const CANCELLED_BEFORE_START = 'That command was cancelled before it started.';

/**
 * The PATH a login shell would have.
 *
 * An app launched from Finder inherits `/usr/bin:/bin:/usr/sbin:/sbin` and
 * nothing else, so every tool installed by Homebrew, mise, nvm or cargo is
 * missing and the user sees "command not found" for a program that plainly
 * exists in their terminal. The login shell is asked once for its PATH and the
 * answer is cached; the command itself still runs with no shell at all.
 */
let cachedLoginPath: string | null | undefined;

function loginPath(): Promise<string | null> {
  if (cachedLoginPath !== undefined) return Promise.resolve(cachedLoginPath);
  if (process.platform === 'win32') {
    cachedLoginPath = null;
    return Promise.resolve(null);
  }
  const shell = process.env['SHELL'] ?? '/bin/zsh';
  return new Promise((resolve) => {
    execFile(
      shell,
      ['-ilc', 'command -p printf %s "$PATH"'],
      { timeout: 5_000, windowsHide: true },
      (error, stdout) => {
        const value = error ? null : stdout.trim();
        cachedLoginPath = value && value.includes('/') ? value : null;
        resolve(cachedLoginPath);
      },
    );
  });
}

/**
 * Starts from `INHERITED_ENV_ALLOWLIST` in `crates/agiworkforce-mcp/src/transport/stdio.rs`
 * and adds what a developer's own commands need that an MCP server does not:
 * the SSH agent for git over ssh, the proxy a corporate network requires, and
 * the locations toolchain managers point compilers and interpreters at.
 * An allowlist rather than a denylist, because the parent environment carries
 * loader injection, runtime hooks and whatever credentials the user exported,
 * and a command approved to run in a folder was not approved to inherit them.
 */
export const INHERITED_ENV_ALLOWLIST: readonly string[] = [
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'TMPDIR',
  'TERM',
  'SHELL',
  'XDG_RUNTIME_DIR',
  'SSH_AUTH_SOCK',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'NO_PROXY',
  'ALL_PROXY',
  'http_proxy',
  'https_proxy',
  'no_proxy',
  'all_proxy',
  'SDKROOT',
  'DEVELOPER_DIR',
  'JAVA_HOME',
  'GOPATH',
  'GOROOT',
  'CARGO_HOME',
  'RUSTUP_HOME',
  'VIRTUAL_ENV',
  'CONDA_PREFIX',
  'NVM_DIR',
  'PYENV_ROOT',
  'PNPM_HOME',
  'BUN_INSTALL',
  'VOLTA_HOME',
];

/**
 * Windows programs fail to start, or cannot find their own profile, without
 * these, and none of them carries a secret or a loader hook.
 */
const WINDOWS_INHERITED_ENV_ALLOWLIST: readonly string[] = [
  'SystemRoot',
  'SystemDrive',
  'windir',
  'ComSpec',
  'PATHEXT',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'USERNAME',
  'APPDATA',
  'LOCALAPPDATA',
  'ProgramData',
  'ProgramFiles',
  'ProgramFiles(x86)',
];

const WITHHELD_ENV_PREFIXES: readonly string[] = ['DYLD_', 'LD_', 'ELECTRON_'];

const WITHHELD_ENV_NAMES: readonly string[] = ['NODE_OPTIONS'];

const WITHHELD_ENV_FRAGMENTS: readonly string[] = ['KEY', 'SECRET', 'TOKEN'];

/**
 * Applied after the allowlist, so a name added to it later still cannot carry
 * a loader hook or a credential into a command.
 */
export function isWithheldVariable(name: string): boolean {
  const upper = name.toUpperCase();
  return (
    WITHHELD_ENV_PREFIXES.some((prefix) => upper.startsWith(prefix)) ||
    WITHHELD_ENV_NAMES.includes(upper) ||
    WITHHELD_ENV_FRAGMENTS.some((fragment) => upper.includes(fragment))
  );
}

export function childEnvironment(
  pathValue: string | null,
  parent: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): NodeJS.ProcessEnv {
  const allowed = new Set(
    (platform === 'win32'
      ? [...INHERITED_ENV_ALLOWLIST, ...WINDOWS_INHERITED_ENV_ALLOWLIST]
      : INHERITED_ENV_ALLOWLIST
    ).map((name) => (platform === 'win32' ? name.toUpperCase() : name)),
  );
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(parent)) {
    if (value === undefined) continue;
    const name = platform === 'win32' ? key.toUpperCase() : key;
    if (!allowed.has(name) && !name.startsWith('LC_')) continue;
    if (isWithheldVariable(key)) continue;
    env[key] = value;
  }
  if (pathValue) env['PATH'] = pathValue;
  return env;
}

function boundedTimeout(requested: number | undefined): number {
  if (typeof requested !== 'number' || !Number.isFinite(requested) || requested <= 0) {
    return SHELL_TIMEOUT_DEFAULT_MS;
  }
  return Math.min(Math.round(requested), SHELL_TIMEOUT_MAX_MS);
}

async function resolveWorkingDirectory(
  root: WorkspaceRoot,
  relativePath: string,
): Promise<{ absolute: string; relative: string }> {
  const resolved = await resolveWithinRoot(root, relativePath);
  const stat = await fs.stat(resolved.absolute);
  if (!stat.isDirectory()) {
    throw new PathRefused('outside-workspace', 'A command runs in a folder, not in a file.');
  }
  return { absolute: resolved.absolute, relative: resolved.relative };
}

function missingProgram(program: string): ShellCommandRefused {
  return new ShellCommandRefused(
    'unparseable',
    `${program} was not found on this Mac. Install it, or run the command from a folder where it exists.`,
  );
}

function isWithin(child: string, parent: string): boolean {
  return (
    child === parent || child.startsWith(parent.endsWith(path.sep) ? parent : parent + path.sep)
  );
}

/**
 * The approved folder's path, refused when it no longer resolves to the folder
 * that was approved. `root.path` is the realpath recorded at approval, and the
 * sandbox grants whatever the path resolves to now, so a root a command
 * renamed away and replaced with a link to the home folder would otherwise
 * hand that folder to the next run.
 */
export async function pinnedRootPath(
  root: WorkspaceRoot,
  home: string = os.homedir(),
): Promise<string> {
  const changed = () =>
    new ShellCommandRefused(
      'sandbox-unavailable',
      `This folder changed since it was approved: ${root.path}. Choose it again to run commands in it.`,
    );
  let resolved: string;
  try {
    if ((await fs.lstat(root.path)).isSymbolicLink()) throw changed();
    resolved = await fs.realpath(root.path);
  } catch (error) {
    if (error instanceof ShellCommandRefused) throw error;
    throw changed();
  }
  const homes = [home, await fs.realpath(home).catch(() => home)];
  if (
    resolved !== root.path ||
    resolved === path.parse(resolved).root ||
    homes.some((value) => isWithin(value, resolved))
  ) {
    throw changed();
  }
  return resolved;
}

/**
 * A per-user temp folder no other account can enter: the system temp folder
 * when it is already private, as macOS makes it, otherwise a 0700 folder of
 * this user's inside it.
 */
async function privateTempParent(): Promise<string> {
  const uid = process.getuid?.() ?? -1;
  const isPrivate = (stat: Stats) =>
    stat.isDirectory() && stat.uid === uid && (stat.mode & 0o077) === 0;
  const system = await fs.realpath(os.tmpdir());
  if (isPrivate(await fs.lstat(system))) return system;
  const own = path.join(system, `agi-shell-${uid}`);
  await fs.mkdir(own, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error;
  });
  if (!isPrivate(await fs.lstat(own))) {
    throw new ShellCommandRefused(
      'sandbox-unavailable',
      `The sandbox needs a private temporary folder, and ${own} is not one.`,
    );
  }
  return own;
}

async function createScratch(): Promise<string> {
  const scratch = await createScratchFolder(await privateTempParent());
  const stat = await fs.lstat(scratch);
  if (!stat.isDirectory() || (stat.mode & 0o777) !== 0o700) {
    removeScratch(scratch);
    throw new ShellCommandRefused(
      'sandbox-unavailable',
      'The sandbox could not make a private temporary folder for this command.',
    );
  }
  return scratch;
}

function removeScratch(directory: string | null, record: ScratchRecord | null = null): void {
  for (const folder of [directory, record?.closed.path]) {
    if (folder) fs.rm(folder, { recursive: true, force: true }).catch(() => undefined);
  }
}

function taskkill(child: ChildProcessWithoutNullStreams): void {
  const windows = process.env['SystemRoot'] ?? 'C:\\Windows';
  execFile(
    path.win32.join(windows, 'System32', 'taskkill.exe'),
    ['/PID', String(child.pid), '/T', '/F'],
    { windowsHide: true },
    () => undefined,
  );
}

function signalRun(
  { child }: StartedCommand,
  programs: readonly number[],
  signal: NodeJS.Signals,
): void {
  for (const pid of [...programs].reverse()) signalProcessGroup(pid, signal);
  if (hasEnded(child)) return;
  // Windows has no groups to signal; `taskkill /T /F` walks the tree instead.
  if (process.platform === 'win32') taskkill(child);
  else child.kill(signal);
}

export function cancelShellRun(runId: string): boolean {
  const run = background.get(runId) ?? running.get(runId);
  if (run) {
    void stopPrograms(run);
    return true;
  }
  const claim = claims.get(runId);
  if (!claim) return false;
  claim.cancelled = true;
  return true;
}

/**
 * The app is quitting and nothing awaited or timed runs after this, so every
 * program is found and killed outright before the call returns.
 */
export function cancelAllShellRuns(): void {
  for (const claim of claims.values()) claim.cancelled = true;
  const live = [...started];
  for (const run of live) {
    run.stopping = true;
    run.lookAgain();
  }
  if (process.platform === 'win32') {
    for (const run of live) signalRun(run, [], 'SIGKILL');
    return;
  }
  const until = Date.now() + QUIT_LIMIT_MS;
  // Leaves time for what the list did not say when the system is slow to give it.
  const listUntil = () => Date.now() + (until - Date.now()) / 2;
  let empty = 0;
  let sweeps = SANDBOX_SWEEPS;
  while (live.length > 0 && (empty < EMPTY_LOOKUPS_NEEDED || sweeps > 0) && Date.now() < until) {
    const found = findProgramsNow(live, listUntil());
    for (const run of live) {
      signalRun(run, found?.of(run) ?? childTreeNow(run.child, until), 'SIGKILL');
    }
    empty = found && live.every((run) => found.of(run).length === 0) ? empty + 1 : 0;
    if (sweeps > 0) sweeps = killSandboxedNow(live, until) ? 0 : sweeps - 1;
  }
}

/**
 * Ends every command, asked for or running, because the account it is for is no
 * longer the app's. The next account neither sees what they say nor finds them
 * at work in a folder of this computer.
 */
export function endShellRunsOfAccount(): void {
  for (const claim of claims.values()) {
    claim.cancelled = true;
    claim.disowned = true;
  }
  for (const run of started) {
    run.disowned = true;
    run.unread = [];
    void stopPrograms(run);
  }
  for (const [runId, run] of background) if (run.exited) background.delete(runId);
  announceRuns();
}

export function activeShellRunCount(): number {
  return listShellRuns().length;
}

/** The commands asked for in one approved folder that have not finished, started or not. */
export function shellRunsIn(rootId: string): string[] {
  const claimed = [...claims].filter(([, claim]) => claim.rootId === rootId);
  const kept = [...background].filter(([, run]) => run.rootId === rootId && !run.exited);
  return [...new Set([...claimed, ...kept].map(([runId]) => runId))];
}

/**
 * Runs one command inside an approved workspace folder.
 *
 * There is no shell: the command line is split into argv here and spawned
 * directly, so a semicolon is an argument rather than a second command and the
 * program named in the approval prompt is the only program that starts.
 */
interface PreparedCommand {
  command: string;
  verdict: ShellPolicyVerdict;
  program: string;
  cwd: { absolute: string; relative: string };
  env: NodeJS.ProcessEnv;
  spawnCommand: string;
  spawnArgs: string[];
  scratchDirectory: string | null;
  scratch: ScratchRecord | null;
  earlierVersions: string | null;
  sandboxed: boolean;
  trace: CommandTrace;
}

interface RunClaim {
  readonly rootId: string;
  cancelled: boolean;
  disowned: boolean;
}

function claimRun(input: RunShellCommandInput): RunClaim {
  if (claims.has(input.runId) || background.has(input.runId)) {
    throw new ShellCommandRefused('not-listed', 'That command is already running.');
  }
  const claim: RunClaim = { rootId: input.root.id, cancelled: false, disowned: false };
  claims.set(input.runId, claim);
  return claim;
}

function cancelledBeforeStart(claim: RunClaim): Error {
  return claim.disowned
    ? new AccountLeft({ started: false })
    : new ShellCommandRefused('not-listed', CANCELLED_BEFORE_START);
}

/** What the app keeps of a command from the moment its program runs. */
function trackCommand(
  input: RunShellCommandInput,
  prepared: PreparedCommand,
  child: ChildProcessWithoutNullStreams,
  terminal: boolean,
): StartedCommand {
  const group: ProgramOwner['group'] =
    terminal || process.platform === 'win32' ? null : { endedAtMs: null };
  let markEnded: () => void = () => undefined;
  const ended = new Promise<void>((resolve) => {
    markEnded = resolve;
  });
  const run: StartedCommand = {
    child,
    command: prepared.command,
    program: prepared.verdict.program,
    rootId: input.root.id,
    rootName: input.root.name,
    startedAtMs: Date.now(),
    terminal,
    unread: [],
    unreadBytes: 0,
    truncated: false,
    exited: false,
    exitCode: null,
    scratchDirectory: prepared.scratchDirectory,
    earlierVersions: prepared.earlierVersions,
    scratch: prepared.scratch,
    previewTail: '',
    previewUrl: null,
    group,
    seen: new Map(),
    stopping: false,
    lookAgain: () => undefined,
    disowned: false,
    recordedAs: commandRecord(input.runId),
    ended,
    markEnded,
  };
  if (group) {
    child.once('exit', () => {
      group.endedAtMs = Date.now();
    });
  }
  started.add(run);
  return run;
}

function forgetCommand(run: StartedCommand): void {
  run.exited = true;
  started.delete(run);
  removeScratch(run.scratchDirectory, run.scratch);
  void settleCommandVersions(run.earlierVersions);
  forgetWork(run.recordedAs);
  run.markEnded();
  announceRuns();
}

/**
 * A command that has answered may have left programs behind. They are listed and
 * can be stopped like a command that was kept running, until the last has ended.
 */
async function keepWhatIsLeft(runId: string, run: StartedCommand): Promise<void> {
  let listedAs: string | null = null;
  announceRuns();
  await nothingLeftOf(run, () => {
    if (listedAs !== null) return;
    listedAs = background.has(runId) || claims.has(runId) ? randomUUID() : runId;
    background.set(listedAs, run);
    announceRuns();
  });
  if (listedAs !== null) background.delete(listedAs);
  forgetCommand(run);
}

async function folderEntry(file: string): Promise<string | null> {
  try {
    return path.join(await fs.realpath(path.dirname(file)), path.basename(file));
  } catch {
    return null;
  }
}

/**
 * An allowed name covers the file PATH finds for it and no other. A command
 * that names its program by a path is that program only when the path is the
 * same entry of the same folder. A link to it from elsewhere starts it another
 * way, as a virtual environment's interpreter does, so it is asked about like
 * any other file of that name. What starts is the file PATH found, as for the
 * bare name, never a path a command in the folder could have swapped since.
 */
async function allowedProgramOnPath(
  name: string,
  program: string,
  cwd: string,
): Promise<string | null> {
  const found = await findExecutable(name, childEnvironment(await loginPath())['PATH'], cwd);
  if (found === null) return null;
  const [named, listed] = await Promise.all([
    folderEntry(path.resolve(cwd, program)),
    folderEntry(found),
  ]);
  return named !== null && named === listed ? found : null;
}

async function prepareShellCommand(
  input: RunShellCommandInput,
  terminal: boolean,
  claim: RunClaim,
): Promise<PreparedCommand> {
  const command = input.command.trim();
  if (command.length === 0 || command.length > MAX_SHELL_COMMAND_LENGTH) {
    throw new ShellCommandRefused('too-long', 'That command is empty or too long to run.');
  }

  const control = findControlCharacter(command);
  if (control) {
    throw new ShellCommandRefused(
      'control-characters',
      `Local commands run without a shell, so "${control}" cannot be used. Run one program at a time; pipes, redirects and variables are not available here.`,
    );
  }

  const argv = parseCommandLine(command);
  if (!argv) {
    throw new ShellCommandRefused(
      'unparseable',
      'That command has an unclosed quote, so it could not be read.',
    );
  }

  const verdict = evaluateShellPolicy(input.policy, command);
  if (verdict.decision === 'deny') {
    throw new ShellCommandRefused(
      verdict.reason,
      verdict.message ?? `${verdict.program} is not allowed to run here.`,
    );
  }

  const sandbox = await input.sandbox;
  if (claim.cancelled) throw cancelledBeforeStart(claim);
  const sandboxed = sandbox.backend !== 'none';
  const project = sandboxed ? await pinnedRootPath(input.root) : null;
  const cwd = await resolveWorkingDirectory(input.root, input.relativePath);
  const [program, ...args] = argv as [string, ...string[]];
  const named = await filesNamedByCommand(args, cwd.absolute, project ?? input.root.path);
  const programOnPath =
    sandboxed && verdict.reason === 'allowed-name-by-path'
      ? await allowedProgramOnPath(verdict.program, program, cwd.absolute)
      : null;
  let network: SandboxNetwork = 'deny';
  if (
    (verdict.decision === 'ask' && programOnPath === null) ||
    !sandboxed ||
    input.review !== undefined
  ) {
    const answer = await input.approve({
      verdict,
      command,
      cwd: cwd.absolute,
      sandboxed,
      named: named ?? NOTHING_NAMED,
    });
    if (answer.approved && answer.allowNetwork) network = 'allow';
    if (!answer.approved) {
      throw sandboxed
        ? new ShellCommandRefused('not-listed', `Running ${verdict.program} was not approved.`)
        : new ShellCommandRefused(
            'sandbox-unavailable',
            `${verdict.program} did not run. This computer has no sandbox for local commands, and running it without one was not approved.`,
          );
    }
  }

  const env = childEnvironment(await loginPath());

  let spawnCommand = program;
  let spawnArgs = args;
  let scratchDirectory: string | null = null;
  let scratch: ScratchRecord | null = null;
  if (sandbox.backend !== 'none' && project !== null) {
    const executable = programOnPath ?? (await findExecutable(program, env['PATH'], cwd.absolute));
    if (!executable) throw missingProgram(program);
    scratchDirectory = await createScratch();
    env['TMPDIR'] = scratchDirectory;
    try {
      scratch = await recordScratch(scratchDirectory);
      const writableRoots = [project, scratchDirectory];
      const gitConfig = await hostUserGitConfigPaths(env);
      const hostPaths = [...hostConfigPaths(), ...(input.protectedPaths ?? [])];
      const unreadablePaths =
        sandbox.backend === 'seatbelt' ? await sandboxUnreadablePaths({ hostPaths }) : [];
      const gitReads =
        sandbox.backend === 'seatbelt'
          ? await seatbeltGitReadPaths(writableRoots, gitConfig, unreadablePaths)
          : [];
      const toolchains =
        sandbox.backend === 'seatbelt'
          ? [
              ...(await seatbeltToolchainRoots(env['PATH'], executable)),
              ...(await homeToolchainFolders(env)),
            ]
          : [];
      if (sandbox.backend === 'seatbelt') {
        Object.assign(env, await seatbeltEnvironment(scratchDirectory, env));
      }
      const planned = planSandboxedSpawn({
        sandbox,
        program: executable,
        args,
        writableRoots,
        protectedPaths: await sandboxProtectedPaths({
          project,
          writableRoots,
          gitConfigPaths: gitConfig,
          hostPaths,
        }),
        pinnedFolders:
          sandbox.backend === 'seatbelt' ? await nestedCheckoutPins(writableRoots) : [],
        unreadablePaths,
        readableRoots: [...toolchains, ...gitReads],
        metadataPaths: [
          ...ancestorDirectories([...writableRoots, ...gitReads]),
          ...toolchainMetadataPaths(toolchains, env['PATH'], executable),
        ],
        gitCaseDenials:
          sandbox.backend === 'seatbelt' ? await seatbeltGitCaseDenials(writableRoots) : [],
        network,
        developerDirNamed: env['DEVELOPER_DIR'] !== undefined,
        terminal,
      });
      spawnCommand = planned.command;
      spawnArgs = planned.args;
    } catch (error) {
      removeScratch(scratchDirectory, scratch);
      throw error;
    }
  }
  const trace = await traceCommand(scratch);
  let earlierVersions: string | null = null;
  try {
    earlierVersions = await keepBeforeCommand(named);
  } catch {
    removeScratch(scratchDirectory, scratch);
    throw new Error(
      `${verdict.program} did not run, because the files it names could not be copied first.`,
    );
  }
  if (claim.cancelled) {
    removeScratch(scratchDirectory, scratch);
    void settleCommandVersions(earlierVersions);
    throw cancelledBeforeStart(claim);
  }
  return {
    command,
    verdict,
    program,
    cwd,
    env,
    spawnCommand,
    spawnArgs,
    scratchDirectory,
    scratch,
    earlierVersions,
    sandboxed,
    trace,
  };
}

export async function runShellCommand(input: RunShellCommandInput): Promise<ShellRunResult> {
  const claim = claimRun(input);
  try {
    return await runClaimedCommand(input, claim);
  } finally {
    claims.delete(input.runId);
  }
}

async function runClaimedCommand(
  input: RunShellCommandInput,
  claim: RunClaim,
): Promise<ShellRunResult> {
  const prepared = await prepareShellCommand(input, false, claim);
  const {
    command,
    verdict,
    program,
    cwd,
    env,
    spawnCommand,
    spawnArgs,
    scratchDirectory,
    sandboxed,
  } = prepared;
  const timeoutMs = boundedTimeout(input.timeoutMs);
  const runId = input.runId;
  const startedAtMs = Date.now();

  return new Promise<ShellRunResult>((resolve, reject) => {
    let child: ChildProcessWithoutNullStreams;
    noteWork(commandRecord(runId), 'working', prepared.trace);
    try {
      child = spawn(spawnCommand, spawnArgs, {
        cwd: cwd.absolute,
        env,
        shell: false,
        windowsHide: true,
        detached: process.platform !== 'win32',
      });
    } catch (error) {
      forgetWork(commandRecord(runId));
      removeScratch(scratchDirectory, prepared.scratch);
      void settleCommandVersions(prepared.earlierVersions);
      reject(error);
      return;
    }

    const run = trackCommand(input, prepared, child, false);
    running.set(runId, run);
    announceRuns();

    let stdout = '';
    let stderr = '';
    let bytes = 0;
    let truncated = false;
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      cancelShellRun(runId);
    }, timeoutMs);
    timer.unref?.();

    const collect = (stream: 'stdout' | 'stderr') => (data: Buffer) => {
      if (truncated || run.disowned) return;
      bytes += data.byteLength;
      if (bytes > MAX_SHELL_OUTPUT_BYTES) {
        truncated = true;
        cancelShellRun(runId);
        return;
      }
      const text = data.toString('utf8');
      if (stream === 'stdout') stdout += text;
      else stderr += text;
      input.emit({ runId, stream, chunk: text });
    };

    child.stdout.on('data', collect('stdout'));
    child.stderr.on('data', collect('stderr'));

    const finish = (exitCode: number | null, signal: NodeJS.Signals | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      running.delete(runId);
      void keepWhatIsLeft(runId, run);
      if (run.disowned) {
        reject(new AccountLeft({ started: true }));
        return;
      }
      resolve({
        runId,
        command,
        program: verdict.program,
        cwd: cwd.relative,
        exitCode,
        signal,
        stdout,
        stderr,
        truncated,
        timedOut,
        durationMs: Date.now() - startedAtMs,
      });
    };

    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      running.delete(runId);
      void keepWhatIsLeft(runId, run);
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        reject(
          sandboxed
            ? new ShellCommandRefused(
                'sandbox-unavailable',
                'The command sandbox could not be started, so the command did not run.',
              )
            : missingProgram(program),
        );
        return;
      }
      reject(error);
    });

    child.on('close', (code, signal) => finish(code, signal));
  });
}

const ESC = String.fromCharCode(0x1b);
const BEL = String.fromCharCode(0x07);
const CSI_SEQUENCE = new RegExp(`${ESC}\\[[0-?]*[ -/]*[@-~]`, 'g');
const OSC_SEQUENCE = new RegExp(`${ESC}\\][^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)`, 'g');
const OTHER_ESCAPE = new RegExp(`${ESC}[@-Z\\\\-_]`, 'g');

export function terminalText(raw: string): string {
  const stripped = raw
    .replace(OSC_SEQUENCE, '')
    .replace(CSI_SEQUENCE, '')
    .replace(OTHER_ESCAPE, '');
  return stripped
    .split('\n')
    .map((line) => {
      const trimmed = line.endsWith('\r') ? line.slice(0, -1) : line;
      const redrawn = trimmed.slice(trimmed.lastIndexOf('\r') + 1);
      let text = '';
      for (const character of redrawn) {
        if (character === '\b') text = text.slice(0, -1);
        else text += character;
      }
      return text;
    })
    .join('\n');
}

function collectBackground(run: StartedCommand, runId: string, emit: RunShellCommandInput['emit']) {
  return (stream: 'stdout' | 'stderr') => (data: Buffer) => {
    if (run.disowned) return;
    const text = data.toString('utf8');
    run.previewTail = `${run.previewTail}${text}`.slice(-PREVIEW_TAIL_CHARS);
    run.previewUrl = findLocalPreviewUrl(run.previewTail) ?? run.previewUrl;
    run.unread.push(text);
    run.unreadBytes += data.byteLength;
    while (run.unreadBytes > MAX_SHELL_OUTPUT_BYTES && run.unread.length > 1) {
      const dropped = run.unread.shift() ?? '';
      run.unreadBytes -= Buffer.byteLength(dropped, 'utf8');
      run.truncated = true;
    }
    emit({ runId, stream, chunk: text });
  };
}

function settle(run: StartedCommand, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    void run.ended.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function takeOutput(runId: string, run: StartedCommand): BackgroundShellOutput {
  const raw = run.unread.join('');
  run.unread = [];
  run.unreadBytes = 0;
  const truncated = run.truncated;
  run.truncated = false;
  if (run.exited) background.delete(runId);
  return {
    runId,
    command: run.command,
    program: run.program,
    output: terminalText(raw),
    running: !run.exited,
    exitCode: run.exitCode,
    truncated,
    terminal: run.terminal,
  };
}

function signalProcessGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      return;
    }
  }
}

/** Asks the programs of a run to end, and kills what has not ended after the grace period. */
async function stopPrograms(run: StartedCommand): Promise<void> {
  if (run.exited || run.child.pid === undefined) return;
  const underWay = run.stopping;
  run.stopping = true;
  run.lookAgain();
  await signalPrograms(run, 'SIGTERM');
  run.child.stdin.end();
  if (!underWay) void killAfterGrace(run);
}

async function killAfterGrace(run: StartedCommand): Promise<void> {
  await settle(run, KILL_GRACE_MS);
  const until = Date.now() + KILL_LIMIT_MS;
  while (!run.exited && Date.now() < until) {
    await signalPrograms(run, 'SIGKILL');
    await killSandboxed([run]);
    await settle(run, STOPPING_CHECK_MS);
  }
  run.stopping = false;
}

async function signalPrograms(run: StartedCommand, signal: NodeJS.Signals): Promise<void> {
  if (process.platform === 'win32') {
    signalRun(run, [], signal);
    return;
  }
  const found = await findPrograms([run]);
  signalRun(
    run,
    found?.of(run) ?? childTreeNow(run.child, Date.now() + CHILD_TREE_LIMIT_MS),
    signal,
  );
}

/** Resolves once the programs a run left behind when its child ended have ended too. */
async function nothingLeftOf(run: StartedCommand, onLeft?: () => void): Promise<void> {
  if (run.child.pid === undefined || process.platform === 'win32') return;
  let empty = 0;
  let looksWithSome = 0;
  let uncertainSince: number | null = null;
  while (empty < EMPTY_LOOKUPS_NEEDED) {
    const found = await findPrograms([run]);
    const left = found === null || found.of(run).length > 0;
    empty = !left && found.certain ? empty + 1 : 0;
    looksWithSome = left ? looksWithSome + 1 : 0;
    // The last programs of a command may still be ending when its answer is there.
    const stays = looksWithSome > 1;
    if (found && stays) onLeft?.();
    if (empty >= EMPTY_LOOKUPS_NEEDED) return;
    if (left || found.certain) uncertainSince = null;
    else uncertainSince ??= Date.now();
    const uncertainFor = uncertainSince === null ? 0 : Date.now() - uncertainSince;
    if (uncertainFor >= UNCERTAIN_LIMIT_MS && !run.stopping) return;
    await new Promise<void>((resolve) => {
      run.lookAgain = resolve;
      const ended = stays ? LEFT_BEHIND_CHECK_MS : STOPPING_CHECK_MS + uncertainFor / 2;
      setTimeout(resolve, run.stopping ? STOPPING_CHECK_MS : ended).unref?.();
    });
  }
}

const LEFT_BY_A_CRASH =
  'The app closed unexpectedly while that command was running, so it may still be running, and the app can no longer read or stop it. Check whether it still runs before you start it again.';

function requireBackgroundRun(runId: string, rootId: string): StartedCommand {
  const run = background.get(runId);
  if (!run && isLeftCommand(runId)) {
    throw new ShellCommandRefused('not-listed', LEFT_BY_A_CRASH);
  }
  if (!run || run.rootId !== rootId || run.disowned) {
    throw new ShellCommandRefused(
      'not-listed',
      'No command started with that runId is running in this folder.',
    );
  }
  return run;
}

export async function startBackgroundCommand(
  input: RunShellCommandInput,
): Promise<BackgroundShellOutput> {
  const claim = claimRun(input);
  try {
    return await startClaimedBackgroundCommand(input, claim);
  } finally {
    claims.delete(input.runId);
  }
}

async function startClaimedBackgroundCommand(
  input: RunShellCommandInput,
  claim: RunClaim,
): Promise<BackgroundShellOutput> {
  const terminal = process.platform === 'darwin';
  const prepared = await prepareShellCommand(input, terminal, claim);
  const env: NodeJS.ProcessEnv = {
    ...prepared.env,
    TERM: 'xterm-256color',
    PAGER: 'cat',
    GIT_PAGER: 'cat',
    COLUMNS: String(BACKGROUND_SHELL_COLUMNS),
    LINES: String(BACKGROUND_SHELL_ROWS),
  };

  noteWork(commandRecord(input.runId), 'working', prepared.trace);
  let child: ChildProcessWithoutNullStreams;
  try {
    child = terminal
      ? spawn(
          '/bin/bash',
          ['-c', TERMINAL_FEED, TERMINAL_SESSION, prepared.spawnCommand, ...prepared.spawnArgs],
          { cwd: prepared.cwd.absolute, env, shell: false, windowsHide: true },
        )
      : spawn(prepared.spawnCommand, prepared.spawnArgs, {
          cwd: prepared.cwd.absolute,
          env,
          shell: false,
          windowsHide: true,
          detached: process.platform !== 'win32',
        });
  } catch (error) {
    forgetWork(commandRecord(input.runId));
    removeScratch(prepared.scratchDirectory, prepared.scratch);
    void settleCommandVersions(prepared.earlierVersions);
    throw error;
  }
  child.stdin.on('error', () => undefined);

  const run = trackCommand(input, prepared, child, terminal);
  background.set(input.runId, run);
  announceRuns();

  const finish = (code: number | null) => {
    run.exitCode = code;
    run.child.stdin.end();
    if (run.disowned) background.delete(input.runId);
    forgetCommand(run);
  };
  const collect = collectBackground(run, input.runId, input.emit);
  run.child.stdout.on('data', collect('stdout'));
  run.child.stderr.on('data', collect('stderr'));
  run.child.on('error', (error) => {
    run.unread.push(`\n${error.message}\n`);
    void nothingLeftOf(run).then(() => finish(null));
  });
  run.child.on('close', (code) => void nothingLeftOf(run).then(() => finish(code)));

  await settle(run, BACKGROUND_SHELL_FIRST_OUTPUT_MS);
  if (run.disowned) throw new AccountLeft({ started: true });
  return takeOutput(input.runId, run);
}

export async function readBackgroundCommand(
  runId: string,
  rootId: string,
  typed: string | undefined,
  approve: (request: ShellInputApprovalRequest) => Promise<boolean>,
): Promise<BackgroundShellOutput> {
  const run = requireBackgroundRun(runId, rootId);
  if (typed !== undefined && typed !== '') {
    if (hasEnded(run.child)) {
      throw new ShellCommandRefused('not-listed', `${run.program} has already stopped.`);
    }
    if (typed.length > MAX_SHELL_INPUT_LENGTH) {
      throw new ShellCommandRefused('too-long', 'That input is too long to type.');
    }
    if (!(await approve({ program: run.program, input: typed }))) {
      throw new ShellCommandRefused('not-listed', `Typing into ${run.program} was not approved.`);
    }
    await new Promise<void>((resolve) => {
      run.child.stdin.write(typed, () => resolve());
    });
    await settle(run, BACKGROUND_SHELL_READ_SETTLE_MS);
  }
  return takeOutput(runId, run);
}

export async function stopBackgroundCommand(
  runId: string,
  rootId: string,
): Promise<BackgroundShellOutput> {
  const run = requireBackgroundRun(runId, rootId);
  await stopPrograms(run);
  await settle(run, KILL_GRACE_MS + STOPPED_SETTLE_MS);
  return takeOutput(runId, run);
}
