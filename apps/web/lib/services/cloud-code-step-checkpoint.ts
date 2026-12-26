import { EDIT_FILE_TOOL, WRITE_FILE_TOOL } from '@/lib/e2b/execution-tool-names';
import { confineWorkspacePath } from '@/lib/e2b/execution-tools';
import type { E2BExecutor } from '@/lib/e2b/types';

/** A file bigger than this is not kept, so no turn's record grows by more than this per file. */
export const CHECKPOINT_MAX_BYTES = 128 * 1024;
const EXISTS_COMMAND_TIMEOUT_MS = 10_000;
const PRESENT_MARKER = 'agi-file-present';
const ABSENT_MARKER = 'agi-file-absent';
const FILE_TOOLS: ReadonlySet<string> = new Set([WRITE_FILE_TOOL, EDIT_FILE_TOOL]);

export const CHECKPOINT_SKIP_REASONS = ['binary', 'oversized', 'unreadable'] as const;
export type CloudCodeCheckpointSkipReason = (typeof CHECKPOINT_SKIP_REASONS)[number];

/**
 * How one file stood before a step wrote it, kept so the turn can be undone:
 * it did not exist, it held this text, or it cannot be put back and says why.
 * `path` is the workspace-relative path the step resolved to.
 */
export type CloudCodeStepCheckpoint =
  | { path: string; existed: false }
  | { path: string; existed: true; content: string }
  | { path: string; skipped: CloudCodeCheckpointSkipReason };

export function isRestorableCheckpoint(
  checkpoint: CloudCodeStepCheckpoint,
): checkpoint is Exclude<CloudCodeStepCheckpoint, { skipped: CloudCodeCheckpointSkipReason }> {
  return !('skipped' in checkpoint);
}

function inWorkspace(workspacePath: string, relative: string): string {
  return `${workspacePath.replace(/\/+$/, '')}/${relative}`;
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

/**
 * The one spelling of a workspace path, so "./a.ts", "a.ts" and "src//a.ts"
 * name the same file whichever step or request used them; null where the path
 * escapes the workspace.
 */
export function normalizedWorkspacePath(raw: string): string | null {
  const confined = confineWorkspacePath(raw);
  if (confined === null) return null;
  const segments = confined.split('/').filter((segment) => segment !== '' && segment !== '.');
  return segments.length > 0 ? segments.join('/') : null;
}

/** The workspace-relative path a step's `path` argument names, or null where it escapes the workspace. */
export function checkpointPathFor(toolName: string, toolArgs: unknown): string | null {
  if (!FILE_TOOLS.has(toolName)) return null;
  if (!toolArgs || typeof toolArgs !== 'object' || Array.isArray(toolArgs)) return null;
  const raw = (toolArgs as Record<string, unknown>)['path'];
  return typeof raw === 'string' ? normalizedWorkspacePath(raw) : null;
}

/**
 * Whether a path exists, read from what the command prints rather than its exit
 * code: a sandbox that failed to run it reports a failing exit code too, and
 * that must never read as "the file is not there". Null when it cannot be told.
 */
async function fileExists(executor: E2BExecutor, absolute: string): Promise<boolean | null> {
  if (!executor.runCommand) return null;
  try {
    const result = await executor.runCommand({
      command: `if [ -e ${shellQuote(absolute)} ]; then echo ${PRESENT_MARKER}; else echo ${ABSENT_MARKER}; fi`,
      timeoutMs: EXISTS_COMMAND_TIMEOUT_MS,
    });
    const printed = result.stdout.trim();
    if (printed === PRESENT_MARKER) return true;
    return printed === ABSENT_MARKER ? false : null;
  } catch {
    return null;
  }
}

/**
 * What the file a write or edit step is about to change holds right now. Run
 * before the tool, because after it the earlier text is gone. Null for a tool
 * that writes no file. A file that cannot be read is never taken for a missing
 * one, since undoing that would delete it.
 */
export async function captureStepCheckpoint(
  executor: E2BExecutor,
  workspacePath: string,
  toolName: string,
  toolArgs: unknown,
): Promise<CloudCodeStepCheckpoint | null> {
  const path = checkpointPathFor(toolName, toolArgs);
  if (path === null) return null;
  const absolute = inWorkspace(workspacePath, path);

  let content: Uint8Array | null = null;
  try {
    content = (await executor.readFileBytes?.(absolute)) ?? null;
  } catch {
    content = null;
  }
  if (content === null) {
    const exists = await fileExists(executor, absolute);
    if (exists === false) return { path, existed: false };
    return { path, skipped: 'unreadable' };
  }
  if (content.byteLength > CHECKPOINT_MAX_BYTES) return { path, skipped: 'oversized' };
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(content);
    // The record cannot hold a NUL, and put back without it the file would differ.
    if (text.includes('\0')) return { path, skipped: 'binary' };
    return { path, existed: true, content: text };
  } catch {
    return { path, skipped: 'binary' };
  }
}

/** Puts one file back as the checkpoint recorded it: deleted if it was new, its earlier text if not. */
export async function restoreStepCheckpoint(
  executor: E2BExecutor,
  workspacePath: string,
  checkpoint: CloudCodeStepCheckpoint,
): Promise<void> {
  if (!isRestorableCheckpoint(checkpoint)) {
    throw new Error(`${checkpoint.path} cannot be undone: its earlier state was not kept.`);
  }
  const absolute = inWorkspace(workspacePath, checkpoint.path);
  const result = checkpoint.existed
    ? await executor.writeFile({ path: absolute, content: checkpoint.content })
    : await executor.removeFile?.(absolute);
  if (!result?.ok) {
    throw new Error(
      `${checkpoint.path} could not be put back${result?.error ? `: ${result.error}` : '.'}`,
    );
  }
}
