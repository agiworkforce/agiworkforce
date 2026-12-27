import { PRODUCT_NAMES } from '@agiworkforce/types';
import { diffLineBlocks, diffStat, type DiffBlock } from '@agiworkforce/utils';
import * as vscode from 'vscode';
import { noticeText } from '../platform/noticeText';
import { t } from '../l10n';
import { PROPOSAL_SCHEME, standInUri } from '../platform/lastTextEditor';
import {
  changeCounts,
  codeHover,
  comparePositions,
  isComparisonSide,
  rangeAfterChange,
  shownFileName,
  tooltipWithKeys,
  withPlainLineEnds,
  type ContentChange,
} from './editorChanges';

const MAX_REJECTED_STASH = 50;
/** No document has this version, so an insertion that carries it stays refused. */
const TOUCHED_VERSION = -1;
const STALE_DIFF_MESSAGE = `${PRODUCT_NAMES.code}: this file changed since the edit was proposed, so nothing was applied. Ask again to get a fresh edit.`;

export interface DiffSession {
  readonly id: string;
  readonly uri: vscode.Uri;
  readonly range: vscode.Range;
  readonly originalText: string;
  /// The document version up to which the range was followed. An insertion has no original text to
  /// compare, so this is its only evidence: an edit that touches the insertion point ends it for good.
  readonly documentVersion?: number;
  readonly newText: string;
  /// What the proposal changes, line numbers counted from the first line of `range`.
  readonly blocks: readonly DiffBlock[];
  readonly filePath?: string;
  readonly batchId?: string;
}

function rangesConflict(a: vscode.Range, b: vscode.Range): boolean {
  const reachesOther =
    comparePositions(a.start, b.end) <= 0 && comparePositions(b.start, a.end) <= 0;
  if (!reachesOther) return false;
  if (a.isEmpty || b.isEmpty) return true;
  return comparePositions(a.start, b.end) < 0 && comparePositions(b.start, a.end) < 0;
}

function isStaleIn(session: DiffSession, document: vscode.TextDocument): boolean {
  if (session.documentVersion === TOUCHED_VERSION) return true;
  if (session.range.isEmpty) {
    const version = (document as { version?: number }).version;
    return (
      version !== undefined &&
      session.documentVersion !== undefined &&
      version !== session.documentVersion
    );
  }
  return document.getText(session.range) !== session.originalText;
}

/**
 * `session` after an edit elsewhere in its file: moved when the edit lies wholly before it,
 * unchanged when wholly after, and left as it was when the edit touches its lines, which the
 * stale check then refuses (VSCODE-APPLY-CODE-STALE-RANGES-01). A touched insertion stays refused,
 * whatever is edited later.
 */
export function sessionAfterChange<S extends Pick<DiffSession, 'range' | 'documentVersion'>>(
  session: S,
  change: ContentChange,
  documentVersion: number | undefined,
): S {
  if (session.documentVersion === TOUCHED_VERSION) return session;
  const range = rangeAfterChange(session.range, change);
  if (range === undefined) {
    return session.range.isEmpty ? { ...session, documentVersion: TOUCHED_VERSION } : session;
  }
  return {
    ...session,
    range,
    ...(session.documentVersion === undefined || documentVersion === undefined
      ? {}
      : { documentVersion }),
  };
}

interface BulkAcceptOutcome {
  stale: number;
  conflicting: number;
  failed: number;
}

/**
 * A line break at the end of the replaced text belongs to the line before it, and one that opens
 * an insertion only ends the line the code goes after. Counted as lines they would add an empty
 * one to every total.
 */
function proposalBlocks(range: vscode.Range, originalText: string, newText: string): DiffBlock[] {
  let before = withPlainLineEnds(originalText);
  let after = withPlainLineEnds(newText);
  if (before === '' && range.start.character > 0) after = after.replace(/^\n/u, '');
  if (before === '' || after === '' || before.endsWith('\n')) {
    before = before.replace(/\n$/u, '');
    after = after.replace(/\n$/u, '');
  }
  return diffLineBlocks(before, after);
}

