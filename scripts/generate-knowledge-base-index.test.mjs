import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  REPO_ROOT,
  checkIndex,
  listPages,
  parsePage,
  renderIndex,
  unquote,
} from './generate-knowledge-base-index.mjs';

const roots = [];
const gitEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE'].includes(name),
  ),
);

function fixture(files, ignore = '') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-index-'));
  roots.push(root);
  assert.equal(spawnSync('git', ['init', '--quiet'], { cwd: root, env: gitEnv }).status, 0);
  for (const [relative, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), text);
  }
  if (ignore.length > 0) fs.writeFileSync(path.join(root, '.gitignore'), ignore);
  return root;
}

test.after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

test('quoted front-matter values are read the way YAML reads them', () => {
  assert.equal(unquote("'REF-evidence'"), 'REF-evidence');
  assert.equal(unquote('"REF-evidence"'), 'REF-evidence');
  assert.equal(unquote("'It''s here'"), "It's here");
  assert.equal(unquote('"Say \\"hi\\""'), 'Say "hi"');
  assert.equal(unquote('  plain value  '), 'plain value');

  const page = parsePage(
    'a/page.md',
    "---\nid: 'REF-x'\ntype: \"meta\"\ntitle: 'A: title'\nlast_reviewed: '2026-11-24'\n---\n# Heading\n",
  );
  assert.equal(page.id, 'REF-x');
  assert.equal(page.type, 'meta');
  assert.equal(page.title, 'A: title');
  assert.equal(page.last_reviewed, '2026-11-24');
  assert.equal(page.has_metadata, true);
});

test('a page without front matter gets a path id, its heading and the page type', () => {
  const page = parsePage('70-qa/Setup Web.md', 'Intro line\n# Running   the app\n\nbody text\n');
  assert.equal(page.id, 'DOC-70-qa-setup-web-md');
  assert.equal(page.type, 'page');
  assert.equal(page.title, 'Running the app');
  assert.equal(page.has_metadata, false);
  assert.equal(page.words, 8);
  assert.equal(page.revision, '');
});

test('pages are listed from git, folder by folder, without data, tools or the index itself', () => {
  const root = fixture(
    {
      'knowledge-base/README.md': '# KB\n',
      'knowledge-base/index.md': '# old index\n',
      'knowledge-base/a/x.md': '# A\n',
      'knowledge-base/a-b/x.md': '# AB\n',
      'knowledge-base/data/raw.md': '# raw\n',
      'knowledge-base/tools/notes.md': '# tool\n',
      'knowledge-base/50-c/data/lists-to-read/l.md': '# list\n',
      'knowledge-base/local/private.md': '# local\n',
      'knowledge-base/a/table.json': '{}\n',
    },
    '/knowledge-base/local/\n',
  );
  assert.deepEqual(listPages(root), ['README.md', 'a/x.md', 'a-b/x.md']);
});

test('the render groups by type, and --check sees drift', () => {
  const root = fixture({
    'knowledge-base/README.md':
      "---\nid: 'KB-README'\ntype: 'readme'\ntitle: 'Knowledge base'\n---\n# KB\n",
    'knowledge-base/a/x.md': '# A page\n',
    'knowledge-base/data/authored.json': '{"date":"2026-11-24","revision":"abc1234567"}\n',
  });
  const rendered = renderIndex(root);
  const json = JSON.parse(rendered['knowledge-base/index.json']);
  assert.equal(json.content_read_on, '2026-11-24');
  assert.deepEqual(
    json.documents.map((document) => document.id),
    ['KB-README', 'DOC-a-x-md'],
  );
  const markdown = rendered['knowledge-base/index.md'];
  assert.match(
    markdown,
    /^---\nid: INDEX\ntype: index\ntitle: Index of every page\nlast_reviewed: 2026-11-24\n/,
  );
  assert.match(markdown, /## page \(1\)\n\n- \[A page\]\(a\/x\.md\) `DOC-a-x-md`/);
  assert.match(markdown, /## readme \(1\)\n\n- \[Knowledge base\]\(README\.md\) `KB-README`/);
  assert.doesNotMatch(markdown, /'KB-README'/);

  assert.deepEqual(checkIndex(root).sort(), [
    'knowledge-base/index.json is missing',
    'knowledge-base/index.md is missing',
  ]);
  for (const [file, text] of Object.entries(rendered))
    fs.writeFileSync(path.join(root, file), text);
  assert.deepEqual(checkIndex(root), []);
  fs.appendFileSync(path.join(root, 'knowledge-base/a/x.md'), 'one more line\n');
  assert.deepEqual(checkIndex(root), ['knowledge-base/index.json does not match the pages']);
});

test('the committed index matches the pages', () => {
  assert.deepEqual(checkIndex(REPO_ROOT), []);
});

test('--check reads the repository it lives in, whatever the working folder', () => {
  const result = spawnSync(process.execPath, ['generate-knowledge-base-index.mjs', '--check'], {
    cwd: path.join(REPO_ROOT, 'scripts'),
    encoding: 'utf8',
    env: gitEnv,
  });
  assert.equal(result.status, 0, `${result.stderr}${result.stdout}`);
  assert.match(result.stdout, /index\.json and index\.md match the pages/);
});
