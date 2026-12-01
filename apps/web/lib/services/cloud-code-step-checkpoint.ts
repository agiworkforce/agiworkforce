import { EDIT_FILE_TOOL, WRITE_FILE_TOOL } from '@/lib/e2b/execution-tool-names';
import { confineWorkspacePath } from '@/lib/e2b/execution-tools';
import type { E2BExecutor } from '@/lib/e2b/types';

/** A file bigger than this is not kept, so no turn's record grows by more than this per file. */
export const CHECKPOINT_MAX_BYTES = 128 * 1024;
const TEST_EXISTS_COMMAND_TIMEOUT_MS = 10_000;
const FILE_EXISTS_EXIT_CODE = 0;
const FILE_MISSING_EXIT_CODE = 1;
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

async function fileExists(executor: E2BExecutor, absolute: string): Promise<boolean | null> {
  if (!executor.runCommand) return null;
  try {
    const result = await executor.runCommand({
      command: `test -e -- ${shellQuote(absolute)}`,
      timeoutMs: TEST_EXISTS_COMMAND_TIMEOUT_MS,
    });
    if (result.exitCode === FILE_EXISTS_EXIT_CODE) return true;
    return result.exitCode === FILE_MISSING_EXIT_CODE ? false : null;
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
    return {
      path,
      existed: true,
      content: new TextDecoder('utf-8', { fatal: true }).decode(content),
    };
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
