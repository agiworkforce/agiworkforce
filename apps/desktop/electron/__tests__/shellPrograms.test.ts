import { randomUUID } from 'node:crypto';
import { promises as fs, rmSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceRoot } from '@agiworkforce/local-runtime-contract';
type ChildProcessModule = typeof import('node:child_process');

/** Every process here is a real one. Only the answers of the process list can be taken away. */
const lookups = vi.hoisted(() => ({
  /** The system does not answer, as when it is too busy. */
  fail: false,
  /** The process list never comes, so only its time limit ends the question. */
  hang: false,
  /** How many of the next lists show nothing of a run, as between two of its programs. */
  blind: 0,
  /** The system does not tell which programs are in a sandbox. */
  unread: false,
  /** A sandbox around the program that asks about sandboxes. */
  boxed: null as string | null,
  /** What happens after the app has checked the folder and before the question is asked. */
  justBefore: null as (() => void) | null,
}));

vi.mock('node:child_process', async (importOriginal) => {
  const original = await importOriginal<ChildProcessModule>();
  const change = (file: string, args: readonly string[], stdout: string): string => {
    if (file === '/usr/bin/osascript' && lookups.unread) return '';
    if (file !== '/bin/ps' || !args.includes('-ax') || lookups.blind === 0) return stdout;
    lookups.blind -= 1;
    return stdout.split('\n').slice(0, 1).join('\n');
  };
  type Callback = (error: Error | null, stdout: string) => void;
  const execFile = (file: string, args: string[], options: object, callback: Callback) => {
    if (file === '/bin/ps' && lookups.fail) {
      setImmediate(callback, new Error('the system did not answer'), '');
      return undefined;
    }
    if (file === '/usr/bin/osascript') lookups.justBefore?.();
    const boxed = file === '/usr/bin/osascript' ? lookups.boxed : null;
    const [asked, given] = boxed
      ? ['/usr/bin/sandbox-exec', ['-p', boxed, file, ...args]]
      : [file, args];
    return original.execFile(asked, given, options, (error, stdout) =>
      callback(error, change(file, args, String(stdout))),
    );
  };
  const execFileSync = (file: string, args: string[], options: object) => {
    if (file === '/bin/ps' && lookups.fail) throw new Error('the system did not answer');
    if (file === '/bin/ps' && lookups.hang)
      return original.execFileSync('/bin/sleep', ['30'], options);
    return change(file, args, String(original.execFileSync(file, args, options)));
  };
  return {
    ...original,
    execFile,
    execFileSync,
    default: { ...original, execFile, execFileSync },
  };
});

const { ChildProcess, spawn } = await import('node:child_process');
const {
  cancelAllShellRuns,
  cancelShellRun,
  endShellRunsOfAccount,
  listShellRuns,
  readBackgroundCommand,
  runShellCommand,
  shellRunsIn,
  startBackgroundCommand,
  stopBackgroundCommand,
} = await import('../runtime/shellService');
const { findLeftPrograms, findPrograms, findProgramsNow, recordScratch } =
  await import('../runtime/shellPrograms');
const { AccountLeft } = await import('../runtime/deviceStepRuns');
const { detectShellSandbox } = await import('../runtime/shellSandbox');

let folder: string;
let root: WorkspaceRoot;
let hostSandbox: Awaited<ReturnType<typeof detectShellSandbox>>;
const own = new Set<number>();

const soon = () => Date.now() + 5_000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function input(command: string, chunks: string[] = []) {
  return {
    runId: randomUUID(),
    root,
    relativePath: '',
    command,
    policy: { allow: ['node', 'sh', 'printf'], deny: [] },
    sandbox: hostSandbox,
    approve: vi
      .fn()
      .mockResolvedValue({ approved: hostSandbox.backend === 'none', allowNetwork: false }),
    emit: ({ chunk }: { chunk: string }) => chunks.push(chunk),
  };
}

