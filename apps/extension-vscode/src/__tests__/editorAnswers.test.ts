import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { answerEditorQuery } from '../data/editorAnswers';
import { setTerminalOutputSource } from '../data/terminalOutput';
import { Config } from '../platform/config';
import { workspaceFileFixture } from './workspaceFileFixture';

let fixture: Awaited<ReturnType<typeof workspaceFileFixture>>;

function diagnostic(message: string, severity = 0, line = 2): vscode.Diagnostic {
  return {
    message,
    severity,
    source: 'ts',
    code: { value: 2322 },
    range: { start: { line, character: 4 }, end: { line, character: 9 } },
  } as unknown as vscode.Diagnostic;
}

function uri(relative: string): vscode.Uri {
  return vscode.Uri.file(path.join(fixture.root, relative));
}

function report(entries: Array<[vscode.Uri, vscode.Diagnostic[]]>): void {
  vi.mocked(vscode.languages.getDiagnostics).mockImplementation(((file?: vscode.Uri) =>
    file === undefined
      ? entries
      : (entries.find(([entry]) => entry.fsPath === file.fsPath)?.[1] ?? [])) as never);
}

function openEditor(relative: string, from: number, to: number, text: string): void {
  Object.defineProperty(vscode.window, 'activeTextEditor', {
    configurable: true,
    value: {
      selection: {
        isEmpty: text === '',
        start: { line: from - 1, character: 0 },
        end: { line: to - 1, character: 3 },
      },
      document: { uri: uri(relative), isUntitled: false, getText: () => text },
    },
  });
}

beforeEach(async () => {
  fixture = await workspaceFileFixture([
    'src/a.ts',
    'src/b.ts',
    'ignored/c.ts',
    '.env',
    '.gitignore',
  ]);
  await fs.writeFile(path.join(fixture.root, '.gitignore'), 'ignored/\n');
  Object.defineProperty(vscode.workspace, 'isTrusted', { configurable: true, value: true });
});

afterEach(async () => {
  Object.defineProperty(vscode.window, 'activeTextEditor', {
    configurable: true,
    value: undefined,
  });
  (vscode.window.tabGroups as unknown as { all: unknown[] }).all = [];
  vi.mocked(vscode.languages.getDiagnostics).mockReset();
  vi.mocked(vscode.languages.getDiagnostics).mockReturnValue([]);
  setTerminalOutputSource(undefined);
  vi.restoreAllMocks();
  await fixture.dispose();
});

describe('what the agent can ask about this window', () => {
  it('lists errors first, by path in the folder, and counts what it keeps back', async () => {
    report([
      [uri('src/a.ts'), [diagnostic('unused', 1), diagnostic('hint only', 3)]],
      [uri('src/b.ts'), [diagnostic('not assignable')]],
      [uri('ignored/c.ts'), [diagnostic('in an ignored file')]],
      [uri('.env'), [diagnostic('SECRET=1 is wrong')]],
      [vscode.Uri.file('/somewhere/else.ts'), [diagnostic('outside the folder')]],
    ]);

    const answer = await answerEditorQuery({ kind: 'problems' }, fixture.root);

    expect(answer).toEqual({
      kind: 'problems',
      problems: [
        {
          path: 'src/b.ts',
          line: 3,
          column: 5,
          severity: 'error',
          message: 'not assignable',
          source: 'ts',
          code: '2322',
        },
        expect.objectContaining({ path: 'src/a.ts', severity: 'warning', message: 'unused' }),
      ],
      omitted: 2,
    });
  });

  it('reads one file and refuses one outside the folder', async () => {
    report([
      [uri('src/a.ts'), [diagnostic('here')]],
      [uri('src/b.ts'), [diagnostic('not asked for')]],
    ]);

    const one = await answerEditorQuery({ kind: 'problems', path: 'src/a.ts' }, fixture.root);
    expect(one).toMatchObject({ problems: [{ path: 'src/a.ts', message: 'here' }], omitted: 0 });

    const outside = await answerEditorQuery({ kind: 'problems', path: '../x.ts' }, fixture.root);
    expect(outside.kind).toBe('unavailable');
  });

  it('keeps back a file that leads outside the folder through a link', async () => {
    const elsewhere = await fs.mkdtemp(path.join(path.dirname(fixture.root), 'agi-elsewhere-'));
    await fs.writeFile(path.join(elsewhere, 'd.ts'), 'x');
    await fs.symlink(path.join(elsewhere, 'd.ts'), path.join(fixture.root, 'src/link.ts'));
    report([[uri('src/link.ts'), [diagnostic('from elsewhere')]]]);

    const answer = await answerEditorQuery({ kind: 'problems' }, fixture.root);

    await fs.rm(elsewhere, { recursive: true, force: true });
    expect(answer).toEqual({ kind: 'problems', problems: [], omitted: 1 });
  });

  it('names open tabs of the folder with the active one first and its selection', async () => {
    (vscode.window.tabGroups as unknown as { all: unknown[] }).all = [
      {
        tabs: [
          { input: { uri: uri('src/a.ts') }, isDirty: true },
          { input: { original: uri('src/a.ts'), modified: uri('src/b.ts') }, isDirty: false },
          { input: { uri: vscode.Uri.file('/somewhere/else.ts') }, isDirty: false },
          { input: undefined, isDirty: false },
        ],
      },
    ];
    openEditor('src/b.ts', 4, 6, 'const total = 1;');

    const answer = await answerEditorQuery({ kind: 'openTabs' }, fixture.root);

    expect(answer).toEqual({
      kind: 'openTabs',
      tabs: [
        { path: 'src/b.ts', active: true },
        { path: 'src/a.ts', unsaved: true },
      ],
      omitted: 0,
      selection: { path: 'src/b.ts', startLine: 4, endLine: 6, text: 'const total = 1;' },
    });
  });

  it('says where the selection is without its text for a file or a setting that keeps it', async () => {
    openEditor('.env', 1, 1, 'KEY=value');
    const secret = await answerEditorQuery({ kind: 'openTabs' }, fixture.root);
    expect(secret).toMatchObject({ selection: { path: '.env', startLine: 1 } });
    expect(JSON.stringify(secret)).not.toContain('KEY=value');

    openEditor('src/a.ts', 1, 1, 'plain code');
    vi.spyOn(Config, 'editorContextAttachSelection').mockReturnValue(false);
    const off = await answerEditorQuery({ kind: 'openTabs' }, fixture.root);
    expect(JSON.stringify(off)).not.toContain('plain code');
  });

  it('asks the terminals for a bounded number of commands of this folder', async () => {
    const recentCommands = vi.fn().mockReturnValue([]);
    setTerminalOutputSource({ latestOutput: () => undefined, recentCommands });

    await expect(
      answerEditorQuery({ kind: 'terminalCommands', limit: 5_000 }, fixture.root),
    ).resolves.toEqual({ kind: 'terminalCommands', commands: [] });
    expect(recentCommands).toHaveBeenCalledWith(fixture.root, 10);
  });
});
