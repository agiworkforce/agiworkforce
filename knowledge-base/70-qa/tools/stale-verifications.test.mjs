import assert from 'node:assert/strict';
import test from 'node:test';

import { evaluate, globToRegExp, isHot, parseCsv, restamp, toCsv } from './stale-verifications.mjs';

const row = (over) => ({
  id: 'B1',
  status: 'verified',
  commit: 'aaa',
  conditions: 'surface=web',
  depends_on: 'apps/web/lib/a.ts',
  last_checked: '2026-11-26',
  ...over,
});

const bucketOf = (rows, files, extra = {}) =>
  evaluate(rows, { changed: () => files, ...extra }).map((r) => [r.id, r.bucket]);

test('csv round trip keeps commas, quotes and newlines', () => {
  const rows = [row({ title: 'a, "b"\nc' })];
  const parsed = parseCsv(toCsv(rows));
  assert.equal(parsed[0].title, 'a, "b"\nc');
  assert.equal(parsed[0].depends_on, 'apps/web/lib/a.ts');
});

test('globs match files and directories', () => {
  assert.ok(globToRegExp('apps/web/**').test('apps/web/lib/x/y.ts'));
  assert.ok(globToRegExp('apps/web/lib/*.ts').test('apps/web/lib/a.ts'));
  assert.ok(!globToRegExp('apps/web/lib/*.ts').test('apps/web/lib/x/a.ts'));
});

test('a changed dependency is stale and an untouched one is fresh', () => {
  assert.deepEqual(bucketOf([row()], ['apps/web/lib/a.ts']), [['B1', 'stale']]);
  assert.deepEqual(bucketOf([row()], ['apps/web/lib/other.ts']), [['B1', 'fresh']]);
});

test('hot files alone give smoke, any other match gives stale', () => {
  const hot = row({ depends_on: 'apps/web/features/chat/components/messages/MessageBubble.tsx;apps/web/lib/a.ts' });
  assert.ok(isHot('apps/web/features/chat/components/messages/MessageBubble.tsx'));
  assert.deepEqual(bucketOf([hot], ['apps/web/features/chat/components/messages/MessageBubble.tsx']), [['B1', 'smoke']]);
  assert.deepEqual(
    bucketOf([hot], ['apps/web/features/chat/components/messages/MessageBubble.tsx', 'apps/web/lib/a.ts']),
    [['B1', 'stale']],
  );
});

test('tests, docs and the knowledge base never invalidate a row', () => {
  const r = row({ depends_on: 'apps/web/lib/**' });
  assert.deepEqual(
    bucketOf([r], ['apps/web/lib/a.test.ts', 'apps/web/lib/__tests__/b.ts', 'knowledge-base/x.csv', 'apps/web/lib/README.md']),
    [['B1', 'fresh']],
  );
});

test('registry changes flag only rows whose conditions name that registry', () => {
  const rows = [
    row({ id: 'B1', depends_on: 'x', conditions: 'model=family:openai/gpt-balanced' }),
    row({ id: 'B2', depends_on: 'x', conditions: 'prompt=19' }),
    row({ id: 'B3', depends_on: 'x', conditions: 'plan=max-20x' }),
    row({ id: 'B4', depends_on: 'x', conditions: 'surface=web' }),
  ];
  const files = [
    'packages/ai/model-registry/catalog/model-families.json',
    'apps/web/lib/prompts/published-prompt-versions.json',
    'packages/contracts/types/src/billing-catalog.ts',
  ];
  const out = evaluate(rows, { changed: () => files });
  assert.deepEqual(out.map((r) => [r.id, r.bucket, r.flags]), [
    ['B1', 'conditions', ['model family']],
    ['B2', 'conditions', ['prompt version']],
    ['B3', 'conditions', ['plan registry']],
    ['B4', 'fresh', []],
  ]);
});

test('rows without depends_on are unscoped, never fresh', () => {
  assert.deepEqual(bucketOf([row({ depends_on: '' })], ['a.ts']), [['B1', 'unscoped']]);
});

test('an unknown or blank commit is no_base, and the fallback base is marked approximate', () => {
  assert.deepEqual(evaluate([row()], { changed: () => null }).map((r) => r.bucket), ['no_base']);
  assert.deepEqual(bucketOf([row({ commit: '' })], ['a.ts']), [['B1', 'no_base']]);
  const guessed = evaluate([row({ commit: '' })], { changed: () => ['apps/web/lib/a.ts'], fallbackBase: () => 'bbb' });
  assert.equal(guessed[0].bucket, 'stale');
  assert.equal(guessed[0].approximate, true);
});

test('base override replaces each row commit and status filter applies', () => {
  const seen = [];
  evaluate([row(), row({ id: 'B2', status: 'not_fixed' })], {
    changed: (commit) => (seen.push(commit), []),
    baseOverride: 'zzz',
  });
  assert.deepEqual(seen, ['zzz']);
  assert.equal(evaluate([row({ status: 'not_fixed' })], { changed: () => [], statuses: ['all'] }).length, 1);
});

test('restamp moves only working-tree rows from the given commit', () => {
  const rows = [
    row({ id: 'B1', commit: 'abc', conditions: 'build=working-tree 21:12 on abc' }),
    row({ id: 'B2', commit: 'abc', conditions: 'surface=web' }),
  ];
  const { rows: next, count } = restamp(rows, 'abc', 'def');
  assert.equal(count, 1);
  assert.deepEqual(next.map((r) => r.commit), ['def', 'abc']);
});
