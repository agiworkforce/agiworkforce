import { readFileSync } from 'node:fs';
import path from 'node:path';

const RUNTIME_STATE_FILE = path.join('userdata', 'server-runtime.json');

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Whether another server owns the data folder: the AGI Code app, or one a
 * person started in a terminal. Two servers on one folder would each hold half
 * of a thread, so this shell opens the other instead of starting its own.
 */
export function otherServerOwns(home: string, ownPid: number | null): boolean {
  let state: unknown;
  try {
    state = JSON.parse(readFileSync(path.join(home, RUNTIME_STATE_FILE), 'utf8'));
  } catch {
    return false;
  }
  const pid = state && typeof state === 'object' ? (state as { pid?: unknown }).pid : null;
  if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 1) return false;
  return pid !== ownPid && isAlive(pid);
}
