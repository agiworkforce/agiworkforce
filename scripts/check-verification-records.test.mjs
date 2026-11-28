import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  assessRecord,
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

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verification-records-'));
  for (const [file, text] of [
    ['app/page.ts', 'import "../lib/util";'],
    ['lib/util.ts', 'export const a = 1;'],
    ['lib/other.ts', 'export const b = 2;'],
  ]) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  return root;
}

const baseRecord = (inputs) => ({
  id: 'S1.01',
  surface: 'web',
  tested_on: '2026-11-28',
  build_tested: 'abcdef1',
  worktree_clean: true,
  method: 'runtime',
  outcome: 'pass',
  inputs,
  evidence: 'knowledge-base/70-qa/evidence/web/x.png',
  recorded_by: 'tester',
});

test('the closure follows imports from the ledger evidence', () => {
  const seeds = seedsFor({ id: 'S1.01', surface: 'web' }, ledgerCells);
  assert.deepEqual(dependencyClosure(graph, seeds), ['app/page.ts', 'lib/util.ts']);
});

test('a record stays valid until a file it depends on changes, and expires by age', () => {
  const root = workspace();
  try {
    const inputs = fingerprint(root, ['app/page.ts', 'lib/util.ts']);
    const record = baseRecord(inputs);
    const context = {
      root,
      graphFiles: graph,
      ledgerCells,
      now: Date.parse('2026-11-29'),
      maxAgeDays: 30,
    };
    assert.equal(assessRecord(record, context), 'valid');
    fs.writeFileSync(path.join(root, 'lib/other.ts'), 'export const b = 3;');
    assert.equal(assessRecord(record, context), 'valid', 'an unrelated change keeps the evidence');
    fs.writeFileSync(path.join(root, 'lib/util.ts'), 'export const a = 2;');
    assert.equal(assessRecord(record, context), 'stale', 'a dependency change invalidates it');
    assert.equal(assessRecord(record, { ...context, now: Date.parse('2027-02-01') }), 'expired');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a record must name a real item, commit, method and outcome', () => {
  const context = {
    ledgerIds: new Set(['S1.01']),
    fileExists: (file) => file === 'scripts/a.test.mjs',
    commitExists: (sha) => sha === 'abcdef1',
  };
  const good = baseRecord({ files: 2, sha256: 'a'.repeat(64) });
  assert.deepEqual(recordProblems(good, context), []);
  assert.deepEqual(recordProblems({ ...good, id: 'test:scripts/a.test.mjs' }, context), []);
  const bad = recordProblems(
    { ...good, id: 'S9.99', build_tested: 'fffffff', method: 'vibes', outcome: 'ok' },
    context,
  );
  assert.equal(bad.length, 4);
  assert.deepEqual(recordProblems({ ...good, evidence: '' }, context), ['missing evidence']);
});
