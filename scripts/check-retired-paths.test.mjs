import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CONFIG_PATH,
  REPO_ROOT,
  checkRetiredPaths,
  citationPattern,
  pathMatcher,
} from './check-retired-paths.mjs';

// Every path below is invented, so this file never cites a real retired path.
const roots = [];
const gitEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE'].includes(name),
  ),
);

function fixture({ config, files = {}, ignore = '' }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'retired-paths-'));
  roots.push(root);
  assert.equal(spawnSync('git', ['init', '--quiet'], { cwd: root, env: gitEnv }).status, 0);
  const write = (relative, text) => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), text);
  };
  write(
    CONFIG_PATH,
    JSON.stringify({ permanentSkips: [], pendingDeletion: [], retired: [], ...config }),
  );
  for (const [relative, text] of Object.entries(files)) write(relative, text);
  if (ignore.length > 0) write('.gitignore', ignore);
  return root;
}

const OLD = { path: 'ledger/old-register.md', replacement: 'ledger/findings/', batch: 'B3' };

test.after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

test('a file that cites a retired path fails with its line and the replacement', () => {
  const root = fixture({
    config: { retired: [OLD] },
    files: { 'docs/guide.md': '# Guide\n\nSee `ledger/old-register.md` for open work.\n' },
  });
  const { failures } = checkRetiredPaths(root);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /^docs\/guide\.md:3 cites ledger\/old-register\.md, retired in B3/);
  assert.match(failures[0], /cite ledger\/findings\//);
});

test('relative links, line suffixes and anchors are citations; other paths are not', () => {
  const pattern = citationPattern(OLD.path);
  const cites = (text) => [...text.matchAll(pattern)].length > 0;
  assert.ok(cites('[x](../ledger/old-register.md)'));
  assert.ok(cites('ledger/old-register.md:12'));
  assert.ok(cites('ledger/old-register.md#row'));
  assert.ok(cites('"ledger/old-register.md"'));
  assert.ok(!cites('apps/ledger/old-register.md'));
  assert.ok(!cites('ledger/old-register.md.bak'));
  assert.ok(!cites('ledger/old-register.mdx'));
  assert.ok(!cites('ledger/old-register-two.md'));

  const folder = citationPattern('ledger/flows');
  assert.ok([...'ledger/flows/one.md'.matchAll(folder)].length > 0, 'a folder is cited below it');
  assert.equal([...'ledger/flows-two/one.md'.matchAll(folder)].length, 0);
});

test('a Markdown link relative to the citing file is a citation', () => {
  const root = fixture({
    config: { retired: [OLD, { path: 'ledger/flows', replacement: 'docs/flows/', batch: 'B6' }] },
    files: {
      'ledger/README.md': 'Open work: [register](old-register.md).\n',
      'ledger/sub/notes.md': 'See [it](../old-register.md#rows) and [a flow](../flows/one.md).\n',
      'docs/ok.md':
        'See [other](../ledger/old-register-two.md) and [web](https://x.test/ledger/old-register.md).\n',
    },
  });
  const failures = checkRetiredPaths(root).failures.sort();
  assert.equal(failures.length, 3, failures.join('\n'));
  assert.match(failures[0], /^ledger\/README\.md:1 cites ledger\/old-register\.md/);
  assert.match(failures[1], /^ledger\/sub\/notes\.md:1 cites ledger\/flows, retired in B6/);
  assert.match(failures[2], /^ledger\/sub\/notes\.md:1 cites ledger\/old-register\.md/);
});

test('diff headers cite the path after a/ and b/', () => {
  const pattern = citationPattern(OLD.path);
  const cites = (text) => [...text.matchAll(pattern)].length > 0;
  assert.ok(cites('--- a/ledger/old-register.md'));
  assert.ok(cites("'+++ b/ledger/old-register.md',"));
  assert.ok(!cites('data/ledger/old-register.md'));
  assert.ok(!cites('ab/ledger/old-register.md'));
  assert.ok(!cites('x.a/ledger/old-register.md'));
});

test('a path in backticks is resolved from the citing folder and each folder above it', () => {
  const NESTED = {
    path: 'ledger/registers/flaws.md',
    replacement: 'ledger/findings/',
    batch: 'B3',
  };
  const root = fixture({
    config: { retired: [NESTED] },
    files: {
      'ledger/README.md': 'Open rows are in `registers/flaws.md`.\n',
      'ledger/decisions/open.md': 'Intro.\nMissing work goes to `registers/flaws.md:12`,\n',
      'ledger/registers/README.md': 'Each row of `flaws.md` is open.\n',
      'docs/note.md': 'Run `pnpm x --file ledger/registers/flaws.md#rows`.\n',
      'docs/other.md': '`other/registers/flaws.md`, `${dir}/registers/flaws.md`, flaws.md\n',
      'tools/diff.test.mjs':
        "const diff = [\n  '--- a/ledger/registers/flaws.md',\n  '+++ b/ledger/registers/flaws.md',\n];\n",
    },
  });
  const failures = checkRetiredPaths(root).failures.sort();
  assert.deepEqual(
    failures.map((failure) => failure.split(' cites ')[0]),
    [
      'docs/note.md:1',
      'ledger/README.md:1',
      'ledger/decisions/open.md:2',
      'tools/diff.test.mjs:2',
      'tools/diff.test.mjs:3',
    ],
    failures.join('\n'),
  );
});

