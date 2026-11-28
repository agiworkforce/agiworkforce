import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CONCEPT_REGISTRY_PATH,
  FEATURE_REGISTRY_PATH,
  MAP_PATH,
  MATRIX_PATH,
  MODEL_CATALOG_PATH,
  RENDERED_PATH,
  REPO_ROOT,
  collectViolations,
  declaredMaturity,
  mountReachesEntry,
  readMaturities,
  readSurfaces,
  renderMatrix,
} from './check-surface-feature-matrix.mjs';
import {
  LEDGER_PATH,
  deriveCell,
  generate,
  ledgerContradiction,
  ledgerRollup,
  verificationFor,
} from './generate-surface-feature-matrix.mjs';

const roots = [];

function write(root, relativePath, contents) {
  const absolute = path.join(root, relativePath);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, contents);
}

const SURFACES = ['web', 'cli'];
const ENTRY = 'apps/web/features/chat/ChatPage.tsx';
const MOUNT = 'apps/web/features/chat/index.ts';
const WORKFLOW = '.github/workflows/deploy-production.yml';
const REGISTRY = { work: { label: 'Work', maturity: 'beta' } };

function ledgerItem(id, cells) {
  return { id, section: 1, text: id, criterion: id, rollup: 'done', cells };
}

const LEDGER = [
  ledgerItem('S1.01', { web: { s: 'done' }, cli: { s: 'n/a', why: 'No composer.' } }),
  ledgerItem('S1.02', { web: { s: 'missing' }, cli: { s: 'n/a', why: 'No composer.' } }),
];

function baseMap(overrides = {}) {
  return {
    why: 'Where each feature lives.',
    surfaceNotes: { web: 'The web application.', cli: 'The command line.' },
    releaseWorkflows: { web: WORKFLOW, cli: null },
    groups: [{ id: 'core', title: 'Core' }],
    features: [
      {
        id: 'chat',
        label: 'Chat',
        group: 'core',
        featureId: 'work',
        ledgerItems: ['S1.01', 'S1.02'],
        surfaces: {
          web: { reach: { via: 'import', entry: ENTRY, mount: MOUNT } },
          cli: { absent: 'The terminal has no composer.' },
        },
      },
    ],
    ...overrides,
  };
}

function scaffold(map, { stale, mountSource, ledger = LEDGER, records = [] } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'surface-matrix-'));
  roots.push(root);
  write(root, CONCEPT_REGISTRY_PATH, JSON.stringify({ originSurfaces: SURFACES }, null, 2));
  write(root, FEATURE_REGISTRY_PATH, JSON.stringify({ features: REGISTRY }, null, 2));
  write(
    root,
    MODEL_CATALOG_PATH,
    "export const FEATURE_MATURITIES = [\n  'experimental',\n  'beta',\n  'general_availability',\n  'deprecated',\n] as const;\n",
  );
  write(root, WORKFLOW, 'name: deploy\n');
  write(root, ENTRY, 'export function ChatPage() {}\n');
  write(root, MOUNT, mountSource ?? "export { ChatPage } from './ChatPage';\n");
  write(root, LEDGER_PATH, `${ledger.map((item) => JSON.stringify(item)).join('\n')}\n`);
  if (records.length > 0) {
    write(
      root,
      'audit/ledger/verification-records.jsonl',
      `${records.map((record) => JSON.stringify(record)).join('\n')}\n`,
    );
  }
  write(root, MAP_PATH, JSON.stringify(map, null, 2));
  const fresh = generate(root);
  write(root, MATRIX_PATH, stale?.json ?? fresh.json);
  write(root, RENDERED_PATH, stale?.markdown ?? fresh.markdown);
  return root;
}

function acknowledged(map, surface, kind) {
  map.features[0].ledgerDisagreements = {
    [surface]: { kind, reason: 'Needs a code-reading pass.' },
  };
  return map;
}

const rollup = (counts) => ({
  items: 0,
  done: 0,
  partial: 0,
  missing: 0,
  'n/a': 0,
  unverified: 0,
  ...counts,
});

test.after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

test('a map whose present cells are reached passes', () => {
  assert.deepEqual(collectViolations(scaffold(baseMap())), []);
});

test('a mount that does not reach its entry fails', () => {
  const violations = collectViolations(
    scaffold(baseMap(), { mountSource: "export { Other } from './Other';\n" }),
  );
  assert.equal(violations.length, 1);
  assert.match(violations[0], /does not import/);
});

test('a state written into the evidence fails, because the state is derived', () => {
  const map = baseMap();
  map.features[0].surfaces.cli = { state: 'absent', absent: 'No composer.' };
  const violations = collectViolations(scaffold(map));
  assert.ok(
    violations.some((violation) => /exactly one of reach, absent, settledBy/.test(violation)),
  );
});

test('a maturity word written as a cell state fails', () => {
  const map = baseMap();
  map.features[0].surfaces.cli = { state: 'general_availability', reach: { entry: ENTRY } };
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /a maturity word/.test(violation)));
});