function proposalUri(session: Pick<DiffSession, 'id' | 'uri'>): vscode.Uri {
  return standInUri(session.uri, PROPOSAL_SCHEME, session.id);
}

function isProposal(uri: vscode.Uri): boolean {
  return uri.scheme === PROPOSAL_SCHEME;
}

/** The lines that go away, and the places where new ones come in with nothing leaving. */
function sessionMarks(
  session: Pick<DiffSession, 'range' | 'blocks'>,
  document: Pick<vscode.TextDocument, 'lineCount' | 'lineAt' | 'languageId'>,
): { removed: vscode.DecorationOptions[]; inserted: vscode.DecorationOptions[] } {
  const lastLine = Math.max(0, document.lineCount - 1);
  const removed: vscode.DecorationOptions[] = [];
  const inserted: vscode.DecorationOptions[] = [];
  for (const block of session.blocks) {
    const first = session.range.start.line + block.oldStart;
    if (block.oldLines.length === 0) {
      const line = Math.min(first, lastLine);
      inserted.push({ range: new vscode.Range(line, 0, line, 0) });
      continue;
    }
    const hoverMessage =
      block.newLines.length === 0
        ? undefined
        : codeHover(t('editorChange.hoverProposed'), block.newLines, document.languageId);
    const last = Math.min(first + block.oldLines.length - 1, lastLine);
    for (let line = first; line <= last; line += 1) {
      removed.push({
        range: new vscode.Range(line, 0, line, document.lineAt(line).text.length),
        ...(hoverMessage === undefined ? {} : { hoverMessage }),
      });
    }
  }
  return { removed, inserted };
}

export class DiffCodeLensProvider implements vscode.CodeLensProvider {
  private readonly _onDidChangeCodeLenses = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this._onDidChangeCodeLenses.event;
  private _sessions: ReadonlyMap<string, DiffSession> = new Map();

  refresh(sessions: ReadonlyMap<string, DiffSession>): void {
    this._sessions = sessions;
    this._onDidChangeCodeLenses.fire();
  }

  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    const uri = document.uri.toString();
    const waiting = [...this._sessions.values()]
      .filter((session) => session.uri.toString() === uri)
      .sort((a, b) => comparePositions(a.range.start, b.range.start));
    const seenBatches = new Set<string>();
    return waiting.flatMap((session, index) => {
      const line = session.range.start.line;
      const range = new vscode.Range(line, 0, line, 0);
      return [
        ...this._proposalLinks(session),
        ...(index === 0 && waiting.length > 1 ? this._fileLinks(document.uri, waiting.length) : []),
        ...this._batchLinks(session, waiting, seenBatches),
      ].map((command) => new vscode.CodeLens(range, command));
    });
  }

  private _proposalLinks(session: DiffSession): vscode.Command[] {
    const counts = changeCounts(diffStat(session.blocks));
    return [
      {
        title: t('editorChange.accept'),
        tooltip: tooltipWithKeys(t('editorChange.acceptTip'), 'agi-workforce.acceptDiff'),
        command: 'agi-workforce.acceptDiff',
        arguments: [session.id],
      },
      {
        title: t('editorChange.reject'),
        tooltip: tooltipWithKeys(t('editorChange.rejectTip'), 'agi-workforce.rejectDiff'),
        command: 'agi-workforce.rejectDiff',
        arguments: [session.id],
      },
      {
        title:
          counts === ''
            ? t('editorChange.showChange')
            : t('editorChange.countsShowChange', { counts }),
        tooltip: t('editorChange.showChangeTip'),
        command: 'agi-workforce.showProposedChange',
        arguments: [session.id],
      },
    ];
  }

  private _fileLinks(uri: vscode.Uri, count: number): vscode.Command[] {
    return [
      {
        title: t('editorChange.acceptAll', { count }),
        tooltip: t('editorChange.acceptAllTip'),
        command: 'agi-workforce.acceptAllDiffs',
        arguments: [uri],
      },
      {
        title: t('editorChange.rejectAll', { count }),
        tooltip: t('editorChange.rejectAllTip'),
        command: 'agi-workforce.rejectAllDiffs',
        arguments: [uri],
      },
    ];
  }

  private _batchLinks(
    session: DiffSession,
    waiting: readonly DiffSession[],
    seen: Set<string>,
  ): vscode.Command[] {
    const { batchId } = session;
    if (batchId === undefined || seen.has(batchId)) return [];
    seen.add(batchId);
    const batch = [...this._sessions.values()].filter((other) => other.batchId === batchId);
    const isWholeFile =
      batch.length === waiting.length && batch.every((other) => waiting.includes(other));
    if (batch.length < 2 || isWholeFile) return [];
    return [
      {
        title: t('editorChange.acceptReply', { count: batch.length }),
        tooltip: t('editorChange.acceptReplyTip'),
        command: 'agi-workforce.acceptBatch',
        arguments: [batchId],
      },
      {
        title: t('editorChange.rejectReply', { count: batch.length }),
        tooltip: t('editorChange.rejectReplyTip'),
        command: 'agi-workforce.rejectBatch',
        arguments: [batchId],
      },
    ];
  }

  dispose(): void {
    this._onDidChangeCodeLenses.dispose();
  }
}

