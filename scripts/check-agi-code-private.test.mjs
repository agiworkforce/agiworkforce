import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';

import { findPrivateSource } from './check-agi-code-private.mjs';

function repository(files, { add = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agi-code-private-'));
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git('init', '-q');
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
  if (add) git('add', '-A');
  return { root, git, clean: () => fs.rmSync(root, { recursive: true, force: true }) };
}

function found(files, options) {
  const { root, clean } = repository(files, options);
  try {
    return findPrivateSource(root).findings.map(({ file }) => file);
  } finally {
    clean();
  }
}

const OURS = {
  'apps/desktop/electron/agiCode/codeView.ts': "import { session } from 'electron';\n",
  'docs/specs/agi-code-cloud-parity/spec.md': '# AGI Code in the cloud\n',
  'scripts/qa/agi-code-inventory.json': '{}\n',
  'apps/android/gradle-wrapper.jar': Buffer.from([0x50, 0x4b, 0x03, 0x04]),
};

test("the shell's own side of AGI Code is fine", () => {
  assert.deepEqual(found(OURS), []);
});

test('its source is found under any folder, by the packages it names', () => {
  assert.deepEqual(
    found({ ...OURS, 'packages/other/src/a.ts': "import { x } from '@t3tools/contracts';\n" }),
    ['packages/other/src/a.ts'],
  );
});

test('its folder is found even when no file in it names a package', () => {
  assert.deepEqual(found({ 'vendor/agi-code/apps/web/src/main.tsx': 'export {};\n' }), [
    'vendor/agi-code/apps/web/src/main.tsx',
  ]);
});

test('a file that is not added yet is found too', () => {
  assert.deepEqual(found({ 'agi-code/packages/a.ts': 'export {};\n' }, { add: false }), [
    'agi-code/packages/a.ts',
  ]);
});

test('an archive is found by its name, and by its first bytes when it has another name', () => {
  assert.deepEqual(
    found({
      'backup/code.tar.gz': gzipSync('x'),
      'assets/notes.dat': gzipSync('x'),
      'assets/history.txt': '# v2 git bundle\n',
      'bin/agi-code-server': 'program',
    }),
    ['assets/history.txt', 'assets/notes.dat', 'backup/code.tar.gz', 'bin/agi-code-server'],
  );
});

test('a link to another repository is found', () => {
  const { root, git, clean } = repository({ 'README.md': 'x\n' });
  try {
    git(
      'update-index',
      '--add',
      '--cacheinfo',
      '160000,1111111111111111111111111111111111111111,vendor/code',
    );
    assert.deepEqual(
      findPrivateSource(root).findings.map(({ file }) => file),
      ['vendor/code'],
    );
  } finally {
    clean();
  }
});
