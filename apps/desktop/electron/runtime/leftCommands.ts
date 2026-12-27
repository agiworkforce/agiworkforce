import { execFile } from 'node:child_process';
import type { BackgroundLeftCommand } from '@agiworkforce/local-runtime-contract';
import { findLeftPrograms, type ScratchRecord } from './shellPrograms';
import { forgetWork, traceLeftWork, workLeftByCrash, type CommandTrace } from './workRecord';

/**
 * The commands that were running when the app before this one crashed.
 *
 * This app did not start them, so it can neither read nor stop them. It says
 * that they may still run until it is certain that they do not: their sandbox is
 * empty, or the system was started again since.
 */
const RECORD_PREFIX = 'command:';
const SYSCTL = '/usr/sbin/sysctl';
const LOOKUP_LIMIT_MS = 2_000;
const WATCHED_LOOK_MS = 5_000;
const UNWATCHED_LOOK_MS = 60_000;
/** Someone who asked what runs this long ago may still have the list in front of them. */
const WATCHED_FOR_MS = 5 * 60_000;

/** What the last look found, by record. Without an entry nothing is known yet. */
let programs = new Map<string, string[] | null>();
let announce: () => void = () => undefined;
let timer: NodeJS.Timeout | null = null;
let looking = false;
let askedAtMs = Number.NEGATIVE_INFINITY;
let systemStart: Promise<string | null> | null = null;

/** The id a command is recorded by. */
export function commandRecord(runId: string): string {
  return `${RECORD_PREFIX}${runId}`;
}

/** Tells one start of the system from every other, or null where the system does not say. */
function readSystemStart(): Promise<string | null> {
  systemStart ??= new Promise((resolve) => {
    if (process.platform !== 'darwin') {
      resolve(null);
      return;
    }
    execFile(
      SYSCTL,
      ['-n', 'kern.bootsessionuuid'],
      { encoding: 'utf8', timeout: LOOKUP_LIMIT_MS },
      (error, stdout) => resolve(error ? null : stdout.trim() || null),
    );
  });
  return systemStart;
}

export async function traceCommand(scratch: ScratchRecord | null): Promise<CommandTrace> {
  return { boot: await readSystemStart(), scratch };
}

function commandsLeft(): { id: string; trace: CommandTrace | null }[] {
  return workLeftByCrash().filter(({ id }) => id.startsWith(RECORD_PREFIX));
}

export function isLeftCommand(runId: string): boolean {
  return commandsLeft().some(({ id }) => id === commandRecord(runId));
}

async function findOut(
  left: readonly { id: string; trace: CommandTrace | null }[],
): Promise<Map<string, string[] | null>> {
  const boot = await readSystemStart();
  const found = new Map<string, string[] | null>();
  const sandboxed: { id: string; scratch: ScratchRecord }[] = [];
  for (const { id, trace } of left) {
    if (trace === null && boot !== null) traceLeftWork(id, { boot, scratch: null });
    const restarted = boot !== null && trace !== null && trace.boot !== null && trace.boot !== boot;
    found.set(id, restarted ? [] : null);
    if (!restarted && trace?.scratch) sandboxed.push({ id, scratch: trace.scratch });
  }
  if (sandboxed.length > 0) {
    const answers = await findLeftPrograms(sandboxed.map(({ scratch }) => scratch));
    sandboxed.forEach(({ id }, index) => found.set(id, answers[index] ?? null));
  }
  return found;
}

function schedule(ms: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void look(), ms);
  timer.unref?.();
}

function listed(): BackgroundLeftCommand[] {
  return commandsLeft().map(({ id }) => ({
    id: id.slice(RECORD_PREFIX.length),
    programs: programs.get(id) ?? null,
  }));
}

async function look(): Promise<void> {
  if (looking) return;
  looking = true;
  try {
    const before = JSON.stringify(listed());
    programs = await findOut(commandsLeft());
    for (const [id, names] of programs) if (names?.length === 0) forgetWork(id);
    if (JSON.stringify(listed()) !== before) announce();
  } finally {
    looking = false;
  }
  if (commandsLeft().length === 0) return;
  schedule(Date.now() - askedAtMs < WATCHED_FOR_MS ? WATCHED_LOOK_MS : UNWATCHED_LOOK_MS);
}

/** Looks at once and again while any is left. `onChange` hears of every change to `leftCommands`. */
export function watchLeftCommands(onChange: () => void): void {
  announce = onChange;
  if (commandsLeft().length > 0) schedule(0);
}

export function leftCommands(): BackgroundLeftCommand[] {
  const watched = Date.now() - askedAtMs < WATCHED_FOR_MS;
  askedAtMs = Date.now();
  if (!watched && !looking && commandsLeft().length > 0) schedule(0);
  return listed();
}

/** Those that are known to run, not those that only may. */
export function leftCommandsRunning(): number {
  return listed().filter(({ programs: names }) => names !== null).length;
}

export function resetLeftCommands(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  programs = new Map();
  announce = () => undefined;
  askedAtMs = Number.NEGATIVE_INFINITY;
}
