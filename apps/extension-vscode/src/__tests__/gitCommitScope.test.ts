import { execFileSync } from 'node:child_process';
import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { trackedChangesToCommit } from '../core/commandSetup';

// VSCODE-GIT-COMMIT-SCOPE-CONFIRMATION-01: Git Commit names the files a commit of every tracked
// change takes, before it asks for a message.
describe('the files a commit of every tracked change includes', () => {
  const repos: string[] = [];
  afterEach(() => {
    for (const repo of repos.splice(0)) rmSync(repo, { recursive: true, force: true });
  });

  function repo(): string {
    const dir = mkdtempSync(join(tmpdir(), 'agi-commit-scope-'));
    repos.push(dir);
    const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
    git('init', '-q');
    git('config', 'user.email', 'test@example.test');
    git('config', 'user.name', 'Test');
    writeFileSync(join(dir, 'a.js'), 'a');
    writeFileSync(join(dir, 'b.js'), 'b');
    writeFileSync(join(dir, 'c.js'), 'c');
    git('add', '.');
    git('commit', '-q', '-m', 'init');
    return dir;
  }

  it('lists staged and unstaged tracked changes and a rename by its new name, not untracked files', async () => {
    const dir = repo();
    writeFileSync(join(dir, 'a.js'), 'changed');
    renameSync(join(dir, 'b.js'), join(dir, 'renamed b.js'));
    execFileSync('git', ['add', '-A', 'b.js', 'renamed b.js'], { cwd: dir, stdio: 'pipe' });
    writeFileSync(join(dir, 'new.js'), 'untracked');

    const files = await trackedChangesToCommit(dir);

    expect(files?.sort()).toEqual(['a.js', 'renamed b.js']);
  });

  it('is empty for a clean tree and undefined outside a repository', async () => {
    expect(await trackedChangesToCommit(repo())).toEqual([]);
    const plain = mkdtempSync(join(tmpdir(), 'agi-not-a-repo-'));
    repos.push(plain);
    expect(await trackedChangesToCommit(plain)).toBeUndefined();
  });
});
