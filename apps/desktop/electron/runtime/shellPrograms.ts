import { execFile, execFileSync, type ChildProcess } from 'node:child_process';
import { lstatSync, promises as fs } from 'node:fs';
import path from 'node:path';

/** A folder as it was made. Its name alone could lead to another place by now. */
interface KnownFolder {
  path: string;
  device: string;
  inode: string;
}

/** What tells the sandbox of a run from every other one. */
export interface ScratchRecord {
  /** The one folder of its kind that this sandbox may write to. */
  own: KnownFolder;
  /** The folder that is in, and an empty one beside it: no run may write to either. */
  around: string;
  closed: KnownFolder;
}

/** Everything that is ever in a sandbox can be told by it, also after the app that made it is gone. */
interface Sandboxed {
  readonly scratch: ScratchRecord | null;
}

export interface ProgramOwner extends Sandboxed {
  readonly child: ChildProcess;
  readonly startedAtMs: number;
  /** When its end was known here, for a run whose child leads a process group of its own. */
  readonly group: { endedAtMs: number | null } | null;
  /** The programs of this run seen so far: when each pid was started. */
  readonly seen: Map<number, string>;
}

export interface FoundPrograms {
  of: (run: ProgramOwner) => number[];
  /**
   * False when it is not known what is in the sandboxes, or when one of those
   * has ended since and may have handed over to another. Nothing found then
   * proves nothing.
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
  /** Has ended and waits for its parent to ask how, so it is no program any more. */
  ended: boolean;
}

const PS = '/bin/ps';
const PGREP = '/usr/bin/pgrep';
const OSASCRIPT = '/usr/bin/osascript';
const LOOKUP_OPTIONS = {
  encoding: 'utf8',
  env: { LC_ALL: 'C', TZ: 'UTC' },
  maxBuffer: 64 * 1024 * 1024,
  killSignal: 'SIGKILL',
} as const;
const LOOKUP_LIMIT_MS = 2_000;

/** Numbers and times only: nothing in it grows with what a command writes about itself. */
const LIST_ARGS = ['-ax', '-o', 'pid=,ppid=,pgid=,uid=,stat=,tty=,lstart='];
const LISTED =
  /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d+)\s*$/u;

/**
 * Names the programs in the sandboxes of runs, and kills them if asked to. A
 * program never leaves the sandbox it was started in, whatever it does to its
 * name, its environment or its session, and no other program is ever in it. The
 * sandbox of a run may write to its own scratch folder and not to the folder
 * around that, nor to a closed one beside it. One that may write to more is another
 * sandbox, or none.
 *
 * When anything is unclear it names nothing. The names of the folders are followed
 * wherever they lead, so they have to be the folders that were made, each time.
 * The look itself and the app have to be free to write to all of them, or the
 * answers mean something else. A program that has ended is denied everything, so
 * the first question is asked again after the others. It never names itself, the app or the first program
 * of the system, and it kills nothing when more turns up than a command leaves.
 *
 * It lists the programs itself and looks until several looks in a row show
 * nothing new, because one that hands over to a copy of itself again and again
 * is gone before an answer about it has come back here.
 *
 * `sandbox_check` takes the path as a variable argument. Those are passed on the
 * stack on Apple silicon and in the next register on Intel, so it is given twice.
 */
