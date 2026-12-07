// A rebuild of the knowledge base must leave every committed page as it is, apart from build stamps and the
// drift listed in data/expected-drift.json. The small tests run steps 1 to 3 (and 6) in a sandbox that copies only
// what those steps write and links the rest of the repository; the whole-tree test copies the knowledge base and runs
// the full chain (70-qa/tools/build_plans.py is a snapshot of the code, not a build of the data, and is left out).
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const KB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.dirname(KB);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const hand = readJson(path.join(KB, 'data/hand-maintained.json'));
const resolution = readJson(path.join(KB, 'data/existence-resolution.json'));
const corrections = readJson(path.join(KB, 'data/corrections.json'));
const drift = readJson(path.join(KB, 'data/expected-drift.json'));
const gitDir = execFileSync('git', ['-C', REPO, 'rev-parse', '--absolute-git-dir'], {
  encoding: 'utf8',
}).trim();

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-hand-'));
  for (const name of fs.readdirSync(REPO)) {
    if (name === 'knowledge-base' || name === '.git') continue;
    fs.symlinkSync(path.join(REPO, name), path.join(root, name));
  }
  const kb = path.join(root, 'knowledge-base');
  fs.mkdirSync(path.join(kb, '20-features'), { recursive: true });
  for (const f of ['registry.json', 'catalog.json']) {
    fs.copyFileSync(path.join(KB, '20-features', f), path.join(kb, '20-features', f));
  }
  fs.cpSync(path.join(KB, 'tools'), path.join(kb, 'tools'), { recursive: true });
  fs.mkdirSync(path.join(kb, 'data/built'), { recursive: true });
  for (const name of fs.readdirSync(path.join(KB, 'data'))) {
    if (name === 'built') continue;
    const from = path.join(KB, 'data', name);
    if (['hand-maintained.json', 'existence-resolution.json', 'corrections.json'].includes(name)) {
      fs.copyFileSync(from, path.join(kb, 'data', name));
    }
    else fs.symlinkSync(from, path.join(kb, 'data', name));
  }
  fs.mkdirSync(path.join(kb, '50-competitors'));
  fs.symlinkSync(path.join(KB, '50-competitors/data'), path.join(kb, '50-competitors/data'));
  fs.symlinkSync(path.join(KB, '70-qa'), path.join(kb, '70-qa'));
  for (const page of hand.pages) {
    fs.mkdirSync(path.dirname(path.join(kb, page)), { recursive: true });
    fs.copyFileSync(path.join(KB, page), path.join(kb, page));
  }
  return { root, kb };
}

function rebuild(kb, { finalize = false } = {}) {
  for (const step of ['01_build_registry', '02_render_features', '03_render_pages']) {
    execFileSync('python3', ['-I', path.join(kb, 'tools', `${step}.py`)], {
      cwd: kb,
      stdio: 'pipe',
    });
  }
  if (finalize) {
    // The sandbox has no .git of its own: read the real index, scan the sandbox as the work tree.
    execFileSync('node', [path.join(kb, 'tools/06_finalize.mjs')], {
      cwd: kb,
      stdio: 'pipe',
      env: { ...process.env, GIT_DIR: gitDir, GIT_WORK_TREE: path.dirname(kb) },
    });
  }
}

function buildFails(kb, step) {
  try {
    execFileSync('python3', ['-I', path.join(kb, 'tools', `${step}.py`)], { cwd: kb, stdio: 'pipe' });
  } catch (error) {
    return String(error.stderr);
  }
  return null;
}

