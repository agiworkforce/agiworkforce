import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as vscode from 'vscode';
import { VscodeRemoteControl } from '../features/remote-control/remoteControlService';
import type { LocalRuntimePool } from '../integrations/localRuntimePool';
import { workspaceFileFixture } from './workspaceFileFixture';

type RemoteControlModule = typeof import('@agiworkforce/utils/remote-control');
type HostOptions = Parameters<RemoteControlModule['createRemoteControlHost']>[0];
const hostOptions = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock('@agiworkforce/utils/remote-control', async (importOriginal) => ({
  ...(await importOriginal<RemoteControlModule>()),
  createRemoteControlHost: (options: unknown) => {
    hostOptions.current = options;
    return { start: vi.fn(), stop: vi.fn(), handleSessionEvent: vi.fn() };
  },
}));

describe('the changes a phone asks for', () => {
  let fixture: Awaited<ReturnType<typeof workspaceFileFixture>>;
  let source: Awaited<ReturnType<typeof workspaceFileFixture>>;
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.com',
        '-c',
        'commit.gpgsign=false',
      ].concat(args),
      { cwd: fixture.root, stdio: 'pipe' },
    );

  beforeEach(async () => {
    fixture = await workspaceFileFixture(['src/tax.js']);
    source = await workspaceFileFixture(['notes.md']);
    vscode.workspace.workspaceFolders = [
      { name: 'workspace', index: 0, uri: vscode.Uri.file(fixture.root) },
    ];
    git('-C', source.root, 'add', '-A');
    git('-C', source.root, 'commit', '-q', '-m', 'first');
    git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', source.root, 'notes');
    git('add', '-A');
    git('commit', '-q', '-m', 'first');
  });

  afterEach(async () => {
    await source.dispose();
    await fixture.dispose();
  });

  it('runs no program that the repository or a submodule names for its diffs', async () => {
    const marker = path.join(source.root, 'ran');
    git('config', 'diff.submodule', 'diff');
    git('config', 'diff.probe.textconv', `touch '${marker}' #`);
    git('-C', 'notes', 'config', 'diff.external', `touch '${marker}' #`);
    await fs.writeFile(path.join(fixture.root, '.gitattributes'), '*.js diff=probe\n');
    await fs.writeFile(path.join(fixture.root, 'src/tax.js'), '// Plain');
    await fs.writeFile(path.join(fixture.root, 'notes/notes.md'), 'changed');
    new VscodeRemoteControl(
      {
        secrets: {},
        extensionMode: vscode.ExtensionMode.Test,
      } as unknown as vscode.ExtensionContext,
      {} as LocalRuntimePool,
    );
    const { code } = hostOptions.current as HostOptions;
    const root = code.defaultRoot();

    const diff = await code.readDiff(root!.id, ['src/tax.js', 'notes']);

    expect(diff).toContain('+// Plain');
    expect(diff).toContain('+Subproject commit');
    await expect(fs.stat(marker)).rejects.toThrow();
  });
});
