import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  assessRecord,
  buildInClone,
  contextFingerprint,
  dependencyClosure,
  fingerprint,
  recordProblems,
  seedsFor,
} from './lib/verification-records.mjs';

const graph = new Map([
  ['app/page.ts', { imports: ['lib/util.ts'] }],
  ['lib/util.ts', { imports: [] }],
  ['lib/other.ts', { imports: [] }],
]);
const ledgerCells = new Map([['S1.01/web', ['app/page.ts']]]);

function write(root, file, text) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
}

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verification-records-'));
  write(root, 'app/page.ts', 'import "../lib/util";');
  write(root, 'app/package.json', '{"name":"app","dependencies":{"lib":"1.0.0"}}');
  write(root, 'lib/util.ts', 'export const a = 1;');
  write(root, 'lib/other.ts', 'export const b = 2;');
  write(
    root,
    'pnpm-lock.yaml',
    'importers:\n\n  app:\n    dependencies:\n      lib: 1.0.0\n\n  other:\n    x: 1\n',
  );
  write(
    root,
    'packages/ai/model-registry/generated/registry.json',
    JSON.stringify({ models: { 'model-a': { identity: { key: 'model-a' }, price: 1 } } }),
  );
  write(
    root,
    'apps/web/lib/prompts/published-prompt-versions.json',
    JSON.stringify({ digests: { 'chat.system@6': 'sha256:aaa' } }),
  );
  return root;
}

function recordFor(root, configuration = {}) {
  const closure = dependencyClosure(graph, seedsFor({ id: 'S1.01', surface: 'web' }, ledgerCells));
  const record = {
    id: 'S1.01',
    surface: 'web',
    tested_on: '2026-11-28',
    build_tested: 'abcdef1',
    worktree_clean: true,
    method: 'runtime',
    outcome: 'pass',
    configuration,
    environment: { platform: 'darwin' },
    evidence: 'knowledge-base/70-qa/evidence/web/x.png',
    recorded_by: 'tester',
  };
  record.inputs = fingerprint(root, closure);
  record.context = contextFingerprint(root, record, closure);
  return record;
}

const at = (root, day) => ({
  root,
  graphFiles: graph,
  ledgerCells,
  now: Date.parse(day),
});

test('the closure follows imports from the ledger evidence', () => {
  const seeds = seedsFor({ id: 'S1.01', surface: 'web' }, ledgerCells);
  assert.deepEqual(dependencyClosure(graph, seeds), ['app/page.ts', 'lib/util.ts']);
});

test('a record holds until code it rests on changes; unrelated changes keep it', () => {
  const root = workspace();
  try {
    const record = recordFor(root);
    assert.equal(assessRecord(record, at(root, '2026-11-29')).state, 'valid');
    write(root, 'lib/other.ts', 'export const b = 3;');
    assert.equal(assessRecord(record, at(root, '2026-11-29')).state, 'valid');
    write(root, 'lib/util.ts', 'export const a = 2;');
    assert.deepEqual(assessRecord(record, at(root, '2026-11-29')), {
      state: 'stale',
      reasons: ['code changed'],
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('dependency versions, the model entry and the system prompt each invalidate it', () => {
  const root = workspace();
  try {
    const record = recordFor(root, { model: 'model-a', prompt: 'chat.system@6' });
    assert.equal(assessRecord(record, at(root, '2026-11-29')).state, 'valid');
    write(root, 'pnpm-lock.yaml', 'importers:\n\n  app:\n    dependencies:\n      lib: 1.1.0\n');
    assert.deepEqual(assessRecord(record, at(root, '2026-11-29')).reasons, [
      'dependency versions changed',
    ]);
    write(
      root,
      'packages/ai/model-registry/generated/registry.json',
      JSON.stringify({ models: { 'model-a': { identity: { key: 'model-a' }, price: 2 } } }),
    );
    write(
      root,
      'apps/web/lib/prompts/published-prompt-versions.json',
      JSON.stringify({ digests: { 'chat.system@6': 'sha256:bbb' } }),
    );
    assert.deepEqual(assessRecord(record, at(root, '2026-11-29')).reasons, [
      'dependency versions changed',
      'model entry changed',
      'system prompt changed',
    ]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('runtime evidence ages out sooner than evidence that only ran repository code', () => {
  const root = workspace();
  try {
    const runtime = recordFor(root);
    assert.equal(assessRecord(runtime, at(root, '2026-12-20')).state, 'expired');
    const automated = { ...runtime, method: 'automated' };
    assert.equal(assessRecord(automated, at(root, '2026-12-20')).state, 'valid');
    assert.equal(
      assessRecord({ ...runtime, recheck_after_days: 60 }, at(root, '2026-12-20')).state,
      'valid',
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a record must name a real item, commit, method, outcome and runtime environment', () => {
  const context = {
    ledgerIds: new Set(['S1.01']),
    fileExists: (file) => file === 'scripts/a.test.mjs',
    commitExists: (sha) => sha === 'abcdef1',
  };
  const good = {
    id: 'S1.01',
    surface: 'web',
    tested_on: '2026-11-28',
    build_tested: 'abcdef1',
    worktree_clean: true,
    method: 'automated',
    outcome: 'pass',
    inputs: { files: 2, sha256: 'a'.repeat(64) },
    evidence: 'e',
    recorded_by: 'tester',
  };
  assert.deepEqual(recordProblems(good, context), []);
  assert.deepEqual(recordProblems({ ...good, id: 'test:scripts/a.test.mjs' }, context), []);
  assert.equal(
    recordProblems(
      { ...good, id: 'S9.99', build_tested: 'fffffff', method: 'vibes', outcome: 'ok' },
      context,
    ).length,
    4,
  );
  assert.deepEqual(recordProblems({ ...good, method: 'runtime' }, context), [
    'a runtime record needs the environment it ran in',
  ]);
});

test('a build counts only when a fresh clone holds it: in history or under an evidence tag', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verification-builds-'));
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  const commit = (message) => {
    git('commit', '--quiet', '--allow-empty', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  try {
    git('init', '--quiet', '-b', 'main');
    git('config', 'user.email', 'tester@example.test');
    git('config', 'user.name', 'tester');
    const base = commit('base');
    git('checkout', '--quiet', '-b', 'side');
    const replaced = commit('replaced before the push');
    const tagged = commit('a release build kept by a tag');
    git('checkout', '--quiet', 'main');
    const tip = commit('tip');
    git('tag', `evidence/${tagged.slice(0, 8)}`, tagged);
    git('tag', 'evidence/not-a-sha', replaced);
    git('tag', 'release-1', replaced);
    git('branch', '--quiet', '-D', 'side');

    const holds = buildInClone(root);
    assert.equal(holds(tip), true, 'the checked-out commit');
    assert.equal(holds(base.slice(0, 7)), true, 'an ancestor, by a short hash');
    assert.equal(holds(tagged), true, 'held by evidence/<its first characters>');
    assert.equal(
      holds(replaced),
      false,
      'in the object store but held by no history or evidence tag',
    );
    assert.equal(holds('0'.repeat(40)), false, 'not an object at all');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
