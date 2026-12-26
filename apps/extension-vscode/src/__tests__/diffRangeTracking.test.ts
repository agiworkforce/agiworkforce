import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { DiffDecorationProvider, sessionAfterChange } from '../providers/diffDecorationProvider';

function makeEditor(uri: vscode.Uri) {
  const lines = Array.from({ length: 30 }, (_, index) => `line ${index}`);
  return {
    document: {
      uri,
      version: 1,
      lineCount: lines.length,
      lineAt: (line: number) => ({ text: lines[line] ?? '' }),
    },
    selection: { active: { line: 0, character: 0 } },
    setDecorations: vi.fn(),
  } as unknown as vscode.TextEditor;
}

function changeListener(): (event: vscode.TextDocumentChangeEvent) => void {
  const calls = vi.mocked(vscode.workspace.onDidChangeTextDocument).mock.calls;
  return calls.at(-1)![0] as (event: vscode.TextDocumentChangeEvent) => void;
}

const span = (range: vscode.Range | undefined) =>
  range === undefined
    ? undefined
    : [range.start.line, range.start.character, range.end.line, range.end.character];

const session = (range: vscode.Range, documentVersion?: number) => ({
  id: 'diff-x',
  uri: vscode.Uri.file('/workspace/a.ts'),
  range,
  originalText: 'old',
  newText: 'new',
  decorations: [],
  ...(documentVersion === undefined ? {} : { documentVersion }),
});

// VSCODE-APPLY-CODE-STALE-RANGES-01 and VSCODE-RESTORE-REJECTED-DIFF-BATCH-01.
describe('pending proposals follow edits to their file', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(vscode.workspace.applyEdit).mockResolvedValue(true as never);
  });

  it('moves a proposal down when lines are added above it, and leaves it when the edit is below', () => {
    const below = sessionAfterChange(
      session(new vscode.Range(10, 2, 12, 4)),
      { range: new vscode.Range(3, 0, 3, 5), text: 'one\ntwo\nthree' },
      2,
    );
    expect(span(below.range)).toEqual([12, 2, 14, 4]);

    const after = sessionAfterChange(
      session(new vscode.Range(10, 2, 12, 4)),
      { range: new vscode.Range(20, 0, 20, 0), text: 'x' },
      2,
    );
    expect(span(after.range)).toEqual([10, 2, 12, 4]);
  });

  it('shifts characters on the same line and leaves a proposal an edit overlaps', () => {
    const sameLine = sessionAfterChange(
      session(new vscode.Range(5, 10, 5, 15)),
      { range: new vscode.Range(5, 0, 5, 4), text: 'abcdefgh' },
      2,
    );
    expect(span(sameLine.range)).toEqual([5, 14, 5, 19]);

    const original = session(new vscode.Range(5, 10, 5, 15));
    expect(
      sessionAfterChange(original, { range: new vscode.Range(5, 12, 5, 13), text: 'y' }, 2),
    ).toBe(original);
  });

  it('keeps an insertion point current when an edit elsewhere changes the version', () => {
    const insertion = session(new vscode.Range(8, 0, 8, 0), 1);
    const moved = sessionAfterChange(
      insertion,
      { range: new vscode.Range(1, 0, 1, 0), text: 'new line\n' },
      2,
    );
    expect(span(moved.range)).toEqual([9, 0, 9, 0]);
    expect(moved.documentVersion).toBe(2);
  });

  it('refuses a touched insertion for good, whatever is edited afterwards', async () => {
    const provider = new DiffDecorationProvider();
    const uri = vscode.Uri.file('/workspace/a.ts');
    const editor = makeEditor(uri);
    const { id } = provider.showDiff(editor, '', 'doA();\n', new vscode.Range(3, 0, 3, 0));
    const accept = (version: number): Promise<boolean> => {
      vi.mocked(vscode.workspace.openTextDocument).mockResolvedValue({
        version,
        getText: () => '',
      } as never);
      return provider.acceptDiff(id);
    };
    const edit = (version: number, ...ranges: vscode.Range[]): void =>
      changeListener()({
        document: { uri, version },
        contentChanges: ranges.map((range) => ({ range, text: '' })),
      } as unknown as vscode.TextDocumentChangeEvent);

    edit(
      2,
      new vscode.Range(20, 0, 20, 1),
      new vscode.Range(2, 0, 5, 0),
      new vscode.Range(0, 0, 1, 0),
    );
    await expect(accept(2)).resolves.toBe(false);

    edit(3, new vscode.Range(15, 0, 15, 1));
    edit(4, new vscode.Range(0, 0, 1, 0));
    await expect(accept(4)).resolves.toBe(false);
    provider.rejectDiff(id);
    provider.restoreRejected();
    await expect(accept(4)).resolves.toBe(false);
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it('keeps proposals and discarded ones when the file only gets another language', () => {
    const provider = new DiffDecorationProvider();
    const editor = makeEditor(vscode.Uri.file('/workspace/a.ts'));
    const waiting = provider.showDiff(editor, 'a', 'A', new vscode.Range(1, 0, 1, 1));
    const discarded = provider.showDiff(editor, 'b', 'B', new vscode.Range(5, 0, 5, 1));
    provider.rejectDiff(discarded.id);
    const close = vi.mocked(vscode.workspace.onDidCloseTextDocument).mock.calls.at(-1)![0];
    const documents = vscode.workspace as { textDocuments: readonly vscode.TextDocument[] };

    try {
      documents.textDocuments = [editor.document];
      close(editor.document);
      expect(provider.getSession(waiting.id)).toBeDefined();
      expect(provider.restorableCount).toBe(1);

      documents.textDocuments = [];
      close(editor.document);
      expect(provider.sessionCount).toBe(0);
      expect(provider.restorableCount).toBe(0);
    } finally {
      documents.textDocuments = [];
    }
  });

  it('accepts the second proposal after the first one added lines above it', async () => {
    const provider = new DiffDecorationProvider();
    const uri = vscode.Uri.file('/workspace/a.ts');
    const editor = makeEditor(uri);
    provider.showDiff(editor, 'old top', 'new top\nextra', new vscode.Range(2, 0, 2, 7));
    const second = provider.showDiff(
      editor,
      'old bottom',
      'new bottom',
      new vscode.Range(20, 0, 20, 10),
    );

    changeListener()({
      document: { uri, version: 2 },
      contentChanges: [{ range: new vscode.Range(2, 0, 2, 7), text: 'new top\nextra' }],
    } as unknown as vscode.TextDocumentChangeEvent);

    expect(span(provider.getSession(second.id)?.range)).toEqual([21, 0, 21, 10]);
    vi.mocked(vscode.workspace.openTextDocument).mockResolvedValue({
      getText: (range: vscode.Range) => (range.start.line === 21 ? 'old bottom' : 'other'),
    } as never);
    await expect(provider.acceptDiff(second.id)).resolves.toBe(true);
  });

  it('restores every rejected proposal, not only the latest rejection', () => {
    const provider = new DiffDecorationProvider();
    const editor = makeEditor(vscode.Uri.file('/workspace/a.ts'));
    const first = provider.showDiff(editor, 'a', 'A', new vscode.Range(1, 0, 1, 1));
    const second = provider.showDiff(editor, 'b', 'B', new vscode.Range(5, 0, 5, 1));
    provider.rejectDiff(first.id);
    provider.rejectDiff(second.id);

    const restored = provider.restoreRejected();

    expect(restored.map((s) => s.id).sort()).toEqual([first.id, second.id].sort());
  });
});
