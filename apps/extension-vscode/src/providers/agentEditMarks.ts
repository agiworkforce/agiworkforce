import { createHash, randomUUID } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { diffLineBlocks } from '@agiworkforce/utils';
import * as vscode from 'vscode';
import { earlierTextUri } from '../features/sidebar-webview/developerOutput';
import { t } from '../l10n';
import { Config } from '../platform/config';
import {
  changeCounts,
  codeHover,
  comparePositions,
  rangeAfterChange,
  shownFileName,
  withPlainLineEnds,
  type ContentChange,
} from './editorChanges';

const MAX_FILES = 100;
const MAX_FILE_CHARS = 1_000_000;
const MAX_KEPT_CHARS = 16_000_000;

/** A run of lines the agent wrote. `start` follows the person's own edits elsewhere in the file. */
interface MarkedBlock {
  readonly id: string;
  readonly start: number;
  readonly oldLines: readonly string[];
  readonly newLines: readonly string[];
  /** Whether the reply left the file without any line, which an editor shows as one empty line. */
  readonly emptiedFile: boolean;
}

interface MarkedFile {
  readonly key: string;
  readonly uri: vscode.Uri;
  readonly before: string;
  readonly keptChars: number;
  /** The text the blocks were read from, or stood in when the document was last closed. */
  digest: string;
  /** Whether an open document holds that text, so the blocks stand where they say. */
  live: boolean;
  blocks: readonly MarkedBlock[];
  /** The edits reported while an undo is being written, which are followed once it is done. */
  held: Array<readonly ContentChange[]> | undefined;
  /** One undo at a time: the next one has to see where the last one left the lines. */
  undos: Promise<unknown>;
}

