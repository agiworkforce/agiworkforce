import { spawn } from 'node:child_process';
import { promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  commandRecord,
  leftCommands,
  leftCommandsRunning,
  resetLeftCommands,
  traceCommand,
  watchLeftCommands,
} from '../runtime/leftCommands';
import { recordScratch } from '../runtime/shellPrograms';
import {
  closeWorkRecord,
  noteWork,
  openWorkRecord,
  recordedWork,
  resetWorkRecord,
  type CommandTrace,
} from '../runtime/workRecord';

const own = new Set<number>();
const made = new Set<string>();
let folder: string;
let file: string;

const onDisk = () => JSON.parse(readFileSync(file, 'utf8')) as [string, string, CommandTrace?][];

/** The app ends with nothing more said, and the next one starts. */
function crash(): void {
  resetLeftCommands();
  resetWorkRecord();
  openWorkRecord(file);
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function makeScratch() {
  const scratch = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'agi-shell-scratch-'));
  const record = await recordScratch(scratch);
  made.add(scratch).add(record.closed.path);
  return record;
}

/** A program that has lost its launcher, in a sandbox that may write to `scratch` only. */
async function startIn(scratch: string): Promise<number> {
  const profile = `(version 1)(allow default)(deny file-write*)(allow file-write* (literal "/dev/null") (subpath "${scratch}"))`;
  const source = 'sleep 60 >/dev/null 2>&1 & echo $!';
  const launcher = spawn('/usr/bin/sandbox-exec', ['-p', profile, '/bin/sh', '-c', source], {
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

beforeEach(async () => {
  folder = await fs.mkdtemp(path.join(os.tmpdir(), 'agi-left-'));
  file = path.join(folder, 'device-work.json');
  openWorkRecord(file);
});

afterEach(async () => {
  resetLeftCommands();
  resetWorkRecord();
  for (const pid of own) if (isAlive(pid)) process.kill(pid, 'SIGKILL');
  own.clear();
  for (const each of [folder, ...made]) await fs.rm(each, { recursive: true, force: true });
  made.clear();
});

// llm-guardrail-allow: only macOS has a sandbox and names the start of the system
describe.skipIf(process.platform !== 'darwin')('a command a crashed app left', () => {
  it('is named while it runs, and its record goes once it has ended', async () => {
    const scratch = await makeScratch();
    noteWork(commandRecord('run-1'), 'working', await traceCommand(scratch));
    const pid = await startIn(scratch.own.path);
    crash();
    const told = vi.fn();
    watchLeftCommands(told);
    expect(leftCommands()).toEqual([{ id: 'run-1', programs: null }]);
    await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(1), { timeout: 8_000 });
    expect(leftCommands()).toEqual([{ id: 'run-1', programs: ['sleep'] }]);
    expect(leftCommandsRunning()).toBe(1);

    process.kill(pid, 'SIGKILL');
    await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(2), { timeout: 12_000 });
    expect(leftCommands()).toEqual([]);
    expect(leftCommandsRunning()).toBe(0);
    expect(onDisk()).toEqual([]);
  }, 25_000);

  it('is not taken for a program that was given its number, nor said to have ended, when its sandbox cannot be told', async () => {
    const scratch = await makeScratch();
    noteWork(commandRecord('run-1'), 'working', await traceCommand(scratch));
    await startIn(scratch.own.path);
    await fs.rm(scratch.own.path, { recursive: true });
    const unboxed = await traceCommand(null);
    noteWork(commandRecord('run-2'), 'working', unboxed);
    crash();
    watchLeftCommands(vi.fn());
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    expect(leftCommands()).toEqual([
      { id: 'run-1', programs: null },
      { id: 'run-2', programs: null },
    ]);
    expect(leftCommandsRunning()).toBe(0);
  }, 10_000);

  it('has ended when the system was started again since', async () => {
    const trace = { boot: '00000000-0000-0000-0000-000000000000', scratch: null };
    noteWork(commandRecord('run-1'), 'working', trace);
    crash();
    const told = vi.fn();
    watchLeftCommands(told);
    await vi.waitFor(() => expect(onDisk()).toEqual([]), { timeout: 5_000 });
    expect(told).toHaveBeenCalledTimes(1);
    expect(leftCommands()).toEqual([]);
  });

  it('of an older app, which kept nothing to tell it by, goes with the next start of the system', async () => {
    await fs.writeFile(file, JSON.stringify([[commandRecord('run-1'), 'working']]));
    crash();
    watchLeftCommands(vi.fn());
    await vi.waitFor(() => expect(onDisk()[0]?.[2]?.boot).toMatch(/\w/u), { timeout: 5_000 });
    expect(leftCommands()).toEqual([{ id: 'run-1', programs: null }]);
    const [[id, stage]] = onDisk() as [[string, string]];
    await fs.writeFile(file, JSON.stringify([[id, stage, { boot: 'another', scratch: null }]]));
    crash();
    watchLeftCommands(vi.fn());
    await vi.waitFor(() => expect(onDisk()).toEqual([]), { timeout: 5_000 });
  });

  it('stays recorded after a later quit, which ends and forgets only the commands of that app', async () => {
    const trace = await traceCommand(null);
    noteWork(commandRecord('run-1'), 'working', trace);
    crash();
    noteWork(commandRecord('run-2'), 'working', trace);
    noteWork('step-1', 'working');
    expect(leftCommands()).toEqual([{ id: 'run-1', programs: null }]);
    closeWorkRecord();
    expect(onDisk()).toEqual([
      [commandRecord('run-1'), 'working', trace],
      ['step-1', 'stopped'],
    ]);
  });
});

it('reads a record whose traces make no sense as one that tells nothing', async () => {
  await fs.writeFile(
    file,
    JSON.stringify([
      [commandRecord('run-1'), 'working', { boot: 7 }],
      [commandRecord('run-2'), 'working', { boot: null, scratch: { own: '/', closed: {} } }],
      [commandRecord('run-3'), 'unheard of', null],
      'nothing',
    ]),
  );
  crash();
  expect(leftCommands().map(({ id }) => id)).toEqual(['run-1', 'run-2']);
  expect(recordedWork(commandRecord('run-3'))).toBeUndefined();
});