test('a reach with only one path fails', () => {
  const map = baseMap();
  map.features[0].surfaces.web = { reach: { via: 'import', entry: ENTRY } };
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /carries no mount/.test(violation)));
});

test('a directory as an entry point fails, because a directory is not an entry point', () => {
  const map = baseMap();
  map.features[0].surfaces.web.reach.entry = 'apps/web/features/chat';
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /A directory is not an entry\s+point/.test(violation)));
});

test('naming the same file as entry and mount fails', () => {
  const map = baseMap();
  map.features[0].surfaces.web.reach.mount = ENTRY;
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /reaches nothing/.test(violation)));
});

test('a partial cell that does not name what is missing fails', () => {
  const map = baseMap();
  map.features[0].surfaces.web.reach.missing = '';
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /carries no missing/.test(violation)));
});

test('a surface that says nothing about a release workflow fails', () => {
  const map = baseMap();
  delete map.releaseWorkflows.cli;
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /Never whether it has run/.test(violation)));
});

test('a release workflow path that is gone fails', () => {
  const map = baseMap({ releaseWorkflows: { web: '.github/workflows/gone.yml', cli: null } });
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /which is gone/.test(violation)));
});

test('a row that declares its own maturity fails', () => {
  const map = baseMap();
  map.features[0].maturity = 'general_availability';
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /Maturity comes from/.test(violation)));
});

test('a registry feature no row names fails', () => {
  const map = baseMap();
  map.features[0].featureId = null;
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /the feature registry has "work"/.test(violation)));
});

test('an unverified cell with no way to settle it fails', () => {
  const map = baseMap();
  map.features[0].surfaces.cli = { settledBy: '' };
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /carries no settledBy/.test(violation)));
});

test('a row that names no ledger item, or one the ledger lacks, fails', () => {
  const empty = baseMap();
  empty.features[0].ledgerItems = [];
  assert.ok(collectViolations(scaffold(empty)).some((v) => /names no ledger item/.test(v)));

  const ghost = baseMap();
  ghost.features[0].ledgerItems = ['S1.01', 'S9.99'];
  assert.ok(collectViolations(scaffold(ghost)).some((v) => /ledger item "S9.99"/.test(v)));
});

test('a code-bearing cell the ledger gives no support is a disagreement until acknowledged', () => {
  const ledger = [
    ledgerItem('S1.01', { web: { s: 'missing' }, cli: { s: 'n/a' } }),
    ledgerItem('S1.02', { web: { s: 'n/a' }, cli: { s: 'n/a' } }),
  ];
  const violations = collectViolations(scaffold(baseMap(), { ledger }));
  assert.equal(violations.length, 1);
  assert.match(violations[0], /on web: the cell reads present and the ledger contradicts it/);

  const map = acknowledged(baseMap(), 'web', 'ledger-has-no-support');
  assert.deepEqual(collectViolations(scaffold(map, { ledger })), []);
});

test('an absent cell with a criterion done in the ledger is a disagreement until acknowledged', () => {
  const ledger = [
    ledgerItem('S1.01', { web: { s: 'done' }, cli: { s: 'done' } }),
    ledgerItem('S1.02', { web: { s: 'done' }, cli: { s: 'missing' } }),
  ];
  const violations = collectViolations(scaffold(baseMap(), { ledger }));
  assert.equal(violations.length, 1);
  assert.match(violations[0], /on cli: the cell reads absent .*ledger-says-present/);
});

test('an acknowledgement the ledger no longer needs fails', () => {
  const map = acknowledged(baseMap(), 'web', 'ledger-has-no-support');
  const violations = collectViolations(scaffold(map));
  assert.equal(violations.length, 1);
  assert.match(violations[0], /acknowledges a "ledger-has-no-support" disagreement/);
});

test('a committed matrix that differs from a fresh render fails', () => {
  const fresh = generate(scaffold(baseMap()));
  const violations = collectViolations(
    scaffold(baseMap(), { stale: { json: fresh.json.replace('"Chat"', '"Talk"') } }),
  );
  assert.equal(violations.length, 1);
  assert.match(violations[0], new RegExp(`${MATRIX_PATH} differs from a fresh render`));
});

test('a stale rendered document fails', () => {
  const violations = collectViolations(scaffold(baseMap(), { stale: { markdown: '# stale\n' } }));
  assert.equal(violations.length, 1);
  assert.match(violations[0], new RegExp(`${RENDERED_PATH} differs from a fresh render`));
});

test('the state of a cell comes from its evidence and nothing else', () => {
  assert.equal(deriveCell({ reach: { via: 'import', entry: 'a', mount: 'b' } }).state, 'present');
  assert.equal(
    deriveCell({ reach: { via: 'import', entry: 'a', mount: 'b', missing: 'x' } }).state,
    'partial',
  );
  assert.deepEqual(deriveCell({ absent: 'why' }), { state: 'absent', why: 'why' });
  assert.deepEqual(deriveCell({ settledBy: 'a spec' }), {
    state: 'unverified',
    settledBy: 'a spec',
  });
  assert.deepEqual(deriveCell({}), {});
});