/** Starts a command that prints the pids of what it started, and gives them back. */
async function startPrinting(command: string) {
  const chunks: string[] = [];
  const asked = input(command, chunks);
  const outcome = await startBackgroundCommand(asked);
  const text = () => chunks.join('');
  await vi.waitFor(() => expect(text()).toMatch(/PIDS [\d,]+;/u), { timeout: 10_000 });
  const pids = /PIDS ([\d,]+);/u.exec(text())![1]!.split(',').map(Number);
  for (const pid of pids) own.add(pid);
  return { runId: asked.runId, pids, outcome, text };
}

const script = async (name: string, source: string): Promise<string> => {
  await fs.writeFile(path.join(folder, name), source);
  return `node ${name}`;
};

/** A program of the person's own that has lost its launcher and has no terminal. */
async function startStranger(
  program: string,
  args: string[],
  { cwd = folder, env = process.env }: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<number> {
  const source = '"$@" >/dev/null 2>&1 & echo $!';
  const launcher = spawn('/bin/sh', ['-c', source, 'sh', program, ...args], {
    cwd,
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  let printed = '';
  launcher.stdout.on('data', (data: Buffer) => (printed += data.toString()));
  await new Promise((resolve) => launcher.once('close', resolve));
  const pid = Number(printed);
  own.add(pid);
  return pid;
}

beforeAll(async () => {
  hostSandbox = await detectShellSandbox();
  folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'agi-programs-')));
  root = { id: 'r', path: folder, name: 'programs', grantedAtMs: 0, lastOpenedAtMs: 0 };
});

afterEach(async () => {
  lookups.fail = false;
  lookups.hang = false;
  lookups.blind = 0;
  lookups.unread = false;
  cancelAllShellRuns();
  for (const pid of own) if (isAlive(pid)) process.kill(pid, 'SIGKILL');
  own.clear();
  await vi.waitFor(() => expect(shellRunsIn(root.id)).toEqual([]), { timeout: 8_000 });
});

afterAll(async () => {
  await fs.rm(folder, { recursive: true, force: true });
});

const ends = [
  ['stopping', (runId: string) => stopBackgroundCommand(runId, root.id).then(() => undefined)],
  ['quitting', async () => cancelAllShellRuns()],
] as const;

/**
 * These only ask whose a program is and never stop or quit, so a wrong answer
 * about a program of the person fails a test and ends nothing.
 */
