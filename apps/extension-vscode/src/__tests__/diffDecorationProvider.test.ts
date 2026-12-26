import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import manifest from '../../package.json';
import { DiffDecorationProvider } from '../providers/diffDecorationProvider';

function editorFixture(lines: string[]) {
  const setDecorations = vi.fn();
  const text = lines.join('\n');
  const document = {
    uri: vscode.Uri.file('/mock/workspace/src/app.ts'),
    lineCount: lines.length,
    lineAt: (line: number) => ({ text: lines[line] ?? '' }),
    getText: () => text,
    offsetAt: (position: vscode.Position) =>
      lines.slice(0, position.line).reduce((sum, line) => sum + line.length + 1, 0) +
      position.character,
  };
  const editor = { document, setDecorations } as unknown as vscode.TextEditor;
  return { editor, document, setDecorations };
}

function decoratedLines(setDecorations: ReturnType<typeof vi.fn>): number[] {
  return setDecorations.mock.calls
    .flatMap((call) => call[1] as vscode.DecorationOptions[])
    .map((option) => option.range.start.line);
}

describe('DiffDecorationProvider', () => {
  afterEach(() => {
    vi.mocked(vscode.commands.executeCommand).mockClear();
    vi.mocked(vscode.workspace.registerTextDocumentContentProvider).mockClear();
  });

  it('offsets preview decorations to the selected editor range', () => {
    const { editor, setDecorations } = editorFixture(
      Array.from({ length: 12 }, (_, index) => `line ${index}`),
    );
    const provider = new DiffDecorationProvider();

    provider.showDiff(editor, 'old value', 'new value', new vscode.Range(7, 0, 7, 9));

    const lines = decoratedLines(setDecorations);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((line) => line === 7)).toBe(true);
  });

  it('marks only the insertion point, never the existing lines after it, for an insertion', () => {
    const { editor, setDecorations } = editorFixture(
      Array.from({ length: 60 }, (_, index) => `line ${index}`),
    );
    const provider = new DiffDecorationProvider();

    provider.showDiff(editor, '', 'a\nb\nc\nd', new vscode.Range(40, 0, 40, 0));

    expect(decoratedLines(setDecorations)).toEqual([40]);
  });

  it("finds a file's proposals from the proposed-change tab, so Reject All works from either side", () => {
    const { editor } = editorFixture(['const a = 1;', 'const b = 2;']);
    const provider = new DiffDecorationProvider();
    const session = provider.showDiff(
      editor,
      'const b = 2;',
      'const b = 3;',
      new vscode.Range(1, 0, 1, 12),
    );
    const proposal = editor.document.uri.with({ scheme: 'agi-diff-proposal', query: session.id });

    expect(provider.sessionsForUri(proposal).map((found) => found.id)).toEqual([session.id]);
    expect(provider.sessionsForUri(editor.document.uri).map((found) => found.id)).toEqual([
      session.id,
    ]);
  });

  it('opens a diff whose right side holds the proposed code', async () => {
    const lines = ['const a = 1;', 'const b = 2;', 'const c = 3;'];
    const { editor, document } = editorFixture(lines);
    vi.mocked(vscode.workspace.openTextDocument).mockResolvedValueOnce(document as never);
    const provider = new DiffDecorationProvider();
    const contentProvider = vi.mocked(vscode.workspace.registerTextDocumentContentProvider).mock
      .calls[0]?.[1] as vscode.TextDocumentContentProvider;

    provider.showDiff(editor, 'const b = 2;', 'const b = 20;', new vscode.Range(1, 0, 1, 12));

    const diffCall = vi
      .mocked(vscode.commands.executeCommand)
      .mock.calls.find((call) => call[0] === 'vscode.diff');
    expect(diffCall?.[1]).toBe(document.uri);
    const proposed = diffCall?.[2] as vscode.Uri;
    expect(proposed.scheme).not.toBe('file');
    expect(
      await contentProvider.provideTextDocumentContent(proposed, {} as vscode.CancellationToken),
    ).toBe('const a = 1;\nconst b = 20;\nconst c = 3;');
  });

  it('marks red only the lines that go away, not every line of the range', () => {
    const { editor, setDecorations } = editorFixture(['a', 'b', 'c', 'd', 'e']);
    const provider = new DiffDecorationProvider();

    provider.showDiff(editor, 'b\nc\nd', 'b\nnew\nmore\nd', new vscode.Range(1, 0, 3, 1));

    expect(decoratedLines(setDecorations)).toEqual([2]);
    const [removed] = vi.mocked(vscode.window.createTextEditorDecorationType).mock.calls.at(-2)!;
    expect(removed).toEqual({
      isWholeLine: true,
      backgroundColor: new vscode.ThemeColor('diffEditor.removedLineBackground'),
      overviewRulerColor: new vscode.ThemeColor('editorOverviewRuler.deletedForeground'),
      overviewRulerLane: vscode.OverviewRulerLane.Full,
    });
  });

  it('leaves the lines of a comparison to VS Code, which colours them itself', () => {
    const { editor, setDecorations } = editorFixture(['a']);
    const groups = vscode.window.tabGroups as unknown as { all: unknown[] };
    groups.all = [
      {
        activeTab: {
          input: new vscode.TabInputTextDiff(
            editor.document.uri,
            editor.document.uri.with({ scheme: 'agi-diff-proposal' }),
          ),
        },
      },
    ];

    new DiffDecorationProvider().showDiff(editor, 'a', 'b', new vscode.Range(0, 0, 0, 1));
    groups.all = [];

    expect(decoratedLines(setDecorations)).toEqual([]);
  });

  it('opens the comparison as a tab of its own in the same column and keeps the focus', () => {
    const { editor } = editorFixture(['a']);

    new DiffDecorationProvider().showDiff(editor, 'a', 'b', new vscode.Range(0, 0, 0, 1));

    const call = vi
      .mocked(vscode.commands.executeCommand)
      .mock.calls.find(([command]) => command === 'vscode.diff');
    expect(call?.slice(3)).toEqual([
      'app.ts, proposed change',
      { preview: false, preserveFocus: true, viewColumn: vscode.ViewColumn.Active },
    ]);
  });
});

