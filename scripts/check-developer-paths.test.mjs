import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  developerNames,
  findDeveloperPaths,
  inScope,
  loadPlaceholders,
} from './check-developer-paths.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const files = (entries) => new Map(Object.entries(entries));
const placeholders = new Set(['someone', 'user', 'alice', 'linuxbrew']);

test('refuses any account that is not a listed placeholder, on every path spelling', () => {
  const found = findDeveloperPaths(
    files({
      'apps/a.ts': "const p = '/Users/jdoe/repo';",
      'apps/b.rs': 'let p = r"C:\\Users\\jdoe\\notes.txt";',
      'apps/c.ts': "const p = 'C:\\\\Users\\\\jdoe\\\\x';",
      'apps/d.ts': "open('file:///C:/Users/jdoe/Documents');",
      'apps/e.sh': 'cd /home/jdoe/work',
    }),
    { placeholders },
  );
  assert.deepEqual(
    found.map((finding) => finding.file),
    ['apps/a.ts', 'apps/b.rs', 'apps/c.ts', 'apps/d.ts', 'apps/e.sh'],
  );
});

test('the same input gives the same answer on any machine', () => {
  const input = files({ 'apps/a.ts': "['/Users/someone/x', '/home/user', '/home/linuxbrew/bin']" });
  assert.deepEqual(findDeveloperPaths(input, { placeholders }), []);
  assert.deepEqual(findDeveloperPaths(input, { placeholders, refused: ['runner-x'] }), []);
});

test('the running user is refused even when listed as a placeholder', () => {
  const found = findDeveloperPaths(files({ 'apps/a.ts': "'/Users/alice/x'" }), {
    placeholders,
    refused: ['alice'],
  });
  assert.equal(found.length, 1);
});

test('URLs, hidden folders and trailing punctuation are not accounts', () => {
  const found = findDeveloperPaths(
    files({
      'apps/a.ts': "route('scim/v2/Users/route.ts'); '/home/.claude/x'; 'under /home/user.'",
    }),
    { placeholders },
  );
  assert.deepEqual(found, []);
});

test('shared and CI accounts are never the refused developer', () => {
  const names = developerNames({ AGI_DEVELOPER_PATH_NAMES: 'runner, root ,jdoe' });
  assert.ok(!names.includes('runner'));
  assert.ok(!names.includes('root'));
  assert.ok(names.includes('jdoe'));
});

test('the committed placeholder list holds only fictional and platform accounts', () => {
  const listed = loadPlaceholders(ROOT);
  assert.ok(listed.has('someone'));
  assert.ok(listed.has('linuxbrew'));
});

test('historical records stay out of scope; product source and current docs are in', () => {
  assert.equal(inScope('apps/web/app/page.tsx'), true);
  assert.equal(inScope('docs/product/requirements.md'), true);
  assert.equal(inScope('package.json'), true);
  assert.equal(inScope('CHANGELOG.md'), false);
  assert.equal(inScope('docs/research/notes.md'), false);
  assert.equal(inScope('docs/work/QA_LEDGER.md'), false);
  assert.equal(inScope('audit/registers/known-flaws.md'), false);
  assert.equal(inScope('docs/agent-context/generated/x.json'), false);
  assert.equal(inScope('scripts/check-developer-paths.test.mjs'), false);
});