// llm-guardrail-allow: only macOS has a sandbox here
describe.skipIf(process.platform !== 'darwin')('what is in the sandbox of a run', () => {
  let scratch: string;
  const closed = new Set<string>();

  beforeEach(async () => {
    const around = await fs.realpath(os.tmpdir());
    scratch = await fs.mkdtemp(path.join(around, 'agi-shell-scratch-'));
  });
  afterEach(async () => {
    for (const pid of own) if (isAlive(pid)) process.kill(pid, 'SIGKILL');
    own.clear();
    lookups.boxed = null;
    lookups.justBefore = null;
    for (const made of [scratch, ...closed]) await fs.rm(made, { recursive: true, force: true });
    closed.clear();
  });

  /** As a run whose first program has ended, so that only its sandbox tells what is left. */
  async function runWith(scratchDirectory: string) {
    const record = await recordScratch(scratchDirectory);
    closed.add(record.closed.path);
    return {
      child: Object.assign(new ChildProcess(), { pid: 1, exitCode: 0 }),
      startedAtMs: Date.now(),
      group: null,
      scratch: record,
      seen: new Map<number, string>(),
    };
  }
  /** Starts programs that lose their launcher, in a sandbox that may write only where `rule` says. */
  async function startIn(rule: string, count = 1): Promise<number[]> {
    const profile = `(version 1)(allow default)(deny file-write*)(allow file-write* (literal "/dev/null") ${rule})`;
    const source = `i=0; while [ $i -lt ${count} ]; do sleep 30 >/dev/null 2>&1 & echo $!; i=$((i+1)); done`;
    const launcher = spawn('/usr/bin/sandbox-exec', ['-p', profile, '/bin/sh', '-c', source], {
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    let printed = '';
    launcher.stdout.on('data', (data: Buffer) => (printed += data.toString()));
    await new Promise((resolve) => launcher.once('close', resolve));
    const pids = printed.trim().split('\n').map(Number);
    for (const pid of pids) own.add(pid);
    expect(pids).toHaveLength(count);
    return pids;
  }
  const inScratch = () => `(subpath "${scratch}")`;
  async function look(run: Awaited<ReturnType<typeof runWith>>) {
    const found = (await findPrograms([run]))!;
    return { programs: found.of(run).sort((a, b) => a - b), certain: found.certain };
  }

  it('is found by the folder that only this sandbox may write to', async () => {
    const run = await runWith(scratch);
    expect(await look(run)).toEqual({ programs: [], certain: true });
    const pids = await startIn(inScratch(), 3);
    expect(await look(run)).toEqual({ programs: pids.sort((a, b) => a - b), certain: true });
  });

  it('is not known once the folder is a link to a place everyone may write to', async () => {
    const run = await runWith(scratch);
    await startIn(inScratch());
    await fs.rm(scratch, { recursive: true });
    await fs.symlink('/dev/null', scratch);
    const found = await look(run);
    expect(found.programs.length).toBe(0);
    expect(found.certain).toBe(false);
  });

  it('is not known when the folder becomes such a link just before the question', async () => {
    const run = await runWith(scratch);
    await startIn(inScratch());
    const asked = vi.fn(() => {
      rmSync(scratch, { recursive: true });
      symlinkSync('/dev/null', scratch);
    });
    lookups.justBefore = asked;
    const found = await look(run);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(found.programs.length).toBe(0);
    expect(found.certain).toBe(false);
  });

  it('is not known once the folder is gone, or another one has its name', async () => {
    const run = await runWith(scratch);
    await startIn(inScratch());
    await fs.rm(scratch, { recursive: true });
    expect(await look(run)).toEqual({ programs: [], certain: false });
    await fs.mkdir(scratch);
    expect(await look(run)).toEqual({ programs: [], certain: false });
  });

  it('stays known for a run when the closed folder of another one is lost', async () => {
    const run = await runWith(scratch);
    const other = await runWith(
      await fs.mkdtemp(path.join(path.dirname(scratch), 'agi-shell-scratch-')),
    );
    closed.add(other.scratch.own.path);
    const pids = await startIn(inScratch());
    await fs.rm(other.scratch.closed.path, { recursive: true });
    expect(await look(other)).toEqual({ programs: [], certain: false });
    expect(await look(run)).toEqual({ programs: pids, certain: true });
  });

  it('is not a program whose own sandbox may write below the temporary folder', async () => {
    const run = await runWith(scratch);
    const around = path.dirname(scratch);
    const pattern = `(regex #"^${around.replaceAll('.', '[.]')}/[^/]+(/|$)")`;
    await startIn(pattern);
    await startIn(`(regex #"^${around.replaceAll('.', '[.]')}/agi-shell-scratch-......(/|$)")`);
    await startIn(`(subpath "${around}")`);
    expect(await look(run)).toEqual({ programs: [], certain: true });
  });

  it('is not a program of the person that has all a command could give it', async () => {
    const { text } = await startPrinting(
      await script(
        'give-away.js',
        `require('fs').writeFileSync('environment.json', JSON.stringify(process.env));
         console.log('PIDS ' + process.pid + ';');
         setInterval(() => {}, 1000);`,
      ),
    );
    const inside = Number(/PIDS (\d+);/u.exec(text())![1]);
    const env = JSON.parse(await fs.readFile(path.join(folder, 'environment.json'), 'utf8'));
    const run = await runWith(env.TMPDIR);
    const note = Object.entries(env)
      .map((entry) => entry.join('='))
      .join(' ');
    const wait = ['-e', 'setInterval(()=>{},1000)'];
    await startStranger(process.execPath, wait, { env, cwd: env.TMPDIR });
    await startStranger(process.execPath, [...wait, note]);
    await startStranger(process.execPath, wait, { env: { ...process.env, NOTE: note } });
    await startStranger('/usr/bin/tail', ['-f', path.join(folder, 'environment.json')], { env });
    expect(await look(run)).toEqual({ programs: [inside], certain: true });
  });

  it('is certain also while programs of the person come, go and change their name', async () => {
    const run = await runWith(scratch);
    const pids = await startIn(inScratch());
    const changing = "let n=0;setInterval(()=>{process.title='t'+(n++%2?'a':'b')+n},1)";
    await fs.writeFile(path.join(folder, 'changing.js'), changing);
    await startStranger(process.execPath, ['changing.js'], { env: {} });
    const coming = setInterval(() => void startStranger('/bin/sleep', ['0.05']), 60);
    try {
      for (let looked = 0; looked < 8; looked += 1) {
        expect(await look(run)).toEqual({ programs: pids, certain: true });
      }
    } finally {
      clearInterval(coming);
      await pause(200);
    }
  }, 15_000);

  it('is never a program of the person that ends while it is asked about', async () => {
    const run = await runWith(scratch);
    const source =
      'end=$(($(date +%s) + 6)); while [ $(date +%s) -lt $end ]; do /usr/bin/true; done';
    const ending = [1, 2, 3, 4].map(() => spawn('/bin/sh', ['-c', source], { stdio: 'ignore' }));
    for (const { pid } of ending) own.add(pid!);
    for (let looked = 0; looked < 40; looked += 1) {
      expect(await look(run)).toEqual({ programs: [], certain: true });
    }
  }, 15_000);

  it('is not known when the look itself is not free to write there', async () => {
    const run = await runWith(scratch);
    await startIn(inScratch());
    lookups.boxed = `(version 1)(allow default)(deny file-write* (subpath "${scratch}"))`;
    expect(await look(run)).toEqual({ programs: [], certain: false });
  });

  it('is not taken when it is more than a command leaves behind, and says so once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const run = await runWith(scratch);
      await startIn(inScratch(), 65);
      expect(await look(run)).toEqual({ programs: [], certain: false });
      expect(await look(run)).toEqual({ programs: [], certain: false });
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  }, 15_000);

  it('of an app that is gone is not named when it is more than a command leaves behind', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { scratch: left } = await runWith(scratch);
      const [first] = await startIn(inScratch(), 65);
      expect(await findLeftPrograms([left])).toEqual([null]);
      expect(await findLeftPrograms([left])).toEqual([null]);
      expect(warn).toHaveBeenCalledTimes(1);

      process.kill(first!, 'SIGKILL');
      await vi.waitFor(() => expect(isAlive(first!)).toBe(false));
      expect(await findLeftPrograms([left])).toEqual([['sleep']]);
    } finally {
      warn.mockRestore();
    }
  }, 20_000);
});

