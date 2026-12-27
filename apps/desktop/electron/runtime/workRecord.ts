import { readFileSync } from 'node:fs';
import { replaceStoreFile } from './atomicStoreFile';

/**
 * What this app does on this computer for a chat, on disk before it begins.
 *
 * A crash takes the app's memory, and a mark its page made can still be on its
 * way to the disk, while the program a step started goes on. Without a record of
 * its own the next app would take that step for a new one and ask for it again.
 * It holds ids and how far each got, and nothing of what was asked for.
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

const STAGES: ReadonlySet<unknown> = new Set<WorkStage>(['asking', 'working', 'stopped', 'over']);
const MAX_RECORDED = 200;

let file: string | null = null;
let work = new Map<string, WorkStage>();
let warned = false;

function save(): void {
  if (file === null) return;
  try {
    replaceStoreFile(file, `${JSON.stringify([...work])}\n`);
    warned = false;
  } catch (error) {
    // The work goes on: a full disk is no reason to refuse it, and only a crash would miss this.
    if (!warned) console.warn('[work-record] could not be saved:', error);
    warned = true;
  }
}

function isEntry(value: unknown): value is [string, WorkStage] {
  return Array.isArray(value) && typeof value[0] === 'string' && STAGES.has(value[1]);
}

/** Reads what the app before this one left, and keeps the record in `target` from now on. */
export function openWorkRecord(target: string): void {
  file = target;
  work = new Map();
  try {
    const stored: unknown = JSON.parse(readFileSync(target, 'utf8'));
    if (Array.isArray(stored)) work = new Map(stored.filter(isEntry));
  } catch {
    // No record, or one that cannot be read: nothing is known of earlier work.
  }
}

/** On disk when this returns, so whatever the stage announces may begin after it. */
export function noteWork(id: string, stage: WorkStage): void {
  if (work.get(id) === stage) return;
  work.set(id, stage);
  for (const oldest of work.keys()) {
    if (work.size <= MAX_RECORDED) break;
    work.delete(oldest);
  }
  save();
}

export function recordedWork(id: string): WorkStage | undefined {
  return work.get(id);
}

/** Whether there was anything to forget. */
export function forgetWork(id: string): boolean {
  const known = work.delete(id);
  if (known) save();
  return known;
}

/** The app is quitting and has ended its programs, so none of this goes on without it. */
export function closeWorkRecord(): void {
  let changed = false;
  for (const [id, stage] of work) {
    if (stage !== 'working') continue;
    work.set(id, 'stopped');
    changed = true;
  }
  if (changed) save();
}

export function resetWorkRecord(): void {
  file = null;
  work = new Map();
  warned = false;
}
