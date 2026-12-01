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
  'folder',
] as const;
export type CloudCodeStepKind = (typeof CLOUD_CODE_STEP_KINDS)[number];

const TOOL_STEP_KINDS: Readonly<Record<string, CloudCodeStepKind>> = Object.freeze({
  run_command: 'command',
  execute_code: 'command',
  write_file: 'write',
  edit_file: 'edit',
  delete_file: 'delete',
  read_file: 'read',
  list_files: 'list',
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

const FILE_STEP_VERBS = { write: 'Wrote', edit: 'Edited', delete: 'Deleted' } as const;
const FILE_STEP_FALLBACKS = {
  write: 'Wrote a file',
  edit: 'Edited a file',
  delete: 'Deleted a file',
} as const;

const COMMAND_PREVIEW_CHARS = 80;
const EXIT_MARKER_LINE = /^\[exit (-?\d+|unknown)\]$/;
const FIRST_LINE = 0;
const FIRST_INDEX = 0;

function targetOfLabel(step: Pick<CloudCodeAgentStep, 'toolName' | 'label'>): string {
  const label = step.label ?? '';
  const prefix = `${step.toolName} `;
  return label.startsWith(prefix) ? label.slice(prefix.length) : '';
}

function commandPreview(label: string | null): string {
  const line = (label ?? '').split('\n')[FIRST_LINE]?.trim() ?? '';
  if (line === '') return 'a command';
  return line.length > COMMAND_PREVIEW_CHARS ? `${line.slice(0, COMMAND_PREVIEW_CHARS)}…` : line;
}

function showedOutput(output: string): boolean {
  return output.split('\n').some((line) => {
    const text = line.trim();
    return text !== '' && !EXIT_MARKER_LINE.test(text) && text !== '[stderr]';
  });
}

type SentenceStep = Pick<CloudCodeAgentStep, 'toolName' | 'label' | 'output' | 'isError'> & {
  change?: CloudCodeStepChange | null | undefined;
};

/** One plain sentence for one step, or null when the tool is not one this table knows. */
export function cloudCodeStepSentence(step: SentenceStep): string | null {
  if (step.change) return `${CLOUD_CODE_CHANGE_VERBS[step.change.kind]} ${step.change.path}`;
  const kind = cloudCodeStepKind(step.toolName);
  if (kind === null) return null;
  switch (kind) {
    case 'command': {
      const ran = `Ran ${commandPreview(step.label)}`;
      if (step.isError) return `${ran}, which failed`;
      return showedOutput(step.output) ? `${ran} and showed its output` : ran;
    }
    case 'read':
      return `Read ${targetOfLabel(step) || 'a file'}`;
    case 'list':
      return 'Listed the files';
    case 'folder':
      return `Created the folder ${targetOfLabel(step)}`.trimEnd();
    default: {
      const target = targetOfLabel(step);
      return target === '' ? FILE_STEP_FALLBACKS[kind] : `${FILE_STEP_VERBS[kind]} ${target}`;
    }
  }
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
export function cloudCodeTurnSummary(steps: readonly SentenceStep[]): string | null {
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

  const looked = kinds.filter((kind) => kind === 'read' || kind === 'list').length;
  if (looked > 0) parts.push(pluralOf(looked, 'looked at a file', 'looked through the project'));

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
