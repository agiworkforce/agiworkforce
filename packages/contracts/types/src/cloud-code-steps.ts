import { cloudCodeCommandRanLabel } from './cloud-code';
import type { CloudCodeAgentStep } from './cloud-code';

/**
 * How a Code step reads to a person. The agent's tools have raw names
 * (`write_file`, `run_command`); this is the one place that says what each of
 * them is in plain words, so the web transcript, the mobile one and the
 * extension all describe a step the same way.
 */
export const CLOUD_CODE_STEP_KINDS = [
  'command',
  'write',
  'edit',
  'delete',
  'read',
  'list',
  'search',
  'web-search',
  'web-page',
  'folder',
] as const;
export type CloudCodeStepKind = (typeof CLOUD_CODE_STEP_KINDS)[number];

/** The cloud agent's tools and the CLI's, by the names each of them reports. */
const TOOL_STEP_KINDS: Readonly<Record<string, CloudCodeStepKind>> = Object.freeze({
  run_command: 'command',
  execute_code: 'command',
  powershell: 'command',
  write_file: 'write',
  edit_file: 'edit',
  multiedit: 'edit',
  notebook_edit: 'edit',
  delete_file: 'delete',
  read_file: 'read',
  list_files: 'list',
  list_directory: 'list',
  search_files: 'search',
  grep_files: 'search',
  glob: 'search',
  web_search: 'web-search',
  web_fetch: 'web-page',
  create_folder: 'folder',
});

/** Null for a tool this table does not know, which the transcript then shows as it is named. */
export function cloudCodeStepKind(toolName: string): CloudCodeStepKind | null {
  return TOOL_STEP_KINDS[toolName] ?? null;
}

/**
 * What a step did to one file. `created` is only claimed where the runtime
 * said the file was new; a plain write cannot tell a new file from an
 * overwritten one, so it is `wrote`. A count is null where the runtime did not
 * report one, and is never guessed.
 */
export const CLOUD_CODE_CHANGE_KINDS = ['created', 'wrote', 'edited', 'deleted'] as const;
export type CloudCodeChangeKind = (typeof CLOUD_CODE_CHANGE_KINDS)[number];

export interface CloudCodeStepChange {
  path: string;
  kind: CloudCodeChangeKind;
  added: number | null;
  removed: number | null;
  /** True when how the file stood before the turn was kept, so Undo can put it back. */
  undoable?: boolean;
  /** Unified-diff lines (`@@`, `+`, `-`, space) of what the step wrote, bounded; empty when unknown. */
  diff: string;
}

export const CLOUD_CODE_CHANGE_VERBS: Readonly<Record<CloudCodeChangeKind, string>> = Object.freeze(
  {
    created: 'Created',
    wrote: 'Wrote',
    edited: 'Edited',
    deleted: 'Deleted',
  },
);

interface StepVerbs {
  done: string;
  doing: string;
  /** What the step was about when it did not name its target. */
  something: string;
}

const STEP_VERBS: Readonly<Record<CloudCodeStepKind, StepVerbs>> = Object.freeze({
  command: { done: 'Ran', doing: 'Running', something: 'a command' },
  write: { done: 'Wrote', doing: 'Writing', something: 'a file' },
  edit: { done: 'Edited', doing: 'Editing', something: 'a file' },
  delete: { done: 'Deleted', doing: 'Deleting', something: 'a file' },
  read: { done: 'Read', doing: 'Reading', something: 'a file' },
  list: { done: 'Listed', doing: 'Listing', something: 'the files' },
  search: { done: 'Searched', doing: 'Searching', something: 'the files' },
  'web-search': { done: 'Searched', doing: 'Searching', something: 'the web' },
  'web-page': { done: 'Opened', doing: 'Opening', something: 'a web page' },
  folder: { done: 'Created', doing: 'Creating', something: 'a folder' },
});

const FIRST_LINE = 0;
const FIRST_INDEX = 0;

/** The CLI's stand-in summary for a call that named nothing, like "Running lsp diagnostics". */
function isStandInLabel(toolName: string, label: string): boolean {
  return label === `Running ${toolName.replace(/[_-]/g, ' ')}`;
}