// llm-guardrail-allow: asserts POSIX process lists, groups and signals
describe.skipIf(process.platform === 'win32')('whose a program is', () => {
  // llm-guardrail-allow: only macOS has a sandbox here
  it.skipIf(process.platform !== 'darwin').each(ends)(
    '%s ends a program that hides where it came from',
    async (_case, end) => {
      const { runId, pids } = await startPrinting(
        await script(
          'hide.js',
          `const { spawn } = require('child_process');
           const options = { detached: true, stdio: 'ignore' };
           const wait = ['-e', 'process.title = "other";setInterval(()=>{},1000)'];
           const pids = [
             spawn('/bin/sleep', ['30'], options).pid,
             spawn(process.execPath, wait, { ...options, env: {} }).pid,
           ];
           console.log('PIDS ' + pids.join(',') + ';');
           process.exit();`,
        ),
      );
      await pause(800);
      expect(shellRunsIn(root.id)).toEqual([runId]);
      await end(runId);
      await pause(300);
      expect(pids.filter(isAlive)).toEqual([]);
    },
    20_000,
  );

  // llm-guardrail-allow: only macOS has a sandbox here
  it.skipIf(process.platform !== 'darwin').each(ends)(
    '%s ends a program that hands over to a new copy of itself all the time',
    async (_case, end) => {
      await script(
        'hop.js',
        `process.on('SIGTERM', () => {});
         const fs = require('fs');
         fs.appendFileSync('beat', '.');
         const options = { detached: true, stdio: 'ignore' };
         if (!fs.existsSync('halt')) setTimeout(() => {
           require('child_process').spawn(process.execPath, ['hop.js'], options).unref();
           setTimeout(() => process.exit(), 0);
         }, 15);`,
      );
      const { runId } = await startPrinting(
        await script(
          'start-hop.js',
          `const options = { detached: true, stdio: 'ignore' };
           require('child_process').spawn(process.execPath, ['hop.js'], options).unref();
           console.log('PIDS ' + process.pid + ';');
           setInterval(() => {}, 1000);`,
        ),
      );
      const beats = async () => (await fs.stat(path.join(folder, 'beat'))).size;
      await vi.waitFor(async () => expect(await beats()).toBeGreaterThan(3), { timeout: 5_000 });
      try {
        await end(runId);
        await pause(300);
        const then = await beats();
        await pause(1_000);
        expect(await beats()).toBe(then);
      } finally {
        await fs.writeFile(path.join(folder, 'halt'), '');
        await pause(300);
        await fs.rm(path.join(folder, 'halt'));
        await fs.rm(path.join(folder, 'beat'));
      }
    },
    20_000,
  );

  it('takes a program seen before for its own only while it is the same program', () => {
    const program = spawn('sleep', ['30'], { stdio: 'ignore' });
    const pid = program.pid!;
    own.add(pid);
    const owner = (seen: Map<number, string>) => ({
      child: Object.assign(new ChildProcess(), { pid: 1, exitCode: 0 }),
      startedAtMs: Date.now(),
      group: null,
      scratch: null,
      seen,
    });
    const alive = {
      ...owner(new Map()),
      child: program,
    };
    expect(findProgramsNow([alive], soon())!.of(alive)).toEqual([pid]);

    const same = owner(new Map(alive.seen));
    const another = owner(new Map([[pid, 'Thu Jan  1 00:00:00 1970']]));
    const found = findProgramsNow([same, another], soon())!;
    expect(found.of(same)).toEqual([pid]);
    expect(found.of(another)).toEqual([]);
  });

  it('takes a member of the process group for its own only when it is older than the end of the child', async () => {
    const child = spawn('/bin/sh', ['-c', 'sleep 30 >/dev/null 2>&1 & echo $!'], {
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    let printed = '';
    child.stdout.on('data', (data: Buffer) => (printed += data.toString()));
    await new Promise((resolve) => child.once('close', resolve));
    const pid = Number(printed);
    own.add(pid);
    const owner = (endedAtMs: number) => ({
      child,
      startedAtMs: Date.now(),
      group: { endedAtMs },
      scratch: null,
      seen: new Map<number, string>(),
    });
    const [ended, before] = [owner(Date.now()), owner(Date.now() - 60_000)];
    const found = findProgramsNow([ended, before], soon())!;
    expect(found.of(ended)).toEqual([pid]);
    expect(found.of(before)).toEqual([]);
  });
});

// llm-guardrail-allow: asserts POSIX process lists, groups and signals
describe.skipIf(process.platform === 'win32')('a process list that says too little', () => {
  it.each(ends)(
    '%s ends a command that fills the list with long arguments',
    async (_case, end) => {
      const innocent = await startPrinting(
        await script(
          'server.js',
          "process.on('SIGHUP',()=>{});console.log('PIDS '+process.pid+';');setInterval(()=>{},1000)",
        ),
      );
      const { runId, pids } = await startPrinting(
        await script(
          'long.js',
          `const { spawn } = require('child_process');
           // In parts, because Linux takes no single argument above 128 KB.
           const big = Array(9).fill('\\n'.repeat(100000));
           const pids = [];
           for (let i = 0; i < 22; i += 1) {
             const args = ['-c', 'trap "" HUP TERM; sleep 45; : "$0"', ...big];
             pids.push(spawn('/bin/sh', args, { stdio: 'ignore', env: { PATH: '/usr/bin:/bin' } }).pid);
           }
           console.log('PIDS ' + pids.join(',') + ';');
           setInterval(() => {}, 1000);`,
        ),
      );
      await pause(1_200);
      expect(pids.filter(isAlive)).toHaveLength(22);

      await end(runId);
      await end(innocent.runId);
      await pause(300);

      expect(pids.filter(isAlive)).toEqual([]);
      expect(innocent.pids.filter(isAlive)).toEqual([]);
    },
    30_000,
  );

  it.each(ends)(
    '%s ends what is below a command when the system does not answer',
    async (_case, end) => {
      const { runId, pids } = await startPrinting(
        await script(
          'tree.js',
          `const options = { detached: true, stdio: 'ignore' };
           const child = require('child_process').spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], options);
           console.log('PIDS ' + process.pid + ',' + child.pid + ';');
           setInterval(() => {}, 1000);`,
        ),
      );
      lookups.fail = true;

      await end(runId);
      await pause(300);

      expect(pids.filter(isAlive)).toEqual([]);
    },
    20_000,
  );

  it('does not take a command for ended while the system does not answer', async () => {
    const asked = input('sh -c "exit 3"');
    lookups.fail = true;
    const outcome = await startBackgroundCommand(asked);
    expect(outcome.running).toBe(true);
    expect(shellRunsIn(root.id)).toEqual([asked.runId]);
    lookups.fail = false;
    cancelShellRun(asked.runId);
    await vi.waitFor(() => expect(shellRunsIn(root.id)).toEqual([]), { timeout: 5_000 });
    const last = await readBackgroundCommand(asked.runId, root.id, undefined, vi.fn());
    expect(last.exitCode).toBe(3);
  }, 15_000);

  // llm-guardrail-allow: only macOS has a sandbox here
  it.skipIf(process.platform !== 'darwin')(
    'does not take a command for ended at once while the system does not tell what is in its sandbox',
    async () => {
      lookups.unread = true;
      const { runId, pids } = await startPrinting(
        await script(
          'hand-over.js',
          `const options = { detached: true, stdio: 'ignore' };
         const child = require('child_process').spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], options);
         console.log('PIDS ' + child.pid + ';');
         child.unref();`,
        ),
      );
      await pause(1_000);
      expect(shellRunsIn(root.id)).toEqual([runId]);
      lookups.unread = false;
      await stopBackgroundCommand(runId, root.id);
      expect(pids.filter(isAlive)).toEqual([]);
    },
    15_000,
  );

  it('lets a command that has ended go after a while when the system never tells of sandboxes', async () => {
    lookups.unread = true;
    await startBackgroundCommand(input('sh -c "exit 3"'));
    await vi.waitFor(() => expect(shellRunsIn(root.id)).toEqual([]), { timeout: 8_000 });
  }, 15_000);

  // llm-guardrail-allow: only macOS has a sandbox here
  it.skipIf(process.platform !== 'darwin')(
    'quitting leaves more than a command could have left behind, and says so',
    async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      try {
        // No look before the quit, so only the quit itself can tell of it.
        lookups.unread = true;
        const { pids } = await startPrinting(
          await script(
            'many.js',
            `const { spawn } = require('child_process');
           const options = { detached: true, stdio: 'ignore' };
           const pids = Array.from({ length: 70 }, () => spawn('/bin/sleep', ['30'], options).pid);
           console.log('PIDS ' + pids.join(',') + ';');
           process.exit();`,
          ),
        );
        lookups.unread = false;
        expect(warn).not.toHaveBeenCalled();
        cancelAllShellRuns();
        await pause(200);
        expect(pids.filter(isAlive)).toHaveLength(70);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[shell\] \d+ programs seemed/u));
      } finally {
        warn.mockRestore();
        for (const pid of own) if (isAlive(pid)) process.kill(pid, 'SIGKILL');
      }
    },
    15_000,
  );

  it('never holds the end of the app up for long when the list does not come', async () => {
    const depth = 120;
    await script(
      'deep.sh',
      `trap '' HUP TERM
       echo "PIDS $$;"
       if [ "$1" -gt 0 ]; then sh deep.sh $(($1 - 1)); else sleep 60; fi
       true`,
    );
    const { text } = await startPrinting(`sh deep.sh ${depth}`);
    await vi.waitFor(() => expect(text().match(/PIDS \d+;/gu)).toHaveLength(depth + 1), {
      timeout: 10_000,
    });
    const pids = [...text().matchAll(/PIDS (\d+);/gu)].map(([, pid]) => Number(pid));
    for (const pid of pids) own.add(pid);
    lookups.hang = true;
    const before = Date.now();
    cancelAllShellRuns();
    const took = Date.now() - before;
    lookups.hang = false;
    expect(took).toBeLessThan(2_600);
    await vi.waitFor(() => expect(pids.filter(isAlive)).toEqual([]), { timeout: 2_000 });
  }, 20_000);

  describe('once the grace period is over', () => {
    /** A program in a session of its own that has lost its launcher and has to be killed. */
    async function stopStubborn(): Promise<number[]> {
      const { runId, pids } = await startPrinting(
        await script(
          'apart.js',
          `const source = "process.on('SIGTERM',()=>{});setInterval(()=>{},1000)";
           const options = { detached: true, stdio: 'ignore' };
           const child = require('child_process').spawn(process.execPath, ['-e', source], options);
           console.log('PIDS ' + child.pid + ';');
           child.unref();`,
        ),
      );
      await pause(500);
      cancelShellRun(runId);
      await pause(1_900);
      expect(pids.filter(isAlive)).toEqual(pids);
      return pids;
    }

    // llm-guardrail-allow: only the sandbox of macOS tells whose such a program is
    it.skipIf(process.platform !== 'darwin')(
      'goes on until two lists in a row show nothing',
      async () => {
        const pids = await stopStubborn();
        lookups.blind = 1;
        await pause(1_000);
        expect(pids.filter(isAlive)).toEqual([]);
      },
      15_000,
    );

    // llm-guardrail-allow: only macOS has a sandbox here
    it.skipIf(process.platform !== 'darwin')(
      'ends what is in the sandbox also while the list does not come',
      async () => {
        const pids = await stopStubborn();
        lookups.fail = true;
        await pause(1_000);
        expect(pids.filter(isAlive)).toEqual([]);
        expect(shellRunsIn(root.id)).toHaveLength(1);
      },
      15_000,
    );
  });
});