describe('the links above a proposal', () => {
  const lines = Array.from({ length: 12 }, (_, index) => `line ${index}`);

  function rows(provider: DiffDecorationProvider, document: unknown): Array<[number, string]> {
    return provider.codeLensProvider
      .provideCodeLenses(document as vscode.TextDocument)
      .map((lens) => [lens.range.start.line, lens.command!.title]);
  }

  it('are Accept, Reject and the comparison with its counts', () => {
    const { editor, document } = editorFixture(lines);
    const provider = new DiffDecorationProvider();

    provider.showDiff(editor, 'line 2', 'x\ny', new vscode.Range(2, 0, 2, 6));

    expect(rows(provider, document)).toEqual([
      [2, 'Accept'],
      [2, 'Reject'],
      [2, '+2 \u22121, show change'],
    ]);
  });

  it.each([
    ['inside the replaced lines', 'a\nb', 'a\nnew\nb', new vscode.Range(1, 0, 2, 1)],
    [
      'before lines that end with a line break',
      'a\nb\n',
      'new\na\nb\n',
      new vscode.Range(1, 0, 3, 0),
    ],
    ['in a file with Windows line ends', 'a\r\nb', 'a\nnew\nb', new vscode.Range(1, 0, 2, 1)],
    ['at the start of a line', '', 'new\n', new vscode.Range(4, 0, 4, 0)],
    ['after the text of a line', '', '\nnew', new vscode.Range(4, 6, 4, 6)],
  ])('count one line added %s as one', (_place, original, proposed, range) => {
    const { editor, document } = editorFixture(lines);
    const provider = new DiffDecorationProvider();

    provider.showDiff(editor, original, proposed, range);

    expect(rows(provider, document).at(-1)![1]).toBe('+1, show change');
  });

  it('offer Accept all and Reject all once, above the first of several', () => {
    const { editor, document } = editorFixture(lines);
    const provider = new DiffDecorationProvider();
    provider.showDiff(editor, 'line 8', 'x', new vscode.Range(8, 0, 8, 6), { batchId: 'reply' });
    provider.showDiff(editor, 'line 2', 'x', new vscode.Range(2, 0, 2, 6), { batchId: 'reply' });

    expect(rows(provider, document).filter(([, title]) => title.includes('all'))).toEqual([
      [2, 'Accept all 2'],
      [2, 'Reject all 2'],
    ]);
  });

  it('offer a reply as a whole only when it is more or less than this file', () => {
    const { editor, document } = editorFixture(lines);
    const other = editorFixture(lines);
    (other.document as { uri: vscode.Uri }).uri = vscode.Uri.file('/mock/workspace/src/other.ts');
    const provider = new DiffDecorationProvider();
    provider.showDiff(editor, 'line 2', 'x', new vscode.Range(2, 0, 2, 6), { batchId: 'reply' });
    provider.showDiff(other.editor, 'line 2', 'x', new vscode.Range(2, 0, 2, 6), {
      batchId: 'reply',
    });

    expect(rows(provider, document).slice(3)).toEqual([
      [2, 'Accept all 2 of this reply'],
      [2, 'Reject all 2 of this reply'],
    ]);
  });

  it.each([
    ['darwin', 'Cmd+Shift+Enter'],
    ['linux', 'Ctrl+Shift+Enter'],
  ])('name the keys the manifest binds on %s', (platform, keys) => {
    const original = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { value: platform });
    vi.mocked(vscode.extensions.getExtension).mockReturnValue({ packageJSON: manifest } as never);
    const { editor, document } = editorFixture(lines);
    const provider = new DiffDecorationProvider();
    provider.showDiff(editor, 'line 2', 'x', new vscode.Range(2, 0, 2, 6));

    const tips = provider.codeLensProvider
      .provideCodeLenses(document as unknown as vscode.TextDocument)
      .map((lens) => lens.command!.tooltip);
    Object.defineProperty(process, 'platform', original);
    vi.mocked(vscode.extensions.getExtension).mockReset();

    expect(tips.slice(0, 2)).toEqual([
      `Put this change in the file, ${keys}`,
      'Drop this change, the file stays as it is, Esc',
    ]);
  });
});