export class DiffDecorationProvider implements vscode.Disposable {
  private readonly _removedLines: vscode.TextEditorDecorationType;
  private readonly _insertionPoint: vscode.TextEditorDecorationType;
  private readonly _proposalChanged = new vscode.EventEmitter<vscode.Uri>();
  private readonly _activeDiffs = new Map<string, DiffSession>();
  private _rejectedStash: DiffSession[] = [];
  private _nextId = 0;
  readonly codeLensProvider: DiffCodeLensProvider;
  private readonly _disposables: vscode.Disposable[] = [];

  constructor() {
    this._removedLines = vscode.window.createTextEditorDecorationType({
      isWholeLine: true,
      backgroundColor: new vscode.ThemeColor('diffEditor.removedLineBackground'),
      overviewRulerColor: new vscode.ThemeColor('editorOverviewRuler.deletedForeground'),
      overviewRulerLane: vscode.OverviewRulerLane.Full,
    });
    this._insertionPoint = vscode.window.createTextEditorDecorationType({
      overviewRulerColor: new vscode.ThemeColor('editorOverviewRuler.addedForeground'),
      overviewRulerLane: vscode.OverviewRulerLane.Full,
    });

    this.codeLensProvider = new DiffCodeLensProvider();
    this._disposables.push(
      this._removedLines,
      this._insertionPoint,
      this._proposalChanged,
      this.codeLensProvider,
      vscode.window.onDidChangeActiveTextEditor((e) => {
        if (e !== undefined) this._applyDecorationsToEditor(e);
        this._syncCursorContext();
      }),
      vscode.window.onDidChangeVisibleTextEditors((editors) => {
        for (const editor of editors) this._applyDecorationsToEditor(editor);
      }),
      vscode.window.onDidChangeTextEditorSelection(() => this._syncCursorContext()),
      vscode.window.tabGroups.onDidChangeTabs(() => this._syncCursorContext()),
      vscode.workspace.onDidCloseTextDocument((document) => {
        // A new language is reported as a close too, but then the document is still an open one.
        if (!vscode.workspace.textDocuments.includes(document)) {
          this._clearSessionsForUri(document.uri);
        }
      }),
      vscode.workspace.onDidChangeTextDocument((event) => this._followDocumentChange(event)),
      vscode.workspace.registerTextDocumentContentProvider(PROPOSAL_SCHEME, {
        onDidChange: this._proposalChanged.event,
        provideTextDocumentContent: (uri) => this._proposedDocumentText(uri),
      }),
    );
  }

