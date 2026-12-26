import type { DiffStat } from '@agiworkforce/utils';
import * as vscode from 'vscode';
import { t } from '../l10n';
import { EXTENSION_ID } from '../platform/version';

const MAX_HOVER_LINES = 40;

export type ContentChange = Pick<vscode.TextDocumentContentChangeEvent, 'range' | 'text'>;

export function comparePositions(a: vscode.Position, b: vscode.Position): number {
  return a.line !== b.line ? a.line - b.line : a.character - b.character;
}

/** Where `position`, at or after the end of `change`, lands once `change` is applied. */
function shiftedPosition(position: vscode.Position, change: ContentChange): vscode.Position {
  const inserted = change.text.split('\n');
  const lineDelta = inserted.length - 1 - (change.range.end.line - change.range.start.line);
  if (position.line !== change.range.end.line) {
    return new vscode.Position(position.line + lineDelta, position.character);
  }
  const insertedEnd =
    (inserted.length === 1 ? change.range.start.character : 0) +
    inserted[inserted.length - 1]!.length;
  return new vscode.Position(
    position.line + lineDelta,
    insertedEnd + (position.character - change.range.end.character),
  );
}

/**
 * `range` after an edit elsewhere in its file: moved when the edit lies wholly before it, the same
 * when wholly after, and undefined when the edit touches it.
 */
export function rangeAfterChange(
  range: vscode.Range,
  change: ContentChange,
): vscode.Range | undefined {
  const before = comparePositions(change.range.end, range.start) <= 0;
  const after = comparePositions(change.range.start, range.end) >= 0;
  const touchesInsertion = range.isEmpty && comparePositions(change.range.end, range.start) === 0;
  if (!(before || after) || touchesInsertion) return undefined;
  return before
    ? new vscode.Range(shiftedPosition(range.start, change), shiftedPosition(range.end, change))
    : range;
}

/**
 * Lines compared with "\n" only: a reply and a Git object use it even where the file on disk ends
 * its lines with "\r\n", and every line would count as changed.
 */
export function withPlainLineEnds(text: string): string {
  return text.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');
}

export function changeCounts({ added, removed }: DiffStat): string {
  return [added > 0 ? `+${added}` : '', removed > 0 ? `\u2212${removed}` : '']
    .filter((part) => part !== '')
    .join(' ');
}

/** Lines of code for a hover. The text comes from files, so the hover stays untrusted. */
export function codeHover(
  heading: string,
  lines: readonly string[],
  languageId: string,
): vscode.MarkdownString {
  const shown = lines.slice(0, MAX_HOVER_LINES).join('\n');
  const longestFence = (shown.match(/`+/gu) ?? []).reduce(
    (longest, run) => Math.max(longest, run.length),
    2,
  );
  const fence = '`'.repeat(longestFence + 1);
  const hover = new vscode.MarkdownString();
  hover.appendMarkdown(`${heading}\n\n${fence}${languageId}\n${shown}\n${fence}`);
  if (lines.length > MAX_HOVER_LINES) {
    hover.appendMarkdown(`\n\n${t('editorChange.hoverMore')}`);
  }
  return hover;
}

/**
 * Whether this editor is one side of a comparison. VS Code colours the lines there itself, and a
 * second mark would double the colour.
 */
export function isComparisonSide(editor: vscode.TextEditor): boolean {
  if (editor.viewColumn !== undefined) return false;
  const uri = editor.document.uri.toString();
  return vscode.window.tabGroups.all.some(({ activeTab }) => {
    const input = activeTab?.input;
    return (
      input instanceof vscode.TabInputTextDiff &&
      (input.original.toString() === uri || input.modified.toString() === uri)
    );
  });
}

export function shownFileName(uri: vscode.Uri): string {
  return uri.path.split('/').at(-1) ?? uri.path;
}

interface ContributedKeybinding {
  command: string;
  key?: string;
  mac?: string;
}

const KEY_NAMES: Readonly<Record<string, string>> = {
  alt: 'Alt',
  cmd: 'Cmd',
  ctrl: 'Ctrl',
  enter: 'Enter',
  escape: 'Esc',
  shift: 'Shift',
};

/**
 * The keys the manifest binds to `command`. In a remote window this process runs on another
 * computer than the keyboard, so the platform is unknown and no keys are named.
 */
function commandKeys(command: string): string | undefined {
  if (vscode.env.remoteName !== undefined) return undefined;
  const manifest = vscode.extensions.getExtension(EXTENSION_ID)?.packageJSON as
    { contributes?: { keybindings?: ContributedKeybinding[] } } | undefined;
  const binding = manifest?.contributes?.keybindings?.find((entry) => entry.command === command);
  const mac = process.platform === 'darwin';
  const chord = mac ? (binding?.mac ?? binding?.key) : binding?.key;
  return chord
    ?.split('+')
    .map((part) => (mac && part === 'alt' ? 'Option' : (KEY_NAMES[part] ?? part.toUpperCase())))
    .join('+');
}

export function tooltipWithKeys(text: string, command: string): string {
  const keys = commandKeys(command);
  return keys === undefined ? text : t('editorChange.withKeys', { text, keys });
}

/** Puts the cursor on the nearest change after or before it, going round at the ends of the file. */
export function goToChange(
  editor: vscode.TextEditor,
  changeLines: readonly number[],
  direction: 'next' | 'previous',
): boolean {
  const lines = [...new Set(changeLines)].sort((a, b) => a - b);
  const cursor = editor.selection.active.line;
  const target =
    direction === 'next'
      ? (lines.find((line) => line > cursor) ?? lines[0])
      : (lines.filter((line) => line < cursor).at(-1) ?? lines.at(-1));
  if (target === undefined) return false;
  const position = new vscode.Position(target, 0);
  editor.selection = new vscode.Selection(position, position);
  editor.revealRange(
    new vscode.Range(position, position),
    vscode.TextEditorRevealType.InCenterIfOutsideViewport,
  );
  return true;
}