const SANDBOX_SCRIPT = `
ObjC.import('Foundation');
ObjC.bindFunction('kill', ['int', ['int', 'int']]);
ObjC.bindFunction('getpid', ['int', []]);
ObjC.bindFunction('getppid', ['int', []]);
ObjC.bindFunction('getuid', ['int', []]);
ObjC.bindFunction('usleep', ['int', ['int']]);
ObjC.bindFunction('proc_listallpids', ['int', ['void *', 'int']]);
ObjC.bindFunction('sandbox_check', ['int',
  ['int', 'char *', 'int', 'char *', 'long', 'long', 'long', 'long', 'char *']]);
const PATH_WITHOUT_REPORT = 1 | 0x40000000;
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const SIZE = 4 * 32768;
const buffer = $.NSMutableData.dataWithLength(SIZE);
function listPids() {
  const count = $.proc_listallpids(buffer.mutableBytes, SIZE);
  if (count <= 0) throw new Error('no list');
  const used = buffer.subdataWithRange($.NSMakeRange(0, 4 * count));
  const text = ObjC.unwrap(used.base64EncodedStringWithOptions(0));
  const bytes = [];
  for (let at = 0; at < text.length; at += 4) {
    const [a, b, c, d] = [0, 1, 2, 3].map((next) => Math.max(0, DIGITS.indexOf(text[at + next])));
    bytes.push((a << 2) | (b >> 4), ((b & 15) << 4) | (c >> 2), ((c & 3) << 6) | d);
  }
  return Array.from({ length: count }, (_, at) =>
    bytes[4 * at] | (bytes[4 * at + 1] << 8) | (bytes[4 * at + 2] << 16));
}
function isSame({ path, device, inode }) {
  const found = $.NSFileManager.defaultManager.attributesOfItemAtPathError(path, null);
  if (found.isNil()) return false;
  const is = (key, value) => String(ObjC.unwrap(found.objectForKey(key).description)) === value;
  return is('NSFileType', 'NSFileTypeDirectory') && is('NSFileSystemNumber', device) &&
    is('NSFileSystemFileNumber', inode) && is('NSFileOwnerAccountID', String($.getuid()));
}
const isThere = ({ own, closed }) => isSame(own) && isSame(closed);
const ALLOWED = 0;
const DENIED = 1;
const write = (pid, path) =>
  $.sandbox_check(pid, 'file-write-data', PATH_WITHOUT_REPORT, path, 0, 0, 0, 0, path);
const isIn = (pid, { own, around, closed }) => write(pid, own.path) === ALLOWED &&
  write(pid, around) === DENIED && write(pid, closed.path) === DENIED &&
  write(pid, own.path) === ALLOWED;
function run(argv) {
  const { folders, kill, forMs, limit } = JSON.parse(argv[0]);
  const free = [$.getpid(), $.getppid()];
  const known = new Set(free);
  const found = folders.map((folder) =>
    isThere(folder) && free.every((pid) => [folder.own.path, folder.around, folder.closed.path]
      .every((path) => write(pid, path) === ALLOWED)) ? [] : null);
  const tooMany = folders.map(() => null);
  const until = Date.now() + forMs;
  for (let quiet = 0; quiet < 4 && Date.now() < until; quiet += 1) {
    const fresh = folders.map(() => []);
    for (const pid of listPids()) {
      if (pid <= 1 || known.has(pid)) continue;
      known.add(pid);
      const at = folders.findIndex((folder, index) => found[index] && isIn(pid, folder));
      if (at >= 0) fresh[at].push(pid);
    }
    fresh.forEach((pids, at) => {
      if (pids.length === 0) return;
      if (!isThere(folders[at])) {
        found[at] = null;
        return;
      }
      found[at].push(...pids);
      if (!kill) return;
      if (found[at].length > limit) {
        tooMany[at] = found[at].length;
        found[at] = null;
        return;
      }
      for (const pid of pids) $.kill(pid, 9);
      quiet = -1;
    });
    $.usleep(2000);
  }
  return JSON.stringify(found.map((pids, at) => pids && isThere(folders[at]) ? pids : tooMany[at]));
}`;
const SANDBOX_LOOK_MS = 1_000;
/** More than this many programs known by their sandbox alone is taken for a wrong answer. */
const SANDBOX_ONLY_LIMIT = 64;