/** What the step names: the first line of its command, its path or its search, or null. */
function targetOfStep(step: Pick<CloudCodeAgentStep, 'toolName' | 'label'>): string | null {
  const label = step.label ?? '';
  if (label === step.toolName || isStandInLabel(step.toolName, label)) return null;
  const prefix = `${step.toolName} `;
  const target = label.startsWith(prefix) ? label.slice(prefix.length) : label;
  return target.split('\n')[FIRST_LINE]?.trim() || null;
}

export interface CloudCodeStepWords {
  /** Null for a tool the table does not know, which keeps its own name. */
  verb: string | null;
  /** The same verb while the step is still running. */
  doing: string | null;
  text: string;
  /** Whether `text` is a path, a command or a name rather than words. */
  isLiteral: boolean;
}

type WordedStep = Pick<CloudCodeAgentStep, 'toolName' | 'label'> & {
  change?: CloudCodeStepChange | null | undefined;
};

/** One step as a verb and what it was done to. */
export function cloudCodeStepWords(step: WordedStep): CloudCodeStepWords {
  const kind = cloudCodeStepKind(step.toolName);
  if (step.change) {
    return {
      verb: CLOUD_CODE_CHANGE_VERBS[step.change.kind],
      doing: kind === null ? null : STEP_VERBS[kind].doing,
      text: step.change.path,
      isLiteral: true,
    };
  }
  const target = targetOfStep(step);
  if (kind === null) {
    return { verb: null, doing: null, text: target ?? step.toolName, isLiteral: target === null };
  }
  const { done, doing, something } = STEP_VERBS[kind];
  return { verb: done, doing, text: target ?? something, isLiteral: target !== null };
}

export interface CloudCodeChangeTotals {
  files: number;
  added: number;
  removed: number;
}

/** What a turn's steps changed, as the total the summary line shows after it. */
export function cloudCodeChangeTotals(
  steps: readonly Pick<CloudCodeAgentStep, 'change'>[],
): CloudCodeChangeTotals {
  const paths = new Set<string>();
  let added = 0;
  let removed = 0;
  for (const { change } of steps) {
    if (!change) continue;
    paths.add(change.path);
    added += change.added ?? 0;
    removed += change.removed ?? 0;
  }
  return { files: paths.size, added, removed };
}

const MAX_NAMED_FILES = 2;

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function pluralOf(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

/**
 * The one line a turn's steps fold into, like "Created hello.py, ran a command".
 * Null when the turn has no step this table can say anything about.
 */
export function cloudCodeTurnSummary(steps: readonly WordedStep[]): string | null {
  const parts: string[] = [];

  const changedPaths: string[] = [];
  const changeVerbs = new Set<string>();
  for (const { change } of steps) {
    if (!change) continue;
    if (!changedPaths.includes(change.path)) changedPaths.push(change.path);
    changeVerbs.add(CLOUD_CODE_CHANGE_VERBS[change.kind]);
  }
  if (changedPaths.length > MAX_NAMED_FILES) {
    parts.push(`Changed ${changedPaths.length} files`);
  } else if (changedPaths.length > 0) {
    const verb = changeVerbs.size === 1 ? [...changeVerbs][FIRST_INDEX] : 'Changed';
    parts.push(`${verb} ${changedPaths.join(' and ')}`);
  }

  const kinds = steps.map((step) => (step.change ? null : cloudCodeStepKind(step.toolName)));
  const commands = kinds.filter((kind) => kind === 'command').length;
  if (commands > 0) parts.push(lowerFirst(cloudCodeCommandRanLabel(commands)));

  const looked = kinds.filter(
    (kind) => kind === 'read' || kind === 'list' || kind === 'search',
  ).length;
  if (looked > 0) parts.push(pluralOf(looked, 'looked at a file', 'looked through the project'));

  const web = kinds.filter((kind) => kind === 'web-search' || kind === 'web-page').length;
  if (web > 0) parts.push('looked on the web');

  const folders = kinds.filter((kind) => kind === 'folder').length;
  if (folders > 0) parts.push(pluralOf(folders, 'made a folder', `made ${folders} folders`));

  const unknown = steps.filter((step) => !step.change && cloudCodeStepKind(step.toolName) === null);
  if (unknown.length > 0) {
    parts.push(pluralOf(unknown.length, 'used a tool', `used ${unknown.length} tools`));
  }

  if (parts.length === 0) return null;
  const [first = '', ...rest] = parts;
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest.map(lowerFirst)].join(', ');
}
