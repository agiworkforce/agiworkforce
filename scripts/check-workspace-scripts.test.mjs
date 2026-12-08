import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkWorkspaceScripts } from './check-workspace-scripts.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MISSING = /package\.json script build references missing pnpm filter @fixture\/missing/;

function write(root, relative, content) {
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
  fs.writeFileSync(path.join(root, relative), content);
}

function checkout() {
  const root = makeTempDir('agi-workspace-scripts-');
  execFileSync('git', ['init', '-q'], { cwd: root });
  write(root, '.gitignore', '.worktrees/\n');
  write(
    root,
    'package.json',
    JSON.stringify({
      name: 'fixture-root',
      scripts: { build: 'pnpm --filter @fixture/missing build' },
    }),
  );
  write(root, 'apps/present/package.json', JSON.stringify({ name: '@fixture/present' }));
  return root;
}

test('the repository as it stands passes', () => {
  assert.deepEqual(checkWorkspaceScripts(repoRoot), []);
});

test('a filter target no workspace package declares fails', () => {
  const errors = checkWorkspaceScripts(checkout());
  assert.equal(errors.length, 1);
  assert.match(errors[0], MISSING);
});

test('an ignored worktree copy does not supply a missing filter target (AUDIT-FAILURE-NESTED-CHECKOUT-SCAN-01)', () => {
  const root = checkout();
  write(
    root,
    '.worktrees/copy/apps/missing/package.json',
    JSON.stringify({ name: '@fixture/missing' }),
  );
  const errors = checkWorkspaceScripts(root);
  assert.equal(errors.length, 1);
  assert.match(errors[0], MISSING);
});

test('a nested repository does not supply a missing filter target', () => {
  const root = checkout();
  write(root, 'vendor/other/package.json', JSON.stringify({ name: '@fixture/missing' }));
  execFileSync('git', ['init', '-q'], { cwd: path.join(root, 'vendor/other') });
  const errors = checkWorkspaceScripts(root);
  assert.equal(errors.length, 1);
  assert.match(errors[0], MISSING);
});

test('a new, not yet committed package of this checkout still counts', () => {
  const root = checkout();
  write(root, 'apps/missing/package.json', JSON.stringify({ name: '@fixture/missing' }));
  assert.deepEqual(checkWorkspaceScripts(root), []);
});

test('outside a git checkout the guard refuses instead of walking the disk', () => {
  const root = makeTempDir('agi-workspace-scripts-nogit-');
  write(root, 'package.json', JSON.stringify({ name: 'x' }));
  assert.throws(() => checkWorkspaceScripts(root), /git ls-files failed/);
});
