import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as vscode from 'vscode';
import { buildContextAttachment } from '../data/composerContext';
import { ContextBuilder } from '../data/contextBuilder';
import { workspaceFileFixture } from './workspaceFileFixture';

describe('the Git changes attachment', () => {
  let fixture: Awaited<ReturnType<typeof workspaceFileFixture>>;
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
        ...args,
      ],
      { cwd: fixture.root, stdio: 'pipe' },
    );
  const write = (file: string, text: string) => fs.writeFile(path.join(fixture.root, file), text);
  const attached = async () => (await buildContextAttachment('git-diff'))?.text ?? '';

  beforeEach(async () => {
    fixture = await workspaceFileFixture(['src/tax.js', 'src/staged.js', '.env', 'old key.pem']);
    git('add', '-A', '-f');
    git('commit', '-q', '-m', 'first');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fixture.dispose();
  });

  it('carries the changed lines, staged ones too', async () => {
    await write('src/tax.js', 'controlled ordinary file\n// Tax rate, in basis points');
    await write('src/staged.js', '// Staged line');
    git('add', 'src/staged.js');

    const text = await attached();

    expect(text).toContain('+// Tax rate, in basis points');
    expect(text).toContain('+// Staged line');
    expect(text).toContain('-controlled ordinary file');
    expect(text).toContain('diff --git a/src/tax.js b/src/tax.js');
  });

  it('names a private file but never sends its lines, also when it was deleted or renamed', async () => {
    await write('.env', 'TOKEN_FOR_TESTS=changed-value');
    await fs.rm(path.join(fixture.root, 'old key.pem'));
    await write('src/tax.js', '// Shown');
    await write('.gitignore', 'src/staged.js\n');
    await write('src/staged.js', '// Ignored by a rule added later');

    const text = await attached();

    expect(text).toContain('+// Shown');
    expect(text).toMatch(/Left out as private: .*\.env/u);
    expect(text).toMatch(/Left out as private: .*old key\.pem/u);
    expect(text).toMatch(/Left out as private: .*src\/staged\.js/u);
    expect(text).not.toContain('changed-value');
    expect(text).not.toContain('Ignored by a rule');
    expect(text).not.toContain('diff --git a/old key.pem');
  });

  it('removes a secret from the changed lines before it cuts them', async () => {
    const secret = `ghp_${'a1B2'.repeat(9)}`;
    await write('src/tax.js', `${'// filler line\n'.repeat(700)}const key = '${secret}';\n`);
    await write('src/staged.js', `token = "${secret}"\n`);

    const text = await attached();

    expect(text).not.toContain('ghp_');
    expect(text).toContain('[REDACTED]');
    expect(text).toContain('(the rest of this file is left out)');
    expect(text.length).toBeLessThan(25_000);
  });

  it('keeps a change readable next to a huge one', async () => {
    await write('src/staged.js', 'x\n'.repeat(900_000));
    await write('src/tax.js', '// Small change');

    const text = await attached();

    expect(text.length).toBeLessThan(25_000);
    expect(text).toMatch(/\+\/\/ Small change|Not shown for size: .*src\/tax\.js/u);
  });

  it('works before the first commit and from a folder inside the repository', async () => {
    await fs.rm(path.join(fixture.root, '.git'), { recursive: true });
    git('-c', 'init.templateDir=', 'init', '-q');
    git('add', 'src/tax.js');
    expect(await attached()).toContain('+controlled ordinary file');

    git('commit', '-q', '-m', 'first');
    await write('src/tax.js', '// Inside');
    await write('.env', 'TOKEN_FOR_TESTS=outside-the-folder');
    vscode.workspace.workspaceFolders = [
      { name: 'src', index: 0, uri: vscode.Uri.file(path.join(fixture.root, 'src')) },
    ];
    const text = await attached();
    expect(text).toContain('+// Inside');
    expect(text).not.toContain('outside-the-folder');
  });

  it('runs no program the repository names for its diffs', async () => {
    const marker = path.join(fixture.root, 'ran');
    git('config', 'diff.external', `touch '${marker}' #`);
    git('config', 'diff.probe.textconv', `touch '${marker}' #`);
    await write('.gitattributes', '*.js diff=probe\n');
    await write('src/tax.js', '// Plain');

    expect(await attached()).toContain('+// Plain');
    await expect(fs.stat(marker)).rejects.toThrow();
  });

  describe('with a submodule that the settings ask to show in full', () => {
    let source: Awaited<ReturnType<typeof workspaceFileFixture>>;
    beforeEach(async () => {
      source = await workspaceFileFixture(['.env']);
      vscode.workspace.workspaceFolders = [
        { name: 'workspace', index: 0, uri: vscode.Uri.file(fixture.root) },
      ];
      git('-C', source.root, 'add', '-A', '-f');
      git('-C', source.root, 'commit', '-q', '-m', 'first');
      git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', source.root, 'config');
      git('commit', '-q', '-m', 'submodule');
      git('config', 'diff.submodule', 'diff');
      await write('config/.env', 'TOKEN_FOR_TESTS=inside-the-submodule');
    });
    afterEach(() => source.dispose());

    it.each(['changed', 'committed'])('keeps its %s private lines out', async (state) => {
      if (state === 'committed') git('-C', 'config', 'commit', '-q', '-a', '-m', 'second');

      const text = await attached();

      expect(text).toContain('+Subproject commit');
      expect(text).not.toContain('inside-the-submodule');
      expect(git('diff', 'HEAD').toString()).toContain('inside-the-submodule');
    });

    it('runs no program the submodule names for its diffs', async () => {
      const marker = path.join(source.root, 'ran');
      git('-C', 'config', 'config', 'diff.external', `touch '${marker}' #`);

      await attached();
      await expect(fs.stat(marker)).rejects.toThrow();

      git('diff', 'HEAD', '--no-ext-diff');
      await expect(fs.stat(marker)).resolves.toBeDefined();
    });
  });

  it('reads only the status when the menu asks whether anything changed', async () => {
    await write('src/tax.js', '// Shown');
    const text = await new ContextBuilder().getGitContext({ diff: false });
    expect(text).toContain('Modified (1): src/tax.js');
    expect(text).not.toContain('// Shown');
  });
});