test('the ledger rollup counts only the items that have a cell on the surface', () => {
  const ledger = new Map(LEDGER.map((item) => [item.id, item]));
  assert.deepEqual(
    ledgerRollup(['S1.01', 'S1.02', 'S9.99'], ledger, 'web'),
    rollup({ items: 2, done: 1, missing: 1 }),
  );
  assert.equal(ledgerRollup(['S1.01'], ledger, 'mobile').items, 0);
});

test('only a cell the ledger positively contradicts is a contradiction', () => {
  const none = 'ledger-has-no-support';
  assert.equal(ledgerContradiction('present', rollup({ items: 2, 'n/a': 2 })), none);
  assert.equal(ledgerContradiction('partial', rollup({ items: 2, missing: 2 })), none);
  assert.equal(
    ledgerContradiction('present', rollup({ items: 2, missing: 1, unverified: 1 })),
    null,
  );
  assert.equal(ledgerContradiction('present', rollup({ items: 2, done: 1, missing: 1 })), null);
  assert.equal(
    ledgerContradiction('absent', rollup({ items: 2, done: 1, missing: 1 })),
    'ledger-says-present',
  );
  assert.equal(ledgerContradiction('absent', rollup({ items: 2, missing: 2 })), null);
  assert.equal(ledgerContradiction('unverified', rollup({ items: 2, done: 2 })), null);
  assert.equal(ledgerContradiction('present', rollup()), null);
});

test('verification joins a cell through a ledger item on the same surface, newest first', () => {
  const record = (id, surface, testedOn, outcome, build) => ({
    id,
    surface,
    tested_on: testedOn,
    outcome,
    build_tested: build.repeat(40),
  });
  const records = [
    record('S1.01', 'web', '2026-11-01', 'fail', 'a'),
    record('S1.02', 'web', '2026-11-20', 'pass', 'b'),
    record('S1.01', 'cli', '2026-11-25', 'pass', 'c'),
    record('test:apps/web/x.test.ts', 'web', '2026-11-26', 'pass', 'd'),
  ];
  const joined = verificationFor(['S1.01', 'S1.02'], records, 'web');
  assert.equal(joined.records, 2);
  assert.deepEqual(joined.latest, {
    outcome: 'pass',
    testedOn: '2026-11-20',
    buildTested: 'b'.repeat(40),
  });
  assert.equal(verificationFor(['S1.01'], records, 'mobile'), null);
});

test('a verification record reaches the committed matrix and its evidence line', () => {
  const records = [
    {
      id: 'S1.01',
      surface: 'web',
      tested_on: '2026-11-20',
      outcome: 'pass',
      build_tested: 'b'.repeat(40),
    },
  ];
  const root = scaffold(baseMap(), { records });
  const { matrix, markdown } = generate(root);
  assert.equal(matrix.features[0].cells.web.verification.latest.outcome, 'pass');
  assert.equal(matrix.features[0].cells.cli.verification, null);
  assert.match(markdown, /Verified: pass on 2026-11-20 at bbbbbbbbbb\./);
  assert.match(markdown, /Verified: no record\./);
  assert.deepEqual(collectViolations(root), []);
});

test('the rendered document says what it does not say, and never claims a release ran', () => {
  const { matrix } = generate(scaffold(baseMap()));
  const rendered = renderMatrix(matrix, SURFACES, REGISTRY);
  assert.match(rendered, /## What this matrix does not say/);
  assert.match(rendered, /Presence in the tree is not availability to a user/);
  assert.match(rendered, /Whether it has ever run is not in this tree/);
  assert.match(rendered, /no release workflow for this surface exists in the tree/);
  assert.doesNotMatch(rendered, /\bGA\b/);
});

test('a row outside the registry shows no maturity rather than guessing one', () => {
  assert.equal(declaredMaturity(REGISTRY, 'work'), 'beta');
  assert.equal(declaredMaturity(REGISTRY, null), 'not in the feature registry');
  assert.equal(declaredMaturity(REGISTRY, 'ghost'), 'not in the feature registry');
});

test('each mount relation is decided from the two files', () => {
  const root = scaffold(baseMap());
  assert.equal(
    mountReachesEntry({ repoRoot: root, entry: ENTRY, mount: MOUNT, via: 'import' }),
    true,
  );
  assert.equal(
    mountReachesEntry({ repoRoot: root, entry: ENTRY, mount: MOUNT, via: 'route' }),
    false,
  );
  assert.equal(
    mountReachesEntry({ repoRoot: root, entry: ENTRY, mount: MOUNT, via: 'module' }),
    false,
  );
});

test('the vocabularies are read from the tree, not restated here', () => {
  assert.equal(readSurfaces(REPO_ROOT).includes('api'), true);
  assert.deepEqual(readMaturities(REPO_ROOT), [
    'experimental',
    'beta',
    'general_availability',
    'deprecated',
  ]);
});