// llm-guardrail-allow: asserts POSIX process lists, groups and signals
describe.skipIf(process.platform === 'win32')(
  'what a command that has answered leaves behind',
  () => {
    const inItsGroup = () => `sh -c 'sleep 30 >/dev/null 2>&1 & echo "PIDS $!;"'`;
    const inASessionOfItsOwn = () =>
      script(
        'leave.js',
        `const options = { detached: true, stdio: 'ignore' };
         const child = require('child_process').spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], options);
         console.log('PIDS ' + child.pid + ';');
         child.unref();`,
      );
    const waysToEnd = [
      ['a stop', (runId: string) => cancelShellRun(runId)],
      ['a quit', () => cancelAllShellRuns()],
      ['a change of account', () => endShellRunsOfAccount()],
    ] as const;

    async function isListedUntil(end: (runId: string) => unknown, command: string): Promise<void> {
      const asked = input(command);
      const result = await runShellCommand(asked);
      expect(result).toMatchObject({ runId: asked.runId, exitCode: 0, timedOut: false });
      const pid = Number(/PIDS (\d+);/u.exec(result.stdout)![1]);
      own.add(pid);
      await vi.waitFor(() =>
        expect(listShellRuns()).toMatchObject([
          { runId: asked.runId, command: asked.command, background: true },
        ]),
      );
      expect(shellRunsIn(root.id)).toEqual([asked.runId]);

      end(asked.runId);
      await vi.waitFor(() => expect(shellRunsIn(root.id)).toEqual([]), { timeout: 5_000 });
      expect(isAlive(pid)).toBe(false);
    }

    it.each(waysToEnd)(
      'is listed as running, a system program in its group, and ends with %s',
      async (_way, end) => isListedUntil(end, inItsGroup()),
      15_000,
    );

    // llm-guardrail-allow: only the sandbox of macOS tells whose such a program is
    it.skipIf(process.platform !== 'darwin').each(waysToEnd)(
      'is listed as running, a program in a session of its own, and ends with %s',
      async (_way, end) => isListedUntil(end, await inASessionOfItsOwn()),
      15_000,
    );

    // llm-guardrail-allow: only macOS has a sandbox here
    it.skipIf(process.platform !== 'darwin')(
      'leaves none of its folders in the temporary folder',
      async () => {
        const temporary = await fs.mkdtemp(
          path.join(await fs.realpath(os.tmpdir()), 'agi-temporary-'),
        );
        vi.stubEnv('TMPDIR', temporary);
        try {
          await runShellCommand(input('sh -c "exit 0"'));
          const kept = await startBackgroundCommand(input('sh -c "exit 0"'));
          expect(kept.running).toBe(false);
          const refused = input('sh -c "exit 0"');
          refused.relativePath = 'not-there';
          await expect(runShellCommand(refused)).rejects.toThrow();
          await vi.waitFor(async () => expect(await fs.readdir(temporary)).toEqual([]), {
            timeout: 3_000,
          });
        } finally {
          vi.unstubAllEnvs();
          await fs.rm(temporary, { recursive: true, force: true });
        }
      },
    );

    it('is not listed when nothing is left', async () => {
      const asked = input('sh -c "exit 0"');
      await runShellCommand(asked);
      const listed = [];
      for (let looked = 0; looked < 10; looked += 1) {
        listed.push(...listShellRuns());
        await pause(50);
      }
      expect(listed).toEqual([]);
    });
  },
);

