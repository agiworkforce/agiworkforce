import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { classify, scanNotices } from './check-licenses.mjs';

const guard = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-licenses.mjs');

function notice(license) {
  return [
    '# fixture',
    '## Port',
    '- **Upstream**: [foo/bar](https://example.com)',
    `- **License**: ${license}`,
  ].join('\n');
}

test('a denied license after an allowed prefix is refused (AUDIT-LICENSE-EXPRESSION-PREFIX-CREDIT-01)', () => {
  for (const value of [
    'MIT AND GPL-3.0',
    'MIT AND AGPL-3.0',
    '(MIT AND GPL-3.0)',
    'MIT OR AGPL-3.0',
    'Apache-2.0 AND (MIT OR SSPL-1.0)',
    'MIT and GPL-3.0',
    'MIT/GPL-3.0',
    'MIT, GPL-3.0',
    'MIT (also GPL-3.0)',
    '`MIT` AND `BUSL-1.1`',
  ]) {
    assert.equal(classify(value).verdict, 'denied', value);
    const { violations } = scanNotices(notice(value));
    assert.equal(violations.length, 1, value);
    assert.match(violations[0], /forbidden license/, value);
  }
});

test('an unknown license after an allowed prefix is refused', () => {
  for (const value of [
    'MIT AND Foo-1.0',
    'MIT OR',
    'MIT AND',
    'MIT WITH',
    'MIT plus extras',
    '(MIT',
  ]) {
    assert.equal(classify(value).verdict, 'unknown', value);
    assert.match(scanNotices(notice(value)).violations[0], /unrecognized license/, value);
  }
});

test('a review license anywhere in the expression asks for review', () => {
  assert.equal(classify('MIT AND MPL-2.0').verdict, 'review');
  const { violations, warnings } = scanNotices(notice('MIT AND MPL-2.0'));
  assert.deepEqual(violations, []);
  assert.match(warnings[0], /MPL-2\.0 requires manual legal review/);
});

test('allowed expressions and a trailing parenthesised note still pass', () => {
  for (const value of [
    'MIT',
    'MIT AND Apache-2.0',
    '(MIT OR Apache-2.0)',
    'Apache-2.0 WITH LLVM-exception',
    "BSD-3-Clause (Zetetic's complete notice is retained at `apps/desktop/src-tauri/licenses/sqlcipher-LICENSE.txt`; the underlying SQLite source retains its public-domain dedication)",
    "CC0-1.0 (the package's declared license and its `LICENSE` file)",
  ]) {
    assert.equal(classify(value).verdict, 'allowed', value);
    assert.deepEqual(scanNotices(notice(value)), { violations: [], warnings: [] }, value);
  }
});

test('a leading denied license is still refused', () => {
  assert.deepEqual(classify('AGPL-3.0'), { spdx: 'AGPL-3.0', verdict: 'denied' });
});

test('the built-in selftest and the real notices still pass', () => {
  for (const args of [['--selftest'], []]) {
    const result = spawnSync(process.execPath, [guard, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, `${args.join(' ')}: ${result.stdout}${result.stderr}`);
  }
});