  private _diffUnderCursor = false;

  private _syncCursorContext(): void {
    const underCursor = this.currentSession() !== undefined;
    if (underCursor === this._diffUnderCursor) return;
    this._diffUnderCursor = underCursor;
    void vscode.commands.executeCommand('setContext', 'agi-workforce.diffUnderCursor', underCursor);
  }

  showDiff(
    editor: vscode.TextEditor,
    originalText: string,
    newText: string,
    range: vscode.Range,
    options?: {
      filePath?: string;
      batchId?: string;
    },
  ): DiffSession {
    const id = `diff-${++this._nextId}`;
    const documentVersion = (editor.document as { version?: number }).version;
    const session: DiffSession = {
      id,
      uri: editor.document.uri,
      range,
      originalText,
      newText,
      ...(documentVersion === undefined ? {} : { documentVersion }),
      blocks: proposalBlocks(range, originalText, newText),
      ...(options?.filePath !== undefined ? { filePath: options.filePath } : {}),
      ...(options?.batchId !== undefined ? { batchId: options.batchId } : {}),
    };

    this._activeDiffs.set(id, session);
    this._applyDecorationsToEditor(editor);
    this.codeLensProvider.refresh(this._activeDiffs);
    void vscode.commands.executeCommand('setContext', 'agi-workforce.hasDiff', true);
    this._syncCursorContext();
    this._openComparison(session, editor.viewColumn, true);
    return session;
  }

  /** Opens the comparison of one proposal: the given one, or the one the person is at. */
  showComparison(sessionId?: string): boolean {
    const session =
      sessionId === undefined ? this.currentSession() : this._activeDiffs.get(sessionId);
    if (session === undefined) return false;
    this._openComparison(session, undefined, false);
    return true;
  }

  /**
   * A tab of its own, never the preview tab: in the same column that would replace the file the
   * person was reading, and closing the comparison would leave them without it.
   */
  private _openComparison(
    session: DiffSession,
    viewColumn: vscode.ViewColumn | undefined,
    preserveFocus: boolean,
  ): void {
    void vscode.commands.executeCommand(
      'vscode.diff',
      session.uri,
      proposalUri(session),
      t('editorChange.proposedTitle', { file: shownFileName(session.uri) }),
      { preview: false, preserveFocus, viewColumn: viewColumn ?? vscode.ViewColumn.Active },
    );
  }

  private async _proposedDocumentText(uri: vscode.Uri): Promise<string> {
    const session = this._activeDiffs.get(uri.query);
    if (session === undefined) return '';
    const document = await vscode.workspace.openTextDocument(session.uri);
    const text = document.getText();
    return (
      text.slice(0, document.offsetAt(session.range.start)) +
      session.newText +
      text.slice(document.offsetAt(session.range.end))
    );
  }

  private async _closeProposalTabs(sessions: readonly DiffSession[]): Promise<void> {
    const proposals = new Set(sessions.map((session) => proposalUri(session).toString()));
    const tabs = vscode.window.tabGroups.all
      .flatMap((group) => group.tabs)
      .filter(
        (tab) =>
          tab.input instanceof vscode.TabInputTextDiff &&
          proposals.has(tab.input.modified.toString()),
      );
    if (tabs.length > 0) await vscode.window.tabGroups.close(tabs);
  }

  /// Whether the text this edit was written against is still the text on screen.
  ///
  /// `applyEdit` answers a different question: it succeeds whenever the range is
  /// structurally valid, so a human edit made between propose and Accept was
  /// replaced without a word. Comparing against the captured original also
  /// catches an edit earlier in the file, which shifts the range onto lines the
  /// agent never saw.
  private async _isStale(session: DiffSession): Promise<boolean> {
    try {
      const document = await vscode.workspace.openTextDocument(session.uri);
      return isStaleIn(session, document);
    } catch {
      return true;
    }
  }

