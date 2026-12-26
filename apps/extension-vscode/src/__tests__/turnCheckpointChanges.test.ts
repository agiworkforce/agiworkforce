import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import type { CheckpointDiffResponse, CheckpointFileResponse } from '@agiworkforce/types/protocol';
import { showTurnCheckpointChanges } from '../features/sidebar-webview/developerOutput';

function diff(files: CheckpointDiffResponse['files']): CheckpointDiffResponse {
  return { threadId: 'thread-1', turnId: 'turn-1', index: 2, files };
}

function file(
  path: string,
  status: 'added' | 'modified' | 'deleted' = 'modified',
  binary = false,
): CheckpointDiffResponse['files'][number] {
  return { path, status, binary, hunks: [] };
}

function before(path: string, text?: string): CheckpointFileResponse {
  return {
    threadId: 'thread-1',
    turnId: 'turn-1',
    path,
    absolutePath: `/repo/${path}`,
    ...(text === undefined ? {} : { before: text }),
  } as CheckpointFileResponse;
}

// The shared vscode mock has no Uri.from; this file supplies one rather than changing the mock.
const UriClass = vscode.Uri as unknown as {
  from?: (c: { scheme: string; path?: string; query?: string }) => vscode.Uri;
  parse: (value: string) => vscode.Uri;
};
UriClass.from ??= ({ scheme, path = '', query = '' }) =>
  UriClass.parse(`${scheme}:${path}${query ? `?${query}` : ''}`);

describe('Review changes in VS Code diff views', () => {
  beforeEach(() => {
    vi.mocked(vscode.commands.executeCommand).mockReset().mockResolvedValue(undefined);
  });

  it('opens one file in the side-by-side diff, before the turn against the file now', async () => {
    const read = vi.fn(async (path: string) => before(path, 'old\n'));

    await showTurnCheckpointChanges(diff([file('src/cart.js')]), read);

    expect(read).toHaveBeenCalledWith('src/cart.js');
    const [command, left, right, title] = vi.mocked(vscode.commands.executeCommand).mock
      .calls[0] as [string, vscode.Uri, vscode.Uri, string];
    expect(command).toBe('vscode.diff');
    expect(left.scheme).toBe('agi-turn-review');
    expect(left.path).toBe('/repo/src/cart.js');
    expect(right.scheme).toBe('file');
    expect(right.fsPath).toBe('/repo/src/cart.js');
    expect(title).toBe('src/cart.js, before this reply and now');
  });

  it('opens several files in the multi-file changes editor and leaves binary ones out', async () => {
    const read = vi.fn(async (path: string) =>
      path === 'logo.png' ? { ...before(path), binary: true } : before(path, 'x\n'),
    );

    const opened = await showTurnCheckpointChanges(
      diff([
        file('a.js'),
        file('b.js', 'added'),
        file('logo.png'),
        file('font.bin', 'modified', true),
      ]),
      read,
    );

    expect(opened).toEqual({ skipped: ['logo.png', 'font.bin'], perFile: false });
    expect(read).not.toHaveBeenCalledWith('font.bin');
    const [command, title, resources] = vi.mocked(vscode.commands.executeCommand).mock.calls[0] as [
      string,
      string,
      Array<[vscode.Uri, vscode.Uri, vscode.Uri]>,
    ];
    expect(command).toBe('vscode.changes');
    expect(title).toBe('Turn 2 changes');
    expect(
      resources.map(([label, left, right]) => [label.fsPath, left.path, right.fsPath]),
    ).toEqual([
      ['/repo/a.js', '/repo/a.js', '/repo/a.js'],
      ['/repo/b.js', '/repo/b.js', '/repo/b.js'],
    ]);
  });

  it('falls back to one diff per file when the changes editor is missing', async () => {
    vi.mocked(vscode.commands.executeCommand).mockImplementation(async (command: string) => {
      if (command === 'vscode.changes') throw new Error('command not found');
      return undefined;
    });

    const opened = await showTurnCheckpointChanges(
      diff([file('a.js'), file('gone.js', 'deleted')]),
      async (path) => before(path, 'x\n'),
    );

    expect(opened.perFile).toBe(true);
    const diffs = vi
      .mocked(vscode.commands.executeCommand)
      .mock.calls.filter(([command]) => command === 'vscode.diff') as Array<
      [string, vscode.Uri, vscode.Uri, string]
    >;
    expect(diffs.map(([, , right]) => right.scheme)).toEqual(['file', 'agi-turn-review']);
  });
});