// llm-guardrail-allow: asserts POSIX signals
describe.skipIf(process.platform === 'win32')('a command whose account has left', () => {
  it('is no longer shown, says nothing more, and gives its answer to nobody', async () => {
    const source = "process.on('SIGTERM',()=>{});setInterval(()=>console.log('private text'),50)";
    const chunks: string[] = [];
    const foreground = runShellCommand(input(await script('talk.js', source), chunks)).catch(
      (error: unknown) => error,
    );
    await vi.waitFor(() => expect(chunks.length).toBeGreaterThan(0));
    const kept: string[] = [];
    await startBackgroundCommand(input(await script('talk.js', source), kept));
    const starting = startBackgroundCommand(input(await script('talk.js', source))).catch(
      (error: unknown) => error,
    );
    await vi.waitFor(() => expect(listShellRuns()).toHaveLength(3));

    endShellRunsOfAccount();
    const said = [chunks.length, kept.length];

    expect(listShellRuns()).toEqual([]);
    expect(await foreground).toBeInstanceOf(AccountLeft);
    expect(await starting).toBeInstanceOf(AccountLeft);
    expect([chunks.length, kept.length]).toEqual(said);
  }, 15_000);
});

// llm-guardrail-allow: only macOS runs a background command in a terminal
describe.skipIf(process.platform !== 'darwin')('the terminal of a background command', () => {
  it('says how a program was ended by its exit code and adds no line of its own', async () => {
    const chunks: string[] = [];
    const outcome = await startBackgroundCommand(
      input('sh -c "echo out; echo err >&2; test -t 2 && echo tty; kill -TERM $$"', chunks),
    );
    expect(outcome).toMatchObject({ running: false, exitCode: 143, output: 'out\nerr\ntty\n' });
  });

  it('starts no program that a command planted on the path', async () => {
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'agi-planted-'));
    const planted = path.join(folder, 'planted');
    await fs.mkdir(planted);
    const names = ['stty', 'tty', 'ps', 'sleep', 'cat', 'script', 'sh', 'bash', 'kill'];
    for (const name of names) {
      const source = `#!/bin/sh\necho ran > "${outside}/${name}"\n`;
      await fs.writeFile(path.join(planted, name), source, { mode: 0o755 });
    }
    vi.stubEnv('SHELL', '/usr/bin/false');
    vi.stubEnv('PATH', `${planted}:${process.env['PATH']}`);
    vi.resetModules();
    try {
      const fresh = await import('../runtime/shellService');
      const outcome = await fresh.startBackgroundCommand(input('node -e "console.log(1)"'));
      expect(outcome).toMatchObject({ output: '1\n', exitCode: 0 });
      expect(await fs.readdir(outside)).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
      await fs.rm(outside, { recursive: true, force: true });
    }
  });
});