function digestOf(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function hasLines(document: vscode.TextDocument, start: number, lines: readonly string[]): boolean {
  return (
    start + lines.length <= document.lineCount &&
    lines.every((line, offset) => document.lineAt(start + offset).text === line)
  );
}

/**
 * `block` after the person's edits, or undefined once they changed what the agent wrote. Finding the
 * same lines at the same place afterwards proves nothing: lines such as "}" repeat, and the person's
 * own would pass for the agent's.
 */
function blockAfterChanges(
  block: MarkedBlock,
  changes: readonly ContentChange[],
): MarkedBlock | undefined {
  const { length } = block.newLines;
  const lastLine = block.newLines.at(-1);
  let { start } = block;
  for (const change of changes) {
    const addsLineAfter =
      lastLine !== undefined &&
      /^\r?\n/u.test(change.text) &&
      comparePositions(
        change.range.start,
        new vscode.Position(start + length - 1, lastLine.length),
      ) >= 0;
    if (addsLineAfter) continue;
    const moved = rangeAfterChange(new vscode.Range(start, 0, start + length, 0), change);
    if (moved === undefined || moved.start.character !== 0) return undefined;
    start = moved.start.line;
  }
  return start === block.start ? block : { ...block, start };
}

/** Where each block starts once the earlier lines of the `undone` ones are back. */
function startsAfterUndo(
  blocks: readonly MarkedBlock[],
  undone: ReadonlySet<string>,
): ReadonlyMap<string, number> {
  let shift = 0;
  return new Map(
    blocks.map(({ id, start, oldLines, newLines }) => {
      const next = start + shift;
      if (undone.has(id)) shift += oldLines.length - newLines.length;
      return [id, next];
    }),
  );
}

/** The edit that puts the earlier lines of `block` back, with the line break that goes with them. */
function earlierLinesEdit(
  document: vscode.TextDocument,
  { start, oldLines, newLines, emptiedFile }: MarkedBlock,
): { range: vscode.Range; text: string } {
  const lineBreak = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
  const text = oldLines.join(lineBreak);
  const lineEnd = (line: number): vscode.Position =>
    new vscode.Position(line, document.lineAt(line).text.length);
  const end = start + newLines.length;
  const from = new vscode.Position(start, 0);
  if (newLines.length > 0) {
    if (oldLines.length > 0) return { range: new vscode.Range(from, lineEnd(end - 1)), text };
    if (end < document.lineCount) {
      return { range: new vscode.Range(from, new vscode.Position(end, 0)), text };
    }
    return {
      range: new vscode.Range(start === 0 ? from : lineEnd(start - 1), lineEnd(end - 1)),
      text,
    };
  }
  if (start >= document.lineCount) {
    const last = lineEnd(document.lineCount - 1);
    return { range: new vscode.Range(last, last), text: `${lineBreak}${text}` };
  }
  return { range: new vscode.Range(from, from), text: emptiedFile ? text : `${text}${lineBreak}` };
}

async function readText(uri: vscode.Uri): Promise<string | undefined> {
  try {
    const data = await vscode.workspace.fs.readFile(uri);
    return data.byteLength > MAX_FILE_CHARS
      ? undefined
      : withPlainLineEnds(new TextDecoder().decode(data));
  } catch {
    return undefined;
  }
}

function marksOf(turn: { uri: vscode.Uri; before: string }, now: string): MarkedFile | undefined {
  const before = withPlainLineEnds(turn.before);
  if (before.includes('\0') || now.includes('\0')) return undefined;
  const blocks = diffLineBlocks(before, now);
  if (blocks.length === 0) return undefined;
  const key = randomUUID();
  return {
    key,
    uri: turn.uri,
    before,
    keptChars: before.length + now.length,
    digest: digestOf(now),
    live: false,
    held: undefined,
    undos: Promise.resolve(),
    blocks: blocks.map((block, index) => ({
      id: `${key}:${index}`,
      start: block.newStart,
      oldLines: block.oldLines,
      newLines: block.newLines,
      emptiedFile: now === '',
    })),
  };
}

function openFilesFirst<F extends { uri: vscode.Uri }>(files: readonly F[]): F[] {
  const open = new Set(vscode.workspace.textDocuments.map(({ uri }) => uri.toString()));
  const isOpen = ({ uri }: F): boolean => open.has(uri.toString());
  return [...files.filter(isOpen), ...files.filter((file) => !isOpen(file))];
}

/** The line that carries a block's links: its first, or the one that follows lines that went away. */
function rowLine(block: MarkedBlock, document: Pick<vscode.TextDocument, 'lineCount'>): number {
  return Math.min(block.start, Math.max(0, document.lineCount - 1));
}

/**
 * Marks in the editor what a reply already wrote to disk: new lines in the inserted colour, the
 * earlier lines in a hover, and Keep and Undo above each change. It writes nothing by itself.
 */
export class AgentEditMarks implements vscode.Disposable, vscode.CodeLensProvider {
  private readonly _files = new Map<string, MarkedFile>();
  private readonly _lensesChanged = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this._lensesChanged.event;
  private readonly _insertedLines = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: new vscode.ThemeColor('diffEditor.insertedLineBackground'),
    // Only the high contrast themes give this one a colour; the others draw no edge.
    borderColor: new vscode.ThemeColor('diffEditor.insertedTextBorder'),
    borderStyle: 'solid',
    borderWidth: '0 0 0 2px',
    overviewRulerColor: new vscode.ThemeColor('editorOverviewRuler.addedForeground'),
    overviewRulerLane: vscode.OverviewRulerLane.Full,
  });
  private readonly _removalPoint = vscode.window.createTextEditorDecorationType({
    overviewRulerColor: new vscode.ThemeColor('editorOverviewRuler.deletedForeground'),
    overviewRulerLane: vscode.OverviewRulerLane.Full,
  });
  private readonly _disposables: vscode.Disposable[];
  private _deletions: vscode.Disposable | undefined;
  private _turns: Promise<void> = Promise.resolve();
  private _inEditor = false;
  private _disposed = false;

  constructor() {
    this._disposables = [
      this._lensesChanged,
      this._insertedLines,
      this._removalPoint,
      vscode.workspace.onDidOpenTextDocument((document) => this._opened(document)),
      vscode.workspace.onDidCloseTextDocument((document) => this._closed(document)),
      vscode.workspace.onDidChangeTextDocument((event) => this._follow(event)),
      vscode.workspace.onDidDeleteFiles(({ files }) => this._forget(files)),
      vscode.workspace.onDidRenameFiles(({ files }) =>
        this._forget(files.map(({ oldUri }) => oldUri)),
      ),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration('agiWorkforce.markAgentEdits') && !Config.markAgentEdits()) {
          this._clear();
        }
      }),
      vscode.window.onDidChangeVisibleTextEditors(() => this._draw()),
      vscode.window.onDidChangeTextEditorViewColumn(() => {
        this._draw();
        this._syncContext();
      }),
      vscode.window.onDidChangeActiveTextEditor(() => this._syncContext()),
    ];
  }

  /**
   * Call when a reply ends, with every file it changed as that file stood before the reply. Leave
   * out files the reply created. A file marked by an earlier reply gets the marks of this one.
   */
  showTurn(files: ReadonlyArray<{ uri: vscode.Uri; before: string }>): Promise<void> {
    const turn = this._turns.then(() => this._markTurn(files));
    this._turns = turn.catch(() => undefined);
    return turn;
  }

  private async _markTurn(
    files: ReadonlyArray<{ uri: vscode.Uri; before: string }>,
  ): Promise<void> {
    if (!Config.markAgentEdits()) return;
    const marked: MarkedFile[] = [];
    let kept = 0;
    for (const file of openFilesFirst(files).slice(0, MAX_FILES)) {
      if (file.before.length > MAX_FILE_CHARS) continue;
      const now = await readText(file.uri);
      if (now === undefined) continue;
      kept += file.before.length + now.length;
      if (kept > MAX_KEPT_CHARS) break;
      const marks = marksOf(file, now);
      if (marks !== undefined) marked.push(marks);
      // Comparing is work without a pause, and every extension of the window waits for it.
      await setImmediate();
    }
    if (this._disposed || !Config.markAgentEdits()) return;
    for (const { uri } of files) this._files.delete(uri.toString());
    // The oldest go first when space runs out, so the open files go in last.
    for (const file of marked.reverse()) this._files.set(file.uri.toString(), file);
    this._dropOldest();
    for (const document of vscode.workspace.textDocuments) this._attach(document);
    this._publish();
  }

  private _dropOldest(): void {
    let kept = [...this._files.values()].reduce((sum, file) => sum + file.keptChars, 0);
    for (const [key, file] of this._files) {
      if (this._files.size <= MAX_FILES && kept <= MAX_KEPT_CHARS) return;
      kept -= file.keptChars;
      this._files.delete(key);
    }
  }

  private _attach(document: vscode.TextDocument): boolean {
    const file = this._files.get(document.uri.toString());
    if (file === undefined || file.live) return false;
    file.live = digestOf(withPlainLineEnds(document.getText())) === file.digest;
    return file.live;
  }

  private _opened(document: vscode.TextDocument): void {
    const key = document.uri.toString();
    if (!this._files.has(key)) return;
    if (!this._attach(document)) this._files.delete(key);
    this._publish();
  }

  private _closed(document: vscode.TextDocument): void {
    const file = this._files.get(document.uri.toString());
    if (file === undefined || !file.live) return;
    file.digest = digestOf(withPlainLineEnds(document.getText()));
    file.live = false;
    this._publish();
  }

  private _follow({ document, contentChanges }: vscode.TextDocumentChangeEvent): void {
    const key = document.uri.toString();
    const file = this._files.get(key);
    if (file === undefined) return;
    if (!file.live) {
      // VS Code can take a moment to load what the agent wrote into an open, unedited document.
      if (!document.isDirty && this._attach(document)) this._publish();
      return;
    }
    if (file.held === undefined) this._move(file, contentChanges);
    else if (contentChanges.length > 0) file.held.push(contentChanges);
  }

  private _move(file: MarkedFile, changes: readonly ContentChange[]): void {
    const blocks = file.blocks.flatMap((block) => blockAfterChanges(block, changes) ?? []);
    if (
      blocks.length === file.blocks.length &&
      blocks.every((block, index) => block === file.blocks[index])
    ) {
      return;
    }
    this._setBlocks(file, blocks);
  }

  private _setBlocks(file: MarkedFile, blocks: readonly MarkedBlock[]): void {
    file.blocks = blocks;
    if (blocks.length === 0 && this._files.get(file.uri.toString()) === file) {
      this._files.delete(file.uri.toString());
    }
    this._publish();
  }

  /** The marked files among `uris` and in the folders among them. */
  private _markedIn(uris: readonly vscode.Uri[]): string[] {
    const places = uris.map((uri) => uri.toString());
    return [...this._files.keys()].filter((key) =>
      places.some((place) => key === place || key.startsWith(`${place}/`)),
    );
  }

  private _forget(uris: readonly vscode.Uri[]): void {
    const keys = this._markedIn(uris);
    if (keys.length === 0) return;
    for (const key of keys) this._files.delete(key);
    this._publish();
  }

  private _clear(): void {
    if (this._files.size === 0) return;
    this._files.clear();
    this._publish();
  }

  /** The agent and the terminal delete files outside VS Code, which only a watcher reports. */
  private _watchDeletions(): void {
    if (this._files.size === 0) {
      this._deletions?.dispose();
      this._deletions = undefined;
      return;
    }
    if (this._deletions !== undefined) return;
    const watcher = vscode.workspace.createFileSystemWatcher('**/*', true, true, false);
    // A file replaced by a rename is reported as deleted too, so ask the disk.
    const listener = watcher.onDidDelete(async (uri) => {
      if (this._markedIn([uri]).length === 0) return;
      try {
        await vscode.workspace.fs.stat(uri);
      } catch {
        this._forget([uri]);
      }
    });
    this._deletions = vscode.Disposable.from(listener, watcher);
  }

  private _publish(): void {
    if (this._disposed) return;
    this._watchDeletions();
    this._lensesChanged.fire();
    this._draw();
    this._syncContext();
  }

  private _draw(): void {
    for (const editor of vscode.window.visibleTextEditors) {
      // A side of a comparison has no column, and VS Code colours its lines already.
      if (editor.viewColumn === undefined) continue;
      const { document } = editor;
      const inserted: vscode.DecorationOptions[] = [];
      const removed: vscode.DecorationOptions[] = [];
      for (const block of this._liveFile(document.uri)?.blocks ?? []) {
        if (block.newLines.length === 0) {
          const line = rowLine(block, document);
          removed.push({ range: new vscode.Range(line, 0, line, 0) });
          continue;
        }
        const last = block.start + block.newLines.length - 1;
        inserted.push({
          range: new vscode.Range(block.start, 0, last, document.lineAt(last).text.length),
          ...(block.oldLines.length === 0
            ? {}
            : {
                hoverMessage: codeHover(
                  t('editorChange.hoverBefore'),
                  block.oldLines,
                  document.languageId,
                ),
              }),
        });
      }
      editor.setDecorations(this._insertedLines, inserted);
      editor.setDecorations(this._removalPoint, removed);
    }
  }

  private _syncContext(): void {
    const active = vscode.window.activeTextEditor;
    const inEditor =
      active !== undefined &&
      active.viewColumn !== undefined &&
      this._liveFile(active.document.uri) !== undefined;
    if (inEditor === this._inEditor) return;
    this._inEditor = inEditor;
    void vscode.commands.executeCommand('setContext', 'agi-workforce.agentEditsInEditor', inEditor);
  }

  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    const file = this._liveFile(document.uri);
    if (file === undefined) return [];
    return file.blocks.flatMap((block, index) => {
      const line = rowLine(block, document);
      const range = new vscode.Range(line, 0, line, 0);
      return [
        ...this._blockLinks(block),
        ...(index === 0 && file.blocks.length > 1 ? this._fileLinks(file) : []),
      ].map((command) => new vscode.CodeLens(range, command));
    });
  }

  private _blockLinks(block: MarkedBlock): vscode.Command[] {
    const counts = changeCounts({
      added: block.newLines.length,
      removed: block.oldLines.length,
    });
    return [
      {
        title: t('editorChange.keep'),
        tooltip: t('editorChange.keepTip'),
        command: 'agi-workforce.keepAgentEdit',
        arguments: [block.id],
      },
      {
        title: t('editorChange.undo'),
        tooltip: t('editorChange.undoTip'),
        command: 'agi-workforce.undoAgentEdit',
        arguments: [block.id],
      },
      {
        title: t('editorChange.countsCompare', { counts }),
        tooltip: t('editorChange.compareTip'),
        command: 'agi-workforce.compareAgentEdit',
        arguments: [block.id],
      },
    ];
  }

  private _fileLinks({ uri, blocks }: MarkedFile): vscode.Command[] {
    return [
      {
        title: t('editorChange.keepAll', { count: blocks.length }),
        tooltip: t('editorChange.keepAllTip'),
        command: 'agi-workforce.keepAllAgentEdits',
        arguments: [uri],
      },
      {
        title: t('editorChange.undoAll', { count: blocks.length }),
        tooltip: t('editorChange.undoAllTip'),
        command: 'agi-workforce.undoAllAgentEdits',
        arguments: [uri],
      },
    ];
  }

  private _liveFile(uri: vscode.Uri | undefined): MarkedFile | undefined {
    const file = uri === undefined ? undefined : this._files.get(uri.toString());
    return file?.live === true ? file : undefined;
  }

  /** The block a link names, or without a name the one the cursor is in. */
  private _find(blockId: string | undefined): { file: MarkedFile; block: MarkedBlock } | undefined {
    if (blockId !== undefined) {
      for (const file of this._files.values()) {
        const block = file.live ? file.blocks.find(({ id }) => id === blockId) : undefined;
        if (block !== undefined) return { file, block };
      }
      return undefined;
    }
    const editor = vscode.window.activeTextEditor;
    const file = this._liveFile(editor?.document.uri);
    if (editor === undefined || file === undefined) return undefined;
    const cursor = editor.selection.active.line;
    const block = file.blocks.find((candidate) => {
      const first = rowLine(candidate, editor.document);
      return first <= cursor && cursor < first + Math.max(1, candidate.newLines.length);
    });
    return block === undefined ? undefined : { file, block };
  }

  private _findFile(uri: vscode.Uri | undefined): MarkedFile | undefined {
    const file = this._liveFile(uri ?? vscode.window.activeTextEditor?.document.uri);
    if (file === undefined) {
      void vscode.window.showWarningMessage(
        t('editorChange.noneInFile', { product: PRODUCT_NAMES.code }),
      );
    }
    return file;
  }

  keep(blockId?: string): void {
    const found = this._find(blockId);
    if (found !== undefined) {
      this._setBlocks(
        found.file,
        found.file.blocks.filter((block) => block !== found.block),
      );
    } else if (blockId === undefined) {
      void vscode.window.showWarningMessage(
        t('editorChange.noneAtCursor', { product: PRODUCT_NAMES.code }),
      );
    }
  }

  keepAll(uri?: vscode.Uri): void {
    const file = this._findFile(uri);
    if (file !== undefined) this._setBlocks(file, []);
  }

  async undo(blockId?: string): Promise<boolean> {
    const found = this._find(blockId);
    if (found !== undefined) return this._putBack(found.file, [found.block.id]);
    void vscode.window.showWarningMessage(
      t(blockId === undefined ? 'editorChange.noneAtCursor' : 'editorChange.undoStale', {
        product: PRODUCT_NAMES.code,
      }),
    );
    return false;
  }

  async undoAll(uri?: vscode.Uri): Promise<boolean> {
    const file = this._findFile(uri);
    return file === undefined
      ? false
      : this._putBack(
          file,
          file.blocks.map(({ id }) => id),
        );
  }

  private _putBack(file: MarkedFile, ids: readonly string[]): Promise<boolean> {
    const undo = file.undos.then(() => this._putBackNow(file, new Set(ids)));
    file.undos = undo.catch(() => undefined);
    return undo;
  }

  private async _putBackNow(file: MarkedFile, ids: ReadonlySet<string>): Promise<boolean> {
    const uri = file.uri.toString();
    const blocks = file.blocks.filter(({ id }) => ids.has(id));
    const document = vscode.workspace.textDocuments.find(
      (candidate) => candidate.uri.toString() === uri,
    );
    if (
      document === undefined ||
      !file.live ||
      blocks.length < ids.size ||
      !blocks.every((block) => hasLines(document, block.start, block.newLines))
    ) {
      void vscode.window.showWarningMessage(
        t('editorChange.undoStale', { product: PRODUCT_NAMES.code }),
      );
      return false;
    }
    const edit = new vscode.WorkspaceEdit();
    for (const block of blocks) {
      const { range, text } = earlierLinesEdit(document, block);
      edit.replace(file.uri, range, text);
    }
    const starts = startsAfterUndo(file.blocks, ids);
    const wasSaved = !document.isDirty;
    const held: Array<readonly ContentChange[]> = [];
    file.held = held;
    const applied = await vscode.workspace.applyEdit(edit).then(
      (done) => done,
      () => false,
    );
    file.held = undefined;
    if (applied) {
      this._setBlocks(
        file,
        file.blocks
          .filter(({ id }) => !ids.has(id))
          .map((block) => ({ ...block, start: starts.get(block.id) ?? block.start })),
      );
    }
    // VS Code refuses the write once the document has changed, so the first report is the write.
    for (const changes of applied ? held.slice(1) : held) this._move(file, changes);
    if (!applied) {
      void vscode.window.showWarningMessage(
        t('editorChange.undoFailed', { product: PRODUCT_NAMES.code }),
      );
      return false;
    }
    // The agent and the terminal read the disk. Text of the person's own waits for them to save it.
    if (wasSaved && held.length <= 1) await document.save();
    return true;
  }

  /** Compares the file with its text from before the reply, at the named block or the cursor's. */
  async compare(blockId?: string): Promise<void> {
    const found = this._find(blockId);
    const file = found?.file ?? this._findFile(undefined);
    if (file === undefined) return;
    const line = found?.block.start;
    await vscode.commands.executeCommand(
      'vscode.diff',
      earlierTextUri(file.uri, file.before, file.key),
      file.uri,
      t('editorChange.comparedTitle', { file: shownFileName(file.uri) }),
      {
        preview: false,
        ...(line === undefined ? {} : { selection: new vscode.Range(line, 0, line, 0) }),
      },
    );
  }

  /** The first line of each marked change in an open file, in order. */
  changeLines(document: vscode.TextDocument): number[] {
    return (this._liveFile(document.uri)?.blocks ?? []).map((block) => rowLine(block, document));
  }

  dispose(): void {
    this._disposed = true;
    this._files.clear();
    this._deletions?.dispose();
    for (const disposable of this._disposables) disposable.dispose();
  }
}