test('a clean tree passes, and an ignored file is not read', () => {
  const root = fixture({
    config: { retired: [OLD] },
    files: {
      'docs/guide.md': 'See `ledger/findings/` for open work.\n',
      'local/notes.md': 'ledger/old-register.md\n',
    },
    ignore: '/local/\n',
  });
  const { failures, scanned } = checkRetiredPaths(root);
  assert.deepEqual(failures, []);
  assert.ok(scanned >= 2, 'the config and the guide are read');
});

test('each skip list excuses a citation, by file, by folder and by glob', () => {
  const files = {
    'HISTORY.md': 'ledger/old-register.md\n',
    'frozen/a/b.md': 'ledger/old-register.md\n',
    'evals/x/deep/cases.json': '{"p":"ledger/old-register.md"}\n',
    'evals/x/deep/other.json': '{"p":"ledger/old-register.md"}\n',
  };
  const root = fixture({
    config: { retired: [OLD], permanentSkips: ['HISTORY.md', 'frozen/', 'evals/**/cases.json'] },
    files,
  });
  const { failures } = checkRetiredPaths(root);
  assert.equal(failures.length, 1, failures.join('\n'));
  assert.match(failures[0], /^evals\/x\/deep\/other\.json:1 cites/);

  const pending = fixture({
    config: { retired: [OLD], pendingDeletion: ['old/summary.md'] },
    files: { 'old/summary.md': 'ledger/old-register.md\n' },
  });
  assert.deepEqual(checkRetiredPaths(pending).failures, []);
});

test('the pending list only shrinks: a gone file and a file that cites nothing both fail', () => {
  const gone = fixture({ config: { retired: [OLD], pendingDeletion: ['old/summary.md'] } });
  assert.match(checkRetiredPaths(gone).failures.join('\n'), /old\/summary\.md no longer exists/);

  const clean = fixture({
    config: { retired: [OLD], pendingDeletion: ['old/summary.md'] },
    files: { 'old/summary.md': 'nothing retired here\n' },
  });
  assert.match(checkRetiredPaths(clean).failures.join('\n'), /cites no retired path/);
});

test('a pending file is judged only on text the guard has read', () => {
  const skippedAndCites = fixture({
    config: { retired: [OLD], pendingDeletion: ['old/summary.md'], permanentSkips: ['old/'] },
    files: { 'old/summary.md': 'ledger/old-register.md\n' },
  });
  assert.deepEqual(checkRetiredPaths(skippedAndCites).failures, []);

  const skippedAndClean = fixture({
    config: { retired: [OLD], pendingDeletion: ['old/summary.md'], permanentSkips: ['old/'] },
    files: { 'old/summary.md': 'nothing retired here\n' },
  });
  assert.match(
    checkRetiredPaths(skippedAndClean).failures.join('\n'),
    /old\/summary\.md cites no retired path/,
  );

  const binary = fixture({ config: { retired: [OLD], pendingDeletion: ['old/scan.pdf'] } });
  fs.mkdirSync(path.join(binary, 'old'), { recursive: true });
  fs.writeFileSync(path.join(binary, 'old/scan.pdf'), Buffer.from([0x25, 0x50, 0x00, 0x01]));
  assert.deepEqual(checkRetiredPaths(binary).failures, []);
});

test('a retired path that still exists fails', () => {
  const root = fixture({
    config: { retired: [OLD] },
    files: { 'ledger/old-register.md': '# Still here\n' },
  });
  assert.match(
    checkRetiredPaths(root).failures.join('\n'),
    /listed as retired .* but still exists/,
  );
});

test('an entry needs a replacement and a batch, and is listed once', () => {
  const root = fixture({
    config: {
      retired: [
        { path: 'a/one.md', replacement: '', batch: 'B3' },
        { path: 'a/two.md', replacement: 'a/new.md', batch: 'later' },
        { path: 'a/two.md', replacement: 'a/new.md', batch: 'B4' },
      ],
    },
  });
  const failures = checkRetiredPaths(root).failures.join('\n');
  assert.match(failures, /a\/one\.md needs a replacement/);
  assert.match(failures, /a\/two\.md needs the batch/);
  assert.match(failures, /a\/two\.md is retired twice/);
});

test('a permanent skip for a path that does not exist yet is allowed', () => {
  const root = fixture({ config: { retired: [OLD], permanentSkips: ['later/folder/'] } });
  assert.deepEqual(checkRetiredPaths(root).failures, []);
});

test('path matchers', () => {
  assert.ok(pathMatcher('a/')('a/b/c.md'));
  assert.ok(!pathMatcher('a/')('ab/c.md'));
  assert.ok(pathMatcher('t/**/cases.json')('t/x/y/cases.json'));
  assert.ok(pathMatcher('t/**/cases.json')('t/cases.json'));
  assert.ok(!pathMatcher('t/*/cases.json')('t/x/y/cases.json'));
  assert.ok(pathMatcher('README.md')('README.md'));
  assert.ok(!pathMatcher('README.md')('docs/README.md'));
});

test('the repository itself passes', () => {
  assert.deepEqual(checkRetiredPaths(REPO_ROOT).failures, []);
});

test('the command reads the repository it lives in, whatever the working folder', () => {
  const result = spawnSync(process.execPath, ['check-retired-paths.mjs'], {
    cwd: path.join(REPO_ROOT, 'scripts'),
    encoding: 'utf8',
    env: gitEnv,
  });
  assert.equal(result.status, 0, `${result.stderr}${result.stdout}`);
  assert.match(result.stdout, /^check-retired-paths: \d+ retired path/);
});