  async acceptDiff(sessionId: string, options?: { quiet?: boolean }): Promise<boolean> {
    const session = this._activeDiffs.get(sessionId);
    if (session === undefined) return false;

    if (await this._isStale(session)) {
      if (options?.quiet !== true) {
        vscode.window.showWarningMessage(STALE_DIFF_MESSAGE);
      }
      return false;
    }

    const wsEdit = new vscode.WorkspaceEdit();
    wsEdit.replace(session.uri, session.range, session.newText);
    const applied = await vscode.workspace.applyEdit(wsEdit);

    if (applied) {
      this._removeSession(sessionId);
    } else {
      vscode.window.showWarningMessage(
        `${PRODUCT_NAMES.code}: Could not apply diff, document may have changed.`,
      );
    }
    return applied;
  }

  rejectDiff(sessionId: string): void {
    const session = this._activeDiffs.get(sessionId);
    if (session === undefined) return;
    this._stashRejected([session]);
    this._removeSession(sessionId);
  }

  async acceptAll(uri: vscode.Uri): Promise<void> {
    await this._acceptSessions(this.sessionsForUri(uri));
  }

  rejectAll(uri: vscode.Uri): void {
    this._rejectSessions(this.sessionsForUri(uri));
  }

  async acceptBatch(batchId: string): Promise<void> {
    await this._acceptSessions(this.sessionsForBatch(batchId));
  }

  rejectBatch(batchId: string): void {
    this._rejectSessions(this.sessionsForBatch(batchId));
  }

  sessionsForBatch(batchId: string): DiffSession[] {
    return [...this._activeDiffs.values()].filter((s) => s.batchId === batchId);
  }

  /**
   * A file's pending proposals, whether the file or its "proposed change" tab
   * is the one in front: the tab is where the person is when they review.
   */
  sessionsForUri(uri: vscode.Uri): DiffSession[] {
    const target = isProposal(uri) ? this._activeDiffs.get(uri.query)?.uri : uri;
    if (target === undefined) return [];
    const uriStr = target.toString();
    return [...this._activeDiffs.values()].filter((s) => s.uri.toString() === uriStr);
  }

  allSessions(): DiffSession[] {
    return [...this._activeDiffs.values()];
  }

  get restorableCount(): number {
    return this._rejectedStash.length;
  }

  restoreRejected(): DiffSession[] {
    const restored = this._rejectedStash.filter((session) => !this._activeDiffs.has(session.id));
    this._rejectedStash = [];
    if (restored.length === 0) return [];
    for (const session of restored) {
      this._activeDiffs.set(session.id, session);
    }
    for (const editor of vscode.window.visibleTextEditors) {
      this._applyDecorationsToEditor(editor);
    }
    this.codeLensProvider.refresh(this._activeDiffs);
    void vscode.commands.executeCommand('setContext', 'agi-workforce.hasDiff', true);
    this._syncCursorContext();
    return restored;
  }

  /** The proposal a comparison tab shows, for either side of it and wherever the cursor is. */
  private _sessionInFront(): DiffSession | undefined {
    const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    const shown =
      input instanceof vscode.TabInputTextDiff
        ? input.modified
        : vscode.window.activeTextEditor?.document.uri;
    return shown !== undefined && isProposal(shown)
      ? this._activeDiffs.get(shown.query)
      : undefined;
  }

  currentSession(): DiffSession | undefined {
    const inFront = this._sessionInFront();
    if (inFront !== undefined) return inFront;
    const editor = vscode.window.activeTextEditor;
    if (editor === undefined) return undefined;
    const sessions = this.sessionsForUri(editor.document.uri);
    if (sessions.length === 0) return undefined;

    const cursorLine = editor.selection.active.line;
    return sessions.find(
      (session) =>
        session.range.start.line <= cursorLine &&
        cursorLine <= Math.max(session.range.start.line, session.range.end.line),
    );
  }

