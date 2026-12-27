import { execFile, execFileSync, type ChildProcess } from 'node:child_process';

export const RUN_MARK = 'AGI_LOCAL_COMMAND';

export interface ListedProgram {
  pid: number;
  parent: number;
  leadsSession: boolean;
  terminal: string | null;
  started: string;
  /** Its command line and, where the system shows it, its environment. */
  text: string;
}

const PS = '/bin/ps';
const PS_ARGS = [
  process.platform === 'darwin' ? '-axEww' : 'axeww',
  '-o',
  'pid=,ppid=,stat=,tty=,lstart=,command=',
];
const PS_OPTIONS = {
  encoding: 'utf8',
  env: { LC_ALL: 'C', TZ: 'UTC' },
  maxBuffer: 64 * 1024 * 1024,
  timeout: 2_000,
} as const;
const PS_LINE = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d+)\s(.*)$/u;

function parsePrograms(stdout: string): ListedProgram[] {
  return stdout.split('\n').flatMap((line) => {
    const [, pid, parent, state, terminal, started, text] = PS_LINE.exec(line) ?? [];
    // One that has ended and waits for its parent to ask how is no program any more.
    if (!pid || !parent || !state || !terminal || !started || state.startsWith('Z')) return [];
    return {
      pid: Number(pid),
      parent: Number(parent),
      leadsSession: state.includes('s'),
      terminal: terminal.startsWith('?') ? null : terminal,
      started,
      text: text ?? '',
    };
  });
}

/**
 * Every program of this computer, or null when the system did not say. Windows
 * ends the whole tree in `signalProcessTree`, so there is nothing to look up.
 */
export function listPrograms(): Promise<ListedProgram[] | null> {
  if (process.platform === 'win32') return Promise.resolve([]);
  return new Promise((resolve) => {
    execFile(PS, PS_ARGS, PS_OPTIONS, (error, stdout) =>
      resolve(error ? null : parsePrograms(stdout)),
    );
  });
}

export function listProgramsNow(): ListedProgram[] {
  if (process.platform === 'win32') return [];
  try {
    return parsePrograms(
      execFileSync(PS, PS_ARGS, {
        ...PS_OPTIONS,
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    );
  } catch {
    return [];
  }
}

/** Until its end is known here, the system gives the pid of a child to no other program. */
export function hasEnded(child: ChildProcess): boolean {
  return child.pid === undefined || child.exitCode !== null || child.signalCode !== null;
}

export interface ProgramOwner {
  readonly child: ChildProcess;
  /** In the environment of every program of this run, and of no other. */
  readonly mark: string;
  /** The programs of this run seen so far: when each pid was started. */
  readonly seen: Map<number, string>;
}

/**
 * The programs of a run among those listed, the ones whose launcher has ended
 * included. A pid alone proves nothing, because the system gives it out again.
 * A program is the run's own when it is the child this app started, holds the
 * terminal that child's session has to itself, carries the run's mark, was seen
 * as the run's own before and started at that same time, or was started by one
 * of these. macOS shows no environment of the programs it ships, so one of
 * those that left the terminal and lost its launcher unseen is not found.
 */
export function programsOf(run: ProgramOwner, listed: readonly ListedProgram[]): number[] {
  const childPid = hasEnded(run.child) ? undefined : run.child.pid;
  const session = listed.find(
    (program) => program.parent === childPid && program.leadsSession && program.terminal !== null,
  );
  const mark = ` ${RUN_MARK}=${run.mark}`;
  const found = new Set<number>();
  let next = listed.filter(
    (program) =>
      program.pid === childPid ||
      (session !== undefined && program.terminal === session.terminal) ||
      run.seen.get(program.pid) === program.started ||
      program.text.includes(mark),
  );
  while (next.length > 0) {
    for (const { pid, started } of next) {
      found.add(pid);
      run.seen.set(pid, started);
    }
    next = listed.filter(({ pid, parent }) => found.has(parent) && !found.has(pid));
  }
  return [...found];
}
