import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkDerivedSources, classify, scanNotices } from './check-licenses.mjs';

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

const APACHE = 'Apache License\n\nVersion 2.0, January 2004\n\nCopyright 2025 Upstream Inc\n';
const NOTICE = 'Upstream Tool\nCopyright 2025 Upstream Inc\n';
const COMMIT = 'c37f7434badbc50a4bee80148952a98f4dca36b4';

function derivedFixture(t, overrides = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'derived-sources-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const files = {
    'crates/tool/LICENSE': APACHE,
    'crates/tool/NOTICE': `${NOTICE}\nChanged from ${COMMIT}:\n- src/changed.rs\n`,
    'crates/tool/src/changed.rs': 'fn main() {}\n',
    'shipped.txt': `Upstream Tool c37f7434badb (Apache-2.0)\n${NOTICE}${APACHE}crates/tool/src/changed.rs\n`,
    ...overrides.files,
  };
  for (const [name, text] of Object.entries(files)) {
    if (text === null) continue;
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), text);
  }
  const document =
    overrides.document ??
    [
      '# fixture',
      '',
      '## Upstream Tool',
      '',
      '- **Upstream**: [up/tool](https://example.com/up/tool)',
      '- **License**: Apache-2.0',
      `- **Commit**: ${COMMIT}`,
      '- **Imported into**: `crates/tool/src/changed.rs`',
      '',
      '### NOTICE (Upstream Tool)',
      '',
      '```',
      NOTICE.trim(),
      '```',
      '',
      '### Approved donor repositories (porting allowlist)',
      '',
      '| Repository | License | Use |',
      '| ---------- | ------- | --- |',
      '| tool-rs    | MIT     | x   |',
    ].join('\n');
  const manifest = {
    shippedNotices: { cli: { file: 'shipped.txt' } },
    sources: [
      {
        name: 'Upstream Tool',
        donor: 'tool-rs',
        upstream: 'https://example.com/up/tool',
        license: 'Apache-2.0',
        commit: COMMIT,
        commitBasis: 'recorded',
        licenseFile: 'crates/tool/LICENSE',
        packages: ['crates/tool'],
        paths: ['crates/tool/src/changed.rs'],
        changed: ['crates/tool/src/changed.rs'],
        shippedIn: ['cli'],
        ...overrides.source,
      },
    ],
    donorsWithNothingPorted: overrides.donors ?? {},
  };
  return checkDerivedSources({ root, document, manifest });
}

test('a derived source with every notice passes', async (t) => {
  assert.deepEqual(await derivedFixture(t), []);
});

test('a derived source missing from a shipped notices file is refused', async (t) => {
  const violations = await derivedFixture(t, { files: { 'shipped.txt': 'serde 1.0.0 (MIT)\n' } });
  assert.match(violations.join('\n'), /Upstream Tool.*shipped\.txt/);
});

test('a shipped notices file must carry the NOTICE, the license text and the changed files', async (t) => {
  const shipped = `Upstream Tool c37f7434badb (Apache-2.0)\n${NOTICE}${APACHE}crates/tool/src/changed.rs\n`;
  for (const [cut, expected] of [
    [NOTICE, /upstream NOTICE/],
    [APACHE, /license text/],
    ['crates/tool/src/changed.rs', /changed\.rs/],
  ]) {
    const violations = await derivedFixture(t, {
      files: { 'shipped.txt': shipped.replace(cut, '') },
    });
    assert.match(violations.join('\n'), expected);
  }
});

test('a derived source without a block in the document is refused', async (t) => {
  const violations = await derivedFixture(t, { document: '# fixture\n' });
  assert.match(violations.join('\n'), /no "## Upstream Tool" block/);
});

test('a derived package must hold its own license and notice', async (t) => {
  for (const name of ['LICENSE', 'NOTICE']) {
    const violations = await derivedFixture(t, { files: { [`crates/tool/${name}`]: null } });
    assert.match(violations.join('\n'), new RegExp(`crates/tool/${name}`));
  }
});

test('an entry needs a commit, an allowed license and paths that exist', async (t) => {
  assert.match((await derivedFixture(t, { source: { commit: '' } })).join('\n'), /commit/);
  assert.match(
    (await derivedFixture(t, { source: { license: 'GPL-3.0' } })).join('\n'),
    /GPL-3\.0/,
  );
  assert.match(
    (await derivedFixture(t, { source: { paths: ['crates/tool/src/gone.rs'] } })).join('\n'),
    /gone\.rs/,
  );
  assert.match((await derivedFixture(t, { source: { shippedIn: ['phone'] } })).join('\n'), /phone/);
});

test('an approved donor nobody declared is refused, a declared empty one passes', async (t) => {
  assert.match((await derivedFixture(t, { source: { donor: undefined } })).join('\n'), /tool-rs/);
  assert.deepEqual(
    await derivedFixture(t, {
      source: { donor: undefined },
      donors: { 'tool-rs': 'compared, nothing copied' },
    }),
    [],
  );
});