function inSandbox(body) {
  const { root, kb } = sandbox();
  try {
    return body(kb);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('the list holds every surface page, so the check below reads what the build protects', () => {
  const onDisk = fs
    .readdirSync(path.join(KB, '30-surfaces'))
    .filter((name) => name.endsWith('.md') && name !== 'README.md')
    .map((name) => `30-surfaces/${name}`);
  assert.ok(onDisk.length > 0);
  for (const page of onDisk) assert.ok(hand.pages.includes(page), `${page} is not listed`);
  for (const page of hand.pages) assert.ok(fs.existsSync(path.join(KB, page)), `${page} is missing`);
});

test('a rebuild, finalize included, leaves every hand-maintained page byte for byte unchanged', () => {
  const { root, kb } = sandbox();
  try {
    rebuild(kb, { finalize: true });
    for (const page of hand.pages) {
      assert.ok(
        fs.readFileSync(path.join(KB, page)).equals(fs.readFileSync(path.join(kb, page))),
        `${page} was rewritten by the build`,
      );
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a page that is not listed is rebuilt, so the check above can fail', () => {
  const { root, kb } = sandbox();
  try {
    const listed = path.join(kb, 'data/hand-maintained.json');
    fs.writeFileSync(
      listed,
      JSON.stringify({ pages: hand.pages.filter((p) => p !== '30-surfaces/web.md') }),
    );
    rebuild(kb);
    assert.ok(
      !fs.readFileSync(path.join(KB, '30-surfaces/web.md')).equals(
        fs.readFileSync(path.join(kb, '30-surfaces/web.md')),
      ),
      'web.md was not regenerated when it was left off the list',
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a rebuild keeps the existence resolution in the registry, the catalog and the README', () => {
  const { root, kb } = sandbox();
  try {
    rebuild(kb);
    const catalog = readJson(path.join(kb, '20-features/catalog.json'));
    const registry = new Map(
      readJson(path.join(kb, '20-features/registry.json')).features.map((f) => [f.id, f]),
    );
    assert.ok(resolution.readme.length > 0);
    assert.deepEqual(catalog.existence_review, resolution.review);
    assert.deepEqual(
      catalog.existence_review,
      readJson(path.join(KB, '20-features/catalog.json')).existence_review,
      'the committed catalog carries other review totals than the resolution',
    );
    const closed = new Set(resolution.closed_classes);
    let cells = 0;
    for (const f of catalog.features) {
      assert.deepEqual(f.existence_resolution, resolution.cells[f.id]);
      assert.deepEqual(f.ledger_unverified_on, resolution.ledger_unverified[f.id]);
      for (const [app, cell] of Object.entries(resolution.cells[f.id] ?? {})) {
        cells += 1;
        assert.equal(f.implementation[app], cell.final, `${f.id} ${app}`);
        assert.equal(f.implementation_ledger_audit[app], cell.ledger, `${f.id} ${app}`);
        assert.equal(
          f.existence_disagrees_with_ledger_on.includes(app),
          !closed.has(cell.class),
          `${f.id} ${app}`,
        );
      }
      for (const app of resolution.ledger_unverified[f.id] ?? []) {
        assert.equal(registry.get(f.id).implementation_ledger[app], 'unverified', `${f.id} ${app}`);
      }
    }
    assert.equal(cells, resolution.review.ledger_cases_before);
    const readme = fs.readFileSync(path.join(kb, '20-features/README.md'), 'utf8');
    for (const line of resolution.readme) assert.ok(readme.includes(line), line.slice(0, 60));
    const committedReadme = fs.readFileSync(path.join(KB, '20-features/README.md'), 'utf8');
    for (const line of resolution.readme) {
      assert.ok(committedReadme.includes(line), `committed README is stale: ${line.slice(0, 60)}`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a feature page can be listed and survives the rebuild', () => {
  inSandbox((kb) => {
    const page = hand.pages.find((p) => p.startsWith('20-features/') && p.endsWith('/README.md'));
    const feature = fs
      .readdirSync(path.join(KB, path.dirname(page)))
      .find((name) => /^F.*\.md$/.test(name) && !corrections.pages[`${path.dirname(page)}/${name}`]);
    const rel = `${path.dirname(page)}/${feature}`;
    fs.copyFileSync(path.join(KB, rel), path.join(kb, rel));
    const listed = path.join(kb, 'data/hand-maintained.json');
    fs.writeFileSync(listed, JSON.stringify({ pages: [...hand.pages, rel] }));
    fs.appendFileSync(path.join(kb, rel), '\nhand correction\n');
    rebuild(kb);
    assert.match(fs.readFileSync(path.join(kb, rel), 'utf8'), /hand correction/);
  });
});

test('the build stops when the page list or the resolution is missing or names a missing page', () => {
  for (const file of ['data/hand-maintained.json', 'data/existence-resolution.json']) {
    inSandbox((kb) => {
      fs.rmSync(path.join(kb, file));
      assert.match(buildFails(kb, '01_build_registry') ?? '', /is missing/, file);
    });
  }
  inSandbox((kb) => {
    const listed = path.join(kb, 'data/hand-maintained.json');
    fs.writeFileSync(listed, JSON.stringify({ pages: [...hand.pages, '30-surfaces/typo.md'] }));
    assert.match(buildFails(kb, '01_build_registry') ?? '', /do not exist/);
  });
});

test('the build stops when a stored reading no longer matches the ledger or the page', () => {
  for (const field of ['ledger', 'page']) {
    inSandbox((kb) => {
      const file = path.join(kb, 'data/existence-resolution.json');
      const copy = readJson(file);
      const cell = Object.values(Object.values(copy.cells)[0])[0];
      cell[field] = cell[field] === 'built' ? 'missing' : 'built';
      fs.writeFileSync(file, JSON.stringify(copy));
      assert.match(buildFails(kb, '01_build_registry') ?? '', /out of date/, field);
    });
  }
});

function ledgerItems() {
  return fs
    .readFileSync(path.join(REPO, 'audit/ledger/ecosystem-capability-ledger.jsonl'), 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
}

function ledgerSandbox(mutate) {
  const { root, kb } = sandbox();
  const audit = path.join(root, 'audit');
  fs.rmSync(audit);
  fs.mkdirSync(audit);
  for (const name of fs.readdirSync(path.join(REPO, 'audit'))) {
    if (name !== 'ledger') fs.symlinkSync(path.join(REPO, 'audit', name), path.join(audit, name));
  }
  fs.cpSync(path.join(REPO, 'audit/ledger'), path.join(audit, 'ledger'), { recursive: true });
  const file = path.join(audit, 'ledger/ecosystem-capability-ledger.jsonl');
  const items = fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
  mutate(items);
  fs.writeFileSync(file, items.map((item) => JSON.stringify(item)).join('\n') + '\n');
  return { root, kb };
}

const registryFeatures = () => readJson(path.join(KB, '20-features/registry.json')).features;
const cellOf = (item, app) => item.cells?.[app]?.s;

test('the build stops when a ledger cell moves out of the unverified set the resolution recorded', () => {
  // A cell with no entry in resolution.cells is guarded by the set comparison alone, so the per-cell check cannot stand in for it.
  const [featureId, app] = Object.entries(resolution.ledger_unverified)
    .flatMap(([id, apps]) => apps.map((a) => [id, a]))
    .find(([id, a]) => !resolution.cells[id]?.[a]);
  const feature = registryFeatures().find((f) => f.id === featureId);
  const { root, kb } = ledgerSandbox((items) => {
    const moved = items.filter((it) => feature.items.includes(it.id) && cellOf(it, app) === 'unverified');
    assert.ok(moved.length > 0, `${featureId} has no unverified ${app} cell to move`);
    for (const item of moved) item.cells[app].s = 'done';
  });
  try {
    assert.match(buildFails(kb, '01_build_registry') ?? '', /ledger_unverified differs/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the build stops when a ledger cell becomes unverified that the resolution does not record', () => {
  const byId = new Map(ledgerItems().map((it) => [it.id, it]));
  // An app on which every item of the feature is missing turns unverified when one of them does.
  const pick = registryFeatures()
    .flatMap((f) => Object.keys(f.implementation_ledger).map((app) => ({ f, app })))
    .find(({ f, app }) => {
      if (resolution.ledger_unverified[f.id]?.includes(app)) return false;
      const real = f.items.map((id) => cellOf(byId.get(id), app) ?? 'n/a').filter((st) => st !== 'n/a');
      return real.length > 0 && real.every((st) => st === 'missing');
    });
  assert.ok(pick, 'no feature has an app whose items are all missing');
  const { root, kb } = ledgerSandbox((items) => {
    const item = items.find((it) => pick.f.items.includes(it.id) && cellOf(it, pick.app) === 'missing');
    item.cells[pick.app].s = 'unverified';
  });
  try {
    assert.match(buildFails(kb, '01_build_registry') ?? '', /ledger_unverified differs/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a correction is applied, and the build stops when the lines it replaces change', () => {
  const pages = Object.keys(corrections.pages);
  const feature = pages.find((p) => /\/F\d{3}-\d{2}-[^/]+\.md$/.test(p));
  const competitor = pages.find((p) => p.startsWith('50-competitors/') && p.endsWith('.md'));
  assert.ok(feature && competitor);
  inSandbox((kb) => {
    // Without its correction a page is rendered from the data, and differs from the committed page.
    const copy = readJson(path.join(kb, 'data/corrections.json'));
    delete copy.pages[feature];
    delete copy.pages[competitor];
    fs.writeFileSync(path.join(kb, 'data/corrections.json'), JSON.stringify(copy));
    rebuild(kb);
    for (const page of [feature, competitor]) {
      assert.ok(
        !fs.readFileSync(path.join(KB, page)).equals(fs.readFileSync(path.join(kb, page))),
        `${page} was rebuilt identically without its correction, so the correction is not needed`,
      );
    }
  });
  inSandbox((kb) => {
    const copy = readJson(path.join(kb, 'data/corrections.json'));
    copy.pages[feature].hunks[0].from[0] += ' (changed)';
    fs.writeFileSync(path.join(kb, 'data/corrections.json'), JSON.stringify(copy));
    assert.match(buildFails(kb, '02_render_features') ?? '', /corrections.json is out of date/);
  });
});

test('step 5 and step 6 leave a listed page without a header alone, and step 6 stops on a bad list', () => {
  inSandbox((kb) => {
    const page = hand.pages[0];
    const bare = fs.readFileSync(path.join(KB, page), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '');
    fs.writeFileSync(path.join(kb, page), bare);
    execFileSync('python3', ['-I', path.join(kb, 'tools/05_add_metadata.py')], { cwd: kb, stdio: 'pipe' });
    assert.equal(fs.readFileSync(path.join(kb, page), 'utf8'), bare, 'step 5 gave a listed page a header');
    fs.writeFileSync(
      path.join(kb, 'data/hand-maintained.json'),
      JSON.stringify({ pages: [...hand.pages, 'gone.md'] }),
    );
    assert.throws(
      () =>
        execFileSync('node', [path.join(kb, 'tools/06_finalize.mjs')], {
          cwd: kb,
          stdio: 'pipe',
          env: { ...process.env, GIT_DIR: gitDir, GIT_WORK_TREE: path.dirname(kb) },
        }),
      /Command failed/,
    );
  });
});

const STAMP = /("(?:built_on|built_at_commit)": )"[^"]*"/g;

function* files(dir, base = dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__pycache__') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(full, base);
    else if (entry.isFile()) yield path.relative(base, full).split(path.sep).join('/');
  }
}

function normalized(file) {
  const bytes = fs.readFileSync(file);
  return /\.(json|jsonl|md)$/.test(file)
    ? Buffer.from(bytes.toString('utf8').replace(STAMP, '$1""'))
    : bytes;
}

function covered(rel, entry) {
  return entry.endsWith('/') ? rel.startsWith(entry) : rel === entry;
}

test('a full rebuild changes no committed page except build stamps and the listed drift', () => {
  const { root, kb } = sandbox();
  try {
    // The whole tree, not a list of pages: copy it and rebuild over it.
    fs.rmSync(kb, { recursive: true });
    fs.cpSync(KB, kb, { recursive: true, filter: (src) => path.basename(src) !== '__pycache__' });
    for (const name of fs.readdirSync(REPO)) {
      const from = path.join(REPO, name);
      const to = path.join(root, name);
      if (name.startsWith('.') && fs.lstatSync(from).isFile() && !fs.existsSync(to)) fs.copyFileSync(from, to);
    }
    const env = { ...process.env, GIT_DIR: gitDir, GIT_WORK_TREE: root };
    for (const step of ['01_build_registry', '02_render_features', '03_render_pages', '05_add_metadata', '04_build_indexes']) {
      execFileSync('python3', ['-I', path.join(kb, 'tools', `${step}.py`)], { cwd: kb, stdio: 'pipe', env });
    }
    execFileSync('node', [path.join(kb, 'tools/06_finalize.mjs')], { cwd: kb, stdio: 'pipe', env });

    const before = new Set(files(KB));
    const after = new Set(files(kb));
    const same = (rel) =>
      before.has(rel) &&
      after.has(rel) &&
      normalized(path.join(KB, rel)).equals(normalized(path.join(kb, rel)));
    const changed = [...new Set([...before, ...after])].filter((rel) => !same(rel)).sort();
    const entries = drift.drift.flatMap((group) => group.paths);
    for (const group of drift.drift) assert.ok(group.reason.length > 20, `${group.paths[0]} has no reason`);
    for (const page of hand.pages) {
      assert.ok(!entries.some((entry) => covered(page, entry)), `${page} is kept whole and cannot be drift`);
    }
    const unexplained = changed.filter((rel) => !entries.some((entry) => covered(rel, entry)));
    const stale = entries.filter((entry) => !changed.some((rel) => covered(rel, entry)));
    assert.deepEqual(unexplained, [], 'a rebuild changes committed pages that are not listed as drift');
    assert.deepEqual(stale, [], 'listed drift that a rebuild no longer produces; remove it from data/expected-drift.json');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
