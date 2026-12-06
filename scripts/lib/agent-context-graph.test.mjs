import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  GENERATED_DIR,
  MANIFEST,
  renderKey,
  staleReason,
  writeRender,
} from './agent-context-graph.mjs';
import { initSandboxRepository, sandboxGit, sandboxGitEnv } from './sandbox-git.mjs';
import { makeTempDir } from './test-temp-dir.mjs';

// The helper under test runs git with the inherited environment; drop any GIT_* a hook exported
// so it cannot reach the repository the tests run from.
const scrubbed = sandboxGitEnv();
for (const name of Object.keys(process.env)) {
  if (!(name in scrubbed)) delete process.env[name];
}

function git(root, ...args) {
  sandboxGit(root, args, { stdio: 'ignore' });
}

function repository() {
  const root = makeTempDir('agent-context-graph-');
  initSandboxRepository(root, { stdio: 'ignore' });
  git(root, 'config', 'user.email', 'test@example.invalid');
  git(root, 'config', 'user.name', 'test');
  fs.writeFileSync(path.join(root, 'a.mjs'), 'export const a = 1;\n');
  git(root, 'add', 'a.mjs');
  git(root, 'commit', '-q', '-m', 'first');
  return root;
}

const RENDER = {
  [MANIFEST]: '{"$generated":"x","files":[]}\n',
  'knowledge-graph/files/root.jsonl': '{"$generated":"x"}\n{"path":"a.mjs"}\n',
};

function siblings(root) {
  return fs
    .readdirSync(path.join(root, path.dirname(GENERATED_DIR)))
    .filter((name) => name !== path.basename(GENERATED_DIR));
}

test('a missing render, or one whose manifest has no render key, is stale', () => {
  const root = repository();
  assert.equal(staleReason(root), 'not rendered in this checkout');
  const dir = path.join(root, GENERATED_DIR);
  fs.mkdirSync(path.join(dir, 'knowledge-graph'), { recursive: true });
  fs.writeFileSync(path.join(dir, MANIFEST), '{}\n');
  assert.equal(staleReason(root), 'rendered without a render key');
});

test('a written render is current, keeps its files and leaves no staging copy', () => {
  const root = repository();
  writeRender(root, RENDER, renderKey(root));
  assert.equal(staleReason(root), null);
  const dir = path.join(root, GENERATED_DIR);
  assert.equal(
    fs.readFileSync(path.join(dir, 'knowledge-graph/files/root.jsonl'), 'utf8'),
    RENDER['knowledge-graph/files/root.jsonl'],
  );
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), 'utf8')).$generated, 'x');
  assert.deepEqual(siblings(root), []);

  writeRender(root, RENDER, renderKey(root));
  assert.equal(staleReason(root), null);
  assert.deepEqual(siblings(root), []);
});

test('a render that fails to write leaves the previous render and no staging copy', () => {
  const root = repository();
  writeRender(root, RENDER, renderKey(root));
  assert.throws(() =>
    writeRender(root, { ...RENDER, 'knowledge-graph/\0bad': 'x' }, renderKey(root)),
  );
  assert.equal(staleReason(root), null);
  assert.deepEqual(siblings(root), []);
});

test('a render is current until HEAD, the index or the worktree moves', () => {
  const root = repository();
  writeRender(root, RENDER, renderKey(root));

  fs.writeFileSync(path.join(root, 'a.mjs'), 'export const a = 2;\n');
  assert.equal(staleReason(root), 'rendered before the current uncommitted changes');
  git(root, 'add', 'a.mjs');
  assert.equal(staleReason(root), 'rendered before the current uncommitted changes');

  writeRender(root, RENDER, renderKey(root));
  assert.equal(staleReason(root), null);
  git(root, 'commit', '-q', '-m', 'second');
  assert.match(staleReason(root), /HEAD moved$/);
});

test('an untracked entry under a workspace root makes the render stale; elsewhere it does not', () => {
  const root = repository();
  writeRender(root, RENDER, renderKey(root));
  fs.writeFileSync(path.join(root, 'notes.md'), 'scratch\n');
  assert.equal(staleReason(root), null);
  fs.mkdirSync(path.join(root, 'packages/new'), { recursive: true });
  fs.writeFileSync(path.join(root, 'packages/new/package.json'), '{}\n');
  assert.equal(staleReason(root), 'rendered before the current untracked files');
});

test('a checkout from before E39 that still tracks the render uses it unchanged', () => {
  const root = repository();
  const dir = path.join(root, GENERATED_DIR);
  fs.mkdirSync(path.join(dir, 'knowledge-graph'), { recursive: true });
  fs.writeFileSync(path.join(dir, MANIFEST), '{}\n');
  git(root, 'add', '-f', GENERATED_DIR);
  git(root, 'commit', '-q', '-m', 'tracked render');
  fs.writeFileSync(path.join(root, 'a.mjs'), 'export const a = 3;\n');
  assert.equal(staleReason(root), null);
});
