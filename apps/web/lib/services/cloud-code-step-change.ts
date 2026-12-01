import type { CloudCodeChangeKind, CloudCodeStepChange } from '@agiworkforce/types';

import { EDIT_FILE_TOOL, WRITE_FILE_TOOL } from '@/lib/e2b/execution-tool-names';
import { CLOUD_CODE_DELETE_FILE_TOOL } from './cloud-code-result';

/** What a coding-agent runtime reports for a file it made or changed, as the step output. */
const RUNTIME_ADDED_KIND = 'add';
const RUNTIME_UPDATED_KIND = 'update';
/** Longer than this and a step's diff is cut with a note, so one big file cannot bloat a turn's record. */
const MAX_DIFF_LINES = 300;
const NEWLINE = '\n';

function lineCount(text: string): number {
  if (text === '') return 0;
  return (text.endsWith(NEWLINE) ? text.slice(0, -1) : text).split(NEWLINE).length;
}

function diffLines(text: string, marker: '+' | '-'): string[] {
  if (text === '') return [];
  return (text.endsWith(NEWLINE) ? text.slice(0, -1) : text)
    .split(NEWLINE)
    .map((line) => `${marker}${line}`);
}

function boundedDiff(header: string, lines: string[]): string {
  const shown = lines.slice(0, MAX_DIFF_LINES);
  const hidden = lines.length - shown.length;
  return [header, ...shown, ...(hidden > 0 ? [` … ${hidden} more lines`] : [])].join(NEWLINE);
}

function textArgument(args: Record<string, unknown>, key: string): string | null {
  const value = args[key];
  return typeof value === 'string' ? value : null;
}

function runtimeKind(output: string): CloudCodeChangeKind {
  const reported = output.trim();
  if (reported === RUNTIME_ADDED_KIND) return 'created';
  if (reported === RUNTIME_UPDATED_KIND) return 'edited';
  return 'wrote';
}

/**
 * What one finished step did to a file, read from the arguments the agent
 * called its tool with, or null for a step that changed nothing (a read, a
 * command, a failed write). The counts are the lines the agent wrote and
 * replaced; where a runtime reports only that a file changed, they are null
 * rather than invented.
 */
export function agentStepChange(
  toolName: string,
  toolArgs: unknown,
  result: { output: string; isError: boolean },
): CloudCodeStepChange | null {
  if (result.isError) return null;
  if (!toolArgs || typeof toolArgs !== 'object' || Array.isArray(toolArgs)) return null;
  const args = toolArgs as Record<string, unknown>;
  const path = textArgument(args, 'path');
  if (path === null || path === '') return null;

  if (toolName === CLOUD_CODE_DELETE_FILE_TOOL) {
    return { path, kind: 'deleted', added: null, removed: null, diff: '' };
  }

  if (toolName === WRITE_FILE_TOOL) {
    const content = textArgument(args, 'content');
    if (content === null) {
      return {
        path,
        kind: runtimeKind(result.output),
        added: null,
        removed: null,
        diff: '',
      };
    }
    const added = lineCount(content);
    return {
      path,
      kind: 'wrote',
      added,
      removed: null,
      diff: boundedDiff(`@@ +1,${added} @@`, diffLines(content, '+')),
    };
  }

  if (toolName === EDIT_FILE_TOOL) {
    const oldText = textArgument(args, 'old_text');
    const newText = textArgument(args, 'new_text');
    if (oldText === null || newText === null) return null;
    return {
      path,
      kind: 'edited',
      added: lineCount(newText),
      removed: lineCount(oldText),
      diff: boundedDiff('@@ edit @@', [...diffLines(oldText, '-'), ...diffLines(newText, '+')]),
    };
  }

  return null;
}