function parsePrograms(stdout: string): ListedProgram[] {
  return stdout.split('\n').flatMap((line) => {
    const [, pid, parent, group, user, state, terminal, started] = LISTED.exec(line) ?? [];
    if (!pid || !state || !terminal || !started) return [];
    return {
      pid: Number(pid),
      parent: Number(parent),
      group: Number(group),
      user: Number(user),
      leadsSession: state.includes('s'),
      terminal: terminal.startsWith('?') ? null : terminal,
      started,
      ended: state.startsWith('Z'),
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
 * group, is in the run's own sandbox, was seen as the run's own before and
 * started at that same time, or was started by one of these.
 *
 * A group keeps its number from new programs for as long as it has a member, so
 * after the child has ended it is still the child's if the member is older than
 * that end.
 */
function attribute(
  run: ProgramOwner,
  listed: readonly ListedProgram[],
  sandboxed: ReadonlySet<number>,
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
      sandboxed.has(program.pid),
  );
  while (next.length > 0) {
    for (const { pid, started } of next) found.set(pid, started);
    next = listed.filter(({ pid, parent }) => found.has(parent) && !found.has(pid));
  }
  return found;
}

/** What a lookup asks the system for, and what it answered: null when it did not. */
type Lookup<T> = Generator<{ file: string; args: string[] }, T, string | null>;

function lookAtFolder(folder: string): KnownFolder | null {
  try {
    const stat = lstatSync(folder, { bigint: true });
    if (!stat.isDirectory() || Number(stat.uid) !== process.getuid?.()) return null;
    return { path: folder, device: String(stat.dev), inode: String(stat.ino) };
  } catch {
    return null;
  }
}

function isKnownFolder(value: unknown): value is KnownFolder {
  if (typeof value !== 'object' || value === null) return false;
  const { path: name, device, inode } = value as Partial<Record<keyof KnownFolder, unknown>>;
  return typeof name === 'string' && typeof device === 'string' && typeof inode === 'string';
}

/** For a record that was read back from the disk. */
export function isScratchRecord(value: unknown): value is ScratchRecord {
  if (typeof value !== 'object' || value === null) return false;
  const { own, around, closed } = value as Partial<Record<keyof ScratchRecord, unknown>>;
  return isKnownFolder(own) && typeof around === 'string' && isKnownFolder(closed);
}

function isThere({ own, closed }: ScratchRecord): boolean {
  return [own, closed].every((folder) => {
    const now = lookAtFolder(folder.path);
    return now !== null && now.device === folder.device && now.inode === folder.inode;
  });
}

const SCRATCH_PREFIX = 'agi-shell-scratch-';

/** A private folder for one run, which its sandbox may write to. */
export async function createScratchFolder(around: string): Promise<string> {
  return fs.mkdtemp(path.join(around, SCRATCH_PREFIX));
}

/** Notes which folder a scratch folder is, as soon as it is made, and makes the closed one. */
export async function recordScratch(scratch: string): Promise<ScratchRecord> {
  const around = path.dirname(scratch);
  // Named like the scratch folders, so a rule for all of those covers it as well.
  const beside = await createScratchFolder(around);
  const own = lookAtFolder(scratch);
  const closed = lookAtFolder(beside);
  if (own && closed) return { own, around, closed };
  await fs.rm(beside, { recursive: true, force: true });
  throw new Error('The scratch folder of a command is not there.');
}

/** Asks for the programs in the sandbox of each run, which `kill` ends at once. */
function sandboxQuestion(runs: readonly Sandboxed[], kill: boolean, forMs: number) {
  const folders = runs.map(({ scratch }) => scratch);
  const asked = JSON.stringify({ folders, kill, forMs, limit: SANDBOX_ONLY_LIMIT });
  return { file: OSASCRIPT, args: ['-l', 'JavaScript', '-e', SANDBOX_SCRIPT, asked] };
}

function withSandbox(runs: readonly ProgramOwner[]): ProgramOwner[] {
  return runs.filter(({ scratch }) => scratch !== null);
}

const toldOfTooMany = new WeakSet<ScratchRecord>();

function isTooMany({ scratch }: Sandboxed, count: number): boolean {
  if (count <= SANDBOX_ONLY_LIMIT) return false;
  if (scratch && !toldOfTooMany.has(scratch)) {
    toldOfTooMany.add(scratch);
    console.warn(
      `[shell] ${count} programs seemed to be in the sandbox of one command; none was taken.`,
    );
  }
  return true;
}

/** What was answered about each run. One whose answer is not known is left out. */
function parseSandboxes<Run extends Sandboxed>(
  stdout: string | null,
  runs: readonly Run[],
): Map<Run, number[]> {
  const known = new Map<Run, number[]>();
  try {
    const found: unknown = JSON.parse(stdout ?? '');
    if (!Array.isArray(found) || found.length !== runs.length) return known;
    runs.forEach((run, index) => {
      const pids: unknown = found[index];
      if (typeof pids === 'number') isTooMany(run, pids);
      if (Array.isArray(pids) && pids.every(Number.isInteger)) known.set(run, pids as number[]);
    });
  } catch {
    known.clear();
  }
  return known;
}

function* lookUp(
  runs: readonly ProgramOwner[],
  inSandbox: readonly ProgramOwner[],
): Lookup<FoundPrograms | null> {
  const asked = inSandbox.filter(({ scratch }) => scratch !== null && isThere(scratch));
  const sandboxes =
    asked.length === 0
      ? new Map<ProgramOwner, number[]>()
      : parseSandboxes(yield sandboxQuestion(asked, false, SANDBOX_LOOK_MS), asked);
  const stdout = yield { file: PS, args: LIST_ARGS };
  const all = stdout === null ? [] : parsePrograms(stdout);
  if (all.length === 0) return null;
  const listed = all.filter(({ ended }) => !ended);
  const pids = new Set(all.map(({ pid }) => pid));
  const programs = new Map<ProgramOwner, number[]>();
  let certain = inSandbox.every((run) => sandboxes.has(run));
  for (const run of runs) {
    const sandboxed = sandboxes.get(run) ?? [];
    let found = attribute(run, listed, new Set());
    const onlyThere = sandboxed.filter((pid) => !found.has(pid));
    if (isTooMany(run, onlyThere.length)) certain = false;
    else if (onlyThere.length > 0) found = attribute(run, listed, new Set(sandboxed));
    if (!sandboxed.every((pid) => pids.has(pid))) certain = false;
    for (const [pid, started] of found) run.seen.set(pid, started);
    programs.set(run, [...found.keys()]);
  }
  return { of: (run) => programs.get(run) ?? [], certain };
}

/** `until` is when the app has to go on, whether the system has answered or not. */
function answerNow(file: string, args: readonly string[], until: number): string | null {
  const timeout = Math.min(LOOKUP_LIMIT_MS, until - Date.now());
  if (timeout <= 0) return null;
  try {
    return execFileSync(file, args, {
      ...LOOKUP_OPTIONS,
      timeout,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (error) {
    // Asked for the children of a program without any, `pgrep` prints nothing and exits 1.
    return (error as { status?: unknown }).status === 1 ? '' : null;
  }
}

function answer(file: string, args: readonly string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(file, args, { ...LOOKUP_OPTIONS, timeout: LOOKUP_LIMIT_MS }, (error, stdout) =>
      resolve(error && error.code !== 1 ? null : stdout),
    );
  });
}

/** The programs of each run, or null when the system did not say. Null is not "none". */
export async function findPrograms(runs: readonly ProgramOwner[]): Promise<FoundPrograms | null> {
  const lookup = lookUp(runs, withSandbox(runs));
  let step = lookup.next();
  while (!step.done) step = lookup.next(await answer(step.value.file, step.value.args));
  return step.value;
}

/**
 * As `findPrograms`, but without a look into the sandboxes, which costs more than
 * the rest together. `killSandboxedNow` empties those by itself.
 */
export function findProgramsNow(
  runs: readonly ProgramOwner[],
  until: number,
): FoundPrograms | null {
  const lookup = lookUp(runs, []);
  let step = lookup.next();
  while (!step.done) step = lookup.next(answerNow(step.value.file, step.value.args, until));
  return step.value;
}

/** For runs whose programs are known by their sandbox alone. */
async function lookIntoSandboxes(runs: readonly Sandboxed[]): Promise<Map<Sandboxed, number[]>> {
  const asked = runs.filter(({ scratch }) => scratch !== null && isThere(scratch));
  if (asked.length === 0) return new Map();
  const { file, args } = sandboxQuestion(asked, false, SANDBOX_LOOK_MS);
  const known = parseSandboxes(await answer(file, args), asked);
  for (const [run, pids] of known) if (isTooMany(run, pids.length)) known.delete(run);
  return known;
}

/** The name the system gave a program when it was started, cut to 16 characters by the system. */
const NAMES_ARGS = ['-o', 'pid=,ucomm=', '-p'];
const NAMED = /^\s*(\d+)\s+(\S.*?)\s*$/u;

async function namesOf(pids: readonly number[]): Promise<Map<number, string>> {
  if (pids.length === 0) return new Map();
  const listed = (await answer(PS, [...NAMES_ARGS, pids.join(',')])) ?? '';
  return new Map(
    listed.split('\n').flatMap((line): [number, string][] => {
      const [, pid, name] = NAMED.exec(line) ?? [];
      return pid && name ? [[Number(pid), name]] : [];
    }),
  );
}

/**
 * The names of the programs that commands of an app which is gone left running,
 * for each of `scratches`: none when the last has ended, null when that is not
 * known. Its sandbox is the only thing such a command can be told by. It is
 * looked into before and after the names are asked for, so a name is never that
 * of another program which was given the pid meanwhile.
 */
export async function findLeftPrograms(
  scratches: readonly ScratchRecord[],
): Promise<(string[] | null)[]> {
  const runs = scratches.map((scratch): Sandboxed => ({ scratch }));
  const before = await lookIntoSandboxes(runs);
  const names = await namesOf([...before.values()].flat());
  const after = await lookIntoSandboxes(runs);
  return runs.map((run) => {
    const first = before.get(run);
    const second = after.get(run);
    if (!first || !second) return null;
    if (first.length === 0 && second.length === 0) return [];
    const both = second.filter((pid) => first.includes(pid));
    const found = both.flatMap((pid) => names.get(pid) ?? []);
    return found.length === 0 ? null : [...new Set(found)];
  });
}

/** Kills every program in the sandboxes of these runs, also what is started meanwhile. */
export async function killSandboxed(runs: readonly ProgramOwner[]): Promise<void> {
  const asked = runs.filter(({ scratch }) => scratch !== null && isThere(scratch));
  if (asked.length === 0) return;
  const { file, args } = sandboxQuestion(asked, true, SANDBOX_LOOK_MS);
  parseSandboxes(await answer(file, args), asked);
}

/** False when it is not known that they are empty now. */
export function killSandboxedNow(runs: readonly ProgramOwner[], until: number): boolean {
  const inSandbox = withSandbox(runs);
  const asked = inSandbox.filter(({ scratch }) => scratch !== null && isThere(scratch));
  if (asked.length === 0) return inSandbox.length === 0;
  const forMs = Math.min(SANDBOX_LOOK_MS, (until - Date.now()) / 2);
  const { file, args } = sandboxQuestion(asked, true, forMs);
  const known = parseSandboxes(answerNow(file, args, until), asked);
  return inSandbox.every((run) => known.has(run));
}

/** The child of a run and what is still below it, for when the system does not list programs. */
export function childTreeNow(child: ChildProcess, until: number): number[] {
  if (child.pid === undefined || hasEnded(child)) return [];
  const found = [child.pid];
  let frontier = found;
  while (frontier.length > 0) {
    const listed = answerNow(PGREP, ['-P', frontier.join(',')], until) ?? '';
    frontier = listed
      .split('\n')
      .map((line) => Number.parseInt(line, 10))
      .filter((pid) => pid > 0 && !found.includes(pid));
    found.push(...frontier);
  }
  return found;
}
