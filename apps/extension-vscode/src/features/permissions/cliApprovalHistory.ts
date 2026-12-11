import { execFile } from 'node:child_process';
import { type CliResolution } from '../../platform/remoteEnvironment';

export type CliApprovalDecision = 'approved' | 'denied' | 'blocked by rule';

export interface CliApprovalEntry {
  timestamp: string;
  decision: CliApprovalDecision;
  reason?: string;
  toolName: string;
  target: string;
}

export type RunApprovalHistory = (cliPath: string, limit: number) => Promise<string>;

const HISTORY_TIMEOUT_MS = 10_000;
const HISTORY_MAX_BUFFER = 4 * 1024 * 1024;

export const runCliApprovalHistory: RunApprovalHistory = (cliPath, limit) =>
  new Promise((resolve, reject) => {
    execFile(
      cliPath,
      ['approvals', 'history', '--limit', String(limit)],
      { timeout: HISTORY_TIMEOUT_MS, maxBuffer: HISTORY_MAX_BUFFER, windowsHide: true },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });

// `agi approvals history` prints one decision per line, newest first:
// "<time>  <decision>[ (<reason>)]  <tool>  <target>".
const HISTORY_LINE =
  /^(\S+) {2}(approved|denied|blocked by rule)(?: \((.+?)\))? {2}(\S+)(?: {2}(.*))?$/u;

export function parseCliApprovalHistory(stdout: string): CliApprovalEntry[] {
  const entries: CliApprovalEntry[] = [];
  for (const line of stdout.split('\n')) {
    const match = HISTORY_LINE.exec(line.trimEnd());
    if (match === null) continue;
    const [, timestamp, decision, reason, toolName, target] = match;
    if (timestamp === undefined || decision === undefined || toolName === undefined) continue;
    entries.push({
      timestamp,
      decision: decision as CliApprovalDecision,
      ...(reason === undefined ? {} : { reason }),
      toolName,
      target: target ?? '',
    });
  }
  return entries;
}

const TARGET_KEYS = ['command', 'path', 'file_path', 'url', 'query', 'pattern'] as const;

/** The CLI records a tool's input as JSON; people want the command, file or address in it. */
export function readableApprovalTarget(target: string): string {
  try {
    const value: unknown = JSON.parse(target);
    if (typeof value !== 'object' || value === null) return target;
    const fields = value as Record<string, unknown>;
    for (const key of TARGET_KEYS) {
      const field = fields[key];
      if (typeof field === 'string' && field !== '') return field;
    }
    const first = Object.values(fields).find((field) => typeof field === 'string' && field !== '');
    return typeof first === 'string' ? first : target;
  } catch {
    return target;
  }
}

/**
 * The decisions the AGI CLI recorded on this computer, from the CLI itself so
 * the file location and format stay the CLI's business. Undefined when the CLI
 * cannot be run, which the caller reports instead of showing an empty list.
 */
export async function readCliApprovalHistory(
  resolution: CliResolution,
  limit: number,
  run: RunApprovalHistory = runCliApprovalHistory,
): Promise<CliApprovalEntry[] | undefined> {
  if (!resolution.ok || resolution.path === '') return undefined;
  try {
    return parseCliApprovalHistory(await run(resolution.path, limit));
  } catch {
    return undefined;
  }
}
