import { execFile, execFileSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const RUN_MARK = 'AGI_LOCAL_COMMAND';

/**
 * A value for the environment of a run, unlike any other. A command can read it
 * and name a file or a folder after it. The two slashes keep that apart from the
 * mark itself, because a path the system gives out never holds two in a row.
 */
export function createRunMark(): string {
  return `//${randomUUID()}`;
}

export function markedEnvironment(mark: string): NodeJS.ProcessEnv {
  return { [RUN_MARK]: mark };
}

export interface ProgramOwner {
  readonly child: ChildProcess;
  readonly startedAtMs: number;
  /** When its end was known here, for a run whose child leads a process group of its own. */
  readonly group: { endedAtMs: number | null } | null;
  readonly mark: string;
  /** The programs of this run seen so far: when each pid was started. */
  readonly seen: Map<number, string>;
}

export interface FoundPrograms {
  of: (run: ProgramOwner) => number[];
  /**
   * False when a program ended or changed while its mark was looked for. It may
   * have handed over to another one, so finding nothing proves nothing then.
   */
  certain: boolean;
}

interface ListedProgram {
  pid: number;
  parent: number;
  group: number;
  user: number;
  leadsSession: boolean;
  terminal: string | null;
  started: string;
}

const PS = '/bin/ps';
const PGREP = '/usr/bin/pgrep';
const LOOKUP_OPTIONS = {
  encoding: 'utf8',
  env: { LC_ALL: 'C', TZ: 'UTC' },
  maxBuffer: 64 * 1024 * 1024,
  timeout: 2_000,
} as const;

/** Numbers and times only: nothing in it grows with what a command writes about itself. */
const LIST_ARGS = ['-ax', '-o', 'pid=,ppid=,pgid=,uid=,stat=,tty=,lstart='];
const LISTED =
  /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d+)\s*$/u;

const TEXT_ARGS = {
  arguments: process.platform === 'darwin' ? '-ww' : 'ww',
  environment: process.platform === 'darwin' ? '-Eww' : 'eww',
};
const TEXT_LINE = /^\s*(\d+)\s+(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d+)\s(.*)$/u;
const TEXTS_AT_ONCE = 64;
/** A command may leave thousands of programs behind; reading them all must not hold the app up. */
const MARK_LOOKUP_LIMIT_MS = 1_500;

function parsePrograms(stdout: string): ListedProgram[] {
  return stdout.split('\n').flatMap((line) => {
    const [, pid, parent, group, user, state, terminal, started] = LISTED.exec(line) ?? [];
    // One that has ended and waits for its parent to ask how is no program any more.
    if (!pid || !state || !terminal || !started || state.startsWith('Z')) return [];
    return {
      pid: Number(pid),
      parent: Number(parent),
      group: Number(group),
      user: Number(user),
      leadsSession: state.includes('s'),
      terminal: terminal.startsWith('?') ? null : terminal,
      started,
    };
  });
}

function startedMs(program: ListedProgram): number {
  return Date.parse(`${program.started} UTC`);
}

/** Until its end is known here, the system gives the pid of a child to no other program. */
export function hasEnded(child: ChildProcess): boolean {
  return child.pid === undefined || child.exitCode !== null || child.signalCode !== null;
}

/**
 * The programs of a run among those listed, the ones whose launcher has ended
 * included. A pid alone proves nothing, because the system gives it out again.
 * A program is the run's own when it is the child this app started, holds the
 * terminal that child's session has to itself, is in the child's own process
 * group, carries the run's mark, was seen as the run's own before and
 * started at that same time, or was started by one of these.
 *
 * A group keeps its number from new programs for as long as it has a member, so
 * after the child has ended it is still the child's if the member is older than
 * that end.
 */
function attribute(
  run: ProgramOwner,
  listed: readonly ListedProgram[],
  marked: ReadonlySet<number>,
): Map<number, string> {
  const alive = !hasEnded(run.child);
  const childPid = run.child.pid;
  const session = alive
    ? listed.find(
        (program) =>
          program.parent === childPid && program.leadsSession && program.terminal !== null,
      )
    : undefined;
  const inOwnGroup = (program: ListedProgram): boolean => {
    if (run.group === null || program.group !== childPid) return false;
    return alive || (run.group.endedAtMs !== null && startedMs(program) <= run.group.endedAtMs);
  };
  const found = new Map<number, string>();
  let next = listed.filter(
    (program) =>
      (alive && program.pid === childPid) ||
      (session !== undefined && program.terminal === session.terminal) ||
      inOwnGroup(program) ||
      run.seen.get(program.pid) === program.started ||
      marked.has(program.pid),
  );
  while (next.length > 0) {
    for (const { pid, started } of next) found.set(pid, started);
    next = listed.filter(({ pid, parent }) => found.has(parent) && !found.has(pid));
  }
  return found;
}

/** What a lookup asks the system for, and what it answered: null when it did not. */
type Lookup<T> = Generator<{ file: string; args: string[] }, T, string | null>;

function parseTexts(stdout: string): Map<string, string> {
  return new Map(
    stdout.split('\n').flatMap((line): [string, string][] => {
      const [, pid, started, text] = TEXT_LINE.exec(line) ?? [];
      return pid && started ? [[`${pid} ${started}`, text ?? '']] : [];
    }),
  );
}

