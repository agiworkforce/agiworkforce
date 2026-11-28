import assert from 'node:assert/strict';
import { test } from 'node:test';
import { affectedClosure, assess, importersOf } from './evidence-affected.mjs';

const files = new Map([
  ['lib/util.ts', { role: 'source', imports: [] }],
  ['app/page.tsx', { role: 'source', imports: ['lib/util.ts'] }],
  ['app/other.tsx', { role: 'source', imports: [] }],
  ['__tests__/page.test.tsx', { role: 'test', imports: ['app/page.tsx'] }],
  ['docs/guide.md', { role: 'doc', imports: [] }],
]);
const importers = importersOf(files);
const cells = [
  { id: 'S1.01', surface: 'web', status: 'done', live: 'PASS', evidence: ['app/page.tsx'] },
  { id: 'S1.02', surface: 'web', status: 'done', evidence: ['app/other.tsx'] },
];
const now = Date.parse('2026-11-28');
const base = { files, importers, cells, now, maxAgeDays: 30 };

test('a change reaches every transitive importer', () => {
  assert.deepEqual([...affectedClosure(['lib/util.ts'], importers)].sort(), [
    '__tests__/page.test.tsx',
    'app/page.tsx',
    'lib/util.ts',
  ]);
});

test('a documentation-only change invalidates no test, item or result', () => {
  const report = assess({
    ...base,
    changed: new Set(['docs/guide.md']),
    results: [{ app: 'web', id: 'S1.01', tested_on: '2026-11-20', build_tested: 'abc' }],
    changedFor: () => new Set(['docs/guide.md']),
  });
  assert.deepEqual(report.tests, []);
  assert.deepEqual(report.items, []);
  assert.equal(report.recorded[0].state, 'valid');
});

test('a dependency change flags the dependent test, item and result only', () => {
  const report = assess({
    ...base,
    changed: new Set(['lib/util.ts']),
    results: [
      { app: 'web', id: 'S1.01', tested_on: '2026-11-20', build_tested: 'abc' },
      { app: 'web', id: 'S1.02', tested_on: '2026-11-20', build_tested: 'abc' },
      { app: 'web', id: 'S1.02', tested_on: '2026-09-01', build_tested: 'old' },
      { app: 'web', id: 'S9.99', tested_on: '2026-11-20', build_tested: 'abc' },
      { app: 'web', id: 'S1.01', tested_on: '2026-11-20', build_tested: 'typo' },
    ],
    changedFor: (commit) => (commit === 'typo' ? null : new Set(['lib/util.ts'])),
  });
  assert.deepEqual(report.tests, ['__tests__/page.test.tsx']);
  assert.deepEqual(
    report.items.map((item) => item.id),
    ['S1.01'],
  );
  assert.deepEqual(
    report.recorded.map((row) => row.state),
    ['stale', 'valid', 'expired', 'unknown-inputs', 'unknown-build'],
  );
});

test('a file the graph does not know is reported, not silently ignored', () => {
  const report = assess({
    ...base,
    changed: new Set(['app/new-file.tsx']),
    results: [],
    changedFor: () => new Set(),
  });
  assert.deepEqual(report.outsideGraph, ['app/new-file.tsx']);
});
