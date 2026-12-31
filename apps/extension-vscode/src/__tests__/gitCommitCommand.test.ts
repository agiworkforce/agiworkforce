import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

import { setupCommands } from '../core/commandSetup';
import { __resetSubsystemHealthForTests } from '../core/subsystemHealth';
import { __resetStartupWorkForTests } from '../core/startupWork';

function tree(): never {
  return { refresh: vi.fn(), onDidChangeTreeData: vi.fn(() => new vscode.Disposable()) } as never;
}

describe('Git Commit', () => {
  let dir: string;
  let commit: () => Promise<unknown>;
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: dir, stdio: 'pipe', encoding: 'utf8' });

  beforeEach(() => {
    vi.clearAllMocks();
    __resetStartupWorkForTests();
    dir = mkdtempSync(join(tmpdir(), 'agi-git-commit-'));
    git('init', '-q');
    git('config', 'user.email', 'test@example.test');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
    writeFileSync(join(dir, 'app.js'), 'one');
    git('add', '.');
    git('commit', '-q', '-m', 'init');
    writeFileSync(join(dir, 'app.js'), 'two');
    writeFileSync(join(dir, '.env'), 'PASSWORD=not-for-git');

    const handlers = new Map<string, () => Promise<unknown>>();
    vi.mocked(vscode.commands.registerCommand).mockImplementation((id, handler) => {
      handlers.set(id, handler as () => Promise<unknown>);
      return new vscode.Disposable(() => undefined);
    });
    vscode.workspace.workspaceFolders = [{ name: 'repo', index: 0, uri: vscode.Uri.file(dir) }];
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue('Commit 1 file' as never);
    vi.mocked(vscode.window.showInputBox).mockResolvedValue('feat: two');
    setupCommands(new vscode.ExtensionContext(), {
      sidebarProvider: {} as never,
      conversationTreeProvider: tree(),
      cloudTasksTreeProvider: tree(),
      schedulesTreeProvider: tree(),
      projectsTreeProvider: tree(),
      artifactsTreeProvider: tree(),
      artifactContentProvider: {} as never,
      connectorsTreeProvider: tree(),
      localRuntimes: { forWorkspace: vi.fn() } as never,
      contextPanelProvider: tree(),
      memoryTreeProvider: tree(),
      diffDecorationProvider: {} as never,
      diagnosticsProvider: {} as never,
    });
    commit = async () => handlers.get('agi.git.commit')!();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    __resetSubsystemHealthForTests();
    __resetStartupWorkForTests();
    vscode.workspace.workspaceFolders = undefined;
    vi.mocked(vscode.extensions.getExtension).mockReset();
    vi.restoreAllMocks();
  });

  /** VS Code's own Git adds every file when `all` is true, and only the tracked ones for `tracked`. */
  function vscodeGit(): void {
    vi.mocked(vscode.extensions.getExtension).mockReturnValue({
      isActive: true,
      exports: {
        getAPI: () => ({
          repositories: [
            {
              rootUri: vscode.Uri.file(dir),
              commit: async (message: string, options?: { all?: boolean | 'tracked' }) => {
                if (options?.all) git('add', options.all === 'tracked' ? '-u' : '-A', '--', '.');
                git('commit', '-q', '-m', message);
              },
            },
          ],
        }),
      },
    } as never);
  }

  it.each([
    ['through the Git of VS Code', vscodeGit],
    ['with git itself when that is missing', () => undefined],
  ])('leaves a new file out, as its question promises, %s', async (_way, prepare) => {
    prepare();

    await commit();

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        detail: expect.stringContaining(
          "Untracked files aren't included. Use Source Control to choose files.",
        ),
      }),
      'Commit 1 file',
    );
    expect(git('show', '--name-only', '--format=%s', 'HEAD').trim().split(/\n+/)).toEqual([
      'feat: two',
      'app.js',
    ]);
    expect(git('status', '--porcelain').trim()).toBe('?? .env');
  });
});
