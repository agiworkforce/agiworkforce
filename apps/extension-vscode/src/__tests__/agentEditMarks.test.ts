import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { AgentEditMarks } from '../providers/agentEditMarks';

type Listener = (event: never) => unknown;

/** A document that takes edits the way VS Code does: one version, one event, changes last first. */
class FakeDocument {
  version = 1;
  isDirty = false;
  isClosed = false;
  readonly languageId = 'typescript';
  readonly eol: vscode.EndOfLine;
  /** What a save would find on disk. */
  saved: string;
  private lines: string[];

  constructor(
    readonly uri: vscode.Uri,
    text: string,
  ) {
    this.eol = text.includes('\r\n') ? vscode.EndOfLine.CRLF : vscode.EndOfLine.LF;
    this.lines = text.split(/\r?\n/u);
    this.saved = text;
  }

  readonly save = vi.fn(async (): Promise<boolean> => {
    this.saved = this.getText();
    this.isDirty = false;
    return true;
  });

  get lineCount(): number {
    return this.lines.length;
  }

  lineAt(line: number): { text: string } {
    const text = this.lines[line];
    if (text === undefined) throw new Error(`no line ${line}`);
    return { text };
  }

  getText(): string {
    return this.lines.join(this.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n');
  }

  replace(edits: ReadonlyArray<{ range: vscode.Range; text: string }>): void {
    const offset = ({ line, character }: vscode.Position): number =>
      this.lines.slice(0, line).reduce((sum, text) => sum + text.length + 1, 0) + character;
    const ordered = edits
      .map((edit, index) => ({ ...edit, index }))
      .sort(
        (a, b) =>
          offset(b.range.start) - offset(a.range.start) ||
          offset(b.range.end) - offset(a.range.end) ||
          b.index - a.index,
      )
      .map(({ range, text }) => ({ range, text }));
    for (const { range, text } of ordered) {
      const plain = this.lines.join('\n');
      this.lines = (
        plain.slice(0, offset(range.start)) +
        text.replace(/\r\n/gu, '\n') +
        plain.slice(offset(range.end))
      ).split('\n');
    }
    this.version += 1;
    this.isDirty = true;
    changed({ document: this, contentChanges: ordered });
  }
}

const uri = vscode.Uri.file('/repo/src/app.ts');
let marks: AgentEditMarks;
let changed: (event: unknown) => void;

function lastListener(event: unknown): Listener {
  return vi.mocked(event as (listener: Listener) => void).mock.calls.at(-1)![0];
}

function onDisk(text: string): void {
  vi.mocked(vscode.workspace.fs.readFile).mockResolvedValue(new TextEncoder().encode(text));
}

function open(text: string, cursorLine = 0, at = uri) {
  const document = new FakeDocument(at, text);
  const setDecorations = vi.fn();
  const editor = {
    document,
    viewColumn: 1,
    selection: { active: { line: cursorLine, character: 0 } },
    setDecorations,
  };
  (vscode.workspace as { textDocuments: unknown }).textDocuments = [document];
  (vscode.window as { visibleTextEditors: unknown }).visibleTextEditors = [editor];
  (vscode.window as { activeTextEditor: unknown }).activeTextEditor = editor;
  return { document, editor, setDecorations };
}

function shown(document: FakeDocument) {
  return marks.provideCodeLenses(document as unknown as vscode.TextDocument).map((lens) => ({
    line: lens.range.start.line,
    title: lens.command!.title,
    command: lens.command!.command,
    arguments: lens.command!.arguments,
  }));
}

function rows(document: FakeDocument): Array<[number, string]> {
  return shown(document).map(({ line, title }) => [line, title]);
}

function linkId(document: FakeDocument, command: string, index = 0): string {
  return shown(document).filter((link) => link.command === command)[index]!.arguments![0] as string;
}

/** The options of the last drawing, for the inserted lines and for the places lines left. */
function drawn(setDecorations: ReturnType<typeof vi.fn>): {
  inserted: vscode.DecorationOptions[];
  removed: vscode.DecorationOptions[];
} {
  const [inserted, removed] = setDecorations.mock.calls.slice(-2).map((call) => call[1]);
  return { inserted, removed };
}

const at = (line: number, character: number, endLine = line, endCharacter = character) =>
  new vscode.Range(line, character, endLine, endCharacter);

beforeEach(() => {
  vi.clearAllMocks();
  marks = new AgentEditMarks();
  changed = lastListener(vscode.workspace.onDidChangeTextDocument) as (event: unknown) => void;
  vi.mocked(vscode.workspace.applyEdit).mockImplementation(async (edit) => {
    const [document] = vscode.workspace.textDocuments as unknown as FakeDocument[];
    const entries = (
      edit as unknown as {
        entries(): Array<[vscode.Uri, Array<{ range: vscode.Range; newText: string }>]>;
      }
    ).entries();
    document!.replace(
      entries.flatMap(([, edits]) => edits.map(({ range, newText }) => ({ range, text: newText }))),
    );
    return true;
  });
});

afterEach(() => {
  marks.dispose();
  vi.mocked(vscode.workspace.applyEdit).mockReset().mockResolvedValue(true);
  vi.mocked(vscode.workspace.fs.readFile).mockReset().mockResolvedValue(new Uint8Array());
  vi.mocked(vscode.workspace.getConfiguration).mockClear();
  (vscode.workspace as { textDocuments: unknown }).textDocuments = [];
  (vscode.window as { visibleTextEditors: unknown }).visibleTextEditors = [];
  (vscode.window as { activeTextEditor: unknown }).activeTextEditor = undefined;
});

describe('marks on what a reply wrote', () => {
  it('draws an edge on new lines in themes that colour no line', () => {
    vi.mocked(vscode.window.createTextEditorDecorationType).mockClear();
    new AgentEditMarks().dispose();
    expect(vscode.window.createTextEditorDecorationType).toHaveBeenCalledWith(
      expect.objectContaining({
        isWholeLine: true,
        borderColor: new vscode.ThemeColor('diffEditor.insertedTextBorder'),
        borderStyle: 'solid',
        borderWidth: '0 0 0 2px',
      }),
    );
  });

  it('colours only the new lines and puts one row of links above them', async () => {
    onDisk('a\nB\nC\nd\n');
    const { document, setDecorations } = open('a\nB\nC\nd\n');

    await marks.showTurn([{ uri, before: 'a\nb\nd\n' }]);

    const { inserted, removed } = drawn(setDecorations);
    expect(inserted.map(({ range }) => [range.start.line, range.end.line])).toEqual([[1, 2]]);
    expect(removed).toEqual([]);
    expect(rows(document)).toEqual([
      [1, 'Keep'],
      [1, 'Undo'],
      [1, '+2 \u22121, compare'],
    ]);
  });

  it('shows the earlier lines in an untrusted hover whose fence they cannot close', async () => {
    onDisk('new\n');
    const { setDecorations } = open('new\n');

    await marks.showTurn([{ uri, before: '````\n[x](command:evil)\n' }]);

    const hover = drawn(setDecorations).inserted[0]!.hoverMessage as vscode.MarkdownString;
    expect(hover.value).toContain('`````typescript\n````\n[x](command:evil)\n`````');
    expect(hover.isTrusted).not.toBe(true);
  });

  it('gives only the first of several changes the links for all of them', async () => {
    onDisk('1\nx\n3\ny\n');
    const { document } = open('1\nx\n3\ny\n');

    await marks.showTurn([{ uri, before: '1\n2\n3\n4\n' }]);

    expect(rows(document).filter(([, title]) => title.includes('all'))).toEqual([
      [1, 'Keep all 2'],
      [1, 'Undo all 2'],
    ]);
  });

  it('marks nothing in one side of a comparison, which VS Code colours itself', async () => {
    onDisk('new\n');
    const { editor, setDecorations } = open('new\n');
    (editor as { viewColumn: number | undefined }).viewColumn = undefined;

    await marks.showTurn([{ uri, before: 'old\n' }]);

    expect(setDecorations).not.toHaveBeenCalled();
  });

  it('marks nothing while the setting is off', async () => {
    vi.mocked(vscode.workspace.getConfiguration).mockReturnValueOnce({
      get: (key: string, fallback: unknown) => (key === 'markAgentEdits' ? false : fallback),
    } as unknown as vscode.WorkspaceConfiguration);
    onDisk('new\n');
    const { document } = open('new\n');

    await marks.showTurn([{ uri, before: 'old\n' }]);

    expect(rows(document)).toEqual([]);
    expect(vscode.workspace.fs.readFile).not.toHaveBeenCalled();
  });

  it('waits for an open file to load what the agent wrote', async () => {
    onDisk('new\n');
    const { document } = open('old\n');
    await marks.showTurn([{ uri, before: 'old\n' }]);
    expect(rows(document)).toEqual([]);

    document.isDirty = false;
    const loaded = new FakeDocument(uri, 'new\n');
    changed({ document: loaded, contentChanges: [{ range: at(0, 0, 0, 3), text: 'new' }] });

    expect(rows(loaded)).toHaveLength(3);
  });

  it('shows nothing for a file that is different when it is opened', async () => {
    onDisk('new\n');
    await marks.showTurn([{ uri, before: 'old\n' }]);
    const opened = lastListener(vscode.workspace.onDidOpenTextDocument) as (d: unknown) => void;

    const { document } = open('something else\n');
    opened(document);
    expect(rows(document)).toEqual([]);

    const again = open('new\n').document;
    opened(again);
    expect(rows(again)).toEqual([]);
  });

  it('keeps the marks in place when the file is closed and opened again', async () => {
    onDisk('a\nnew\n');
    const { document } = open('a\nnew\n');
    await marks.showTurn([{ uri, before: 'a\nold\n' }]);
    document.replace([{ range: at(0, 0), text: 'top\n' }]);
    (lastListener(vscode.workspace.onDidCloseTextDocument) as (d: unknown) => void)(document);

    const again = open('top\na\nnew\n').document;
    (lastListener(vscode.workspace.onDidOpenTextDocument) as (d: unknown) => void)(again);

    expect(rows(again)[0]).toEqual([2, 'Keep']);
  });

  it('replaces the marks of a file when a later reply changes it', async () => {
    onDisk('a\none\nb\n');
    open('a\none\nb\n');
    await marks.showTurn([{ uri, before: 'a\nb\n' }]);

    onDisk('a\none\nb\ntwo\n');
    const { document } = open('a\none\nb\ntwo\n');
    await marks.showTurn([{ uri, before: 'a\none\nb\n' }]);

    expect(rows(document)).toEqual([
      [3, 'Keep'],
      [3, 'Undo'],
      [3, '+1, compare'],
    ]);
  });

  it('drops the marks of files that are deleted or renamed, also with their folder', async () => {
    onDisk('new\n');
    const { document } = open('new\n');
    await marks.showTurn([{ uri, before: 'old\n' }]);
    const renamed = lastListener(vscode.workspace.onDidRenameFiles) as (event: unknown) => void;

    renamed({ files: [{ oldUri: vscode.Uri.file('/repo/sr'), newUri: uri }] });
    expect(rows(document)).toHaveLength(3);
    renamed({ files: [{ oldUri: vscode.Uri.file('/repo/src'), newUri: uri }] });
    expect(rows(document)).toEqual([]);
  });

  it('says whether the file in front has marks, for the keys and the palette', async () => {
    const contexts = (): unknown[] =>
      vi
        .mocked(vscode.commands.executeCommand)
        .mock.calls.filter(([, key]) => key === 'agi-workforce.agentEditsInEditor')
        .map(([, , value]) => value);
    onDisk('new\n');
    open('new\n');

    await marks.showTurn([{ uri, before: 'old\n' }]);
    expect(contexts()).toEqual([true]);
    marks.keepAll();
    expect(contexts()).toEqual([true, false]);
  });
});

/** Marks `now` afresh, undoes the changes at the places `order` names, and says what is there. */
async function undoInOrder(
  before: string,
  now: string,
  order: readonly number[],
): Promise<{ text: string; left: number }> {
  onDisk(now);
  const { document } = open(now);
  await marks.showTurn([{ uri, before }]);
  const ids = shown(document)
    .filter((link) => link.command === 'agi-workforce.undoAgentEdit')
    .map((link) => link.arguments![0] as string);
  for (const index of order) await marks.undo(ids[index]);
  return { text: document.getText(), left: rows(document).filter(([, t]) => t === 'Undo').length };
}

function orders(count: number, taken: readonly number[] = []): number[][] {
  if (taken.length === count) return [[...taken]];
  return Array.from({ length: count }, (_, index) => index)
    .filter((index) => !taken.includes(index))
    .flatMap((index) => orders(count, [...taken, index]));
}

describe('a reply that changed many large files', () => {
  const size = 1_000_000;
  const files = Array.from({ length: 40 }, (_, index) => ({
    uri: vscode.Uri.file(`/repo/src/big-${index}.ts`),
    before: `old\n${'x'.repeat(size - 10)}`,
  }));
  const now = `new\n${'x'.repeat(size - 10)}`;

  it('marks the open file first and reads no more than it can keep', async () => {
    onDisk(now);
    const { document } = open(now, 0, files.at(-1)!.uri);

    await marks.showTurn(files);

    expect(rows(document)).toHaveLength(3);
    expect(vscode.workspace.fs.readFile).toHaveBeenCalledTimes(9);
  });

  it('lets other work run between two files', async () => {
    onDisk(now);
    open(now);
    let turns = 0;
    let running = true;
    const count = (): void => {
      turns += 1;
      if (running) setImmediate(count);
    };
    setImmediate(count);

    await marks.showTurn(files.slice(0, 5));
    running = false;

    expect(turns).toBeGreaterThanOrEqual(5);
  });
});

describe('files deleted outside the editor', () => {
  it('ask the disk only about places that hold a marked file', async () => {
    onDisk('new\n');
    const { document } = open('new\n');
    await marks.showTurn([{ uri, before: 'old\n' }]);
    const watcher = vi.mocked(vscode.workspace.createFileSystemWatcher).mock.results.at(-1)!
      .value as vscode.FileSystemWatcher;
    const deleted = lastListener(watcher.onDidDelete) as (gone: vscode.Uri) => Promise<void>;
    vi.mocked(vscode.workspace.fs.stat).mockClear().mockRejectedValue(new Error('gone'));

    try {
      for (const path of ['/repo/dist/app.js', '/repo/src/app.tsx', '/repo/sr']) {
        await deleted(vscode.Uri.file(path));
      }
      expect(vscode.workspace.fs.stat).not.toHaveBeenCalled();
      expect(rows(document)).toHaveLength(3);

      await deleted(vscode.Uri.file('/repo/src'));
      expect(rows(document)).toEqual([]);
    } finally {
      vi.mocked(vscode.workspace.fs.stat)
        .mockReset()
        .mockResolvedValue({ type: 1, ctime: 0, mtime: 0, size: 0 });
    }
  });
});

describe("the person's own edits", () => {
  it('move the marks when they are above, and leave them when they are below', async () => {
    onDisk('a\nnew\nb\nc\n');
    const { document, setDecorations } = open('a\nnew\nb\nc\n');
    await marks.showTurn([{ uri, before: 'a\nold\nb\nc\n' }]);

    document.replace([{ range: at(0, 1), text: '\nmore\nlines' }]);
    document.replace([{ range: at(5, 1), text: '!' }]);

    expect(rows(document)[0]).toEqual([3, 'Keep']);
    expect(drawn(setDecorations).inserted[0]!.range.start.line).toBe(3);
  });

  it('drop the marks of the change they are in, and only that one', async () => {
    onDisk('1\nx\n3\ny\n');
    const { document } = open('1\nx\n3\ny\n');
    await marks.showTurn([{ uri, before: '1\n2\n3\n4\n' }]);

    document.replace([{ range: at(1, 1), text: 'z' }]);

    expect(rows(document).map(([line]) => line)).toEqual([3, 3, 3]);
  });

  it('keep the marks when a line is added right after the change', async () => {
    onDisk('1\nx\n3\n');
    const { document } = open('1\nx\n3\n');
    await marks.showTurn([{ uri, before: '1\n2\n3\n' }]);

    document.replace([{ range: at(1, 1), text: '\n' }]);

    expect(rows(document)).toHaveLength(3);
  });

  it.each([
    ['the marked line is deleted', at(2, 0, 3, 0)],
    ['the marked line is joined to the one above', at(1, 6, 2, 0)],
    ['the marked line is cut without its line break', at(2, 0, 2, 1)],
  ])('drop the marks when %s, also where the next line reads the same', async (_case, range) => {
    onDisk('run(() => {\n  x();\n}\n}\n');
    const { document } = open('run(() => {\n  x();\n}\n}\n');
    await marks.showTurn([{ uri, before: 'run(() => {\n  x();\n  });\n}\n' }]);
    const undo = linkId(document, 'agi-workforce.undoAgentEdit');

    document.replace([{ range, text: '' }]);
    const text = document.getText();

    expect(rows(document)).toEqual([]);
    await expect(marks.undo(undo)).resolves.toBe(false);
    expect(document.getText()).toBe(text);
  });
});

describe('Keep and Undo', () => {
  it('Keep removes the marks and changes nothing', async () => {
    onDisk('1\nx\n3\ny\n');
    const { document } = open('1\nx\n3\ny\n');
    await marks.showTurn([{ uri, before: '1\n2\n3\n4\n' }]);

    marks.keep(linkId(document, 'agi-workforce.keepAgentEdit'));

    expect(rows(document).map(([line]) => line)).toEqual([3, 3, 3]);
    expect(document.getText()).toBe('1\nx\n3\ny\n');
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it.each([
    ['replaced lines', '1\n2\n3\n', '1\nx\ny\n3\n'],
    ['added lines', '1\n3\n', '1\n2\n3\n'],
    ['added lines at the end without a last line break', '1\n2', '1\n2\n3\n4'],
    ['removed lines', '1\n2\n3\n', '1\n3\n'],
    ['removed lines at the end without a last line break', '1\n2\n3', '1'],
    ['a file that was emptied', '1\n2\n', ''],
    ['a file that was empty', '', '1\n2\n'],
    ['a line break added at the end', '1\n2', '1\n2\n'],
    ['Windows line ends', '1\r\n2\r\n3\r\n', '1\r\nx\r\ny\r\n3\r\n'],
    ['a file whose earlier text came with other line ends', '1\n2\n3\n', '1\r\nx\r\n3\r\n'],
  ])('Undo puts back %s in one edit', async (_case, before, now) => {
    onDisk(now);
    const { document } = open(now);
    await marks.showTurn([{ uri, before }]);

    await expect(marks.undo(linkId(document, 'agi-workforce.undoAgentEdit'))).resolves.toBe(true);

    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
    expect(document.getText().replaceAll('\r\n', '\n')).toBe(before.replaceAll('\r\n', '\n'));
    if (now.includes('\r\n')) expect(document.getText()).not.toMatch(/[^\r]\n/u);
    expect(rows(document)).toEqual([]);
  });

  it('counts only the lines that changed where the line ends differ', async () => {
    onDisk('1\r\nx\r\n3\r\n');
    const { document } = open('1\r\nx\r\n3\r\n');

    await marks.showTurn([{ uri, before: '1\n2\n3\n' }]);

    expect(rows(document).at(-1)).toEqual([1, '+1 \u22121, compare']);
  });

  it('Undo all puts back every change of the file in one edit', async () => {
    const before = 'a\nb\nc\nd\ne\nf\n';
    const now = 'A\nA2\nb\nd\ne\nf\nend\n';
    onDisk(now);
    const { document } = open(now);
    await marks.showTurn([{ uri, before }]);

    await marks.undoAll(uri);

    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
    expect(document.getText()).toBe(before);
    expect(rows(document)).toEqual([]);
  });

  it.each([
    ['a last line that becomes the only one', 'a\n', '\nb'],
    ['removed lines next to each other', '}\n  x();\n  x();\n\na', '}\n  x();\n'],
    ['added and removed lines', 'a\nb\nc\nd\ne\nf\n', 'A\nA2\nb\nd\ne\nf\nend\n'],
    ['the same line many times', 'x\n\nx\n\nx\n', '\nx\nx\n\n\nx'],
  ])('Undo one after another gives the earlier text back, in any order: %s', async (...given) => {
    const [, before, now] = given;
    const { left: count } = await undoInOrder(before, now, []);
    expect(count).toBeGreaterThan(1);

    for (const order of orders(count)) {
      expect((await undoInOrder(before, now, order)).text, order.join()).toBe(before);
    }
  });

  it('Undo gives the exact text back for many small files, all at once and one by one', async () => {
    let seed = 7;
    const next = (below: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % below;
    };
    const text = (): string =>
      Array.from({ length: next(7) }, () => ['', 'x', '}', 'a'][next(4)]).join('\n');
    for (let round = 0; round < 400; round += 1) {
      const before = text();
      const now = text();
      const told = JSON.stringify([before, now]);
      const { left } = await undoInOrder(before, now, []);
      const order = Array.from({ length: left }, (_, index) => index).sort(() => next(3) - 1);
      expect((await undoInOrder(before, now, order)).text, told).toBe(before);

      const { document } = open(now);
      await marks.showTurn([{ uri, before }]);
      if (left > 0) await marks.undoAll(uri);
      expect(document.getText(), told).toBe(before);
    }
  });

  it('keeps the marks of the other changes in place while one is undone', async () => {
    onDisk('1\nx\n3\ny\n');
    const { document } = open('1\nx\n3\ny\n');
    await marks.showTurn([{ uri, before: '1\n2\n2b\n3\n4\n' }]);

    await marks.undo(linkId(document, 'agi-workforce.undoAgentEdit'));

    expect(rows(document).map(([line]) => line)).toEqual([4, 4, 4]);
  });

  it('follows what the person types while an undo is being written', async () => {
    onDisk('1\nx\n3\ny\n');
    const { document } = open('1\nx\n3\ny\n');
    await marks.showTurn([{ uri, before: '1\n2\n3\n4\n' }]);
    const write = vi.mocked(vscode.workspace.applyEdit).getMockImplementation()!;
    vi.mocked(vscode.workspace.applyEdit).mockImplementation(async (edit) => {
      const done = await write(edit);
      document.replace([{ range: at(0, 0), text: 'top\n' }]);
      return done;
    });

    await marks.undo(linkId(document, 'agi-workforce.undoAgentEdit'));

    expect(rows(document).map(([line]) => line)).toEqual([4, 4, 4]);
    expect(document.save).not.toHaveBeenCalled();
  });

  it('writes the undo to disk when the file had nothing unsaved', async () => {
    onDisk('1\nx\n3\n');
    const { document } = open('1\nx\n3\n');
    await marks.showTurn([{ uri, before: '1\n2\n3\n' }]);

    await marks.undoAll(uri);

    expect(document.saved).toBe('1\n2\n3\n');
    expect(document.isDirty).toBe(false);
  });

  it("leaves a file with the person's own unsaved text for them to save", async () => {
    onDisk('1\nx\n3\n');
    const { document } = open('1\nx\n3\n');
    await marks.showTurn([{ uri, before: '1\n2\n3\n' }]);
    document.replace([{ range: at(2, 1), text: ' mine' }]);

    await marks.undoAll(uri);

    expect(document.getText()).toBe('1\n2\n3 mine\n');
    expect(document.save).not.toHaveBeenCalled();
  });

  it('refuses to undo lines a person changed, and leaves the file alone', async () => {
    onDisk('1\nx\n3\n');
    const { document } = open('1\nx\n3\n');
    await marks.showTurn([{ uri, before: '1\n2\n3\n' }]);
    const link = linkId(document, 'agi-workforce.undoAgentEdit');
    document.replace([{ range: at(1, 1), text: ' by hand' }]);

    await expect(marks.undo(link)).resolves.toBe(false);

    expect(document.getText()).toBe('1\nx by hand\n3\n');
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining('nothing was undone'),
    );
  });

  it('keeps the marks and says so when the editor refuses the write', async () => {
    onDisk('new\n');
    const { document } = open('new\n');
    await marks.showTurn([{ uri, before: 'old\n' }]);
    vi.mocked(vscode.workspace.applyEdit).mockResolvedValue(false);

    await expect(marks.undo()).resolves.toBe(false);

    expect(rows(document)).toHaveLength(3);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
  });

  it('without a link acts on the change the cursor is in, or says there is none', async () => {
    onDisk('1\nx\n3\ny\n');
    const { document } = open('1\nx\n3\ny\n', 3);
    await marks.showTurn([{ uri, before: '1\n2\n3\n4\n' }]);

    await marks.undo();
    expect(document.getText()).toBe('1\nx\n3\n4\n');
    marks.keep();
    expect(rows(document)).toHaveLength(3);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining('put the cursor in a change first'),
    );
  });

  it('puts the row for lines that only went away where they were', async () => {
    onDisk('1\n2\n');
    const { document, setDecorations } = open('1\n2\n');

    await marks.showTurn([{ uri, before: '1\n2\n3' }]);

    expect(rows(document)[0]![0]).toBe(2);
    expect(rows(document).at(-1)![1]).toContain('\u22121');
    expect(drawn(setDecorations).inserted.length + drawn(setDecorations).removed.length).toBe(1);
  });

  it('compares the text from before the reply with the file itself', async () => {
    onDisk('1\nx\n');
    const { document } = open('1\nx\n');
    await marks.showTurn([{ uri, before: '1\n2\n' }]);

    await marks.compare(linkId(document, 'agi-workforce.compareAgentEdit'));

    const [, left, right, title] = vi
      .mocked(vscode.commands.executeCommand)
      .mock.calls.find(([command]) => command === 'vscode.diff') as unknown as [
      string,
      vscode.Uri,
      vscode.Uri,
      string,
    ];
    expect(left.scheme).toBe('agi-turn-review');
    expect(right).toBe(uri);
    expect(title).toBe('app.ts, before this reply and now');
  });
});