  async acceptCurrentDiff(): Promise<boolean> {
    const closest = this.currentSession();
    if (closest === undefined) return false;
    return this.acceptDiff(closest.id);
  }

  rejectCurrentDiff(): boolean {
    const closest = this.currentSession();
    if (closest === undefined) return false;
    this.rejectDiff(closest.id);
    return true;
  }

  async acceptAllGlobal(): Promise<void> {
    await this._acceptSessions(this.allSessions());
  }

  rejectAllGlobal(): void {
    this._rejectSessions(this.allSessions());
  }

  get sessionCount(): number {
    return this._activeDiffs.size;
  }

  getSession(sessionId: string): DiffSession | undefined {
    return this._activeDiffs.get(sessionId);
  }

  private async _acceptSessions(sessions: readonly DiffSession[]): Promise<void> {
    const byUri = new Map<string, DiffSession[]>();
    for (const session of sessions) {
      const key = session.uri.toString();
      const existing = byUri.get(key) ?? [];
      existing.push(session);
      byUri.set(key, existing);
    }
    const total: BulkAcceptOutcome = { stale: 0, conflicting: 0, failed: 0 };
    for (const uriSessions of byUri.values()) {
      const outcome = await this._acceptDocumentSessions(uriSessions);
      total.stale += outcome.stale;
      total.conflicting += outcome.conflicting;
      total.failed += outcome.failed;
    }
    if (total.stale > 0) {
      vscode.window.showWarningMessage(
        noticeText(
          total.stale === 1
            ? STALE_DIFF_MESSAGE
            : `${PRODUCT_NAMES.code}: ${total.stale} edits were not applied because those files changed since they were proposed. Ask again to get fresh edits.`,
        ),
      );
    }
    if (total.conflicting > 0) {
      vscode.window.showWarningMessage(
        noticeText(
          `${PRODUCT_NAMES.code}: ${total.conflicting} ${total.conflicting === 1 ? 'edit was' : 'edits were'} not applied because ${total.conflicting === 1 ? 'it overlaps' : 'they overlap'} another edit in the same place. Accept ${total.conflicting === 1 ? 'it' : 'them'} one at a time.`,
        ),
      );
    }
    if (total.failed > 0) {
      vscode.window.showWarningMessage(
        noticeText(
          `${PRODUCT_NAMES.code}: ${total.failed} ${total.failed === 1 ? 'edit' : 'edits'} could not be applied and ${total.failed === 1 ? 'is' : 'are'} still waiting for review.`,
        ),
      );
    }
  }

  private async _acceptDocumentSessions(
    uriSessions: readonly DiffSession[],
  ): Promise<BulkAcceptOutcome> {
    const outcome: BulkAcceptOutcome = { stale: 0, conflicting: 0, failed: 0 };
    const ordered = [...uriSessions].sort((a, b) => comparePositions(b.range.start, a.range.start));
    let document: vscode.TextDocument;
    try {
      document = await vscode.workspace.openTextDocument(ordered[0]!.uri);
    } catch {
      outcome.stale = ordered.length;
      return outcome;
    }

    const wsEdit = new vscode.WorkspaceEdit();
    const accepted: DiffSession[] = [];
    for (const session of ordered) {
      if (!this._activeDiffs.has(session.id)) continue;
      if (isStaleIn(session, document)) {
        outcome.stale += 1;
      } else if (accepted.some((other) => rangesConflict(other.range, session.range))) {
        outcome.conflicting += 1;
      } else {
        wsEdit.replace(session.uri, session.range, session.newText);
        accepted.push(session);
      }
    }
    if (accepted.length === 0) return outcome;

    if (await vscode.workspace.applyEdit(wsEdit)) {
      for (const session of accepted) this._removeSession(session.id);
    } else {
      outcome.failed = accepted.length;
    }
    return outcome;
  }

  private _rejectSessions(sessions: readonly DiffSession[]): void {
    if (sessions.length === 0) return;
    this._stashRejected(sessions);
    for (const session of sessions) {
      this._removeSession(session.id);
    }
  }

