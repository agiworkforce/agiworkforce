import {
  closeSync,
  fsyncSync,
  ftruncateSync,
  openSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { replaceStoreFile } from './atomicStoreFile';
import { isScratchRecord, type ScratchRecord } from './shellPrograms';

/**
 * What this app does on this computer for a chat, on disk before it begins.
 *
 * A crash takes the app's memory, and a mark its page made can still be on its
 * way to the disk, while the program a step started goes on. Without a record of
 * its own the next app would take that step for a new one and ask for it again.
 * It holds ids, how far each got and how the programs of a command can be told
 * from all others, and nothing of what was asked for.
 */
export type WorkStage =
  /** A question about it is open, and nothing was done yet. */
  | 'asking'
  /** It may be doing something. Still so when the app starts, the app before this one crashed. */
  | 'working'
  /** The app ended it before it had finished. */
  | 'stopped'
  /** It ended by itself. */
  | 'over';

/** What the next app needs to find out whether a command this one leaves behind still runs. */
export interface CommandTrace {
  /** Which start of the system it runs under. No program outlives that. Null when not known. */
  boot: string | null;
  /** Null for a command without a sandbox, whose programs nothing tells from others later. */
  scratch: ScratchRecord | null;
}

interface WorkEntry {
  stage: WorkStage;
  trace?: CommandTrace;
}

const STAGES: ReadonlySet<unknown> = new Set<WorkStage>(['asking', 'working', 'stopped', 'over']);
const MAX_RECORDED = 200;

let file: string | null = null;
let work = new Map<string, WorkEntry>();
/** What the last save that worked wrote, which is what the next app would read. */
let onDisk: ReadonlyMap<string, WorkEntry> = new Map();
/** What a crashed app left as working, until this app takes it up itself. */
let leftWorking = new Set<string>();
let warned = false;

/** For a full disk or a folder that takes no new file, where the file itself can still be written. */
function overwriteInPlace(target: string, text: string): void {
  const descriptor = openSync(target, 'r+');
  try {
    writeFileSync(descriptor, text, 'utf8');
    ftruncateSync(descriptor, Buffer.byteLength(text));
    fsyncSync(descriptor);
  } finally {
    closeSync(descriptor);
  }
}

function write(target: string, text: string): void {
  try {
    replaceStoreFile(target, text);
  } catch (error) {
    try {
      overwriteInPlace(target, text);
    } catch {
      throw error;
    }
  }
}

function save(): void {
  if (file === null) return;
  try {
    const entries = [...work].map(([id, { stage, trace }]) =>
      trace ? [id, stage, trace] : [id, stage],
    );
    write(file, `${JSON.stringify(entries)}\n`);
    onDisk = new Map(work);
    warned = false;
  } catch (error) {
    if (!warned) console.warn('[work-record] could not be saved:', error);
    warned = true;
  }
}

function readTrace(value: unknown): CommandTrace | null {
  if (typeof value !== 'object' || value === null) return null;
  const { boot, scratch } = value as Partial<Record<keyof CommandTrace, unknown>>;
  if (boot !== null && typeof boot !== 'string') return null;
  return { boot, scratch: isScratchRecord(scratch) ? scratch : null };
}

function readEntries(stored: unknown): [string, WorkEntry][] {
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((value: unknown): [string, WorkEntry][] => {
    if (!Array.isArray(value) || typeof value[0] !== 'string' || !STAGES.has(value[1])) return [];
    const trace = readTrace(value[2]);
    return [[value[0], { stage: value[1] as WorkStage, ...(trace ? { trace } : {}) }]];
  });
}

/** Reads what the app before this one left, and keeps the record in `target` from now on. */
export function openWorkRecord(target: string): void {
  file = target;
  work = new Map();
  try {
    work = new Map(readEntries(JSON.parse(readFileSync(target, 'utf8'))));
  } catch {
    // No record, or one that cannot be read: nothing is known of earlier work.
  }
  onDisk = new Map(work);
  leftWorking = new Set([...work].filter(([, { stage }]) => stage === 'working').map(([id]) => id));
}

/**
 * On disk when this returns true, so whatever the stage announces may begin
 * after it. Also true when a save failed and the disk holds nothing of `id`: a
 * full disk is no reason to refuse work. False when it still holds an earlier
 * stage, which the next app would take for how far this got.
 */
export function noteWork(id: string, stage: WorkStage, trace?: CommandTrace): boolean {
  leftWorking.delete(id);
  if (work.get(id)?.stage !== stage || trace) record(id, { stage, ...(trace ? { trace } : {}) });
  const stored = onDisk.get(id);
  return stored === undefined || stored.stage === stage;
}

function record(id: string, entry: WorkEntry): void {
  work.set(id, entry);
  for (const oldest of work.keys()) {
    if (work.size <= MAX_RECORDED) break;
    work.delete(oldest);
  }
  save();
}

export function recordedWork(id: string): WorkStage | undefined {
  return work.get(id)?.stage;
}

/** What an app that crashed left as working, and by what its programs can still be found. */
export function workLeftByCrash(): { id: string; trace: CommandTrace | null }[] {
  return [...leftWorking].flatMap((id) => {
    const entry = work.get(id);
    return entry ? [{ id, trace: entry.trace ?? null }] : [];
  });
}

/** Adds what an older app did not record. It stays the work of the app that crashed. */
export function traceLeftWork(id: string, trace: CommandTrace): void {
  const entry = work.get(id);
  if (entry && leftWorking.has(id)) record(id, { ...entry, trace });
}

/** Whether there was anything to forget. */
export function forgetWork(id: string): boolean {
  const known = work.delete(id);
  if (known) save();
  return known;
}

/**
 * The app is quitting and has ended its programs, so none of them goes on
 * without it. It never had those of an app that crashed, which may still run.
 */
export function closeWorkRecord(): void {
  let changed = false;
  for (const [id, { stage, trace }] of work) {
    if (stage !== 'working' || leftWorking.has(id)) continue;
    // Nothing asks what became of a command, only whether it may still run.
    if (trace) work.delete(id);
    else work.set(id, { stage: 'stopped' });
    changed = true;
  }
  if (changed) save();
}

export function resetWorkRecord(): void {
  file = null;
  work = new Map();
  onDisk = new Map();
  leftWorking = new Set();
  warned = false;
}