/**
 * The environments of programs. The system shows them only behind the arguments,
 * and anyone's arguments may name anything, so what it shows without them is
 * taken off first. One program with very long arguments must not hide the
 * others, so what is too much at once is asked for in halves.
 */
function* readEnvironments(
  programs: readonly ListedProgram[],
  until: number,
): Lookup<Map<number, string>> {
  const environments = new Map<number, string>();
  if (programs.length === 0 || Date.now() > until) return environments;
  if (programs.length <= TEXTS_AT_ONCE) {
    const ask = (shown: string) => ({
      file: PS,
      args: [shown, '-o', 'pid=,lstart=,command=', '-p', programs.map(({ pid }) => pid).join(',')],
    });
    const withEnvironment = yield ask(TEXT_ARGS.environment);
    const alone = withEnvironment === null ? null : yield ask(TEXT_ARGS.arguments);
    if (withEnvironment !== null && alone !== null) {
      const commands = parseTexts(alone);
      for (const [program, text] of parseTexts(withEnvironment)) {
        const command = commands.get(program);
        if (command === undefined || !text.startsWith(command)) continue;
        environments.set(Number.parseInt(program, 10), text.slice(command.length));
      }
      return environments;
    }
    if (programs.length === 1) return environments;
  }
  const middle = Math.ceil(programs.length / 2);
  for (const half of [programs.slice(0, middle), programs.slice(middle)]) {
    for (const [pid, environment] of yield* readEnvironments(half, until)) {
      environments.set(pid, environment);
    }
  }
  return environments;
}

/** Those that lost their launcher and have no terminal, so only a mark can tell whose they are. */
function strangers(
  runs: readonly ProgramOwner[],
  listed: readonly ListedProgram[],
  known: ReadonlySet<number>,
): ListedProgram[] {
  const user = process.getuid?.();
  const earliest = Math.min(...runs.map(({ startedAtMs }) => startedAtMs)) - 1_000;
  return listed.filter(
    (program) =>
      !known.has(program.pid) &&
      program.user === user &&
      program.terminal === null &&
      // Linux may hand such a program to a manager of the user's session instead.
      (process.platform !== 'darwin' || program.parent === 1) &&
      startedMs(program) >= earliest,
  );
}

function* lookUp(runs: readonly ProgramOwner[]): Lookup<FoundPrograms | null> {
  const stdout = yield { file: PS, args: LIST_ARGS };
  const listed = stdout === null ? [] : parsePrograms(stdout);
  if (listed.length === 0) return null;
  const none = new Set<number>();
  const own = new Set(runs.flatMap((run) => [...attribute(run, listed, none).keys()]));
  const unknown = strangers(runs, listed, own);
  const environments = yield* readEnvironments(unknown, Date.now() + MARK_LOOKUP_LIMIT_MS);
  const programs = new Map(
    runs.map((run): [ProgramOwner, number[]] => {
      const entry = ` ${RUN_MARK}=${run.mark} `;
      const marked = [...environments].filter(([, text]) => `${text} `.includes(entry));
      const found = attribute(run, listed, new Set(marked.map(([pid]) => pid)));
      for (const [pid, started] of found) run.seen.set(pid, started);
      return [run, [...found.keys()]];
    }),
  );
  return {
    of: (run) => programs.get(run) ?? [],
    certain: unknown.every(({ pid }) => environments.has(pid)),
  };
}

function answerNow(file: string, args: readonly string[]): string | null {
  try {
    return execFileSync(file, args, { ...LOOKUP_OPTIONS, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    // Asked for programs that have all ended, both tools print nothing and exit 1.
    return (error as { status?: unknown }).status === 1 ? '' : null;
  }
}

function answer(file: string, args: readonly string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(file, args, LOOKUP_OPTIONS, (error, stdout) =>
      resolve(error && error.code !== 1 ? null : stdout),
    );
  });
}

/** The programs of each run, or null when the system did not say. Null is not "none". */
export async function findPrograms(runs: readonly ProgramOwner[]): Promise<FoundPrograms | null> {
  const lookup = lookUp(runs);
  let step = lookup.next();
  while (!step.done) step = lookup.next(await answer(step.value.file, step.value.args));
  return step.value;
}

export function findProgramsNow(runs: readonly ProgramOwner[]): FoundPrograms | null {
  const lookup = lookUp(runs);
  let step = lookup.next();
  while (!step.done) step = lookup.next(answerNow(step.value.file, step.value.args));
  return step.value;
}

/** The child of a run and what is still below it, for when the system does not list programs. */
export function childTreeNow(child: ChildProcess): number[] {
  if (child.pid === undefined || hasEnded(child)) return [];
  const found = [child.pid];
  let frontier = found;
  while (frontier.length > 0) {
    const listed = answerNow(PGREP, ['-P', frontier.join(',')]) ?? '';
    frontier = listed
      .split('\n')
      .map((line) => Number.parseInt(line, 10))
      .filter((pid) => pid > 0 && !found.includes(pid));
    found.push(...frontier);
  }
  return found;
}
