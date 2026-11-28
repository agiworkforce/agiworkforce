import assert from 'node:assert/strict';
import { test } from 'node:test';
import { developerNames, findDeveloperPaths, inScope } from './check-developer-paths.mjs';

const files = (entries) => new Map(Object.entries(entries));

test('finds the developer home on macOS, Linux and Windows spellings', () => {
  const found = findDeveloperPaths(
    files({
      'apps/a.ts': "const p = '/Users/devname/repo';",
      'apps/b.rs': 'let p = r"C:\\Users\\devname\\notes.txt";',
      'apps/c.ts': "const p = 'C:\\\\Users\\\\devname\\\\x';",
      'apps/d.ts': "open('file:///C:/Users/devname/Documents');",
      'apps/e.sh': 'cd /home/devname/work',
      'apps/f.ts': "const p = '/USERS/DEVNAME/x';",
    }),
    ['devname'],
  );
  assert.deepEqual(
    found.map((finding) => finding.file),
    ['apps/a.ts', 'apps/b.rs', 'apps/c.ts', 'apps/d.ts', 'apps/e.sh', 'apps/f.ts'],
  );
});

test('leaves placeholder users and longer names alone', () => {
  const found = findDeveloperPaths(
    files({
      'apps/a.ts':
        "const p = ['/Users/someone/x', '/home/user', '/Users/devname2/x', '/Users/devname.bak'];",
    }),
    ['devname'],
  );
  assert.deepEqual(found, []);
});

test('shared and CI accounts are never treated as a developer', () => {
  const names = developerNames({ AGI_DEVELOPER_PATH_NAMES: 'runner, root ,alice' });
  assert.ok(!names.includes('runner'));
  assert.ok(!names.includes('root'));
  assert.ok(names.includes('alice'));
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
});
