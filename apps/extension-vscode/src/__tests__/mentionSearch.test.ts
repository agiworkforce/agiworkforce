import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';

import { queryGlob, searchMentionTargets } from '../data/mentionSearch';

function symbol(
  name: string,
  kind: number,
  file: string,
  from: [number, number],
  to: [number, number],
) {
  return {
    name,
    kind,
    location: {
      uri: vscode.Uri.file(file),
      range: {
        start: { line: from[0], character: from[1] },
        end: { line: to[0], character: to[1] },
      },
    },
  };
}

describe('what @ offers in the composer', () => {
  let root: string;
  let originalFolders: typeof vscode.workspace.workspaceFolders;
  let originalFolder: ((uri: vscode.Uri) => vscode.WorkspaceFolder | undefined) | undefined;

  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'agi-mentions-')));
    await fs.mkdir(path.join(root, 'src'));
    await fs.mkdir(path.join(root, 'docs'));
    await fs.writeFile(path.join(root, 'src/tier.ts'), 'ordinary code');
    await fs.writeFile(path.join(root, 'docs/tier.md'), 'ordinary documentation');
    execFileSync('git', ['-c', 'init.templateDir=', 'init', '-q'], { cwd: root });
    originalFolders = vscode.workspace.workspaceFolders;
    originalFolder = vi.mocked(vscode.workspace.getWorkspaceFolder).getMockImplementation();
    vscode.workspace.workspaceFolders = [
      { name: 'workspace', index: 0, uri: vscode.Uri.file(root) },
    ];
    vi.mocked(vscode.workspace.getWorkspaceFolder).mockImplementation((uri) =>
      uri.fsPath.startsWith(`${root}${path.sep}`)
        ? { name: 'workspace', index: 0, uri: vscode.Uri.file(root) }
        : undefined,
    );
    vi.clearAllMocks();
    vscode.window.activeTextEditor = undefined;
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue([]);
    vi.mocked(vscode.workspace.asRelativePath).mockImplementation((target: unknown) =>
      String((target as { fsPath?: string }).fsPath ?? target).replace(`${root}${path.sep}`, ''),
    );
    vi.mocked(vscode.commands.executeCommand).mockResolvedValue(undefined);
  });

  afterEach(async () => {
    vscode.workspace.workspaceFolders = originalFolders;
    if (originalFolder !== undefined)
      vi.mocked(vscode.workspace.getWorkspaceFolder).mockImplementation(originalFolder);
    await fs.rm(root, { recursive: true, force: true });
  });

  it('offers the open files before anything is typed, the one in front first', async () => {
    await fs.writeFile(path.join(root, '.env'), 'KEY=value');
    const tab = (file: string, isActive = false) => ({
      isActive,
      input: new vscode.TabInputText(vscode.Uri.file(path.join(root, file))),
    });
    const groups = vscode.window.tabGroups as unknown as {
      all: unknown[];
      activeTabGroup: unknown;
    };
    const { all, activeTabGroup } = groups;
    const front = { tabs: [tab('.env'), tab('docs/tier.md', true)] };
    groups.activeTabGroup = front;
    groups.all = [{ tabs: [tab('src/tier.ts', true), tab('docs/tier.md')] }, front];
    try {
      expect(await searchMentionTargets('')).toEqual([
        { path: 'docs/tier.md', label: 'docs/tier.md' },
        { path: 'src/tier.ts', label: 'src/tier.ts' },
      ]);
      expect(vscode.workspace.findFiles).not.toHaveBeenCalled();
    } finally {
      Object.assign(groups, { all, activeTabGroup });
    }
  });

  it('offers a symbol the language server knows, with the lines it occupies', async () => {
    vi.mocked(vscode.commands.executeCommand).mockResolvedValue([
      symbol(
        'resolveTierSync',
        vscode.SymbolKind.Function,
        path.join(root, 'src/tier.ts'),
        [11, 0],
        [19, 1],
      ),
    ]);

    const targets = await searchMentionTargets('resolveTier');

    expect(targets).toEqual([
      {
        path: 'src/tier.ts',
        range: { startLine: 11, startCharacter: 0, endLine: 19, endCharacter: 1 },
        label: expect.stringContaining('resolveTierSync'),
      },
    ]);
    expect(targets[0]?.label).toContain('src/tier.ts, lines 12-20');
    expect(vi.mocked(vscode.commands.executeCommand).mock.calls[0]).toEqual([
      'vscode.executeWorkspaceSymbolProvider',
      'resolveTier',
    ]);
  });

  it('offers a folder whose name matches, alongside its files', async () => {
    await fs.mkdir(path.join(root, 'src/components'));
    await fs.writeFile(path.join(root, 'src/components/button.ts'), 'ordinary code');
    vi.mocked(vscode.workspace.findFiles).mockImplementation(async (include: unknown) =>
      String(include).endsWith('*/**')
        ? [vscode.Uri.file(path.join(root, 'src/components/button.ts'))]
        : [],
    );

    const targets = await searchMentionTargets('comp');

    expect(targets).toEqual([{ path: 'src/components/', label: 'src/components/, folder' }]);
  });

  it('withholds a folder whose files git ignores', async () => {
    await fs.mkdir(path.join(root, 'build'));
    await fs.writeFile(path.join(root, 'build/out.js'), 'generated');
    await fs.writeFile(path.join(root, '.gitignore'), 'build/\n');
    vi.mocked(vscode.workspace.findFiles).mockImplementation(async (include: unknown) =>
      String(include).endsWith('*/**') ? [vscode.Uri.file(path.join(root, 'build/out.js'))] : [],
    );

    expect(await searchMentionTargets('build')).toEqual([]);
  });

  it('offers a folder by its own policy, not by the first file found in it', async () => {
    await fs.mkdir(path.join(root, 'odd'));
    await fs.writeFile(path.join(root, 'odd/plain.js'), 'ordinary code');
    await fs.symlink('/etc/hosts', path.join(root, 'odd/escape-hosts'));
    vi.mocked(vscode.workspace.findFiles).mockImplementation(async (include: unknown) =>
      String(include).endsWith('*/**')
        ? [
            vscode.Uri.file(path.join(root, 'odd/escape-hosts')),
            vscode.Uri.file(path.join(root, 'odd/plain.js')),
          ]
        : [],
    );

    expect(await searchMentionTargets('odd')).toEqual([{ path: 'odd/', label: 'odd/, folder' }]);
  });

  it('matches regardless of case and never reads the query as glob syntax', async () => {
    await fs.mkdir(path.join(root, 'odd'));
    await fs.writeFile(path.join(root, 'odd/weird name [v2].js'), 'ordinary code');
    await fs.writeFile(path.join(root, 'odd/{brace}.js'), 'ordinary code');
    const files = [
      vscode.Uri.file(path.join(root, 'odd/weird name [v2].js')),
      vscode.Uri.file(path.join(root, 'odd/{brace}.js')),
      vscode.Uri.file(path.join(root, 'src/tier.ts')),
    ];
    vi.mocked(vscode.workspace.findFiles).mockImplementation(async (include: unknown) =>
      String(include).endsWith('*/**') ? [] : files,
    );

    expect(queryGlob('Fo[1]{a,b}*')).toBe('[fF][oO]?1??[aA]?[bB]??');
    expect((await searchMentionTargets('[V2')).map((target) => target.path)).toEqual([
      'odd/weird name [v2].js',
    ]);
    expect((await searchMentionTargets('{brace')).map((target) => target.path)).toEqual([
      'odd/{brace}.js',
    ]);
    expect((await searchMentionTargets('TIER')).map((target) => target.path)).toEqual([
      'src/tier.ts',
    ]);
  });

  it('searches the named folder when a multi-root query starts with its name', async () => {
    const ledger = path.join(root, 'ledger');
    await fs.mkdir(path.join(ledger, 'src'), { recursive: true });
    await fs.writeFile(path.join(ledger, 'src/format.js'), 'ledger code');
    execFileSync('git', ['-c', 'init.templateDir=', 'init', '-q'], { cwd: ledger });
    const folders = [
      { name: 'workspace', index: 0, uri: vscode.Uri.file(root) },
      { name: 'ledger', index: 1, uri: vscode.Uri.file(ledger) },
    ];
    vscode.workspace.workspaceFolders = folders;
    vi.mocked(vscode.workspace.getWorkspaceFolder).mockImplementation((uri) =>
      uri.fsPath.startsWith(`${ledger}${path.sep}`) ? folders[1] : folders[0],
    );
    vi.mocked(vscode.workspace.asRelativePath).mockImplementation((target: unknown) => {
      const fsPath = String((target as { fsPath?: string }).fsPath ?? target);
      return fsPath.startsWith(`${ledger}${path.sep}`)
        ? `ledger/${path.relative(ledger, fsPath)}`
        : `workspace/${path.relative(root, fsPath)}`;
    });
    const searched: unknown[] = [];
    vi.mocked(vscode.workspace.findFiles).mockImplementation(async (include: unknown) => {
      searched.push(include);
      const relative = include as { base?: { name?: string }; pattern?: string };
      return relative.base?.name === 'ledger' && relative.pattern?.endsWith('*') === true
        ? [vscode.Uri.file(path.join(ledger, 'src/format.js'))]
        : [];
    });

    const targets = await searchMentionTargets('ledger/src/form');

    expect(targets.map((target) => target.path)).toEqual(['ledger/src/format.js']);
    expect(searched[0]).toMatchObject({ base: { name: 'ledger' } });
  });

  it('cancels the previous search when the next keystroke starts one', async () => {
    const tokens: vscode.CancellationToken[] = [];
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.mocked(vscode.workspace.findFiles).mockImplementation((async (
      _include: unknown,
      _exclude: unknown,
      _max: unknown,
      token: vscode.CancellationToken,
    ) => {
      tokens.push(token);
      if (tokens.length <= 2) await held;
      return [vscode.Uri.file(path.join(root, 'src/tier.ts'))];
    }) as never);

    const first = searchMentionTargets('ti');
    await Promise.resolve();
    const second = searchMentionTargets('tier');
    release();

    expect(await first).toEqual([]);
    expect(tokens[0]?.isCancellationRequested).toBe(true);
    expect((await second).map((target) => target.path)).toEqual(['src/tier.ts']);
  });

  it('a cancelled search for the same query answers with the newer results', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    let calls = 0;
    vi.mocked(vscode.workspace.findFiles).mockImplementation((async () => {
      calls += 1;
      if (calls <= 2) await held;
      return [vscode.Uri.file(path.join(root, 'src/tier.ts'))];
    }) as never);

    const first = searchMentionTargets('tier');
    await Promise.resolve();
    const retyped = searchMentionTargets('tier');
    release();

    expect((await retyped).map((target) => target.path)).toEqual(['src/tier.ts']);
    expect((await first).map((target) => target.path)).toEqual(['src/tier.ts']);
  });

  it('puts symbols above plain file matches', async () => {
    vi.mocked(vscode.commands.executeCommand).mockResolvedValue([
      symbol('Tier', vscode.SymbolKind.Class, path.join(root, 'src/tier.ts'), [3, 0], [8, 1]),
    ]);
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue([
      vscode.Uri.file(path.join(root, 'docs/tier.md')),
    ]);

    const targets = await searchMentionTargets('tier');

    expect(targets.map((target) => target.path)).toEqual(['src/tier.ts', 'docs/tier.md']);
  });

  it('still offers files in an editor with no workspace symbol provider', async () => {
    vi.mocked(vscode.commands.executeCommand).mockRejectedValue(
      new Error('command not found: vscode.executeWorkspaceSymbolProvider'),
    );
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue([
      vscode.Uri.file(path.join(root, 'src/tier.ts')),
    ]);

    const targets = await searchMentionTargets('tier');

    expect(targets.map((target) => target.path)).toEqual(['src/tier.ts']);
  });

  it('withholds ignored files even when the language server offers them', async () => {
    await fs.writeFile(path.join(root, '.gitignore'), 'src/tier.ts\n');
    vi.mocked(vscode.commands.executeCommand).mockResolvedValue([
      symbol('Tier', vscode.SymbolKind.Class, path.join(root, 'src/tier.ts'), [0, 0], [0, 0]),
    ]);
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue([
      vscode.Uri.file(path.join(root, 'src/tier.ts')),
    ]);

    expect(await searchMentionTargets('tier')).toEqual([]);
  });

  it('withholds a symbol offered through a credential symlink', async () => {
    await fs.writeFile(path.join(root, '.env'), 'controlled credential');
    const alias = path.join(root, 'alias.ts');
    await fs.symlink(path.join(root, '.env'), alias);
    vi.mocked(vscode.commands.executeCommand).mockResolvedValue([
      symbol('Tier', vscode.SymbolKind.Class, alias, [0, 0], [0, 0]),
    ]);

    expect(await searchMentionTargets('tier')).toEqual([]);
  });

  it('does not offer the same file and range twice', async () => {
    vi.mocked(vscode.commands.executeCommand).mockResolvedValue([
      symbol('Tier', vscode.SymbolKind.Class, path.join(root, 'src/tier.ts'), [0, 0], [0, 0]),
      symbol('Tier', vscode.SymbolKind.Interface, path.join(root, 'src/tier.ts'), [0, 0], [0, 0]),
    ]);

    const targets = await searchMentionTargets('tier');

    expect(targets).toHaveLength(1);
  });
});