  /**
   * Keeps every rejection, newest last and bounded, so Restore Rejected Diffs brings back all of
   * them, not only the last batch (VSCODE-RESTORE-REJECTED-DIFF-BATCH-01).
   */
  private _stashRejected(sessions: readonly DiffSession[]): void {
    const ids = new Set(sessions.map((session) => session.id));
    this._rejectedStash = [
      ...this._rejectedStash.filter((session) => !ids.has(session.id)),
      ...sessions,
    ].slice(-MAX_REJECTED_STASH);
  }

  /** Moves every pending and rejected proposal in a changed file with the edit. */
  private _followDocumentChange(event: vscode.TextDocumentChangeEvent): void {
    if (event.contentChanges.length === 0) return;
    const uri = event.document.uri.toString();
    const version = (event.document as { version?: number }).version;
    const follow = (session: DiffSession): DiffSession =>
      session.uri.toString() !== uri
        ? session
        : event.contentChanges.reduce(
            (current, change) => sessionAfterChange(current, change, version),
            session,
          );
    let moved = false;
    for (const [id, session] of this._activeDiffs) {
      const next = follow(session);
      if (next !== session) {
        this._activeDiffs.set(id, next);
        moved = true;
      }
    }
    this._rejectedStash = this._rejectedStash.map(follow);
    for (const session of this._activeDiffs.values()) {
      if (session.uri.toString() === uri) this._proposalChanged.fire(proposalUri(session));
    }
    if (!moved) return;
    for (const editor of vscode.window.visibleTextEditors) {
      if (editor.document.uri.toString() === uri) this._applyDecorationsToEditor(editor);
    }
    this.codeLensProvider.refresh(this._activeDiffs);
  }

  private _removeSession(sessionId: string): void {
    const session = this._activeDiffs.get(sessionId);
    this._activeDiffs.delete(sessionId);
    if (session !== undefined) void this._closeProposalTabs([session]).catch(() => undefined);
    for (const editor of vscode.window.visibleTextEditors) {
      this._applyDecorationsToEditor(editor);
    }
    this.codeLensProvider.refresh(this._activeDiffs);
    if (this._activeDiffs.size === 0) {
      void vscode.commands.executeCommand('setContext', 'agi-workforce.hasDiff', false);
    }
    this._syncCursorContext();
  }

  private _clearSessionsForUri(uri: vscode.Uri): void {
    const uriStr = uri.toString();
    const cleared: DiffSession[] = [];
    for (const [id, session] of this._activeDiffs) {
      if (session.uri.toString() !== uriStr) continue;
      this._activeDiffs.delete(id);
      cleared.push(session);
    }
    if (cleared.length > 0) void this._closeProposalTabs(cleared).catch(() => undefined);
    this._rejectedStash = this._rejectedStash.filter(
      (session) => session.uri.toString() !== uriStr,
    );
    this.codeLensProvider.refresh(this._activeDiffs);
    if (this._activeDiffs.size === 0) {
      void vscode.commands.executeCommand('setContext', 'agi-workforce.hasDiff', false);
    }
    this._syncCursorContext();
  }

  private _applyDecorationsToEditor(editor: vscode.TextEditor): void {
    const removed: vscode.DecorationOptions[] = [];
    const inserted: vscode.DecorationOptions[] = [];
    if (!isComparisonSide(editor)) {
      for (const session of this._activeDiffs.values()) {
        if (session.uri.toString() !== editor.document.uri.toString()) continue;
        const marks = sessionMarks(session, editor.document);
        removed.push(...marks.removed);
        inserted.push(...marks.inserted);
      }
    }
    editor.setDecorations(this._removedLines, removed);
    editor.setDecorations(this._insertionPoint, inserted);
  }

  dispose(): void {
    for (const d of this._disposables) d.dispose();
    this._activeDiffs.clear();
    this._rejectedStash = [];
  }
}
